import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Image, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { MaterialDesignIcons } from '@react-native-vector-icons/material-design-icons';
import { get, onValue, push, ref, remove, set, update } from 'firebase/database';
import { database } from '../../services/firebaseDatabase';
import { auth } from '../../services/firebaseAuth';
import { calculateUserRoundScore } from '../../utils/restaUm';
import { calculateFormulaSeason, FORMULA_DEPRE_POINTS } from '../../utils/formulaDepre';

const SEASON = '2027';
const ROUND_PATH = `seasons/${SEASON}/rounds`;
const STATUS = [
  { id: 0, label: 'A Iniciar', icon: 'clock-outline' },
  { id: 1, label: 'Em Andamento', icon: 'play-circle-outline' },
  { id: 2, label: 'Concluída', icon: 'check-circle-outline' },
];
const LEAGUES = [
  { code: 'bra.1', label: 'Brasileirão Série A', short: 'Série A', filter: 'all' },
  { code: 'bra.2', label: 'Brasileirão Série B', short: 'Série B', filter: 'brazilBig' },
  { code: 'bra.copa_do_brazil', label: 'Copa do Brasil', short: 'Copa do Brasil', filter: 'copaBrasil' },
  { code: 'fifa.world', label: 'Copa do Mundo', short: 'Copa do Mundo', filter: 'all' },
  { code: 'fifa.cwc', label: 'Mundial de Clubes', short: 'Mundial de Clubes', filter: 'clubWorld' },
  { code: 'fifa.intercontinental', label: 'Copa Intercontinental', short: 'Intercontinental', filter: 'clubWorld' },
  { code: 'conmebol.america', label: 'Copa América', short: 'Copa América', filter: 'all' },
  { code: 'conmebol.libertadores', label: 'Libertadores', short: 'Libertadores', filter: 'southAmericaBig' },
  { code: 'conmebol.sudamericana', label: 'Sul-Americana', short: 'Sul-Americana', filter: 'southAmericaBig' },
  { code: 'uefa.champions', label: 'Champions League', short: 'Champions', filter: 'champions' },
  { code: 'eng.1', label: 'Premier League', short: 'Premier League', filter: 'europeClassic' },
  { code: 'eng.fa', label: 'FA Cup', short: 'FA Cup', filter: 'europeClassic' },
  { code: 'eng.league_cup', label: 'Copa da Liga Inglesa', short: 'Copa da Liga', filter: 'europeClassic' },
  { code: 'esp.1', label: 'La Liga', short: 'La Liga', filter: 'spainClassic' },
  { code: 'esp.copa_del_rey', label: 'Copa do Rei', short: 'Copa do Rei', filter: 'spainClassic' },
  { code: 'ita.1', label: 'Serie A Italiana', short: 'Serie A Italiana', filter: 'europeOther' },
  { code: 'ita.coppa_italia', label: 'Coppa Italia', short: 'Coppa Italia', filter: 'europeOther' },
  { code: 'ger.1', label: 'Bundesliga', short: 'Bundesliga', filter: 'europeOther' },
  { code: 'ger.dfb_pokal', label: 'DFB Pokal', short: 'DFB Pokal', filter: 'europeOther' },
  { code: 'fra.1', label: 'Ligue 1', short: 'Ligue 1', filter: 'europeOther' },
  { code: 'fra.coupe_de_france', label: 'Copa da França', short: 'Copa da França', filter: 'europeOther' },
  { code: 'por.1', label: 'Liga de Portugal', short: 'Liga de Portugal', filter: 'europeOther' },
];
const TOURNAMENTS = [
  { id: 'superliga', label: 'Superliga', defaultEnabled: true },
  { id: 'supercopa', label: 'Supercopa', defaultEnabled: false },
  { id: 'recopa', label: 'Recopa', defaultEnabled: false },
  { id: 'libertadores', label: 'Libertadores', defaultEnabled: false },
  { id: 'restaUm', label: 'Resta Um', defaultEnabled: true },
  { id: 'formulaDepre', label: 'Fórmula Deprê', defaultEnabled: true },
  { id: 'cinturao', label: 'Cinturão', defaultEnabled: true },
];
const BRAZIL_BIG_TEAMS = [
  'flamengo', 'fluminense', 'botafogo', 'vasco', 'corinthians', 'palmeiras', 'santos', 'saopaulo',
  'atleticomineiro', 'atleticomg', 'cruzeiro', 'gremio', 'internacional',
];
const BRAZIL_TEAMS = [...BRAZIL_BIG_TEAMS, 'bahia', 'fortaleza', 'ceara', 'sportrecife', 'vitoria', 'redbullbragantino', 'bragantino', 'athleticoparanaense', 'athleticopr', 'chapecoense', 'goias', 'coritiba', 'juventude', 'mirassol', 'remo', 'amazonas', 'avai', 'criciuma', 'novorizontino', 'operariopr', 'vilanova', 'cuiaba', 'santacruz', 'nautico', 'guarani', 'pontepreta', 'crb', 'abc', 'botafogosp', 'ferroviaria', 'londrina', 'tombense', 'sampaio', 'parana', 'brusque', 'ituano', 'americamg'];
const ARGENTINE_BIG_TEAMS = ['riverplate', 'bocariver', 'bocajuniors'];
const PREMIER_BIG_SIX = ['arsenal', 'chelsea', 'liverpool', 'manchestercity', 'manchesterunited', 'manutd', 'tottenham', 'spurs'];
const BLANK_TOURNAMENTS = Object.fromEntries(TOURNAMENTS.map(({ id, defaultEnabled }) => [id, { enabled: defaultEnabled }]));

