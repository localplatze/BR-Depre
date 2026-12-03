import { db } from './_shared.js';

const ROUND_PATH = 'seasons/2027/rounds';
const ESPN_BASE = 'https://site.api.espn.com/apis/site/v2/sports/soccer';
const LIVE_WINDOW_BEFORE_KICKOFF_MS = 30 * 60 * 1000;
const LIVE_WINDOW_AFTER_KICKOFF_MS = 6 * 60 * 60 * 1000;

export async function syncActive2027Scores({ roundKey, dryRun = false } = {}) {
  const roundsSnapshot = await db.ref(ROUND_PATH).once('value');
  const allRounds = roundsSnapshot.val() || {};
  const activeRounds = Object.entries(allRounds)
    .filter(([key, round]) => Number(round?.status) === 1 && (!roundKey || key === roundKey))
    .map(([key, data]) => ({ key, data }));

  if (!activeRounds.length) {
    return { rounds: 0, checked: 0, updated: 0, finalized: 0, review: 0, message: 'Nenhuma rodada ativa de 2027 encontrada.' };
  }

  const now = Date.now();
  const targets = [];
  const changedMatches = new Set();
  const result = { rounds: activeRounds.length, checked: 0, updated: 0, finalized: 0, review: 0, skipped: 0 };

  activeRounds.forEach(({ key, data }) => {
    asEntries(data.matches).forEach(([matchKey, match]) => {
      if (match?.apiProvider !== 'espn' || !match.apiFixtureId || !match.apiLeagueCode || match.finalResult) {
        result.skipped++;
        return;
      }
      const kickoff = toTimestamp(match.timestamp);
      if (kickoff && (now < kickoff - LIVE_WINDOW_BEFORE_KICKOFF_MS || now > kickoff + LIVE_WINDOW_AFTER_KICKOFF_MS)) {
        result.skipped++;
        return;
      }
      const espnDate = toEspnDate(match.timestamp);
      if (!espnDate) { result.skipped++; return; }
      targets.push({ roundKey: key, matchKey, match, espnDate });
    });
  });

  if (!targets.length) return { ...result, message: 'Não há partidas ESPN pendentes para sincronizar.' };

  const groups = new Map();
  targets.forEach((entry) => {
    const key = `${entry.match.apiLeagueCode}:${entry.espnDate}`;
    if (!groups.has(key)) groups.set(key, { league: entry.match.apiLeagueCode, date: entry.espnDate, entries: [] });
    groups.get(key).entries.push(entry);
  });

  const scoreboardResults = await mapConcurrent([...groups.values()], 6, async (group) => {
    try {
      const events = await fetchScoreboard(group.league, group.date);
      return { group, events, error: null };
    } catch (error) {
      console.error(`[LiveScores2027] ESPN ${group.league} ${group.date}:`, error?.message || error);
      return { group, events: [], error };
    }
  });

  const updates = {};
  scoreboardResults.forEach(({ group, events, error }) => {
    if (error) return;
    const eventsById = new Map(events.map((event) => [String(event.id), event]));
    group.entries.forEach(({ roundKey: activeKey, matchKey, match }) => {
      const event = eventsById.get(String(match.apiFixtureId));
      if (!event) return;
      result.checked++;
      const competition = event.competitions?.[0] || {};
      const competitors = competition.competitors || [];
      const home = competitors.find((item) => item.homeAway === 'home') || competitors[0] || {};
      const away = competitors.find((item) => item.homeAway === 'away') || competitors[1] || {};
      const liveStatus = getStatus(event.status?.type);
      const homeScore = parseScore(home.score);
      const awayScore = parseScore(away.score);
      const matchPath = `${ROUND_PATH}/${activeKey}/matches/${matchKey}`;
      let changed = false;

      if (match.liveStatus !== liveStatus) { updates[`${matchPath}/liveStatus`] = liveStatus; changed = true; }
      if (match.elapsed !== (event.status?.period ?? null) && event.status?.period !== undefined) { updates[`${matchPath}/elapsed`] = event.status.period; changed = true; }
      if (homeScore !== null && awayScore !== null && (match.liveScore?.home !== homeScore || match.liveScore?.away !== awayScore)) {
        updates[`${matchPath}/liveScore`] = { home: homeScore, away: awayScore };
        changed = true;
      }
      updates[`${matchPath}/lastScoreSyncAt`] = now;

      if (liveStatus === 'FT' && !(match.finalResult && match.finalResult.homeScore !== undefined && match.finalResult.awayScore !== undefined)) {
        if (requiresManualReview(event)) {
          if (match.needsManualReview !== true) {
            updates[`${matchPath}/needsManualReview`] = true;
            updates[`${matchPath}/manualReviewReason`] = 'A ESPN indicou prorrogação ou disputa de pênaltis. Confira o placar do tempo regulamentar antes de confirmar.';
            changed = true;
          }
          result.review++;
        } else if (homeScore !== null && awayScore !== null) {
          updates[`${matchPath}/finalResult`] = { homeScore, awayScore };
          updates[`${matchPath}/finalResultSource`] = 'espn';
          updates[`${matchPath}/finalResultConfirmedAt`] = now;
          updates[`${matchPath}/needsManualReview`] = false;
          updates[`${matchPath}/manualReviewReason`] = null;
          changed = true;
          result.finalized++;
        }
      }
      if (changed) changedMatches.add(`${activeKey}/${matchKey}`);
    });
  });

  result.updated = changedMatches.size;

  if (!dryRun && Object.keys(updates).length) {
    activeRounds.forEach(({ key }) => {
      if (targets.some((target) => target.roundKey === key)) updates[`${ROUND_PATH}/${key}/lastScoreSyncAt`] = now;
    });
    await db.ref().update(updates);
  }

  return { ...result, dryRun, message: dryRun ? 'Prévia da sincronização concluída.' : 'Sincronização da rodada ativa concluída.' };
}

