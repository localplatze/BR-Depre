import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Image, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { MaterialDesignIcons } from '@react-native-vector-icons/material-design-icons';
import { auth, onAuthStateChanged } from '../services/firebaseAuth';
import { database, equalTo, get, onValue, orderByChild, query, ref, update } from '../services/firebaseDatabase';
import { calculateArtilheiroBreakdown, calculateUserRoundScore } from '../utils/restaUm';

const STADIUM = require('../../assets/brand/stadium-night.jpg');
const ESPN = 'https://site.api.espn.com/apis/site/v2/sports/soccer';
const EMPTY_SCORE = Object.freeze({ home: '', away: '' });
const STRATEGIES = [
  { id: 'artilheiro', name: 'Artilheiro', detail: 'Cada gol do capitão vale 2 pontos.', icon: 'bullseye' },
  { id: 'garcom', name: 'Garçom', detail: 'Gol e assistência do capitão valem 1 ponto.', icon: 'shoe-cleat' },
  { id: 'hatTrick', name: 'Hat-trick', detail: '3 gols do capitão valem 8. Trio abaixo de 3 gols: −3.', icon: 'fire' },
];

export default function PalpitesScreen() {
  const router = useRouter();
  const [uid, setUid] = useState(null);
  const [round, setRound] = useState(null);
  const [supercopa, setSupercopa] = useState(null);
  const [seasonStatus, setSeasonStatus] = useState(null);
  const [teams, setTeams] = useState({});
  const [users, setUsers] = useState({});
  const [memberships, setMemberships] = useState({});
  const [membershipsLoaded, setMembershipsLoaded] = useState(false);
  const [loading, setLoading] = useState(true);
  const [now, setNow] = useState(0);
  const [draft, setDraft] = useState({});
  const [wildDraft, setWildDraft] = useState({});
  const [starMatch, setStarMatch] = useState(null);
  const [wildMatch, setWildMatch] = useState(null);
  const [selectedAthletes, setSelectedAthletes] = useState([]);
  const [selectedTeams, setSelectedTeams] = useState([]);
  const [captainId, setCaptainId] = useState('');
  const [strategy, setStrategy] = useState('artilheiro');
  const [saving, setSaving] = useState(false);
  const [predictionsMatch, setPredictionsMatch] = useState(null);
  const [statusTableOpen, setStatusTableOpen] = useState(false);
  const [savedMessage, setSavedMessage] = useState('');
  const initializedRound = useRef('');
  const nowRef = useRef(now);

  useEffect(() => {
    const tick = () => { const timestamp = Date.now(); nowRef.current = timestamp; setNow(timestamp); };
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    let stops = [];
    const stopAuth = onAuthStateChanged(auth, (user) => {
      stops.forEach((stop) => stop());
      stops = [];
      if (!user) { router.replace('/entrar'); return; }
      setUid(user.uid);
      setLoading(true);
      stops.push(onValue(ref(database, 'seasons/2027/status'), (snap) => setSeasonStatus(snap.val()), () => {}));
      stops.push(onValue(ref(database, 'tournaments/supercopa/2027'), (snap) => setSupercopa(snap.val() || {}), () => setSupercopa(null)));
      stops.push(onValue(query(ref(database, 'seasons/2027/rounds'), orderByChild('status'), equalTo(1)), (snap) => {
        const active = Object.entries(snap.val() || {}).map(([key, value]) => ({ ...value, key }))
          .sort((a, b) => toManausTimestamp(b.finishTimestamp) - toManausTimestamp(a.finishTimestamp))[0] || null;
        setRound(active);
        setNow(Date.now());
        const activeKey = active?.key || '';
        if (initializedRound.current !== activeKey && active) {
          initializedRound.current = activeKey;
          const activeMatches = toArray(active.matches);
          const star = active.starPlayers?.[user.uid] || {};
          const savedPlayers = Array.isArray(star.players) ? star.players : (star.athleteId ? [{ id: String(star.athleteId), name: star.athleteName, teamId: star.teamId, teamName: star.teamName }] : []);
          const legacyWildcard = activeMatches.findIndex((match) => match?.wildcardPredictions?.[user.uid]);
          setDraft(Object.fromEntries(activeMatches.map((match, index) => {
            const prediction = match?.predictions?.[user.uid] || {};
            return [index, { home: asInput(prediction.homeScore), away: asInput(prediction.awayScore) }];
          })));
          setWildDraft(Object.fromEntries(activeMatches.map((match, index) => [index, match?.wildcardPredictions?.[user.uid] || null])));
          const savedStarIndex = activeMatches.findIndex((match) => match?.predictions?.[user.uid]?.isStarMatch === true);
          setStarMatch(savedStarIndex >= 0 ? savedStarIndex : null);
          setWildMatch(legacyWildcard >= 0 ? legacyWildcard : null);
          const savedSlots = savedPlayers.slice(0, 3).map((player) => player ? {
            ...player,
            id: String(player.id || player.athleteId || ''),
            name: player.name || player.athleteName || star.athleteName || 'Jogador',
            position: player.position || '', jersey: player.jersey || '', headshot: player.headshot || '',
            teamId: player.teamId || star.teamId || '', teamName: player.teamName || star.teamName || '',
          } : null);
          const seenAthletes = new Set();
          const uniqueSlots = savedSlots.map((player) => {
            if (!player?.id || seenAthletes.has(player.id)) return null;
            seenAthletes.add(player.id);
            return player;
          });
          setSelectedAthletes(uniqueSlots);
          setSelectedTeams(uniqueSlots.map((player) => player?.teamId || ''));
          setCaptainId(String(star.captainId || star.athleteId || savedPlayers[0]?.id || ''));
          setStrategy(star.strategy || 'artilheiro');
        } else if (!active && initializedRound.current) {
          initializedRound.current = '';
          setDraft({}); setWildDraft({}); setStarMatch(null); setWildMatch(null); setSelectedAthletes([]); setSelectedTeams([]); setCaptainId('');
        }
        setLoading(false);
      }, () => { setRound(null); setLoading(false); }));
      stops.push(onValue(ref(database, 'teams'), (snap) => setTeams(snap.val() || {})));
      stops.push(onValue(ref(database, 'users'), (snap) => setUsers(snap.val() || {})));
      stops.push(onValue(ref(database, 'seasons/2027/members'), (snap) => { setMemberships(snap.val() || {}); setMembershipsLoaded(true); }, () => setMembershipsLoaded(true)));
    });
    return () => { stopAuth(); stops.forEach((stop) => stop()); };
  }, [router]);

  const currentRound = normalizeSeasonStatus(seasonStatus) === 'em_andamento' ? round : null;
  const seasonStatusLabel = readableSeasonStatus(seasonStatus);
  const matches = useMemo(() => toArray(currentRound?.matches), [currentRound]);
  const playerRows = useMemo(() => Object.entries(users)
    .filter(([playerId]) => memberships[playerId]?.eligible === true)
    .map(([playerId, profile]) => ({ playerId, profile: profile || {}, name: profile?.name || profile?.customTeamName || 'Jogador' }))
    .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')), [users, memberships]);
  const validMatchCount = matches.filter(Boolean).length;
  const deadlines = useMemo(() => matches.map((match) => getMatchDeadline(match, currentRound)), [matches, currentRound]);
  const startAt = useMemo(() => {
    const valid = deadlines.filter(Boolean);
    return valid.length ? Math.min(...valid) : toManausTimestamp(currentRound?.finishTimestamp);
  }, [deadlines, currentRound]);
  const started = Boolean(startAt && now >= startAt);
  const supercopaDuel = useMemo(() => findSupercopaDuel(supercopa, currentRound?.key, uid), [supercopa, currentRound?.key, uid]);
  const editableCount = matches.filter((match) => !isLocked(match, currentRound, now)).length;
  const nextDeadline = deadlines.filter((deadline, index) => deadline > now && !hasResult(matches[index])).sort((a, b) => a - b)[0];
  const roundNumber = getRoundNumber(currentRound);
  const roundLabel = currentRound ? cleanRoundName(currentRound.name || currentRound.label) || (roundNumber ? `Rodada ${roundNumber}` : 'Rodada atual') : '';
  const roundPoints = currentRound && uid ? calculateUserRoundScore(currentRound, uid, { includeLive: true }) : 0;
  const finishedMatches = matches.filter(hasResult).length;
  const setScore = useCallback((index, side, value) => setDraft((previous) => ({
    ...previous,
    [index]: { ...(previous[index] || { home: '', away: '' }), [side]: value.replace(/[^0-9]/g, '').slice(0, 2) },
  })), []);
  const setWildcardScore = useCallback((index, side, value) => setWildDraft((previous) => ({
    ...previous,
    [index]: { ...(previous[index] || { homeScore: '', awayScore: '' }), [side]: value.replace(/[^0-9]/g, '').slice(0, 2) },
  })), []);
  const toggleStar = useCallback((index) => {
    if (started || isLocked(matches[index], currentRound, nowRef.current)) return;
    const next = starMatch === index ? null : index;
    setStarMatch(next);
    if (next !== null && wildMatch === next) setWildMatch(null);
  }, [started, matches, currentRound, starMatch, wildMatch]);
  const toggleWildcard = useCallback((index) => {
    if (started || isLocked(matches[index], currentRound, nowRef.current)) return;
    const next = wildMatch === index ? null : index;
    setWildMatch(next);
    if (next !== null && starMatch === next) setStarMatch(null);
  }, [started, matches, currentRound, wildMatch, starMatch]);

  const chooseTeamForSlot = (slot, teamId) => {
    if (selectedTeams[slot] === teamId) return;
    const replacedPlayer = selectedAthletes[slot];
    setSelectedTeams((previous) => Array.from({ length: 3 }, (_, index) => index === slot ? teamId : previous[index] || ''));
    setSelectedAthletes((previous) => Array.from({ length: 3 }, (_, index) => index === slot ? null : previous[index] || null));
    if (replacedPlayer && captainId === replacedPlayer.id) setCaptainId('');
  };

  const assignAthlete = (slot, athlete, makeCaptain, team) => {
    if (selectedAthletes.some((player, index) => player?.id === athlete.id && index !== slot)) {
      Alert.alert('Jogador já escolhido', 'Cada jogador pode ocupar apenas uma posição do trio.');
      return;
    }
    const replacedPlayer = selectedAthletes[slot];
    setSelectedAthletes((previous) => Array.from({ length: 3 }, (_, index) => index === slot
      ? { ...athlete, teamId: team.id, teamName: team.name }
      : previous[index] || null));
    if (makeCaptain) setCaptainId(athlete.id);
    else if (captainId === replacedPlayer?.id) setCaptainId('');
  };

  const save = useCallback(async () => {
    if (!uid || !currentRound?.key || Number(currentRound.status) !== 1 || saving) return;
    const pickedAthletes = selectedAthletes.filter(Boolean);
    if (!started && pickedAthletes.length > 0 && pickedAthletes.length !== 3) {
      Alert.alert('Complete o trio', 'Escolha um jogador para cada posição do Time da Rodada.'); return;
    }
    if (!started && new Set(pickedAthletes.map((player) => player.id)).size !== pickedAthletes.length) {
      Alert.alert('Revise o trio', 'Cada jogador só pode ser escolhido uma vez.'); return;
    }
    if (!started && pickedAthletes.length === 3 && !pickedAthletes.some((player) => player.id === captainId)) {
      Alert.alert('Defina o capitão', 'Escolha um dos três jogadores como capitão.'); return;
    }
    if (!started && wildMatch !== null && (!wildDraft[wildMatch] || wildDraft[wildMatch].homeScore === '' || wildDraft[wildMatch].awayScore === '')) {
      Alert.alert('Complete o coringa', 'Informe o segundo placar antes de salvar.'); return;
    }
    if (!started && wildMatch !== null && wildMatch === starMatch) {
      Alert.alert('Escolha jogos diferentes', 'Estrela e Coringa precisam ser partidas diferentes.'); return;
    }
    setSaving(true);
    setSavedMessage('');
    const updates = {};
    matches.forEach((match, index) => {
      if (isLocked(match, currentRound, Date.now())) return;
      const value = draft[index] || {};
      if (value.home !== '' && value.away !== '') {
        updates[`/seasons/2027/rounds/${currentRound.key}/matches/${index}/predictions/${uid}`] = {
          homeScore: Number(value.home), awayScore: Number(value.away), isStarMatch: starMatch === index,
          updatedAt: Date.now(),
        };
      } else if (match?.predictions?.[uid]) {
        updates[`/seasons/2027/rounds/${currentRound.key}/matches/${index}/predictions/${uid}`] = null;
      }
      const wildcard = wildDraft[index];
      if (wildMatch === index && wildcard?.homeScore !== undefined && wildcard?.awayScore !== undefined) {
        updates[`/seasons/2027/rounds/${currentRound.key}/matches/${index}/wildcardPredictions/${uid}`] = {
          homeScore: Number(wildcard.homeScore), awayScore: Number(wildcard.awayScore), updatedAt: Date.now(),
        };
      } else if (wildMatch !== index && match?.wildcardPredictions?.[uid]) {
        updates[`/seasons/2027/rounds/${currentRound.key}/matches/${index}/wildcardPredictions/${uid}`] = null;
      }
    });
    if (!started && pickedAthletes.length === 3 && captainId) {
      const players = pickedAthletes.map((athlete) => ({
        id: athlete.id, name: athlete.name, position: athlete.position || '', jersey: athlete.jersey || '', headshot: athlete.headshot || '', teamId: athlete.teamId || '', teamName: athlete.teamName || '',
      }));
      const captain = players.find((player) => player.id === captainId);
      const captainTeam = captain || {};
      updates[`/seasons/2027/rounds/${currentRound.key}/starPlayers/${uid}`] = {
        players, captainId, captainName: captain?.name || '', strategy,
        // Legacy fields remain available to the current web screen.
        athleteId: captainId, athleteName: captain?.name || '', teamId: captainTeam.teamId || '', teamName: captainTeam.teamName || '', updatedAt: Date.now(),
      };
    } else if (!started && pickedAthletes.length === 0 && currentRound.starPlayers?.[uid]) {
      updates[`/seasons/2027/rounds/${currentRound.key}/starPlayers/${uid}`] = null;
    }
    try {
      const latestRound = await get(ref(database, `/seasons/2027/rounds/${currentRound.key}/status`));
      if (!latestRound.exists() || Number(latestRound.val()) !== 1) {
        Alert.alert('Rodada encerrada', 'Os palpites foram bloqueados e não podem mais ser salvos.');
        return;
      }
      if (Object.keys(updates).length) await update(ref(database), updates);
      setSavedMessage('Salvo na rodada. Boa sorte!');
      setTimeout(() => setSavedMessage(''), 3200);
    } catch {
      Alert.alert('Não foi possível salvar', 'Confira sua conexão e tente de novo. Seus campos continuam preenchidos.');
    } finally { setSaving(false); }
  }, [uid, currentRound, saving, started, selectedAthletes, captainId, matches, draft, starMatch, wildMatch, wildDraft, strategy]);

  const eligibleTeams = useMemo(() => getRoundTeams(matches, teams), [matches, teams]);
  const unsaved = Object.values(draft).some((score) => score?.home !== '' && score?.away !== '') || selectedAthletes.some(Boolean) || wildMatch !== null || starMatch !== null;

  if (loading) return <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}><View style={styles.loading}><ActivityIndicator size="large" color="#B6F477" /><Text style={styles.loadingText}>Buscando a rodada...</Text></View></SafeAreaView>;

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
      <Image source={STADIUM} resizeMode="cover" style={StyleSheet.absoluteFill} />
      <LinearGradient colors={['rgba(3,13,32,.72)', '#071735', '#071735']} locations={[0, .35, 1]} style={StyleSheet.absoluteFill} />
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          <View style={styles.topbar}>
            <Pressable accessibilityRole="button" accessibilityLabel="Voltar para início" onPress={() => router.canGoBack() ? router.back() : router.replace('/')} style={styles.backButton}><MaterialDesignIcons name="arrow-left" size={20} color="#E7F0FA" /></Pressable>
            <View style={styles.topTitle}><Text style={styles.kicker}>BRASILEIRÃO DA DEPRESSÃO</Text><Text style={styles.title}>PALPITES</Text></View>
            <View style={styles.roundStamp}><Text style={styles.roundStampLabel}>RODADA</Text><Text style={[styles.roundStampValue, !roundNumber && styles.roundStampActive]}>{roundNumber || '—'}</Text></View>
          </View>
          <View style={styles.seasonStatusBar}><Text style={styles.seasonStatusLabel}>TEMPORADA 2027</Text><Text style={styles.seasonStatusValue}>{seasonStatusLabel}</Text></View>

          {!currentRound ? <View style={styles.empty}><MaterialDesignIcons name="calendar-blank-outline" size={38} color="#A6ED6A" /><Text style={styles.emptyTitle}>{normalizeSeasonStatus(seasonStatus) === 'em_andamento' ? 'Nenhuma rodada ativa' : `Temporada ${seasonStatusLabel}`}</Text><Text style={styles.emptyCopy}>{normalizeSeasonStatus(seasonStatus) === 'em_andamento' ? 'Assim que uma rodada for colocada em andamento, os jogos aparecem aqui para você palpitar.' : 'Os palpites ficam disponíveis quando a temporada estiver em andamento e houver uma rodada ativa.'}</Text><Pressable onPress={() => router.replace('/')} style={styles.secondaryButton}><Text style={styles.secondaryButtonText}>VOLTAR AO INÍCIO</Text></Pressable></View> : <>
            <View accessibilityLabel={`Sua pontuação na rodada: ${roundPoints} pontos`} style={styles.roundPointsBar}>
              <View style={styles.roundPointsIcon}><MaterialDesignIcons name="chart-box-outline" size={20} color="#B9F276" /></View>
              <View style={styles.roundPointsCopy}><Text style={styles.roundPointsLabel}>SUA PONTUAÇÃO NA RODADA</Text><Text style={styles.roundPointsDetail}>{finishedMatches ? `${finishedMatches} de ${validMatchCount} jogos apurados` : 'Aguardando os primeiros resultados'}</Text></View>
              <Text style={[styles.roundPointsValue, roundPoints < 0 && styles.roundPointsNegative]}>{roundPoints > 0 ? '+' : ''}{roundPoints}<Text style={styles.roundPointsUnit}> pts</Text></Text>
            </View>
            <View style={[styles.clockPanel, started && styles.clockPanelLive]}>
              <View style={styles.clockCopy}><View style={styles.liveDot} /><Text style={styles.clockStatus}>{started ? 'RODADA EM ANDAMENTO' : nextDeadline ? 'PALPITES ABERTOS' : 'PRAZO ENCERRADO'}</Text><Text style={styles.clockRound}>{roundLabel}</Text></View>
              <View style={styles.clockDivider} />
              <View style={styles.clockTimeWrap}><Text style={styles.clockHint}>{started ? nextDeadline ? 'PRÓXIMO JOGO FECHA EM' : 'TODOS OS PRAZOS FECHADOS' : nextDeadline ? 'PRIMEIRO JOGO COMEÇA EM' : 'SEM PRAZO ATIVO'}</Text><Text style={styles.clockTime}>{nextDeadline ? formatCountdown(nextDeadline - now) : started ? 'FECHADO' : '—'}</Text></View>
            </View>
            {started && nextDeadline && <Text style={styles.liveDeadlineNote}>A rodada já começou. Os jogos que ainda não iniciaram continuam recebendo palpites até o horário de cada partida.</Text>}
            {supercopaDuel && <SupercopaConfrontationCard duel={supercopaDuel} round={currentRound} matches={matches} teams={teams} users={users} started={started} />}

            <View style={styles.roundSectionHead}><View style={styles.roundSectionCopy}><Text style={styles.sectionTitle}>A RODADA</Text><Text style={styles.sectionSub}>{validMatchCount} jogos · cada partida fecha no próprio horário · só tempo regulamentar</Text></View><Pressable accessibilityRole="button" accessibilityLabel="Abrir palpites da turma" onPress={() => setStatusTableOpen(true)} style={({ pressed }) => [styles.statusTableTrigger, pressed && styles.pressed]}><MaterialDesignIcons name="table-eye" size={17} color="#D9F3B0" /><Text style={styles.statusTableTriggerText}>PALPITES</Text></Pressable></View>
            {matches.map((match, index) => match ? <MatchCard key={`${currentRound.key}-${index}`} index={index} match={match} teams={teams} round={currentRound} locked={isLocked(match, currentRound, now)} uid={uid} draft={draft[index] || EMPTY_SCORE} wildDraft={wildDraft[index]} isStar={starMatch === index} isWildcard={wildMatch === index} roundStarted={started}
              onScore={setScore} onStar={toggleStar} onWildcard={toggleWildcard} onWildcardScore={setWildcardScore} onView={setPredictionsMatch} /> : null)}

            <View style={styles.sectionHeader}><View><Text style={styles.sectionTitle}>SUAS ESCOLHAS ESPECIAIS</Text><Text style={styles.sectionSub}>Estrela dobra a pontuação; no Coringa vale seu melhor placar.</Text></View><MaterialDesignIcons name="star-four-points-outline" size={23} color="#FFD875" /></View>
            <View style={styles.specialChoices}>
              {starMatch !== null && starMatch >= 0 && matches[starMatch] && <ChoiceSummaryCard type="ESTRELA · 2×" icon="star" match={matches[starMatch]} teams={teams} score={draft[starMatch]} accent="star" />}
              {wildMatch !== null && wildMatch >= 0 && matches[wildMatch] && <ChoiceSummaryCard type="CORINGA" icon="cards-playing" match={matches[wildMatch]} teams={teams} score={draft[wildMatch]} secondaryScore={wildDraft[wildMatch]} accent="wild" />}
              {starMatch === null && wildMatch === null && <Text style={styles.specialEmpty}>Marque a Estrela e o Coringa nos cards das partidas acima.</Text>}
            </View>
            <View style={styles.ruleBanner}><MaterialDesignIcons name="information-outline" size={18} color="#FFD875" /><Text style={styles.ruleCopy}>Estrela e Coringa precisam ser partidas diferentes. As escolhas travam quando a rodada começa.</Text></View>

            <StrikerSection uid={uid} teams={eligibleTeams} selectedTeams={selectedTeams} onChooseTeam={chooseTeamForSlot} selected={selectedAthletes} onAssign={assignAthlete} captainId={captainId} onCaptain={setCaptainId} strategy={strategy} onStrategy={setStrategy} round={currentRound} now={now} started={started} />
            {supercopaDuel && started && <SupercopaStrikerMirror duel={supercopaDuel} round={currentRound} users={users} />}

            <View style={styles.bottomSpace} />
          </>}
        </ScrollView>
        {currentRound && <View style={styles.saveDock}>
          <View style={styles.saveDockCopy}><Text style={styles.saveDockTitle}>{savedMessage || (editableCount ? `${editableCount} jogos ainda recebem palpites` : 'Nenhum jogo com prazo aberto')}</Text><Text style={styles.saveDockHint}>{started ? 'Artilheiro, Estrela e Coringa foram bloqueados no início.' : unsaved ? 'Confira seus placares antes de confirmar.' : 'Seus palpites ficam privados até o início.'}</Text></View>
          <Pressable accessibilityRole="button" accessibilityState={{ disabled: saving || (!editableCount && started) }} disabled={saving || (!editableCount && started)} onPress={save} style={({ pressed }) => [styles.saveButton, (saving || (!editableCount && started)) && styles.saveDisabled, pressed && styles.pressed]}>
            {saving ? <ActivityIndicator color="#0A2345" size="small" /> : <><Text style={styles.saveButtonText}>SALVAR</Text><MaterialDesignIcons name="arrow-right" size={18} color="#0A2345" /></>}
          </Pressable>
        </View>}
      </KeyboardAvoidingView>

      <Modal visible={predictionsMatch !== null} transparent animationType="fade" onRequestClose={() => setPredictionsMatch(null)}>
        <View style={styles.modalBackdrop}><View style={styles.predictionModal}>
          <View style={styles.modalHead}><View><Text style={styles.modalTitle}>PALPITES DA TURMA</Text><Text style={styles.modalSub}>{predictionsMatch !== null ? `${teamName(matches[predictionsMatch]?.homeTeam, teams, matches)} × ${teamName(matches[predictionsMatch]?.awayTeam, teams, matches)}` : ''}</Text></View><Pressable onPress={() => setPredictionsMatch(null)} accessibilityLabel="Fechar" style={styles.modalClose}><MaterialDesignIcons name="close" size={20} color="#E8F0FA" /></Pressable></View>
          {!started ? <Text style={styles.hiddenPredictions}>Os palpites dos demais aparecem quando a rodada começar.</Text> : <><Text style={styles.modalSub}>PONTOS NESTE JOGO · MAIOR PONTUAÇÃO PRIMEIRO</Text><ScrollView style={styles.modalList}>{buildMatchLeaderboard(matches[predictionsMatch], playerRows, currentRound, now).map((entry) => <View key={entry.playerId} style={styles.predictionLine}><View style={{ flex: 1 }}><Text numberOfLines={1} style={styles.predictionName}>{entry.name}</Text>{entry.guesses.length > 0 && <Text style={styles.predictionGuessDetail}>{entry.guesses.join(' · ')}</Text>}</View><Text style={[styles.predictionScore, entry.missed && styles.predictionMissed]}>{entry.missed ? 'X' : entry.points === null ? '—' : `${entry.points > 0 ? '+' : ''}${entry.points} pts`}</Text></View>)}</ScrollView></>}
        </View></View>
      </Modal>

      <Modal visible={statusTableOpen} transparent animationType="slide" onRequestClose={() => setStatusTableOpen(false)}>
        <View style={styles.statusTableBackdrop}><View style={styles.statusTableModal}>
          <View style={styles.statusTableModalHead}><View style={styles.flex}><Text style={styles.statusTableTitle}>Palpites da turma</Text><Text style={styles.statusTableSubtitle}>{roundLabel} · jogadores aptos na Superliga 2027 · deslize para ver todos os jogos</Text></View><Pressable accessibilityRole="button" accessibilityLabel="Fechar tabela de palpites" onPress={() => setStatusTableOpen(false)} style={styles.modalClose}><MaterialDesignIcons name="close" size={20} color="#E8F0FA" /></Pressable></View>
          <Text style={styles.statusTablePrivacy}>{started ? 'Os palpites estão liberados para todos.' : 'Até o início da rodada, placares e artilheiros ficam ocultos; a tabela mostra apenas quem registrou cada escolha.'}</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator nestedScrollEnabled directionalLockEnabled contentContainerStyle={styles.predictionTableScroll}>
            <View>
              <View style={styles.predictionTableRow}>
                <View style={[styles.predictionTablePlayerCell, styles.predictionTableHeaderCell]}><Text style={styles.predictionTableHeaderText}>JOGADOR</Text></View>
                {matches.map((match, index) => <PredictionMatchHeader key={`header-${index}`} match={match} teams={teams} />)}
                <View style={[styles.predictionTableStrikerCell, styles.predictionTableHeaderCell]}><Text style={styles.predictionTableHeaderText}>ARTILHEIROS</Text></View>
              </View>
              <ScrollView style={styles.predictionTableBody} nestedScrollEnabled showsVerticalScrollIndicator>
                {playerRows.length ? playerRows.map(({ playerId, profile, name }) => <View key={playerId} style={styles.predictionTableRow}>
                  <View style={styles.predictionTablePlayerCell}><Text numberOfLines={2} style={styles.predictionTablePlayerName}>{name}</Text>{profile.customTeamName && profile.customTeamName !== name && <Text numberOfLines={1} style={styles.predictionTablePlayerTeam}>{profile.customTeamName}</Text>}</View>
                  {matches.map((match, index) => <PredictionMatchCell key={`${playerId}-${index}`} match={match} playerId={playerId} round={currentRound} started={started} now={now} />)}
                  <PredictionStrikerCell choice={currentRound.starPlayers?.[playerId]} round={currentRound} playerId={playerId} started={started} />
                </View>) : <Text style={styles.statusTableEmpty}>{membershipsLoaded ? 'Nenhum jogador apto na Superliga 2027.' : 'Carregando jogadores aptos…'}</Text>}
              </ScrollView>
            </View>
          </ScrollView>
          <View style={styles.statusTableLegend}><View style={styles.statusLegendItem}><MaterialDesignIcons name="soccer" size={15} color="#B9F276" /><Text style={styles.statusLegendText}>{started ? 'Palpite registrado' : 'Já palpitou'}</Text></View><View style={styles.statusLegendItem}><MaterialDesignIcons name="help-circle-outline" size={16} color="#8DA5BF" /><Text style={styles.statusLegendText}>Sem palpite · prazo aberto</Text></View><View style={styles.statusLegendItem}><MaterialDesignIcons name="close-circle" size={14} color="#FF8E83" /><Text style={styles.statusLegendText}>X · prazo encerrado</Text></View><View style={styles.statusLegendItem}><MaterialDesignIcons name="star" size={14} color="#F4D36D" /><Text style={styles.statusLegendText}>Estrela · 2×</Text></View>{started && <View style={styles.statusLegendItem}><MaterialDesignIcons name="cards-playing" size={14} color="#9FE4F1" /><Text style={styles.statusLegendText}>Coringa</Text></View>}</View>
        </View></View>
      </Modal>
    </SafeAreaView>
  );
}

