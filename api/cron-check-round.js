import { db } from './_shared.js';
import { syncActive2027Scores } from './_sync-live-scores-2027.js';
import { acknowledgeMatchNotifications, runRoundBettingNotifications, sendBirthdayNotifications, sendMatchNotifications } from './_push-notifications.js';

export const config = {
  maxDuration: 30
};

function withTimeout(promise, label, ms = 7000) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`Timeout em ${label} apos ${ms}ms`)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

function getDatabaseUrl() {
  return (process.env.FIREBASE_DATABASE_URL || '').replace(/\/$/, '');
}

async function firebaseRestGet(path, query = '', label = path) {
  const baseUrl = getDatabaseUrl();
  if (!baseUrl) throw new Error('FIREBASE_DATABASE_URL nao configurado.');
  const suffix = query ? `?${query}` : '';
  const response = await withTimeout(fetch(`${baseUrl}/${path}.json${suffix}`), label);
  if (!response.ok) {
    throw new Error(`${label}: Firebase REST HTTP ${response.status}`);
  }
  return response.json();
}

export default async function handler(req, res) {
  // 1. Validar autenticação do Cron
  const authHeader = req.headers.authorization;
  if (process.env.CRON_SECRET && authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    const { key } = req.query;
    if (key !== process.env.CRON_SECRET) {
      return res.status(401).json({ error: 'Não autorizado.' });
    }
  }

  if (req.query.ping === '1') {
    return res.status(200).json({
      success: true,
      mode: 'ping',
      env: {
        firebaseDatabaseUrl: Boolean(process.env.FIREBASE_DATABASE_URL),
        firebaseServiceAccount: Boolean(process.env.FIREBASE_SERVICE_ACCOUNT),
        cronSecret: Boolean(process.env.CRON_SECRET)
      },
      now: new Date().toISOString()
    });
  }

  const dryRun = req.query.dryRun === '1';
  const roundBettingOnly = req.query.roundBettingOnly === '1';
  let liveScoreSync = null;
  let birthdayPush = null;
  let roundBettingPush = null;
  const errors = [];

  try {
    roundBettingPush = await runRoundBettingNotifications({ dryRun });
  } catch (error) {
    console.error('[cron-check-round] Falha ao notificar prazos da rodada:', error);
    errors.push('Falha ao notificar prazos da rodada.');
  }

  if (roundBettingOnly) {
    const success = errors.length === 0;
    return res.status(success ? 200 : 500).json({ success, dryRun, roundBettingPush, errors });
  }

  try {
    liveScoreSync = await syncActive2027Scores({ dryRun });
    if (!dryRun && liveScoreSync?.notificationEvents?.length) {
      const allRounds = await firebaseRestGet('seasons/2027/rounds', '', 'consulta de partidas para notificações');
      await sendMatchNotifications(liveScoreSync.notificationEvents, allRounds || {});
      await acknowledgeMatchNotifications(liveScoreSync.notificationEvents);
    }
  } catch (error) {
    console.error('[cron-check-round] Falha ao sincronizar ou notificar partidas:', error);
    errors.push('Falha ao sincronizar ou notificar partidas.');
  }

  try {
    if (!dryRun && isManausTenAm()) birthdayPush = await runBirthdayPushOnce();
  } catch (error) {
    console.error('[cron-check-round] Falha ao notificar aniversários:', error);
    errors.push('Falha ao notificar aniversários.');
  }

  const success = errors.length === 0;
  return res.status(success ? 200 : 500).json({ success, dryRun, liveScoreSync, birthdayPush, roundBettingPush, errors });
}

function isManausTenAm() {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Manaus', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date()).map(({ type, value }) => [type, value]));
  return parts.hour === '10';
}

async function runBirthdayPushOnce() {
  const dateParts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Manaus', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date()).map(({ type, value }) => [type, value]));
  const dateKey = `${dateParts.year}-${dateParts.month}-${dateParts.day}`;
  const job = db.ref(`pushNotificationJobs/birthdays/${dateKey}`);
  const now = Date.now();
  const claim = await job.transaction((current) => current?.status === 'sent' || (current?.status === 'sending' && now - current.claimedAt < 15 * 60 * 1000)
    ? undefined : { status: 'sending', claimedAt: now }, undefined, false);
  if (!claim.committed) return { skipped: 'already-claimed' };
  try {
    const result = await sendBirthdayNotifications(dateKey);
    await job.set({ status: 'sent', completedAt: Date.now(), ...result });
    return result;
  } catch (error) {
    await job.set({ status: 'failed', failedAt: Date.now(), message: String(error?.message || error).slice(0, 240) });
    throw error;
  }
}