function asEntries(value) {
  if (Array.isArray(value)) return value.map((match, index) => [String(index), match]).filter(([, match]) => Boolean(match));
  return Object.entries(value || {}).filter(([, match]) => Boolean(match));
}

function toTimestamp(value) {
  const timestamp = typeof value === 'number' ? value : Date.parse(value || '');
  return Number.isFinite(timestamp) ? timestamp : 0;
}

function toEspnDate(timestamp) {
  const date = new Date(toTimestamp(timestamp));
  if (!Number.isFinite(date.getTime())) return '';
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Manaus', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return `${values.year}${values.month}${values.day}`;
}

function parseScore(value) {
  if (value === undefined || value === null || value === '') return null;
  const parsed = Number(value);
  return Number.isInteger(parsed) ? parsed : null;
}

function getStatus(status = {}) {
  const name = String(status.name || '').toUpperCase();
  if (name.includes('POSTPONED')) return 'PST';
  if (name.includes('CANCEL')) return 'CANC';
  if (status.completed || name.includes('FINAL') || status.state === 'post') return 'FT';
  if (name.includes('HALFTIME')) return 'HT';
  if (status.state === 'in' || name.includes('IN_PROGRESS')) return 'LIVE';
  return 'NS';
}

function requiresManualReview(event) {
  const status = event.status || {};
  const type = status.type || {};
  const details = [type.name, type.description, type.detail, type.shortDetail, status.displayClock, status.period, ...(event.competitions?.[0]?.notes || []).map((note) => note.headline)]
    .filter(Boolean).join(' ').toLowerCase();
  return /extra.?time|after extra|penalt|shoot.?out|\baet\b|\bpen\b/.test(details);
}

async function fetchScoreboard(league, date) {
  const url = new URL(`${ESPN_BASE}/${encodeURIComponent(league)}/scoreboard`);
  url.searchParams.set('dates', date);
  url.searchParams.set('limit', '200');
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 7000);
  try {
    const response = await fetch(url, { headers: { Accept: 'application/json' }, signal: controller.signal });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const payload = await response.json();
    return payload.events || [];
  } finally { clearTimeout(timeout); }
}

async function mapConcurrent(values, limit, mapper) {
  const output = new Array(values.length);
  let index = 0;
  const workers = Array.from({ length: Math.min(limit, values.length) }, async () => {
    while (index < values.length) {
      const current = index++;
      output[current] = await mapper(values[current]);
    }
  });
  await Promise.all(workers);
  return output;
}