const MatchCard = memo(function MatchCard({ index, match, teams, round, locked, uid, draft, wildDraft, isStar, isWildcard, roundStarted, onScore, onStar, onWildcard, onWildcardScore, onView }) {
  const home = { ...(teams[match.homeTeam] || {}), name: match.homeTeamName || match.externalHomeName || teams[match.homeTeam]?.name, image: match.homeTeamImage || teams[match.homeTeam]?.image };
  const away = { ...(teams[match.awayTeam] || {}), name: match.awayTeamName || match.externalAwayName || teams[match.awayTeam]?.name, image: match.awayTeamImage || teams[match.awayTeam]?.image };
  const result = hasResult(match);
  const live = ['LIVE', 'HT'].includes(match.liveStatus) && !result;
  const finished = result || match.liveStatus === 'FT';
  const matchState = getMatchState(match, result);
  const currentScore = result ? match.finalResult : live && hasLiveScore(match.liveScore) ? match.liveScore : null;
  const saved = match.predictions?.[uid] || {};
  const wildPrediction = { ...(wildDraft || {}), ...(match.wildcardPredictions?.[uid] || {}) };
  const deadline = getMatchDeadline(match, round);
  const hasRegularGuess = hasPrediction(saved);
  const hasWildcardGuess = hasPrediction(wildPrediction);
  const regularPoints = result && hasRegularGuess ? scorePrediction(match.finalResult, saved, isStarPrediction(saved) || isStar) : null;
  const wildcardPoints = result && hasWildcardGuess ? scorePrediction(match.finalResult, wildPrediction, false) : null;
  const wildcardUsed = hasWildcardGuess && wildcardPoints !== null && (regularPoints === null || wildcardPoints > regularPoints);
  const liveResult = hasLiveScore(match.liveScore) ? { homeScore: match.liveScore.home, awayScore: match.liveScore.away } : null;
  const liveRegularPoints = live && hasRegularGuess && liveResult ? scorePrediction(liveResult, saved, isStarPrediction(saved) || isStar) : null;
  const liveWildcardPoints = live && hasWildcardGuess && liveResult ? scorePrediction(liveResult, wildPrediction, false) : null;
  const livePointOptions = [liveRegularPoints, liveWildcardPoints].filter(Number.isFinite);
  const livePoints = livePointOptions.length ? Math.max(...livePointOptions) : null;
  const currentPoints = result ? (wildcardUsed ? wildcardPoints : regularPoints) : live ? livePoints : null;
  const scoreTone = result && currentPoints !== null ? currentPoints >= 3 ? 'exact' : currentPoints > 0 ? 'partial' : currentPoints < 0 ? 'negative' : null : null;
  const liveWildcardUsed = liveWildcardPoints !== null && (liveRegularPoints === null || liveWildcardPoints > liveRegularPoints);
  return <View style={[styles.matchCard, isStar && styles.matchStar, isWildcard && styles.matchWildcard, locked && styles.matchLocked, scoreTone === 'exact' && styles.matchScoreExact, scoreTone === 'partial' && styles.matchScorePartial, scoreTone === 'negative' && styles.matchScoreNegative]}>
    <View style={styles.matchMeta}><View style={styles.matchMetaInfo}><Text style={styles.matchTime}>{deadline ? new Date(deadline).toLocaleString('pt-BR', { timeZone: 'America/Manaus', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : 'HORÁRIO A CONFIRMAR'}</Text>{matchState && <View style={[styles.matchStateTag, matchState.kind === 'live' && styles.matchStateLive, matchState.kind === 'break' && styles.matchStateBreak, matchState.kind === 'finished' && styles.matchStateFinished]}><MaterialDesignIcons name={matchState.kind === 'finished' ? 'flag-checkered' : matchState.kind === 'break' ? 'pause-circle-outline' : 'circle'} size={matchState.kind === 'live' ? 8 : 12} color={matchState.kind === 'finished' ? '#D4E0EC' : matchState.kind === 'break' ? '#F2D27B' : '#A6F16A'} /><Text style={[styles.matchStateText, matchState.kind === 'live' && styles.matchStateTextLive, matchState.kind === 'break' && styles.matchStateTextBreak, matchState.kind === 'finished' && styles.matchStateTextFinished]}>{matchState.label}</Text></View>}</View><View style={styles.tags}>{isStar && <Text style={styles.starTag}>ESTRELA · 2×</Text>}{isWildcard && <Text style={styles.wildTag}>CORINGA</Text>}{locked && !result && !live && <MaterialDesignIcons name="lock" size={14} color="#97AFC8" />}</View></View>
    <View style={styles.matchTeams}>
      <TeamLogo team={home} /><View style={styles.teamLabel}><Text numberOfLines={2} style={styles.teamText}>{home.name || 'Mandante'}</Text><Text style={styles.sideLabel}>CASA</Text></View>
      <View style={styles.centerScore}>{currentScore ? <Text style={[styles.finalScore, live && styles.liveMatchScore]}>{currentScore.homeScore ?? currentScore.home} : {currentScore.awayScore ?? currentScore.away}</Text> : finished ? <Text style={styles.reviewScore}>{match.needsManualReview ? 'PLACAR EM REVISÃO' : 'PLACAR PENDENTE'}</Text> : <Text style={styles.vs}>×</Text>}</View>
      <View style={[styles.teamLabel, styles.awayLabel]}><Text numberOfLines={2} style={[styles.teamText, styles.textRight]}>{away.name || 'Visitante'}</Text><Text style={[styles.sideLabel, styles.textRight]}>FORA</Text></View><TeamLogo team={away} />
    </View>
    {live && (hasRegularGuess || hasWildcardGuess) && livePoints !== null && <View style={styles.livePointsStrip}><MaterialDesignIcons name="chart-timeline-variant" size={14} color="#B9F276" /><Text style={styles.livePointsCopy}>SE TERMINASSE AGORA</Text><Text style={[styles.livePointsValue, livePoints < 0 && styles.negativePoints]}>{livePoints > 0 ? '+' : ''}{livePoints} pts</Text>{liveWildcardUsed && <Text style={styles.liveWildcardUsed}>CORINGA</Text>}</View>}
    {result ? <View style={styles.resultStats}>
      {hasRegularGuess && <PredictionResultRow icon={isStar || saved.isStarMatch ? 'star' : null} label={isWildcard ? 'PALPITE PRINCIPAL' : isStar || saved.isStarMatch ? 'ESTRELA · 2×' : 'SEU PALPITE'} prediction={saved} points={regularPoints} used={isWildcard && regularPoints !== null && (wildcardPoints === null || !wildcardUsed)} />}
      {isWildcard && hasWildcardGuess && <PredictionResultRow icon="cards-playing" label="SEGUNDO PALPITE · CORINGA" prediction={wildPrediction} points={wildcardPoints} used={wildcardUsed} />}
      {!hasRegularGuess && !hasWildcardGuess && <Text style={styles.noResultPrediction}>Você não registrou palpite para este jogo.</Text>}
      <Pressable onPress={() => onView(index)} style={{ alignSelf: 'center', marginTop: 8, flexDirection: 'row', alignItems: 'center', gap: 5, padding: 7, borderRadius: 7, backgroundColor: '#183957' }}><MaterialDesignIcons name="eye-outline" size={15} color="#BDD7F1" /><Text style={styles.viewButtonText}>VER PALPITES DA TURMA</Text></Pressable></View> : <>
      <View style={styles.scoreInputs}><ScorePicker label="MANDANTE" value={draft.home} disabled={locked} onChange={(value) => onScore(index, 'home', value)} /><Text style={styles.scoreSeparator}>–</Text><ScorePicker label="VISITANTE" value={draft.away} disabled={locked} onChange={(value) => onScore(index, 'away', value)} /></View>
      <View style={styles.matchActions}>
        <Pressable disabled={locked || roundStarted || (isWildcard && !isStar)} onPress={() => onStar(index)} style={[styles.matchAction, isStar && styles.matchActionStar, (locked || roundStarted) && styles.actionLocked]}><MaterialDesignIcons name={isStar ? 'star' : 'star-outline'} size={16} color={isStar ? '#112541' : '#DDE8F5'} /><Text style={[styles.matchActionText, isStar && styles.matchActionActiveText]}>ESTRELA 2×</Text></Pressable>
        <Pressable disabled={locked || roundStarted || (isStar && !isWildcard)} onPress={() => onWildcard(index)} style={[styles.matchAction, isWildcard && styles.matchActionWild, (locked || roundStarted) && styles.actionLocked]}><MaterialDesignIcons name={isWildcard ? 'cards-playing' : 'cards-playing-outline'} size={16} color={isWildcard ? '#112541' : '#DDE8F5'} /><Text style={[styles.matchActionText, isWildcard && styles.matchActionActiveText]}>CORINGA</Text></Pressable>
      </View>
      {isWildcard && <View style={styles.wildEditor}><Text style={styles.wildTitle}>SEGUNDO PLACAR DO CORINGA</Text><View style={styles.wildScores}><ScorePicker label="MANDANTE" value={asInput(wildDraft?.homeScore)} disabled={locked || roundStarted} onChange={(value) => onWildcardScore(index, 'homeScore', value)} /><Text style={styles.scoreSeparator}>–</Text><ScorePicker label="VISITANTE" value={asInput(wildDraft?.awayScore)} disabled={locked || roundStarted} onChange={(value) => onWildcardScore(index, 'awayScore', value)} /></View></View>}
      {locked && roundStarted && <Pressable onPress={() => onView(index)} style={{ alignSelf: 'center', marginTop: 9, paddingHorizontal: 12, minHeight: 33, flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 8, backgroundColor: '#183957' }}><MaterialDesignIcons name="eye-outline" size={15} color="#BDD7F1" /><Text style={styles.viewButtonText}>VER PALPITES DA TURMA</Text></Pressable>}
    </>}
  </View>;
});

function PredictionMatchHeader({ match, teams }) {
  const home = matchSide(match, teams, true);
  const away = matchSide(match, teams, false);
  return <View style={[styles.predictionTableMatchCell, styles.predictionTableHeaderCell]}>
    <View style={styles.predictionTableCrews}><TeamLogo team={home} size={23} /><Text style={styles.predictionTableVersus}>×</Text><TeamLogo team={away} size={23} /></View>
    <Text numberOfLines={1} style={styles.predictionTableMatchNames}>{teamTableName(home, teams)} × {teamTableName(away, teams)}</Text>
  </View>;
}

function PredictionMatchCell({ match, playerId, round, started, now }) {
  const prediction = match?.predictions?.[playerId];
  const wildcard = match?.wildcardPredictions?.[playerId];
  const hasMain = hasPrediction(prediction);
  const hasWild = hasPrediction(wildcard);
  if (!started) return <View style={styles.predictionTableMatchCell}>
    {hasMain || hasWild ? <View style={styles.predictionStatus}><MaterialDesignIcons name="soccer" size={16} color="#B9F276" /><Text style={styles.predictionStatusText}>FEITO</Text>{hasMain && isStarPrediction(prediction) && <MaterialDesignIcons name="star" size={13} color="#F4D36D" />}</View>
      : <View style={styles.predictionStatus}><MaterialDesignIcons name="help-circle-outline" size={17} color="#8DA5BF" /><Text style={styles.predictionStatusUnknown}>?</Text></View>}
  </View>;
  if (!hasMain && !hasWild) {
    const deadline = getMatchDeadline(match, round);
    const missed = hasResult(match) || match?.liveStatus === 'FT' || Boolean(deadline && now >= deadline);
    return <View style={styles.predictionTableMatchCell}><View style={styles.predictionStatus}><MaterialDesignIcons name={missed ? 'close-circle' : 'help-circle-outline'} size={17} color={missed ? '#FF8E83' : '#8DA5BF'} /><Text style={missed ? { color: '#FF8E83', fontSize: 12, fontWeight: '900' } : styles.predictionStatusUnknown}>{missed ? 'X' : '?'}</Text></View></View>;
  }

  const result = match?.finalResult || (['LIVE', 'HT'].includes(match?.liveStatus) && hasLiveScore(match?.liveScore)
    ? { homeScore: match.liveScore.home, awayScore: match.liveScore.away }
    : null);
  const regularPoints = result && hasMain ? scorePrediction(result, prediction, isStarPrediction(prediction)) : null;
  const wildcardPoints = result && hasWild ? scorePrediction(result, wildcard, false) : null;
  const wildcardUsed = wildcardPoints !== null && (regularPoints === null || wildcardPoints > regularPoints);
  const bestPoints = wildcardUsed ? wildcardPoints : regularPoints;
  return <View style={styles.predictionTableMatchCell}>
    {hasMain && <View style={styles.predictionGuessLine}><Text style={[styles.predictionGuessScore, wildcardUsed && styles.predictionGuessUnused]}>{prediction.homeScore} × {prediction.awayScore}</Text>{isStarPrediction(prediction) && <MaterialDesignIcons name="star" size={12} color="#F4D36D" />}</View>}
    {hasWild && <View style={styles.predictionGuessLine}><MaterialDesignIcons name="cards-playing" size={11} color="#9FE4F1" /><Text style={styles.predictionWildcardLabel}>CORINGA</Text><Text style={[styles.predictionGuessScoreWild, !wildcardUsed && hasMain && styles.predictionGuessUnused]}>{wildcard.homeScore} × {wildcard.awayScore}</Text>{wildcardUsed && <MaterialDesignIcons name="check-circle" size={11} color="#B9F276" />}</View>}
    {bestPoints !== null && <Text style={[styles.predictionGuessPoints, bestPoints < 0 && styles.negativePoints]}>{bestPoints > 0 ? '+' : ''}{bestPoints} pts</Text>}
  </View>;
}

function PredictionStrikerCell({ choice, round, playerId, started }) {
  const picks = Array.isArray(choice?.players) ? choice.players : choice?.athleteId ? [{ id: choice.athleteId, name: choice.athleteName, teamName: choice.teamName }] : [];
  if (!started) return <View style={styles.predictionTableStrikerCell}><View style={styles.predictionStatus}><MaterialDesignIcons name={picks.length ? 'soccer' : 'help-circle-outline'} size={16} color={picks.length ? '#B9F276' : '#8DA5BF'} /><Text style={picks.length ? styles.predictionStatusText : styles.predictionStatusUnknown}>{picks.length ? 'DEFINIDO' : '?'}</Text></View></View>;
  if (!picks.length) return <View style={styles.predictionTableStrikerCell}><View style={styles.predictionStatus}><MaterialDesignIcons name={started ? 'close-circle' : 'help-circle-outline'} size={17} color={started ? '#FF8E83' : '#8DA5BF'} /><Text style={started ? { color: '#FF8E83', fontSize: 12, fontWeight: '900' } : styles.predictionStatusUnknown}>{started ? 'X' : '?'}</Text></View></View>;
  const captainId = String(choice.captainId || choice.athleteId || '');
  const breakdown = calculateArtilheiroBreakdown(round, playerId);
  return <View style={styles.predictionTableStrikerCell}>
    {picks.map((player, index) => {
      const score = breakdown.players.find((item) => item.id === String(player.id || player.athleteId || ''));
      return <View key={`${player.id || player.athleteId || index}`} style={styles.predictionStrikerLine}>
      <Text numberOfLines={1} style={styles.predictionStrikerName}>{player.name || player.athleteName || 'Jogador'}{String(player.id || player.athleteId) === captainId ? ' · C' : ''}</Text>
      <Text numberOfLines={1} style={styles.predictionStrikerTeam}>{player.teamName || choice.teamName || 'Time não informado'} · {score?.goals || 0} gol{score?.goals === 1 ? '' : 's'} · {score?.points > 0 ? '+' : ''}{score?.points || 0} pt</Text>
    </View>;
    })}
    <Text style={styles.predictionStrikerStrategy}>{STRATEGIES.find((item) => item.id === choice.strategy)?.name || 'Artilheiro'}</Text>
    <Text style={styles.predictionStrikerStrategy}>{breakdown.points > 0 ? '+' : ''}{breakdown.points} pts{breakdown.complete ? ' · FINAL' : ' · PARCIAL'}</Text>
  </View>;
}

function isStarPrediction(prediction) {
  return Boolean(prediction?.isStarMatch || prediction?.isCaptain || prediction?.star || prediction?.doublePoints);
}

function teamTableName(team, teams) {
  const entry = teams?.[team?.id] || {};
  return entry.abbreviation || entry.abbr || entry.shortName || team?.name || 'Time';
}

function PredictionResultRow({ icon, label, prediction, points, used }) {
  return <View style={[styles.predictionResult, used && styles.predictionResultUsed]}>
    <View style={styles.predictionResultTop}>
      {icon && <MaterialDesignIcons name={icon} size={15} color={icon === 'star' ? '#F4D36D' : '#9FE4F1'} />}
      <Text numberOfLines={1} style={styles.predictionResultLabel}>{label}</Text>
      <Text style={[styles.predictionResultPoints, points < 0 && styles.negativePoints]}>{points === null ? '— pts' : `${points > 0 ? '+' : ''}${points} pts`}</Text>
    </View>
    <View style={styles.predictionResultBottom}>
      <Text style={styles.predictionResultGuess}>{prediction.homeScore} × {prediction.awayScore}</Text>
      {used && <View style={styles.usedBadge}><MaterialDesignIcons name="check-circle" size={13} color="#173524" /><Text style={styles.usedBadgeText}>APROVEITADO</Text></View>}
    </View>
  </View>;
}

const ScorePicker = memo(function ScorePicker({ label, value, disabled, onChange }) {
  const parsed = Number(value || 0);
  return <View style={[styles.scorePicker, disabled && styles.scorePickerDisabled]}>
    <Text style={styles.scoreLabel}>{label}</Text>
    <View style={styles.scoreStepper}>
      <Pressable accessibilityRole="button" accessibilityLabel={`Diminuir ${label.toLowerCase()}`} disabled={disabled || (value !== '' && parsed <= 0)} onPress={() => onChange(String(Math.max(0, parsed - 1)))} style={({ pressed }) => [styles.stepButton, pressed && !disabled && styles.stepButtonPressed]}><MaterialDesignIcons name="minus" size={19} color="#D8E6F5" /></Pressable>
      <TextInput accessibilityLabel={`Gols ${label.toLowerCase()}`} keyboardType="number-pad" maxLength={2} editable={!disabled} selectTextOnFocus value={String(value)} placeholder="–" placeholderTextColor="#66809E" onChangeText={onChange} style={styles.scoreInput} />
      <Pressable accessibilityRole="button" accessibilityLabel={`Aumentar ${label.toLowerCase()}`} disabled={disabled || parsed >= 20} onPress={() => onChange(String(Math.min(20, parsed + 1)))} style={({ pressed }) => [styles.stepButton, pressed && !disabled && styles.stepButtonPressed]}><MaterialDesignIcons name="plus" size={19} color="#D8E6F5" /></Pressable>
    </View>
  </View>;
});

function ChoiceSummaryCard({ type, icon, match, teams, score, secondaryScore, accent }) {
  const home = matchSide(match, teams, true);
  const away = matchSide(match, teams, false);
  const scoreRows = accent === 'wild'
    ? [{ label: 'PALPITE PRINCIPAL', value: score }, { label: 'SEGUNDO PALPITE', value: secondaryScore }]
    : [{ label: 'SEU PALPITE', value: score }];
  return <View style={[styles.choiceCard, accent === 'star' ? styles.choiceCardStar : styles.choiceCardWild]}>
    <View style={styles.choiceCardHead}><MaterialDesignIcons name={icon} size={17} color={accent === 'star' ? '#FFE08A' : '#9FE4F1'} /><Text style={[styles.choiceCardType, accent === 'star' ? styles.choiceCardTypeStar : styles.choiceCardTypeWild]}>{type}</Text></View>
    <View style={styles.choiceMatch}>
      <View style={styles.choiceSide}><TeamLogo team={home} size={31} /><Text numberOfLines={2} style={styles.choiceTeamName}>{home.name || 'Mandante'}</Text></View>
      <Text style={styles.choiceVersus}>×</Text>
      <View style={styles.choiceSide}><TeamLogo team={away} size={31} /><Text numberOfLines={2} style={styles.choiceTeamName}>{away.name || 'Visitante'}</Text></View>
    </View>
    <View style={styles.choicePredictions}>{scoreRows.map((row) => {
      const homeScore = row.value?.home ?? row.value?.homeScore;
      const awayScore = row.value?.away ?? row.value?.awayScore;
      return <View key={row.label} style={styles.choicePredictionRow}><Text style={styles.choicePredictionLabel}>{row.label}</Text><Text style={styles.choicePredictionScore}>{homeScore === undefined || homeScore === null || homeScore === '' ? '—' : homeScore} <Text style={styles.choicePredictionVersus}>×</Text> {awayScore === undefined || awayScore === null || awayScore === '' ? '—' : awayScore}</Text></View>;
    })}</View>
  </View>;
}

function findSupercopaDuel(data, roundId, uid) {
  if (!data || !roundId || !uid) return null;
  const groups = Object.entries(data.groups || {}).filter(([key, value]) => key.startsWith('group') && Array.isArray(value));
  const groupRound = toArray(data.groupRounds).find((item) => Number(item.status) === 1 && item.sourceRoundId === roundId);
  const groupMatch = toArray(groupRound?.matches).filter(Boolean).find((match) => [match.player1Id, match.player2Id].includes(uid));
  if (groupMatch) {
    const groupId = groups.find(([, players]) => players.includes(uid))?.[0] || groupMatch.groupId || '';
    const groupLetter = String.fromCharCode(64 + Number(String(groupId).replace('group', '') || 1));
    return { ...groupMatch, player1Id: groupMatch.player1Id, player2Id: groupMatch.player2Id, stageLabel: `Fase de grupos · Grupo ${groupLetter}`, legLabel: 'Rodada do grupo', seriesLabel: 'Supercopa' };
  }
  const series = [{ id: 'A', label: 'Supercopa' }, { id: 'B', label: 'Série B' }, { id: 'C', label: 'Série C' }];
  for (const item of series) {
    for (const [phaseId, phaseLabel] of [['roundOf16', 'Oitavas'], ['quarterFinals', 'Quartas'], ['semiFinals', 'Semifinais'], ['final', 'Final'], ['thirdPlace', '3º lugar']]) {
      const phase = data.series?.[item.id]?.phases?.[phaseId];
      if (Number(phase?.status) !== 1) continue;
      const match = toArray(phase.matches).filter(Boolean).find((entry) => [entry.player1Id, entry.player2Id].includes(uid) && [entry.roundIdIda, entry.roundIdVolta].includes(roundId));
      if (match) return { ...match, stageLabel: phaseLabel, legLabel: match.roundIdIda === roundId ? 'Jogo de ida' : 'Jogo de volta', seriesLabel: item.label };
    }
  }
  return null;
}

function SupercopaConfrontationCard({ duel, round, matches, teams, users, started }) {
  const players = [duel.player1Id, duel.player2Id];
  const totalPoints = players.map((playerId) => calculateUserRoundScore(round, playerId, { includeLive: true }));
  return <View style={copaStyles.copaDuelCard}>
    <View style={copaStyles.copaDuelHead}><View><Text style={copaStyles.copaDuelEyebrow}>{duel.seriesLabel} · {duel.stageLabel}</Text><Text style={copaStyles.copaDuelTitle}>{duel.legLabel}</Text></View><View style={copaStyles.copaLiveTag}><View style={copaStyles.copaLiveDot} /><Text style={copaStyles.copaLiveText}>AO VIVO</Text></View></View>
    <View style={copaStyles.copaDuelScore}><Text numberOfLines={1} style={copaStyles.copaDuelPlayer}>{users[players[0]]?.customTeamName || users[players[0]]?.name || 'Jogador 1'}</Text>{started ? <View style={copaStyles.copaPoints}><Text style={copaStyles.copaPointsValue}>{totalPoints[0]}</Text><Text style={copaStyles.copaPointsDivider}>×</Text><Text style={copaStyles.copaPointsValue}>{totalPoints[1]}</Text></View> : <Text style={copaStyles.copaVs}>×</Text>}<Text numberOfLines={1} style={[copaStyles.copaDuelPlayer, copaStyles.copaDuelAway]}>{users[players[1]]?.customTeamName || users[players[1]]?.name || 'Jogador 2'}</Text></View>
    {!started ? <Text style={copaStyles.copaHidden}>Os palpites e a pontuação aparecem quando a rodada começar.</Text> : <><Text style={copaStyles.copaPredictionHeading}>PALPITES DA RODADA</Text>
    <ScrollView style={copaStyles.copaPredictions} nestedScrollEnabled showsVerticalScrollIndicator>{matches.filter(Boolean).map((match, index) => <View key={match.id || index} style={copaStyles.copaPredictionRow}>
      <Text numberOfLines={1} style={copaStyles.copaPredictionFixture}>{teamName(match.homeTeam, teams, match)} × {teamName(match.awayTeam, teams, match)}</Text>
      {players.map((playerId) => { const prediction = match.predictions?.[playerId]; const wildcard = match.wildcardPredictions?.[playerId]; return <View key={playerId} style={copaStyles.copaPredictionPair}><View style={copaStyles.copaPredictionGuess}><Text style={copaStyles.copaPredictionName}>{users[playerId]?.customTeamName || users[playerId]?.name || 'Jogador'}</Text><Text style={[copaStyles.copaPredictionValue, prediction?.isStarMatch && copaStyles.copaStarValue]}>{hasPrediction(prediction) ? `${prediction.homeScore} × ${prediction.awayScore}` : '—'}{prediction?.isStarMatch ? '  ★' : ''}</Text></View>{hasPrediction(wildcard) && <View style={copaStyles.copaPredictionGuess}><Text style={copaStyles.copaWildcardLabel}>Coringa</Text><Text style={copaStyles.copaWildcardValue}>{wildcard.homeScore} × {wildcard.awayScore}</Text></View>}</View>; })}
    </View>)}</ScrollView></>}
  </View>;
}

function SupercopaStrikerMirror({ duel, round, users }) {
  return <View style={copaStyles.copaStrikerCard}><View style={copaStyles.copaStrikerHead}><MaterialDesignIcons name="soccer" size={18} color="#B9F276" /><View><Text style={copaStyles.copaStrikerTitle}>ARTILHEIROS DO CONFRONTO</Text><Text style={copaStyles.copaStrikerSub}>Trio, capitão e estratégia de cada jogador</Text></View></View><View style={copaStyles.copaStrikerSides}>{[duel.player1Id, duel.player2Id].map((playerId) => {
    const choice = round.starPlayers?.[playerId] || {};
    const picks = Array.isArray(choice.players) ? choice.players : choice.athleteId ? [{ id: choice.athleteId, name: choice.athleteName, teamName: choice.teamName }] : [];
    const strategy = STRATEGIES.find((item) => item.id === choice.strategy)?.name || 'Artilheiro';
    return <View key={playerId} style={copaStyles.copaStrikerSide}><Text numberOfLines={1} style={copaStyles.copaStrikerPlayer}>{users[playerId]?.customTeamName || users[playerId]?.name || 'Jogador'}</Text>{picks.length ? picks.map((athlete, index) => <Text key={athlete.id || index} numberOfLines={1} style={copaStyles.copaAthlete}>{athlete.name || athlete.athleteName || 'Jogador'}{String(athlete.id || athlete.athleteId) === String(choice.captainId || choice.athleteId) ? ' · C' : ''}<Text style={copaStyles.copaAthleteTeam}> · {athlete.teamName || choice.teamName || 'Time'}</Text></Text>) : <Text style={copaStyles.copaNoAthletes}>Sem trio registrado</Text>}<View style={copaStyles.copaStrategy}><MaterialDesignIcons name="lightning-bolt-outline" size={12} color="#F4D36D" /><Text style={copaStyles.copaStrategyText}>{strategy}</Text></View></View>;
  })}</View></View>;
}

const copaStyles = StyleSheet.create({
  copaDuelCard: { marginTop: 14, padding: 12, borderRadius: 14, borderWidth: 1, borderColor: '#56744C', backgroundColor: 'rgba(12,39,47,.96)' },
  copaDuelHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  copaDuelEyebrow: { color: '#B9F276', fontSize: 8, fontWeight: '900', letterSpacing: .55 }, copaDuelTitle: { marginTop: 3, color: '#ECF4FB', fontSize: 14, fontWeight: '900' },
  copaLiveTag: { paddingHorizontal: 8, paddingVertical: 5, flexDirection: 'row', alignItems: 'center', gap: 5, borderRadius: 7, backgroundColor: '#194A37' }, copaLiveDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#B9F276' }, copaLiveText: { color: '#CFF4A8', fontSize: 7, fontWeight: '900' },
  copaDuelScore: { minHeight: 65, marginTop: 8, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6 }, copaDuelPlayer: { flex: 1, color: '#E8F0F8', fontSize: 10, fontWeight: '800' }, copaDuelAway: { textAlign: 'right' }, copaVs: { color: '#A7BDD0', fontSize: 17, fontWeight: '900' }, copaPoints: { flexDirection: 'row', alignItems: 'center', gap: 10 }, copaPointsValue: { color: '#F6F9FC', fontSize: 22, fontWeight: '900', fontVariant: ['tabular-nums'] }, copaPointsDivider: { color: '#8DA7BE', fontSize: 12, fontWeight: '800' }, copaHidden: { paddingVertical: 10, color: '#AFC2D5', fontSize: 9, lineHeight: 14, textAlign: 'center' },
  copaPredictionHeading: { marginTop: 5, marginBottom: 5, color: '#AFC5D8', fontSize: 8, fontWeight: '900', letterSpacing: .5 }, copaPredictions: { maxHeight: 260 }, copaPredictionRow: { paddingVertical: 8, borderTopWidth: 1, borderColor: 'rgba(190,213,238,.12)' }, copaPredictionFixture: { color: '#DCE7F2', fontSize: 9, fontWeight: '800', marginBottom: 4 }, copaPredictionPair: { minHeight: 24, flexDirection: 'row', alignItems: 'center', gap: 6 }, copaPredictionGuess: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 5 }, copaPredictionName: { flex: 1, color: '#96ADC3', fontSize: 7 }, copaPredictionValue: { color: '#F2F6FA', fontSize: 9, fontWeight: '900', fontVariant: ['tabular-nums'] }, copaStarValue: { color: '#F4D36D' }, copaWildcardLabel: { color: '#77CFD8', fontSize: 7, fontWeight: '800' }, copaWildcardValue: { color: '#B7EAF0', fontSize: 8, fontWeight: '800', fontVariant: ['tabular-nums'] },
  copaStrikerCard: { marginTop: 11, padding: 11, borderRadius: 12, borderWidth: 1, borderColor: '#455B48', backgroundColor: 'rgba(12,35,43,.96)' }, copaStrikerHead: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingBottom: 8 }, copaStrikerTitle: { color: '#DFF3CB', fontSize: 9, fontWeight: '900' }, copaStrikerSub: { marginTop: 2, color: '#95AA9A', fontSize: 8 }, copaStrikerSides: { flexDirection: 'row', gap: 9 }, copaStrikerSide: { flex: 1, minWidth: 0, padding: 8, borderRadius: 9, backgroundColor: '#112C38' }, copaStrikerPlayer: { color: '#F0F5F9', fontSize: 9, fontWeight: '900', marginBottom: 5 }, copaAthlete: { color: '#D4E3ED', fontSize: 8, lineHeight: 14 }, copaAthleteTeam: { color: '#8EA8B7' }, copaNoAthletes: { color: '#9AAEBB', fontSize: 8, fontStyle: 'italic' }, copaStrategy: { marginTop: 6, flexDirection: 'row', alignItems: 'center', gap: 4 }, copaStrategyText: { color: '#F4D36D', fontSize: 8, fontWeight: '900' },
});

