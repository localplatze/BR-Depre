import { db } from './_shared.js';

const ROUND_PATH = 'seasons/2027/rounds';
const ESPN_BASE = 'https://site.api.espn.com/apis/site/v2/sports/soccer';
const LIVE_WINDOW_BEFORE_KICKOFF_MS = 30 * 60 * 1000;
const LIVE_WINDOW_AFTER_KICKOFF_MS = 24 * 60 * 60 * 1000;

export async function syncActive2027Scores({ roundKey, dryRun = false } = {}) {
  const roundsSnapshot = await db.ref(ROUND_PATH).once('value');
  const allRounds = roundsSnapshot.val() || {};
  const activeRounds = Object.entries(allRounds)
    .filter(([key, round]) => Number(round?.status) === 1 && (!roundKey || key === roundKey))
    .map(([key, data]) => ({ key, data }));

  if (!activeRounds.length) {
    return { rounds: 0, checked: 0, updated: 0, finalized: 0, review: 0, notificationEvents: dryRun ? [] : await readPendingNotificationEvents(), message: 'Nenhuma rodada ativa de 2027 encontrada.' };
  }

  const now = Date.now();
  const targets = [];
  const changedMatches = new Set();
  const result = { rounds: activeRounds.length, checked: 0, updated: 0, finalized: 0, review: 0, playerStatsUpdated: 0, skipped: 0 };

  activeRounds.forEach(({ key, data }) => {
    asEntries(data.matches).forEach(([matchKey, match]) => {
      const pendingPlayerStats = !match?.playerGoalSynced || ['LIVE', 'HT'].includes(match?.liveStatus);
      if (match?.apiProvider !== 'espn' || !match.apiFixtureId || !match.apiLeagueCode || (match.finalResult && !pendingPlayerStats)) {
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

  if (!targets.length) return { ...result, notificationEvents: dryRun ? [] : await readPendingNotificationEvents(), message: 'Não há partidas ESPN pendentes para sincronizar.' };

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
  const observedEvents = [];
  const summaryTargets = [];
  const changedRounds = new Set();
  const statusByRound = new Map(activeRounds.map(({ key, data }) => [key, Object.fromEntries(asEntries(data.matches).map(([matchKey, match]) => [matchKey, match?.liveStatus || 'NS']))]));
  const syncedByRound = new Map(activeRounds.map(({ key, data }) => [key, Object.fromEntries(asEntries(data.matches).map(([matchKey, match]) => [matchKey, match?.playerGoalSynced === true]))]));
  const scoreDataByRound = new Map(activeRounds.map(({ key, data }) => [key, { previous: data.playerGoals || {}, previousByMatch: data.playerGoalsByMatch || {}, nextByMatch: { ...(data.playerGoalsByMatch || {}) } }]));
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
      observedEvents.push({ roundKey: activeKey, matchKey, liveStatus, score: { home: homeScore, away: awayScore } });
      const matchPath = `${ROUND_PATH}/${activeKey}/matches/${matchKey}`;
      let changed = false;
      statusByRound.get(activeKey)[matchKey] = liveStatus;

      if (match.liveStatus !== liveStatus) { updates[`${matchPath}/liveStatus`] = liveStatus; changed = true; }
      if (match.elapsed !== (event.status?.period ?? null) && event.status?.period !== undefined) { updates[`${matchPath}/elapsed`] = event.status.period; changed = true; }
      const liveClock = String(event.status?.displayClock || event.status?.clock || '');
      if (match.liveClock !== liveClock) { updates[`${matchPath}/liveClock`] = liveClock || null; changed = true; }
      if (homeScore !== null && awayScore !== null && (match.liveScore?.home !== homeScore || match.liveScore?.away !== awayScore)) {
        updates[`${matchPath}/liveScore`] = { home: homeScore, away: awayScore };
        changed = true;
      }
      if (['LIVE', 'HT', 'FT'].includes(liveStatus) && (!match.playerGoalSynced || ['LIVE', 'HT'].includes(liveStatus))) {
        summaryTargets.push({ roundKey: activeKey, matchKey, match, league: group.league, eventId: String(event.id), liveStatus });
      }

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
      if (changed) {
        updates[`${matchPath}/lastScoreSyncAt`] = now;
        changedMatches.add(`${activeKey}/${matchKey}`);
        changedRounds.add(activeKey);
      }
    });
  });

  const summaries = await mapConcurrent(summaryTargets, 6, async (target) => {
    try {
      const summary = await fetchSummary(target.league, target.eventId);
      return { target, stats: playerStatsFromSummary(summary), error: null };
    } catch (error) {
      console.error(`[LiveScores2027] ESPN resumo ${target.league}/${target.eventId}:`, error?.message || error);
      return { target, stats: null, error };
    }
  });

  summaries.forEach(({ target, stats, error }) => {
    if (error || !stats) return;
    const { roundKey: activeKey, matchKey, liveStatus } = target;
    const roundPath = `${ROUND_PATH}/${activeKey}`;
    const matchPath = `${roundPath}/matches/${matchKey}`;
    const roundStats = scoreDataByRound.get(activeKey);
    roundStats.nextByMatch[matchKey] = stats;
    const statsChanged = !samePlayerStats(roundStats.previousByMatch[matchKey], stats);
    if (statsChanged) {
      updates[`${roundPath}/playerGoalsByMatch/${matchKey}`] = Object.keys(stats).length ? stats : null;
      updates[`${matchPath}/playerGoalSyncAt`] = now;
      updates[`${matchPath}/lastScoreSyncAt`] = now;
      changedRounds.add(activeKey);
      result.playerStatsUpdated++;
    }
    if (liveStatus === 'FT' && !syncedByRound.get(activeKey)[matchKey]) {
      updates[`${matchPath}/playerGoalSynced`] = true;
      syncedByRound.get(activeKey)[matchKey] = true;
      updates[`${matchPath}/lastScoreSyncAt`] = now;
      changedRounds.add(activeKey);
    }
  });

  const notificationEvents = [];
  if (!dryRun) await Promise.all(observedEvents.map(async (current) => {
    const stateRef = db.ref(`notificationEventState/2027/${current.roundKey}/${current.matchKey}`);
    const transaction = await stateRef.transaction((previous) => {
      if (!previous) return { status: current.liveStatus, score: current.score, initializedAt: now };
      const next = { status: current.liveStatus, score: current.score, updatedAt: now };
      let type = null;
      if (current.liveStatus === 'LIVE' && !['LIVE', 'HT', 'FT'].includes(previous.status)) type = 'matchStart';
      if (current.score.home !== null && current.score.away !== null && previous.score
          && (previous.score.home !== current.score.home || previous.score.away !== current.score.away)) type = 'goal';
      if (current.liveStatus === 'FT' && previous.status !== 'FT') type = 'matchEnd';
      if (previous.pendingEvent) next.pendingEvent = previous.pendingEvent;
      else if (type) next.pendingEvent = { type, score: current.score, createdAt: now };
      return next;
    }, undefined, false);
    const value = transaction.snapshot.val();
    if (transaction.committed && value?.pendingEvent) notificationEvents.push({ ...value.pendingEvent, roundKey: current.roundKey, matchKey: current.matchKey });
  }));
  const pendingEvents = await readPendingNotificationEvents();
  const knownEvents = new Set(notificationEvents.map(({ roundKey, matchKey }) => `${roundKey}/${matchKey}`));
  pendingEvents.forEach((event) => { if (!knownEvents.has(`${event.roundKey}/${event.matchKey}`)) notificationEvents.push(event); });

  for (const { key, data } of activeRounds) {
    const roundPath = `${ROUND_PATH}/${key}`;
    const roundStats = scoreDataByRound.get(key);
    if (summaries.some(({ target, error }) => target.roundKey === key && !error)) {
      const aggregate = aggregatePlayerGoals(roundStats.previous, roundStats.nextByMatch, now);
      if (!samePlayerStats(roundStats.previous, aggregate)) {
        updates[`${roundPath}/playerGoals`] = Object.keys(aggregate).length ? aggregate : null;
        changedRounds.add(key);
      }
    }
    const espnMatches = asEntries(data.matches).filter(([, match]) => match?.apiProvider === 'espn' && match.apiFixtureId);
    const complete = espnMatches.length > 0 && espnMatches.every(([matchKey]) => {
      const status = statusByRound.get(key)[matchKey];
      return status === 'CANC' || status === 'PST' || (status === 'FT' && syncedByRound.get(key)[matchKey] === true);
    });
    if (data.playerGoalSyncComplete !== complete) {
      updates[`${roundPath}/playerGoalSyncComplete`] = complete;
      changedRounds.add(key);
    }
  }

  result.updated = changedMatches.size;

  if (!dryRun && Object.keys(updates).length) {
    changedRounds.forEach((key) => { updates[`${ROUND_PATH}/${key}/lastScoreSyncAt`] = now; });
    await db.ref().update(updates);
  }

  return { ...result, notificationEvents, dryRun, message: dryRun ? 'Prévia da sincronização concluída.' : 'Sincronização da rodada ativa concluída.' };
}

async function readPendingNotificationEvents() {
  const output = [];
  const snapshot = await db.ref('notificationEventState/2027').once('value');
  Object.entries(snapshot.val() || {}).forEach(([roundKey, matches]) => {
    Object.entries(matches || {}).forEach(([matchKey, state]) => {
      if (state?.pendingEvent?.type) output.push({ ...state.pendingEvent, roundKey, matchKey });
    });
  });
  return output;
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

async function fetchSummary(league, eventId) {
  const url = new URL(`${ESPN_BASE}/${encodeURIComponent(league)}/summary`);
  url.searchParams.set('event', eventId);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 7000);
  try {
    const response = await fetch(url, { headers: { Accept: 'application/json' }, signal: controller.signal });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return await response.json();
  } finally { clearTimeout(timeout); }
}

function playerStatsFromSummary(summary) {
  const stats = {};
  if (!Array.isArray(summary?.keyEvents)) throw new Error('Resumo ESPN sem eventos de gol.');
  const events = summary.keyEvents;
  events.forEach((event) => {
    const type = String(event?.type?.type || event?.type?.text || '').toLowerCase();
    const text = String(event?.text || event?.description || '').toLowerCase();
    if (!(event?.scoringPlay || type.includes('goal') || text.startsWith('goal!')) || /shoot.?out|penalty shootout/.test(text)) return;
    const participants = (event.participants || []).filter((participant) => participant?.athlete?.id);
    const scorer = participants[0]?.athlete;
    if (!scorer) return;
    const ownGoal = /own goal|goal against/.test(text) || /own goal/.test(type);
    addAthleteMetric(stats, scorer, 'count', ownGoal ? -1 : 1);
    if (!ownGoal && /assisted by/.test(text) && participants[1]?.athlete) addAthleteMetric(stats, participants[1].athlete, 'assists', 1);
  });
  return stats;
}

function addAthleteMetric(stats, athlete, field, amount) {
  const id = String(athlete.id);
  if (!stats[id]) stats[id] = { count: 0, assists: 0, athleteName: athlete.displayName || athlete.shortName || 'Jogador' };
  stats[id][field] += amount;
}

function aggregatePlayerGoals(previous, nextByMatch, updatedAt) {
  const managedIds = new Set();
  const totals = {};
  Object.values(nextByMatch || {}).forEach((matchStats) => {
    Object.entries(matchStats || {}).forEach(([id, metric]) => {
      managedIds.add(id);
      if (!totals[id]) totals[id] = { count: 0, assists: 0, athleteName: metric.athleteName || 'Jogador' };
      totals[id].count += Number(metric.count || 0);
      totals[id].assists += Number(metric.assists || 0);
      if (metric.athleteName) totals[id].athleteName = metric.athleteName;
    });
  });
  Object.entries(previous || {}).forEach(([id, metric]) => { if (!managedIds.has(id)) totals[id] = { ...metric }; });
  Object.values(totals).forEach((metric) => { metric.updatedAt = updatedAt; });
  return totals;
}

function samePlayerStats(left = {}, right = {}) {
  const leftEntries = Object.entries(left || {});
  const rightEntries = Object.entries(right || {});
  if (leftEntries.length !== rightEntries.length) return false;
  return leftEntries.every(([id, metric]) => {
    const next = right?.[id];
    return Boolean(next)
      && Number(metric?.count || 0) === Number(next.count || 0)
      && Number(metric?.assists || 0) === Number(next.assists || 0)
      && String(metric?.athleteName || '') === String(next.athleteName || '');
  });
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
