import { db } from './_shared.js';

const DEVICE_PATH = 'admball/pushDevices';
const EXPO_URL = 'https://exp.host/--/api/v2/push/send';

export async function sendUserNotifications({ recipients, title, category, data = {}, channelId = 'default' }) {
  const devices = (await db.ref(DEVICE_PATH).once('value')).val() || {};
  const byUid = new Map();
  Object.entries(devices).forEach(([key, device]) => {
    if (!device?.uid || !device?.token) return;
    if (!byUid.has(device.uid)) byUid.set(device.uid, []);
    byUid.get(device.uid).push({ key, token: device.token });
  });

  const usersSnapshot = await db.ref('users').once('value');
  const users = usersSnapshot.val() || {};
  const now = Date.now();
  const updates = {};
  const messages = [];
  const recipientsByUid = new Map(recipients.map((item) => [item.uid, item]));
  recipientsByUid.forEach((recipient, uid) => {
    const user = users[uid] || {};
    if (user.notificationPreferences?.[category] === false) return;
    const userDevices = byUid.get(uid) || [];
    if (!userDevices.length) return;
    const body = String(recipient.body || '').trim();
    if (!body) return;
    const id = db.ref(`users/${uid}/notifications/2027`).push().key;
    updates[`users/${uid}/notifications/2027/${id}`] = { title, body, category, sentAt: now, read: false, ...data };
    userDevices.forEach(({ token }) => messages.push({ to: token, title, body, sound: 'default', priority: 'high', channelId, data: { type: category, ...data } }));
  });
  if (!messages.length) return { sent: 0 };
  await db.ref().update(updates);
  let accepted = 0;
  for (let index = 0; index < messages.length; index += 100) {
    const batch = messages.slice(index, index + 100);
    const response = await fetch(EXPO_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(process.env.EXPO_PUSH_ACCESS_TOKEN ? { Authorization: `Bearer ${process.env.EXPO_PUSH_ACCESS_TOKEN}` } : {}) },
      body: JSON.stringify(batch),
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) throw new Error(`Expo Push respondeu HTTP ${response.status}`);
    const result = await response.json();
    const tickets = Array.isArray(result.data) ? result.data : [result.data];
    accepted += tickets.filter((ticket) => ticket?.status === 'ok').length;
    const stale = tickets.map((ticket, ticketIndex) => ticket?.details?.error === 'DeviceNotRegistered' ? batch[ticketIndex]?.to : null).filter(Boolean);
    if (stale.length) {
      await Promise.all(Object.entries(devices).filter(([, device]) => stale.includes(device?.token)).map(([key, device]) =>
        db.ref(`${DEVICE_PATH}/${key}`).transaction((current) => current?.token === device.token ? null : undefined)));
    }
  }
  return { sent: accepted };
}

export async function sendBirthdayNotifications(dateKey) {
  const [usersSnapshot, privateSnapshot] = await Promise.all([
    db.ref('users').once('value'), db.ref('privateUsers').once('value'),
  ]);
  const users = usersSnapshot.val() || {};
  const privateUsers = privateSnapshot.val() || {};
  const birthdays = Object.entries(privateUsers).flatMap(([uid, record]) => {
    const birthDate = String(record?.profile?.birthDate || '');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(birthDate) || birthDate.slice(5) !== dateKey.slice(5)) return [];
    const profile = users[uid] || {};
    return [{ uid, name: String(profile.name || 'Jogador').trim(), avatarConfig: profile.avatarConfig || {} }];
  });
  if (!birthdays.length) return { sent: 0, birthdays: 0 };

  let sent = 0;
  for (const birthday of birthdays) {
    const name = birthday.name.split(/\s+/)[0] || 'Jogador';
    const nameKey = normalizeName(birthday.name);
    const feminine = birthday.avatarConfig?.presentation === 'feminino' || /\btais\b/.test(nameKey);
    const ian = /\bian\b/.test(nameKey);
    const elian = nameKey === 'elian souza';
    const recipients = Object.keys(users).map((uid) => ({
      uid,
      body: uid === birthday.uid
        ? elian ? `Parabéns, ${birthday.name}! Feliz aniversário, ADM!`
          : feminine ? `Feliz aniversário, ${name}! Que seu dia seja lindo e cheio de carinho 💚`
            : ian ? `Feliz aniversário, ${name}! Que Deus o abençoe muito neste novo ciclo!`
              : `Parabéns ${birthday.name}, você merece pika! Feliz aniversário`
        : elian ? `Ordem do dia: parabenizar o ADM Elian Souza pelo aniversário. Sem desculpas.`
          : feminine ? `Hoje é aniversário da ${name}! Mande carinho e parabéns para ela 💚`
            : ian ? `Hoje é aniversário do Ian! Não esqueça de mandar os parabéns para ele.`
              : `Não esqueça da pika do nosso amigo ${birthday.name} pelo seu aniversário`,
    }));
    const result = await sendUserNotifications({ recipients, title: uidTitle(birthday), category: 'birthday', data: { birthdayUid: birthday.uid, date: dateKey }, channelId: 'default' });
    sent += result.sent;
  }
  return { sent, birthdays: birthdays.length };
}

export async function sendMatchNotifications(events, rounds = {}) {
  if (!events?.length) return { sent: 0 };
  const recipients = Object.keys((await db.ref('users').once('value')).val() || {}).map((uid) => ({ uid, body: '' }));
  const completed = events.filter((event) => event.type === 'matchEnd');
  const other = events.filter((event) => event.type !== 'matchEnd');
  let sent = 0;
  if (completed.length) {
    if (completed.length === 1) {
      const event = completed[0];
      const match = rounds[event.roundKey]?.matches?.[event.matchKey] || {};
      const score = event.score || match.liveScore || match.finalResult || {};
      const home = match.homeTeamName || match.externalHomeName || 'Mandante';
      const away = match.awayTeamName || match.externalAwayName || 'Visitante';
      recipients.forEach((recipient) => { recipient.body = `Fim de jogo: ${home} ${score.home ?? score.homeScore ?? 0} x ${score.away ?? score.awayScore ?? 0} ${away}.`; });
    } else recipients.forEach((recipient) => { recipient.body = 'Mais de um jogo da rodada foi encerrado. Confira os placares no app.'; });
    sent += (await sendUserNotifications({ recipients, title: 'Jogo encerrado', category: 'result', data: { event: 'match_end' } })).sent;
  }
  for (const event of other) {
    const match = rounds[event.roundKey]?.matches?.[event.matchKey] || {};
    const home = match.homeTeamName || match.externalHomeName || 'Mandante';
    const away = match.awayTeamName || match.externalAwayName || 'Visitante';
    const score = event.score || match.liveScore || {};
    const body = event.type === 'matchStart' ? `${home} x ${away} começou. Acompanhe no app.`
      : `Gol! ${home} ${score.home ?? 0} x ${score.away ?? 0} ${away}.`;
    sent += (await sendUserNotifications({ recipients: recipients.map(({ uid }) => ({ uid, body })), title: event.type === 'matchStart' ? 'Partida iniciada' : 'Gol!', category: 'result', data: { event: event.type, roundKey: event.roundKey, matchKey: event.matchKey } })).sent;
  }
  return { sent };
}

export async function acknowledgeMatchNotifications(events) {
  await Promise.all((events || []).map(({ roundKey, matchKey }) =>
    db.ref(`notificationEventState/2027/${roundKey}/${matchKey}/pendingEvent`).remove()));
}

function normalizeName(value) { return String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim(); }
function uidTitle(birthday) { return `🎂 Aniversário: ${birthday.name}`; }