export default function RoundsManager({ adminUid, seasonStatus, memberships = {}, players = [] }) {
  const [rounds, setRounds] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingKey, setEditingKey] = useState(null);
  const [form, setForm] = useState(blankRound());
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [apiBusy, setApiBusy] = useState(false);
  const [syncingRoundKey, setSyncingRoundKey] = useState(null);
  const [apiError, setApiError] = useState('');
  const [apiSuccess, setApiSuccess] = useState('');
  const [dateFrom, setDateFrom] = useState(localDateAfter(1));
  const [dateTo, setDateTo] = useState(localDateAfter(4));
  const [selectedLeagues, setSelectedLeagues] = useState(LEAGUES.filter((league) => league.filter !== 'europeOther').map(({ code }) => code));
  const [apiResults, setApiResults] = useState([]);
  const [resultsLimit, setResultsLimit] = useState(40);
  const [showFilteredOut, setShowFilteredOut] = useState(false);
  const [finalizeModalOpen, setFinalizeModalOpen] = useState(false);
  const [finalizeBusy, setFinalizeBusy] = useState(false);
  const [finalizeError, setFinalizeError] = useState('');
  const [finalizeOptions, setFinalizeOptions] = useState({ superliga: true, supercopa: true });
  const [supercopaLinkFound, setSupercopaLinkFound] = useState(false);
  const [finalizePendingMatches, setFinalizePendingMatches] = useState(0);

  const syncLiveScoresRef = useRef(syncLiveScores);
  useEffect(() => { syncLiveScoresRef.current = syncLiveScores; });

  useEffect(() => {
    const stopRounds = onValue(ref(database, ROUND_PATH), (snapshot) => {
      const nextRounds = Object.entries(snapshot.val() || {}).map(([key, value]) => ({ key, ...(value || {}) }))
        .sort((a, b) => Number(a.roundNumber || a.seqNumber || 0) - Number(b.roundNumber || b.seqNumber || 0) || toTimestamp(a.finishTimestamp) - toTimestamp(b.finishTimestamp));
      setRounds(nextRounds);
      setLoading(false);
      setError('');
    }, () => { setLoading(false); setError('Não consegui carregar as rodadas. Confira a conexão e a permissão de leitura.'); });
    return () => { stopRounds(); };
  }, []);

  const visibleRounds = useMemo(() => rounds.filter((round) => {
    const matchQuery = !query.trim() || `${round.roundNumber || round.seqNumber || ''} ${round.key} ${toArray(round.matches).map((match) => `${match.homeTeamName || match.externalHomeName || ''} ${match.awayTeamName || match.externalAwayName || ''}`).join(' ')}`.toLocaleLowerCase('pt-BR').includes(query.trim().toLocaleLowerCase('pt-BR'));
    const matchStatus = statusFilter === 'all' || String(round.status ?? 0) === statusFilter;
    return matchQuery && matchStatus;
  }).sort((a, b) => Number(b.roundNumber || b.seqNumber || 0) - Number(a.roundNumber || a.seqNumber || 0) || toTimestamp(b.finishTimestamp) - toTimestamp(a.finishTimestamp)), [rounds, query, statusFilter]);

  function openNewRound() {
    const nextNumber = rounds.reduce((highest, round) => Math.max(highest, Number(round.roundNumber || round.seqNumber) || 0), 0) + 1;
    setEditingKey(null);
    setForm({ ...blankRound(), roundNumber: String(nextNumber) });
    setFormError(''); setApiError(''); setApiSuccess(''); setApiResults([]); setEditorOpen(true);
  }

  function openEditRound(round) {
    const tournaments = { ...BLANK_TOURNAMENTS };
    if (round.tournamentConfig) {
      Object.entries(round.tournamentConfig).forEach(([id, value]) => { tournaments[id] = typeof value === 'boolean' ? { enabled: value } : { ...tournaments[id], ...value }; });
    } else if (Array.isArray(round.tournaments)) {
      TOURNAMENTS.forEach(({ id }) => { tournaments[id] = { ...tournaments[id], enabled: round.tournaments.includes(id) }; });
    }
    setEditingKey(round.key);
    setForm({ roundNumber: String(round.roundNumber || round.seqNumber || ''), status: Number(round.status || 0), tournamentConfig: tournaments, matches: toArray(round.matches).map((match) => ({ ...match, ...dateParts(match.timestamp || round.finishTimestamp) })) });
    setFormError(''); setApiError(''); setApiSuccess(''); setApiResults([]); setEditorOpen(true);
  }

  function updateForm(field, value) { setForm((current) => ({ ...current, [field]: value })); }

  function toggleTournament(id) {
    setForm((current) => ({ ...current, tournamentConfig: { ...current.tournamentConfig, [id]: { ...current.tournamentConfig[id], enabled: !current.tournamentConfig[id]?.enabled } } }));
  }

  function updateMatchDate(index, field, value) {
    setForm((current) => ({ ...current, matches: current.matches.map((match, matchIndex) => {
      if (matchIndex !== index) return match;
      const next = { ...match, [field]: value };
      const parsed = parseManausDateTime(next.localDate, next.localTime);
      return { ...next, timestamp: parsed ? parsed.toISOString() : '' };
    }) }));
  }

  function addManualMatch() {
    const id = Date.now();
    setForm((current) => ({ ...current, matches: [...current.matches, { matchId: `manual-${id}`, homeTeam: `manual-${id}-home`, awayTeam: `manual-${id}-away`, homeTeamName: '', awayTeamName: '', timestamp: '', localDate: dateFrom || localDateAfter(2), localTime: '20:00', apiProvider: 'manual' }] }));
  }

  function removeMatch(index) {
    setForm((current) => ({ ...current, matches: current.matches.filter((_, matchIndex) => matchIndex !== index) }));
  }

  async function searchApiMatches() {
    setApiError(''); setApiSuccess(''); setApiResults([]); setResultsLimit(40);
    if (normalizeSeasonStatus(seasonStatus) === 'concluida') { setApiError('A temporada está concluída; não é possível importar jogos para novas rodadas.'); return; }
    if (!isIsoDate(dateFrom) || !isIsoDate(dateTo) || dateTo < dateFrom) { setApiError('Informe um período válido. A data final precisa ser igual ou posterior à inicial.'); return; }
    const leagueList = LEAGUES.filter((league) => selectedLeagues.includes(league.code));
    if (!leagueList.length) { setApiError('Selecione ao menos um campeonato para buscar.'); return; }
    const days = listDays(dateFrom, dateTo);
    if (days.length > 31) { setApiError('Para manter a busca rápida, consulte no máximo 31 dias por vez.'); return; }
    setApiBusy(true);
    try {
      const tasks = leagueList.flatMap((league) => days.map((day) => ({ league, day })));
      let failedQueries = 0;
      const responses = await mapConcurrent(tasks, 6, async ({ league, day }) => {
        try {
          const events = await fetchScoreboard(league.code, day);
          return events.map((event) => ({ event, league, day }));
        } catch {
          failedQueries += 1;
          return [];
        }
      });
      const byId = new Map();
      responses.flat().forEach(({ event, league }) => {
        if (event?.id) byId.set(`${league.code}:${event.id}`, { event, league });
      });
      const result = Array.from(byId.values()).map(({ event, league }) => {
        const decision = applyDefaultFixtureFilter(event, league);
        const meetsLeadTime = editingKey || toTimestamp(event.date) >= Date.now() + 18 * 60 * 60 * 1000;
        const includedByDefault = decision.include && meetsLeadTime;
        const competition = event.competitions?.[0] || {};
        const competitors = competition.competitors || [];
        const home = competitors.find((team) => team.homeAway === 'home') || competitors[0] || {};
        const away = competitors.find((team) => team.homeAway === 'away') || competitors[1] || {};
        const homeTeam = home.team || {};
        const awayTeam = away.team || {};
        return {
          id: `${league.code}:${event.id}`,
          apiFixtureId: String(event.id),
          league,
          leagueName: event.league?.name || league.label,
          timestamp: event.date,
          homeName: homeTeam.displayName || homeTeam.name || home.displayName || 'Mandante',
          awayName: awayTeam.displayName || awayTeam.name || away.displayName || 'Visitante',
          homeLogo: getEspnTeamLogo(homeTeam),
          awayLogo: getEspnTeamLogo(awayTeam),
          apiHomeTeamId: String(homeTeam.id || ''),
          apiAwayTeamId: String(awayTeam.id || ''),
          statusShort: getEspnStatusShort(event.status?.type),
          elapsed: event.status?.period || null,
          liveClock: event.status?.displayClock || event.status?.clock || '',
          liveScore: { home: parseScore(home.score), away: parseScore(away.score) },
          includedByDefault,
          filterReason: decision.include && !meetsLeadTime ? 'jogo com menos de 18h para abrir uma nova rodada' : decision.reason,
          selected: includedByDefault,
        };
      }).sort((a, b) => toTimestamp(a.timestamp) - toTimestamp(b.timestamp));
      setApiResults(result);
      const includedCount = result.filter((entry) => entry.includedByDefault).length;
      setApiSuccess(`${includedCount} jogo(s) passaram pela busca padrão; ${result.length - includedCount} ficaram fora dos critérios automáticos.${failedQueries ? ` ${failedQueries} consulta(s) à ESPN falharam.` : ''} Revise a seleção antes de adicionar.`);
      if (!result.length) setApiSuccess(failedQueries ? `Não consegui consultar ${failedQueries} combinação(ões) de campeonato e data na ESPN.` : 'A API não retornou jogos para os campeonatos e datas selecionados.');
    } catch (cause) {
      setApiError(cause?.message || 'Não foi possível consultar a ESPN agora.');
    } finally { setApiBusy(false); }
  }

  function addSelectedApiMatches() {
    const selected = apiResults.filter((fixture) => fixture.selected);
    if (!selected.length) { setApiError('Selecione pelo menos um jogo.'); return; }
    const additions = selected.map((fixture) => {
      return {
        homeTeam: `espn-${fixture.apiHomeTeamId}`, awayTeam: `espn-${fixture.apiAwayTeamId}`,
        homeTeamName: fixture.homeName, awayTeamName: fixture.awayName,
        homeTeamImage: fixture.homeLogo, awayTeamImage: fixture.awayLogo,
        externalHomeName: fixture.homeName, externalAwayName: fixture.awayName,
        timestamp: fixture.timestamp, ...dateParts(fixture.timestamp),
        matchId: `espn-${fixture.league.code}-${fixture.apiFixtureId}`,
        apiProvider: 'espn', apiFixtureId: fixture.apiFixtureId, apiLeagueCode: fixture.league.code,
        apiLeagueName: fixture.leagueName, apiHomeTeamId: fixture.apiHomeTeamId, apiAwayTeamId: fixture.apiAwayTeamId,
        liveStatus: fixture.statusShort, elapsed: fixture.elapsed, liveClock: fixture.liveClock, liveScore: fixture.liveScore,
      };
    });
    setForm((current) => {
      const ids = new Set(current.matches.map((match) => `${match.apiLeagueCode || ''}:${match.apiFixtureId || ''}`));
      return { ...current, matches: [...current.matches, ...additions.filter((match) => !ids.has(`${match.apiLeagueCode}:${match.apiFixtureId}`))] };
    });
    setApiSuccess(`${additions.length} partida(s) selecionada(s) adicionada(s). Confira os times vinculados e os horários.`);
    setApiError('');
  }

  async function saveRound(confirmFinalize = false) {
    if (saving) return;
    const errors = validateRoundForm(form, rounds, editingKey, seasonStatus);
    if (errors.length) { setFormError(errors.join('\n')); return; }
    let oldRound = editingKey ? rounds.find((round) => round.key === editingKey) || null : null;
    if (editingKey) {
      try {
        const latestSnapshot = await get(ref(database, `${ROUND_PATH}/${editingKey}`));
        if (!latestSnapshot.exists()) { setFormError('A rodada não existe mais no banco. Atualize a lista antes de continuar.'); return; }
        oldRound = latestSnapshot.val() || {};
      } catch (cause) {
        setFormError(`Não foi possível reler a rodada antes de salvar. Nenhum dado foi alterado. ${cause?.message || ''}`.trim());
        return;
      }
    }
    const matchData = form.matches.map((match) => {
      const existing = findExistingMatch(oldRound?.matches, match);
      const { localDate, localTime, ...fields } = match;
      return { ...(existing || {}), ...fields, finalResult: match.finalResult || existing?.finalResult };
    }).map((match) => { if (!match.finalResult) delete match.finalResult; return match; });
    const sortedMatches = matchData.sort((a, b) => toTimestamp(a.timestamp) - toTimestamp(b.timestamp));
    const tournamentConfig = form.tournamentConfig;
    const tournaments = TOURNAMENTS.filter(({ id }) => tournamentConfig[id]?.enabled).map(({ id }) => id);
    const isFinalizing = Boolean(editingKey && Number(form.status) === 2);
    if (isFinalizing && !confirmFinalize) {
      const incompleteResults = sortedMatches.filter((match) => !isCompleteFinalResult(match.finalResult));
      setFinalizePendingMatches(incompleteResults.length);
      let linkedSupercopaRound = false;
      if (tournamentConfig.supercopa?.enabled) {
        const snapshot = await get(ref(database, `tournaments/supercopa/${SEASON}/groupRounds`));
        const value = snapshot.val() || {};
        const entries = Array.isArray(value) ? value : Object.values(value);
        linkedSupercopaRound = entries.some((round) => round?.sourceRoundId === editingKey && [1, 2].includes(Number(round.status)));
      }
      setSupercopaLinkFound(linkedSupercopaRound);
      setFinalizeOptions({ superliga: tournamentConfig.superliga?.enabled === true, supercopa: linkedSupercopaRound });
      setFinalizeError('');
      setFinalizeModalOpen(true);
      return;
    }
    const savedAt = nowTimestamp();
    const roundData = {
      ...(oldRound || {}),
      roundNumber: Number(form.roundNumber), seqNumber: Number(form.roundNumber),
      name: `Rodada ${Number(form.roundNumber)}`,
      status: Number(form.status),
      finishTimestamp: sortedMatches[0]?.timestamp || '',
      startTimestamp: sortedMatches[0]?.timestamp || '',
      roundDate: sortedMatches[0]?.timestamp || '',
      resultPolicy: 'regulation_time',
      superligaStage: oldRound?.superligaStage ?? null,
      superligaStages: oldRound?.superligaStages ?? null,
      tournaments,
      tournamentConfig,
      matches: sortedMatches,
      updatedAt: savedAt, updatedBy: adminUid || null,
      ...(editingKey ? {} : { createdAt: savedAt, createdBy: adminUid || null }),
    };
    setSaving(true); setFormError('');
    try {
      if (editingKey) {
        const removedPredictions = predictionCount(oldRound?.matches) - predictionCount(roundData.matches);
        if (removedPredictions > 0) {
          const confirmed = await confirmAsync('Alteração pode remover palpites', `A edição remove ${removedPredictions} palpite(s) que já estão salvos. Quer criar o backup e continuar?`);
          if (!confirmed) { setSaving(false); return; }
        }
        if (isFinalizing && confirmFinalize && tournamentConfig.superliga?.enabled && !finalizeOptions.superliga) {
          setFinalizeError('A Superliga está vinculada a esta rodada. Mantenha “Consolidar pontuação” marcado para que os pontos não desapareçam da classificação ao concluir.');
          return;
        }
        if (oldRound) await createRoundBackup(editingKey, oldRound, 'edit-round');
        let finalizationUpdates = {};
        if (isFinalizing) finalizationUpdates = await prepareFinalizationUpdates(editingKey, roundData, finalizeOptions);
        await update(ref(database), { [`${ROUND_PATH}/${editingKey}`]: roundData, ...finalizationUpdates });
        if (Number(oldRound?.status) !== 2 && Number(roundData.status) === 2) {
          try {
            const idToken = await auth.currentUser?.getIdToken();
            if (idToken) await fetch('https://brdadepre.vercel.app/api/admball-push', {
              method: 'POST', headers: { Authorization: `Bearer ${idToken}`, 'Content-Type': 'application/json' },
              body: JSON.stringify({ action: 'round-closed', roundKey: editingKey, roundNumber: roundData.roundNumber }),
            });
          } catch (notificationError) { console.warn('Não foi possível enviar o aviso de encerramento da rodada.', notificationError?.message || notificationError); }
        }
      } else {
        const newRef = push(ref(database, ROUND_PATH));
        await set(newRef, roundData);
      }
      setEditorOpen(false); setEditingKey(null); setForm(blankRound());
      setFinalizeModalOpen(false);
      Alert.alert('Rodada salva', `Rodada ${roundData.roundNumber} salva na temporada ${SEASON}.`);
    } catch (cause) {
      if (isFinalizing && confirmFinalize) setFinalizeError(cause?.message || 'Não foi possível concluir o processamento. A rodada não foi salva.');
      else setFormError(cause?.message || 'Não foi possível salvar. Confira a conexão e as regras do Realtime Database.');
    } finally { setSaving(false); setFinalizeBusy(false); }
  }

  async function confirmRoundFinalization() {
    if (finalizeBusy) return;
    setFinalizeBusy(true);
    await saveRound(true);
  }

  async function prepareFinalizationUpdates(roundId, roundData, options) {
    const updates = {};
    if (options.superliga && roundData.tournamentConfig?.superliga?.enabled) {
      const leagueSnapshot = await get(ref(database, `tournaments/superliga/${SEASON}`));
      const league = leagueSnapshot.val() || {};
      const configured = league.config?.roundStages?.[roundId];
      const stages = normalizeSuperligaStages(roundData.superligaStages).length
        ? normalizeSuperligaStages(roundData.superligaStages)
        : normalizeSuperligaStages(roundData.superligaStage).length
          ? normalizeSuperligaStages(roundData.superligaStage)
          : normalizeSuperligaStages(configured);
      if (!stages.length) throw new Error('A rodada está marcada para a Superliga, mas ainda não foi vinculada à Fase geral ou às Finais na gestão da Superliga.');
      for (const stage of stages) {
        const phase = league[stage] || {};
        if (normalizePhaseStatus(phase.status) !== 'active') throw new Error(`A etapa ${superligaStageLabel(stage)} está vinculada, mas não está Em Andamento. Ajuste o status antes de concluir a rodada.`);
        const participantIds = readIds(phase.participants).filter((uid) => memberships[uid]?.eligible === true);
        if (!participantIds.length) throw new Error(`A etapa ${superligaStageLabel(stage)} não tem participantes aptos para consolidar.`);
        const rawStandings = phase.standings || phase.table || {};
        const standings = normalizeStandings(rawStandings, participantIds);
        const auditRef = `tournaments/superliga/${SEASON}/roundScores/${stage}/${roundId}`;
        const auditSnapshot = await get(ref(database, auditRef));
        const previousAudit = auditSnapshot.val() || {};
        const hasPreviousStandings = Object.keys(previousAudit.previousStandingsByUser || {}).length > 0;
        const standingsBeforeRound = hasPreviousStandings
          ? normalizeStandings(previousAudit.previousStandingsByUser, participantIds)
          : standings;
        const roundPointsByUser = {};
        participantIds.forEach((uid) => { roundPointsByUser[uid] = calculateUserRoundScore(roundData, uid); });
        const phasePoints = (entry) => numericPoints(entry) + (!includesStartingBonus(entry) ? Number(phase.startingBonus?.[entry.uid] ?? phase.startingBonusByUid?.[entry.uid] ?? entry.startingBonus ?? entry.bonus ?? 0) || 0 : 0);
        const beforeRanks = [...standingsBeforeRound].sort((a, b) => phasePoints(b) - phasePoints(a) || Number(b.lastRoundPoints || 0) - Number(a.lastRoundPoints || 0) || Number(a.position || 9999) - Number(b.position || 9999));
        const oldPositions = Object.fromEntries(beforeRanks.map((entry, index) => [entry.uid, Number(entry.position) || index + 1]));
        const nextStandings = standingsBeforeRound.map((entry) => {
          if (!participantIds.includes(entry.uid)) return entry;
          const oldContribution = Number(previousAudit.roundPointsByUser?.[entry.uid] || 0);
          const earned = numericPoints(entry) + roundPointsByUser[entry.uid] - (hasPreviousStandings ? 0 : oldContribution);
          return { ...entry, uid: entry.uid, earnedPoints: earned, lastRoundPoints: roundPointsByUser[entry.uid], previousPosition: oldPositions[entry.uid] || 9999, updatedAt: Date.now() };
        });
        nextStandings.sort((a, b) => phasePoints(b) - phasePoints(a) || Number(b.lastRoundPoints || 0) - Number(a.lastRoundPoints || 0) || Number(a.previousPosition || 9999) - Number(b.previousPosition || 9999));
        nextStandings.forEach((entry, index) => { entry.position = index + 1; });
        const savedStandings = Array.isArray(rawStandings) ? nextStandings : Object.fromEntries(nextStandings.map(({ uid, ...entry }) => [uid, entry]));
        updates[`tournaments/superliga/${SEASON}/${stage}/standings`] = savedStandings;
        updates[auditRef] = { roundId, roundNumber: roundData.roundNumber, stage, roundPointsByUser, totalsByUser: Object.fromEntries(nextStandings.map((entry) => [entry.uid, phasePoints(entry)])), previousStandingsByUser: hasPreviousStandings ? previousAudit.previousStandingsByUser : Object.fromEntries(standings.map((entry) => [entry.uid, entry])), calculatedAt: Date.now(), calculatedBy: adminUid || null };
      }
    }
    if (options.supercopa && roundData.tournamentConfig?.supercopa?.enabled) {
      const copaSnapshot = await get(ref(database, `tournaments/supercopa/${SEASON}`));
      const copa = copaSnapshot.val() || {};
      const roundsAreArray = Array.isArray(copa.groupRounds);
      const groupEntries = roundsAreArray ? copa.groupRounds.map((round, index) => [String(index), round]) : Object.entries(copa.groupRounds || {});
      const linkedEntry = groupEntries.find(([, round]) => round?.sourceRoundId === roundId && [1, 2].includes(Number(round?.status)));
      if (!linkedEntry) throw new Error('O vínculo da Supercopa mudou desde que o modal foi aberto. Atualize a tela e confira a rodada antes de concluir.');
      const [groupRoundKey, storedRound] = linkedEntry;
      const groupPath = `tournaments/supercopa/${SEASON}/groupRounds/${groupRoundKey}`;
      const matchEntries = Array.isArray(storedRound.matches) ? storedRound.matches.map((match, index) => [String(index), match]) : Object.entries(storedRound.matches || {});
      const invalidManualMatch = matchEntries.some(([, match]) => match?.scoreSource === 'manual' && (!isValidSignedPoints(match.player1Score) || !isValidSignedPoints(match.player2Score)));
      if (invalidManualMatch) throw new Error('A rodada vinculada da Supercopa tem placar manual incompleto. Complete os pontos na gestão da Supercopa antes de concluir.');
      if (matchEntries.some(([, match]) => match?.scoreSource !== 'manual' && (!match.player1Id || !match.player2Id))) throw new Error('Um confronto da rodada da Supercopa está sem jogador definido; ajuste o confronto antes de concluir.');
      if (Number(storedRound.status) !== 2) {
        updates[`${groupPath}/status`] = 2;
        updates[`${groupPath}/closedAt`] = Date.now();
        updates[`${groupPath}/closedBy`] = adminUid || null;
      }
      matchEntries.forEach(([matchKey, match]) => {
        if (match?.scoreSource === 'manual') return;
        updates[`${groupPath}/matches/${matchKey}/player1Score`] = calculateUserRoundScore(roundData, match.player1Id);
        updates[`${groupPath}/matches/${matchKey}/player2Score`] = calculateUserRoundScore(roundData, match.player2Id);
        updates[`${groupPath}/matches/${matchKey}/scoreSource`] = 'seasonRound';
        updates[`${groupPath}/matches/${matchKey}/sourceRoundId`] = roundId;
        updates[`${groupPath}/matches/${matchKey}/calculatedAt`] = Date.now();
      });
    }
    if (roundData.tournamentConfig?.formulaDepre?.enabled === true || roundData.tournamentConfig?.superliga?.enabled === true || roundData.tournamentConfig?.superliga === true || roundData.tournaments?.includes?.('superliga')) {
      const formulaPath = `tournaments/formulaDepre/${SEASON}`;
      const formulaSnapshot = await get(ref(database, formulaPath));
      const formula = formulaSnapshot.val() || {};
      if (formula.status === 'active') {
        const eligiblePlayers = players.filter((player) => memberships[player.uid]?.eligible === true);
        const teams = normalizeFormulaTeams(formula.teams);
        const assignments = { ...Object.fromEntries(players.map((player) => [player.uid, player.formulaDepreTeamId || ''])), ...(formula.assignments || {}) };
        if (!eligiblePlayers.length || !teams.length || eligiblePlayers.some((player) => !teams.some((team) => team.id === assignments[player.uid]))) {
          throw new Error('A Fórmula Deprê está em andamento, mas falta escuderia para algum jogador apto. Ajuste a escalação antes de concluir esta rodada.');
        }
        const seasonRounds = rounds.map((round) => ({ ...round, id: round.key })).filter((round) => round.id !== roundId);
        seasonRounds.push({ ...roundData, id: roundId });
        const calculated = calculateFormulaSeason(seasonRounds, eligiblePlayers, assignments, teams);
        const now = Date.now();
        const roundAudit = {
          ...(formula.roundAudit || {}),
          [roundId]: {
            roundId,
            roundNumber: Number(roundData.roundNumber || roundData.seqNumber || 0),
            pointsSystem: FORMULA_DEPRE_POINTS,
            results: calculated.rounds[roundId]?.results || {},
            calculatedAt: now,
            calculatedBy: adminUid || null,
          },
        };
        updates[formulaPath] = {
          ...formula,
          seasonYear: Number(SEASON),
          sourceTournament: 'superliga',
          pointsSystem: FORMULA_DEPRE_POINTS,
          roundsProcessed: calculated.roundsProcessed,
          rounds: calculated.rounds,
          standings: calculated.standings,
          constructors: calculated.constructors,
          roundAudit,
          updatedAt: now,
          updatedBy: adminUid || null,
          lastProcessedRoundId: roundId,
        };
        if (Object.keys(formula).length) updates[`backups/tournaments/formulaDepre/${SEASON}/${now}`] = { reason: 'global-round-finalization', createdAt: now, createdBy: adminUid || null, data: formula };
      }
    }
    return updates;
  }

  function requestDelete(round) {
    Alert.alert('Excluir rodada?', `Rodada ${round.roundNumber || round.seqNumber || ''} será removida da temporada 2027. Um backup será criado antes da exclusão.`, [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Excluir rodada', style: 'destructive', onPress: () => deleteRound(round) },
    ]);
  }

  async function deleteRound(round) {
    try {
      const snapshot = await get(ref(database, `${ROUND_PATH}/${round.key}`));
      const current = snapshot.val();
      if (!current) { Alert.alert('Rodada não encontrada', 'Atualize a lista e tente novamente.'); return; }
      const predictions = predictionCount(current.matches);
      if (predictions > 0) {
        const confirmed = await confirmAsync('A rodada tem palpites', `${predictions} palpite(s) serão removidos junto com a rodada. O backup será guardado antes. Deseja continuar?`);
        if (!confirmed) return;
      }
      await createRoundBackup(round.key, current, 'delete-round');
      await remove(ref(database, `${ROUND_PATH}/${round.key}`));
      Alert.alert('Rodada excluída', 'A cópia de segurança foi criada antes da remoção.');
    } catch (cause) { Alert.alert('Falha ao excluir', cause?.message || 'Não foi possível excluir a rodada.'); }
  }

  async function syncLiveScores(round, { silentIfCurrent = false } = {}) {
    if (syncingRoundKey) return;
    setSyncingRoundKey(round.key);
    try {
      const latestSnapshot = await get(ref(database, `${ROUND_PATH}/${round.key}`));
      if (!latestSnapshot.exists()) {
        Alert.alert('Rodada não encontrada', 'Atualize a lista e tente novamente.');
        return;
      }
      round = { ...latestSnapshot.val(), key: round.key };
      const isActiveRound = Number(round.status) === 1;
      const isCompletedRound = Number(round.status) === 2;
      if (!isActiveRound && !isCompletedRound) {
        Alert.alert('Rodada não iniciada', 'Coloque a rodada em andamento antes de processar os placares.');
        return;
      }
      const now = currentTimestamp();
      const targets = toArray(round.matches).map((match, index) => ({ match, index }))
        .filter(({ match }) => match?.apiProvider === 'espn' && match.apiFixtureId && match.apiLeagueCode && (isActiveRound
          ? (!match.finalResult || match.playerGoalSynced !== true || ['LIVE', 'HT'].includes(match.liveStatus))
          : (!match.finalResult || match.playerGoalSynced !== true) && match.needsManualReview !== true && !['CANC', 'PST'].includes(match.liveStatus)))
        .filter(({ match }) => !isActiveRound || isReadyForScoreSync(match.timestamp, now));
      if (!targets.length && isActiveRound) {
        if (!silentIfCurrent) Alert.alert('Rodada atualizada', 'Não há placares ou estatísticas de artilheiros pendentes nesta rodada.');
        return;
      }

      const grouped = new Map();
      targets.forEach((entry) => {
        const date = espnDateForTimestamp(entry.match.timestamp);
        if (!date) return;
        const groupKey = `${entry.match.apiLeagueCode}:${date}`;
        if (!grouped.has(groupKey)) grouped.set(groupKey, { league: entry.match.apiLeagueCode, date, entries: [] });
        grouped.get(groupKey).entries.push(entry);
      });
      const groups = [...grouped.values()];
      let failedQueries = 0;
      const responses = await mapConcurrent(groups, 6, async (group) => {
        try {
          const events = await fetchScoreboard(group.league, group.date);
          return { group, events };
        } catch (error) {
          failedQueries++;
          return { group, events: [], error };
        }
      });
      const updates = {};
      const eventMap = new Map();
      responses.forEach(({ group, events }) => {
        const byId = new Map(events.map((event) => [String(event.id), event]));
        group.entries.forEach(({ match, index }) => {
          const event = byId.get(String(match.apiFixtureId));
          if (event) eventMap.set(index, { match, event, liveStatus: getEspnStatusShort(event.status?.type) });
        });
      });

      let checked = 0;
      let updated = 0;
      let finalized = 0;
      let review = 0;
      Object.entries(Object.fromEntries(eventMap)).forEach(([index, { match, event, liveStatus }]) => {
        checked++;
        const path = `${ROUND_PATH}/${round.key}/matches/${index}`;
        const competitors = event.competitions?.[0]?.competitors || [];
        const home = competitors.find((item) => item.homeAway === 'home') || competitors[0] || {};
        const away = competitors.find((item) => item.homeAway === 'away') || competitors[1] || {};
        const homeScore = parseScore(home.score);
        const awayScore = parseScore(away.score);
        let changed = false;
        if (match.liveStatus !== liveStatus) { updates[`${path}/liveStatus`] = liveStatus; changed = true; }
        if (event.status?.period !== undefined && match.elapsed !== event.status.period) { updates[`${path}/elapsed`] = event.status.period; changed = true; }
        const liveClock = String(event.status?.displayClock || event.status?.clock || '');
        if (match.liveClock !== liveClock) { updates[`${path}/liveClock`] = liveClock || null; changed = true; }
        if (homeScore !== null && awayScore !== null && (match.liveScore?.home !== homeScore || match.liveScore?.away !== awayScore)) {
          updates[`${path}/liveScore`] = { home: homeScore, away: awayScore };
          changed = true;
        }
        if (liveStatus === 'FT') {
          if (hasExtraTimeOrPenalties(event)) {
            if (match.needsManualReview !== true) {
              updates[`${path}/needsManualReview`] = true;
              updates[`${path}/manualReviewReason`] = 'A ESPN indicou prorrogação ou disputa de pênaltis. Confira o placar do tempo regulamentar antes de confirmar.';
              changed = true;
            }
            review++;
          } else if (homeScore !== null && awayScore !== null && !isCompleteFinalResult(match.finalResult)) {
            updates[`${path}/finalResult`] = { homeScore, awayScore };
            updates[`${path}/finalResultSource`] = 'espn';
            updates[`${path}/finalResultConfirmedAt`] = now;
            updates[`${path}/needsManualReview`] = false;
            updates[`${path}/manualReviewReason`] = null;
            changed = true;
            finalized++;
          }
        }
        if (changed) {
          updates[`${path}/lastScoreSyncAt`] = now;
          updated++;
        }
      });

      const summaryTargets = [...eventMap.entries()]
        .filter(([, value]) => ['LIVE', 'HT', 'FT'].includes(value.liveStatus) && (!value.match.playerGoalSynced || ['LIVE', 'HT'].includes(value.liveStatus)))
        .map(([index, value]) => ({ index, ...value }));
      let failedSummaries = 0;
      const summaries = await mapConcurrent(summaryTargets, 6, async (target) => {
        try { return { target, stats: await fetchEspnPlayerStats(target.match.apiLeagueCode, target.match.apiFixtureId) }; }
        catch { failedSummaries++; return { target, stats: null }; }
      });
      const previousByMatch = round.playerGoalsByMatch || {};
      const nextByMatch = { ...previousByMatch };
      summaries.forEach(({ target, stats }) => {
        if (!stats) return;
        const matchKey = String(target.index);
        nextByMatch[matchKey] = stats;
        const path = `${ROUND_PATH}/${round.key}/matches/${matchKey}`;
        const statsChanged = !samePlayerStats(previousByMatch[matchKey], stats);
        if (statsChanged) {
          updates[`${ROUND_PATH}/${round.key}/playerGoalsByMatch/${matchKey}`] = Object.keys(stats).length ? stats : null;
          updates[`${path}/playerGoalSyncAt`] = now;
          updates[`${path}/lastScoreSyncAt`] = now;
        }
        if (target.liveStatus === 'FT' && target.match.playerGoalSynced !== true) {
          updates[`${path}/playerGoalSynced`] = true;
          updates[`${path}/lastScoreSyncAt`] = now;
        }
      });
      const successfulSummaries = summaries.filter(({ stats }) => stats !== null);
      if (successfulSummaries.length) {
        const goals = aggregatePlayerGoals(round.playerGoals || {}, nextByMatch, now);
        if (!samePlayerStats(round.playerGoals, goals)) updates[`${ROUND_PATH}/${round.key}/playerGoals`] = Object.keys(goals).length ? goals : null;
      }
      const statusByMatch = new Map(toArray(round.matches).map((match, index) => [String(index), match?.liveStatus || 'NS']));
      const syncedByMatch = new Map(toArray(round.matches).map((match, index) => [String(index), match?.playerGoalSynced === true]));
      eventMap.forEach(({ liveStatus }, index) => statusByMatch.set(String(index), liveStatus));
      summaries.forEach(({ target, stats }) => { if (stats && target.liveStatus === 'FT') syncedByMatch.set(String(target.index), true); });
      const espnMatches = toArray(round.matches).map((match, index) => ({ match, index })).filter(({ match }) => match?.apiProvider === 'espn' && match.apiFixtureId);
      const statsComplete = espnMatches.length > 0 && espnMatches.every(({ index }) => {
        const status = statusByMatch.get(String(index));
        return status === 'CANC' || status === 'PST' || (status === 'FT' && syncedByMatch.get(String(index)) === true);
      });
      if (round.playerGoalSyncComplete !== statsComplete) updates[`${ROUND_PATH}/${round.key}/playerGoalSyncComplete`] = statsComplete;

      if (Object.keys(updates).length) {
        if (finalized > 0) await createRoundBackup(round.key, round, 'sync-espn-final-results');
        updates[`${ROUND_PATH}/${round.key}/lastScoreSyncAt`] = now;
      }
      const processedMatches = toArray(round.matches).map((match, index) => {
        const event = eventMap.get(index);
        if (!event || event.liveStatus !== 'FT' || hasExtraTimeOrPenalties(event.event)) return match;
        const competitors = event.event.competitions?.[0]?.competitors || [];
        const home = competitors.find((item) => item.homeAway === 'home') || competitors[0] || {};
        const away = competitors.find((item) => item.homeAway === 'away') || competitors[1] || {};
        const homeScore = parseScore(home.score);
        const awayScore = parseScore(away.score);
        return homeScore === null || awayScore === null ? match : { ...match, finalResult: { homeScore, awayScore } };
      });
      const aggregatedPlayerGoals = successfulSummaries.length ? aggregatePlayerGoals(round.playerGoals || {}, nextByMatch, now) : round.playerGoals;
      const processedRound = {
        ...round,
        matches: processedMatches,
        playerGoals: samePlayerStats(round.playerGoals, aggregatedPlayerGoals) ? round.playerGoals : aggregatedPlayerGoals,
      };
      if (isCompletedRound) {
        const copaSnapshot = await get(ref(database, `tournaments/supercopa/${SEASON}/groupRounds`));
        const copaRounds = copaSnapshot.val() || {};
        const copaEntries = Array.isArray(copaRounds) ? copaRounds : Object.values(copaRounds);
        const hasLinkedCopaRound = copaEntries.some((item) => item?.sourceRoundId === round.key && [1, 2].includes(Number(item?.status)));
        const recalculation = await prepareFinalizationUpdates(round.key, processedRound, {
          superliga: round.tournamentConfig?.superliga?.enabled === true || round.tournaments?.includes?.('superliga'),
          supercopa: hasLinkedCopaRound && (round.tournamentConfig?.supercopa?.enabled === true || round.tournaments?.includes?.('supercopa')),
        });
        Object.assign(updates, recalculation);
      }
      if (Object.keys(updates).length) await update(ref(database), updates);
      Alert.alert(isActiveRound ? 'Placar atualizado' : 'Estatísticas atualizadas', `${checked} jogo(s) conferido(s) · ${updated} placar(es) atualizado(s) · ${finalized} resultado(s) final(is) registrado(s) · ${successfulSummaries.length} estatística(s) de artilheiro atualizada(s)${review ? ` · ${review} para revisão manual` : ''}${failedQueries || failedSummaries ? ` · ${failedQueries + failedSummaries} consulta(s) ESPN falharam` : ''}.`);
    } catch (cause) {
      Alert.alert('Falha na sincronização', cause?.message || 'Não foi possível consultar a ESPN. Tente novamente.');
    } finally { setSyncingRoundKey(null); }
  }

  useEffect(() => {
    if (syncingRoundKey) return undefined;
    const timer = setInterval(() => {
      const activeRound = rounds.find((round) => Number(round.status) === 1);
      const closedPendingRound = rounds.find((round) => Number(round.status) === 2 && toArray(round.matches).some((match) => match?.apiProvider === 'espn' && match.apiFixtureId && match.needsManualReview !== true && !isCompleteFinalResult(match.finalResult) && !['CANC', 'PST'].includes(match.liveStatus)));
      const roundToSync = activeRound || closedPendingRound;
      if (roundToSync && !syncingRoundKey) syncLiveScoresRef.current(roundToSync, { silentIfCurrent: true });
    }, 60_000);
    return () => clearInterval(timer);
  }, [rounds, syncingRoundKey]);

  const filteredFixtures = useMemo(() => showFilteredOut ? apiResults : apiResults.filter((fixture) => fixture.includedByDefault), [apiResults, showFilteredOut]);
  const editingRound = rounds.find((round) => round.key === editingKey);
  if (editorOpen) return <View style={styles.root}>
    <View style={styles.editorHeader}>
      <Pressable accessibilityRole="button" onPress={() => setEditorOpen(false)} style={styles.backButton}><MaterialDesignIcons name="arrow-left" size={20} color="#E6F1FF" /></Pressable>
      <View style={styles.editorTitleCopy}><Text style={styles.eyebrow}>{editingKey ? 'EDIÇÃO DA TEMPORADA 2027' : 'NOVA RODADA · TEMPORADA 2027'}</Text><Text style={styles.title}>{editingKey ? `Rodada ${form.roundNumber}` : 'Configurar rodada'}</Text></View>
    </View>
    <ScrollView contentContainerStyle={styles.editorContent} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
      <View style={styles.sectionCard}>
        <SectionTitle icon="clipboard-text-outline" title="Informações da rodada" detail="Número, estado e competições que recebem os pontos." />
        <View style={styles.formRow}>
          <View style={styles.formField}><Text style={styles.fieldLabel}>NÚMERO</Text><TextInput value={form.roundNumber} onChangeText={(value) => updateForm('roundNumber', value.replace(/[^0-9]/g, ''))} keyboardType="number-pad" style={styles.input} placeholder="Ex.: 1" placeholderTextColor="#8399B2" /></View>
          <View style={[styles.formField, styles.statusField]}><Text style={styles.fieldLabel}>STATUS</Text><Text style={styles.statusSummary}>{STATUS.find((item) => item.id === Number(form.status))?.label || 'A Iniciar'}</Text></View>
        </View>
        <View style={styles.statusPills}>{STATUS.map((item) => <Pill key={item.id} label={item.label} selected={Number(form.status) === item.id} onPress={() => updateForm('status', item.id)} icon={item.icon} />)}</View>
        {Number(form.status) === 1 && normalizeSeasonStatus(seasonStatus) !== 'em_andamento' && <Text style={styles.warning}>Para colocar a rodada em andamento, primeiro altere o status da temporada para “Em Andamento”.</Text>}
        <Text style={[styles.fieldLabel, styles.subLabel]}>TORNEIOS QUE CONTAM NESTA RODADA</Text>
        <View style={styles.tournamentGrid}>{TOURNAMENTS.map(({ id, label }) => <Pressable key={id} accessibilityRole="switch" accessibilityState={{ checked: !!form.tournamentConfig[id]?.enabled }} onPress={() => toggleTournament(id)} style={[styles.tournamentToggle, form.tournamentConfig[id]?.enabled && styles.tournamentToggleOn]}>
          <MaterialDesignIcons name={form.tournamentConfig[id]?.enabled ? 'check-circle' : 'circle-outline'} size={18} color={form.tournamentConfig[id]?.enabled ? '#BAF280' : '#8198B2'} /><Text style={[styles.tournamentLabel, form.tournamentConfig[id]?.enabled && styles.tournamentLabelOn]}>{label}</Text>
        </Pressable>)}</View>
        <Text style={styles.policyNote}>Resultados oficiais consideram somente o tempo regulamentar. Prorrogação e disputa de pênaltis não contam.</Text>
      </View>

      <View style={styles.sectionCard}>
        <SectionTitle icon="cloud-download-outline" title="Busca padrão de jogos" detail="Busque por período; a seleção inteligente aplica os critérios que você definiu." />
        <Text style={styles.filterHelp}>Série A, Copa América e Copa do Mundo: todos. Série B: grandes do Brasil. Copa do Brasil: grandes nas fases iniciais, todos desde os 16 avos. Libertadores e Sul-Americana: brasileiros, River ou Boca. Champions: clubes definidos ou mata-mata completo. Ligas europeias: clássicos do Big Six ou Real × Barça. Mundial Intercontinental: semifinal e final. O primeiro jogo da rodada nova deve ter pelo menos 18h de antecedência.</Text>
        <View style={styles.dateRow}>
          <DateField label="DE" value={dateFrom} onChangeText={setDateFrom} />
          <DateField label="ATÉ" value={dateTo} onChangeText={setDateTo} />
        </View>
        <View style={styles.leagueHeader}><Text style={styles.fieldLabel}>CAMPEONATOS DA BUSCA</Text><Pressable onPress={() => setSelectedLeagues(selectedLeagues.length === LEAGUES.length ? [] : LEAGUES.map(({ code }) => code))}><Text style={styles.textAction}>{selectedLeagues.length === LEAGUES.length ? 'Limpar' : 'Selecionar todos'}</Text></Pressable></View>
        <View style={styles.leagueGrid}>{LEAGUES.map((league) => { const selected = selectedLeagues.includes(league.code); return <Pressable key={league.code} onPress={() => setSelectedLeagues((current) => selected ? current.filter((code) => code !== league.code) : [...current, league.code])} style={[styles.leagueChip, selected && styles.leagueChipSelected]}><MaterialDesignIcons name={selected ? 'check' : 'plus'} size={14} color={selected ? '#C8F79D' : '#91A9C7'} /><Text style={[styles.leagueChipText, selected && styles.leagueChipTextSelected]}>{league.short}</Text></Pressable>; })}</View>
        <PrimaryAction title={apiBusy ? 'Buscando jogos…' : 'Buscar jogos na ESPN'} icon={apiBusy ? null : 'magnify'} onPress={searchApiMatches} disabled={apiBusy} />
        {apiBusy && <ActivityIndicator color="#B9F276" style={styles.apiSpinner} />}
        {!!apiError && <Text style={styles.errorText}>{apiError}</Text>}
        {!!apiSuccess && <Text style={styles.successText}>{apiSuccess}</Text>}
        {!!apiResults.length && <>
          <View style={styles.resultsToolbar}><Text style={styles.fieldLabel}>{Math.min(filteredFixtures.length, resultsLimit)} DE {filteredFixtures.length} JOGOS</Text><Pill label={showFilteredOut ? 'Somente padrão' : 'Ver todos'} selected={showFilteredOut} onPress={() => { setShowFilteredOut((value) => !value); setResultsLimit(40); }} /></View>
          {filteredFixtures.slice(0, resultsLimit).map((fixture) => <FixtureResult key={fixture.id} fixture={fixture} onPress={() => setApiResults((current) => current.map((item) => item.id === fixture.id ? { ...item, selected: !item.selected } : item))} />)}
          {filteredFixtures.length > resultsLimit && <Pressable onPress={() => setResultsLimit((count) => count + 40)} style={styles.moreResults}><Text style={styles.textAction}>Carregar mais jogos</Text></Pressable>}
          <PrimaryAction title="Adicionar selecionados à rodada" icon="plus" onPress={addSelectedApiMatches} />
        </>}
      </View>

      <View style={styles.sectionCard}>
        <View style={styles.gamesHeading}><SectionTitle icon="soccer" title={`Jogos da rodada · ${form.matches.length}`} detail="Mínimo de dois jogos. Horários são usados para os prazos de palpite." /><Pressable accessibilityRole="button" onPress={addManualMatch} style={styles.addManual}><MaterialDesignIcons name="plus" size={16} color="#0A2345" /><Text style={styles.addManualText}>Jogo manual</Text></Pressable></View>
        {form.matches.length === 0 ? <View style={styles.emptyMatches}><MaterialDesignIcons name="soccer-field" size={27} color="#7591AF" /><Text style={styles.emptyTitle}>A rodada ainda não tem jogos</Text><Text style={styles.emptyDetail}>Busque na ESPN ou adicione os jogos manualmente.</Text></View> : form.matches.map((match, index) => <MatchEditor key={`${match.apiLeagueCode || 'manual'}-${match.apiFixtureId || index}`} match={match} index={index} onUpdateDate={updateMatchDate} onRemove={removeMatch} />)}
        {form.matches.length > 0 && <View style={styles.roundSummary}><MaterialDesignIcons name="clock-check-outline" size={18} color="#B9F276" /><Text style={styles.roundSummaryText}>{earliestMatchLabel(form.matches)}</Text></View>}
      </View>
      {!!formError && <Text style={styles.errorText}>{formError}</Text>}
      <View style={styles.actionRow}><Pressable onPress={() => setEditorOpen(false)} style={styles.cancelButton}><Text style={styles.cancelText}>Cancelar</Text></Pressable><PrimaryAction title={saving ? 'Salvando…' : 'Salvar rodada'} icon={saving ? null : 'content-save-outline'} onPress={saveRound} disabled={saving} /></View>
    </ScrollView>
    <Modal transparent visible={finalizeModalOpen} animationType="fade" onRequestClose={() => { if (!finalizeBusy) setFinalizeModalOpen(false); }}>
      <View style={styles.modalShade}>
        <View style={styles.finalizeModal}>
          <View style={styles.modalHeader}>
            <View style={styles.modalTitleCopy}>
              <Text style={styles.modalTitle}>{Number(editingRound?.status) === 2 ? 'Recalcular' : 'Concluir'} rodada {form.roundNumber}</Text>
              <Text style={styles.modalSubtitle}>Confira os torneios ligados antes de gravar o fechamento.</Text>
            </View>
            <MaterialDesignIcons name="clipboard-check-outline" size={25} color="#B9F276" />
          </View>
          <ScrollView style={styles.finalizeOptionsList} showsVerticalScrollIndicator={false}>
          <View style={styles.finalizeSummary}>
            <MaterialDesignIcons name="check-circle" size={18} color="#B9F276" />
            <View style={styles.flex}><Text style={styles.finalizeItemTitle}>Rodada global</Text><Text style={styles.finalizeItemCopy}>Salvar resultados e deixar os palpites como concluídos.</Text></View>
          </View>
          {finalizePendingMatches > 0 && <FinalizeInfo icon="clock-alert-outline" title={`${finalizePendingMatches} jogo(s) ainda sem resultado`} detail="A rodada será encerrada agora e os palpites ficarão bloqueados, inclusive nos jogos que ainda não começaram. Os placares pendentes serão incorporados quando a ESPN atualizar; jogos manuais precisam de resultado informado pelo administrador." />}
          {form.tournamentConfig.superliga?.enabled && <FinalizeOption
            title="Superliga · consolidar pontuação · obrigatório"
            detail="Calcula palpites, jogo estrela, coringa e artilheiro; grava pontos, posição anterior e auditoria por jogador."
            selected={finalizeOptions.superliga}
            mandatory
          />}
          {form.tournamentConfig.supercopa?.enabled && <FinalizeOption
            title="Supercopa · concluir rodada vinculada"
            detail="Atualiza os pontos dos confrontos ligados a esta rodada e encerra a rodada de grupos que está em andamento."
            selected={finalizeOptions.supercopa}
            onPress={() => setFinalizeOptions((current) => ({ ...current, supercopa: !current.supercopa }))}
          />}
          {form.tournamentConfig.supercopa?.enabled && !supercopaLinkFound && <FinalizeInfo icon="link-off" title="Supercopa · sem vínculo ativo" detail="Não encontrei uma rodada de grupos em andamento ligada a esta rodada global. Nenhuma rodada da Supercopa será encerrada." />}
          {form.tournamentConfig.restaUm?.enabled && <FinalizeInfo icon="skull-outline" title="Resta Um · apuração disponível" detail="A rodada concluída libera a prévia do corte. A eliminação continua exigindo confirmação na tela do Resta Um." />}
          {['libertadores', 'recopa', 'formulaDepre', 'cinturao'].filter((id) => form.tournamentConfig[id]?.enabled).map((id) => <FinalizeInfo key={id} icon={id === 'formulaDepre' ? 'flag-checkered' : 'trophy-outline'} title={`${TOURNAMENTS.find((item) => item.id === id)?.label} · vinculada`} detail={id === 'formulaDepre' ? 'As rodadas da Superliga entram no campeonato. Com a Fórmula ativa, o fechamento recalcula pilotos e construtores e guarda auditoria.' : id === 'cinturao' ? 'Use a gestão do Cinturão para importar o resultado, se houver um combate configurado para esta rodada.' : 'Confira ou importe o placar na tela da competição; o status da fase continua sob controle do gestor.'} />)}
          </ScrollView>
          {!!finalizeError && <Text style={styles.errorText}>{finalizeError}</Text>}
          <View style={styles.actionRow}>
            <Pressable disabled={finalizeBusy} onPress={() => setFinalizeModalOpen(false)} style={styles.cancelButton}><Text style={styles.cancelText}>Voltar</Text></Pressable>
            <PrimaryAction title={finalizeBusy ? 'Consolidando…' : 'Confirmar encerramento'} icon={finalizeBusy ? null : 'check'} onPress={confirmRoundFinalization} disabled={finalizeBusy} />
          </View>
        </View>
      </View>
    </Modal>
  </View>;

  return <View style={styles.root}>
    <View style={styles.listHeader}><View style={styles.listHeadingCopy}><Text style={styles.eyebrow}>CALENDÁRIO · TEMPORADA 2027</Text><Text style={styles.title}>Rodadas</Text><Text style={styles.listSubtitle}>{rounds.length} cadastrada(s) · configure jogos, prazos e torneios válidos.</Text></View><Pressable accessibilityRole="button" onPress={openNewRound} style={styles.createButton}><MaterialDesignIcons name="plus" size={19} color="#092447" /><Text style={styles.createButtonText}>Nova rodada</Text></Pressable></View>
    <View style={styles.listFilters}><TextInput value={query} onChangeText={setQuery} placeholder="Buscar número, time ou ID" placeholderTextColor="#8299B2" style={styles.searchInput} /><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.statusFilters}>{[['all', 'Todas'], ...STATUS.map((item) => [String(item.id), item.label])].map(([id, label]) => <Pill key={id} label={label} selected={statusFilter === id} onPress={() => setStatusFilter(id)} />)}</ScrollView></View>
    {error ? <View style={styles.emptyMatches}><MaterialDesignIcons name="cloud-alert-outline" size={28} color="#FFB5A9" /><Text style={styles.emptyTitle}>Lista indisponível</Text><Text style={styles.emptyDetail}>{error}</Text></View> : loading ? <View style={styles.loading}><ActivityIndicator size="large" color="#B9F276" /><Text style={styles.loadingText}>Carregando calendário…</Text></View> : visibleRounds.length ? <ScrollView contentContainerStyle={styles.roundList} showsVerticalScrollIndicator={false}>{visibleRounds.map((round) => <RoundCard key={round.key} round={round} onEdit={() => openEditRound(round)} onDelete={() => requestDelete(round)} onSync={() => syncLiveScores(round)} syncing={syncingRoundKey === round.key} />)}</ScrollView> : <View style={styles.emptyMatches}><MaterialDesignIcons name="calendar-blank-outline" size={28} color="#7591AF" /><Text style={styles.emptyTitle}>{rounds.length ? 'Nenhuma rodada nesse filtro' : 'Ainda não há rodadas'}</Text><Text style={styles.emptyDetail}>{rounds.length ? 'Altere a busca ou o status selecionado.' : 'Crie a primeira rodada da temporada 2027.'}</Text></View>}
  </View>;
}