function StrikerSection({ uid, teams, selectedTeams, onChooseTeam, selected, onAssign, captainId, onCaptain, strategy, onStrategy, round, now, started }) {
  const [activeSlot, setActiveSlot] = useState(null);
  const [modalTeamId, setModalTeamId] = useState('');
  const [makeCaptain, setMakeCaptain] = useState(false);
  const [rosterCache, setRosterCache] = useState({});
  const [rosterErrors, setRosterErrors] = useState({});
  const locked = started || Boolean(round && getRoundStart(round, now));
  const athleteData = Array.from({ length: 3 }, (_, index) => selected[index] || null);
  const strikerBreakdown = started && uid ? calculateArtilheiroBreakdown(round, uid) : null;
  const modalTeam = teams.find((team) => team.id === modalTeamId) || null;
  const roster = rosterCache[modalTeamId] || [];
  const rosterBusy = Boolean(modalTeamId && modalTeam?.espnTeamId && !Object.prototype.hasOwnProperty.call(rosterCache, modalTeamId) && !rosterErrors[modalTeamId]);
  const modalAthleteId = activeSlot === null ? '' : selected[activeSlot]?.id || '';
  const groups = [
    ['Atacantes', roster.filter((player) => getPositionGroup(player.position) === 'attack')],
    ['Meias', roster.filter((player) => getPositionGroup(player.position) === 'midfield')],
    ['Zagueiros', roster.filter((player) => getPositionGroup(player.position) === 'defense')],
    ['Goleiros', roster.filter((player) => getPositionGroup(player.position) === 'goalkeeper')],
  ].filter(([, players]) => players.length);

  useEffect(() => {
    if (!modalTeamId || !modalTeam?.espnTeamId || Object.prototype.hasOwnProperty.call(rosterCache, modalTeamId) || rosterErrors[modalTeamId]) return undefined;
    let alive = true;
    const league = modalTeam.leagueCode || 'bra.1';
    fetch(`${ESPN}/${encodeURIComponent(league)}/teams/${encodeURIComponent(modalTeam.espnTeamId)}?enable=roster`)
      .then((response) => { if (!response.ok) throw new Error('ESPN'); return response.json(); })
      .then((payload) => {
        if (!alive) return;
        const athletes = (payload.team?.athletes || []).map((athlete) => ({ id: String(athlete.id), name: athlete.displayName, position: athlete.position?.abbreviation || '', jersey: athlete.jersey || '', headshot: getAthleteHeadshot(athlete) }))
          .sort((a, b) => positionRank(a.position) - positionRank(b.position) || a.name.localeCompare(b.name));
        setRosterCache((previous) => ({ ...previous, [modalTeamId]: athletes }));
      })
      .catch(() => { if (alive) setRosterErrors((previous) => ({ ...previous, [modalTeamId]: true })); });
    return () => { alive = false; };
  }, [modalTeamId, modalTeam, rosterCache, rosterErrors]);

  function openSlot(slot) {
    if (locked) return;
    setActiveSlot(slot);
    setModalTeamId(selectedTeams[slot] || '');
    setMakeCaptain(Boolean(selected[slot] && selected[slot].id === captainId));
  }

  function chooseTeam(team) {
    if (activeSlot === null || locked || selectedTeams[activeSlot] === team.id) return;
    const apply = () => {
      onChooseTeam(activeSlot, team.id);
      setModalTeamId(team.id);
    };
    if (selected[activeSlot]) {
      Alert.alert('Trocar o clube desta vaga?', 'O jogador escolhido nesta vaga será removido. As outras duas escolhas serão mantidas.', [
        { text: 'Cancelar', style: 'cancel' },
        { text: 'Trocar clube', style: 'destructive', onPress: apply },
      ]);
    } else apply();
  }

  function retryRoster() {
    setRosterErrors((previous) => { const next = { ...previous }; delete next[modalTeamId]; return next; });
    setRosterCache((previous) => { const next = { ...previous }; delete next[modalTeamId]; return next; });
  }

  function toggleCaptainSwitch(value) {
    setMakeCaptain(value);
    if (modalAthleteId) onCaptain(value ? modalAthleteId : captainId === modalAthleteId ? '' : captainId);
  }

  function chooseAthlete(athlete) {
    if (activeSlot === null || locked) return;
    onAssign(activeSlot, athlete, makeCaptain, modalTeam);
    setActiveSlot(null);
  }

  return <View style={styles.strikerCard}>
    <View style={styles.strikerHeading}><View style={styles.strikerMedal}><MaterialDesignIcons name="soccer-field" size={22} color="#102947" /></View><View style={styles.flex}><Text style={styles.strikerTitle}>TIME DE ARTILHEIROS DA RODADA</Text><Text style={styles.strikerSub}>Escolha cada jogador e clube de forma independente.</Text></View><Text style={styles.pickCount}>{selected.filter(Boolean).length}/3</Text></View>
    <View style={[styles.pitch, started && styles.pitchLive]}>
      <View style={styles.pitchOuterLine} /><View style={styles.pitchHalfLine} /><View style={styles.pitchCircle} /><View style={styles.pitchGoalTop} /><View style={styles.pitchGoalBottom} />
      {[0, 1, 2].map((slot) => {
        const player = athleteData[slot];
        const isCaptain = player && captainId === player.id;
        const playerScore = strikerBreakdown?.players.find((entry) => entry.id === player?.id);
        return <Pressable key={slot} accessibilityRole="button" accessibilityLabel={player ? `Editar ${player.name}${isCaptain ? ', capitão' : ''}${started ? `, ${playerScore?.goals || 0} gols, ${playerScore?.points || 0} pontos` : ''}` : `Escolher jogador ${slot + 1}`} accessibilityHint="Abre a escolha do time e do atleta" onPress={() => openSlot(slot)} style={[styles.pitchSlot, started && styles.pitchSlotLive, styles[`pitchSlot${slot}`], started && styles[`pitchSlotLive${slot}`], isCaptain && styles.pitchSlotCaptain, !player && styles.pitchSlotEmpty, locked && styles.actionLocked]}>
          {player ? <><AthletePortrait athlete={player} size={38} /><Text numberOfLines={1} style={styles.pitchPlayerName}>{shortName(player.name)}</Text><Text numberOfLines={1} style={styles.pitchJersey}>{player.teamName || "Clube"} · #{player.jersey || "—"}</Text>{started && <View style={[styles.pitchPlayerStats, isCaptain && styles.pitchPlayerStatsCaptain]}><Text style={[styles.pitchGoalsText, isCaptain && styles.pitchStatsCaptainText]}>{playerScore?.goals || 0} GOL{playerScore?.goals === 1 ? '' : 'S'}{strategy === 'garcom' && isCaptain && playerScore?.assists ? ` · ${playerScore.assists} AST` : ''}</Text><Text style={[styles.pitchPointsText, isCaptain && styles.pitchStatsCaptainText]}>{playerScore?.points > 0 ? '+' : ''}{playerScore?.points || 0} PTS</Text></View>}</> : <><MaterialDesignIcons name="plus" size={19} color="#9EBAD6" /><Text style={styles.pitchEmptyText}>JOGADOR {slot + 1}</Text></>}
          {player && <Pressable accessibilityRole="button" accessibilityLabel={isCaptain ? `Remover capitão ${player.name}` : `Definir ${player.name} como capitão`} disabled={locked} onPress={(event) => { event.stopPropagation?.(); onCaptain(isCaptain ? '' : player.id); }} style={[styles.pitchCaptainButton, isCaptain && styles.pitchCaptainButtonActive]}><Text style={[styles.pitchCaptainText, isCaptain && styles.pitchCaptainTextActive]}>C</Text></Pressable>}
        </Pressable>;
      })}
    </View>


    <View style={styles.strategyHeader}><Text style={styles.formLabel}>ESTRATÉGIA DO CAPITÃO</Text><Text style={styles.captainHint}>{captainId ? `${athleteData.find((player) => player?.id === captainId)?.name || 'Capitão'} · use o botão C no campo para trocar` : 'Use C no campo ou marque capitão ao escolher o atleta'}</Text></View>
    <View style={styles.strategyList}>{STRATEGIES.map((item) => <Pressable key={item.id} disabled={locked} onPress={() => onStrategy(item.id)} style={[styles.strategyOption, strategy === item.id && styles.strategySelected, locked && styles.actionLocked]}><View style={[styles.strategyIcon, strategy === item.id && styles.strategyIconSelected]}><MaterialDesignIcons name={item.icon} size={17} color={strategy === item.id ? '#102947' : '#BCD0E5'} /></View><View style={styles.flex}><Text style={styles.strategyName}>{item.name}</Text><Text style={styles.strategyDetail}>{item.detail}</Text></View>{strategy === item.id && <MaterialDesignIcons name="check-circle" size={19} color="#B7F378" />}</Pressable>)}</View>
    {started && athleteData.filter(Boolean).length === 3 && captainId && <StrikerScoreboard breakdown={strikerBreakdown} />}
    {started && <Text style={styles.lockedNote}>Trio e estratégia definidos. As escolhas ficam travadas durante a rodada.</Text>}

    <Modal visible={activeSlot !== null} transparent animationType="fade" onRequestClose={() => setActiveSlot(null)}>
      <View style={styles.athleteModalBackdrop}><View style={styles.athleteModal}>
        <View style={styles.athleteModalHeader}><View style={styles.flex}><Text style={styles.athleteModalTitle}>{activeSlot === null ? 'Escolher jogador' : `Jogador ${activeSlot + 1} do trio`}</Text><Text style={styles.athleteModalSubtitle}>Selecione o time e depois um atleta do elenco.</Text></View><Pressable accessibilityRole="button" accessibilityLabel="Fechar" onPress={() => setActiveSlot(null)} style={styles.modalClose}><MaterialDesignIcons name="close" size={20} color="#E8F0FA" /></Pressable></View>
        <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
          <Text style={styles.modalSectionLabel}>CLUBE DO JOGADOR {activeSlot === null ? '' : activeSlot + 1}</Text>
          <View style={styles.modalTeams}>{teams.map((team) => <Pressable key={team.id} disabled={locked} onPress={() => chooseTeam(team)} style={[styles.modalTeam, selectedTeams[activeSlot] === team.id && styles.modalTeamSelected, locked && styles.actionLocked]}><TeamLogo team={team} size={25} /><Text numberOfLines={1} style={styles.modalTeamName}>{team.name}</Text>{selectedTeams[activeSlot] === team.id && <MaterialDesignIcons name="check-circle" size={15} color="#B9F276" />}</Pressable>)}</View>
          {!!modalTeamId && <View style={styles.captainSwitchRow}><View style={styles.flex}><Text style={styles.captainSwitchTitle}>Capitão</Text><Text style={styles.captainSwitchCopy}>{modalAthleteId ? 'Definir jogador selecionado como capitão' : 'O atleta escolhido nesta vaga será o capitão'}</Text></View><Switch value={makeCaptain} disabled={locked} onValueChange={toggleCaptainSwitch} trackColor={{ false: '#40556B', true: '#668C4A' }} thumbColor={makeCaptain ? '#C9F58F' : '#D5DFE9'} /></View>}
          {rosterBusy ? <View style={styles.modalRosterState}><ActivityIndicator color="#A6ED6A" /><Text style={styles.modalRosterStateText}>Carregando o elenco…</Text></View>
            : !modalTeamId ? <Text style={styles.modalRosterEmpty}>Escolha um clube para ver o elenco desta vaga.</Text>
              : rosterErrors[modalTeamId] ? <Pressable onPress={retryRoster} style={styles.rosterRetry}><Text style={styles.rosterRetryText}>Não foi possível carregar o elenco. Tocar para tentar novamente.</Text></Pressable>
                : !modalTeam?.espnTeamId ? <Text style={styles.modalRosterEmpty}>Este clube não possui elenco ESPN disponível.</Text>
                : !roster.length ? <Text style={styles.modalRosterEmpty}>Nenhum jogador disponível para este clube.</Text>
                : groups.map(([label, players]) => <View key={label} style={styles.rosterGroup}><Text style={styles.rosterGroupTitle}>{label}</Text>{players.map((athlete) => {
                  const currentSlot = selected[activeSlot]?.id === athlete.id;
                  const elsewhere = selected.some((player, index) => player?.id === athlete.id && index !== activeSlot);
                  return <Pressable key={athlete.id} accessibilityRole="button" accessibilityState={{ selected: currentSlot, disabled: locked || elsewhere }} disabled={locked || elsewhere} onPress={() => chooseAthlete(athlete)} style={[styles.athleteRow, currentSlot && styles.athleteSelected, elsewhere && styles.athleteAlreadyUsed, locked && styles.actionLocked]}><View style={[styles.athleteCheck, currentSlot && styles.athleteCheckActive]}>{currentSlot && <MaterialDesignIcons name="check" size={14} color="#102947" />}{elsewhere && <MaterialDesignIcons name="lock" size={12} color="#8499AD" />}</View><AthletePortrait athlete={athlete} size={42} /><View style={styles.athleteCopy}><Text numberOfLines={2} style={styles.athleteName}>{athlete.name}</Text><View style={styles.athleteMeta}><Text style={styles.athleteJersey}>{athlete.jersey ? "CAMISA " + athlete.jersey : "NÚMERO INDISPONÍVEL"}</Text>{currentSlot && <Text style={styles.athleteCurrent}>NO TIME</Text>}</View></View></Pressable>;
                })}</View>)}
        </ScrollView>
      </View></View>
    </Modal>
  </View>;
}

function StrikerScoreboard({ breakdown }) {
  const { players, points, complete, penalty, strategy } = breakdown;
  return <View style={{ marginHorizontal: 12, marginTop: 9, padding: 10, borderRadius: 10, backgroundColor: '#102C3D', borderWidth: 1, borderColor: '#426552' }}>
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}><Text style={{ color: '#AFC9B8', fontSize: 9, fontWeight: '900', letterSpacing: .5 }}>PONTOS DO TIME DE ARTILHEIROS</Text><Text style={{ color: points < 0 ? '#FF9A8E' : '#C6F38E', fontSize: 16, fontWeight: '900', fontVariant: ['tabular-nums'] }}>{points > 0 ? '+' : ''}{points} pts</Text></View>
    {players.map((player) => <View key={player.id} style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 5 }}><Text numberOfLines={1} style={{ flex: 1, color: '#D6E5D8', fontSize: 10 }}>{player.name || player.athleteName || 'Jogador'}{player.isCaptain ? ' · C' : ''} — {player.goals} gol{player.goals === 1 ? '' : 's'}{strategy === 'garcom' && player.isCaptain ? `, ${player.assists} assist.` : ''}</Text><Text style={{ color: '#C6F38E', fontSize: 10, fontWeight: '800' }}>{player.points > 0 ? '+' : ''}{player.points} pt{player.points === 1 || player.points === -1 ? '' : 's'}</Text></View>)}
    <Text style={{ color: '#B1C7B8', fontSize: 9, marginTop: 5 }}>{complete ? `Apuração concluída${penalty ? ` · penalidade ${penalty}` : ''}` : 'Apuração em andamento · sem penalidade até todos os jogos terminarem'}</Text>
  </View>;
}

