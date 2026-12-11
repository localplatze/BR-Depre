import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { admin, db } from './_shared.js';
import { CHALLENGE_KICKS, challengeKick, challengeTopTen } from '../admball/penalty-challenge.js';

const ranking = db.ref('admball/penaltyChallengeTop');
const sign = data => createHmac('sha256', process.env.ADMBALL_PENALTY_SECRET ||
  JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT).private_key).update('admball-penalty-v1:').update(data).digest();

function seal(state) {
  const payload = Buffer.from(JSON.stringify(state)).toString('base64url');
  return payload + '.' + sign(payload).toString('base64url');
}

function readState(token, uid) {
  if (typeof token !== 'string' || !/^[\w-]{1,600}\.[\w-]{43}$/.test(token)) return null;
  const [payload, signature] = token.split('.');
  if (!timingSafeEqual(sign(payload), Buffer.from(signature, 'base64url'))) return null;
  const state = JSON.parse(Buffer.from(payload, 'base64url').toString());
  return state.uid === uid && state.expires > Date.now() ? state : null;
}

async function publicRanking() {
  const snapshot = await ranking.once('value');
  return Promise.all(challengeTopTen(Object.values(snapshot.val() || {})).map(async row => {
    const user = db.ref(`users/${row.uid}`);
    const fields = ['name', 'customTeamName', 'shieldConfig', 'customShield', 'useCustomShield',
      'shieldUrl', 'favoriteTeam', 'teamImage', 'avatarConfig'];
    const values = await Promise.all(fields.map(field => user.child(field).once('value').then(s => s.val())));
    const profile = Object.fromEntries(fields.map((field, i) => [field, values[i]]));
    const config = profile.shieldConfig || profile.customShield?.config;
    const initial = String(profile.customTeamName || profile.name || 'Jogador').slice(0, 60);
    return {
      points: row.points, date: row.date, name: String(profile.name || 'Jogador').slice(0, 60),
      avatarConfig: profile.avatarConfig,
      shield: profile.useCustomShield && config ? { config, initials: initial } : {
        url: (profile.useCustomShield && typeof profile.customShield === 'string' && profile.customShield)
          || profile.shieldUrl || profile.favoriteTeam?.logo || profile.teamImage || null,
      },
    };
  }));
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Método não permitido.' });
  const bearer = /^Bearer (.+)$/i.exec(req.headers.authorization || '')?.[1];
  let user;
  try {
    if (bearer) user = await admin.auth().verifyIdToken(bearer);
  } catch { /* Report the same sign-in error for every invalid credential. */ }
  if (!user) return res.status(401).json({ error: 'Entre novamente para continuar.' });

  try {
    const { action, token, choice } = req.body || {};
    if (action === 'ranking') return res.json({ ranking: await publicRanking() });
    if (action === 'start') return res.json({ token: seal({
      uid: user.uid, seed: randomBytes(16).toString('hex'), expires: Date.now() + 15 * 60_000,
      round: 0, points: 0, previous: 0,
    }) });
    const state = readState(token, user.uid);
    if (!state) return res.status(400).json({ error: 'Desafio expirado. Comece uma nova tentativa.' });
    if (action === 'kick' && state.round < CHALLENGE_KICKS) {
      const bounds = { x: [-1, 1], y: [-1, 1], power: [.16, 1], spin: [-1, 1] };
      if (!choice || !Object.entries(bounds).every(([key, [min, max]]) =>
        Number.isFinite(choice[key]) && choice[key] >= min && choice[key] <= max)) {
        return res.status(400).json({ error: 'Cobrança inválida. Tente novamente.' });
      }
      let draw = 0;
      const random = () => sign(`${state.seed}:${state.round}:${draw++}`).readUInt32BE() / 2 ** 32;
      const result = challengeKick(choice, state.previous, random);
      state.round++;
      state.previous = (state.previous + choice.x) / 2;
      state.points += result.points;
      if (state.round === CHALLENGE_KICKS) state.date = Date.now();
      return res.json({ ...result, total: state.points, token: seal(state) });
    }
    if (action === 'finish' && state.round === CHALLENGE_KICKS) {
      const uid = user.uid;
      const candidate = { uid, points: state.points, date: state.date };
      await ranking.transaction(current => {
        const entries = Object.values(current || {});
        if (entries.some(row => row.uid === uid && (row.points > candidate.points ||
          row.points === candidate.points && row.date <= candidate.date))) return;
        return challengeTopTen([...entries.filter(row => row.uid !== uid), candidate]);
      }, undefined, false);
      const entries = challengeTopTen(Object.values((await ranking.once('value')).val() || {}));
      const place = entries.findIndex(row => row.uid === uid && row.points === state.points && row.date === state.date) + 1;
      return res.json({ place });
    }
    return res.status(400).json({ error: 'Operação inválida para este desafio.' });
  } catch (error) {
    console.error('[ADMBallPenalty]', error?.message);
    return res.status(500).json({ error: 'O desafio está indisponível. Tente novamente.' });
  }
}
