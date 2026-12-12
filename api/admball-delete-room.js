import { admin, db } from './_shared.js';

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
    const roomId = String(req.body?.roomId || '').trim();
    if (!/^[A-Za-z0-9_-]{1,128}$/.test(roomId)) return res.status(400).json({ error: 'Identificador de sala inválido.' });

    const privateRoom = /^p_[a-f0-9]{32}$/.test(roomId);
    const roomPath = `admball/${privateRoom ? 'privateRooms' : 'rooms'}/${roomId}`;
    const signalPath = `admball/${privateRoom ? 'privateSignals' : 'signals'}/${roomId}`;
    const roomRef = db.ref(roomPath);
    const [roomSnapshot, adminSnapshot] = await Promise.all([
      roomRef.once('value'),
      db.ref(`users/${caller.uid}/isAdmin`).once('value'),
    ]);
    const room = roomSnapshot.val();
    if (!room) return res.status(404).json({ error: 'Esta sala já foi encerrada.' });
    if (room.tournamentId) return res.status(409).json({ error: 'Use a chave para concluir um confronto do campeonato.' });
    const isHost = room.hostUid === caller.uid;
    const isAdmin = adminSnapshot.val() === true;
    if (!isHost && !isAdmin) return res.status(403).json({ error: 'Somente o anfitrião ou um administrador pode apagar esta sala.' });

    await db.ref().update({
      [roomPath]: null,
      [signalPath]: null,
    });
    return res.status(200).json({ success: true });
  } catch (error) {
    console.error('[ADMBallDeleteRoom] Falha ao apagar sala:', error?.message || error);
    const status = error?.code === 'auth/id-token-expired' || error?.code === 'auth/argument-error' ? 401 : 500;
    return res.status(status).json({ error: status === 401 ? 'Sua sessão expirou. Entre novamente.' : 'Não foi possível apagar a sala agora.' });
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
