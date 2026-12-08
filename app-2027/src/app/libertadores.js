import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { MaterialDesignIcons } from '@react-native-vector-icons/material-design-icons';
import { auth, onAuthStateChanged } from '../services/firebaseAuth';
import { database, onValue, ref } from '../services/firebaseDatabase';
import { calculateUserRoundScore } from '../utils/restaUm';

const SEASON = '2027';

export default function LibertadoresScreen() {
  const router = useRouter();
  const [uid, setUid] = useState(null);
  const [edition, setEdition] = useState({});
  const [rounds, setRounds] = useState([]);
  const [users, setUsers] = useState({});
  const [teams, setTeams] = useState({});
  const [selectedPhase, setSelectedPhase] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => onAuthStateChanged(auth, (user) => {
    if (!user) { router.replace('/entrar'); return; }
    setUid(user.uid);
  }), [router]);

  useEffect(() => {
    if (!uid) return undefined;
    let alive = true;
    const unsubscribers = [
      onValue(ref(database, `tournaments/libertadores/${SEASON}`), (snapshot) => { if (alive) { setEdition(snapshot.val() || {}); setLoading(false); setError(false); } }, () => { if (alive) { setLoading(false); setError(true); } }),
      onValue(ref(database, `seasons/${SEASON}/rounds`), (snapshot) => { if (alive) setRounds(Object.entries(snapshot.val() || {}).map(([id, round]) => ({ id, ...round })).sort((a, b) => Number(a.roundNumber || a.seqNumber || 0) - Number(b.roundNumber || b.seqNumber || 0))); }, () => {}),
      onValue(ref(database, 'users'), (snapshot) => { if (alive) setUsers(snapshot.val() || {}); }, () => {}),
      onValue(ref(database, 'teams'), (snapshot) => { if (alive) setTeams(snapshot.val() || {}); }, () => {}),
    ];
    return () => { alive = false; unsubscribers.forEach((unsubscribe) => unsubscribe()); };
  }, [uid]);

  const participants = useMemo(() => asIds(edition.participants), [edition.participants]);
  const phases = useMemo(() => normalizePhases(edition.phases), [edition.phases]);
  const currentPhase = phases.find((phase) => phase.status === 'active') || phases.find((phase) => phase.status !== 'complete') || phases[phases.length - 1] || null;
  const currentPhaseIndex = phases.findIndex((phase) => phase.id === currentPhase?.id);
  const currentPhasePool = currentPhase ? currentPhase.participantIds.length ? currentPhase.participantIds : currentPhaseIndex === 0 || !currentPhase.advancementRequired ? participants : [] : [];
  const userPlaysCurrentPhase = currentPhasePool.includes(uid) || currentPhase?.matches.some((match) => [match.player1Id, match.player2Id].includes(uid));
  const eliminatedPhase = [...phases].reverse().find((phase, index) => {
    const phaseIndex = phases.length - 1 - index;
    const pool = phase.participantIds.length ? phase.participantIds : phaseIndex === 0 || !phase.advancementRequired ? participants : [];
    return phase.status === 'complete' && phase.advancementConfirmed && pool.includes(uid) && !phase.qualifiedIds.includes(uid);
  });
  const visiblePhase = phases.find((phase) => phase.id === selectedPhase) || currentPhase;
  const visiblePhaseIndex = phases.findIndex((phase) => phase.id === visiblePhase?.id);
  const visiblePool = visiblePhase ? visiblePhase.participantIds.length ? visiblePhase.participantIds : visiblePhaseIndex === 0 || !visiblePhase.advancementRequired ? participants : [] : [];
  const userEliminated = visiblePhase?.status === 'complete' && visiblePhase.advancementConfirmed && visiblePool.includes(uid) && !visiblePhase.qualifiedIds.includes(uid);
  const liveRoundIds = useMemo(() => new Set(rounds.filter((round) => Number(round.status) === 1).map((round) => round.id)), [rounds]);

  function profileName(playerId) { return users[playerId]?.name || users[playerId]?.customTeamName || 'A definir'; }
  function teamName(playerId) { const profile = users[playerId] || {}; const teamId = profile.teamId || (typeof profile.team === 'string' ? profile.team : profile.team?.id); return profile.customTeamName || profile.teamName || teams[teamId]?.name || ''; }
  function shieldUri(playerId) { const profile = users[playerId] || {}; const teamId = profile.teamId || (typeof profile.team === 'string' ? profile.team : profile.team?.id); return profile.useCustomShield && typeof profile.customShield === 'string' ? profile.customShield : profile.shieldUrl || profile.favoriteTeam?.logo || profile.teamImage || teams[teamId]?.image || teams[teamId]?.logo || ''; }

  return <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
    <View style={styles.header}>
      <Pressable accessibilityRole="button" accessibilityLabel="Voltar" onPress={() => router.back()} style={styles.back}><MaterialDesignIcons name="arrow-left" size={21} color="#F4F7FB" /></Pressable>
      <View style={styles.flex}><Text style={styles.title}>Libertadores</Text><Text style={styles.subtitle}>Fases, confrontos e campanha da edição.</Text></View>
      <MaterialDesignIcons name="trophy-variant-outline" size={24} color="#B9F276" />
    </View>
    <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
      {loading ? <View style={styles.state}><ActivityIndicator size="large" color="#B9F276" /><Text style={styles.muted}>Carregando a Libertadores…</Text></View>
        : error ? <View style={styles.notice}><MaterialDesignIcons name="cloud-alert-outline" size={20} color="#FF9E91" /><Text style={styles.noticeText}>Não foi possível carregar a Libertadores agora.</Text></View>
          : !participants.length && !phases.length ? <View style={styles.empty}><MaterialDesignIcons name="trophy-outline" size={30} color="#90A7C0" /><Text style={styles.emptyTitle}>Edição ainda não configurada</Text><Text style={styles.muted}>Os participantes e as fases aparecerão aqui quando forem definidos pelo administrador.</Text></View>
            : <>
              <View style={styles.hero}>
                <View style={styles.heroTop}><Text style={styles.kicker}>TEMPORADA {SEASON}</Text><View style={[styles.statusBadge, edition.status === 'active' && styles.statusLive, edition.status === 'complete' && styles.statusDone]}><View style={[styles.statusDot, edition.status === 'active' && styles.dotLive, edition.status === 'complete' && styles.dotDone]} /><Text style={styles.statusText}>{editionStatus(edition.status)}</Text></View></View>
                <Text style={styles.heroTitle}>{currentPhase?.name || 'Libertadores'}</Text>
                {uid && <View style={[styles.campaign, (eliminatedPhase || userEliminated) && !userPlaysCurrentPhase && styles.campaignOut, userPlaysCurrentPhase && styles.campaignIn]}><MaterialDesignIcons name={edition.status === 'complete' && edition.championUid === uid ? 'trophy' : eliminatedPhase && !userPlaysCurrentPhase ? 'close-circle-outline' : userPlaysCurrentPhase ? 'account-check-outline' : 'account-clock-outline'} size={17} color={edition.status === 'complete' && edition.championUid === uid ? '#F5D05A' : eliminatedPhase && !userPlaysCurrentPhase ? '#FF9E91' : userPlaysCurrentPhase ? '#B9F276' : '#FFD987'} /><Text style={[styles.campaignText, (eliminatedPhase || userEliminated) && !userPlaysCurrentPhase && styles.campaignTextOut, userPlaysCurrentPhase && styles.campaignTextIn]}>{edition.status === 'complete' && edition.championUid === uid ? 'Você é o campeão da Libertadores.' : eliminatedPhase && !userPlaysCurrentPhase ? `Você foi eliminado em ${eliminatedPhase.name}.` : userPlaysCurrentPhase ? `Você segue na disputa · ${currentPhase?.name || 'fase atual'}.` : 'Você não está classificado para a fase atual.'}</Text></View>}
                {!!edition.qualification?.criteria && <View style={styles.criteria}><Text style={styles.criteriaLabel}>CRITÉRIO DE CLASSIFICAÇÃO</Text><Text style={styles.criteriaText}>{edition.qualification.criteria}</Text></View>}
                {!!edition.championUid && edition.status === 'complete' && <View style={styles.champion}><MaterialDesignIcons name="trophy" size={18} color="#F5D05A" /><Text style={styles.championText}>CAMPEÃO · {profileName(edition.championUid)}</Text></View>}
              </View>

              <View style={styles.sectionHead}><View style={styles.flex}><Text style={styles.sectionTitle}>Fases da edição</Text><Text style={styles.muted}>Selecione uma fase para consultar a chave e o histórico.</Text></View><MaterialDesignIcons name="timeline-clock-outline" size={20} color="#AFC5DD" /></View>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.phaseTabs}>{phases.map((phase) => <Pressable key={phase.id} accessibilityRole="button" accessibilityState={{ selected: visiblePhase?.id === phase.id }} onPress={() => setSelectedPhase(phase.id)} style={[styles.phaseTab, visiblePhase?.id === phase.id && styles.phaseTabActive]}><Text numberOfLines={1} style={[styles.phaseTabName, visiblePhase?.id === phase.id && styles.phaseTabNameActive]}>{phase.name}</Text><Text style={styles.phaseTabStatus}>{phaseStatus(phase.status)}</Text></Pressable>)}</ScrollView>

              {visiblePhase ? <>
                <View style={styles.phaseHeader}><View style={styles.flex}><Text style={styles.phaseTitle}>{visiblePhase.name}</Text><Text style={styles.muted}>{phaseStatus(visiblePhase.status)} · {visiblePool.length || visiblePhase.matches.length * 2} participante(s)</Text></View><View style={[styles.statusBadge, visiblePhase.status === 'active' && styles.statusLive]}><Text style={styles.statusText}>{phaseStatus(visiblePhase.status)}</Text></View></View>
                {visiblePhase.advancementConfirmed && !!visiblePhase.qualifiedIds.length && <View style={styles.qualified}><MaterialDesignIcons name="arrow-right-circle-outline" size={17} color="#B9F276" /><Text style={styles.qualifiedText}>Classificados: {visiblePhase.qualifiedIds.map(profileName).join(' · ')}</Text></View>}
                {visiblePhase.matches.map((match, index) => <MatchCard key={match.id || index} match={match} format={visiblePhase.format} rounds={rounds} profileName={profileName} teamName={teamName} shieldUri={shieldUri} liveRoundIds={liveRoundIds} />)}
                {!visiblePhase.matches.length && <View style={styles.empty}><MaterialDesignIcons name="calendar-clock-outline" size={25} color="#90A7C0" /><Text style={styles.emptyTitle}>Confrontos a definir</Text><Text style={styles.muted}>A chave desta fase será organizada pelo administrador.</Text></View>}
              </> : <View style={styles.empty}><Text style={styles.emptyTitle}>Aguardando as fases</Text><Text style={styles.muted}>O administrador ainda não cadastrou etapas para a Libertadores.</Text></View>}
              <View style={styles.info}><MaterialDesignIcons name="history" size={17} color="#8FE6FF" /><Text style={styles.infoText}>O histórico desta edição fica disponível nas abas de cada fase, incluindo resultados e classificados confirmados.</Text></View>
            </>}
    </ScrollView>
  </SafeAreaView>;
}

