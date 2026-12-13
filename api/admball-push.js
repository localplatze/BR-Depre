import { createHash } from 'node:crypto';
import { admin, db } from './_shared.js';
import { sendUserNotifications } from './_push-notifications.js';

const tokens = db.ref('admball/pushDevices');
const directory = db.ref('admball/pushDirectory');
const deviceKey = token => createHash('sha256').update(token).digest('hex');
const validUid = value => typeof value === 'string' && value.length > 0 && value.length <= 128 && !/[.#$\[\]/]/.test(value);

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Método não permitido.' });
  const { action, token, to } = req.body || {};
  const sendingInvite = action === 'send-invite';
  const skipped = reason => {
    console.info('ADMBall Push: envio ignorado', { reason });
    return res.status(200).json({ sent: 0, reason });
  };
  let stage = 'auth';
  let uid;
  try {
    uid = (await admin.auth().verifyIdToken(String(req.headers.authorization || '').replace(/^Bearer\s+/i, ''))).uid;
  } catch (error) {
    if (sendingInvite) console.warn('ADMBall Push: falha', { stage, code: error?.code });
    return res.status(401).json({ error: 'Entre na sua conta.' });
  }
  try {
    if (action === 'round-closed') {
      stage = 'round_close_auth';
      if ((await db.ref(`users/${uid}/isAdmin`).once('value')).val() !== true) return res.status(403).json({ error: 'Apenas administradores podem concluir rodadas.' });
      const { roundKey, roundNumber } = req.body || {};
      if (typeof roundKey !== 'string' || !/^[\w-]{1,128}$/.test(roundKey)) return res.status(400).json({ error: 'Rodada inválida.' });
      const marker = db.ref(`pushNotificationJobs/rounds/2027/${roundKey}`);
      const claim = await marker.transaction((current) => current?.status === 'sent' || (current?.status === 'sending' && Date.now() - current.claimedAt < 10 * 60 * 1000)
        ? undefined : { status: 'sending', claimedAt: Date.now() }, undefined, false);
      if (!claim.committed) return res.status(200).json({ ok: true, skipped: 'already-sent' });
      try {
        const users = (await db.ref('users').once('value')).val() || {};
        const recipients = Object.keys(users).map((recipientUid) => ({ uid: recipientUid, body: `A rodada ${roundNumber || ''} foi encerrada pelo administrador. Confira a pontuação e a classificação no app.` }));
        const result = await sendUserNotifications({ recipients, title: 'Rodada encerrada', category: 'competition', data: { event: 'round_closed', roundKey } });
        await marker.set({ status: 'sent', completedAt: Date.now(), ...result });
        return res.status(200).json({ ok: true, ...result });
      } catch (error) {
        await marker.set({ status: 'failed', failedAt: Date.now() });
        throw error;
      }
    }
    stage = 'device_registration';
    if (action === 'register' || action === 'unregister') {
      if (typeof token !== 'string' || !/^(Expo|Exponent)PushToken\[[\w-]{1,160}\]$/.test(token)) {
        return res.status(400).json({ error: 'Token inválido.' });
      }
      const device = tokens.child(deviceKey(token));
      if (action === 'register') {
        const [previous, name, team] = await Promise.all([
          device.once('value'),
          db.ref(`users/${uid}/name`).once('value'),
          db.ref(`users/${uid}/customTeamName`).once('value'),
        ]);
        await device.set({ uid, token });
        const label = [name.val(), team.val()]
          .filter(value => typeof value === 'string')
          .map(value => value.trim())
          .find(value => value && !/^jogador$/i.test(value));
        await directory.child(uid).set({ name: (label || '').slice(0, 80) });
        const previousUid = previous.val()?.uid;
        if (previousUid && previousUid !== uid) await cleanDirectory(previousUid);
      } else {
        await device.transaction(current => current?.uid === uid ? null : undefined);
        await cleanDirectory(uid);
      }
      return res.status(200).json({ ok: true });
    }
    if (action !== 'send-invite' || !validUid(to) || to === uid) return res.status(400).json({ error: 'Pedido inválido.' });
    stage = 'invite_lookup';
    const inviteRef = db.ref(`admball/invites/${to}/${uid}`);
    const [inviteSnap, availabilitySnap] = await Promise.all([
      inviteRef.once('value'), db.ref(`admball/inviteAvailability/${to}`).once('value'),
    ]);
    const invite = inviteSnap.val();
    if (!invite || invite.expiresAt <= Date.now()) return skipped('invite_unavailable');
    if (availabilitySnap.val() === false) return skipped('recipient_unavailable');
    stage = 'room_lookup';
    const folder = invite.roomId.startsWith('p_') ? 'privateRooms' : 'rooms';
    const room = (await db.ref(`admball/${folder}/${invite.roomId}`).once('value')).val();
    if (room?.hostUid !== uid || room.status !== 'waiting') return skipped('room_unavailable');

    stage = 'device_lookup';
    const devices = (await tokens.orderByChild('uid').equalTo(to).limitToFirst(20).once('value')).val();
    if (!devices) return skipped('no_device');
    stage = 'invite_claim';
    let claimReason = 'invite_unavailable';
    const claimed = await inviteRef.transaction(current => {
      // An empty local cache can be passed in before the server checks the transaction.
      if (current === null) {
        claimReason = 'invite_unavailable';
        return null;
      }
      if (current.roomId !== invite.roomId || current.expiresAt !== invite.expiresAt) {
        claimReason = 'invite_changed';
        return;
      }
      if (current.expiresAt <= Date.now()) {
        claimReason = 'invite_expired';
        return;
      }
      if (current.pushClaimed) {
        claimReason = 'invite_already_claimed';
        return;
      }
      return { ...current, pushClaimed: true };
    }, undefined, false);
    if (!claimed.committed || claimed.snapshot.val()?.pushClaimed !== true) return skipped(claimReason);

    const entries = Object.entries(devices);
    stage = 'expo_send';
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
  } catch (error) {
    console.warn('ADMBall Push: falha', { stage, code: error?.code || error?.cause?.code || error?.name });
    return res.status(503).json({ error: 'Serviço de notificações indisponível.' });
  }
}

async function cleanDirectory(uid) {
  const remaining = await tokens.orderByChild('uid').equalTo(uid).limitToFirst(1).once('value');
  if (!remaining.exists()) await directory.child(uid).remove();
}
