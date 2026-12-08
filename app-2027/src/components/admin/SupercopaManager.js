import { useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, ActivityIndicator, Alert, Animated, Easing, Image, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { MaterialDesignIcons } from '@react-native-vector-icons/material-design-icons';
import { database, onValue, ref, runTransaction, update } from '../../services/firebaseDatabase';
import { makeTeamInitials, PlayerCrest } from '../IdentityArt';

const SEASON = '2027';
const PATH = `tournaments/supercopa/${SEASON}`;
const SECTIONS = [
  { id: 'overview', label: 'Visão geral' },
  { id: 'groups', label: 'Grupos e sorteio' },
  { id: 'groupRounds', label: 'Rodadas' },
  { id: 'pots', label: 'Classificação e potes' },
  { id: 'knockout', label: 'Mata-mata' },
  { id: 'results', label: 'Campeões' },
];
const SERIES = [
  { id: 'A', label: 'Supercopa' },
  { id: 'B', label: 'Série B' },
  { id: 'C', label: 'Série C' },
];
const PHASES = [
  { id: 'roundOf16', label: 'Oitavas de final', count: 8 },
  { id: 'quarterFinals', label: 'Quartas de final', count: 4 },
  { id: 'semiFinals', label: 'Semifinais', count: 2 },
  { id: 'final', label: 'Final', count: 1 },
  { id: 'thirdPlace', label: '3º lugar', count: 1 },
];
const STATUS = [
  { id: 0, label: 'A iniciar' },
  { id: 1, label: 'Em andamento' },
  { id: 2, label: 'Concluída' },
];
const TIE_BREAKS = [
  { id: 'superligaPosition', label: 'Melhor posição na Superliga' },
  { id: 'groupPosition', label: 'Melhor posição no grupo' },
  { id: 'extraMatch', label: 'Rodada extra de desempate' },
  { id: 'penalties', label: 'Disputa de pênaltis' },
];

export default function SupercopaManager({ players = [], memberships = {}, loadingRoster, rosterError, seasonStatus, adminUid }) {
  const [data, setData] = useState({});
  const [rounds, setRounds] = useState([]);
  const [superligaPositions, setSuperligaPositions] = useState({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savingRoundStatusId, setSavingRoundStatusId] = useState('');
  const [publishingTrophies, setPublishingTrophies] = useState(false);
  const [message, setMessage] = useState('');
  const [section, setSection] = useState('overview');
  const [groupCount, setGroupCount] = useState('4');
  const [participants, setParticipants] = useState([]);
  const [groups, setGroups] = useState({});
  const [drawPreview, setDrawPreview] = useState(null);
  const [confirmedDraw, setConfirmedDraw] = useState(null);
  const [drawNeedsReset, setDrawNeedsReset] = useState(false);
  const [drawAssignments, setDrawAssignments] = useState([]);
  const [drawStep, setDrawStep] = useState(0);
  const [drawing, setDrawing] = useState(false);
  const [schedulePreview, setSchedulePreview] = useState(null);
  const [scheduleAssignments, setScheduleAssignments] = useState([]);
  const [scheduleStep, setScheduleStep] = useState(0);
  const [drawingSchedule, setDrawingSchedule] = useState(false);
  const [reduceMotion, setReduceMotion] = useState(false);
  const drawTimer = useRef(null);
  const drawPulse = useRef(new Animated.Value(0)).current;
  const [groupRounds, setGroupRounds] = useState([]);
  const [selectedRoundId, setSelectedRoundId] = useState('');
  const [selectedSeries, setSelectedSeries] = useState('A');
  const [selectedPhase, setSelectedPhase] = useState('quarterFinals');
  const [seriesData, setSeriesData] = useState(emptySeries());
  const [qualificationOverrides, setQualificationOverrides] = useState({});
  const qualificationOverridesDirty = useRef(false);
  const [activeStage, setActiveStage] = useState('groups');
  const [editionStatus, setEditionStatus] = useState(0);
  const [tieBreak, setTieBreak] = useState('');
  const [champions, setChampions] = useState({});

  useEffect(() => {
    const stopCopa = onValue(ref(database, PATH), (snapshot) => {
      const value = snapshot.val() || {};
      setData(value);
      setGroupCount(String(value.config?.groupCount || 4));
      setParticipants(asIds(value.participants));
      setGroups(normalizeGroups(value.groups || {}, Number(value.config?.groupCount || 4)));
      setGroupRounds(normalizeRounds(value.groupRounds || value.groups?.rounds));
      setSeriesData(normalizeSeries(value.series || {}));
      if (!qualificationOverridesDirty.current) setQualificationOverrides(value.config?.qualificationOverrides || {});
      setActiveStage(value.config?.activeStage || 'groups');
      setEditionStatus(Number(value.status || 0));
      setTieBreak(value.config?.aggregateTieBreak || '');
      setChampions(value.champions || {});
      setLoading(false);
    }, () => { setLoading(false); setMessage('Não consegui carregar a edição da Supercopa 2027.'); });
    const stopRounds = onValue(ref(database, `seasons/${SEASON}/rounds`), (snapshot) => {
      const next = Object.entries(snapshot.val() || {}).map(([id, round]) => ({ id, ...round }))
        .sort((a, b) => Number(a.roundNumber || a.seqNumber || 0) - Number(b.roundNumber || b.seqNumber || 0));
      setRounds(next);
    }, () => setMessage('Não consegui carregar o calendário 2027.'));
    const stopStandings = onValue(ref(database, `tournaments/superliga/${SEASON}/regular/standings`), (snapshot) => {
      setSuperligaPositions(makePositionMap(snapshot.val()));
    }, () => setSuperligaPositions({}));
    return () => { stopCopa(); stopRounds(); stopStandings(); };
  }, []);

  useEffect(() => {
    let mounted = true;
    AccessibilityInfo.isReduceMotionEnabled().then((enabled) => { if (mounted) setReduceMotion(enabled); }).catch(() => {});
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduceMotion);
    return () => {
      mounted = false;
      subscription.remove();
      clearTimeout(drawTimer.current);
    };
  }, []);

  useEffect(() => {
    const supercopaIndex = groupRounds.findIndex((round) => round.status === 1);
    const supercopaRound = groupRounds[supercopaIndex];
    if (!supercopaRound) return;
    const sourceRound = rounds.find((round) => round.id === supercopaRound.sourceRoundId) || rounds.find((round) => Number(round.status) === 1);
    if (!sourceRound || ![1, 2].includes(Number(sourceRound.status))) return;
    const updates = {};
    const roundKey = firebaseListKey(data.groupRounds, supercopaRound.id, supercopaIndex);
    if (supercopaRound.sourceRoundId !== sourceRound.id) updates[`${PATH}/groupRounds/${roundKey}/sourceRoundId`] = sourceRound.id;
    const nextMatches = supercopaRound.matches.map((match, matchIndex) => {
      if (match.scoreSource === 'manual') return match;
      const player1Score = calculateUserRoundScore(sourceRound, match.player1Id);
      const player2Score = calculateUserRoundScore(sourceRound, match.player2Id);
      if (Number(match.player1Score) === player1Score && Number(match.player2Score) === player2Score && match.scoreSource === 'seasonRound' && match.sourceRoundId === sourceRound.id) return match;
      const matchKey = firebaseListKey(supercopaRound.matches, match.id, matchIndex);
      const matchPath = `${PATH}/groupRounds/${roundKey}/matches/${matchKey}`;
      updates[`${matchPath}/player1Score`] = player1Score;
      updates[`${matchPath}/player2Score`] = player2Score;
      updates[`${matchPath}/scoreSource`] = 'seasonRound';
      updates[`${matchPath}/sourceRoundId`] = sourceRound.id;
      updates[`${matchPath}/calculatedAt`] = Date.now();
      return { ...match, player1Score, player2Score, scoreSource: 'seasonRound', sourceRoundId: sourceRound.id, calculatedAt: Date.now() };
    });
    if (!Object.keys(updates).length) return;
    update(ref(database), updates).then(() => {
      setGroupRounds((current) => current.map((round, index) => index === supercopaIndex ? { ...round, sourceRoundId: sourceRound.id, matches: nextMatches } : round));
      setMessage(`Pontuações atualizadas automaticamente pela rodada ${sourceRound.roundNumber || sourceRound.seqNumber || '2027'}.`);
    })
      .catch((error) => { console.error('[SupercopaManager] Falha ao sincronizar pontuação ao vivo:', error); setMessage('Não consegui atualizar a pontuação ao vivo da rodada vinculada.'); });
  }, [data.groupRounds, groupRounds, rounds]);

  const eligible = useMemo(() => players.filter((player) => memberships[player.uid]?.eligible === true)
    .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')), [players, memberships]);
  const eligibleById = useMemo(() => Object.fromEntries(eligible.map((player) => [player.uid, player])), [eligible]);
  const eligibleIds = useMemo(() => new Set(eligible.map((player) => player.uid)), [eligible]);
  const tournamentPlayers = useMemo(() => eligible.filter((player) => memberships[player.uid]?.tournaments?.supercopa === true), [eligible, memberships]);
  const acceptedIds = useMemo(() => new Set(participants.filter((uid) => eligibleIds.has(uid))), [participants, eligibleIds]);
  const groupNames = useMemo(() => groupLabels(Number(groupCount)), [groupCount]);
  const activeSeasonRound = rounds.find((round) => Number(round.status) === 1) || null;
  const liveGroupRounds = useMemo(() => groupRounds.map((round) => {
    if (round.status !== 1) return round;
    const sourceRound = rounds.find((item) => item.id === round.sourceRoundId) || activeSeasonRound;
    if (!sourceRound || ![1, 2].includes(Number(sourceRound.status))) return round;
    return { ...round, matches: round.matches.map((match) => match.scoreSource === 'manual' ? match : {
      ...match,
      player1Score: calculateUserRoundScore(sourceRound, match.player1Id),
      player2Score: calculateUserRoundScore(sourceRound, match.player2Id),
      sourceRoundId: sourceRound.id,
      scoreSource: 'seasonRound',
    }) };
  }), [groupRounds, rounds, activeSeasonRound]);
  const computedStandings = useMemo(() => calculateStandings(participants, groups, liveGroupRounds, superligaPositions), [participants, groups, liveGroupRounds, superligaPositions]);
  const qualificationPlan = useMemo(() => calculateQualificationPlan(groupNames, groups, computedStandings, qualificationOverrides), [groupNames, groups, computedStandings, qualificationOverrides]);
  const knockoutStarted = SERIES.some(({ id }) => PHASES.some(({ id: phaseId }) => Number(seriesData[id]?.phases?.[phaseId]?.status) > 0));
  const scoredSeriesData = useMemo(() => calculateBracketScores(seriesData, rounds), [seriesData, rounds]);
  const resolvedSeriesData = useMemo(() => {
    const next = normalizeSeries(scoredSeriesData);
    SERIES.forEach(({ id }) => {
      const seriesPhaseStarted = PHASES.some(({ id: phaseId }) => Number(next[id].phases?.[phaseId]?.status) > 0);
      if (knockoutStarted && seriesPhaseStarted && next[id].participants.length) return;
      const entries = Object.values(qualificationPlan).flat().filter((entry) => entry.seriesId === id);
      next[id].participants = entries.map((entry) => entry.uid);
      next[id].pots = {
        pot1: entries.filter((entry) => entry.potId === 'pot1').map((entry) => entry.uid),
        pot2: entries.filter((entry) => entry.potId === 'pot2').map((entry) => entry.uid),
      };
    });
    return next;
  }, [scoredSeriesData, qualificationPlan, knockoutStarted]);
  const tournamentStarted = editionStatus > 0 || groupRounds.some((round) => round.status > 0);
  const canAdvance = normalizeSeasonStatus(seasonStatus) === 'em_andamento';
  const chosenSeries = resolvedSeriesData[selectedSeries] || emptySeriesItem();
  const chosenPhase = chosenSeries.phases?.[selectedPhase] || { status: 0, matches: [] };
  const selectedSeriesStarted = PHASES.some(({ id }) => Number(chosenSeries.phases?.[id]?.status) > 0);
  const potSnapshot = (item) => JSON.stringify({ participants: [...(item.participants || [])].sort(), pot1: [...(item.pots?.pot1 || [])].sort(), pot2: [...(item.pots?.pot2 || [])].sort() });
  const potsConfirmed = Boolean(chosenSeries.confirmedPotSnapshot && chosenSeries.confirmedPotSnapshot === potSnapshot(chosenSeries));

  function confirmPots() {
    if (selectedSeriesStarted) { setMessage('Os potes desta série não podem ser alterados depois que a chave começa.'); return; }
    if (chosenSeries.participants.length < 2) { setMessage('São necessários pelo menos dois classificados nesta série.'); return; }
    const combined = [...chosenSeries.pots.pot1, ...chosenSeries.pots.pot2];
    if (combined.length !== chosenSeries.participants.length || new Set(combined).size !== combined.length || chosenSeries.participants.some((uid) => !combined.includes(uid))) { setMessage('Confira se todos os classificados estão distribuídos uma única vez nos potes.'); return; }
    setSeriesData((current) => ({ ...normalizeSeries(current), [selectedSeries]: { ...normalizeSeries(current)[selectedSeries], confirmedPotSnapshot: potSnapshot(chosenSeries), potsConfirmedAt: Date.now(), potsConfirmedBy: adminUid || null } }));
    setMessage(`Potes da ${SERIES.find((item) => item.id === selectedSeries)?.label} confirmados. Agora o sorteio pode ser feito.`);
  }

  function drawKnockout() {
    if (!potsConfirmed) { setMessage('Confirme os potes atuais antes de sortear os confrontos.'); return; }
    if (!canAdvance) { setMessage('A temporada precisa estar Em Andamento para sortear o mata-mata.'); return; }
    if (!activeSeasonRound) { setMessage('Defina uma rodada ativa no calendário 2027 antes de iniciar o mata-mata.'); return; }
    if (chosenSeries.bracketDraw && Object.values(chosenSeries.phases || {}).some((phase) => Number(phase.status) > 0)) { setMessage('A chave já começou e está bloqueada para novo sorteio.'); return; }
    const count = chosenSeries.participants.length;
    if (![2, 4, 8, 16].includes(count)) { setMessage('O mata-mata precisa ter 2, 4, 8 ou 16 classificados. Ajuste as vagas antes de confirmar os potes.'); return; }
    const groupByPlayer = Object.fromEntries(Object.values(qualificationPlan).flat().map((entry) => [entry.uid, entry.groupKey]));
    const pot1 = chosenSeries.pots.pot1.filter((uid) => chosenSeries.participants.includes(uid));
    const pot2 = chosenSeries.pots.pot2.filter((uid) => chosenSeries.participants.includes(uid));
    let pairs = [];
    if (pot1.length === count / 2 && pot2.length === count / 2) {
      let best = null;
      for (let attempt = 0; attempt < 250; attempt += 1) {
        const first = shuffle(pot1); const second = shuffle(pot2);
        const candidate = first.map((uid, index) => [uid, second[index]]);
        const score = candidate.filter(([a, b]) => groupByPlayer[a] && groupByPlayer[a] === groupByPlayer[b]).length;
        if (!best || score < best.score) best = { pairs: candidate, score };
        if (score === 0) break;
      }
      pairs = best?.pairs || [];
    } else {
      const randomized = shuffle(chosenSeries.participants);
      pairs = Array.from({ length: count / 2 }, (_, index) => [randomized[index * 2], randomized[index * 2 + 1]]);
    }
    const firstPhaseIndex = count === 16 ? 0 : count === 8 ? 1 : count === 4 ? 2 : 3;
    const firstPhaseId = PHASES[firstPhaseIndex].id;
    const phaseIds = PHASES.slice(firstPhaseIndex, 4).map((phase) => phase.id);
    const now = Date.now();
    const phases = {};
    phaseIds.forEach((phaseId, phaseIndex) => {
      const matchCount = count / (2 ** (phaseIndex + 1));
      phases[phaseId] = { status: phaseIndex === 0 ? 1 : 0, matches: Array.from({ length: matchCount }, (_, index) => phaseIndex === 0 ? { ...blankKnockoutMatch(), player1Id: pairs[index][0], player2Id: pairs[index][1], roundIdIda: activeSeasonRound?.id || '', roundIdVolta: activeSeasonRound?.id || '' } : blankKnockoutMatch()) };
    });
    if (selectedSeries === 'A' && count >= 4) phases.thirdPlace = { status: 0, matches: [blankKnockoutMatch()] };
    const next = { ...normalizeSeries(seriesData), [selectedSeries]: { ...chosenSeries, phases, bracketDraw: { drawnAt: now, drawnBy: adminUid || null, participants: [...chosenSeries.participants], pots: { pot1: [...pot1], pot2: [...pot2] }, firstPhase: firstPhaseId, phaseIds } } };
    setSeriesData(next);
    setSelectedPhase(firstPhaseId);
    setActiveStage('knockout');
    setMessage(`Confrontos sorteados para ${SERIES.find((item) => item.id === selectedSeries)?.label}. Revise e salve a configuração.`);
  }

  async function publishTrophies() {
    if (!adminUid || publishingTrophies) return;
    const requiredSeries = SERIES.map(({ id }) => id);
    const finalsDone = requiredSeries.every((id) => Number(resolvedSeriesData[id]?.phases?.final?.status) === 2 && (resolvedSeriesData[id]?.phases?.final?.matches || []).length === 1 && getMatchWinner(resolvedSeriesData[id].phases.final.matches[0], tieBreak, superligaPositions, computedStandings) === champions[id]);
    const bronze = resolvedSeriesData.A?.phases?.thirdPlace;
    if (!finalsDone || (bronze && Number(bronze.status) !== 2)) { setMessage('Conclua as finais das três séries e, quando houver, a disputa de 3º lugar antes de publicar os troféus.'); return; }
    if (!champions.A || !champions.B || !champions.C) { setMessage('Cada série precisa ter um campeão definido pela final.'); return; }
    setPublishingTrophies(true); setMessage('');
    const now = Date.now();
    try {
      const existingIds = data.galleryRecordIds || {};
      const galleryIds = {};
      const galleryUpdates = {};
      SERIES.forEach(({ id, label }) => {
        const match = resolvedSeriesData[id].phases.final.matches[0];
        const winnerId = getMatchWinner(match, tieBreak, superligaPositions, computedStandings);
        const runnerUpId = winnerId === match.player1Id ? match.player2Id : match.player1Id;
        const itemId = existingIds[id] || `supercopa_${SEASON}_${id}`;
        galleryIds[id] = itemId;
        const record = { id: itemId, typeId: id === 'A' ? 'supercopa' : id === 'B' ? 'serie_b' : 'serie_c', title: `Campeão ${label} 2027`, winnerUserId: winnerId, winnerName: eligibleById[winnerId]?.name || 'Jogador', runnerUpUserId: runnerUpId, runnerUpName: eligibleById[runnerUpId]?.name || 'Jogador', year: 2027, tournament: 'supercopa', seriesId: id, createdAt: now, createdBy: adminUid, updatedAt: now, updatedBy: adminUid };
        if (id === 'A' && champions.third) { record.thirdPlaceUserId = champions.third; record.thirdPlaceName = eligibleById[champions.third]?.name || 'Jogador'; }
        if (existingIds[id]) delete record.createdAt;
        const itemPath = `hallOfFame/items/${itemId}`;
        galleryUpdates[itemPath] = record;
      });
      await update(ref(database), { [`${PATH}/galleryRecordIds`]: galleryIds, [`${PATH}/champions`]: { ...champions, winner: champions.A }, [`${PATH}/config/activeStage`]: 'finished', [`${PATH}/status`]: 2, [`${PATH}/finishedAt`]: now, [`${PATH}/finishedBy`]: adminUid, ...galleryUpdates });
      setMessage('Edição concluída. Campeões, vices e pódio registrados na galeria de troféus.');
    } catch (error) { console.error('[SupercopaManager] Falha ao publicar troféus:', error); setMessage(`Não consegui registrar os troféus. ${error?.message || ''}`); }
    finally { setPublishingTrophies(false); }
  }

  function requestResetForTest() {
    if (!adminUid || saving || !tournamentStarted) return;
    Alert.alert(
      'Resetar Supercopa para teste?',
      'A edição voltará para “A iniciar”. Participantes, grupos e confrontos serão mantidos; resultados, rodadas iniciadas e chaves eliminatórias serão limpos. Um backup será criado. Troféus já publicados na galeria serão preservados.',
      [
        { text: 'Cancelar', style: 'cancel' },
        { text: 'Resetar edição', style: 'destructive', onPress: resetForTest },
      ],
    );
  }

  async function resetForTest() {
    if (!adminUid || saving) return;
    const now = Date.now();
    setSaving(true);
    setMessage('');
    try {
      if (Object.keys(data).length) {
        await update(ref(database, `backups/tournaments/supercopa/${SEASON}/${now}`), {
          reason: 'admin-reset-for-test', createdAt: now, createdBy: adminUid, data,
        });
      }
      const transaction = await runTransaction(ref(database, PATH), (latestValue) => {
        if (!latestValue) return;
        const latest = latestValue;
        const sourceRounds = normalizeRounds(latest.groupRounds || latest.groups?.rounds);
        const resetRounds = sourceRounds.map((round) => ({
          ...round,
          status: 0,
          sourceRoundId: null,
          matches: round.matches.map((match) => ({
            ...match,
            player1Score: null,
            player2Score: null,
            scoreSource: null,
            sourceRoundId: null,
          })),
        }));
        return {
          ...latest,
          status: 0,
          config: { ...(latest.config || {}), activeStage: 'groups' },
          groups: { ...(latest.groups || {}), status: 0, rounds: resetRounds },
          groupRounds: resetRounds,
          series: emptySeries(),
          standings: {},
          champions: {},
          finishedAt: null,
          finishedBy: null,
          updatedAt: now,
          updatedBy: adminUid,
        };
      });
      if (!transaction.committed) throw new Error('A edição não foi resetada. Recarregue a tela e tente novamente.');
      setMessage('Supercopa resetada. Participantes, grupos e confrontos foram mantidos; a cópia anterior está no backup.');
    } catch (error) {
      console.error('[SupercopaManager] Falha ao resetar a edição:', error);
      setMessage(`Não consegui resetar a Supercopa. ${error?.message || 'Confira a conexão e tente novamente.'}`);
    } finally { setSaving(false); }
  }

  function changeParticipants(uid) {
    if (tournamentStarted) { setMessage('Os participantes ficam bloqueados quando a Supercopa começa.'); return; }
    cancelDraw();
    setParticipants((current) => current.includes(uid) ? current.filter((id) => id !== uid) : [...current, uid]);
    setGroups((current) => Object.fromEntries(Object.entries(current).map(([id, ids]) => [id, ids.filter((idValue) => idValue !== uid)])));
    setGroupRounds([]);
    setConfirmedDraw(null);
    setDrawNeedsReset(Boolean(data.draw?.confirmedAt));
    setMessage('Participantes atualizados. Faça o sorteio dos grupos para continuar.');
  }

  function cancelDraw() {
    clearTimeout(drawTimer.current);
    drawTimer.current = null;
    setDrawing(false);
    setDrawPreview(null);
    setDrawAssignments([]);
    setDrawStep(0);
    setSchedulePreview(null);
    setScheduleAssignments([]);
    setScheduleStep(0);
    setDrawingSchedule(false);
  }

  function startDrawAnimation(sequence) {
    clearTimeout(drawTimer.current);
    setDrawAssignments(sequence);
    setDrawStep(0);
    if (reduceMotion) { drawPulse.setValue(1); setDrawing(false); setDrawStep(sequence.length); return; }
    setDrawing(true);
    const interval = Math.max(450, Math.min(650, 9000 / sequence.length));
    let index = 0;
    const revealNext = () => {
      drawTimer.current = setTimeout(() => {
        index += 1;
        setDrawStep(index);
        drawPulse.setValue(0);
        Animated.timing(drawPulse, { toValue: 1, duration: 220, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
        if (index >= sequence.length) { setDrawing(false); return; }
        revealNext();
      }, index === 0 ? 800 : interval);
    };
    revealNext();
  }

  function makeDrawPreview() {
    if (tournamentStarted) { setMessage('O sorteio dos grupos fica bloqueado depois que a Supercopa começa.'); return; }
    if (!Number.isInteger(Number(groupCount)) || Number(groupCount) < 2 || Number(groupCount) > 8) { setMessage('Use de 2 a 8 grupos.'); return; }
    if (participants.length < Number(groupCount) * 2) { setMessage('Para o sorteio, selecione ao menos dois participantes por grupo.'); return; }
    if (participants.length % Number(groupCount) !== 0) { setMessage(`Com ${groupCount} grupos, o total precisa ser múltiplo de ${groupCount}. Faltam ${Number(groupCount) - (participants.length % Number(groupCount))} participante(s) para fechar a distribuição.`); return; }
    if (groupRounds.some((round) => round.status > 0)) { setMessage('Não é possível refazer o sorteio depois que uma rodada da Supercopa foi iniciada.'); return; }
    const beginDraw = () => {
      cancelDraw();
      const result = randomGroupDraw(participants, Number(groupCount));
      setDrawPreview(result.groups);
      setConfirmedDraw(null);
      setDrawNeedsReset(false);
      startDrawAnimation(result.sequence);
      setMessage(reduceMotion ? 'Sorteio concluído. Confira a distribuição antes de confirmar.' : 'Sorteio em andamento. Os participantes serão revelados um a um.');
    };
    if (data.draw?.confirmedAt) {
      Alert.alert('Refazer sorteio?', 'O sorteio atual está registrado. O novo resultado só substituirá o anterior quando você confirmar e salvar; o histórico anterior será preservado.', [
        { text: 'Cancelar', style: 'cancel' },
        { text: 'Sortear novamente', style: 'destructive', onPress: beginDraw },
      ]);
      return;
    }
    beginDraw();
  }

  function confirmDraw() {
    if (!drawPreview || drawing || drawStep < drawAssignments.length) return;
    setGroups(drawPreview);
    setConfirmedDraw(drawPreview);
    setDrawNeedsReset(false);
    setGroupRounds([]);
    setDrawPreview(null);
    setDrawAssignments([]);
    setDrawStep(0);
    setMessage('Grupos prontos. Agora faça o sorteio das rodadas para definir os confrontos e mandos.');
  }

  function changeGroupCount(value) {
    if (tournamentStarted) { setMessage('A quantidade de grupos fica bloqueada depois que a Supercopa começa.'); return; }
    const hasSavedComposition = Object.values(groups).some((members) => members.length > 0);
    cancelDraw();
    setConfirmedDraw(null);
    setDrawNeedsReset(Boolean(data.draw?.confirmedAt || hasSavedComposition));
    const cleanValue = value.replace(/[^0-9]/g, '');
    setGroupCount(cleanValue);
    if (Number.isInteger(Number(cleanValue)) && Number(cleanValue) >= 2 && Number(cleanValue) <= 8) {
      setGroupRounds([]);
      if (hasSavedComposition) setMessage('Quantidade de grupos alterada. Faça um novo sorteio para redistribuir os participantes.');
    }
  }

  function startScheduleDraw() {
    if (tournamentStarted) { setMessage('O calendário fica bloqueado depois que a Supercopa começa.'); return; }
    if (participants.length < 2) { setMessage('Selecione pelo menos dois participantes antes de sortear os confrontos.'); return; }
    const groupMembers = groupNames.flatMap(({ key }) => groups[key] || []);
    if (new Set(groupMembers).size !== participants.length || participants.some((uid) => !groupMembers.includes(uid))) { setMessage('Confirme a composição de todos os participantes nos grupos antes de sortear as rodadas.'); return; }
    if (groupRounds.some((round) => round.status > 0)) { setMessage('O calendário fica bloqueado depois que uma rodada começa.'); return; }
    const beginDraw = () => {
      cancelDraw();
      const schedule = makeRoundRobinSchedule(participants);
      const assignments = schedule.rounds.flatMap((round, roundIndex) => round.matches.map((match, matchIndex) => ({ roundIndex, matchIndex, matchId: match.id })));
      setSchedulePreview(schedule.rounds);
      setScheduleAssignments(assignments);
      setScheduleStep(0);
      if (reduceMotion) { setScheduleStep(assignments.length); setDrawingSchedule(false); return; }
      setDrawingSchedule(true);
      const interval = Math.max(200, Math.min(600, 20000 / assignments.length));
      let index = 0;
      const revealNextMatch = () => {
        drawTimer.current = setTimeout(() => {
          index += 1;
          setScheduleStep(index);
          drawPulse.setValue(0);
          Animated.timing(drawPulse, { toValue: 1, duration: 220, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
          if (index >= assignments.length) { setDrawingSchedule(false); return; }
          revealNextMatch();
        }, index === 0 ? 650 : interval);
      };
      revealNextMatch();
      setMessage('Sorteando os confrontos e os mandos de campo, um jogo por vez.');
    };
    if (groupRounds.length || data.groupRounds?.length) {
      Alert.alert('Sortear novo calendário?', 'O calendário atual será substituído quando você confirmar e salvar. Rodadas já iniciadas ficam protegidas.', [
        { text: 'Cancelar', style: 'cancel' },
        { text: 'Sortear jogos', style: 'destructive', onPress: beginDraw },
      ]);
      return;
    }
    beginDraw();
  }

  function confirmScheduleDraw() {
    if (!schedulePreview || drawingSchedule || scheduleStep < scheduleAssignments.length) return;
    setGroupRounds(schedulePreview);
    setSchedulePreview(null);
    setScheduleAssignments([]);
    setScheduleStep(0);
    setMessage('Calendário confirmado nesta tela. Salve a configuração para registrar as rodadas.');
  }

  async function setGroupRoundStatus(index, status) {
    const target = groupRounds[index];
    if (!target || savingRoundStatusId) return;
    if (status === 1) {
      if (!activeSeasonRound) { setMessage('Nenhuma rodada de palpites está em andamento. Inicie a rodada em Rodadas da temporada 2027 e volte aqui.'); return; }
    }
    const sourceRoundId = status === 1 ? activeSeasonRound.id : target?.sourceRoundId;
    if (status === 2 && (!sourceRoundId || Number(rounds.find((round) => round.id === sourceRoundId)?.status) !== 2)) { setMessage('A rodada de palpites vinculada ainda não foi encerrada. Encerre a rodada 2027 e aguarde a pontuação final antes de concluir esta rodada.'); return; }
    if (status === 2 && target?.matches.some((match) => match.player1Score === '' || match.player2Score === '' || !Number.isFinite(Number(match.player1Score)) || !Number.isFinite(Number(match.player2Score)))) {
      setMessage('Preencha os placares de todos os confrontos antes de encerrar esta rodada.'); return;
    }
    if (status === 2 && target?.matches.some((match) => match.scoreSource !== 'manual' && (match.scoreSource !== 'seasonRound' || match.sourceRoundId !== target.sourceRoundId))) { setMessage('Atualize os placares da rodada vinculada antes de encerrá-la.'); return; }
    setSavingRoundStatusId(target.id);
    setMessage('Atualizando o status da rodada…');
    try {
      let validationMessage = '';
      const result = await runTransaction(ref(database, PATH), (latestValue) => {
        const latest = latestValue || {};
        const latestRounds = normalizeRounds(latest.groupRounds || latest.groups?.rounds);
        const latestIndex = latestRounds.findIndex((round) => round.id === target.id);
        if (latestIndex < 0) { validationMessage = 'A rodada não foi encontrada no calendário salvo. Recarregue a Supercopa e tente novamente.'; return; }
        const latestTarget = latestRounds[latestIndex];
        if (status === 2 && latestTarget.matches.some((match) => match.player1Score === '' || match.player2Score === '' || !Number.isFinite(Number(match.player1Score)) || !Number.isFinite(Number(match.player2Score)))) {
          validationMessage = 'Ainda faltam pontos em um ou mais confrontos. Atualize a pontuação antes de encerrar.'; return;
        }
        const nextRounds = latestRounds.map((round, roundIndex) => {
          if (roundIndex !== latestIndex) return { ...round, status: status === 1 && round.status === 1 ? 0 : round.status };
          return { ...round, status, ...(status === 1 ? { sourceRoundId } : {}) };
        });
        return { ...latest, groupRounds: nextRounds };
      });
      if (!result.committed) { setMessage(validationMessage || 'O banco não confirmou a alteração. Recarregue a tela e tente novamente.'); return; }
      if (status === 1) setSelectedRoundId(target.id);
      const roundLabel = target.label || `Rodada ${index + 1}`;
      setMessage(status === 1 ? `${roundLabel} está em andamento, vinculada automaticamente à rodada ${activeSeasonRound.roundNumber || activeSeasonRound.seqNumber || ''} dos palpites.` : status === 2 ? `${roundLabel} encerrada.` : `${roundLabel} voltou para A iniciar.`);
    } catch (error) {
      console.error('[SupercopaManager] Falha ao atualizar status da rodada:', error);
      setMessage(`Não consegui atualizar o status: ${error?.message || 'verifique a conexão e tente novamente.'}`);
    } finally {
      setSavingRoundStatusId('');
    }
  }

  function updateGroupMatch(roundIndex, matchIndex, field, value) {
    const target = groupRounds[roundIndex];
    const sourceRound = rounds.find((item) => item.id === target?.sourceRoundId) || (target?.status === 1 ? activeSeasonRound : null);
    setGroupRounds((current) => current.map((round, index) => index === roundIndex ? { ...round, sourceRoundId: round.sourceRoundId || sourceRound?.id || '', matches: round.matches.map((match, itemIndex) => itemIndex === matchIndex ? { ...match, [field]: value, scoreSource: 'manual', sourceRoundId: round.sourceRoundId || sourceRound?.id || '' } : match) } : round));
  }

  function recalculateGroupRound(roundIndex) {
    const groupRound = groupRounds[roundIndex];
    const sourceRound = rounds.find((round) => round.id === groupRound?.sourceRoundId);
    if (!sourceRound) { setMessage('Selecione uma rodada da temporada antes de importar os placares.'); return; }
    if (![1, 2].includes(Number(sourceRound.status))) { setMessage('A rodada vinculada ainda não começou.'); return; }
    const matches = groupRound.matches.map((match) => ({
      ...match,
      player1Score: calculateUserRoundScore(sourceRound, match.player1Id),
      player2Score: calculateUserRoundScore(sourceRound, match.player2Id),
      scoreSource: 'seasonRound',
      sourceRoundId: sourceRound.id,
      calculatedAt: Date.now(),
    }));
    setGroupRounds((current) => current.map((round, index) => index === roundIndex ? { ...round, matches } : round));
    setMessage(`Pontuações atualizadas da rodada ${sourceRound.roundNumber || sourceRound.seqNumber || '2027'}${Number(sourceRound.status) === 1 ? ' (ao vivo)' : ''}. Revise antes de encerrar a jornada.`);
  }

  function setQualification(uid, groupKey, seriesId) {
    if (knockoutStarted) { setMessage('As vagas ficam travadas depois que uma chave eliminatória começa.'); return; }
    if (seriesId !== 'auto' && seriesId !== 'none') {
      const groupEntries = qualificationPlan[groupKey] || [];
      const capacity = qualificationCapacity(groups[groupKey]?.length || 0)[seriesId] || 0;
      const assignedElsewhere = groupEntries.filter((entry) => entry.uid !== uid && entry.seriesId === seriesId).length;
      if (assignedElsewhere >= capacity) { setMessage(`${groupLabel(groupKey, groupNames.length)} já tem o limite de participantes em ${SERIES.find((series) => series.id === seriesId)?.label || seriesId}.`); return; }
    }
    qualificationOverridesDirty.current = true;
    setQualificationOverrides((current) => {
      const next = { ...current };
      if (seriesId === 'auto') delete next[uid];
      else next[uid] = seriesId;
      return next;
    });
    setMessage('Vagas e potes atualizados pela classificação. Salve a configuração para registrar os ajustes.');
  }

  function chooseSeriesChampion(seriesId, uid) {
    setChampions((current) => {
      const nextUid = current[seriesId] === uid ? '' : uid;
      return { ...current, [seriesId]: nextUid, ...(seriesId === 'A' ? { winner: nextUid } : {}) };
    });
  }

  function updateBracketMatch(matchIndex, field, value) {
    setSeriesData((current) => {
      const next = normalizeSeries(current);
      const phaseData = next[selectedSeries].phases[selectedPhase] || { status: 0, matches: [] };
      phaseData.matches = phaseData.matches.map((match, index) => index === matchIndex ? { ...match, [field]: value } : match);
      next[selectedSeries].phases[selectedPhase] = phaseData;
      return next;
    });
  }

  function changeBracketStatus(status) {
    if (status === 2) { advanceBracket(); return; }
    if (status > 0 && !canAdvance) { setMessage('A temporada precisa estar Em Andamento para iniciar ou encerrar fases.'); return; }
    if (status === 0 && Number(chosenPhase.status) > 0) { setMessage('Uma fase iniciada não pode voltar para “A iniciar”; conclua os confrontos para avançar.'); return; }
    if (status === 1 && !activeSeasonRound) { setMessage('Defina uma rodada ativa no calendário 2027 antes de iniciar esta fase.'); return; }
    if (status === 2 && (chosenPhase.matches || []).some((match) => !getMatchWinner(match, tieBreak, superligaPositions, computedStandings))) { setMessage('Há confronto sem placar completo ou sem critério de desempate definido.'); return; }
    setSeriesData((current) => {
      const next = normalizeSeries(current);
      const phase = next[selectedSeries].phases[selectedPhase] || { matches: [] };
      next[selectedSeries].phases[selectedPhase] = { ...phase, status, matches: (phase.matches || []).map((match) => status === 1 ? { ...match, roundIdIda: match.roundIdIda || activeSeasonRound?.id || '', roundIdVolta: match.roundIdVolta || activeSeasonRound?.id || '' } : match) };
      return next;
    });
  }

  function advanceBracket() {
    const winners = (chosenPhase.matches || []).map((match) => getMatchWinner(match, tieBreak, superligaPositions, computedStandings));
    if (!winners.length || winners.some((uid) => !uid)) { setMessage('Conclua todos os confrontos desta fase antes de avançar a chave.'); return; }
    if ((chosenPhase.matches || []).some((match) => (tieBreak === 'extraMatch' && aggregate(match).tied && !match.roundIdExtra) || matchRoundIds(match, tieBreak).some((roundId) => Number(rounds.find((round) => round.id === roundId)?.status) !== 2))) { setMessage('As rodadas 2027 vinculadas à ida, à volta e ao desempate precisam estar concluídas para avançar.'); return; }
    const phaseIndex = PHASES.findIndex((phase) => phase.id === selectedPhase);
    const nextPhaseId = PHASES.slice(0, 4)[phaseIndex + 1]?.id;
    setSeriesData((current) => {
      const next = normalizeSeries(current);
      const currentPhase = next[selectedSeries].phases[selectedPhase];
      currentPhase.status = 2;
      if (selectedPhase === 'semiFinals' && selectedSeries === 'A') {
        const losers = currentPhase.matches.map((match) => getMatchWinner(match, tieBreak, superligaPositions, computedStandings) === match.player1Id ? match.player2Id : match.player1Id);
        const bronze = next[selectedSeries].phases.thirdPlace || { matches: [blankKnockoutMatch()], status: 0 };
        bronze.matches = [{ ...(bronze.matches?.[0] || blankKnockoutMatch()), player1Id: losers[0] || '', player2Id: losers[1] || '', roundIdIda: activeSeasonRound?.id || '', roundIdVolta: activeSeasonRound?.id || '' }];
        next[selectedSeries].phases.thirdPlace = bronze;
      }
      if (nextPhaseId) {
        const matchCount = Math.ceil(winners.length / 2);
        next[selectedSeries].phases[nextPhaseId] = { status: activeSeasonRound ? 1 : 0, matches: Array.from({ length: matchCount }, (_, index) => ({ ...blankKnockoutMatch(), player1Id: winners[index * 2] || '', player2Id: winners[index * 2 + 1] || '', roundIdIda: activeSeasonRound?.id || '', roundIdVolta: activeSeasonRound?.id || '' })) };
      }
      return next;
    });
    if (nextPhaseId) setSelectedPhase(nextPhaseId);
    else if (selectedPhase === 'final') {
      const finalMatch = chosenPhase.matches[0]; const championId = winners[0];
      const runnerId = championId === finalMatch.player1Id ? finalMatch.player2Id : finalMatch.player1Id;
      setChampions((prior) => ({ ...prior, [selectedSeries]: championId, ...(selectedSeries === 'A' ? { winner: championId, runnerUp: runnerId } : {}) }));
    } else if (selectedPhase === 'thirdPlace') setChampions((prior) => ({ ...prior, third: winners[0] }));
    setMessage('Fase encerrada e próxima etapa preenchida com os classificados. Salve a configuração para gravar a chave.');
  }

  function addBracketMatch() {
    setSeriesData((current) => {
      const next = normalizeSeries(current);
      const phaseData = next[selectedSeries].phases[selectedPhase] || { status: 0, matches: [] };
      phaseData.matches = [...phaseData.matches, blankKnockoutMatch()];
      next[selectedSeries].phases[selectedPhase] = phaseData;
      return next;
    });
  }

  function removeBracketMatch(matchIndex) {
    setSeriesData((current) => {
      const next = normalizeSeries(current);
      const phaseData = next[selectedSeries].phases[selectedPhase] || { status: 0, matches: [] };
      phaseData.matches = phaseData.matches.filter((_, index) => index !== matchIndex);
      next[selectedSeries].phases[selectedPhase] = phaseData;
      return next;
    });
  }

  async function saveCopa() {
    if (saving) return;
    if (!adminUid) { setMessage('Não identifiquei a conta administradora para salvar a Supercopa. Recarregue o painel e tente novamente.'); return; }
    if (drawPreview) { setMessage('Termine a animação e confirme o sorteio antes de salvar a distribuição dos grupos.'); return; }
    if (schedulePreview) { setMessage('Termine a animação dos jogos e confirme o calendário antes de salvar.'); return; }
    const count = Number(groupCount);
    if (!Number.isInteger(count) || count < 2 || count > 8) { setMessage('Use de 2 a 8 grupos.'); return; }
    if (participants.some((uid) => !eligibleIds.has(uid))) { setMessage('A lista tem jogador que não está apto nesta temporada. Atualize a seleção.'); return; }
    const finalGroups = confirmedDraw || groups;
    const finalGroupRounds = groupRounds;
    const finalSeriesData = resolvedSeriesData;
    const groupMembers = groupNames.flatMap(({ key }) => finalGroups[key] || []);
    if (new Set(groupMembers).size !== groupMembers.length) { setMessage('Um jogador não pode aparecer em mais de um grupo.'); return; }
    if (groupMembers.some((uid) => !acceptedIds.has(uid))) { setMessage('Todos os integrantes dos grupos precisam estar inscritos na Supercopa.'); return; }
    if (participants.some((uid) => !groupMembers.includes(uid)) || groupMembers.length !== participants.length) { setMessage('Faça e confirme o sorteio dos grupos para incluir todos os participantes antes de salvar.'); return; }
    if (editionStatus > 0 && groupNames.some(({ key }) => (finalGroups[key] || []).length < 2)) { setMessage('Cada grupo ativo precisa ter ao menos dois participantes.'); return; }
    if (activeStage === 'finished' && editionStatus !== 2) { setMessage('Marque a edição como Concluída para publicar a fase encerrada.'); return; }
    if (editionStatus === 2 && activeStage !== 'finished') { setMessage('Selecione a fase Encerrada antes de concluir a edição.'); return; }
    if (editionStatus === 2 && !champions.A) { setMessage('Registre o campeão da Supercopa antes de concluir a edição.'); return; }
    if (editionStatus === 2 && finalGroupRounds.some((round) => round.status !== 2)) { setMessage('Conclua todas as rodadas do todos contra todos antes de encerrar a Supercopa.'); return; }
    if (finalGroupRounds.filter((round) => round.status === 1).length > 1) { setMessage('Deixe apenas uma rodada definida como atual.'); return; }
    if ([champions.A, champions.B, champions.C, champions.winner, champions.runnerUp, champions.third].some((uid) => uid && !eligibleIds.has(uid))) { setMessage('O pódio e os campeões precisam ser participantes aptos da temporada.'); return; }
    if (new Set([champions.winner, champions.runnerUp, champions.third].filter(Boolean)).size < [champions.winner, champions.runnerUp, champions.third].filter(Boolean).length) { setMessage('Campeão, vice e 3º lugar precisam ser jogadores diferentes.'); return; }
    if (confirmedDraw && Object.values(confirmedDraw).flat().length !== participants.length) { setMessage('O sorteio confirmado não inclui todos os participantes. Faça uma nova distribuição.'); return; }
    if (finalGroupRounds.some((round) => round.status === 2 && round.matches.some((match) => !Number.isFinite(Number(match.player1Score)) || !Number.isFinite(Number(match.player2Score)) || match.player1Score === '' || match.player2Score === ''))) { setMessage('Complete os placares de todos os confrontos antes de encerrar a rodada de grupos.'); return; }
    if (finalGroupRounds.some((round) => round.status === 2 && round.matches.some((match) => match.scoreSource !== 'manual' && (match.scoreSource !== 'seasonRound' || match.sourceRoundId !== round.sourceRoundId)))) { setMessage('Atualize os placares da rodada vinculada antes de encerrar a rodada da Supercopa.'); return; }
    if (finalGroupRounds.some((round) => round.status > 0 && (!round.sourceRoundId || !rounds.some((sourceRound) => sourceRound.id === round.sourceRoundId)))) { setMessage('Vincule cada rodada ativa a uma rodada válida do calendário 2027.'); return; }
    if (finalGroupRounds.some((round) => round.status === 2 && Number(rounds.find((sourceRound) => sourceRound.id === round.sourceRoundId)?.status) !== 2)) { setMessage('A rodada da temporada vinculada precisa estar encerrada antes de encerrar a rodada da Supercopa.'); return; }
    if (editionStatus > 0 && !canAdvance) { setMessage('A temporada precisa estar Em Andamento para iniciar ou atualizar a Supercopa.'); return; }
    if (PHASES.some(({ id }) => SERIES.some(({ id: seriesId }) => finalSeriesData[seriesId]?.phases?.[id]?.status > 0)) && !canAdvance) { setMessage('A temporada precisa estar Em Andamento para iniciar ou atualizar fases eliminatórias.'); return; }
    if (PHASES.some(({ id }) => SERIES.some(({ id: seriesId }) => finalSeriesData[seriesId]?.phases?.[id]?.status > 0)) && !TIE_BREAKS.some(({ id }) => id === tieBreak)) { setMessage('Defina a regra para desempate no agregado antes de publicar as chaves.'); return; }
    if (SERIES.some(({ id }) => finalSeriesData[id]?.participants?.some((uid) => !eligibleIds.has(uid)))) { setMessage('As séries contêm jogadores que não estão aptos na temporada.'); return; }
    const incompletePots = SERIES.some(({ id }) => PHASES.some(({ id: phaseId }) => finalSeriesData[id]?.phases?.[phaseId]?.status > 0) && (() => { const series = finalSeriesData[id] || emptySeriesItem(); const assignedPots = [...(series.pots?.pot1 || []), ...(series.pots?.pot2 || [])]; return series.participants.length < 2 || assignedPots.length !== series.participants.length || new Set(assignedPots).size !== assignedPots.length || series.participants.some((uid) => !assignedPots.includes(uid)); })());
    if (incompletePots) { setMessage('Distribua todos os classificados em um único pote antes de iniciar a chave.'); return; }
    if (['B', 'C'].some((id) => finalSeriesData[id]?.phases?.thirdPlace?.status > 0)) { setMessage('A disputa de 3º lugar é registrada somente na Supercopa.'); return; }
    const invalidKnockout = SERIES.some(({ id: seriesId }) => PHASES.some(({ id: phaseId }) => {
      const phase = finalSeriesData[seriesId]?.phases?.[phaseId];
      return phase?.status > 0 && (!(phase.matches || []).length || (phase.matches || []).some((match) => !match.player1Id || !match.player2Id || match.player1Id === match.player2Id || !match.roundIdIda || !match.roundIdVolta || (phase.status === 2 && ((!getMatchWinner(match, tieBreak, superligaPositions, computedStandings)) || (tieBreak === 'extraMatch' && aggregate(match).tied && !match.roundIdExtra)))));
    }));
    if (invalidKnockout) { setMessage('Antes de concluir uma fase, preencha os participantes e os quatro placares de cada confronto.'); return; }

    const now = Date.now();
    const next = {
      ...data,
      status: editionStatus,
      config: { ...(data.config || {}), groupCount: count, activeStage, aggregateTieBreak: tieBreak || null, qualificationOverrides },
      participants,
      groups: { ...Object.fromEntries(groupNames.map(({ key }) => [key, finalGroups[key] || []])), status: editionStatus },
      series: sanitizeSeries(finalSeriesData),
      groupRounds: finalGroupRounds.map((round) => ({ ...round, matches: round.matches.map(sanitizeGroupMatch) })),
      standings: calculateStandings(participants, finalGroups, finalGroupRounds, superligaPositions),
      champions,
      updatedAt: now,
      updatedBy: adminUid,
      ...(confirmedDraw ? { draw: { ...(data.draw || {}), result: confirmedDraw, confirmedAt: now, confirmedBy: adminUid, history: [...asArray(data.draw?.history), ...(data.draw?.result ? [{ result: data.draw.result, confirmedAt: data.draw.confirmedAt, confirmedBy: data.draw.confirmedBy }] : [])] } } : drawNeedsReset ? { draw: null } : {}),
    };
    setSaving(true); setMessage('');
    try {
      if (Object.keys(data).length) await update(ref(database, `backups/tournaments/supercopa/${SEASON}/${now}`), { reason: 'admin-config-update', createdAt: now, createdBy: adminUid, data });
      const transaction = await runTransaction(ref(database, PATH), (latestValue) => {
        const latest = latestValue || {};
        const latestRoundsValue = latest.groupRounds || latest.groups?.rounds;
        const preserveSchedule = tournamentStarted || Number(latest.status) > 0 || normalizeRounds(latestRoundsValue).some((round) => round.status > 0);
        const safeRounds = mergeRoundsSafely(data.groupRounds || data.groups?.rounds, next.groupRounds, latestRoundsValue, preserveSchedule);
        return { ...latest, ...next, groupRounds: safeRounds, standings: calculateStandings(participants, finalGroups, safeRounds, superligaPositions) };
      });
      if (!transaction.committed) throw new Error('A configuração não foi confirmada pelo banco. Recarregue a tela e tente novamente.');
      qualificationOverridesDirty.current = false;
      setConfirmedDraw(null);
      setDrawNeedsReset(false);
      setMessage('Configuração da Supercopa salva com backup da versão anterior.');
    } catch (error) {
      console.error('[SupercopaManager] Falha ao salvar configuração:', error);
      setMessage(`Não consegui salvar. ${error?.message || 'Confira a conexão e as regras do Realtime Database.'}`);
    } finally { setSaving(false); }
  }

  if (loading || loadingRoster) return <View style={styles.loading}><ActivityIndicator color="#B9F276" /><Text style={styles.copyMuted}>Carregando participantes e edição…</Text></View>;
  if (rosterError) return <Notice error={rosterError} />;

  const groupsHaveMembers = Object.values(groups).some((members) => members.length > 0);
  const drawResult = confirmedDraw || (drawNeedsReset ? null : groupsHaveMembers ? groups : data.draw?.result || null);
  const groupTotal = Number(groupCount);
  const validGroupTotal = Number.isInteger(groupTotal) && groupTotal >= 2 && groupTotal <= 8;
  const exactGroupSplit = validGroupTotal && participants.length >= groupTotal * 2 && participants.length % groupTotal === 0;
  const currentAssignment = drawAssignments[drawStep - 1] || null;
  const groupRoundMatches = groupRounds.reduce((countValue, round) => countValue + round.matches.length, 0);
  const visibleGroupRounds = groupRounds;
  const selectedGroupRound = visibleGroupRounds.find((round) => round.id === selectedRoundId) || visibleGroupRounds.find((round) => round.status === 1) || visibleGroupRounds[0] || null;
  const selectedVisibleRoundIndex = selectedGroupRound ? visibleGroupRounds.findIndex((round) => round.id === selectedGroupRound.id) : -1;

  function navigateGroupRound(direction) {
    const next = visibleGroupRounds[selectedVisibleRoundIndex + direction];
    if (next) setSelectedRoundId(next.id);
  }

  return <View style={styles.root}>
    <View style={styles.heading}><View style={styles.flex}><Text style={styles.title}>Supercopa 2027</Text><Text style={styles.copy}>Grupos, sorteio, Séries A/B/C e eliminatórias configuráveis.</Text></View><View style={styles.statusPill}><Text style={styles.statusPillText}>{STATUS.find((item) => item.id === editionStatus)?.label || 'A iniciar'}</Text></View></View>
    {!!message && <Text accessibilityLiveRegion="polite" style={[styles.message, message.startsWith('Não') && styles.error]}>{message}</Text>}
    <View style={styles.sectionTabs}>{SECTIONS.map((item) => <Pressable key={item.id} accessibilityRole="tab" accessibilityState={{ selected: section === item.id }} onPress={() => setSection(item.id)} style={[styles.sectionTab, section === item.id && styles.sectionTabSelected]}><Text style={[styles.sectionTabText, section === item.id && styles.sectionTabTextSelected]}>{item.label}</Text></Pressable>)}</View>

    {section === 'overview' && <>
      <Panel title="Estado da edição" detail="A edição pode ser preparada antes da temporada; publicação e andamento respeitam o status anual.">
        <StatusChoices value={editionStatus} onChange={(value) => { if (tournamentStarted && value === 0) setMessage('Uma Supercopa iniciada não pode voltar para “A iniciar”.'); else if (value > 0 && !canAdvance) setMessage('A temporada precisa estar Em Andamento para iniciar a Supercopa.'); else setEditionStatus(value); }} />
        <Text style={styles.fieldLabel}>FASE VISÍVEL POR PADRÃO</Text><ChoiceRow options={[['groups', 'Todos contra todos'], ['knockout', 'Mata-mata'], ['finished', 'Encerrada']]} value={activeStage} onChange={(value) => { setActiveStage(value); if (value === 'finished') setEditionStatus(2); }} />
        <Text style={styles.gateNote}>Temporada: {seasonLabel(seasonStatus)} · {eligible.length} jogadores aptos · {tournamentPlayers.length} inscritos na Supercopa</Text>
      </Panel>
      <View style={styles.metrics}><Metric label="Participantes" value={participants.length} /><Metric label="Grupos de exibição" value={groupCount} /><Metric label="Rodadas" value={groupRounds.length} /><Metric label="Confrontos" value={groupRoundMatches} /></View>
      <Panel title="Critérios da edição" detail="Todos os participantes se enfrentam uma vez, mesmo se estiverem em grupos diferentes. Pontos: 3 por vitória, 1 por empate.">
        <Text style={styles.ruleText}>Desempate: pontos gerais → vitórias → saldo de gols → gols feitos → posição na Superliga após a última rodada concluída.</Text>
        <Text style={styles.fieldLabel}>DESEMPATE NO AGREGADO DO MATA-MATA</Text><ChoiceRow options={TIE_BREAKS.map(({ id, label }) => [id, label])} value={tieBreak} onChange={setTieBreak} />
        <Text style={styles.hint}>O plano não fixa esse último critério. Ele precisa ser definido antes da publicação das chaves.</Text>
      </Panel>
      {!canAdvance && <Notice text="Configuração permitida. A temporada precisa estar Em Andamento para iniciar ou publicar fases." />}
    </>}

    {section === 'groups' && <>
      <Panel title="1 · Participantes do sorteio" detail={tournamentStarted ? 'A Supercopa já começou. Participantes e grupos estão bloqueados para preservar o torneio.' : 'Toque nos nomes para incluir ou retirar participantes. Isso só define quem entra no sorteio; ainda não coloca ninguém em um grupo. A inscrição na Supercopa é marcada na aba Jogadores.'}>
        <View style={styles.fieldRow}><Field label="NÚMERO DE GRUPOS" value={groupCount} onChangeText={changeGroupCount} compact disabled={tournamentStarted} /><Text style={styles.inlineHint}>Padrão: 4 grupos · limite de 2 a 8. O sorteio divide os participantes igualmente.</Text></View>
        <ScrollView style={styles.playerList} nestedScrollEnabled directionalLockEnabled showsVerticalScrollIndicator keyboardShouldPersistTaps="handled">{eligible.map((player) => { const selected = participants.includes(player.uid); const subscribed = memberships[player.uid]?.tournaments?.supercopa === true; return <Pressable key={player.uid} disabled={tournamentStarted} onPress={() => { if (!subscribed) { setMessage(`${player.name} precisa ser inscrito na aba Jogadores antes de entrar na Supercopa.`); return; } changeParticipants(player.uid); }} style={[styles.playerLine, (!subscribed || tournamentStarted) && styles.mutedLine]}><PlayerShield player={player} size={29} /><View style={styles.flex}><Text style={styles.playerName}>{player.name}</Text><Text style={styles.copyMuted}>{subscribed ? tournamentStarted ? 'Inscrito · edição iniciada' : 'Inscrito na Supercopa' : 'Não inscrito nesta competição'}</Text></View><MaterialDesignIcons name={selected ? 'checkbox-marked-circle' : subscribed ? 'checkbox-blank-circle-outline' : 'lock-outline'} size={19} color={selected ? '#B9F276' : '#8299B2'} /></Pressable>; })}</ScrollView>
      </Panel>
      <Panel title="2 · Sortear e montar grupos" detail="Com a lista pronta e a divisão equilibrada, toque em Iniciar sorteio. Os nomes serão revelados um por vez, alternando entre os grupos. Depois, confirme o resultado para montar os grupos.">
        <Text style={[styles.drawCount, exactGroupSplit ? styles.drawCountReady : styles.drawCountPending]}>{participants.length} participante(s) selecionado(s) · {groupTotal || '—'} grupo(s)</Text>
        <Text style={styles.drawRule}>{!validGroupTotal ? 'Informe um número de grupos entre 2 e 8.' : exactGroupSplit ? `Distribuição equilibrada: ${participants.length / groupTotal} participante(s) em cada grupo.` : participants.length < groupTotal * 2 ? `São necessários ao menos ${groupTotal * 2} participantes para ter dois em cada grupo.` : `Com ${groupTotal} grupos, o total precisa ser múltiplo de ${groupTotal}. Convide mais ${groupTotal - (participants.length % groupTotal)} participante(s) para fechar a distribuição.`}</Text>
        {/* eslint-disable-next-line react-hooks/refs -- Animated.Value is consumed by React Native's animation driver here. */}
        {drawPreview && currentAssignment && <Animated.View style={[styles.drawSpotlight, { opacity: drawPulse, transform: [{ scale: drawPulse.interpolate({ inputRange: [0, 1], outputRange: [.94, 1] }) }] }]}>
          <PlayerShield player={eligibleById[currentAssignment.uid]} size={42} />
          <View style={styles.flex}><Text style={styles.drawSpotlightEyebrow}>SORTEADO {drawStep} DE {drawAssignments.length}</Text><Text style={styles.drawSpotlightName}>{eligibleById[currentAssignment.uid]?.name || 'Participante'}</Text><Text style={styles.drawSpotlightGroup}>{groupLabel(currentAssignment.groupId, groupTotal)} · posição {currentAssignment.position}</Text></View>
        </Animated.View>}
        {/* eslint-disable-next-line react-hooks/refs -- Animated.Value is consumed by React Native's animation driver. */}
        {(drawPreview || confirmedDraw || drawResult) && <GroupDrawBoard groupNames={groupNames} groups={drawPreview || confirmedDraw || drawResult} assignments={drawPreview ? drawAssignments : []} revealedCount={drawPreview ? drawStep : Number.MAX_SAFE_INTEGER} latestUid={drawPreview ? currentAssignment?.uid : null} pulse={drawPulse} playersById={eligibleById} />}
        {!drawPreview && !confirmedDraw && !drawResult && <View style={styles.drawIdle}><MaterialDesignIcons name="shuffle-variant" size={23} color="#B9F276" /><View style={styles.flex}><Text style={styles.drawIdleTitle}>{participants.length ? 'Pronto para sortear' : 'Selecione os participantes acima'}</Text><Text style={styles.drawIdleCopy}>{participants.length ? 'O sorteio ainda não começou. Toque em “Iniciar sorteio” abaixo para ver cada pessoa ocupar sua vaga.' : 'Marque os inscritos na lista acima. Eles só serão distribuídos nos grupos quando você iniciar o sorteio.'}</Text></View></View>}
        {drawPreview && <Text style={styles.drawState}>{drawing ? `Sorteando participantes · ${drawStep}/${drawAssignments.length}` : 'Sorteio concluído · confira a distribuição antes de confirmar.'}</Text>}
        {confirmedDraw && <Text style={styles.success}>Composição pronta nesta tela. Salve a configuração para registrar.</Text>}
        <View style={styles.actionRow}>
          <Action label={drawing ? 'Sorteando…' : data.draw?.confirmedAt || confirmedDraw ? 'Sortear novamente' : 'Iniciar sorteio'} icon="shuffle-variant" onPress={makeDrawPreview} disabled={!exactGroupSplit || drawing || drawingSchedule || tournamentStarted} />
          {drawPreview && <Action label="Cancelar prévia" icon="close" onPress={cancelDraw} secondary />}
          {drawPreview && <Action label="Confirmar sorteio e montar grupos" icon="check-circle-outline" onPress={confirmDraw} disabled={drawing || drawStep < drawAssignments.length} />}
        </View>
        {data.draw?.confirmedAt && <Text style={styles.drawInfo}>{`Sorteio anterior salvo em ${formatTimestamp(data.draw.confirmedAt)} por ${data.draw.confirmedBy || 'admin'}.`}</Text>}
      </Panel>
      <Panel title="3 · Grupos sorteados" detail="Os grupos organizam a apresentação do sorteio. Eles não limitam os confrontos: cada participante enfrentará todos os outros.">
        {drawResult ? <GroupRosterBoard groupNames={groupNames} groups={drawResult} playersById={eligibleById} /> : <Empty text="Confirme o sorteio acima para ver os nomes distribuídos nos grupos." />}
      </Panel>
      <Panel title="4 · Sortear rodadas e confrontos" detail={tournamentStarted ? 'A competição já começou. O calendário está travado; acompanhe as rodadas na subaba Rodadas.' : 'O sorteio monta os confrontos, define mandante e visitante e revela cada jogo em sequência. Ao iniciar o torneio, o calendário fica travado.'}>
        <Text style={styles.drawRule}>{participants.length < 2 ? 'Selecione ao menos dois participantes.' : `${participants.length % 2 === 0 ? `${participants.length - 1} rodadas` : `${participants.length} rodadas (uma folga por rodada)`} · ${Math.floor(participants.length / 2)} confronto(s) por rodada · cada dupla se enfrenta uma vez.`}</Text>
        <View style={styles.actionRow}>
          <Action label={drawingSchedule ? 'Sorteando confrontos…' : groupRounds.length ? 'Sortear jogos novamente' : 'Sortear jogos'} icon="shuffle-variant" onPress={startScheduleDraw} disabled={participants.length < 2 || drawingSchedule || drawing || tournamentStarted} />
          {schedulePreview && <Action label="Cancelar sorteio" icon="close" onPress={cancelDraw} secondary />}
          {schedulePreview && <Action label="Confirmar calendário" icon="check-circle-outline" onPress={confirmScheduleDraw} disabled={drawingSchedule || scheduleStep < scheduleAssignments.length} />}
        </View>
        {schedulePreview && <Text style={styles.drawState}>{drawingSchedule ? `Sorteando jogos · ${scheduleStep}/${scheduleAssignments.length}` : 'Sorteio concluído · confira e confirme o calendário.'}</Text>}
        {/* eslint-disable-next-line react-hooks/refs -- Animated.Value is consumed by React Native's animation driver. */}
        {schedulePreview && <RoundScheduleBoard rounds={schedulePreview} playersById={eligibleById} assignments={scheduleAssignments} revealedCount={scheduleStep} latest={scheduleAssignments[scheduleStep - 1]} pulse={drawPulse} />}
        {!schedulePreview && groupRounds.length > 0 && <View style={styles.drawIdle}><MaterialDesignIcons name="calendar-check" size={22} color="#B9F276" /><View style={styles.flex}><Text style={styles.drawIdleTitle}>Calendário confirmado · {groupRounds.length} rodadas</Text><Text style={styles.drawIdleCopy}>Abra a subaba Rodadas para navegar com as setas, definir a rodada atual e acompanhar os placares.</Text></View></View>}
        {!schedulePreview && !groupRounds.length && <View style={styles.drawIdle}><MaterialDesignIcons name="calendar-refresh-outline" size={23} color="#B9F276" /><View style={styles.flex}><Text style={styles.drawIdleTitle}>Calendário ainda não sorteado</Text><Text style={styles.drawIdleCopy}>Depois de confirmar os grupos, toque em “Sortear jogos”. O número de rodadas depende da quantidade de participantes.</Text></View></View>}
        {groupRounds.length > 0 && <Text style={styles.hint}>Confirme e use “Salvar configuração da Supercopa” para registrar o calendário no banco.</Text>}
      </Panel>
    </>}

    {section === 'groupRounds' && <>
      <Panel title="Rodadas da fase de grupos" detail="Navegue pelas rodadas nas setas. Ao iniciar uma, ela se conecta à rodada de palpites 2027 que estiver ativa; só pode haver uma rodada atual.">
        {!groupRounds.length ? <Empty text="Ainda não há calendário. Volte a Grupos e sorteie os jogos." /> : !visibleGroupRounds.length ? <Empty text="Ainda não há rodadas no calendário." /> : <>
          <View style={styles.roundNavigator}>
            <Pressable accessibilityRole="button" accessibilityLabel="Rodada anterior" disabled={selectedVisibleRoundIndex <= 0} onPress={() => navigateGroupRound(-1)} style={[styles.roundNavButton, selectedVisibleRoundIndex <= 0 && styles.disabled]}><MaterialDesignIcons name="chevron-left" size={26} color="#EAF1F9" /></Pressable>
            <View style={styles.flex}><Text style={styles.roundNavTitle}>{selectedGroupRound?.label || `Rodada ${selectedVisibleRoundIndex + 1}`}</Text><Text style={styles.roundNavDetail}>{selectedVisibleRoundIndex + 1} de {visibleGroupRounds.length} · {STATUS.find((item) => item.id === selectedGroupRound?.status)?.label || 'A iniciar'}</Text></View>
            <Pressable accessibilityRole="button" accessibilityLabel="Próxima rodada" disabled={selectedVisibleRoundIndex < 0 || selectedVisibleRoundIndex >= visibleGroupRounds.length - 1} onPress={() => navigateGroupRound(1)} style={[styles.roundNavButton, (selectedVisibleRoundIndex < 0 || selectedVisibleRoundIndex >= visibleGroupRounds.length - 1) && styles.disabled]}><MaterialDesignIcons name="chevron-right" size={26} color="#EAF1F9" /></Pressable>
          </View>
          {selectedGroupRound && (() => {
            const round = selectedGroupRound;
            const roundIndex = groupRounds.findIndex((item) => item.id === round.id);
            const sourceRound = rounds.find((item) => item.id === round.sourceRoundId) || (round.status === 1 ? activeSeasonRound : null);
            const scoringRound = liveGroupRounds.find((item) => item.id === round.id) || round;
            return <Panel key={round.id} title={`${round.label || `Rodada ${roundIndex + 1}`} · ${STATUS.find((item) => item.id === round.status)?.label || 'A iniciar'}`} detail={`${round.matches.length} confronto(s)`} nested>
              <Text style={styles.fieldLabel}>STATUS DA RODADA NA SUPERCOPA</Text><ChoiceRow options={STATUS.map(({ id, label }) => [String(id), label])} value={String(round.status || 0)} onChange={(value) => setGroupRoundStatus(roundIndex, Number(value))} disabled={Boolean(savingRoundStatusId)} />
              <View style={styles.sourceRoundInfo}><MaterialDesignIcons name={round.status === 1 ? 'sync' : 'link-variant'} size={17} color={sourceRound ? '#B9F276' : '#FFD987'} /><View style={styles.flex}><Text style={styles.sourceRoundLabel}>RODADA DE PALPITES · ORIGEM DOS PONTOS</Text><Text style={styles.sourceRoundName}>{sourceRound ? `Rodada ${sourceRound.roundNumber || sourceRound.seqNumber || '—'} · ${Number(sourceRound.status) === 1 ? 'em andamento' : 'encerrada'}` : 'Vínculo automático ao iniciar'}</Text><Text style={styles.hint}>{sourceRound ? 'Os pontos dos confrontos acompanham os palpites desta rodada e atualizam a classificação ao vivo.' : 'Ao marcar “Em andamento”, esta rodada usará automaticamente a rodada ativa dos palpites 2027.'}</Text></View></View>
              <Action label="Atualizar pontuação agora" icon="cloud-download-outline" onPress={() => recalculateGroupRound(roundIndex)} disabled={!sourceRound || ![1, 2].includes(Number(sourceRound.status))} secondary />
              {scoringRound.matches.map((match, matchIndex) => <View key={match.id || matchIndex} style={styles.matchRow}><View style={styles.fixtureParticipants}><View style={styles.fixtureSide}><Text style={styles.fixtureRole}>MANDANTE</Text><PlayerShield player={eligibleById[match.player1Id]} size={30} /><Text numberOfLines={2} style={styles.fixtureName}>{eligibleById[match.player1Id]?.name || 'A definir'}</Text></View><Text style={styles.fixtureVersus}>×</Text><View style={styles.fixtureSide}><Text style={styles.fixtureRole}>VISITANTE</Text><PlayerShield player={eligibleById[match.player2Id]} size={30} /><Text numberOfLines={2} style={styles.fixtureName}>{eligibleById[match.player2Id]?.name || 'A definir'}</Text></View></View><View style={styles.scoreInputs}><Field label="PTS" value={String(match.player1Score ?? '')} onChangeText={(value) => updateGroupMatch(roundIndex, matchIndex, 'player1Score', value.replace(/[^0-9-]/g, ''))} compact score /><Text style={styles.vs}>×</Text><Field label="PTS" value={String(match.player2Score ?? '')} onChangeText={(value) => updateGroupMatch(roundIndex, matchIndex, 'player2Score', value.replace(/[^0-9-]/g, ''))} compact score /></View><Text style={styles.hint}>{match.scoreSource === 'manual' ? 'Placar ajustado manualmente.' : match.scoreSource === 'seasonRound' ? `Pontos ${Number(sourceRound?.status) === 1 ? 'ao vivo' : 'finais'} · entram na tabela ${round.status === 1 || round.status === 2 ? 'provisória' : 'ao encerrar a rodada'}.` : 'Aguardando os palpites pontuados da rodada ativa.'}</Text></View>)}
            </Panel>;
          })()}
        </>}
      </Panel>
      {groupNames.map((group) => <Panel key={group.key} title={`Classificação · ${group.label}`} detail="Pontos no grupo → vitórias → saldo de gols → gols pró → posição na Superliga na última rodada concluída." nested>
        <StandingList rows={Object.values(computedStandings.groups?.[group.key] || {})} playersById={eligibleById} />
      </Panel>)}
    </>}

    {section === 'pots' && <>
      <Panel title="Classificação por grupo e vagas" detail="As vagas são sugeridas pela posição atual de cada grupo. Os pontos ao vivo podem alterar a ordem; você pode ajustar uma vaga manualmente antes de salvar.">
        {groupNames.map((group) => {
          const groupRows = Object.values(computedStandings.groups?.[group.key] || {});
          const groupPlan = qualificationPlan[group.key] || [];
          const slots = qualificationCapacity(groups[group.key]?.length || 0);
          return <View key={group.key} style={styles.qualificationGroup}>
            <View style={styles.qualificationHeading}><Text style={styles.drawGroupTitle}>{group.label}</Text><Text style={styles.drawGroupCount}>{groupRows.length} jogadores</Text></View>
            <StandingList rows={groupRows} playersById={eligibleById} />
            <Text style={styles.hint}>Vagas: {slots.A} para Supercopa · {slots.B} para Série B · {slots.C} para Série C. Limite de duas vagas por torneio em cada grupo.</Text>
            {groupPlan.map((entry) => <QualificationEntry key={entry.uid} entry={entry} player={eligibleById[entry.uid]} groupPlan={groupPlan} overrides={qualificationOverrides} slots={slots} disabled={knockoutStarted} onSelect={(seriesId) => setQualification(entry.uid, group.key, seriesId)} />)}
          </View>;
        })}
        {knockoutStarted && <Text style={styles.gateNote}>As vagas estão travadas porque uma das chaves eliminatórias já começou.</Text>}
      </Panel>
      <Panel title={`Potes · ${SERIES.find((item) => item.id === selectedSeries)?.label}`} detail="A distribuição é automática dentro de cada grupo: o primeiro classificado de cada torneio vai ao Pote 1 e o segundo ao Pote 2.">
        <View style={styles.subTabs}>{SERIES.map((item) => <Choice key={item.id} label={item.label} selected={selectedSeries === item.id} onPress={() => setSelectedSeries(item.id)} />)}</View>
        {['pot1', 'pot2'].map((potId) => {
          const ids = chosenSeries.pots?.[potId] || [];
          return <View key={potId}><Text style={styles.subheading}>{potId === 'pot1' ? 'Pote 1 · primeiros classificados' : 'Pote 2 · segundos classificados'}</Text>{ids.length ? ids.map((uid) => {
            const entry = Object.values(qualificationPlan).flat().find((item) => item.uid === uid);
            return <View key={uid} style={styles.playerLine}><PlayerShield player={eligibleById[uid]} size={26} /><Text style={styles.flexText}>{eligibleById[uid]?.name || 'Jogador'}</Text><Text style={styles.drawGroupCount}>{entry ? `${groupLabel(entry.groupKey, groupNames.length)} · ${entry.position}º` : ''}</Text></View>;
          }) : <Empty text="Nenhum classificado neste pote ainda." />}</View>;
        })}
        <Text style={styles.hint}>{potsConfirmed ? 'Potes confirmados para esta composição de classificados.' : 'Confirme os potes depois de revisar a classificação. Se os classificados mudarem, será necessário confirmar novamente.'}</Text>
        <Action label={potsConfirmed ? 'Potes confirmados' : 'Confirmar potes'} icon={potsConfirmed ? 'check-circle-outline' : 'check'} onPress={confirmPots} disabled={selectedSeriesStarted || potsConfirmed} />
      </Panel>
    </>}

    {section === 'knockout' && <>
      <Panel title="Mata-mata por série" detail="O sorteio respeita os potes confirmados; ida e volta ficam vinculadas às rodadas ativas de 2027 e os pontos são calculados pela pontuação da rodada.">
        <View style={styles.subTabs}>{SERIES.map((item) => <Choice key={item.id} label={item.label} selected={selectedSeries === item.id} onPress={() => setSelectedSeries(item.id)} />)}</View>
        <Text style={styles.hint}>{chosenSeries.bracketDraw ? `${chosenSeries.bracketDraw.participants?.length || 0} classificados · sorteio em ${new Date(chosenSeries.bracketDraw.drawnAt).toLocaleDateString('pt-BR')}` : potsConfirmed ? 'Potes conferidos. Pronto para sortear.' : 'Confirme os potes na aba Classificação e potes para liberar o sorteio.'}</Text>
        {!chosenSeries.bracketDraw && <Action label="Sortear confrontos" icon="shuffle-variant" onPress={drawKnockout} disabled={!potsConfirmed || !canAdvance} />}
        {!!chosenSeries.bracketDraw && <View style={styles.actionRow}><Action label="Avançar classificados" icon="arrow-right-circle-outline" onPress={advanceBracket} disabled={chosenPhase.status === 2 || !chosenPhase.matches?.length} /><Action label="Salvar chave e placares" icon="content-save-outline" onPress={saveCopa} secondary disabled={saving} /></View>}
        <View style={styles.choiceRow}>{PHASES.filter((item) => item.id !== 'thirdPlace' || selectedSeries === 'A').map((item) => <Choice key={item.id} label={item.label} selected={selectedPhase === item.id} onPress={() => setSelectedPhase(item.id)} />)}</View>
        <Text style={styles.fieldLabel}>STATUS DA FASE</Text><StatusChoices value={chosenPhase.status || 0} onChange={changeBracketStatus} />
        {!chosenSeries.bracketDraw && <View style={styles.actionRow}><Action label="Adicionar confronto" icon="plus" onPress={addBracketMatch} secondary /><Action label="Criar confrontos padrão" icon="auto-fix" onPress={() => setSeriesData((current) => setDefaultBracketMatches(current, selectedSeries, selectedPhase))} secondary /></View>}
        {(chosenPhase.matches || []).map((match, matchIndex) => <View key={match.id || matchIndex} style={styles.bracketMatch}>
          <View style={styles.matchHead}><Text style={styles.subheading}>Confronto {matchIndex + 1} · ida e volta</Text>{!chosenSeries.bracketDraw && <Pressable accessibilityRole="button" accessibilityLabel={`Remover confronto ${matchIndex + 1}`} onPress={() => removeBracketMatch(matchIndex)}><MaterialDesignIcons name="delete-outline" size={17} color="#FF9E91" /></Pressable>}</View>
          <View style={styles.playerLine}><PlayerShield player={eligibleById[match.player1Id]} size={28} /><Text style={styles.flexText}>{eligibleById[match.player1Id]?.name || 'A definir'}</Text></View>
          <Text style={styles.vs}>×</Text>
          <View style={styles.playerLine}><PlayerShield player={eligibleById[match.player2Id]} size={28} /><Text style={styles.flexText}>{eligibleById[match.player2Id]?.name || 'A definir'}</Text></View>
          <View style={styles.legsRow}><LegScore label="IDA · PONTOS" first={match.score1Ida} second={match.score2Ida} onChange={(field, value) => updateBracketMatch(matchIndex, field, value)} /><LegScore label="VOLTA · PONTOS" first={match.score1Volta} second={match.score2Volta} onChange={(field, value) => updateBracketMatch(matchIndex, field, value)} /></View>
          <RoundSelector label="RODADA DA IDA" value={match.roundIdIda} rounds={rounds} onSelect={(roundId) => updateBracketMatch(matchIndex, 'roundIdIda', roundId)} /><RoundSelector label="RODADA DA VOLTA" value={match.roundIdVolta} rounds={rounds} onSelect={(roundId) => updateBracketMatch(matchIndex, 'roundIdVolta', roundId)} />
          <Text style={styles.aggregate}>Agregado de pontos: {aggregate(match).text} · {getMatchWinner(match, tieBreak, superligaPositions, computedStandings) ? `classificado: ${eligibleById[getMatchWinner(match, tieBreak, superligaPositions, computedStandings)]?.name || '—'}` : 'sem vencedor definido'}</Text>
          {aggregate(match).tied && <><Text style={styles.hint}>Agregado empatado · critério: {TIE_BREAKS.find((item) => item.id === tieBreak)?.label || 'a definir'}</Text>{tieBreak === 'extraMatch' && <><RoundSelector label="RODADA EXTRA DE DESEMPATE" value={match.roundIdExtra} rounds={rounds} onSelect={(roundId) => updateBracketMatch(matchIndex, 'roundIdExtra', roundId)} /><Text style={styles.aggregate}>Pontos na rodada extra: {match.score1Extra ?? '—'} × {match.score2Extra ?? '—'}</Text></>}<View style={styles.choiceRow}>{[match.player1Id, match.player2Id].filter(Boolean).map((uid) => <Choice key={`winner-${uid}`} label={`Vence ${eligibleById[uid]?.name || 'jogador'}`} selected={match.winnerId === uid} onPress={() => updateBracketMatch(matchIndex, 'winnerId', uid)} compact />)}</View></>}
        </View>)}
        <Text style={styles.hint}>Campeões e vices são preenchidos pelo resultado da final ao avançar. A chave sorteada fica bloqueada para edição após iniciar.</Text>
      </Panel>
    </>}

    {section === 'results' && <>
      <Panel title="Campeões e pódio" detail="Registre os resultados das séries depois de finalizar as respectivas fases.">
        {SERIES.map(({ id, label }) => <View key={id} style={styles.ruleRow}><Text style={styles.ruleLabel}>{label}</Text><Text style={styles.ruleValue}>{eligibleById[champions[id]]?.name || 'Campeão a definir'}</Text></View>)}
        <Text style={styles.subheading}>Pódio da Supercopa</Text>
        {['winner', 'runnerUp', 'third'].map((key) => <View key={key}><Text style={styles.fieldLabel}>{({ winner: 'CAMPEÃO', runnerUp: 'VICE-CAMPEÃO', third: '3º LUGAR' })[key]}</Text><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>{(resolvedSeriesData.A?.participants || []).map((uid) => <Choice key={uid} label={eligibleById[uid]?.name || 'Jogador'} selected={champions[key] === uid} onPress={() => key === 'winner' ? chooseSeriesChampion('A', uid) : setChampions((current) => ({ ...current, [key]: current[key] === uid ? '' : uid }))} compact />)}</ScrollView></View>)}
        <Text style={styles.hint}>A disputa de 3º lugar precisa ser cadastrada na fase eliminatória para este campo poder ser confirmado.</Text>
        <Action label={publishingTrophies ? 'Registrando troféus…' : 'Concluir edição e registrar troféus'} icon="trophy-award" onPress={publishTrophies} disabled={publishingTrophies || !canAdvance} />
      </Panel>
    </>}

    {!canAdvance && <Text style={styles.gateNote}>Temporada {seasonLabel(seasonStatus)}: você pode preparar a edição, mas não iniciar nem publicar fases.</Text>}
    <Pressable accessibilityRole="button" disabled={saving} onPress={saveCopa} style={[styles.saveButton, saving && styles.disabled]}>{saving ? <ActivityIndicator color="#0A2345" /> : <MaterialDesignIcons name="content-save-outline" size={18} color="#0A2345" />}<Text style={styles.saveText}>{saving ? 'Salvando…' : 'Salvar configuração da Supercopa'}</Text></Pressable>
    {tournamentStarted && <Pressable accessibilityRole="button" disabled={saving || publishingTrophies} onPress={requestResetForTest} style={[styles.resetButton, (saving || publishingTrophies) && styles.disabled]}><MaterialDesignIcons name="restore" size={18} color="#FFAAA0" /><Text style={styles.resetButtonText}>Resetar Supercopa para teste</Text></Pressable>}
    {!!message && <Text accessibilityLiveRegion="polite" style={[styles.message, message.startsWith('Não') && styles.error]}>{message}</Text>}
  </View>;
}

function Panel({ title, detail, children, nested = false }) { return <View style={[styles.panel, nested && styles.panelNested]}><Text style={styles.panelTitle}>{title}</Text><Text style={styles.panelDetail}>{detail}</Text><View style={styles.panelBody}>{children}</View></View>; }
function GroupRosterBoard({ groupNames, groups, playersById }) {
  return <View style={styles.drawBoard}>{groupNames.map((group) => <View key={group.key} style={styles.drawGroup}>
    <View style={styles.drawGroupHeading}><Text style={styles.drawGroupTitle}>{group.label}</Text><Text style={styles.drawGroupCount}>{(groups[group.key] || []).length} jogadores</Text></View>
    {(groups[group.key] || []).map((uid, index) => <View key={uid} style={styles.rosterPlayerRow}><Text style={styles.drawPosition}>{String(index + 1).padStart(2, '0')}</Text><PlayerShield player={playersById[uid]} size={25} /><Text numberOfLines={2} style={styles.rosterPlayerName}>{playersById[uid]?.name || 'Jogador'}</Text></View>)}
  </View>)}</View>;
}
function StandingList({ rows, playersById }) {
  if (!rows.length) return <Empty text="A classificação aparece conforme as rodadas recebem placares." />;
  return <View>
    <View style={styles.standingHeader}><Text style={styles.rank}>#</Text><View style={styles.standingCrestSpacer} /><Text style={styles.flexText}>JOGADOR</Text><Text style={styles.formHeader}>ÚLT. 5</Text><Text style={[styles.statHeader, styles.pointsHeader]}>PTS</Text><Text style={styles.statHeader}>V</Text><Text style={styles.statHeader}>SG</Text><Text style={styles.statHeader}>GP</Text></View>
    {rows.map((row) => <View key={row.uid} style={styles.standingRow}><Text style={styles.rank}>{row.position}</Text><PlayerShield player={playersById[row.uid]} size={24} /><Text numberOfLines={1} style={styles.flexText}>{playersById[row.uid]?.name || 'Jogador'}</Text><View style={styles.formMarks}>{Array.from({ length: 5 }, (_, index) => { const result = row.form?.[index] || ''; return <Text key={`${row.uid}-form-${index}`} style={[styles.formMark, result === 'V' && styles.formWin, result === '—' && styles.formDraw, result === 'X' && styles.formLoss]}>{result || '·'}</Text>; })}</View><Text style={[styles.stat, styles.pointsStat]}>{row.points}</Text><Text style={styles.stat}>{row.wins}</Text><Text style={styles.stat}>{row.goalDifference >= 0 ? '+' : ''}{row.goalDifference}</Text><Text style={styles.stat}>{row.goalsFor}</Text></View>)}
  </View>;
}
function QualificationEntry({ entry, player, groupPlan, overrides, slots, disabled, onSelect }) {
  const hasOverride = Object.prototype.hasOwnProperty.call(overrides, entry.uid);
  const options = [
    { id: 'A', label: 'SC' },
    { id: 'B', label: 'B' },
    { id: 'C', label: 'C' },
    { id: 'none', label: '—' },
    { id: 'auto', label: 'Auto' },
  ];
  const seriesName = SERIES.find(({ id }) => id === entry.seriesId)?.label;
  return <View style={styles.qualificationEntry}>
    <View style={styles.qualificationEntryTop}><Text numberOfLines={1} style={styles.qualificationPlayer}>{entry.position}º · {player?.name || 'Jogador'}</Text><Text style={[styles.qualificationDestination, !entry.seriesId && styles.qualificationUnassigned]}>{seriesName ? `${seriesName}${entry.potId ? ` · ${entry.potId === 'pot1' ? 'Pote 1' : 'Pote 2'}` : ''}` : 'Sem vaga'}</Text></View>
    <View style={styles.qualificationOptions}>{options.map((option) => {
      const assignedCount = option.id === 'A' || option.id === 'B' || option.id === 'C' ? groupPlan.filter((item) => item.uid !== entry.uid && item.seriesId === option.id).length : 0;
      const atCapacity = ['A', 'B', 'C'].includes(option.id) && (slots[option.id] || 0) === 0 || ['A', 'B', 'C'].includes(option.id) && assignedCount >= slots[option.id] && entry.seriesId !== option.id;
      const selected = option.id === 'auto' ? !hasOverride : option.id === 'none' ? hasOverride && overrides[entry.uid] === 'none' : entry.seriesId === option.id;
      return <Pressable key={option.id} accessibilityRole="button" accessibilityState={{ selected, disabled: disabled || atCapacity }} disabled={disabled || atCapacity} onPress={() => onSelect(option.id)} style={[styles.qualificationChoice, selected && styles.qualificationChoiceSelected, (disabled || atCapacity) && styles.disabled]}><Text style={[styles.qualificationChoiceText, selected && styles.qualificationChoiceTextSelected]}>{option.label}</Text></Pressable>;
    })}</View>
  </View>;
}
function RoundScheduleBoard({ rounds, playersById, assignments = [], revealedCount = Number.MAX_SAFE_INTEGER, latest, pulse }) {
  const orderByMatchId = new Map(assignments.map((entry, index) => [entry.matchId, index]));
  return <View style={styles.scheduleBoard}>{rounds.map((round, roundIndex) => <View key={round.id} style={styles.scheduleRound}>
    <View style={styles.scheduleRoundHeading}><Text style={styles.drawGroupTitle}>{round.label || `Rodada ${roundIndex + 1}`}</Text><Text style={styles.drawGroupCount}>{round.matches.length} jogo(s)</Text></View>
    {round.matches.map((match, matchIndex) => {
      const order = orderByMatchId.get(match.id);
      const visible = order === undefined || order < revealedCount;
      const isLatest = latest?.matchId === match.id && visible;
      const matchup = <><View style={styles.scheduleSide}><PlayerShield player={playersById[match.player1Id]} size={29} /><Text numberOfLines={2} style={styles.schedulePlayer}>{playersById[match.player1Id]?.name || 'A definir'}</Text><Text style={styles.fixtureRole}>MANDANTE</Text></View><Text style={styles.fixtureVersus}>×</Text><View style={styles.scheduleSide}><PlayerShield player={playersById[match.player2Id]} size={29} /><Text numberOfLines={2} style={styles.schedulePlayer}>{playersById[match.player2Id]?.name || 'A definir'}</Text><Text style={styles.fixtureRole}>VISITANTE</Text></View></>;
      const rowStyle = [styles.scheduleMatch, isLatest && styles.scheduleMatchLatest, !visible && styles.scheduleMatchPending];
      return isLatest
        ? <Animated.View key={match.id || matchIndex} style={[rowStyle, { opacity: pulse, transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [.96, 1] }) }] }]}>{matchup}</Animated.View>
        : <View key={match.id || matchIndex} style={rowStyle}>{visible ? matchup : <Text style={styles.scheduleWaiting}>Confronto {matchIndex + 1} · aguardando sorteio</Text>}</View>;
    })}
    {!!round.byeId && <Text style={styles.scheduleBye}>Folga: {playersById[round.byeId]?.name || 'participante'}</Text>}
  </View>)}</View>;
}
function PlayerShield({ player, size = 29 }) {
  if (player?.useCustomShield && player.shieldConfig) return <PlayerCrest config={player.shieldConfig} initials={makeTeamInitials(player.teamName || player.name)} size={size} />;
  if (player?.shieldUrl) return <Image source={{ uri: player.shieldUrl }} style={{ width: size, height: size }} resizeMode="contain" />;
  return <MaterialDesignIcons name="account-circle-outline" size={size} color="#AFC5DD" />;
}
function GroupDrawBoard({ groupNames, groups, assignments = [], revealedCount = Number.MAX_SAFE_INTEGER, latestUid, pulse, playersById }) {
  const drawOrderByUid = new Map(assignments.map((entry) => [entry.uid, entry.order]));
  return <View style={styles.drawBoard}>
    {groupNames.map((group) => {
      const members = groups?.[group.key] || [];
      return <View key={group.key} style={styles.drawGroup}>
        <View style={styles.drawGroupHeading}><Text style={styles.drawGroupTitle}>{group.label}</Text><Text style={styles.drawGroupCount}>{members.length} jogadores</Text></View>
        {members.map((uid, index) => {
          const order = drawOrderByUid.get(uid);
          const visible = order === undefined || order < revealedCount;
          const latest = uid === latestUid && visible;
          const player = playersById[uid];
          const content = visible ? <><Text style={styles.drawPosition}>{String(index + 1).padStart(2, '0')}</Text><PlayerShield player={player} size={20} /><Text numberOfLines={1} style={[styles.drawPlayerName, latest && styles.drawPlayerNameLatest]}>{player?.name || 'Participante'}</Text></> : <><Text style={styles.drawPosition}>{String(index + 1).padStart(2, '0')}</Text><Text style={styles.drawWaiting}>Aguardando sorteio</Text></>;
          return latest
            ? <Animated.View key={`${group.key}-${uid}`} style={[styles.drawPlayerRow, styles.drawPlayerLatest, { opacity: pulse, transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [.94, 1] }) }] }]}>{content}</Animated.View>
            : <View key={`${group.key}-${uid}`} style={[styles.drawPlayerRow, !visible && styles.drawPlayerPending]}>{content}</View>;
        })}
        {!members.length && <Text style={styles.drawWaiting}>Ainda sem participantes</Text>}
      </View>;
    })}
  </View>;
}
function Field({ label, value, onChangeText, compact = false, score = false, placeholder, disabled = false }) { return <View style={[styles.field, compact && styles.fieldCompact, score && styles.scoreField]}><Text style={[styles.fieldLabel, score && styles.scoreFieldLabel]}>{label}</Text><TextInput editable={!disabled} value={value} onChangeText={onChangeText} placeholder={placeholder} placeholderTextColor="#8199B3" keyboardType="number-pad" style={[styles.input, score && styles.pointsScoreInput, disabled && styles.disabled]} /></View>; }
function Choice({ label, selected, onPress, compact = false, disabled = false }) { return <Pressable accessibilityRole="button" accessibilityState={{ selected, disabled }} disabled={disabled} onPress={onPress} style={[styles.choice, selected && styles.choiceSelected, compact && styles.choiceCompact, disabled && styles.disabled]}><Text numberOfLines={1} style={[styles.choiceText, selected && styles.choiceTextSelected]}>{label}</Text></Pressable>; }
function ChoiceRow({ options, value, onChange, disabled = false }) { return <View style={styles.choiceRow}>{options.map(([id, label]) => <Choice key={id} label={label} selected={value === id} onPress={() => onChange(id)} disabled={disabled} />)}</View>; }
function StatusChoices({ value, onChange }) { return <ChoiceRow options={STATUS.map(({ id, label }) => [String(id), label])} value={String(value)} onChange={(next) => onChange(Number(next))} />; }
function Action({ label, icon, onPress, secondary = false, disabled = false }) { return <Pressable accessibilityRole="button" accessibilityState={{ disabled }} disabled={disabled} onPress={onPress} style={[styles.action, secondary && styles.actionSecondary, disabled && styles.disabled]}><MaterialDesignIcons name={icon} size={15} color={secondary ? '#C6D6E6' : '#092447'} /><Text style={[styles.actionText, secondary && styles.actionTextSecondary]}>{label}</Text></Pressable>; }
function Metric({ label, value }) { return <View style={styles.metric}><Text style={styles.metricValue}>{value}</Text><Text style={styles.metricLabel}>{label}</Text></View>; }
function Notice({ text, error }) { return <View style={styles.notice}><MaterialDesignIcons name={error ? 'cloud-alert-outline' : 'information-outline'} size={19} color={error ? '#FFB5A9' : '#FFD987'} /><Text style={[styles.noticeText, error && styles.error]}>{error || text}</Text></View>; }
function Empty({ text }) { return <View style={styles.empty}><Text style={styles.copyMuted}>{text}</Text></View>; }
function LegScore({ label, first, second, onChange }) { return <View style={styles.leg}><Text style={styles.fieldLabel}>{label}</Text><View style={styles.scoreInputs}><TextInput value={String(first ?? '')} onChangeText={(value) => onChange('score1' + (label === 'IDA' ? 'Ida' : 'Volta'), value.replace(/[^0-9]/g, ''))} keyboardType="number-pad" style={styles.scoreInput} placeholder="J1" placeholderTextColor="#8299B2" /><Text style={styles.vs}>×</Text><TextInput value={String(second ?? '')} onChangeText={(value) => onChange('score2' + (label === 'IDA' ? 'Ida' : 'Volta'), value.replace(/[^0-9]/g, ''))} keyboardType="number-pad" style={styles.scoreInput} placeholder="J2" placeholderTextColor="#8299B2" /></View></View>; }
function RoundSelector({ label, value, rounds, onSelect }) { return <View><Text style={styles.fieldLabel}>{label}</Text><ScrollView horizontal contentContainerStyle={styles.chips} showsHorizontalScrollIndicator={false}>{rounds.map((round) => <Choice key={round.id} label={`Rodada ${round.roundNumber || round.seqNumber || '—'}`} selected={value === round.id} onPress={() => onSelect(round.id)} compact />)}</ScrollView></View>; }

