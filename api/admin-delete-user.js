import { admin, db } from './_shared.js';

const CLEANUP_ROOTS = ['users', 'privateUsers', 'seasons', 'tournaments', 'rounds', 'hallOfFame', 'appHome', 'rivalRequests'];
const USER_REFERENCE_FIELDS = new Set(['uid', 'userId', 'playerId', 'participantId', 'winnerId', 'runnerUpId', 'championId', 'ownerUid']);

export default async function handler(req, res) {
  const origin = req.headers.origin || '';
  if (isAllowedOrigin(origin)) res.setHeader('Access-Control-Allow-Origin', origin);
  res.setHeader('Vary', 'Origin');
  res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Método não permitido.' });

  try {
    const token = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
    if (!token) return res.status(401).json({ error: 'Autenticação necessária.' });
    const caller = await admin.auth().verifyIdToken(token);
    const callerProfile = await db.ref(`users/${caller.uid}/isAdmin`).once('value');
    if (callerProfile.val() !== true) return res.status(403).json({ error: 'Apenas administradores podem remover contas.' });

    const targetUid = String(req.body?.uid || '').trim();
    if (!/^[A-Za-z0-9_-]{1,128}$/.test(targetUid)) return res.status(400).json({ error: 'Identificador de conta inválido.' });
    if (targetUid === caller.uid) return res.status(400).json({ error: 'Não é permitido excluir a própria conta por este painel.' });

    const snapshots = await Promise.all(CLEANUP_ROOTS.map((root) => db.ref(root).once('value')));
    const updates = {};
    snapshots.forEach((snapshot, index) => collectRemovalPaths(snapshots[index].val(), CLEANUP_ROOTS[index], targetUid, updates));

    // Leave the database free of UID keyed profiles, memberships, predictions, standings, and awards.
    if (Object.keys(updates).length) await db.ref().update(updates);

    let authAccountDeleted = false;
    try {
      await admin.auth().deleteUser(targetUid);
      authAccountDeleted = true;
    } catch (error) {
      if (error.code !== 'auth/user-not-found') {
        return res.status(502).json({ error: 'Dados removidos do banco, mas não consegui excluir a conta do Authentication. Tente novamente.', databaseCleaned: true });
      }
    }

    return res.status(200).json({ success: true, databaseCleaned: true, authAccountDeleted, removedPaths: Object.keys(updates).length });
  } catch (error) {
    console.error('[AdminDeleteUser] Falha ao remover conta:', error?.message || error);
    return res.status(500).json({ error: 'Não foi possível excluir a conta com segurança.' });
  }
}

function isAllowedOrigin(origin) {
  if (!origin) return false;
  try {
    const url = new URL(origin);
    return url.origin === 'https://brdadepre.vercel.app'
      || (url.protocol === 'https:' && url.hostname.endsWith('.vercel.app'))
      || ['localhost', '127.0.0.1'].includes(url.hostname);
  } catch {
    return false;
  }
}

function collectRemovalPaths(value, path, uid, updates) {
  if (Array.isArray(value)) {
    if (value.some((item) => item === uid || (item && typeof item === 'object' && !Array.isArray(item) && [...USER_REFERENCE_FIELDS].some((field) => item[field] === uid)))) {
      updates[path] = value.filter((item) => item !== uid && !(item && typeof item === 'object' && !Array.isArray(item) && [...USER_REFERENCE_FIELDS].some((field) => item[field] === uid)));
      return;
    }
    value.forEach((item, index) => collectRemovalPaths(item, `${path}/${index}`, uid, updates));
    return;
  }
  if (!value || typeof value !== 'object') return;

  Object.entries(value).forEach(([key, child]) => {
    const childPath = `${path}/${key}`;
    if (key === uid || (USER_REFERENCE_FIELDS.has(key) && child === uid)) {
      updates[childPath] = null;
      return;
    }
    collectRemovalPaths(child, childPath, uid, updates);
  });
}
