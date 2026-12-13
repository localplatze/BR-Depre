import { canKick, PHYSICS } from './physics.js';
import { MATCH_FORMATS } from './match-contract.js';

const BOT_LEVELS = {
  easy: { delay: 370, error: 38, speed: .65, sprint: false },
  medium: { delay: 200, error: 17, speed: .85, sprint: true },
  hard: { delay: 95, error: 5, speed: 1, sprint: true },
};

export function soloRoster(player, config) {
  const players = { [player.uid]: { ...player, team: 'blue', spectator: false } };
  return fillBotSlots(players, config.teamSize);
}

export function fillBotSlots(players, teamSize) {
  const roster = { ...players };
  for (const team of ['blue', 'red']) {
    const firstSlot = Object.values(players).filter(player => player.team === team && !player.spectator).length;
    for (let slot = firstSlot; slot < teamSize; slot++) {
      const uid = `solo-${team}-${slot}`;
      roster[uid] = {
        uid, team, bot: true, slot, name: `${team === 'blue' ? 'Azul' : 'Vermelho'} ${slot + 1}`,
      };
    }
  }
  return roster;
}

export function driveSoloPlayers(match, field, inputs, queueAction, now) {
  const { state, config } = match;
  if (state.goalSide) return;
  const { ball, positions } = state;
  const sides = { blue: [], red: [] };
  for (const player of Object.values(match.players)) sides[player.team].push(player);

  for (const [team, players] of Object.entries(sides)) {
    const direction = team === 'blue' ? 1 : -1;
    const level = config.difficulty === 'medium' ? 'medium'
      : (config.difficulty === 'easy') === (team === 'blue') ? 'hard' : 'easy';
    const skill = BOT_LEVELS[level];
    const distance = player => Math.hypot(positions[player.uid].x - ball.x, positions[player.uid].y - ball.y);
    const closest = players.reduce((best, player) => distance(player) < distance(best) ? player : best);

    for (const player of players) {
      if (!player.bot) continue;
      const previous = inputs.get(player.uid);
      if (previous && now - previous.time < skill.delay) continue;
      const body = positions[player.uid];
      const chasing = closest === player && (!state.kickoffTeam || state.kickoffTeam === team);
      const defendingKickoff = Boolean(state.kickoffTeam && state.kickoffTeam !== team);
      const goalX = direction * field.width / 2;
      const lead = level === 'hard' ? .48 : .3;
      const targetBallX = Math.max(-field.width / 2, Math.min(field.width / 2, ball.x + ball.vx * lead));
      const targetBallY = Math.max(-field.height / 2, Math.min(field.height / 2, ball.y + ball.vy * lead));
      const aim = Math.atan2(-targetBallY, goalX - targetBallX);
      const behindX = targetBallX - Math.cos(aim) * 27;
      const behindY = targetBallY - Math.sin(aim) * 27;
      const wrongSide = (body.x - ball.x) * direction > 4;
      const lane = (player.slot - (config.teamSize - 1) / 2) * field.height / config.teamSize;
      const guardX = -direction * (field.circle + PHYSICS.playerRadius + 8);
      const targetX = chasing ? behindX
        : defendingKickoff && closest === player ? guardX
          : ball.x * .42 - direction * field.width * .21;
      const targetY = chasing
        ? behindY + (wrongSide ? (body.y < targetBallY ? -36 : 36) : 0)
        : defendingKickoff && closest === player ? 0 : lane + ball.y * .22;
      const error = (Math.random() - .5) * skill.error;
      const dx = targetX - body.x;
      const dy = targetY - body.y + error;
      const scale = skill.speed / Math.max(24, Math.hypot(dx, dy));
      const chaseDistance = distance(player);
      const sprintThreshold = level === 'hard' ? 48 : 66;
      const stamina = body.stamina ?? 100;
      const sprint = skill.sprint && chasing && chaseDistance > sprintThreshold && stamina > 12;
      inputs.set(player.uid, { x: dx * scale, y: dy * scale, sprint, time: now });

      if (chasing && canKick(state, player.uid, 'shot')) {
        const shot = Math.atan2(ball.y - body.y, ball.x - body.x);
        const angle = Math.atan2(Math.sin(shot - aim), Math.cos(shot - aim));
        if (Math.abs(angle) < (level === 'easy' ? .35 : .53)) {
          const goalDistance = Math.hypot(goalX - ball.x, targetBallY);
          const powerRange = level === 'hard' ? field.width * .82 : field.width * .68;
          const powerMinimum = field.width * .13;
          const powerAlignment = level === 'hard' ? .48 : .38;
          const choosePower = goalDistance > powerMinimum && goalDistance < powerRange
            && Math.abs(angle) < powerAlignment && canKick(state, player.uid, 'power');
          queueAction(player.uid, choosePower ? 'power' : 'shot');
        }
      }
    }
  }
}

export function footballMatchEnded(state, format) {
  const rules = MATCH_FORMATS[format];
  if (rules.goalTarget && Math.max(...state.score) >= rules.goalTarget) return true;
  if (state.overtime && state.score[0] !== state.score[1]) return true;
  if (state.clock > 0) return false;
  if (format === 'classic' && state.score[0] === state.score[1] && !state.overtime) {
    state.overtime = true;
    state.clock = rules.overtimeSeconds;
    return false;
  }
  return true;
}
