export const TROPHIES = {
  firstWin: 'Primeira vitória',
  tenMatches: '10 partidas',
  tenWins: '10 vitórias',
  threeWinsInARow: 'Três vitórias seguidas',
};

export function rankHumanResults(results) {
  const players = new Map();
  const sessions = Object.values(results || {}).filter(result => result?.allHuman === true);
  sessions.sort((a, b) => a.finishedAt - b.finishedAt || a.matchId.localeCompare(b.matchId));

  for (const result of sessions) {
    const [blue, red] = result.score;
    const scores = result.rounds || [result.score];
    const goals = scores.reduce(([a, b], [x, y]) => [a + x, b + y], [0, 0]);
    for (const [uid, team] of Object.entries(result.participants)) {
      if (!players.has(uid)) players.set(uid, {
        uid, points: 0, played: 0, wins: 0, draws: 0, losses: 0,
        goals: 0, gamesWithGoalTracking: 0, teamGoals: 0, teamGoalsAgainst: 0, streak: 0, bestStreak: 0, trophies: [],
      });
      const stats = players.get(uid);
      const side = team === 'blue' ? 0 : 1;
      const outcome = (blue - red) * (side === 0 ? 1 : -1);
      stats.played++;
      if (result.playerGoals) {
        stats.gamesWithGoalTracking++;
        stats.goals += result.playerGoals[team]?.[uid] || 0;
      }
      stats.teamGoals += goals[side];
      stats.teamGoalsAgainst += goals[1 - side];
      if (outcome > 0) {
        stats.wins++;
        stats.points += 3;
        stats.streak++;
        stats.bestStreak = Math.max(stats.bestStreak, stats.streak);
      } else {
        stats.streak = 0;
        if (outcome === 0) {
          stats.draws++;
          stats.points++;
        } else stats.losses++;
      }
    }
  }

  const rows = [...players.values()];
  for (const stats of rows) {
    if (stats.wins >= 1) stats.trophies.push('firstWin');
    if (stats.played >= 10) stats.trophies.push('tenMatches');
    if (stats.wins >= 10) stats.trophies.push('tenWins');
    if (stats.bestStreak >= 3) stats.trophies.push('threeWinsInARow');
  }

  return rows.sort((a, b) => b.points - a.points || b.wins - a.wins ||
    (b.teamGoals - b.teamGoalsAgainst) - (a.teamGoals - a.teamGoalsAgainst) || a.uid.localeCompare(b.uid))
    .map((row, index) => ({ ...row, position: index + 1 }));
}