function blankRound() {
  return { roundNumber: '', status: 0, tournamentConfig: Object.fromEntries(Object.entries(BLANK_TOURNAMENTS).map(([id, config]) => [id, { ...config }])), matches: [] };
}

function RoundCard({ round, onEdit, onDelete, onSync, syncing }) {
  const status = STATUS.find((item) => item.id === Number(round.status || 0)) || STATUS[0];
  const tournaments = Array.isArray(round.tournaments) ? round.tournaments : Object.entries(round.tournamentConfig || {}).filter(([, value]) => (typeof value === 'boolean' ? value : value?.enabled)).map(([id]) => id);
  const lastSync = Number(round.lastScoreSyncAt) || 0;
  return <View style={styles.roundCard}>
    <View style={styles.roundCardTop}><View style={styles.numberBadge}><Text style={styles.numberBadgeLabel}>RODADA</Text><Text style={styles.numberBadgeValue}>{round.roundNumber || round.seqNumber || '—'}</Text></View><View style={styles.roundCardInfo}><View style={styles.roundCardMeta}><View style={[styles.statusDot, { backgroundColor: status.id === 1 ? '#B9F276' : status.id === 2 ? '#7DC5FF' : '#9AAFC4' }]} /><Text style={styles.roundStatus}>{status.label}</Text><Text style={styles.dotSep}>·</Text><Text style={styles.matchCount}>{toArray(round.matches).length} jogos</Text></View><Text style={styles.roundDate}>{formatDateTime(round.finishTimestamp || round.startTimestamp)}</Text><Text numberOfLines={2} style={styles.roundMatchNames}>{toArray(round.matches).slice(0, 2).map((match) => `${match.homeTeamName || match.externalHomeName || 'Time a definir'} × ${match.awayTeamName || match.externalAwayName || 'Time a definir'}`).join('  ·  ')}{toArray(round.matches).length > 2 ? `  +${toArray(round.matches).length - 2}` : ''}</Text></View><View style={styles.cardActions}><IconButton label="Editar rodada" icon="pencil-outline" onPress={onEdit} /><IconButton label="Excluir rodada" icon="delete-outline" danger onPress={onDelete} /></View></View>
    {status.id > 0 && <View style={styles.liveSyncRow}><Text style={styles.liveSyncNote}>{status.id === 1 ? `Atualização automática a cada minuto${lastSync ? ` · última ${new Date(lastSync).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}` : ''}` : lastSync ? `Última consulta · ${new Date(lastSync).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}` : 'Consulta placares e artilheiros na ESPN'}</Text><Pressable accessibilityRole="button" accessibilityLabel={`Processar placares e artilheiros da rodada ${status.id === 2 ? 'concluída' : 'ativa'} pela ESPN`} disabled={syncing} onPress={onSync} style={[styles.liveSyncButton, syncing && styles.disabled]}>{syncing ? <ActivityIndicator size="small" color="#092447" /> : <MaterialDesignIcons name="sync" size={15} color="#092447" />}<Text style={styles.liveSyncButtonText}>{syncing ? 'Processando…' : status.id === 2 ? 'Reprocessar pontuação' : 'Processar agora'}</Text></Pressable></View>}
    <View style={styles.roundTournamentTags}>{tournaments.map((id) => { const tournament = TOURNAMENTS.find((item) => item.id === id); return <View key={id} style={styles.roundTag}><Text style={styles.roundTagText}>{tournament?.label || id}</Text></View>; })}</View>
  </View>;
}

