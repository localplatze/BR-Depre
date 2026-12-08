export function asRoundArray(value) {
  return Array.isArray(value) ? value.filter(Boolean) : Object.values(value || {}).filter(Boolean);
}

export function isCompletedRound(round) {
  return Number(round?.status) === 2 || round?.status === 'complete' || round?.status === 'completed';
}

export function isRestaRound(round) {
  return round?.tournamentConfig?.restaUm?.enabled === true || round?.tournamentConfig?.restaUm === true || round?.tournaments?.includes?.('restaUm');
}

export function roundNumber(round) {
  return round?.roundNumber || round?.seqNumber || '?';
}

export function getSuperligaPosition(raw, uid) {
  const rows = Array.isArray(raw) ? raw : Object.entries(raw || {}).map(([id, row]) => ({ uid: id, ...(row || {}) }));
  const found = rows.find((row) => (row.uid || row.playerId || row.userId) === uid);
  return Number(found?.position) || 9999;
}

export function getCutForRound(eliminations, roundId) {
  return Object.entries(eliminations || {}).filter(([key, entry]) => !entry?.isManual && (entry?.roundKey || entry?.roundId || key) === roundId);
}

export function calculateUserRoundScore(round, uid, { includeLive = false } = {}) {
  let total = 0;
  asRoundArray(round?.matches).forEach((match) => {
    const officialResult = match?.finalResult || parseResult(match?.result);
    const liveResult = includeLive && ['LIVE', 'HT'].includes(match?.liveStatus) && isValidScore(match?.liveScore?.home) && isValidScore(match?.liveScore?.away)
      ? { homeScore: Number(match.liveScore.home), awayScore: Number(match.liveScore.away) }
      : null;
    const result = officialResult && isValidScore(officialResult.homeScore) && isValidScore(officialResult.awayScore) ? officialResult : liveResult;
    const prediction = match?.predictions?.[uid];
    if (!result || !prediction || prediction.homeScore === undefined || prediction.awayScore === undefined) return;
    const standard = scorePrediction(result, prediction, prediction.isStarMatch === true || prediction.isStar === true || prediction.isCaptain === true || prediction.star === true || prediction.doublePoints === true);
    const wildcard = match?.wildcardPredictions?.[uid];
    const wildcardScore = wildcard && wildcard.homeScore !== undefined && wildcard.awayScore !== undefined ? scorePrediction(result, wildcard, false) : null;
    total += wildcardScore === null ? standard : Math.max(standard, wildcardScore);
  });
  total += calculateArtilheiroScore(round, uid);
  return total;
}

function isValidScore(value) { return value !== null && value !== undefined && value !== '' && Number.isInteger(Number(value)) && Number(value) >= 0; }

function parseResult(value) {
  const match = String(value || '').match(/(-?\d+)\s*x\s*(-?\d+)/i);
  return match ? { homeScore: Number(match[1]), awayScore: Number(match[2]) } : null;
}

function scorePrediction(result, prediction, isStar) {
  const home = Number(prediction.homeScore); const away = Number(prediction.awayScore);
  const actualHome = Number(result.homeScore); const actualAway = Number(result.awayScore);
  let points = home === actualHome && away === actualAway ? 3 : Math.sign(home - away) === Math.sign(actualHome - actualAway) ? 1 : home === actualAway && away === actualHome ? -1 : 0;
  if (isStar) points *= 2;
  return points;
}

export function calculateArtilheiroBreakdown(round, uid) {
  const choice = round?.starPlayers?.[uid];
  const chosen = Array.isArray(choice?.players) ? choice.players : choice?.athleteId ? [{ id: choice.athleteId }] : [];
  if (!chosen.length) return { players: [], points: 0, strategy: 'artilheiro', captainId: '', complete: round?.playerGoalSyncComplete === true, penalty: 0 };
  const captainId = String(choice.captainId || choice.athleteId || chosen[0]?.id || '');
  const metrics = chosen.map((player) => ({
    ...player,
    id: String(player.id || player.athleteId || ''),
    ...goalMetrics(round?.playerGoals?.[player.id || player.athleteId]),
  }));
  const goals = metrics.reduce((sum, player) => sum + player.goals, 0);
  const captain = metrics.find((player) => player.id === captainId);
  const strategy = choice.strategy || 'artilheiro';
  const captainPoints = !captain ? 0 : strategy === 'garcom' ? captain.goals + captain.assists : strategy === 'hatTrick' ? captain.goals >= 3 ? 8 + captain.goals - 3 : captain.goals : captain.goals * 2;
  const players = metrics.map((player) => ({
    ...player,
    points: player.id === captainId ? captainPoints : player.goals,
    isCaptain: player.id === captainId,
  }));
  const complete = round?.playerGoalSyncComplete === true;
  const penalty = round.playerGoalSyncComplete === true
    ? strategy === 'hatTrick' ? goals < 3 ? -3 : 0 : goals === 0 ? -1 : 0
    : 0;
  return { players, points: players.reduce((sum, player) => sum + player.points, 0) + penalty, strategy, captainId, complete, penalty };
}

function calculateArtilheiroScore(round, uid) {
  return calculateArtilheiroBreakdown(round, uid).points;
}

function goalMetrics(value) {
  if (typeof value === 'number') return { goals: value, assists: 0 };
  return { goals: Number(value?.count ?? value?.goals ?? value?.goalCount ?? 0), assists: Number(value?.assists ?? value?.assistsCount ?? value?.assistCount ?? 0) };
}
