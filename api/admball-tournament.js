import { admin, db } from './_shared.js';
import { applyTournamentCommand, TournamentError } from '../admball/tournament-engine.js';

const actions = new Set(['create', 'join', 'leave', 'start', 'cancel', 'finish', 'forfeit']);
const key = /^[A-Za-z0-9_-]{1,128}$/;
const text = (value, fallback, limit) => typeof value === 'string' ? value.trim().slice(0, limit) || fallback : fallback;

function resultData(body) {
  const score = body.score;
  if (!Array.isArray(score) || score.length !== 2 || score[0] === score[1]
      || !score.every(value => Number.isSafeInteger(value) && value >= 0 && value <= 1000)) {
    throw new TournamentError('Informe um placar válido com um vencedor.', 400);
  }
  const clean = { score };
  if (Array.isArray(body.attempts) && body.attempts.length <= 2
      && body.attempts.every(side => Array.isArray(side) && side.length <= 1000 && side.every(value => typeof value === 'boolean'))) {
    clean.attempts = body.attempts;
  }
  return clean;
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Método não permitido.' });
  const token = /^Bearer (.+)$/i.exec(String(req.headers.authorization || ''))?.[1];
  if (!token) return res.status(401).json({ error: 'Autenticação necessária.' });
  let user;
  try {
    user = await admin.auth().verifyIdToken(token);
  } catch {
    return res.status(401).json({ error: 'Sessão inválida. Entre novamente.' });
  }

  try {
    const body = req.body || {};
    const { action, roomId, size, mode } = body;
    if (!actions.has(action)) throw new TournamentError('Operação inválida.', 400);
    const id = action === 'create' ? db.ref('admball/tournaments').push().key : body.id;
    if (typeof id !== 'string' || !key.test(id) ||
        (['finish', 'forfeit'].includes(action) && (typeof roomId !== 'string' || !key.test(roomId)))) {
      throw new TournamentError('Identificador inválido.', 400);
    }
    const command = { action, id, roomId, size, mode, name: text(body.name, 'Campeonato', 50) };
    if (action === 'finish') Object.assign(command, resultData(body));
    const actor = { uid: user.uid };
    if (action === 'create' || action === 'join') {
      const profile = (await db.ref(`users/${user.uid}`).once('value')).val() || {};
      actor.name = text(profile.name, text(user.name, 'Jogador', 50), 50);
      actor.teamName = text(profile.customTeamName, 'Time sem nome', 50);
    }

    const ref = db.ref('admball');
    const keepSnapshot = () => {};
    ref.on('value', keepSnapshot);
    try {
      await ref.once('value');
      const now = Date.now();
      let rejection;
      const result = await ref.transaction(current => {
        const data = current || {};
        try {
          rejection = null;
          applyTournamentCommand(data, command, actor, now);
          return data;
        } catch (error) {
          rejection = error;
          return;
        }
      }, undefined, false);
      if (!result.committed) throw rejection || new TournamentError('A operação não foi concluída. Tente novamente.');
    } finally {
      ref.off('value', keepSnapshot);
    }
    return res.status(200).json({ id });
  } catch (error) {
    if (error instanceof TournamentError) return res.status(error.status).json({ error: error.message });
    console.error('[ADMBallTournament]', error?.message);
    return res.status(500).json({ error: 'O campeonato não pôde ser atualizado. Tente novamente.' });
  }
}