function MatchEditor({ match, index, onUpdateDate, onRemove }) {
  const homeName = match.homeTeamName || match.externalHomeName || 'Mandante';
  const awayName = match.awayTeamName || match.externalAwayName || 'Visitante';
  return <View style={styles.matchEditor}>
    <View style={styles.matchEditorTop}><View style={styles.matchIndex}><Text style={styles.matchIndexText}>{String(index + 1).padStart(2, '0')}</Text></View><View style={styles.matchSource}><MaterialDesignIcons name={match.apiProvider === 'espn' ? 'cloud-check-outline' : 'pencil-outline'} size={14} color="#AFC5DD" /><Text style={styles.matchSourceText}>{match.apiProvider === 'espn' ? (match.apiLeagueName || 'ESPN') : 'JOGO MANUAL'}</Text></View><IconButton label="Remover jogo" icon="close" danger onPress={() => onRemove(index)} /></View>
    {match.apiProvider === 'manual' ? <View style={styles.teamsMatchRow}><TextInput value={match.homeTeamName || ''} onChangeText={(value) => onUpdateDate(index, 'homeTeamName', value)} placeholder="Mandante" placeholderTextColor="#8299B2" style={[styles.input, styles.manualTeamInput]} /><Text style={styles.matchVs}>×</Text><TextInput value={match.awayTeamName || ''} onChangeText={(value) => onUpdateDate(index, 'awayTeamName', value)} placeholder="Visitante" placeholderTextColor="#8299B2" style={[styles.input, styles.manualTeamInput]} /></View> : <View style={styles.teamsMatchRow}>{match.homeTeamImage ? <Image source={{ uri: match.homeTeamImage }} style={styles.espnTeamLogo} resizeMode="contain" /> : <MaterialDesignIcons name="shield-outline" size={21} color="#8299B2" />}<Text numberOfLines={2} style={styles.espnTeamName}>{homeName}</Text><Text style={styles.matchVs}>×</Text><Text numberOfLines={2} style={[styles.espnTeamName, styles.espnTeamNameAway]}>{awayName}</Text>{match.awayTeamImage ? <Image source={{ uri: match.awayTeamImage }} style={styles.espnTeamLogo} resizeMode="contain" /> : <MaterialDesignIcons name="shield-outline" size={21} color="#8299B2" />}</View>}
    {match.apiProvider === 'espn' && <Text style={styles.matchMappingNote}>Times, nomes e escudos registrados diretamente da ESPN.</Text>}
    <View style={styles.dateRow}><DateField label="DATA · MANAUS" value={match.localDate || ''} onChangeText={(value) => onUpdateDate(index, 'localDate', value)} /><DateField label="HORÁRIO" value={match.localTime || ''} onChangeText={(value) => onUpdateDate(index, 'localTime', value)} time /></View>
  </View>;
}