function TeamLogo({ team, size = 34 }) {
  return team?.image || team?.logo ? <Image source={{ uri: team.image || team.logo }} resizeMode="contain" style={{ width: size, height: size }} /> : <View style={[styles.teamLogoFallback, { width: size, height: size }]}><MaterialDesignIcons name="shield-outline" size={size * .58} color="#91AAC5" /></View>;
}

function AthletePortrait({ athlete, size = 40 }) {
  return <View style={[styles.athletePortrait, { width: size, height: size, borderRadius: size / 2 }]}>
    <MaterialDesignIcons name="account" size={size * .58} color="#A8C0D7" />
    {athlete?.headshot ? <Image source={{ uri: athlete.headshot }} resizeMode="cover" style={[StyleSheet.absoluteFill, { borderRadius: size / 2 }]} /> : null}
  </View>;
}

function getRoundTeams(matches, teams) {
  const seen = new Set();
  return matches.flatMap((match) => match ? [match.homeTeam, match.awayTeam].filter(Boolean).map((id) => {
    const item = teams[id] || {};
    const home = match.homeTeam === id;
    return { id, name: (home ? match.homeTeamName : match.awayTeamName) || item.name || 'Clube', image: (home ? match.homeTeamImage : match.awayTeamImage) || item.image || '', espnTeamId: home ? match.apiHomeTeamId : match.apiAwayTeamId, leagueCode: match.apiLeagueCode || 'bra.1' };
  }) : []).filter((team) => !seen.has(team.id) && seen.add(team.id));
}

