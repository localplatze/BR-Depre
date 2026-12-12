import { admin, db } from './_shared.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Método não permitido.' });
  let caller;
  try {
    caller = await admin.auth().verifyIdToken(String(req.headers.authorization || '').replace(/^Bearer\s+/i, ''));
  } catch {
    return res.status(401).json({ error: 'Entre na sua conta para abrir a sala.' });
  }
  const id = String(req.body?.code || '').trim();
  if (!/^p_[a-f0-9]{32}$/.test(id)) return res.status(400).json({ error: 'Código de sala inválido.' });
  try {
    const profile = (await db.ref(`users/${caller.uid}`).once('value')).val() || {};
    const result = await db.ref(`admball/privateRooms/${id}`).transaction(room => {
      if (!room || room.config?.access !== 'private' || !['waiting', 'playing'].includes(room.status)) return;
      const players = room.players || {};
      if (players[caller.uid]) return room;
      const active = Object.values(players).filter(player => !player.spectator);
      const team = room.status === 'waiting' && !room.seriesResults?.length
        ? ['blue', 'red'].find(side => active.filter(player => player.team === side).length < room.teamSize)
        : null;
      return {
        ...room,
        players: { ...players, [caller.uid]: {
          uid: caller.uid, name: String(profile.name || 'Jogador').slice(0, 80),
          teamName: String(profile.customTeamName || 'Time sem nome').slice(0, 80),
          team: team || 'blue', spectator: !team, joinedAt: Date.now(),
        } },
      };
    });
    if (!result.committed) return res.status(404).json({ error: 'A sala já encerrou ou o código está incorreto.' });
    const room = result.snapshot.val();
    return res.status(200).json({ id, host: room.hostUid === caller.uid });
  } catch {
    return res.status(503).json({ error: 'Não foi possível entrar na sala agora.' });
  }
}