function FixtureResult({ fixture, onPress }) {
  return <Pressable onPress={onPress} style={[styles.fixtureRow, fixture.selected && styles.fixtureSelected]}>
    <MaterialDesignIcons name={fixture.selected ? 'checkbox-marked' : 'checkbox-blank-outline'} size={21} color={fixture.selected ? '#B9F276' : '#8299B2'} />
    {fixture.homeLogo ? <Image source={{ uri: fixture.homeLogo }} style={styles.espnTeamLogo} resizeMode="contain" /> : <MaterialDesignIcons name="shield-outline" size={20} color="#8299B2" />}<View style={styles.fixtureCopy}><Text style={styles.fixtureTeams}>{fixture.homeName} × {fixture.awayName}</Text><Text style={styles.fixtureMeta}>{fixture.leagueName} · {formatDateTime(fixture.timestamp)} · {fixture.statusShort}</Text><Text style={[styles.filterReason, fixture.includedByDefault ? styles.filterIncluded : styles.filterExcluded]}>{fixture.includedByDefault ? 'PADRÃO · ' : 'FORA DO PADRÃO · '}{fixture.filterReason}</Text></View>{fixture.awayLogo ? <Image source={{ uri: fixture.awayLogo }} style={styles.espnTeamLogo} resizeMode="contain" /> : <MaterialDesignIcons name="shield-outline" size={20} color="#8299B2" />}
  </Pressable>;
}

