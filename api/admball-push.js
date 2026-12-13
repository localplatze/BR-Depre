import { createHash } from 'node:crypto';
import { admin, db } from './_shared.js';

const tokens = db.ref('admball/pushDevices');
const directory = db.ref('admball/pushDirectory');
const deviceKey = token => createHash('sha256').update(token).digest('hex');
const validUid = value => typeof value === 'string' && value.length > 0 && value.length <= 128 && !/[.#$\[\]/]/.test(value);

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Método não permitido.' });
  let uid;
  try {
    uid = (await admin.auth().verifyIdToken(String(req.headers.authorization || '').replace(/^Bearer\s+/i, ''))).uid;
  } catch {
    return res.status(401).json({ error: 'Entre na sua conta.' });
  }
  const { action, token, to } = req.body || {};
  try {
    if (action === 'register' || action === 'unregister') {
      if (typeof token !== 'string' || !/^(Expo|Exponent)PushToken\[[\w-]{1,160}\]$/.test(token)) {
        return res.status(400).json({ error: 'Token inválido.' });
      }
      const device = tokens.child(deviceKey(token));
      if (action === 'register') {
        const [previous, name] = await Promise.all([
          device.once('value'), db.ref(`users/${uid}/name`).once('value'),
        ]);
        await device.set({ uid, token });
        await directory.child(uid).set({ name: String(name.val() || 'Jogador').slice(0, 80) });
        const previousUid = previous.val()?.uid;
        if (previousUid && previousUid !== uid) await cleanDirectory(previousUid);
      } else {
        await device.transaction(current => current?.uid === uid ? null : undefined);
        await cleanDirectory(uid);
      }
      return res.status(200).json({ ok: true });
    }
    if (action !== 'send-invite' || !validUid(to) || to === uid) return res.status(400).json({ error: 'Pedido inválido.' });
    const inviteRef = db.ref(`admball/invites/${to}/${uid}`);
    const [inviteSnap, availabilitySnap] = await Promise.all([
      inviteRef.once('value'), db.ref(`admball/inviteAvailability/${to}`).once('value'),
    ]);
    const invite = inviteSnap.val();
    if (!invite || invite.expiresAt <= Date.now() || availabilitySnap.val() === false) return res.status(200).json({ sent: 0 });
    const folder = invite.roomId.startsWith('p_') ? 'privateRooms' : 'rooms';
    const room = (await db.ref(`admball/${folder}/${invite.roomId}`).once('value')).val();
    if (room?.hostUid !== uid || room.status !== 'waiting') return res.status(200).json({ sent: 0 });

    const devices = (await tokens.orderByChild('uid').equalTo(to).limitToFirst(20).once('value')).val();
    if (!devices) return res.status(200).json({ sent: 0, reason: 'no_device' });
    const claimed = await inviteRef.transaction(current => {
      if (!current || current.expiresAt !== invite.expiresAt || current.expiresAt <= Date.now() || current.pushClaimed) return;
      return { ...current, pushClaimed: true };
    });
    if (!claimed.committed) return res.status(200).json({ sent: 0 });

    const entries = Object.entries(devices);
    const response = await fetch('https://exp.host/--/api/v2/push/send', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(process.env.EXPO_PUSH_ACCESS_TOKEN ? { Authorization: `Bearer ${process.env.EXPO_PUSH_ACCESS_TOKEN}` } : {}),
      },
      body: JSON.stringify(entries.map(([, entry]) => ({
        to: entry.token, title: 'Convite no ADMBall', body: 'Você recebeu um convite para jogar.',
        channelId: 'admball-invites', priority: 'high', sound: 'default',
        expiration: Math.floor(invite.expiresAt / 1000),
        data: { type: 'admball-invite', recipientUid: to },
      }))),
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) {
      console.warn('ADMBall: Expo recusou a solicitação de push', response.status);
      throw new Error('Expo push request failed');
    }
    const { data } = await response.json();
    const tickets = Array.isArray(data) ? data : [];
    await Promise.allSettled(entries.map(([key, entry], index) =>
      tickets[index]?.details?.error === 'DeviceNotRegistered'
        ? tokens.child(key).transaction(current => current?.uid === to && current.token === entry.token ? null : undefined)
        : Promise.resolve()));
    if (tickets.some(ticket => ticket.details?.error === 'DeviceNotRegistered')) await cleanDirectory(to);
    const accepted = tickets.filter(ticket => ticket.status === 'ok');
    console.info('ADMBall: resposta do Expo Push', {
      receiptIds: accepted.map(ticket => ticket.id).filter(Boolean),
      errors: tickets.filter(ticket => ticket.status === 'error').map(ticket => ticket.details?.error || 'Unknown'),
    });
    return res.status(200).json({
      sent: accepted.length,
      ...(!accepted.length ? { reason: 'provider_rejected' } : {}),
    });
  } catch {
    return res.status(503).json({ error: 'Serviço de notificações indisponível.' });
  }
}

async function cleanDirectory(uid) {
  const remaining = await tokens.orderByChild('uid').equalTo(uid).limitToFirst(1).once('value');
  if (!remaining.exists()) await directory.child(uid).remove();
}