function emptySeriesItem() { return { participants: [], pots: { pot1: [], pot2: [] }, phases: {} }; }
function emptySeries() { return Object.fromEntries(SERIES.map(({ id }) => [id, emptySeriesItem()])); }
function blankKnockoutMatch() { return { id: `match-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, player1Id: '', player2Id: '', score1Ida: '', score2Ida: '', score1Volta: '', score2Volta: '', score1Extra: '', score2Extra: '', roundIdIda: '', roundIdVolta: '', roundIdExtra: '', winnerId: '' }; }
function normalizeSeries(value) { const next = emptySeries(); SERIES.forEach(({ id }) => { const old = value?.[id] || {}; next[id] = { ...emptySeriesItem(), ...old, participants: asIds(old.participants), pots: { pot1: asIds(old.pots?.pot1), pot2: asIds(old.pots?.pot2) }, phases: { ...(old.phases || {}) } }; PHASES.forEach(({ id: phaseId }) => { const phase = next[id].phases[phaseId]; if (phase) next[id].phases[phaseId] = { ...phase, matches: asArray(phase.matches) }; }); }); return next; }
function sanitizeSeries(value) { const next = normalizeSeries(value); SERIES.forEach(({ id }) => { next[id].participants = asIds(next[id].participants); next[id].pots = { pot1: asIds(next[id].pots.pot1), pot2: asIds(next[id].pots.pot2) }; PHASES.forEach(({ id: phaseId }) => { if (next[id].phases[phaseId]) next[id].phases[phaseId].matches = asArray(next[id].phases[phaseId].matches); }); }); return next; }
function setDefaultBracketMatches(value, seriesId, phaseId) { const next = normalizeSeries(value); const count = PHASES.find(({ id }) => id === phaseId)?.count || 1; next[seriesId].phases[phaseId] = { ...(next[seriesId].phases[phaseId] || {}), status: next[seriesId].phases[phaseId]?.status || 0, matches: Array.from({ length: count }, (_, index) => next[seriesId].phases[phaseId]?.matches?.[index] || blankKnockoutMatch()) }; return next; }
function normalizeGroups(value, count) { const groups = {}; groupLabels(count).forEach(({ key }) => { groups[key] = asIds(value[key]); }); return groups; }
function normalizeRounds(value) { const entries = Array.isArray(value) ? value.map((round, index) => [round?.id || `round${index + 1}`, round]) : Object.entries(value || {}); const rounds = entries.map(([id, round]) => ({ id, ...round, status: Number(round.status || 0), matches: asArray(round.matches).map((match, index) => ({ id: match.id || `match${index + 1}`, ...match, player1Score: match.player1Score === undefined || match.player1Score === null ? '' : String(match.player1Score), player2Score: match.player2Score === undefined || match.player2Score === null ? '' : String(match.player2Score) })) })); let liveFound = false; return rounds.map((round) => { if (round.status !== 1) return round; if (liveFound) return { ...round, status: 0 }; liveFound = true; return round; }); }
function sanitizeGroupMatch(match) { return { ...match, player1Score: match.player1Score === '' ? null : Number(match.player1Score), player2Score: match.player2Score === '' ? null : Number(match.player2Score) }; }
function firebaseListKey(value, id, index) {
  if (Array.isArray(value)) return String(index);
  if (value && typeof value === 'object') return Object.entries(value).find(([key, item]) => key === id || item?.id === id)?.[0] || id || String(index);
  return String(index);
}
function sameValue(first, second) { return JSON.stringify(first) === JSON.stringify(second); }
function mergeRecordSafely(base = {}, local = {}, latest = {}) {
  const result = { ...latest };
  const fields = new Set([...Object.keys(base || {}), ...Object.keys(local || {}), ...Object.keys(latest || {})]);
  fields.forEach((field) => {
    if (field === 'id') { result[field] = local[field] || latest[field] || base[field]; return; }
    if (!sameValue(local[field], base[field])) {
      if (local[field] === undefined) delete result[field];
      else result[field] = local[field];
    } else if (latest[field] === undefined) delete result[field];
  });
  return result;
}
function mergeRoundsSafely(baseValue, localValue, latestValue, preserveLatestRounds) {
  const baseRounds = normalizeRounds(baseValue); const localRounds = normalizeRounds(localValue); const latestRounds = normalizeRounds(latestValue);
  const baseById = Object.fromEntries(baseRounds.map((round) => [round.id, round]));
  const latestById = Object.fromEntries(latestRounds.map((round) => [round.id, round]));
  const merged = localRounds.map((round) => {
    const base = baseById[round.id] || {};
    const latest = latestById[round.id] || {};
    const mergedRound = mergeRecordSafely(base, round, latest);
    const baseMatches = Object.fromEntries((base.matches || []).map((match) => [match.id, match]));
    const latestMatches = Object.fromEntries((latest.matches || []).map((match) => [match.id, match]));
    const matches = round.matches.map((match) => mergeRecordSafely(baseMatches[match.id] || {}, match, latestMatches[match.id] || {}));
    if (preserveLatestRounds) latest.matches?.forEach((match) => { if (!matches.some((entry) => entry.id === match.id)) matches.push(match); });
    return { ...mergedRound, id: round.id, matches };
  });
  if (preserveLatestRounds) latestRounds.forEach((round) => { if (!merged.some((entry) => entry.id === round.id)) merged.push(round); });
  const baseActive = baseRounds.find((round) => round.status === 1)?.id;
  const requestedActive = localRounds.find((round) => round.status === 1 && baseById[round.id]?.status !== 1)?.id;
  const latestActive = latestRounds.find((round) => round.status === 1)?.id;
  const localActive = localRounds.find((round) => round.status === 1)?.id;
  const onlyActiveId = requestedActive || (localActive && localActive === baseActive ? latestActive || localActive : latestActive || localActive);
  return merged.map((round) => ({ ...round, status: round.status === 1 && round.id !== onlyActiveId ? 0 : round.status, matches: round.matches.map(sanitizeGroupMatch) }));
}
function groupLabels(count) { return Array.from({ length: Math.max(0, Math.min(8, count || 4)) }, (_, index) => ({ key: `group${index + 1}`, label: `Grupo ${String.fromCharCode(65 + index)}` })); }
function groupLabel(key, count) { return groupLabels(count).find((group) => group.key === key)?.label || 'Grupo'; }
function asIds(value) { if (Array.isArray(value)) return value.map((entry) => typeof entry === 'string' ? entry : entry?.uid || entry?.playerId).filter(Boolean); return Object.entries(value || {}).filter(([, include]) => include !== false && include !== null).map(([uid]) => uid); }
function asArray(value) { return Array.isArray(value) ? value.filter(Boolean) : Object.values(value || {}).filter(Boolean); }
function randomGroupDraw(participants, count) {
  const shuffled = [...participants];
  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const target = Math.floor(Math.random() * (index + 1));
    [shuffled[index], shuffled[target]] = [shuffled[target], shuffled[index]];
  }
  const groups = Object.fromEntries(groupLabels(count).map(({ key }) => [key, []]));
  const sequence = shuffled.map((uid, order) => {
    const groupId = `group${(order % count) + 1}`;
    const position = groups[groupId].length + 1;
    groups[groupId].push(uid);
    return { uid, groupId, position, order };
  });
  return { groups, sequence };
}
function makeRoundRobinSchedule(participants) {
  const shuffled = [...participants];
  for (let index = shuffled.length - 1; index > 0; index -= 1) { const target = Math.floor(Math.random() * (index + 1)); [shuffled[index], shuffled[target]] = [shuffled[target], shuffled[index]]; }
  const rotation = [...shuffled];
  if (rotation.length % 2) rotation.push(null);
  const homeCounts = Object.fromEntries(participants.map((uid) => [uid, 0]));
  const rounds = [];
  for (let roundIndex = 0; roundIndex < rotation.length - 1; roundIndex += 1) {
    const matches = [];
    const byeId = rotation.find((uid) => !uid) || '';
    for (let pairIndex = 0; pairIndex < rotation.length / 2; pairIndex += 1) {
      const first = rotation[pairIndex]; const second = rotation[rotation.length - 1 - pairIndex];
      if (!first || !second) continue;
      const firstHome = homeCounts[first] === homeCounts[second] ? Math.random() < .5 : homeCounts[first] < homeCounts[second];
      const player1Id = firstHome ? first : second; const player2Id = firstHome ? second : first;
      homeCounts[player1Id] += 1;
      matches.push({ id: `round${roundIndex + 1}-match${pairIndex + 1}`, groupId: 'all', player1Id, player2Id, player1Score: '', player2Score: '' });
    }
    rounds.push({ id: `round${roundIndex + 1}`, label: `Rodada ${roundIndex + 1}`, status: 0, sourceRoundId: '', byeId, matches });
    rotation.splice(1, 0, rotation.pop());
  }
  return { rounds };
}
function calculateStandings(participants, groups, rounds, superligaPositions) {
  const table = Object.fromEntries(participants.map((uid) => [uid, { uid, games: 0, wins: 0, draws: 0, losses: 0, points: 0, goalsFor: 0, goalsAgainst: 0, goalDifference: 0, form: [], superligaPosition: superligaPositions[uid] || 999 }]));
  rounds.filter((round) => round.status === 1 || round.status === 2).forEach((round) => round.matches.filter((match) => match.player1Score !== '' && match.player2Score !== '' && Number.isFinite(Number(match.player1Score)) && Number.isFinite(Number(match.player2Score))).forEach((match) => {
    const home = table[match.player1Id]; const away = table[match.player2Id];
    if (!home || !away) return;
    const first = Number(match.player1Score); const second = Number(match.player2Score);
    home.games += 1; away.games += 1; home.goalsFor += first; home.goalsAgainst += second; away.goalsFor += second; away.goalsAgainst += first;
    home.form.push(first > second ? 'V' : first === second ? '—' : 'X');
    away.form.push(second > first ? 'V' : second === first ? '—' : 'X');
    if (first > second) { home.points += 3; home.wins += 1; away.losses += 1; }
    else if (first < second) { away.points += 3; away.wins += 1; home.losses += 1; }
    else { home.points += 1; away.points += 1; home.draws += 1; away.draws += 1; }
  }));
  const orderedRows = Object.values(table).map((row) => ({ ...row, form: row.form.slice(-5), goalDifference: row.goalsFor - row.goalsAgainst }))
    .sort((a, b) => b.points - a.points || b.wins - a.wins || b.goalDifference - a.goalDifference || b.goalsFor - a.goalsFor || a.superligaPosition - b.superligaPosition);
  const allRows = orderedRows.map((row, index) => ({ ...row, position: index + 1 }));
  const groupRows = Object.fromEntries(Object.entries(groups || {}).filter(([, ids]) => Array.isArray(ids)).map(([groupId, ids]) => {
    const rows = orderedRows.filter((row) => ids.includes(row.uid)).map((row, index) => ({ ...row, position: index + 1 }));
    return [groupId, Object.fromEntries(rows.map((row) => [row.uid, row]))];
  }));
  return { all: Object.fromEntries(allRows.map((row) => [row.uid, row])), groups: groupRows };
}
function qualificationCapacity(groupSize) {
  if (groupSize <= 0) return { A: 0, B: 0, C: 0 };
  return {
    A: Math.min(2, groupSize),
    B: groupSize >= 5 ? 2 : groupSize >= 3 ? 1 : 0,
    C: groupSize >= 6 ? 2 : groupSize >= 4 ? 1 : 0,
  };
}
function calculateQualificationPlan(groupNames, groups, standings, overrides = {}) {
  return Object.fromEntries(groupNames.map(({ key }) => {
    const rows = Object.values(standings.groups?.[key] || {}).sort((a, b) => a.position - b.position);
    const slots = qualificationCapacity(groups[key]?.length || 0);
    const counts = { A: 0, B: 0, C: 0 };
    const qualified = rows.map((row) => {
      const position = Number(row.position);
      const autoSeriesId = position <= slots.A ? 'A' : position <= slots.A + slots.B ? 'B' : position <= slots.A + slots.B + slots.C ? 'C' : null;
      const hasOverride = Object.prototype.hasOwnProperty.call(overrides, row.uid);
      let seriesId = hasOverride ? overrides[row.uid] === 'none' ? null : overrides[row.uid] : autoSeriesId;
      if (!['A', 'B', 'C'].includes(seriesId) || counts[seriesId] >= slots[seriesId] || counts[seriesId] >= 2) seriesId = null;
      const potId = seriesId ? counts[seriesId] === 0 ? 'pot1' : 'pot2' : null;
      if (seriesId) counts[seriesId] += 1;
      return { ...row, groupKey: key, position, autoSeriesId, seriesId, potId };
    });
    return [key, qualified];
  }));
}
function makePositionMap(value) { const rows = Array.isArray(value) ? value : Object.entries(value || {}).map(([uid, row]) => ({ uid, ...(row || {}) })); return Object.fromEntries(rows.map((row, index) => [row.uid || row.playerId || row.userId || String(index), Number(row.position) || index + 1])); }
function calculateUserRoundScore(round, uid) {
  if (!round || !uid) return 0;
  let total = 0;
  let hasPrediction = false;
  asArray(round.matches).forEach((match) => {
    const result = match.finalResult;
    const prediction = match.predictions?.[uid];
    if (!result || !prediction || prediction.homeScore === '' || prediction.awayScore === '' || !Number.isFinite(Number(prediction.homeScore)) || !Number.isFinite(Number(prediction.awayScore))) return;
    hasPrediction = true;
    const standard = scorePrediction(result, prediction, prediction.isStarMatch === true);
    const wildcard = match.wildcardPredictions?.[uid];
    const wildcardScore = wildcard && wildcard.homeScore !== '' && wildcard.awayScore !== '' && Number.isFinite(Number(wildcard.homeScore)) && Number.isFinite(Number(wildcard.awayScore)) ? scorePrediction(result, wildcard, false) : null;
    total += wildcardScore === null ? standard : Math.max(standard, wildcardScore);
  });
  if (hasPrediction) total += calculateArtilheiroScore(round, uid);
  return total;
}
function scorePrediction(result, prediction, isStar) { const predictedHome = Number(prediction.homeScore); const predictedAway = Number(prediction.awayScore); const actualHome = Number(result.homeScore); const actualAway = Number(result.awayScore); let points = predictedHome === actualHome && predictedAway === actualAway ? 3 : Math.sign(predictedHome - predictedAway) === Math.sign(actualHome - actualAway) ? 1 : predictedHome === actualAway && predictedAway === actualHome ? -1 : 0; if (isStar) points *= 2; return points; }
function calculateArtilheiroScore(round, uid) {
  const choice = round.starPlayers?.[uid];
  const chosen = Array.isArray(choice?.players) ? choice.players : choice?.athleteId ? [{ id: choice.athleteId }] : [];
  if (!chosen.length) return 0;
  const captainId = String(choice.captainId || choice.athleteId || chosen[0]?.id || '');
  const metrics = chosen.map((player) => ({ id: String(player.id || player.athleteId || ''), ...goalMetrics(round.playerGoals?.[player.id || player.athleteId]) }));
  const totalGoals = metrics.reduce((sum, player) => sum + player.goals, 0);
  const captain = metrics.find((player) => player.id === captainId);
  const supportGoals = metrics.filter((player) => player.id !== captainId).reduce((sum, player) => sum + player.goals, 0);
  const strategy = choice.strategy || 'artilheiro';
  const captainPoints = !captain ? 0 : strategy === 'garcom' ? captain.goals + captain.assists : strategy === 'hatTrick' ? captain.goals >= 3 ? 8 + captain.goals - 3 : captain.goals : captain.goals * 2;
  const penalty = strategy === 'hatTrick' ? (totalGoals < 3 ? -3 : 0) : (totalGoals === 0 ? -1 : 0);
  return supportGoals + captainPoints + penalty;
}
function goalMetrics(value) { if (typeof value === 'number') return { goals: value, assists: 0 }; return { goals: Number(value?.count ?? value?.goals ?? value?.goalCount ?? 0), assists: Number(value?.assists ?? value?.assistsCount ?? value?.assistCount ?? 0) }; }
function calculateBracketScores(value, rounds) {
  const next = normalizeSeries(value);
  SERIES.forEach(({ id }) => PHASES.forEach(({ id: phaseId }) => {
    const phase = next[id].phases[phaseId];
    if (!phase) return;
    phase.matches = (phase.matches || []).map((match) => {
      const updated = { ...match };
      [['Ida', 'roundIdIda', 'player1Id', 'player2Id'], ['Volta', 'roundIdVolta', 'player1Id', 'player2Id'], ['Extra', 'roundIdExtra', 'player1Id', 'player2Id']].forEach(([suffix, roundField, firstPlayer, secondPlayer]) => {
        if (match[`scoreSource${suffix}`] === 'manual') return;
        const round = rounds.find((entry) => entry.id === match[roundField]);
        if (!round || ![1, 2].includes(Number(round.status))) return;
        updated[`score1${suffix}`] = String(calculateUserRoundScore(round, match[firstPlayer]));
        updated[`score2${suffix}`] = String(calculateUserRoundScore(round, match[secondPlayer]));
        updated[`scoreSource${suffix}`] = 'seasonRound';
        updated[`calculatedAt${suffix}`] = Date.now();
      });
      return updated;
    });
  }));
  return next;
}
function aggregate(match) { const played = ['score1Ida', 'score2Ida', 'score1Volta', 'score2Volta'].every((key) => match[key] !== '' && match[key] !== null && match[key] !== undefined && Number.isFinite(Number(match[key]))); if (!played) return { text: 'Aguardando placares', tied: false }; const first = Number(match.score1Ida) + Number(match.score1Volta); const second = Number(match.score2Ida) + Number(match.score2Volta); return { first, second, text: `${first} × ${second}`, tied: first === second }; }
function getMatchWinner(match, tieBreak, superligaPositions, standings) {
  if (!match?.player1Id || !match?.player2Id) return '';
  const score = aggregate(match);
  if (score.first === undefined) return '';
  if (score.first !== score.second) return score.first > score.second ? match.player1Id : match.player2Id;
  if (tieBreak === 'superligaPosition') {
    const first = Number(superligaPositions[match.player1Id]); const second = Number(superligaPositions[match.player2Id]);
    if (first && second && first !== second) return first < second ? match.player1Id : match.player2Id;
  }
  if (tieBreak === 'groupPosition') {
    const positionFor = (uid) => Object.values(standings?.groups || {}).flatMap((group) => Object.values(group || {})).find((row) => row.uid === uid)?.position;
    const first = Number(positionFor(match.player1Id)); const second = Number(positionFor(match.player2Id));
    if (first && second && first !== second) return first < second ? match.player1Id : match.player2Id;
  }
  if (tieBreak === 'extraMatch' && Number.isFinite(Number(match.score1Extra)) && Number.isFinite(Number(match.score2Extra)) && match.score1Extra !== '' && match.score2Extra !== '' && Number(match.score1Extra) !== Number(match.score2Extra)) return Number(match.score1Extra) > Number(match.score2Extra) ? match.player1Id : match.player2Id;
  return match.winnerId === match.player1Id || match.winnerId === match.player2Id ? match.winnerId : '';
}
function matchRoundIds(match, tieBreak) { const ids = [match.roundIdIda, match.roundIdVolta]; if (tieBreak === 'extraMatch' && aggregate(match).tied) ids.push(match.roundIdExtra); return ids.filter(Boolean); }
function shuffle(values) { const next = [...values]; for (let i = next.length - 1; i > 0; i -= 1) { const j = Math.floor(Math.random() * (i + 1)); [next[i], next[j]] = [next[j], next[i]]; } return next; }
function formatTimestamp(value) { return new Date(value).toLocaleString('pt-BR', { timeZone: 'America/Manaus', dateStyle: 'short', timeStyle: 'short' }); }
function normalizeSeasonStatus(value) { const status = String(value || '').toLowerCase().replace(/[ -]/g, '_'); return ({ active: 'em_andamento', open: 'em_andamento', draft: 'a_iniciar', complete: 'concluida', finished: 'concluida' })[status] || status; }
function seasonLabel(status) { return ({ a_iniciar: 'A Iniciar', em_andamento: 'Em Andamento', concluida: 'Concluída' })[normalizeSeasonStatus(status)] || 'sem status'; }

const styles = StyleSheet.create({
  root: { gap: 12, paddingTop: 10, paddingBottom: 28 }, flex: { flex: 1, minWidth: 0 }, loading: { minHeight: 180, alignItems: 'center', justifyContent: 'center', gap: 9 }, heading: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 7 }, title: { color: '#F6F8FC', fontSize: 24, fontWeight: '900' }, copy: { color: '#B7C9DD', fontSize: 11, lineHeight: 16, marginTop: 4 }, copyMuted: { color: '#9FB5CB', fontSize: 9, lineHeight: 14 }, statusPill: { paddingHorizontal: 9, paddingVertical: 7, borderRadius: 8, backgroundColor: '#17392F' }, statusPillText: { color: '#D7F7B9', fontSize: 8, fontWeight: '900' },
  sectionTabs: { flexDirection: 'row', flexWrap: 'wrap', gap: 5, padding: 4, borderRadius: 10, backgroundColor: '#091F3B' }, sectionTab: { minHeight: 32, paddingHorizontal: 8, alignItems: 'center', justifyContent: 'center', borderRadius: 7 }, sectionTabSelected: { backgroundColor: '#B9F276' }, sectionTabText: { color: '#AFC5DD', fontSize: 8, fontWeight: '800' }, sectionTabTextSelected: { color: '#092447' },
  panel: { padding: 13, borderRadius: 14, borderWidth: 1, borderColor: '#29496B', backgroundColor: '#0C2547' }, panelNested: { marginTop: 8, padding: 11, backgroundColor: '#102844' }, panelTitle: { color: '#F0F5FA', fontSize: 13, fontWeight: '900' }, panelDetail: { color: '#91A9C7', fontSize: 9, lineHeight: 14, marginTop: 4 }, panelBody: { gap: 9, marginTop: 12 }, metrics: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 }, metric: { flexGrow: 1, minWidth: '22%', padding: 10, borderRadius: 10, borderWidth: 1, borderColor: '#29496B', backgroundColor: '#0C2547' }, metricValue: { color: '#B9F276', fontSize: 17, fontWeight: '900' }, metricLabel: { color: '#AFC5DD', fontSize: 8, marginTop: 3 },
  field: { flex: 1, minWidth: 95 }, fieldCompact: { minWidth: 75, maxWidth: 150 }, fieldLabel: { color: '#9FB5CB', fontSize: 8, letterSpacing: .55, fontWeight: '900', marginBottom: 5 }, input: { minHeight: 39, paddingHorizontal: 9, color: '#F2F6FA', borderRadius: 8, borderWidth: 1, borderColor: '#3A5874', backgroundColor: '#0A1F3A', fontSize: 11 }, fieldRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 8 }, inlineHint: { flex: 1, color: '#9FB5CB', fontSize: 9, lineHeight: 14, paddingBottom: 9 },
  choiceRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 }, choice: { minHeight: 32, paddingHorizontal: 9, justifyContent: 'center', borderRadius: 8, borderWidth: 1, borderColor: '#36536F', backgroundColor: '#102844' }, choiceSelected: { borderColor: '#55754D', backgroundColor: '#15372F' }, choiceCompact: { maxWidth: 150, minHeight: 29, paddingHorizontal: 7 }, choiceText: { color: '#AFC2D5', fontSize: 8, fontWeight: '800' }, choiceTextSelected: { color: '#D7EFC2' }, subTabs: { flexDirection: 'row', gap: 6, marginBottom: 5 }, subheading: { color: '#C4D3E2', fontSize: 9, letterSpacing: .35, fontWeight: '900', marginTop: 5 },
  ruleText: { color: '#D3DFEC', fontSize: 10, lineHeight: 15 }, ruleRow: { minHeight: 34, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, borderTopWidth: 1, borderTopColor: 'rgba(153,182,211,.12)' }, ruleLabel: { color: '#C4D3E2', fontSize: 9, fontWeight: '800' }, ruleValue: { flex: 1, color: '#EAF1F9', fontSize: 9, textAlign: 'right' }, playerList: { maxHeight: 340, flexGrow: 0 }, playerLine: { minHeight: 43, flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 5, borderTopWidth: 1, borderTopColor: 'rgba(153,182,211,.12)' }, mutedLine: { opacity: .5 }, crest: { width: 27, height: 29 }, playerName: { color: '#EAF1F9', fontSize: 10, fontWeight: '800' }, drawInfo: { color: '#91A9C7', fontSize: 8, lineHeight: 13 },
  drawIdle: { minHeight: 70, padding: 11, flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 10, borderWidth: 1, borderColor: '#36536F', backgroundColor: '#102844' }, drawIdleTitle: { color: '#EAF1F9', fontSize: 10, fontWeight: '900' }, drawIdleCopy: { color: '#AFC2D5', fontSize: 8, lineHeight: 13, marginTop: 3 }, drawCount: { fontSize: 10, fontWeight: '900' }, drawCountReady: { color: '#B9F276' }, drawCountPending: { color: '#FFD987' }, drawRule: { color: '#AEC2D6', fontSize: 9, lineHeight: 14 }, drawState: { color: '#C6D8E9', fontSize: 9, fontWeight: '800' }, drawSpotlight: { minHeight: 68, padding: 11, flexDirection: 'row', alignItems: 'center', gap: 11, borderRadius: 11, borderWidth: 1, borderColor: '#67854C', backgroundColor: '#17372F' }, drawSpotlightCrest: { width: 40, height: 42 }, drawSpotlightEyebrow: { color: '#C4DFB0', fontSize: 7, fontWeight: '900', letterSpacing: .7 }, drawSpotlightName: { color: '#F2F7EB', fontSize: 15, fontWeight: '900', marginTop: 2 }, drawSpotlightGroup: { color: '#C6E7A5', fontSize: 9, fontWeight: '800', marginTop: 2 }, drawBoard: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: 8 }, drawGroup: { width: '48%', minWidth: 145, paddingHorizontal: 9, paddingVertical: 8, borderRadius: 10, borderWidth: 1, borderColor: '#29496B', backgroundColor: '#091F3B' }, drawGroupHeading: { minHeight: 27, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6, borderBottomWidth: 1, borderColor: 'rgba(153,182,211,.16)', marginBottom: 3 }, drawGroupTitle: { color: '#D7F3B7', fontSize: 10, fontWeight: '900' }, drawGroupCount: { color: '#90A8BF', fontSize: 7, fontWeight: '800' }, drawPlayerRow: { minHeight: 27, flexDirection: 'row', alignItems: 'center', gap: 7, borderBottomWidth: 1, borderColor: 'rgba(153,182,211,.08)' }, drawPlayerLatest: { backgroundColor: 'rgba(185,242,118,.13)', borderRadius: 5, paddingHorizontal: 4 }, drawPlayerPending: { opacity: .54 }, drawPosition: { width: 20, color: '#93AAC0', fontSize: 8, fontWeight: '900', fontVariant: ['tabular-nums'] }, drawPlayerName: { flex: 1, color: '#EAF1F9', fontSize: 8, fontWeight: '800' }, drawPlayerNameLatest: { color: '#D9F5B5' }, drawWaiting: { flex: 1, color: '#8199B1', fontSize: 8, fontStyle: 'italic' },
  roundNavigator: { minHeight: 58, paddingHorizontal: 7, flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 10, borderWidth: 1, borderColor: '#36536F', backgroundColor: '#091F3B' }, roundNavButton: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center', borderRadius: 9, backgroundColor: '#183653' }, roundNavTitle: { color: '#F0F5FA', fontSize: 12, fontWeight: '900', textAlign: 'center' }, roundNavDetail: { color: '#AFC2D5', fontSize: 8, textAlign: 'center', marginTop: 3 }, sourceRoundInfo: { padding: 10, flexDirection: 'row', alignItems: 'flex-start', gap: 8, borderRadius: 9, borderWidth: 1, borderColor: '#36536F', backgroundColor: '#091F3B' }, sourceRoundLabel: { color: '#9FB5CB', fontSize: 7, fontWeight: '900', letterSpacing: .5 }, sourceRoundName: { color: '#EAF1F9', fontSize: 11, fontWeight: '900', marginTop: 3, marginBottom: 2 }, standingHeader: { minHeight: 25, flexDirection: 'row', alignItems: 'center', gap: 5, borderBottomWidth: 1, borderColor: 'rgba(153,182,211,.2)' }, standingCrestSpacer: { width: 24 }, formHeader: { width: 70, color: '#9FB5CB', fontSize: 7, fontWeight: '900', textAlign: 'center' }, formMarks: { width: 70, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 2 }, formMark: { width: 12, color: '#60758A', fontSize: 9, fontWeight: '900', textAlign: 'center' }, formWin: { color: '#70D99A' }, formDraw: { color: '#A9B4C1' }, formLoss: { color: '#F27C78' }, statHeader: { width: 31, color: '#9FB5CB', fontSize: 7, fontWeight: '900', textAlign: 'right' }, pointsHeader: { color: '#F4F8FF', fontSize: 8 }, qualificationGroup: { gap: 7, paddingTop: 9, borderTopWidth: 1, borderColor: 'rgba(153,182,211,.12)' }, qualificationHeading: { minHeight: 27, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, qualificationEntry: { gap: 5, paddingTop: 6, paddingBottom: 5, borderTopWidth: 1, borderColor: 'rgba(153,182,211,.08)' }, qualificationEntryTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }, qualificationPlayer: { flex: 1, color: '#EAF1F9', fontSize: 9, fontWeight: '800' }, qualificationDestination: { color: '#B9F276', fontSize: 8, fontWeight: '900' }, qualificationUnassigned: { color: '#9FB5CB' }, qualificationOptions: { flexDirection: 'row', flexWrap: 'wrap', gap: 4 }, qualificationChoice: { minWidth: 34, minHeight: 25, paddingHorizontal: 6, alignItems: 'center', justifyContent: 'center', borderRadius: 7, borderWidth: 1, borderColor: '#36536F', backgroundColor: '#102844' }, qualificationChoiceSelected: { borderColor: '#6F9059', backgroundColor: '#1A3B32' }, qualificationChoiceText: { color: '#AFC2D5', fontSize: 7, fontWeight: '900' }, qualificationChoiceTextSelected: { color: '#D7F3B7' },
  rosterPlayerRow: { minHeight: 37, flexDirection: 'row', alignItems: 'center', gap: 7, borderTopWidth: 1, borderColor: 'rgba(153,182,211,.1)' }, rosterPlayerName: { flex: 1, color: '#EAF1F9', fontSize: 10, fontWeight: '900' }, scheduleBoard: { gap: 9 }, scheduleRound: { padding: 10, borderRadius: 11, borderWidth: 1, borderColor: '#29496B', backgroundColor: '#091F3B', gap: 5 }, scheduleRoundHeading: { minHeight: 30, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderBottomWidth: 1, borderColor: 'rgba(153,182,211,.16)', marginBottom: 2 }, scheduleMatch: { minHeight: 65, paddingHorizontal: 8, paddingVertical: 6, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-around', gap: 6, borderRadius: 8, borderBottomWidth: 1, borderColor: 'rgba(153,182,211,.08)' }, scheduleMatchLatest: { backgroundColor: 'rgba(185,242,118,.12)', borderColor: '#67854C' }, scheduleMatchPending: { opacity: .48 }, scheduleSide: { flex: 1, minWidth: 0, alignItems: 'center', gap: 3 }, schedulePlayer: { color: '#F0F5FA', textAlign: 'center', fontSize: 10, lineHeight: 13, fontWeight: '900' }, scheduleWaiting: { flex: 1, color: '#8199B1', fontSize: 8, fontStyle: 'italic', textAlign: 'center' }, scheduleBye: { paddingHorizontal: 7, paddingVertical: 5, color: '#AFC2D5', fontSize: 8, fontStyle: 'italic' }, fixtureParticipants: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-around', gap: 8 }, fixtureSide: { flex: 1, minHeight: 64, alignItems: 'center', justifyContent: 'center', gap: 4 }, fixtureRole: { color: '#9FB5CB', fontSize: 7, fontWeight: '900', letterSpacing: .6 }, fixtureName: { color: '#F0F5FA', textAlign: 'center', fontSize: 11, fontWeight: '900' }, fixtureVersus: { color: '#B9F276', fontSize: 16, fontWeight: '900' },
  actionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 }, action: { minHeight: 37, paddingHorizontal: 10, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, borderRadius: 8, backgroundColor: '#B9F276' }, actionSecondary: { backgroundColor: '#183653', borderWidth: 1, borderColor: '#36536F' }, actionText: { color: '#092447', fontSize: 8, fontWeight: '900' }, actionTextSecondary: { color: '#D1DEEB' }, success: { color: '#B9F276', fontSize: 9, lineHeight: 14 },
  matchRow: { padding: 9, borderRadius: 9, borderWidth: 1, borderColor: '#314E69', backgroundColor: '#102844', gap: 6 }, matchHead: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 }, scoreInputs: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12, paddingVertical: 3 }, scoreField: { flex: 1, maxWidth: 125, minWidth: 70 }, scoreFieldLabel: { textAlign: 'center', marginBottom: 3 }, pointsScoreInput: { minHeight: 48, textAlign: 'center', fontSize: 22, fontWeight: '900', color: '#B9F276', borderColor: '#55754D', backgroundColor: '#0B2A2B' }, vs: { color: '#D7EFC2', fontSize: 18, fontWeight: '900', paddingBottom: 0 }, standingRow: { minHeight: 35, flexDirection: 'row', alignItems: 'center', gap: 5, borderTopWidth: 1, borderTopColor: 'rgba(153,182,211,.1)' }, rank: { width: 20, color: '#B9F276', fontSize: 9, fontWeight: '900', textAlign: 'center' }, flexText: { flex: 1, minWidth: 0, color: '#DDE8F4', fontSize: 9 }, stat: { width: 31, color: '#B8CADD', fontSize: 8, textAlign: 'right', fontVariant: ['tabular-nums'] }, pointsStat: { color: '#F4F8FF', fontSize: 10, fontWeight: '900' },
  assignmentRow: { minHeight: 38, flexDirection: 'row', alignItems: 'center', gap: 6, borderTopWidth: 1, borderTopColor: 'rgba(153,182,211,.1)' }, miniChoices: { flexDirection: 'row', gap: 4 }, miniChoice: { width: 25, height: 25, alignItems: 'center', justifyContent: 'center', borderRadius: 7, borderWidth: 1, borderColor: '#36536F' }, miniChoiceSelected: { backgroundColor: '#15372F', borderColor: '#55754D' }, miniChoiceText: { color: '#AFC2D5', fontSize: 8, fontWeight: '900' }, miniChoiceTextSelected: { color: '#D7EFC2' }, chips: { gap: 5, paddingVertical: 4 }, bracketMatch: { gap: 7, padding: 10, borderRadius: 9, borderWidth: 1, borderColor: '#314E69', backgroundColor: '#102844' }, legsRow: { flexDirection: 'row', gap: 8 }, leg: { flex: 1 }, scoreInput: { flex: 1, minHeight: 38, minWidth: 40, paddingHorizontal: 7, textAlign: 'center', color: '#F2F6FA', borderRadius: 8, borderWidth: 1, borderColor: '#3A5874', backgroundColor: '#0A1F3A', fontSize: 11 }, aggregate: { color: '#B9F276', fontSize: 9, fontWeight: '900' },
  gateNote: { padding: 10, color: '#FFD987', fontSize: 9, lineHeight: 14, borderRadius: 9, backgroundColor: '#382F28' }, hint: { color: '#91A9C7', fontSize: 8, lineHeight: 13 }, notice: { padding: 11, flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 9, backgroundColor: '#102844' }, noticeText: { flex: 1, color: '#FFD987', fontSize: 9, lineHeight: 14 }, message: { color: '#B9F276', fontSize: 9, lineHeight: 14 }, error: { color: '#FFB5A9' }, empty: { minHeight: 62, alignItems: 'center', justifyContent: 'center', padding: 12, borderRadius: 9, backgroundColor: '#102844' },
  saveButton: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, borderRadius: 10, backgroundColor: '#B9F276' }, saveText: { color: '#092447', fontSize: 10, fontWeight: '900' }, resetButton: { minHeight: 42, marginTop: 7, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, borderRadius: 10, borderWidth: 1, borderColor: '#8D514F', backgroundColor: '#2B2832' }, resetButtonText: { color: '#FFAAA0', fontSize: 10, fontWeight: '900' }, disabled: { opacity: .5 },
});