function getAthleteHeadshot(athlete) {
  const source = athlete?.headshot;
  const uri = typeof source === 'string' ? source : source?.href;
  return typeof uri === 'string' && /^https:\/\//i.test(uri) ? uri : '';
}

function toArray(value) { return Array.isArray(value) ? value : value && typeof value === 'object' ? Object.values(value) : []; }
function asInput(value) { return value === null || value === undefined ? '' : String(value); }
function teamName(id, teams, match) { const isHome = match?.homeTeam === id; return (isHome ? match?.homeTeamName : match?.awayTeamName) || teams?.[id]?.name || 'Time'; }
function matchSide(match, teams, home) {
  const id = home ? match?.homeTeam : match?.awayTeam;
  const prefix = home ? 'home' : 'away';
  return { id, name: match?.[`${prefix}TeamName`] || teams?.[id]?.name || (home ? 'Mandante' : 'Visitante'), image: match?.[`${prefix}TeamImage`] || match?.[`${prefix}TeamLogo`] || teams?.[id]?.image || teams?.[id]?.logo };
}
function getPositionGroup(position = '') {
  const value = String(position).toLowerCase();
  if (/^(f|fw|st|cf|lw|rw|forward|striker)/.test(value)) return 'attack';
  if (/^(m|mf|cm|dm|am|lm|rm|midfielder)/.test(value)) return 'midfield';
  if (/^(d|df|cb|lb|rb|defender)/.test(value)) return 'defense';
  if (/^(g|gk|keeper|goalkeeper)/.test(value)) return 'goalkeeper';
  return 'midfield';
}
function positionRank(position) { return ({ attack: 0, midfield: 1, defense: 2, goalkeeper: 3 })[getPositionGroup(position)]; }
function scoreValue(value) {
  if (value === undefined || value === null || value === '') return null;
  const score = Number(value);
  return Number.isInteger(score) && score >= 0 ? score : null;
}
function hasResult(match) { return scoreValue(match?.finalResult?.homeScore) !== null && scoreValue(match?.finalResult?.awayScore) !== null; }
function hasLiveScore(score) { return scoreValue(score?.home) !== null && scoreValue(score?.away) !== null; }
function getMatchState(match, officialResult) {
  if (officialResult) return { kind: 'finished', label: 'TEMPO REGULAR ENCERRADO' };
  if (match?.liveStatus === 'FT') return { kind: 'finished', label: match.needsManualReview ? 'FIM · REVISAR 90′' : 'ENCERRADO' };
  if (match?.liveStatus === 'HT') return { kind: 'break', label: 'INTERVALO' };
  if (match?.liveStatus === 'LIVE') {
    const period = Number(match.livePeriod ?? match.elapsed);
    const periodLabel = period === 1 ? '1ºT' : period === 2 ? '2ºT' : 'AO VIVO';
    const clock = String(match.liveClock || '').trim();
    return { kind: 'live', label: `${periodLabel}${clock && clock !== '0:00' ? ` · ${clock}` : ''}` };
  }
  return null;
}
function hasPrediction(prediction) {
  return scoreValue(prediction?.homeScore) !== null && scoreValue(prediction?.awayScore) !== null;
}
function scorePrediction(result, prediction, isStar) {
  if (!result || !hasPrediction(prediction)) return null;
  const home = scoreValue(prediction.homeScore);
  const away = scoreValue(prediction.awayScore);
  const resultHome = scoreValue(result.homeScore);
  const resultAway = scoreValue(result.awayScore);
  if (resultHome === null || resultAway === null) return null;
  let points = home === resultHome && away === resultAway ? 3
    : Math.sign(home - away) === Math.sign(resultHome - resultAway) ? 1
      : home === resultAway && away === resultHome ? -1 : 0;
  if (isStar) points *= 2;
  return points;
}
function buildMatchLeaderboard(match, players, round, now) {
  const official = hasResult(match) ? match.finalResult : null;
  const live = ['LIVE', 'HT'].includes(match?.liveStatus) && hasLiveScore(match?.liveScore)
    ? { homeScore: match.liveScore.home, awayScore: match.liveScore.away }
    : null;
  const result = official || live;
  const deadline = getMatchDeadline(match, round);
  return players.map(({ playerId, name }) => {
    const regular = match?.predictions?.[playerId];
    const wildcard = match?.wildcardPredictions?.[playerId];
    const hasRegular = hasPrediction(regular);
    const hasWildcard = hasPrediction(wildcard);
    const regularPoints = result && hasRegular ? scorePrediction(result, regular, isStarPrediction(regular)) : null;
    const wildcardPoints = result && hasWildcard ? scorePrediction(result, wildcard, false) : null;
    const points = wildcardPoints !== null && (regularPoints === null || wildcardPoints > regularPoints) ? wildcardPoints : regularPoints;
    const guesses = [];
    if (hasRegular) guesses.push(`${isStarPrediction(regular) ? 'Estrela · ' : ''}${regular.homeScore} × ${regular.awayScore}`);
    if (hasWildcard) guesses.push(`Coringa · ${wildcard.homeScore} × ${wildcard.awayScore}`);
    const missed = !hasRegular && !hasWildcard && (Boolean(deadline && now >= deadline) || match?.liveStatus === 'FT' || Boolean(official));
    return { playerId, name, guesses, points, missed };
  }).sort((a, b) => (b.points ?? Number.NEGATIVE_INFINITY) - (a.points ?? Number.NEGATIVE_INFINITY) || a.name.localeCompare(b.name, 'pt-BR'));
}
function toManausTimestamp(value) {
  if (typeof value === 'number') return value;
  if (typeof value !== 'string' || !value) return 0;
  return new Date(/(?:Z|[+-]\d{2}:?\d{2})$/i.test(value) ? value : `${value}-04:00`).getTime() || 0;
}
function getMatchDeadline(match, round) { return toManausTimestamp(match?.timestamp) || toManausTimestamp(round?.finishTimestamp); }
function getRoundStart(round, now) {
  const deadlines = toArray(round?.matches).map((match) => getMatchDeadline(match, round)).filter(Boolean);
  return Boolean(deadlines.length && now >= Math.min(...deadlines));
}
function isLocked(match, round, now) { const deadline = getMatchDeadline(match, round); return !deadline || now >= deadline || hasResult(match); }
function formatCountdown(ms) {
  const hours = Math.floor(ms / 3600000);
  const minutes = Math.floor(ms % 3600000 / 60000);
  const seconds = Math.floor(ms % 60000 / 1000);
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}
function shortName(name = '') { return name.trim().split(/\s+/).slice(0, 2).join(' '); }
function getRoundNumber(round) {
  const value = round?.seqNumber ?? round?.roundNumber ?? round?.number ?? round?.num ?? round?.rodada;
  return Number.isFinite(Number(value)) && Number(value) > 0 ? Number(value) : null;
}
function normalizeSeasonStatus(status) {
  const value = String(status || '').trim().toLowerCase().replace(/[ -]/g, '_');
  return ({ active: 'em_andamento', open: 'em_andamento', draft: 'a_iniciar', preparation: 'a_iniciar', prepared: 'a_iniciar', complete: 'concluida', finished: 'concluida', closed: 'concluida' })[value] || value;
}
function readableSeasonStatus(status) {
  return ({ a_iniciar: 'A Iniciar', em_andamento: 'Em Andamento', concluida: 'Concluída' })[normalizeSeasonStatus(status)] || 'Não definida';
}
function cleanRoundName(value) {
  if (typeof value !== 'string' || !value.trim()) return '';
  const name = value.trim();
  return /-?[A-Za-z0-9_]{18,}/.test(name) ? '' : name;
}