function MatchCard({ match, format, rounds, profileName, teamName, shieldUri, liveRoundIds }) {
  const scores = resolveScores(match, format, rounds);
  const firstTotal = format === 'homeAway' ? add(scores.score1Ida, scores.score1Volta) : numberOrNull(scores.score1);
  const secondTotal = format === 'homeAway' ? add(scores.score2Ida, scores.score2Volta) : numberOrNull(scores.score2);
  const hasResult = firstTotal !== null && secondTotal !== null;
  const winner = !hasResult ? '' : firstTotal !== secondTotal ? firstTotal > secondTotal ? match.player1Id : match.player2Id : match.winnerId || '';
  const isLive = [match.roundId, match.roundIdIda, match.roundIdVolta].some((id) => id && liveRoundIds.has(id));
  return <View style={styles.matchCard}>
    <View style={styles.matchHeader}><Text style={styles.matchLabel}>CONFRONTO</Text><View style={[styles.matchState, isLive && styles.matchStateLive]}><View style={[styles.matchDot, isLive && styles.dotLive]} /><Text style={styles.matchStateText}>{isLive ? 'AO VIVO' : winner ? 'RESULTADO' : 'A SEGUIR'}</Text></View></View>
    <View style={styles.sides}>
      <Side id={match.player1Id} profileName={profileName} teamName={teamName} shieldUri={shieldUri} winner={winner} />
      <View style={styles.scoreBlock}>
        <Text style={styles.score}>{firstTotal ?? '—'}<Text style={styles.scoreX}> × </Text>{secondTotal ?? '—'}</Text>
        {format === 'homeAway' && <Text style={styles.legs}>Ida {scores.score1Ida ?? '—'} × {scores.score2Ida ?? '—'} · Volta {scores.score1Volta ?? '—'} × {scores.score2Volta ?? '—'}</Text>}
        {!!winner && <Text style={styles.winnerText}>Avança: {profileName(winner)}</Text>}
        {!winner && firstTotal !== null && secondTotal !== null && firstTotal === secondTotal && <Text style={styles.tieText}>Empate · aguardando critério ou confirmação do administrador</Text>}
      </View>
      <Side id={match.player2Id} profileName={profileName} teamName={teamName} shieldUri={shieldUri} winner={winner} />
    </View>
  </View>;
}

