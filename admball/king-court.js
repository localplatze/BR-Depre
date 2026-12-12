export function courtQueue(players) {
  return Object.values(players || {}).filter(player =>
    player.spectator && Number.isFinite(player.courtQueuedAt))
    .sort((a, b) => a.courtQueuedAt - b.courtQueuedAt || a.uid.localeCompare(b.uid));
}

export function rotateCourt(room, score, finishedAt) {
  const players = { ...room.players };
  const winner = score[0] === score[1] ? null : score[0] > score[1] ? 'blue' : 'red';
  const next = courtQueue(players)[0];
  const leaving = winner && Object.values(players).find(player => !player.spectator && player.team !== winner);
  if (leaving && next) {
    players[leaving.uid] = { ...leaving, spectator: true, courtQueuedAt: finishedAt };
    const { courtQueuedAt, ...challenger } = next;
    players[next.uid] = { ...challenger, spectator: false, team: leaving.team };
  }
  return {
    ...room,
    status: 'waiting',
    players,
    courtRound: (room.courtRound || 0) + 1,
    courtResult: { score, winner, challengerName: leaving && next ? next.name || 'Jogador' : null },
    state: { score: [0, 0], clock: room.duration },
  };
}