function SectionTitle({ icon, title, detail }) { return <View style={styles.sectionTitleRow}><View style={styles.sectionIcon}><MaterialDesignIcons name={icon} size={19} color="#B9F276" /></View><View style={styles.sectionTitleCopy}><Text style={styles.sectionTitle}>{title}</Text><Text style={styles.sectionDetail}>{detail}</Text></View></View>; }
function FinalizeOption({ title, detail, selected, onPress, mandatory = false }) { return <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: selected, disabled: mandatory }} disabled={mandatory} onPress={onPress} style={[styles.finalizeOption, selected && styles.finalizeOptionSelected, mandatory && styles.finalizeOptionMandatory]}><MaterialDesignIcons name={selected ? 'checkbox-marked-circle' : 'checkbox-blank-circle-outline'} size={21} color={selected ? '#B9F276' : '#839BB4'} /><View style={styles.flex}><Text style={styles.finalizeItemTitle}>{title}</Text><Text style={styles.finalizeItemCopy}>{detail}</Text></View></Pressable>; }
function FinalizeInfo({ icon, title, detail }) { return <View style={styles.finalizeInfo}><MaterialDesignIcons name={icon} size={18} color="#91A9C7" /><View style={styles.flex}><Text style={styles.finalizeItemTitle}>{title}</Text><Text style={styles.finalizeItemCopy}>{detail}</Text></View></View>; }
function DateField({ label, value, onChangeText, time = false }) { return <View style={styles.formField}><Text style={styles.fieldLabel}>{label}</Text><TextInput value={value} onChangeText={onChangeText} placeholder={time ? '20:00' : 'AAAA-MM-DD'} placeholderTextColor="#8399B2" style={styles.input} autoCapitalize="none" keyboardType={time ? 'numbers-and-punctuation' : 'numbers-and-punctuation'} maxLength={time ? 5 : 10} /></View>; }
function Pill({ label, selected, onPress, icon }) { return <Pressable accessibilityRole="button" accessibilityState={{ selected }} onPress={onPress} style={[styles.pill, selected && styles.pillSelected]}>{icon && <MaterialDesignIcons name={icon} size={14} color={selected ? '#092447' : '#AFC5DD'} />}<Text style={[styles.pillText, selected && styles.pillTextSelected]}>{label}</Text></Pressable>; }
function PrimaryAction({ title, icon, onPress, disabled }) { return <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress} style={[styles.primaryAction, disabled && styles.disabled]}>{icon && <MaterialDesignIcons name={icon} size={17} color="#092447" />}<Text style={styles.primaryActionText}>{title}</Text></Pressable>; }
function IconButton({ label, icon, onPress, danger = false }) { return <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={[styles.iconButton, danger && styles.iconButtonDanger]}><MaterialDesignIcons name={icon} size={18} color={danger ? '#FFAAA0' : '#C8D8E8'} /></Pressable>; }

function validateRoundForm(form, rounds, editingKey, seasonStatus) {
  const errors = [];
  const number = Number(form.roundNumber);
  if (!Number.isInteger(number) || number < 1) errors.push('Informe um número inteiro de rodada, a partir de 1.');
  if (rounds.some((round) => round.key !== editingKey && Number(round.roundNumber || round.seqNumber) === number)) errors.push(`A rodada ${number} já existe.`);
  if (!TOURNAMENTS.some(({ id }) => form.tournamentConfig[id]?.enabled)) errors.push('Ative ao menos um torneio para esta rodada.');
  if (form.matches.length < 2) errors.push('A rodada precisa ter pelo menos dois jogos.');
  form.matches.forEach((match, index) => {
    if (!match.homeTeam || !match.awayTeam || !(match.homeTeamName || match.externalHomeName) || !(match.awayTeamName || match.externalAwayName)) errors.push(`Jogo ${index + 1}: os dois times precisam ter identificador e nome.`);
    if (match.homeTeam && match.homeTeam === match.awayTeam) errors.push(`Jogo ${index + 1}: os times precisam ser diferentes.`);
    if (!match.timestamp || !Number.isFinite(toTimestamp(match.timestamp))) errors.push(`Jogo ${index + 1}: informe data e horário válidos.`);
  });
  if (!editingKey && form.matches.length) {
    const firstKickoff = Math.min(...form.matches.map((match) => toTimestamp(match.timestamp)).filter(Number.isFinite));
    if (Number.isFinite(firstKickoff) && firstKickoff < Date.now() + 18 * 60 * 60 * 1000) errors.push('O primeiro jogo precisa começar pelo menos 18 horas depois da criação da rodada.');
  }
  if (Number(form.status) === 1 && normalizeSeasonStatus(seasonStatus) !== 'em_andamento') errors.push('A temporada precisa estar “Em Andamento” para abrir a rodada.');
  return errors;
}

async function fetchScoreboard(league, day) {
  const date = day.replace(/-/g, '');
  const url = `${espnApiBaseUrl()}/api/espn?resource=scoreboard&league=${encodeURIComponent(league)}&dates=${date}&limit=200`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 9000);
  try {
    const response = await fetch(url, { headers: { Accept: 'application/json' }, signal: controller.signal });
    const responseText = await response.text();
    let payload;
    try { payload = JSON.parse(responseText); }
    catch {
      if (!response.ok) throw new Error(`ESPN ${league} respondeu HTTP ${response.status}.`);
      throw new Error('O serviço de placares respondeu em um formato inválido. Tente novamente em instantes.');
    }
    if (!response.ok) throw new Error(payload?.error || `ESPN ${league} (${response.status})`);
    return payload.events || [];
  } finally { clearTimeout(timeout); }
}

async function fetchEspnPlayerStats(league, eventId) {
  const url = `${espnApiBaseUrl()}/api/espn?resource=summary&league=${encodeURIComponent(league)}&event=${encodeURIComponent(eventId)}`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 9000);
  try {
    const response = await fetch(url, { headers: { Accept: 'application/json' }, signal: controller.signal });
    const text = await response.text();
    let payload;
    try { payload = JSON.parse(text); }
    catch { throw new Error('A ESPN retornou um resumo em formato inválido.'); }
    if (!response.ok) throw new Error(payload?.error || `ESPN (${response.status})`);
    return playerStatsFromSummary(payload);
  } finally { clearTimeout(timeout); }
}

function espnApiBaseUrl() {
  const configured = process.env.EXPO_PUBLIC_API_BASE_URL;
  if (configured) return configured.replace(/\/$/, '');
  if (Platform.OS === 'web' && typeof window !== 'undefined' && window.location.hostname.endsWith('vercel.app')) return window.location.origin;
  return 'https://brdadepre.vercel.app';
}

