import { admin, db } from './_shared.js';
import { humanResult } from '../admball/human-result.js';
import { rankHumanResults } from '../admball/ranking.js';

export default async function handler(req, res) {
  if (req.method !== 'POST' && req.method !== 'GET') return res.status(405).json({ error: 'Método não permitido.' });
  let uid;
  try {
    uid = (await admin.auth().verifyIdToken(String(req.headers.authorization || '').replace(/^Bearer\s+/i, ''))).uid;
  } catch {
    return res.status(401).json({ error: 'Entre na sua conta.' });
  }
  if (req.method === 'GET') return readRanking(req, res, uid);
  const id = req.body?.roomId;
  if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(id)) return res.status(400).json({ error: 'Sala inválida.' });
  try {
    const folder = /^p_[a-f0-9]{32}$/.test(id) ? 'privateRooms' : 'rooms';
    const room = (await db.ref(`admball/${folder}/${id}`).once('value')).val();
    const result = humanResult(room, id);
    if (!result || !Object.hasOwn(result.participants, uid)) return res.status(200).json({ recorded: false });
    const accounts = await admin.auth().getUsers(Object.keys(result.participants).map(playerUid => ({ uid: playerUid })));
    if (accounts.notFound.length || accounts.users.some(user => user.disabled)) return res.status(200).json({ recorded: false });
    await db.ref(`admball/humanResults/${id}`).transaction(current => current === null
      ? { ...result, recordedAt: admin.database.ServerValue.TIMESTAMP } : undefined);
    return res.status(200).json({ recorded: true });
  } catch {
    return res.status(503).json({ error: 'Não foi possível registrar o resultado agora.' });
  }
}

async function readRanking(req, res, uid) {
  res.setHeader('Cache-Control', 'private, no-store');
  const year = new Date(Date.now() - 4 * 60 * 60 * 1000).getUTCFullYear();
  const season = req.query?.scope !== 'all';
  const page = Number(req.query?.page ?? 1);
  if (!Number.isSafeInteger(page) || page < 1) return res.status(400).json({ error: 'Página inválida.' });
  try {
    const results = db.ref('admball/humanResults');
    const start = Date.UTC(year, 0, 1, 4);
    const end = Date.UTC(year + 1, 0, 1, 4);
    const query = season ? results.orderByChild('finishedAt').startAt(start).endAt(end - 1) : results;
    const ranking = rankHumanResults((await query.once('value')).val());
    const pageSize = 20;
    const pages = Math.max(1, Math.ceil(ranking.length / pageSize));
    const current = Math.min(page, pages);
    const rows = ranking.slice((current - 1) * pageSize, current * pageSize);
    const mine = ranking.find(row => row.uid === uid);
    const names = await Promise.all([...new Set([...rows.map(row => row.uid), ...(mine ? [uid] : [])])].map(async id => {
      const name = (await db.ref(`users/${id}/name`).once('value')).val();
      return [id, typeof name === 'string' && name.trim() ? name.slice(0, 80) : 'Jogador'];
    }));
    const byId = new Map(names);
    const profile = row => ({ ...row, name: byId.get(row.uid) });
    return res.status(200).json({ year, page: current, pages, rows: rows.map(profile), mine: mine ? profile(mine) : null });
  } catch {
    return res.status(503).json({ error: 'Não foi possível carregar o ranking agora.' });
  }
}
