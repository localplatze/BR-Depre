import { calculateUserRoundScore } from './restaUm';

export function currentManausMonth(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Manaus', year: 'numeric', month: '2-digit' }).format(date);
  return parts;
}

export function recentManausMonths(count = 4, from = currentManausMonth()) {
  const [year, month] = String(from).split('-').map(Number);
  return Array.from({ length: count }, (_, index) => {
    const date = new Date(Date.UTC(year, month - 1 - index, 1, 12));
    return currentManausMonth(date);
  });
}

export function calculateCinturaoMonthlyRanking(rounds, players, period) {
  const eligible = [...players];
  const periodRounds = asArray(rounds)
    .filter((round) => isCinturaoRound(round) && roundPeriod(round) === period && [1, 2].includes(Number(round.status)))
    .sort((a, b) => Number(a.roundNumber || a.seqNumber || 0) - Number(b.roundNumber || b.seqNumber || 0));
  const ranking = eligible.map((player) => {
    const roundPoints = periodRounds.map((round) => ({
      roundId: round.id,
      roundNumber: Number(round.roundNumber || round.seqNumber || 0),
      points: calculateUserRoundScore(round, player.uid, { includeLive: Number(round.status) === 1 }),
      status: Number(round.status) === 1 ? 'live' : 'complete',
    }));
    return { uid: player.uid, name: player.customTeamName?.trim() || player.name || player.uid, points: roundPoints.reduce((sum, item) => sum + item.points, 0), roundPoints };
  }).sort((a, b) => b.points - a.points || a.name.localeCompare(b.name, 'pt-BR'));
  let rank = 1;
  ranking.forEach((entry, index) => {
    if (index > 0 && entry.points !== ranking[index - 1].points) rank = index + 1;
    entry.position = rank;
  });
  return { period, rounds: periodRounds.map((round) => ({ id: round.id, number: Number(round.roundNumber || round.seqNumber || 0), status: Number(round.status) })), ranking };
}

export function formatManausMonth(period) {
  const [year, month] = String(period || '').split('-');
  const name = new Intl.DateTimeFormat('pt-BR', { timeZone: 'UTC', month: 'long' }).format(new Date(Date.UTC(Number(year), Number(month) - 1, 1, 12)));
  return year && name ? `${name} de ${year}` : 'Mês sem registro';
}

export function isCinturaoRound(round) {
  return round?.tournamentConfig?.cinturao?.enabled === true || round?.tournamentConfig?.cinturao === true || round?.tournaments?.includes?.('cinturao');
}

function roundPeriod(round) {
  const matches = asArray(round?.matches);
  const timestamps = [round?.finishTimestamp, round?.startTimestamp, round?.roundDate, ...matches.map((match) => match.timestamp)]
    .map(timestampValue).filter(Number.isFinite);
  if (!timestamps.length) return '';
  const time = Math.min(...timestamps);
  return currentManausMonth(new Date(time));
}

function timestampValue(value) {
  if (typeof value === 'number') return value;
  const parsed = Date.parse(value || '');
  return Number.isFinite(parsed) ? parsed : NaN;
}

function asArray(value) {
  return Array.isArray(value) ? value.filter(Boolean) : Object.entries(value || {}).map(([id, item]) => ({ id, ...(item || {}) }));
}