function playerStatsFromSummary(summary) {
  const stats = {};
  if (!Array.isArray(summary?.keyEvents)) throw new Error('O resumo da ESPN ainda não inclui os eventos de gol.');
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

function applyDefaultFixtureFilter(event, league) {
  const competition = event.competitions?.[0] || {};
  const competitors = competition.competitors || [];
  const names = competitors.map((item) => normalizeName(item.team?.displayName || item.team?.name || item.displayName || '')).filter(Boolean);
  const stage = normalizeName([event.name, event.shortName, event.season?.name, event.competitions?.[0]?.notes?.map((note) => note.headline).join(' ')].filter(Boolean).join(' '));
  const isKnockout = /roundof32|roundof16|roundof8|roundof4|roundof2|16avos|oitavas|quartas|semifinal|final|knockout|playoff|last16|quarterfinal|fifthround/.test(stage);
  const hasBrazilBig = names.some((name) => BRAZIL_BIG_TEAMS.some((team) => name.includes(team)));
  const hasBrazil = names.some((name) => BRAZIL_TEAMS.some((team) => name.includes(team)));
  const hasSouthBig = hasBrazil || names.some((name) => ARGENTINE_BIG_TEAMS.some((team) => name.includes(team)));
  const hasPremBig = names.filter((name) => PREMIER_BIG_SIX.some((team) => name.includes(team))).length >= 2;
  const hasSpanishClassic = names.some((name) => name.includes('realmadrid')) && names.some((name) => name.includes('barcelona'));
  const includedClub = ['realmadrid', 'barcelona', 'atleticomadrid', 'parissaintgermain', 'psg', 'bayernmunich', 'bayernmunchen', 'borussiadortmund', 'juventus', 'intermilan', 'internazionale', 'acmilan', 'napoli', 'roma', 'benfica', 'porto', 'sportingcp', ...PREMIER_BIG_SIX].some((team) => names.some((name) => name.includes(team)));
  const text = normalizeName(`${league.label} ${event.name || ''} ${event.season?.name || ''}`);
  const intercontinental = league.code.includes('intercontinental') || text.includes('intercontinentalcup');
  let include = false;
  let reason = '';
  switch (league.filter) {
    case 'all': include = true; reason = 'todos os jogos deste torneio'; break;
    case 'brazilBig': include = hasBrazilBig; reason = include ? 'participação de um dos grandes do Brasil' : 'sem um dos grandes brasileiros'; break;
    case 'copaBrasil': include = /roundof32|roundof16|roundof8|roundof4|roundof2|16avos|oitavas|quartas|semifinal|final|knockout|playoff|last16|quarterfinal|fifthround/.test(stage) || hasBrazilBig; reason = include && isKnockout ? 'fase de mata-mata a partir dos 16 avos' : include ? 'participação de um dos grandes do Brasil' : 'fase inicial sem grande brasileiro'; break;
    case 'clubWorld': include = !intercontinental || /semifinal|final/.test(stage); reason = intercontinental ? (include ? 'semifinal ou final da Copa Intercontinental' : 'fase anterior à semifinal') : 'Super Mundial: todos os jogos'; break;
    case 'southAmericaBig': include = hasSouthBig; reason = include ? 'brasileiro, River Plate ou Boca Juniors' : 'sem brasileiro, River Plate ou Boca Juniors'; break;
    case 'champions': include = isKnockout || includedClub; reason = isKnockout ? 'mata-mata completo' : include ? 'participação de clube de interesse' : 'sem clube de interesse na fase de liga'; break;
    case 'europeClassic': include = hasPremBig; reason = include ? 'clássico entre clubes do Big Six' : 'somente clássicos entre clubes do Big Six'; break;
    case 'spainClassic': include = hasSpanishClassic; reason = include ? 'Real Madrid × Barcelona' : 'somente Real Madrid × Barcelona'; break;
    case 'europeOther': include = false; reason = 'nenhum clássico padrão definido para esta liga'; break;
    default: reason = 'critério padrão não configurado';
  }
  return { include, reason };
}

function getEspnStatusShort(status) {
  const name = String(status?.name || '').toUpperCase();
  if (name.includes('CANCEL')) return 'CANC';
  if (status?.completed || name.includes('FINAL') || status?.state === 'post') return 'FT';
  if (name.includes('HALFTIME')) return 'HT';
  if (status?.state === 'in' || name.includes('IN_PROGRESS')) return 'LIVE';
  if (name.includes('POSTPONED')) return 'PST';
  return 'NS';
}

function espnDateForTimestamp(timestamp) {
  const value = typeof timestamp === 'number' ? timestamp : Date.parse(timestamp || '');
  if (!Number.isFinite(value)) return '';
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Manaus', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date(value));
  const date = Object.fromEntries(parts.map(({ type, value: part }) => [type, part]));
  return `${date.year}-${date.month}-${date.day}`;
}

function isReadyForScoreSync(timestamp, now) {
  const value = typeof timestamp === 'number' ? timestamp : Date.parse(timestamp || '');
  return !Number.isFinite(value) || now >= value - 30 * 60 * 1000;
}

function currentTimestamp() { return Date.now(); }

function hasExtraTimeOrPenalties(event) {
  const status = event.status || {};
  const type = status.type || {};
  const notes = (event.competitions?.[0]?.notes || []).map((note) => note.headline);
  const details = [type.name, type.description, type.detail, type.shortDetail, status.displayClock, status.period, ...notes].filter(Boolean).join(' ').toLowerCase();
  return /extra.?time|after extra|penalt|shoot.?out|\baet\b|\bpen\b/.test(details);
}

function getEspnTeamLogo(team) { return team?.logos?.[0]?.href || team?.logo || ''; }

function normalizeName(value) { return String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/&/g, 'and').replace(/\b(fc|ec|sc|ac|cf|cr|cd|club|de|do|da|football|club)\b/g, '').replace(/[^a-z0-9]/g, ''); }
function normalizeSeasonStatus(status) {
  const value = String(status || '').trim().toLowerCase().replace(/[ -]/g, '_');
  return ({ active: 'em_andamento', open: 'em_andamento', draft: 'a_iniciar', preparation: 'a_iniciar', prepared: 'a_iniciar', complete: 'concluida', finished: 'concluida', closed: 'concluida' })[value] || value;
}
function isIsoDate(value) { if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false; const parsed = Date.parse(`${value}T00:00:00Z`); return Number.isFinite(parsed) && new Date(parsed).toISOString().slice(0, 10) === value; }
function listDays(from, to) { const days = []; const date = new Date(`${from}T00:00:00Z`); const end = new Date(`${to}T00:00:00Z`); while (date <= end) { days.push(date.toISOString().slice(0, 10)); date.setUTCDate(date.getUTCDate() + 1); } return days; }
async function mapConcurrent(values, limit, mapper) { const output = new Array(values.length); let index = 0; const workers = Array.from({ length: Math.min(limit, values.length) }, async () => { while (index < values.length) { const current = index++; output[current] = await mapper(values[current]); } }); await Promise.all(workers); return output; }
function toArray(value) { return Array.isArray(value) ? value.filter(Boolean) : Object.values(value || {}).filter(Boolean); }
function toTimestamp(value) { const result = typeof value === 'number' ? value : Date.parse(value || ''); return Number.isFinite(result) ? result : Number.NaN; }
function localDateAfter(days) { const date = new Date(Date.now() + days * 86400000); const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Manaus', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(date); const values = Object.fromEntries(parts.map((part) => [part.type, part.value])); return `${values.year}-${values.month}-${values.day}`; }
function dateParts(value) { const date = new Date(value); if (Number.isNaN(date.getTime())) return { localDate: '', localTime: '' }; const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Manaus', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(date); const data = Object.fromEntries(parts.map((part) => [part.type, part.value])); return { localDate: `${data.year}-${data.month}-${data.day}`, localTime: `${data.hour}:${data.minute}` }; }
function parseManausDateTime(date, time) { if (!isIsoDate(date) || !/^\d{2}:\d{2}$/.test(time || '')) return null; const [hours, minutes] = time.split(':').map(Number); if (hours > 23 || minutes > 59) return null; const parsed = new Date(`${date}T${time}:00-04:00`); return Number.isNaN(parsed.getTime()) ? null : parsed; }
function formatDateTime(value) { const time = toTimestamp(value); return Number.isFinite(time) ? new Date(time).toLocaleString('pt-BR', { timeZone: 'America/Manaus', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : 'Data a definir'; }
function earliestMatchLabel(matches) { const earliest = matches.map((match) => match.timestamp).filter(Boolean).sort((a, b) => toTimestamp(a) - toTimestamp(b))[0]; return earliest ? `Primeiro jogo: ${formatDateTime(earliest)} · horário de Manaus` : 'Defina data e horário dos jogos'; }
function findExistingMatch(matches, next) { return toArray(matches).find((match) => next.apiFixtureId && String(match.apiFixtureId) === String(next.apiFixtureId) && match.apiLeagueCode === next.apiLeagueCode) || toArray(matches).find((match) => next.matchId && match.matchId === next.matchId) || toArray(matches).find((match) => match.homeTeam === next.homeTeam && match.awayTeam === next.awayTeam); }
function parseScore(value) { if (value === undefined || value === null || value === '') return null; const score = Number(value); return Number.isFinite(score) ? score : null; }
function nowTimestamp() { return Date.now(); }
function normalizeFormulaTeams(value) { return (Array.isArray(value) ? value : Object.entries(value || {}).map(([id, team]) => ({ id, ...(team || {}) }))).filter(Boolean).map((team) => ({ id: String(team.id || ''), name: String(team.name || '') })).filter((team) => team.id && team.name); }
function predictionCount(matches) { return toArray(matches).reduce((total, match) => total + Object.keys(match.predictions || {}).length + Object.keys(match.wildcardPredictions || {}).length, 0); }
function isCompleteFinalResult(result) { return result?.homeScore !== null && result?.homeScore !== undefined && result?.homeScore !== '' && result?.awayScore !== null && result?.awayScore !== undefined && result?.awayScore !== '' && Number.isInteger(Number(result.homeScore)) && Number(result.homeScore) >= 0 && Number.isInteger(Number(result.awayScore)) && Number(result.awayScore) >= 0; }
function normalizeSuperligaStages(value) { const values = Array.isArray(value) ? value : value ? [value] : []; return [...new Set(values.filter((stage) => ['regular', 'top8', 'secondary'].includes(stage)))]; }
function normalizePhaseStatus(value) { if (value === 1 || value === true) return 'active'; if (value === 2) return 'complete'; return String(value || 'pending').toLowerCase(); }
function superligaStageLabel(stage) { return ({ regular: 'Fase geral', top8: 'Liga do Top 8', secondary: 'X-Salada' })[stage] || stage; }
function readIds(value) { if (Array.isArray(value)) return value.map((entry) => typeof entry === 'string' ? entry : entry?.uid || entry?.playerId || entry?.userId).filter(Boolean); return Object.entries(value || {}).filter(([, enabled]) => enabled !== false && enabled !== null).map(([uid]) => uid); }
function normalizeStandings(raw, participantIds) {
  const rows = (Array.isArray(raw) ? raw.map((entry, index) => ({ ...(entry || {}), uid: entry?.uid || entry?.playerId || entry?.userId || String(index) })) : Object.entries(raw || {}).map(([uid, entry]) => ({ ...(entry || {}), uid: entry?.uid || entry?.playerId || entry?.userId || uid }))).filter((entry) => participantIds.includes(entry.uid));
  const byUid = new Map(rows.map((entry) => [entry.uid, entry]));
  participantIds.forEach((uid) => { if (!byUid.has(uid)) byUid.set(uid, { uid, earnedPoints: 0, lastRoundPoints: 0, previousPosition: 9999, position: 9999 }); });
  return [...byUid.values()];
}
function numericPoints(entry) { return Number(entry?.earnedPoints ?? entry?.pointsEarned ?? entry?.points ?? entry?.totalPoints ?? entry?.pts ?? 0) || 0; }
function includesStartingBonus(entry) { return entry?.bonusIncluded === true || entry?.pointsIncludeBonus === true; }
function isValidSignedPoints(value) { return value !== null && value !== undefined && value !== '' && Number.isInteger(Number(value)); }
function confirmAsync(title, message) { return new Promise((resolve) => Alert.alert(title, message, [{ text: 'Cancelar', style: 'cancel', onPress: () => resolve(false) }, { text: 'Continuar', style: 'destructive', onPress: () => resolve(true) }], { cancelable: true, onDismiss: () => resolve(false) })); }
async function createRoundBackup(key, data, reason) { const backup = push(ref(database, `backups/seasons/${SEASON}/rounds/${key}`)); await set(backup, { reason, createdAt: Date.now(), data }); }

const styles = StyleSheet.create({
  root: { flex: 1, paddingTop: 8 },
  listHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginTop: 17, marginBottom: 16 },
  listHeadingCopy: { flex: 1 },
  eyebrow: { color: '#9DB6CF', fontSize: 8, letterSpacing: 1.15, fontWeight: '900' },
  title: { color: '#F4F8FD', fontSize: 25, fontWeight: '900', marginTop: 3 },
  listSubtitle: { maxWidth: 340, color: '#9DB2C9', fontSize: 11, lineHeight: 16, marginTop: 4 },
  createButton: { minHeight: 45, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, paddingHorizontal: 12, borderRadius: 11, backgroundColor: '#B9F276', borderBottomWidth: 3, borderBottomColor: '#76B44D' },
  createButtonText: { color: '#092447', fontSize: 10, fontWeight: '900' },
  listFilters: { gap: 10, marginBottom: 12 },
  searchInput: { minHeight: 44, paddingHorizontal: 12, color: '#F2F6FA', borderRadius: 10, borderWidth: 1, borderColor: '#315578', backgroundColor: '#0C2547', fontSize: 12 },
  statusFilters: { gap: 6, paddingVertical: 2 },
  roundList: { paddingBottom: 18, gap: 10 },
  roundCard: { padding: 13, borderRadius: 14, backgroundColor: '#0C2547', borderWidth: 1, borderColor: '#29496B' },
  roundCardTop: { flexDirection: 'row', alignItems: 'center', gap: 11 },
  numberBadge: { width: 53, height: 58, alignItems: 'center', justifyContent: 'center', borderRadius: 11, borderWidth: 1, borderColor: '#55754D', backgroundColor: '#17392F' },
  numberBadgeLabel: { color: '#A6C798', fontSize: 6, letterSpacing: .7, fontWeight: '900' },
  numberBadgeValue: { color: '#D7F7B9', fontSize: 21, fontWeight: '900' },
  roundCardInfo: { flex: 1, minWidth: 0 },
  roundCardMeta: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  statusDot: { width: 7, height: 7, borderRadius: 4 },
  roundStatus: { color: '#E1EAF4', fontSize: 9, fontWeight: '900' },
  dotSep: { color: '#718AA4', fontSize: 10 },
  matchCount: { color: '#A8BDD3', fontSize: 9 },
  roundDate: { color: '#B9F276', fontSize: 10, fontWeight: '800', marginTop: 5 },
  roundMatchNames: { color: '#9FB4CA', fontSize: 9, lineHeight: 13, marginTop: 4 },
  liveSyncRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginTop: 11, paddingTop: 10, borderTopWidth: 1, borderTopColor: 'rgba(153,182,211,.13)' },
  liveSyncNote: { flex: 1, color: '#9CB2C8', fontSize: 8, fontWeight: '700' },
  liveSyncButton: { minHeight: 34, paddingHorizontal: 10, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, borderRadius: 9, backgroundColor: '#B9F276' },
  liveSyncButtonText: { color: '#092447', fontSize: 8, fontWeight: '900' },
  cardActions: { flexDirection: 'row', gap: 4 },
  roundTournamentTags: { flexDirection: 'row', flexWrap: 'wrap', gap: 5, marginTop: 11 },
  roundTag: { paddingHorizontal: 7, paddingVertical: 5, borderRadius: 7, backgroundColor: '#15334C' },
  roundTagText: { color: '#BCD1E5', fontSize: 8, fontWeight: '800' },
  iconButton: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center', borderRadius: 9, borderWidth: 1, borderColor: '#355677', backgroundColor: '#142F4C' },
  iconButtonDanger: { borderColor: '#67414A', backgroundColor: '#3D2A3B' },
  loading: { minHeight: 200, justifyContent: 'center', alignItems: 'center', gap: 10 },
  loadingText: { color: '#AFC5DD', fontSize: 11 },
  emptyMatches: { minHeight: 160, alignItems: 'center', justifyContent: 'center', padding: 20, borderRadius: 14, borderWidth: 1, borderColor: '#29496B', backgroundColor: '#0C2547' },
  emptyTitle: { color: '#E9F0F8', fontSize: 13, fontWeight: '900', marginTop: 10, textAlign: 'center' },
  emptyDetail: { color: '#9DB2C9', fontSize: 10, lineHeight: 15, marginTop: 5, textAlign: 'center' },
  pill: { minHeight: 34, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, paddingHorizontal: 10, borderRadius: 9, borderWidth: 1, borderColor: '#3A5570', backgroundColor: '#122D4A' },
  pillSelected: { borderColor: '#8BBF61', backgroundColor: '#B9F276' },
  pillText: { color: '#BBCBDB', fontSize: 8, fontWeight: '900' },
  pillTextSelected: { color: '#092447' },
  editorHeader: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 15, marginBottom: 12 },
  backButton: { width: 42, height: 42, alignItems: 'center', justifyContent: 'center', borderRadius: 12, borderWidth: 1, borderColor: '#315578', backgroundColor: '#0C2547' },
  editorTitleCopy: { flex: 1 },
  editorContent: { paddingBottom: 34, gap: 12 },
  sectionCard: { padding: 14, borderRadius: 15, borderWidth: 1, borderColor: '#29496B', backgroundColor: '#0C2547' },
  sectionTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 9, marginBottom: 13 },
  sectionIcon: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center', borderRadius: 10, backgroundColor: '#17392F' },
  sectionTitleCopy: { flex: 1 },
  sectionTitle: { color: '#F0F5FA', fontSize: 13, fontWeight: '900' },
  sectionDetail: { color: '#91A9C7', fontSize: 9, lineHeight: 13, marginTop: 3 },
  filterHelp: { color: '#AFC2D5', fontSize: 9, lineHeight: 14, marginTop: -4, marginBottom: 5 },
  formRow: { flexDirection: 'row', gap: 9 },
  formField: { flex: 1, minWidth: 0, gap: 5 },
  fieldLabel: { color: '#9FB5CB', fontSize: 8, letterSpacing: .7, fontWeight: '900' },
  input: { minHeight: 43, paddingHorizontal: 10, color: '#F2F6FA', borderRadius: 9, borderWidth: 1, borderColor: '#3A5874', backgroundColor: '#0A1F3A', fontSize: 11 },
  statusField: { justifyContent: 'flex-end', paddingBottom: 11 },
  statusSummary: { color: '#B9F276', fontSize: 12, fontWeight: '900' },
  statusPills: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 9 },
  warning: { color: '#FFD78C', fontSize: 10, lineHeight: 15, marginTop: 9 },
  subLabel: { marginTop: 17, marginBottom: 8 },
  tournamentGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  tournamentToggle: { minHeight: 39, width: '48%', paddingHorizontal: 9, flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 9, borderWidth: 1, borderColor: '#36536F', backgroundColor: '#112C49' },
  tournamentToggleOn: { borderColor: '#55754D', backgroundColor: '#15372F' },
  tournamentLabel: { flex: 1, color: '#AFC2D5', fontSize: 9, fontWeight: '800' },
  tournamentLabelOn: { color: '#D7EFC2' },
  policyNote: { marginTop: 11, padding: 10, color: '#D0E6B8', backgroundColor: '#15372F', borderWidth: 1, borderColor: '#426552', borderRadius: 9, fontSize: 9, lineHeight: 14 },
  stageBox: { marginTop: 10, padding: 10, borderRadius: 11, borderWidth: 1, borderColor: '#36536F', backgroundColor: '#102844' },
  stageCopy: { marginBottom: 8 },
  stageTitle: { color: '#E2EDF7', fontSize: 10, fontWeight: '900' },
  stageDetail: { color: '#91A9C7', fontSize: 9, marginTop: 3 },
  stageChoices: { flexDirection: 'row', gap: 7 },
  dateRow: { flexDirection: 'row', gap: 9, marginTop: 9 },
  leagueHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 13, marginBottom: 8 },
  textAction: { color: '#B9F276', fontSize: 9, fontWeight: '900' },
  leagueGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  leagueChip: { minHeight: 32, flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, borderRadius: 8, borderWidth: 1, borderColor: '#36536F', backgroundColor: '#102844' },
  leagueChipSelected: { borderColor: '#55754D', backgroundColor: '#15372F' },
  leagueChipText: { color: '#AFC2D5', fontSize: 8, fontWeight: '800' },
  leagueChipTextSelected: { color: '#D7EFC2' },
  primaryAction: { minHeight: 43, paddingHorizontal: 13, marginTop: 11, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, borderRadius: 10, backgroundColor: '#B9F276', borderBottomWidth: 3, borderBottomColor: '#76B44D' },
  primaryActionText: { color: '#092447', fontSize: 10, fontWeight: '900' },
  disabled: { opacity: .5 },
  apiSpinner: { marginTop: 9 },
  errorText: { color: '#FFB5A9', fontSize: 10, lineHeight: 15, marginTop: 9 },
  successText: { color: '#C6EDA7', fontSize: 10, lineHeight: 15, marginTop: 9 },
  resultsToolbar: { marginTop: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  moreResults: { minHeight: 40, alignItems: 'center', justifyContent: 'center' },
  fixtureRow: { minHeight: 64, marginTop: 6, padding: 9, flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 10, borderWidth: 1, borderColor: '#314E69', backgroundColor: '#102844' },
  fixtureSelected: { borderColor: '#55754D', backgroundColor: '#14342F' },
  fixtureCopy: { flex: 1 },
  fixtureTeams: { color: '#E4EDF6', fontSize: 10, fontWeight: '900' },
  fixtureMeta: { color: '#9CB2C8', fontSize: 8, marginTop: 3 },
  filterReason: { fontSize: 7, fontWeight: '900', letterSpacing: .25, marginTop: 4 },
  filterIncluded: { color: '#B9F276' },
  filterExcluded: { color: '#F6C882' },
  gamesHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 7 },
  addManual: { minHeight: 35, paddingHorizontal: 9, flexDirection: 'row', alignItems: 'center', gap: 3, borderRadius: 8, backgroundColor: '#B9F276' },
  addManualText: { color: '#092447', fontSize: 8, fontWeight: '900' },
  matchEditor: { marginTop: 9, padding: 10, borderRadius: 11, borderWidth: 1, borderColor: '#314E69', backgroundColor: '#102844' },
  matchEditorTop: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  matchIndex: { width: 26, height: 26, alignItems: 'center', justifyContent: 'center', borderRadius: 8, backgroundColor: '#193A56' },
  matchIndexText: { color: '#C7D8E7', fontSize: 8, fontWeight: '900' },
  matchSource: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 5 },
  matchSourceText: { color: '#9CB2C8', fontSize: 7, fontWeight: '900', letterSpacing: .5 },
  teamsMatchRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 8 },
  teamSelect: { flex: 1, minWidth: 0, minHeight: 40, paddingHorizontal: 8, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 3, borderRadius: 8, borderWidth: 1, borderColor: '#3A5874', backgroundColor: '#0A1F3A' },
  teamSelectText: { flex: 1, color: '#E2EDF7', fontSize: 9, fontWeight: '800' },
  unselectedTeam: { color: '#8299B2' },
  matchMappingNote: { color: '#F3CE8A', fontSize: 8, lineHeight: 12, marginTop: 6 },
  espnTeamLogo: { width: 25, height: 25, flexShrink: 0 },
  espnTeamName: { flex: 1, color: '#E2EDF7', fontSize: 9, fontWeight: '800', textAlign: 'left' },
  espnTeamNameAway: { textAlign: 'right' },
  manualTeamInput: { flex: 1, minWidth: 0, minHeight: 38, paddingHorizontal: 7, fontSize: 9 },
  matchVs: { color: '#B9F276', fontSize: 12, fontWeight: '900' },
  roundSummary: { minHeight: 36, marginTop: 10, flexDirection: 'row', alignItems: 'center', gap: 7 },
  roundSummaryText: { color: '#B9F276', fontSize: 9, fontWeight: '800' },
  actionRow: { flexDirection: 'row', gap: 8, marginTop: 1 },
  cancelButton: { minWidth: 88, minHeight: 43, alignItems: 'center', justifyContent: 'center', borderRadius: 10, borderWidth: 1, borderColor: '#3A5874', backgroundColor: '#102844' },
  cancelText: { color: '#C7D8E7', fontSize: 10, fontWeight: '900' },
  modalShade: { flex: 1, padding: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(2,9,23,.75)' },
  finalizeModal: { width: '100%', maxWidth: 520, maxHeight: '88%', padding: 17, gap: 9, borderRadius: 16, borderWidth: 1, borderColor: '#36536F', backgroundColor: '#0B2140' },
  finalizeOptionsList: { flexShrink: 1 },
  modalTitleCopy: { flex: 1 },
  finalizeSummary: { minHeight: 58, padding: 10, flexDirection: 'row', alignItems: 'center', gap: 9, borderRadius: 10, borderWidth: 1, borderColor: '#426552', backgroundColor: '#15372F' },
  finalizeOption: { minHeight: 62, padding: 10, flexDirection: 'row', alignItems: 'center', gap: 9, borderRadius: 10, borderWidth: 1, borderColor: '#29496B', backgroundColor: '#102844' },
  finalizeOptionSelected: { borderColor: '#55754D', backgroundColor: '#12332E' },
  finalizeOptionMandatory: { opacity: 1 },
  finalizeInfo: { minHeight: 54, paddingHorizontal: 8, flexDirection: 'row', alignItems: 'center', gap: 9, borderBottomWidth: 1, borderBottomColor: 'rgba(153,182,211,.12)' },
  finalizeItemTitle: { color: '#E4EDF6', fontSize: 10, fontWeight: '900' },
  finalizeItemCopy: { color: '#A5B9CC', fontSize: 8, lineHeight: 12, marginTop: 3 },
  teamModal: { width: '100%', maxWidth: 470, maxHeight: '80%', padding: 15, borderRadius: 16, borderWidth: 1, borderColor: '#36536F', backgroundColor: '#0B2140' },
  modalHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
  modalTitle: { color: '#F1F5FA', fontSize: 15, fontWeight: '900' },
  modalSubtitle: { color: '#91A9C7', fontSize: 9, marginTop: 3 },
  teamOptions: { maxHeight: 360, marginTop: 8 },
  teamOption: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 8, borderBottomWidth: 1, borderBottomColor: 'rgba(153,182,211,.12)' },
  teamLogo: { width: 28, height: 28 },
  teamOptionName: { flex: 1, color: '#DFEAF4', fontSize: 11 },
  playerLogo: { width: 25, height: 25 },
});