const styles = StyleSheet.create({
  statusTableEmpty: { color: '#B8CADB', fontSize: 10, lineHeight: 15, padding: 16, alignSelf: 'flex-start' },
  matchMetaInfo: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 }, matchStateTag: { minHeight: 21, paddingHorizontal: 6, flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: 7, backgroundColor: 'rgba(42,59,76,.86)' }, matchStateLive: { backgroundColor: 'rgba(39,78,48,.88)' }, matchStateBreak: { backgroundColor: 'rgba(79,65,32,.9)' }, matchStateFinished: { backgroundColor: 'rgba(48,64,80,.9)' }, matchStateText: { color: '#D6E1EA', fontSize: 7, fontWeight: '900', letterSpacing: .25 }, matchStateTextLive: { color: '#D1F0AD' }, matchStateTextBreak: { color: '#F2D27B' }, matchStateTextFinished: { color: '#D4E0EC' }, matchScoreExact: { backgroundColor: 'rgba(25,65,43,.97)', borderColor: '#5B945C' }, matchScorePartial: { backgroundColor: 'rgba(70,59,27,.97)', borderColor: '#9A813A' }, matchScoreNegative: { backgroundColor: 'rgba(77,39,46,.97)', borderColor: '#A45361' }, liveMatchScore: { color: '#C6F38E' }, reviewScore: { color: '#FFD1A6', fontSize: 8, fontWeight: '900', textAlign: 'center' }, livePointsStrip: { minHeight: 32, marginTop: 8, paddingHorizontal: 9, flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 8, borderWidth: 1, borderColor: 'rgba(158,204,119,.27)', backgroundColor: 'rgba(29,65,47,.72)' }, livePointsCopy: { flex: 1, color: '#C0D5B7', fontSize: 7, fontWeight: '900', letterSpacing: .35 }, livePointsValue: { color: '#C8F58F', fontSize: 10, fontWeight: '900', fontVariant: ['tabular-nums'] }, liveWildcardUsed: { color: '#A8E5ED', fontSize: 7, fontWeight: '900' },
  roundSectionHead: { marginTop: 12, marginBottom: 8, flexDirection: 'row', alignItems: 'center', gap: 8 }, roundSectionCopy: { flex: 1 }, statusTableTrigger: { minHeight: 40, paddingHorizontal: 11, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, borderRadius: 10, borderWidth: 1, borderColor: '#55734D', backgroundColor: '#153A35' }, statusTableTriggerText: { color: '#D9F3B0', fontSize: 9, fontWeight: '900', letterSpacing: .45 },
  statusTableBackdrop: { flex: 1, justifyContent: 'center', padding: 10, backgroundColor: 'rgba(1,7,18,.86)' }, statusTableModal: { maxHeight: '94%', overflow: 'hidden', padding: 13, borderRadius: 18, borderWidth: 1, borderColor: '#3C5F7D', backgroundColor: '#0B203B' }, statusTableModalHead: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingBottom: 11, borderBottomWidth: 1, borderBottomColor: 'rgba(190,213,238,.16)' }, statusTableTitle: { color: '#F2F7FC', fontSize: 18, fontWeight: '900' }, statusTableSubtitle: { color: '#A9BED3', fontSize: 10, marginTop: 4 }, statusTablePrivacy: { color: '#C0D0E0', fontSize: 10, lineHeight: 15, marginVertical: 10 }, predictionTableScroll: { paddingBottom: 7 }, predictionTableRow: { flexDirection: 'row', minHeight: 62, borderBottomWidth: 1, borderBottomColor: 'rgba(172,197,219,.13)' }, predictionTableHeaderCell: { backgroundColor: '#123252' }, predictionTablePlayerCell: { width: 132, minHeight: 62, justifyContent: 'center', paddingHorizontal: 9, borderRightWidth: 1, borderRightColor: 'rgba(172,197,219,.12)' }, predictionTableMatchCell: { width: 112, minHeight: 62, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6, borderRightWidth: 1, borderRightColor: 'rgba(172,197,219,.12)' }, predictionTableStrikerCell: { width: 192, minHeight: 62, justifyContent: 'center', paddingHorizontal: 8, borderRightWidth: 1, borderRightColor: 'rgba(172,197,219,.12)' }, predictionTableHeaderText: { color: '#C7D9E9', fontSize: 8, fontWeight: '900', letterSpacing: .45 }, predictionTableCrews: { flexDirection: 'row', alignItems: 'center', gap: 5 }, predictionTableVersus: { color: '#A9C0D4', fontSize: 10, fontWeight: '900' }, predictionTableMatchNames: { maxWidth: '100%', color: '#D4E4F1', fontSize: 8, fontWeight: '800', marginTop: 3, textAlign: 'center' }, predictionTablePlayerName: { color: '#F1F6FB', fontSize: 10, lineHeight: 13, fontWeight: '900' }, predictionTablePlayerTeam: { color: '#A8BED2', fontSize: 8, marginTop: 3 }, predictionStatus: { minHeight: 30, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4 }, predictionStatusText: { color: '#C8E6A2', fontSize: 8, fontWeight: '900' }, predictionStatusUnknown: { color: '#9DB1C5', fontSize: 13, fontWeight: '900' }, predictionGuessLine: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 3, marginVertical: 1 }, predictionGuessScore: { color: '#F2F7FC', fontSize: 11, fontWeight: '900', fontVariant: ['tabular-nums'] }, predictionGuessScoreWild: { color: '#A9E3EF', fontSize: 9, fontWeight: '800', fontVariant: ['tabular-nums'] }, predictionWildcardLabel: { color: '#9FE4F1', fontSize: 6, fontWeight: '900', letterSpacing: .15 }, predictionGuessUnused: { opacity: .56 }, predictionGuessPoints: { color: '#C8F58F', fontSize: 9, fontWeight: '900', marginTop: 3 }, predictionStrikerLine: { paddingVertical: 2 }, predictionStrikerName: { color: '#F2F6FB', fontSize: 9, fontWeight: '800' }, predictionStrikerTeam: { color: '#A8C3D3', fontSize: 8, marginTop: 1 }, predictionStrikerStrategy: { color: '#D7F0B0', fontSize: 8, fontWeight: '900', marginTop: 3 }, statusTableLegend: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 12, paddingTop: 9 }, statusLegendItem: { flexDirection: 'row', alignItems: 'center', gap: 4 }, statusLegendText: { color: '#AEC1D3', fontSize: 8 }, predictionTableBody: { maxHeight: 430 },
  roundPointsBar: { minHeight: 70, marginBottom: 12, paddingHorizontal: 13, paddingVertical: 10, flexDirection: 'row', alignItems: 'center', gap: 11, borderRadius: 13, borderWidth: 1, borderColor: '#446A50', backgroundColor: '#102D38' }, roundPointsIcon: { width: 38, height: 38, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: '#1B463D' }, roundPointsCopy: { flex: 1 }, roundPointsLabel: { color: '#D7E7D7', fontSize: 9, fontWeight: '900', letterSpacing: .45 }, roundPointsDetail: { color: '#B0C7B5', fontSize: 10, marginTop: 4 }, roundPointsValue: { color: '#C8F58F', fontSize: 27, lineHeight: 31, fontWeight: '900', fontVariant: ['tabular-nums'] }, roundPointsNegative: { color: '#FFA397' }, roundPointsUnit: { fontSize: 12 },
  pitchLive: { height: 226 }, pitchSlotLive: { width: 112, height: 102, borderRadius: 13, paddingHorizontal: 5 }, pitchSlotLive0: { left: '50%', marginLeft: -56 }, pitchSlotLive1: { left: '22%', marginLeft: -56 }, pitchSlotLive2: { left: '78%', marginLeft: -56 }, pitchPlayerStats: { width: '100%', minHeight: 23, marginTop: 4, paddingHorizontal: 5, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 3, borderRadius: 7, borderWidth: 1, borderColor: 'rgba(220,241,216,.27)', backgroundColor: 'rgba(5,28,34,.88)' }, pitchPlayerStatsCaptain: { borderColor: '#FFF0A8', backgroundColor: '#EFCF68' }, pitchGoalsText: { flex: 1, color: '#E5F2E6', fontSize: 8, fontWeight: '900' }, pitchPointsText: { color: '#C8F58F', fontSize: 9, fontWeight: '900', fontVariant: ['tabular-nums'] }, pitchStatsCaptainText: { color: '#172F3B' },
  safe: { flex: 1, backgroundColor: '#071735' }, flex: { flex: 1 }, content: { paddingHorizontal: 16, paddingTop: 10, paddingBottom: 28 }, loading: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12 }, loadingText: { color: '#C2D2E2', fontSize: 13, fontWeight: '700' },
  topbar: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 16 }, backButton: { width: 42, height: 42, borderRadius: 13, borderWidth: 1, borderColor: '#365474', backgroundColor: '#102C4E', alignItems: 'center', justifyContent: 'center' }, topTitle: { flex: 1 }, kicker: { color: '#B5ED78', fontSize: 8, fontWeight: '900', letterSpacing: 1.1 }, title: { color: '#F2F6FB', fontSize: 27, lineHeight: 30, fontWeight: '900', letterSpacing: -.7 }, roundStamp: { minWidth: 53, minHeight: 48, borderRadius: 12, borderWidth: 1, borderColor: '#48703C', backgroundColor: '#173B32', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 7 }, roundStampLabel: { color: '#B6D1B3', fontSize: 7, fontWeight: '900', letterSpacing: .7 }, roundStampValue: { color: '#D8FFAE', fontSize: 18, fontWeight: '900', fontVariant: ['tabular-nums'] },
  seasonStatusBar: { minHeight: 34, marginBottom: 12, paddingHorizontal: 10, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderRadius: 9, borderWidth: 1, borderColor: '#315747', backgroundColor: '#10342F' }, seasonStatusLabel: { color: '#AFC3D3', fontSize: 8, letterSpacing: .6, fontWeight: '900' }, seasonStatusValue: { color: '#C9F0A7', fontSize: 9, fontWeight: '900' },
  clockPanel: { minHeight: 92, padding: 14, borderRadius: 16, backgroundColor: '#12355A', borderWidth: 1, borderColor: '#416386', flexDirection: 'row', alignItems: 'center', overflow: 'hidden' }, clockPanelLive: { borderColor: '#E4B747', backgroundColor: '#302E24' }, clockCopy: { flex: 1 }, liveDot: { width: 7, height: 7, borderRadius: 5, backgroundColor: '#A6F16A', marginBottom: 7 }, clockStatus: { color: '#B7ED79', fontSize: 8, fontWeight: '900', letterSpacing: .75 }, clockRound: { color: '#F1F6FC', fontSize: 17, fontWeight: '900', marginTop: 4 }, clockDivider: { width: 1, height: 46, backgroundColor: 'rgba(207,224,240,.22)', marginHorizontal: 14 }, clockTimeWrap: { minWidth: 108, alignItems: 'flex-end' }, clockHint: { color: '#9EB5CD', fontSize: 7, fontWeight: '900', letterSpacing: .5 }, clockTime: { color: '#D7FFAA', fontSize: 20, fontWeight: '900', fontVariant: ['tabular-nums'], marginTop: 3 }, liveDeadlineNote: { color: '#AABCD0', fontSize: 9, lineHeight: 14, marginTop: 7, marginHorizontal: 3 },
  sectionHeader: { marginTop: 24, marginBottom: 10, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, sectionTitle: { color: '#F4F7FB', fontSize: 17, fontWeight: '900', letterSpacing: -.2 }, sectionSub: { color: '#91A8C1', fontSize: 10, marginTop: 3 },
  matchCard: { marginBottom: 10, padding: 12, borderRadius: 15, backgroundColor: 'rgba(13,37,67,.96)', borderWidth: 1, borderColor: '#28496A' }, matchStar: { borderColor: '#A9D866' }, matchWildcard: { borderColor: '#D5A943' }, matchLocked: { opacity: .88 }, matchMeta: { minHeight: 18, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }, matchTime: { color: '#93ABC3', fontSize: 9, fontWeight: '800', textTransform: 'uppercase' }, tags: { flexDirection: 'row', alignItems: 'center', gap: 5 }, starTag: { overflow: 'hidden', borderRadius: 5, backgroundColor: '#C8F18F', color: '#142B33', paddingHorizontal: 6, paddingVertical: 3, fontSize: 7, fontWeight: '900' }, wildTag: { overflow: 'hidden', borderRadius: 5, backgroundColor: '#F4C85E', color: '#392D11', paddingHorizontal: 6, paddingVertical: 3, fontSize: 7, fontWeight: '900' }, matchTeams: { flexDirection: 'row', alignItems: 'center', minHeight: 47 }, teamLabel: { width: 76, marginLeft: 7 }, awayLabel: { marginRight: 7, marginLeft: 0 }, teamText: { color: '#EAF1FA', fontSize: 10, lineHeight: 13, fontWeight: '800' }, sideLabel: { color: '#829DB9', fontSize: 7, fontWeight: '900', marginTop: 3 }, textRight: { textAlign: 'right' }, centerScore: { flex: 1, alignItems: 'center' }, vs: { color: '#67819C', fontSize: 15, fontWeight: '900' }, finalScore: { color: '#F8FAFC', fontSize: 18, fontWeight: '900', fontVariant: ['tabular-nums'] }, teamLogoFallback: { alignItems: 'center', justifyContent: 'center' }, scoreInputs: { marginTop: 10, padding: 8, borderRadius: 11, backgroundColor: 'rgba(4,17,36,.62)', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 }, scorePicker: { alignItems: 'center' }, scorePickerDisabled: { opacity: .52 }, scoreLabel: { color: '#AFC3D8', fontSize: 9, fontWeight: '900', letterSpacing: .45, marginBottom: 3 }, scoreStepper: { flexDirection: 'row', alignItems: 'center', gap: 4 }, stepButton: { width: 36, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 8, backgroundColor: '#1B4161' }, stepButtonPressed: { backgroundColor: '#2C638A', transform: [{ scale: .94 }] }, scoreInput: { minWidth: 30, padding: 0, color: '#F4F8FE', textAlign: 'center', fontSize: 24, lineHeight: 29, fontWeight: '900', fontVariant: ['tabular-nums'] }, scoreSeparator: { color: '#68839F', fontSize: 16, fontWeight: '900', paddingTop: 10 }, matchActions: { flexDirection: 'row', gap: 8, marginTop: 9 }, matchAction: { flex: 1, minHeight: 36, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, borderRadius: 9, borderWidth: 1, borderColor: '#345373', backgroundColor: '#112D4C' }, matchActionStar: { borderColor: '#C1EA79', backgroundColor: '#C1EA79' }, matchActionWild: { borderColor: '#F0C660', backgroundColor: '#F0C660' }, matchActionText: { color: '#C6D5E5', fontSize: 8, fontWeight: '900', letterSpacing: .35 }, matchActionActiveText: { color: '#152C3E' }, actionLocked: { opacity: .5 }, wildEditor: { marginTop: 10, paddingTop: 9, borderTopWidth: 1, borderColor: 'rgba(221,182,82,.25)' }, wildTitle: { color: '#F4D276', fontSize: 8, fontWeight: '900', letterSpacing: .55, textAlign: 'center' }, wildScores: { marginTop: 8, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 6 }, resultLine: { marginTop: 9, paddingTop: 8, borderTopWidth: 1, borderColor: 'rgba(171,194,218,.14)', flexDirection: 'row', alignItems: 'center', gap: 8 }, resultCaption: { color: '#91A8BF', fontSize: 7, fontWeight: '900' }, resultGuess: { flex: 1, color: '#E4EDF7', fontSize: 12, fontWeight: '800' }, viewButton: { flexDirection: 'row', alignItems: 'center', gap: 4, padding: 7, borderRadius: 7, backgroundColor: '#183957' }, viewButtonText: { color: '#BFD5EB', fontSize: 7, fontWeight: '900' },
  ruleBanner: { padding: 10, flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 10, borderWidth: 1, borderColor: 'rgba(227,188,86,.22)', backgroundColor: 'rgba(73,58,24,.34)' }, ruleCopy: { flex: 1, color: '#CBBF9C', fontSize: 10, lineHeight: 15 }, selectionSummary: { color: '#D5E2F0', fontSize: 10, fontWeight: '800', marginTop: 8 },
  specialChoices: { flexDirection: 'row', flexWrap: 'wrap', gap: 9, marginTop: 10 }, specialEmpty: { color: '#AFC2D6', fontSize: 11, lineHeight: 16, paddingVertical: 8 }, choiceCard: { flexGrow: 1, flexBasis: 155, minWidth: 145, padding: 11, borderRadius: 14, borderWidth: 1, backgroundColor: '#102C49' }, choiceCardStar: { borderColor: '#9E8C4C', backgroundColor: '#302E2A' }, choiceCardWild: { borderColor: '#4C8293', backgroundColor: '#102E42' }, choiceCardHead: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 8 }, choiceCardType: { fontSize: 10, fontWeight: '900', letterSpacing: .35 }, choiceCardTypeStar: { color: '#FFE08A' }, choiceCardTypeWild: { color: '#9FE4F1' }, choiceMatch: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 5 }, choiceSide: { flex: 1, alignItems: 'center', gap: 4 }, choiceTeamName: { minHeight: 27, color: '#EAF1FA', fontSize: 10, lineHeight: 13, fontWeight: '800', textAlign: 'center' }, choiceScore: { minWidth: 47, alignItems: 'center' }, choiceScoreText: { color: '#F7FAFE', fontSize: 15, fontWeight: '900', fontVariant: ['tabular-nums'] }, choiceVersus: { color: '#8EA6BF', fontSize: 12 },
  resultStats: { marginTop: 8, paddingTop: 8, gap: 6, borderTopWidth: 1, borderColor: 'rgba(171,194,218,.14)' }, predictionResult: { paddingHorizontal: 9, paddingVertical: 7, borderRadius: 9, borderWidth: 1, borderColor: 'rgba(171,194,218,.18)', backgroundColor: 'rgba(8,28,49,.62)' }, predictionResultUsed: { borderColor: '#B7D76D', backgroundColor: 'rgba(47,67,38,.7)' }, predictionResultTop: { flexDirection: 'row', alignItems: 'center', gap: 6 }, predictionResultLabel: { flex: 1, color: '#B8C9DA', fontSize: 9, fontWeight: '900', letterSpacing: .25 }, predictionResultPoints: { color: '#C8F292', fontSize: 12, fontWeight: '900', fontVariant: ['tabular-nums'] }, negativePoints: { color: '#FF988C' }, predictionResultBottom: { minHeight: 24, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 2 }, predictionResultGuess: { color: '#F4F8FD', fontSize: 14, fontWeight: '900', fontVariant: ['tabular-nums'] }, usedBadge: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 7, paddingVertical: 4, borderRadius: 7, backgroundColor: '#C6EF8E' }, usedBadgeText: { color: '#173524', fontSize: 8, fontWeight: '900', letterSpacing: .25 }, noResultPrediction: { color: '#A9BED3', fontSize: 10, lineHeight: 15, textAlign: 'center', paddingVertical: 5 },
  choicePredictions: { marginTop: 7, paddingTop: 6, gap: 2, borderTopWidth: 1, borderColor: 'rgba(211,231,243,.15)' }, choicePredictionRow: { minHeight: 24, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }, choicePredictionLabel: { color: '#AFC3D8', fontSize: 9, fontWeight: '900', letterSpacing: .25 }, choicePredictionScore: { color: '#F4F8FC', fontSize: 13, lineHeight: 17, fontWeight: '900', fontVariant: ['tabular-nums'] }, choicePredictionVersus: { color: '#9CB4CB', fontSize: 12 },
  strikerCard: { marginTop: 12, marginBottom: 18, overflow: 'hidden', borderRadius: 17, borderWidth: 1, borderColor: '#3D634E', backgroundColor: '#0C2A32' }, strikerHeading: { padding: 13, flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#123B3A' }, strikerMedal: { width: 38, height: 38, borderRadius: 12, backgroundColor: '#B9F274', alignItems: 'center', justifyContent: 'center' }, strikerTitle: { color: '#EAF7D9', fontSize: 12, fontWeight: '900', letterSpacing: .35 }, strikerSub: { color: '#BFD1C5', fontSize: 10, lineHeight: 14, marginTop: 3 }, pickCount: { color: '#D5F8A5', fontSize: 14, fontWeight: '900' }, pitch: { height: 198, margin: 12, borderRadius: 13, backgroundColor: '#176047', overflow: 'hidden', borderWidth: 1, borderColor: 'rgba(228,246,211,.48)' }, pitchOuterLine: { position: 'absolute', top: 8, left: 8, right: 8, bottom: 8, borderWidth: 1, borderColor: 'rgba(229,246,215,.43)', borderRadius: 5 }, pitchHalfLine: { position: 'absolute', top: 0, bottom: 0, width: 1, left: '50%', backgroundColor: 'rgba(229,246,215,.38)' }, pitchCircle: { position: 'absolute', width: 82, height: 82, borderRadius: 42, borderWidth: 1, borderColor: 'rgba(229,246,215,.38)', left: '50%', top: 58, marginLeft: -41 }, pitchGoalTop: { position: 'absolute', width: 34, height: 9, borderBottomWidth: 1, borderLeftWidth: 1, borderRightWidth: 1, borderColor: 'rgba(229,246,215,.45)', top: 8, left: '50%', marginLeft: -17 }, pitchGoalBottom: { position: 'absolute', width: 34, height: 9, borderTopWidth: 1, borderLeftWidth: 1, borderRightWidth: 1, borderColor: 'rgba(229,246,215,.45)', bottom: 8, left: '50%', marginLeft: -17 }, pitchSlot: { position: 'absolute', width: 94, height: 80, alignItems: 'center', justifyContent: 'center', borderRadius: 11, backgroundColor: 'rgba(8,35,51,.82)', borderWidth: 1, borderColor: 'rgba(226,242,221,.42)', paddingHorizontal: 5 }, pitchSlot0: { top: 10, left: '50%', marginLeft: -47 }, pitchSlot1: { bottom: 10, left: '22%', marginLeft: -47 }, pitchSlot2: { bottom: 10, left: '78%', marginLeft: -47 }, pitchSlotCaptain: { borderColor: '#E5C768', backgroundColor: 'rgba(44,55,34,.95)' }, pitchSlotEmpty: { borderStyle: 'dashed', backgroundColor: 'rgba(7,36,49,.46)' }, pitchCaptainButton: { position: 'absolute', top: 3, right: 3, width: 23, height: 23, borderRadius: 7, alignItems: 'center', justifyContent: 'center', backgroundColor: '#34566A', borderWidth: 1, borderColor: '#91B1C4' }, pitchCaptainButtonActive: { backgroundColor: '#F1CF68', borderColor: '#FFEAA0' }, pitchCaptainText: { color: '#F0F6FC', fontSize: 12, fontWeight: '900' }, pitchCaptainTextActive: { color: '#172B3C' }, playerDot: { width: 25, height: 25, borderRadius: 14, backgroundColor: '#1C6EB0', alignItems: 'center', justifyContent: 'center', marginBottom: 2 }, playerDotCaptain: { backgroundColor: '#F1CF68' }, pitchPlayerName: { color: '#F5F9F2', maxWidth: '100%', fontSize: 10, fontWeight: '900' }, pitchPlayerTeam: { color: '#C2DCC7', fontSize: 8, fontWeight: '900', marginTop: 1 }, pitchEmptyText: { color: '#AEC1D2', fontSize: 9, fontWeight: '900', marginTop: 2 }, goalChip: { position: 'absolute', top: 8, right: 11, minWidth: 70, borderRadius: 7, paddingHorizontal: 6, paddingVertical: 4, backgroundColor: '#143344', borderWidth: 1, borderColor: 'rgba(219,237,222,.36)' }, goalChipScored: { backgroundColor: '#D9F4AC', borderColor: '#F1FFD8' }, goalChipName: { color: '#E9F4E8', fontSize: 8, fontWeight: '900' }, goalChipResult: { color: '#C3D6C4', fontSize: 8, marginTop: 2 },
  athletePortrait: { alignItems: 'center', justifyContent: 'center', overflow: 'hidden', backgroundColor: '#214A60', borderWidth: 1, borderColor: '#7394A3' }, athleteCopy: { flex: 1, minWidth: 0, justifyContent: 'center', gap: 5 }, athleteMeta: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 }, athleteJersey: { color: '#D5F394', fontSize: 10, fontWeight: '900', letterSpacing: .35 }, athleteCurrent: { color: '#A8C6F0', fontSize: 9, fontWeight: '900' }, pitchJersey: { color: '#E0F5B8', fontSize: 9, fontWeight: '900', letterSpacing: .25, marginTop: 2 },
  formLabel: { color: '#9EB6CC', fontSize: 10, fontWeight: '900', letterSpacing: .55, marginHorizontal: 13, marginTop: 6, marginBottom: 7 }, chosenRoster: { marginHorizontal: 14, color: '#C5E3C1', fontSize: 11, fontWeight: '700' }, captainHint: { color: '#A9C0B2', fontSize: 10, lineHeight: 15, marginHorizontal: 13, marginTop: -3, marginBottom: 8 }, strategyHeader: { marginTop: 12 }, strategyList: { marginHorizontal: 12, gap: 7 }, strategyOption: { minHeight: 58, paddingHorizontal: 10, paddingVertical: 9, flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 10, borderWidth: 1, borderColor: '#315147', backgroundColor: 'rgba(11,40,43,.6)' }, strategySelected: { borderColor: '#92C66C', backgroundColor: '#153F3D' }, strategyIcon: { width: 34, height: 34, borderRadius: 10, backgroundColor: '#203F43', alignItems: 'center', justifyContent: 'center' }, strategyIconSelected: { backgroundColor: '#B9F274' }, strategyName: { color: '#E6F1E3', fontSize: 11, fontWeight: '900' }, strategyDetail: { color: '#B4C9BC', fontSize: 10, lineHeight: 14, marginTop: 2 }, lockedNote: { color: '#A3B7A8', fontSize: 10, lineHeight: 15, padding: 13 },
  athleteModalBackdrop: { flex: 1, justifyContent: 'center', backgroundColor: 'rgba(1,7,18,.82)', paddingHorizontal: 16, paddingVertical: 24 }, athleteModal: { maxHeight: '88%', borderRadius: 18, borderWidth: 1, borderColor: '#426384', backgroundColor: '#102A49', padding: 14 }, athleteModalHeader: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingBottom: 12, borderBottomWidth: 1, borderColor: 'rgba(190,213,238,.16)' }, athleteModalTitle: { color: '#F0F6FC', fontSize: 17, fontWeight: '900' }, athleteModalSubtitle: { color: '#AAC0D6', fontSize: 11, lineHeight: 15, marginTop: 4 }, modalSectionLabel: { color: '#B5ED78', fontSize: 10, fontWeight: '900', letterSpacing: .7, marginTop: 13, marginBottom: 7 }, modalTeams: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 }, modalTeam: { minHeight: 42, width: '48%', flexDirection: 'row', alignItems: 'center', gap: 7, borderRadius: 10, borderWidth: 1, borderColor: '#355575', backgroundColor: '#153655', paddingHorizontal: 8 }, modalTeamSelected: { borderColor: '#B9F276', backgroundColor: '#20463C' }, modalTeamName: { flex: 1, color: '#E7F0F8', fontSize: 11, fontWeight: '800' }, captainSwitchRow: { minHeight: 58, marginTop: 11, paddingHorizontal: 10, flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 11, borderWidth: 1, borderColor: '#426552', backgroundColor: '#153C3A' }, captainSwitchTitle: { color: '#E7F5DC', fontSize: 12, fontWeight: '900' }, captainSwitchCopy: { color: '#AFC9B8', fontSize: 10, lineHeight: 14, marginTop: 2 }, modalRosterState: { minHeight: 100, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 10 }, modalRosterStateText: { color: '#C5D5E5', fontSize: 11 }, modalRosterEmpty: { color: '#A9BED3', fontSize: 11, lineHeight: 16, paddingVertical: 20, textAlign: 'center' }, rosterRetry: { marginTop: 12, padding: 14, borderRadius: 11, borderWidth: 1, borderColor: '#52724C', backgroundColor: '#173B37' }, rosterRetryText: { color: '#D2F0A4', fontSize: 11, lineHeight: 16, fontWeight: '800', textAlign: 'center' }, rosterGroup: { marginTop: 10, overflow: 'hidden', borderRadius: 11, borderWidth: 1, borderColor: '#315147' }, rosterGroupTitle: { color: '#C6F38E', fontSize: 11, fontWeight: '900', paddingHorizontal: 11, paddingVertical: 8, backgroundColor: '#163C39' }, athleteRow: { minHeight: 64, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', gap: 9, borderBottomWidth: 1, borderBottomColor: 'rgba(209,231,214,.08)', backgroundColor: '#102F3F' }, athleteSelected: { backgroundColor: 'rgba(158,224,105,.18)' }, athleteAlreadyUsed: { opacity: .42 }, athleteCheck: { width: 20, height: 20, borderRadius: 6, borderWidth: 1, borderColor: '#668A78', alignItems: 'center', justifyContent: 'center' }, athleteCheckActive: { backgroundColor: '#B9F274', borderColor: '#B9F274' }, athleteName: { color: '#F2F7FC', fontSize: 14, lineHeight: 18, fontWeight: '800' }, athletePosition: { color: '#A9C1B2', fontSize: 10, fontWeight: '800' },
  saveDock: { paddingHorizontal: 14, paddingTop: 10, paddingBottom: Platform.OS === 'android' ? 9 : 4, flexDirection: 'row', alignItems: 'center', gap: 12, borderTopWidth: 1, borderColor: '#254261', backgroundColor: '#091D39' }, saveDockCopy: { flex: 1 }, saveDockTitle: { color: '#E7F0FB', fontSize: 10, fontWeight: '900' }, saveDockHint: { color: '#A4B8CE', fontSize: 9, lineHeight: 12, marginTop: 3 }, saveButton: { minWidth: 111, minHeight: 46, paddingHorizontal: 15, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 9, borderRadius: 12, backgroundColor: '#B8F273', borderBottomWidth: 3, borderBottomColor: '#77B94D' }, saveButtonText: { color: '#122D44', fontSize: 11, fontWeight: '900', letterSpacing: .5 }, saveDisabled: { opacity: .55 }, pressed: { opacity: .8, transform: [{ scale: .985 }] }, bottomSpace: { height: 12 },
  empty: { minHeight: 330, marginTop: 18, borderRadius: 17, borderWidth: 1, borderColor: '#2E4C6B', backgroundColor: 'rgba(13,38,69,.92)', alignItems: 'center', justifyContent: 'center', padding: 25 }, emptyTitle: { marginTop: 14, color: '#F1F6FC', fontSize: 19, fontWeight: '900' }, emptyCopy: { marginTop: 8, color: '#AFC2D6', fontSize: 11, lineHeight: 17, textAlign: 'center' }, secondaryButton: { marginTop: 20, borderRadius: 10, borderWidth: 1, borderColor: '#476989', paddingHorizontal: 16, paddingVertical: 11 }, secondaryButtonText: { color: '#D8E6F4', fontSize: 9, fontWeight: '900' },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(1,7,18,.8)', justifyContent: 'center', padding: 20 }, predictionModal: { maxHeight: '72%', borderRadius: 16, backgroundColor: '#102A49', borderWidth: 1, borderColor: '#426384', padding: 15 }, modalHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingBottom: 12, borderBottomWidth: 1, borderColor: 'rgba(190,213,238,.16)' }, modalTitle: { color: '#EAF2FB', fontSize: 13, fontWeight: '900' }, modalSub: { color: '#9DB4CD', fontSize: 9, marginTop: 4 }, modalClose: { width: 34, height: 34, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: '#1B3A5B' }, hiddenPredictions: { color: '#B8C9DB', fontSize: 11, lineHeight: 17, paddingVertical: 20, textAlign: 'center' }, modalList: { marginTop: 8 }, predictionLine: { minHeight: 48, flexDirection: 'row', alignItems: 'center', borderBottomWidth: 1, borderColor: 'rgba(190,213,238,.12)' }, predictionName: { color: '#D9E6F3', fontSize: 10, fontWeight: '700' }, predictionGuessDetail: { color: '#9DB4CD', fontSize: 8, marginTop: 3 }, predictionScore: { color: '#F4F8FD', fontSize: 13, fontWeight: '900', fontVariant: ['tabular-nums'] }, predictionMissed: { color: '#FF8E83' },
});
