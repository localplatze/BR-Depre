import { TOURNAMENT_MODES, TOURNAMENT_SIZES, roundMatches } from './tournament.js';

export class TournamentError extends Error {
  constructor(message, status = 409) {
    super(message);
    this.status = status;
  }
}

function matchRoom(tournament, tournamentId, match, now) {
  const player = (uid, team, x) => {
    const entrant = tournament.entrants[uid];
    return {
      uid, name: entrant.name, teamName: entrant.teamName, team, x,
      y: 250, joinedAt: now, spectator: false,
    };
  };
  return {
    tournamentId, tournamentMatch: match.id, tournamentOpponent: match.red, hostUid: match.blue,
    hostName: tournament.entrants[match.blue].name,
    mode: tournament.mode, teamSize: 1, duration: 120,
    transport: 'webrtc', status: 'waiting', createdAt: now,
    players: {
      [match.blue]: player(match.blue, 'blue', 145),
      [match.red]: player(match.red, 'red', 650),
    },
    state: { score: [0, 0], clock: 120, ball: { x: 400, y: 250, vx: 0, vy: 0 } },
  };
}

function openRound(data, tournamentId, tournament, seeds, number, now) {
  const matches = {};
  for (let index = 0; index < seeds.length; index += 2) {
    const id = `r${number}m${index / 2}`;
    const match = {
      id, number: index / 2, roomId: `cup_${tournamentId}_${id}`, blue: seeds[index], red: seeds[index + 1],
    };
    matches[id] = match;
    (data.rooms ??= {})[match.roomId] = matchRoom(tournament, tournamentId, match, now);
  }
  (tournament.rounds ??= {})[`r${number}`] = { number, matches };
  tournament.currentRound = number;
}

function finishConfrontation(data, tournament, command, uid, now) {
  const room = data.rooms?.[command.roomId];
  const round = tournament.rounds?.[`r${tournament.currentRound}`];
  const match = round?.matches?.[room?.tournamentMatch];
  if (!room || room.tournamentId !== command.id) throw new TournamentError('Confronto indisponível.', 404);
  const forfeited = command.action === 'forfeit';
  const assigned = uid === room.hostUid || uid === room.tournamentOpponent;
  if (forfeited ? !assigned : room.hostUid !== uid) throw new TournamentError('Você não pode concluir este confronto.', 403);
  if (room.status === 'finished') return;
  if (tournament.status !== 'playing' || !match || match.roomId !== command.roomId) {
    throw new TournamentError('O confronto não está na fase atual.');
  }
  if (!forfeited && room.status !== 'playing') throw new TournamentError('O confronto ainda não começou.');
  if (forfeited && uid !== match.blue && uid !== match.red) throw new TournamentError('Você não disputa este confronto.', 403);

  const winner = forfeited ? (uid === match.blue ? match.red : match.blue)
    : command.score[0] > command.score[1] ? match.blue : match.red;
  Object.assign(match, { winner, finishedAt: now, ...(forfeited ? { forfeitedBy: uid } : { score: command.score }) });
  Object.assign(room, {
    status: 'finished', finishedAt: now,
    state: { score: forfeited ? [0, 0] : command.score, clock: 0, ...(command.attempts ? { attempts: command.attempts } : {}) },
    tournamentOutcome: { winner, ...(forfeited ? { forfeitedBy: uid } : {}) },
    resultTeams: { blue: [tournament.entrants[match.blue].name], red: [tournament.entrants[match.red].name] },
  });
  if (data.signals) delete data.signals[command.roomId];

  const matches = roundMatches(round);
  if (matches.some(game => !game.winner)) return;
  if (matches.length === 1) {
    Object.assign(tournament, { status: 'finished', champion: winner, finishedAt: now });
    return;
  }
  openRound(data, command.id, tournament, matches.map(game => game.winner), round.number + 1, now);
}

export function applyTournamentCommand(data, command, actor, now) {
  const tournaments = data.tournaments ??= {};
  const tournament = Object.hasOwn(tournaments, command.id) ? tournaments[command.id] : null;
  const { uid } = actor;
  if (command.action === 'create') {
    if (!TOURNAMENT_SIZES.includes(command.size) || !TOURNAMENT_MODES.includes(command.mode)) {
      throw new TournamentError('Escolha um modo e uma chave de 2, 4 ou 8 jogadores.', 400);
    }
    if (tournament) throw new TournamentError('O campeonato já existe.');
    tournaments[command.id] = {
      mode: command.mode, size: command.size, organizer: uid, name: command.name,
      status: 'waiting', createdAt: now, nextSeed: 1,
      entrants: { [uid]: { name: actor.name, teamName: actor.teamName, seed: 0 } },
    };
    return;
  }
  if (!tournament) throw new TournamentError('Campeonato não encontrado.', 404);
  if (command.action === 'finish' || command.action === 'forfeit') {
    finishConfrontation(data, tournament, command, uid, now);
    return;
  }
  if (tournament.status !== 'waiting') throw new TournamentError('As inscrições foram encerradas.');
  if (['start', 'cancel'].includes(command.action) && tournament.organizer !== uid) {
    throw new TournamentError('Somente o organizador pode fazer isso.', 403);
  }
  switch (command.action) {
    case 'join':
      if (Object.hasOwn(tournament.entrants, uid)) return;
      if (Object.keys(tournament.entrants).length >= tournament.size) throw new TournamentError('Todas as vagas estão preenchidas.');
      tournament.entrants[uid] = { name: actor.name, teamName: actor.teamName, seed: tournament.nextSeed++ };
      return;
    case 'leave':
      if (tournament.organizer === uid) throw new TournamentError('O organizador pode cancelar o campeonato.');
      delete tournament.entrants[uid];
      return;
    case 'cancel':
      delete tournaments[command.id];
      return;
    case 'start': {
      const entrants = Object.entries(tournament.entrants);
      if (entrants.length !== tournament.size) throw new TournamentError('O campeonato precisa estar com todas as vagas preenchidas.');
      tournament.status = 'playing';
      openRound(data, command.id, tournament, entrants.sort((a, b) => a[1].seed - b[1].seed).map(([uid]) => uid), 0, now);
      return;
    }
    default:
      throw new TournamentError('Operação inválida.', 400);
  }
}
