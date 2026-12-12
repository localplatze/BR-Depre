export function activeLineup(players) {
  return Object.entries(players || {})
    .filter(([, player]) => player && !player.spectator)
    .map(([uid, player]) => ({ uid, team: player.team, bot: player.bot === true }))
    .sort((a, b) => a.uid < b.uid ? -1 : a.uid > b.uid ? 1 : 0);
}

export function sameLineup(initial, current) {
  return Array.isArray(initial) && initial.length === current.length && initial.every((player, index) =>
    player.uid === current[index].uid && player.team === current[index].team && player.bot === current[index].bot);
}

export function rulesSignature(config) {
  return JSON.stringify(config ?? null, (_, value) => value && typeof value === 'object' && !Array.isArray(value)
    ? Object.fromEntries(Object.keys(value).sort().map(key => [key, value[key]])) : value);
}

export function humanResult(room, id) {
  const candidate = room?.humanSession;
  if (!candidate || candidate.incomplete || room.tournamentId || room.temporaryResult || room.config?.kingCourt ||
      room.status !== 'finished' || room.mode !== 'football' || room.usedBots ||
      !['time_limit', 'goal_target', 'golden_goal'].includes(room.finishReason)) return null;
  const lineup = activeLineup(room.players);
  if (!sameLineup(candidate.lineup, lineup) || lineup.some(player => player.bot || !['blue', 'red'].includes(player.team))) return null;
  const sizes = ['blue', 'red'].map(team => lineup.filter(player => player.team === team).length);
  if (!sizes[0] || sizes[0] !== sizes[1] || sizes[0] !== room.teamSize || sizes[0] > 4) return null;
  const score = room.state?.score;
  const validScore = value => Array.isArray(value) && value.length === 2 &&
    value.every(goals => Number.isSafeInteger(goals) && goals >= 0);
  if (!validScore(score) || !Number.isFinite(candidate.startedAt) || !Number.isFinite(room.finishedAt) ||
      candidate.startedAt > room.finishedAt || candidate.rules !== rulesSignature(room.config)) return null;
  const rounds = room.seriesResults;
  if (room.config?.series === 'bestOfThree') {
    if (!Array.isArray(rounds) || rounds.length < 2 || rounds.length > 3 || !rounds.every(validScore)) return null;
    const wins = [0, 0];
    for (const [blue, red] of rounds) if (blue !== red) wins[blue > red ? 0 : 1]++;
    if (wins.some((total, index) => total !== score[index]) || (rounds.length < 3 && Math.max(...wins) < 2)) return null;
  }
  let playerGoals;
  if (room.tracksPlayerGoals === true) {
    const goals = (rounds || [score]).reduce(([a, b], [x, y]) => [a + x, b + y], [0, 0]);
    playerGoals = { blue: {}, red: {} };
    for (const player of lineup) {
      const count = room.playerGoals?.[player.uid] ?? 0;
      if (!Number.isSafeInteger(count) || count < 0) return null;
      playerGoals[player.team][player.uid] = count;
    }
    if (['blue', 'red'].some((team, index) =>
      Object.values(playerGoals[team]).reduce((total, count) => total + count, 0) > goals[index])) return null;
  }
  return {
    matchId: id, allHuman: true, competitiveEligible: false, visibility: room.config?.access === 'private' ? 'private' : 'public',
    format: room.config?.format ?? 'classic', teamSize: room.teamSize,
    series: room.config?.series ?? 'single', rulesVersion: room.config?.version ?? 0,
    durationSeconds: room.duration, startedAt: candidate.startedAt, finishedAt: room.finishedAt,
    elapsedSeconds: Math.floor((room.finishedAt - candidate.startedAt) / 1000),
    finishReason: room.finishReason, score,
    participants: Object.fromEntries(lineup.map(player => [player.uid, player.team])),
    ...(playerGoals ? { playerGoals } : {}),
    ...(rounds ? { rounds } : {}),
  };
}