function Side({ id, profileName, teamName, shieldUri, winner }) {
  const uri = shieldUri(id);
  return <View style={[styles.side, id === winner && styles.sideWinner]}>{uri ? <Image source={{ uri }} resizeMode="contain" style={styles.shield} /> : <MaterialDesignIcons name="shield-outline" size={29} color="#90A7C0" />}<Text numberOfLines={2} style={styles.sideName}>{id ? profileName(id) : 'A definir'}</Text>{!!id && !!teamName(id) && <Text numberOfLines={1} style={styles.sideTeam}>{teamName(id)}</Text>}</View>;
}

function resolveScores(match, format, rounds) {
  const next = { ...match };
  const legs = format === 'homeAway' ? [['Ida', 'roundIdIda'], ['Volta', 'roundIdVolta']] : [['', 'roundId']];
  legs.forEach(([suffix, roundKey]) => {
    const round = rounds.find((item) => item.id === match[roundKey]);
    if (!round || ![1, 2].includes(Number(round.status))) return;
    next[`score1${suffix}`] = calculateUserRoundScore(round, match.player1Id, { includeLive: Number(round.status) === 1 });
    next[`score2${suffix}`] = calculateUserRoundScore(round, match.player2Id, { includeLive: Number(round.status) === 1 });
  });
  return next;
}
function asArray(value) { return Array.isArray(value) ? value.filter(Boolean) : Object.values(value || {}).filter(Boolean); }
function asIds(value) { return Array.isArray(value) ? value.filter(Boolean) : Object.entries(value || {}).filter(([, enabled]) => enabled !== false && enabled !== null).map(([id]) => id); }
function normalizePhases(value) { return asArray(value).map((phase) => ({ ...phase, id: String(phase.id || ''), name: String(phase.name || 'Fase'), status: phase.status || 'pending', format: phase.format === 'homeAway' ? 'homeAway' : 'single', participantIds: asIds(phase.participantIds), qualifiedIds: asIds(phase.qualifiedIds), advancementRequired: phase.advancementRequired === true, advancementConfirmed: phase.advancementConfirmed === true, matches: asArray(phase.matches) })); }
function phaseStatus(status) { return ({ pending: 'Aguardando', ready: 'Preparada', active: 'Em andamento', complete: 'Encerrada' })[status] || 'Aguardando'; }
function editionStatus(status) { return ({ pending: 'AGUARDANDO', ready: 'PREPARADA', active: 'EM ANDAMENTO', complete: 'CONCLUÍDA' })[status] || 'AGUARDANDO'; }
function numberOrNull(value) { return value === '' || value === undefined || value === null || !Number.isFinite(Number(value)) ? null : Number(value); }
function add(first, second) { const a = numberOrNull(first); const b = numberOrNull(second); return a === null || b === null ? null : a + b; }

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#06142F' }, header: { minHeight: 70, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, borderBottomWidth: 1, borderBottomColor: '#203A60' }, back: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center', borderRadius: 12, backgroundColor: '#102844' }, flex: { flex: 1, minWidth: 0 }, title: { color: '#F4F7FB', fontSize: 18, fontWeight: '900' }, subtitle: { color: '#A7BBD5', fontSize: 10, marginTop: 3 }, content: { padding: 16, paddingBottom: 30, gap: 14 }, state: { minHeight: 180, alignItems: 'center', justifyContent: 'center', gap: 10 }, muted: { color: '#9FB5CB', fontSize: 9, lineHeight: 14, marginTop: 4 }, hero: { gap: 13, padding: 15, borderRadius: 16, borderWidth: 1, borderColor: '#355574', backgroundColor: '#0C2547' }, heroTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, kicker: { color: '#B9F276', fontSize: 8, fontWeight: '900', letterSpacing: .8 }, statusBadge: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 9, paddingVertical: 6, borderRadius: 18, backgroundColor: '#26354B' }, statusLive: { backgroundColor: '#15372F' }, statusDone: { backgroundColor: '#342F24' }, statusDot: { width: 6, height: 6, borderRadius: 4, backgroundColor: '#FFD987' }, dotLive: { backgroundColor: '#B9F276' }, dotDone: { backgroundColor: '#F5D05A' }, statusText: { color: '#E2EAF2', fontSize: 7, fontWeight: '900' }, heroTitle: { color: '#F4F7FB', fontSize: 19, fontWeight: '900' }, campaign: { flexDirection: 'row', alignItems: 'center', gap: 7, padding: 10, borderRadius: 9, backgroundColor: '#302B23' }, campaignIn: { backgroundColor: '#15372F' }, campaignOut: { backgroundColor: '#38262E' }, campaignText: { flex: 1, color: '#FFD987', fontSize: 9, fontWeight: '800' }, campaignTextIn: { color: '#D7F7B9' }, campaignTextOut: { color: '#FFB5A9' }, criteria: { gap: 4, paddingTop: 10, borderTopWidth: 1, borderTopColor: 'rgba(153,182,211,.15)' }, criteriaLabel: { color: '#91A9C7', fontSize: 7, fontWeight: '900', letterSpacing: .5 }, criteriaText: { color: '#DAE5F0', fontSize: 9, lineHeight: 14 }, champion: { flexDirection: 'row', alignItems: 'center', gap: 7, padding: 10, borderRadius: 9, backgroundColor: '#342F24' }, championText: { color: '#FFE39A', fontSize: 9, fontWeight: '900' }, sectionHead: { flexDirection: 'row', alignItems: 'center', gap: 9 }, sectionTitle: { color: '#F2F6FA', fontSize: 14, fontWeight: '900' }, phaseTabs: { gap: 7 }, phaseTab: { minWidth: 100, maxWidth: 180, paddingHorizontal: 10, paddingVertical: 8, borderRadius: 10, borderWidth: 1, borderColor: '#29496B', backgroundColor: '#0C2547' }, phaseTabActive: { borderColor: '#55754D', backgroundColor: '#15372F' }, phaseTabName: { color: '#C7D5E3', fontSize: 9, fontWeight: '900' }, phaseTabNameActive: { color: '#D7F7B9' }, phaseTabStatus: { color: '#91A9C7', fontSize: 7, marginTop: 3 }, phaseHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 }, phaseTitle: { color: '#F2F6FA', fontSize: 14, fontWeight: '900' }, qualified: { flexDirection: 'row', alignItems: 'flex-start', gap: 7, padding: 10, borderRadius: 10, backgroundColor: '#15372F' }, qualifiedText: { flex: 1, color: '#D7F7B9', fontSize: 9, lineHeight: 14 }, matchCard: { gap: 10, padding: 12, borderRadius: 13, borderWidth: 1, borderColor: '#29496B', backgroundColor: '#0C2547' }, matchHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, matchLabel: { color: '#91A9C7', fontSize: 7, fontWeight: '900', letterSpacing: .6 }, matchState: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 7, paddingVertical: 5, borderRadius: 14, backgroundColor: '#26354B' }, matchStateLive: { backgroundColor: '#15372F' }, matchDot: { width: 5, height: 5, borderRadius: 3, backgroundColor: '#FFD987' }, matchStateText: { color: '#E1EAF3', fontSize: 7, fontWeight: '900' }, sides: { flexDirection: 'row', alignItems: 'center', gap: 6 }, side: { flex: 1, minWidth: 0, minHeight: 88, alignItems: 'center', justifyContent: 'center', gap: 5, padding: 6, borderRadius: 10 }, sideWinner: { backgroundColor: 'rgba(185,242,118,.08)' }, shield: { width: 32, height: 32 }, sideName: { color: '#EDF3F9', fontSize: 8, textAlign: 'center', fontWeight: '900' }, sideTeam: { color: '#8EA6C0', fontSize: 7, textAlign: 'center' }, scoreBlock: { alignItems: 'center', gap: 4, minWidth: 98 }, score: { color: '#F4F7FB', fontSize: 17, fontWeight: '900', textAlign: 'center' }, scoreX: { color: '#91A9C7', fontSize: 10 }, legs: { color: '#91A9C7', fontSize: 7, textAlign: 'center' }, winnerText: { color: '#B9F276', fontSize: 8, fontWeight: '900', textAlign: 'center' }, tieText: { color: '#FFD987', fontSize: 7, textAlign: 'center' }, empty: { alignItems: 'center', gap: 7, padding: 20, borderRadius: 13, borderWidth: 1, borderColor: '#29496B', backgroundColor: '#0C2547' }, emptyTitle: { color: '#E8EFF7', fontSize: 12, fontWeight: '900' }, info: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, padding: 11, borderRadius: 11, borderWidth: 1, borderColor: '#29496B', backgroundColor: '#0C2547' }, infoText: { flex: 1, color: '#AFC5DD', fontSize: 8, lineHeight: 13 }, notice: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: '#593F4B', backgroundColor: '#261F36' }, noticeText: { color: '#F1D6D9', fontSize: 10, lineHeight: 15 },
});
