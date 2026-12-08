import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { MaterialDesignIcons } from '@react-native-vector-icons/material-design-icons';
import { auth, onAuthStateChanged } from '../services/firebaseAuth';
import { database, get, onValue, ref } from '../services/firebaseDatabase';
import { calculateFormulaSeason, FORMULA_DEPRE_POINTS } from '../utils/formulaDepre';

const YEAR = '2027';
const PATH = `tournaments/formulaDepre/${YEAR}`;

export default function FormulaDepreScreen() {
  const router = useRouter();
  const [data, setData] = useState({});
  const [globalRounds, setGlobalRounds] = useState([]);
  const [members, setMembers] = useState({});
  const [profiles, setProfiles] = useState({});
  const [tab, setTab] = useState('drivers');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => onAuthStateChanged(auth, (user) => { if (!user) router.replace('/entrar'); }), [router]);
  useEffect(() => {
    const stops = [
      onValue(ref(database, PATH), (snapshot) => { setData(snapshot.val() || {}); setLoading(false); setError(false); }, () => { setLoading(false); setError(true); }),
      onValue(ref(database, `seasons/${YEAR}/members`), (snapshot) => setMembers(snapshot.val() || {}), () => {}),
      onValue(ref(database, `seasons/${YEAR}/rounds`), (snapshot) => setGlobalRounds(Object.entries(snapshot.val() || {}).map(([id, round]) => ({ id, ...(round || {}) }))), () => {}),
    ];
    return () => stops.forEach((stop) => stop());
  }, []);

  const eligibleIds = useMemo(() => Object.entries(members).filter(([, member]) => member?.eligible === true).map(([uid]) => uid), [members]);
  const visibleIds = useMemo(() => [...new Set([...eligibleIds, ...Object.keys(data.assignments || {}), ...Object.keys(data.standings || {})])], [eligibleIds, data]);
  useEffect(() => {
    let alive = true;
    Promise.all(visibleIds.map(async (uid) => [uid, (await get(ref(database, `users/${uid}`)).catch(() => null))?.val?.() || { name: uid }]))
      .then((entries) => { if (alive) setProfiles((current) => ({ ...current, ...Object.fromEntries(entries) })); });
    return () => { alive = false; };
  }, [visibleIds]);

  const eligiblePlayers = useMemo(() => eligibleIds.map((uid) => ({ uid, name: profiles[uid]?.name || uid, teamName: profiles[uid]?.customTeamName || '', customTeamName: profiles[uid]?.customTeamName || '' })), [eligibleIds, profiles]);
  const assignments = useMemo(() => Object.fromEntries(eligibleIds.map((uid) => [uid, Object.prototype.hasOwnProperty.call(data.assignments || {}, uid) ? data.assignments[uid] || '' : profiles[uid]?.formulaDepreTeamId || ''])), [eligibleIds, data.assignments, profiles]);
  const teams = useMemo(() => {
    const savedTeams = Array.isArray(data.teams) ? data.teams : Object.entries(data.teams || {}).map(([id, team]) => ({ id, ...(team || {}) }));
    const teamMap = Object.fromEntries(savedTeams.filter((team) => team?.id).map((team) => [team.id, team]));
    Object.values(assignments).filter(Boolean).forEach((teamId) => { if (!teamMap[teamId]) teamMap[teamId] = { id: teamId, name: `Escuderia ${teamId}` }; });
    return Object.values(teamMap);
  }, [data.teams, assignments]);
  const calculated = useMemo(() => calculateFormulaSeason(globalRounds, eligiblePlayers, assignments, teams), [globalRounds, eligiblePlayers, assignments, teams]);
  const standings = useMemo(() => eligiblePlayers.map((player) => {
    const current = calculated.standings[player.uid] || data.standings?.[player.uid] || {};
    return { ...current, userId: player.uid, displayName: current.displayName || player.customTeamName || player.name, teamId: assignments[player.uid] || current.teamId || '', totalFormulaPoints: Number(current.totalFormulaPoints || 0), wins: Number(current.wins || 0), podiums: Number(current.podiums || 0), isRegistered: Boolean(assignments[player.uid]) };
  }).sort((a, b) => b.totalFormulaPoints - a.totalFormulaPoints || b.wins - a.wins || a.displayName.localeCompare(b.displayName, 'pt-BR')), [eligiblePlayers, calculated, data.standings, assignments]);
  const constructors = useMemo(() => teams.map((team) => {
    const calculatedRow = calculated.constructors.find((entry) => entry.teamId === team.id) || {};
    const saved = (Array.isArray(data.constructors) ? data.constructors : Object.values(data.constructors || {})).find((entry) => entry.teamId === team.id) || {};
    const drivers = eligiblePlayers.filter((player) => assignments[player.uid] === team.id).map((player) => player.uid);
    return { ...saved, ...calculatedRow, teamId: team.id, teamName: team.name, totalFormulaPoints: Number(calculatedRow.totalFormulaPoints ?? saved.totalFormulaPoints ?? 0), wins: Number(calculatedRow.wins ?? saved.wins ?? 0), podiums: Number(calculatedRow.podiums ?? saved.podiums ?? 0), drivers };
  }).sort((a, b) => b.totalFormulaPoints - a.totalFormulaPoints || String(a.teamName).localeCompare(String(b.teamName), 'pt-BR')), [teams, calculated, data.constructors, eligiblePlayers, assignments]);
  const rounds = useMemo(() => Object.entries(calculated.rounds || {}).map(([id, round]) => ({ id, ...(round || {}) })).sort((a, b) => Number(b.roundNumber || 0) - Number(a.roundNumber || 0)), [calculated]);
  const statusValue = calculated.roundsProcessed ? data.status === 'complete' ? 'complete' : 'active' : data.status;
  const status = ({ pending: 'AGUARDANDO', ready: 'PREPARADA', active: 'EM ANDAMENTO', complete: 'CONCLUÍDA' })[statusValue] || (eligiblePlayers.length ? 'AGUARDANDO ESCALAÇÃO' : 'AGUARDANDO');
  const leader = standings[0];
  const participants = eligiblePlayers.length;
  const registeredCount = eligiblePlayers.filter((player) => assignments[player.uid]).length;
  const pendingCount = participants - registeredCount;
  const roundsProcessed = calculated.roundsProcessed || Number(data.roundsProcessed || 0);
  const lastUpdated = data.updatedAt ? new Date(Number(data.updatedAt)).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '';
  const teamById = useMemo(() => Object.fromEntries(teams.map((team) => [team.id, team])), [teams]);

  return <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
    <View style={styles.header}>
      <Pressable accessibilityRole="button" accessibilityLabel="Voltar" onPress={() => router.back()} style={styles.back}><MaterialDesignIcons name="arrow-left" size={21} color="#F4F7FB" /></Pressable>
      <View style={styles.flex}><Text style={styles.title}>Fórmula Deprê</Text><Text style={styles.subtitle}>Pilotos e construtores · temporada {YEAR}</Text></View>
      <MaterialDesignIcons name="flag-checkered" size={25} color="#8FE6FF" />
    </View>
    <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
      {loading ? <View style={styles.state}><ActivityIndicator color="#8FE6FF" /><Text style={styles.stateText}>Carregando a classificação…</Text></View> : error ? <View style={styles.notice}><MaterialDesignIcons name="cloud-alert-outline" size={19} color="#FFB5A9" /><Text style={styles.noticeText}>Não foi possível carregar a Fórmula Deprê. Confira sua conexão.</Text></View> : <>
        <View style={styles.hero}>
          <View style={styles.heroTop}><Text style={styles.seasonTag}>TEMPORADA {YEAR}</Text><View style={[styles.status, statusValue === 'active' && styles.statusLive, statusValue === 'complete' && styles.statusDone]}><View style={[styles.statusDot, statusValue === 'active' && styles.dotLive, statusValue === 'complete' && styles.dotDone]} /><Text style={styles.statusText}>{status}</Text></View></View>
          <Text style={styles.heroTitle}>{leader ? profileName(leader.userId || leader.uid, profiles, leader.displayName) : 'A temporada ainda não começou'}</Text>
          <Text style={styles.heroSub}>{leader ? 'LÍDER ENTRE OS PILOTOS' : 'Aguardando a escalação e os primeiros resultados'}</Text>
          <View style={styles.heroStats}><HeroStat value={roundsProcessed} label="RODADAS" /><HeroStat value={participants} label="PILOTOS APTOS" /><HeroStat value={registeredCount} label="CADASTRADOS" /><HeroStat value={pendingCount} label="PENDENTES" /></View>
          <Text style={styles.registrationSummary}>{registeredCount} piloto(s) com escuderia · {pendingCount} aguardando cadastro na Fórmula Deprê</Text>
          {leader && <Text style={styles.pointsRule}>LÍDER · {leader.totalFormulaPoints || 0} PONTOS F1</Text>}
          <Text style={styles.pointsRule}>PONTOS F1 · {FORMULA_DEPRE_POINTS.join(' · ')}</Text>
          {!!lastUpdated && <Text style={styles.updated}>Atualizado em {lastUpdated}</Text>}
        </View>

        <View style={styles.tabs}>
          <Pressable accessibilityRole="button" accessibilityState={{ selected: tab === 'drivers' }} onPress={() => setTab('drivers')} style={[styles.tab, tab === 'drivers' && styles.tabSelected]}><MaterialDesignIcons name="account-group-outline" size={16} color={tab === 'drivers' ? '#C8F0FF' : '#AFC1D2'} /><Text style={[styles.tabText, tab === 'drivers' && styles.tabTextSelected]}>Pilotos</Text></Pressable>
          <Pressable accessibilityRole="button" accessibilityState={{ selected: tab === 'teams' }} onPress={() => setTab('teams')} style={[styles.tab, tab === 'teams' && styles.tabSelected]}><MaterialDesignIcons name="flag-variant-outline" size={16} color={tab === 'teams' ? '#C8F0FF' : '#AFC1D2'} /><Text style={[styles.tabText, tab === 'teams' && styles.tabTextSelected]}>Construtores</Text></Pressable>
        </View>

        {tab === 'drivers' ? <>
          <View style={styles.tableHead}><Text style={styles.tableTitle}>Classificação dos pilotos</Text><Text style={styles.tableUnit}>PTS · VITÓRIAS · PÓDIOS</Text></View>
          {standings.map((entry, index) => <View key={entry.userId || entry.uid} style={[styles.standingRow, index === 0 && styles.rowLeader]}><Text style={[styles.rank, index === 0 && styles.rankFirst]}>{index + 1}</Text><View style={styles.flex}><Text numberOfLines={1} style={styles.driverName}>{profileName(entry.userId || entry.uid, profiles, entry.displayName)}</Text><Text numberOfLines={1} style={styles.teamName}>{entry.isRegistered ? teamById[entry.teamId]?.name || entry.teamId : 'Aguardando escuderia'}</Text><Text style={[styles.registrationTag, entry.isRegistered ? styles.registeredTag : styles.pendingTag]}>{entry.isRegistered ? 'CADASTRADO' : 'PENDENTE'}</Text></View><View style={styles.driverStats}><Text style={styles.points}>{entry.totalFormulaPoints || 0}</Text><Text style={styles.smallStat}>{entry.wins || 0}V · {entry.podiums || 0}P</Text></View></View>)}
          {!standings.length && <Empty text="A classificação dos pilotos aparecerá depois das primeiras rodadas elegíveis." />}
        </> : <>
          <View style={styles.tableHead}><Text style={styles.tableTitle}>Campeonato de construtores</Text><Text style={styles.tableUnit}>SOMA DOS PILOTOS</Text></View>
          {constructors.filter((team) => (team.drivers || []).length).map((team, index) => <View key={team.teamId} style={[styles.constructorRow, index === 0 && styles.rowLeader]}><View style={[styles.constructorMark, { backgroundColor: team.color || '#285D76' }]} /><Text style={[styles.rank, index === 0 && styles.rankFirst]}>{index + 1}</Text><View style={styles.flex}><Text numberOfLines={1} style={styles.driverName}>{team.teamName || 'Escuderia'}</Text><Text numberOfLines={2} style={styles.teamName}>{(team.drivers || []).map((uid) => profileName(uid, profiles, standings.find((row) => row.userId === uid)?.displayName)).join(' + ')}</Text></View><View style={styles.driverStats}><Text style={styles.points}>{team.totalFormulaPoints || 0}</Text><Text style={styles.smallStat}>{team.wins || 0}V · {team.podiums || 0}P</Text></View></View>)}
          {!constructors.some((team) => (team.drivers || []).length) && <Empty text="As escuderias serão classificadas conforme os pilotos acumularem pontos." />}
        </>}

        <View style={styles.sectionHead}><View style={styles.flex}><Text style={styles.tableTitle}>Resultados por rodada</Text><Text style={styles.sectionHint}>A ordem mostra a posição na rodada e os pontos F1 distribuídos.</Text></View><MaterialDesignIcons name="history" size={19} color="#8FE6FF" /></View>
        {rounds.slice(0, 5).map((round) => <RoundResult key={round.id} round={round} profiles={profiles} />)}
        {!rounds.length && <Empty text="Nenhuma rodada da Fórmula foi encerrada ainda." />}
        <Text style={styles.footnote}>A rodada considera a pontuação completa dos palpites, incluindo estrela, coringa e artilheiros. Empates mantêm a posição compartilhada e a distribuição de pontos salta a posição seguinte. Construtores somam os pontos dos seus pilotos.</Text>
      </>}
    </ScrollView>
  </SafeAreaView>;
}

function RoundResult({ round, profiles }) {
  const rows = Object.entries(round.results || {}).sort((a, b) => Number(a[1]?.rank || 99) - Number(b[1]?.rank || 99));
  return <View style={styles.roundCard}><View style={styles.roundHeader}><Text style={styles.roundTitle}>Rodada {round.roundNumber || '—'}</Text><Text style={styles.roundCount}>{rows.length} piloto(s)</Text></View>{rows.slice(0, 5).map(([uid, result]) => <View key={uid} style={styles.roundEntry}><Text style={styles.roundRank}>{result.rank}º</Text><Text numberOfLines={1} style={styles.roundName}>{profileName(uid, profiles, result.displayName)}</Text><Text style={styles.roundScore}>{result.roundScore} pts</Text><Text style={styles.roundF1}>+{result.formulaPoints} F1</Text></View>)}</View>;
}
function HeroStat({ value, label }) { return <View style={styles.heroStat}><Text numberOfLines={1} style={styles.heroStatValue}>{value}</Text><Text style={styles.heroStatLabel}>{label}</Text></View>; }
function Empty({ text }) { return <View style={styles.empty}><MaterialDesignIcons name="flag-outline" size={21} color="#829AB2" /><Text style={styles.emptyText}>{text}</Text></View>; }
function profileName(uid, profiles, fallback) { const profile = profiles[uid] || {}; return profile.name || profile.teamName || fallback || uid || 'Piloto'; }

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#071735' }, content: { paddingHorizontal: 18, paddingBottom: 30, gap: 12 }, header: { minHeight: 70, paddingHorizontal: 18, flexDirection: 'row', alignItems: 'center', gap: 12, borderBottomWidth: 1, borderBottomColor: '#203A60', backgroundColor: '#091B39' }, back: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center', borderRadius: 12, backgroundColor: '#102C54' }, flex: { flex: 1, minWidth: 0 }, title: { color: '#F4F7FB', fontSize: 18, fontWeight: '900' }, subtitle: { color: '#A6B9CF', fontSize: 9, marginTop: 3 },
  hero: { marginTop: 14, padding: 16, borderRadius: 16, borderWidth: 1, borderColor: '#346173', backgroundColor: '#102B45' }, heroTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }, seasonTag: { color: '#9BDCF1', fontSize: 8, letterSpacing: 1, fontWeight: '900' }, status: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 8, paddingVertical: 5, borderRadius: 12, backgroundColor: '#26354B' }, statusLive: { backgroundColor: '#15372F' }, statusDone: { backgroundColor: '#343321' }, statusDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#AFC1D2' }, dotLive: { backgroundColor: '#B9F276' }, dotDone: { backgroundColor: '#F5D05A' }, statusText: { color: '#E7EDF4', fontSize: 7, fontWeight: '900' }, heroTitle: { color: '#F4FBFF', fontSize: 22, lineHeight: 27, fontWeight: '900', marginTop: 17 }, heroSub: { color: '#9BDCF1', fontSize: 7, letterSpacing: .9, fontWeight: '900', marginTop: 3 }, heroStats: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginTop: 16 }, heroStat: { flexGrow: 1, minWidth: '22%', paddingVertical: 8, paddingHorizontal: 7, borderRadius: 8, backgroundColor: '#0B2239' }, heroStatValue: { color: '#E4F8FF', fontSize: 12, fontWeight: '900' }, heroStatLabel: { color: '#96B0C4', fontSize: 6, marginTop: 3 }, registrationSummary: { color: '#B4C9D9', fontSize: 7, lineHeight: 11, marginTop: 9 }, pointsRule: { color: '#AEE6F5', fontSize: 8, fontWeight: '900', marginTop: 12 }, updated: { color: '#8FA7BB', fontSize: 7, marginTop: 6 },
  tabs: { flexDirection: 'row', gap: 7, marginTop: 3 }, tab: { flex: 1, minHeight: 43, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 6, borderRadius: 10, borderWidth: 1, borderColor: '#29496B', backgroundColor: '#0C2547' }, tabSelected: { borderColor: '#49788A', backgroundColor: '#14364D' }, tabText: { color: '#AFC1D2', fontSize: 9, fontWeight: '800' }, tabTextSelected: { color: '#C8F0FF' }, tableHead: { minHeight: 36, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, borderBottomWidth: 1, borderBottomColor: '#30445D' }, tableTitle: { color: '#F3F7FC', fontSize: 13, fontWeight: '900' }, tableUnit: { color: '#91A9C7', fontSize: 6, fontWeight: '900', letterSpacing: .4 }, standingRow: { minHeight: 54, flexDirection: 'row', alignItems: 'center', gap: 9, paddingHorizontal: 8, borderBottomWidth: 1, borderBottomColor: 'rgba(153,182,211,.12)' }, rowLeader: { backgroundColor: 'rgba(143,230,255,.06)' }, rank: { width: 20, color: '#AFC1D2', fontSize: 10, fontWeight: '900', textAlign: 'center' }, rankFirst: { color: '#8FE6FF' }, driverName: { color: '#EDF3F9', fontSize: 9, fontWeight: '900' }, teamName: { color: '#9DB2C7', fontSize: 7, lineHeight: 11, marginTop: 3 }, registrationTag: { alignSelf: 'flex-start', fontSize: 6, letterSpacing: .4, fontWeight: '900', marginTop: 3 }, registeredTag: { color: '#A9E5BA' }, pendingTag: { color: '#E7C87A' }, driverStats: { minWidth: 52, alignItems: 'flex-end' }, points: { color: '#D8F6FF', fontSize: 12, fontWeight: '900' }, smallStat: { color: '#98ADC0', fontSize: 6, marginTop: 2 }, constructorRow: { minHeight: 61, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 8, borderBottomWidth: 1, borderBottomColor: 'rgba(153,182,211,.12)' }, constructorMark: { width: 5, height: 31, borderRadius: 3 },
  sectionHead: { flexDirection: 'row', alignItems: 'center', gap: 9, marginTop: 11 }, sectionHint: { color: '#96ABC2', fontSize: 8, lineHeight: 12, marginTop: 3 }, roundCard: { paddingHorizontal: 10, paddingVertical: 9, borderRadius: 10, backgroundColor: '#0C2547', borderWidth: 1, borderColor: '#29496B' }, roundHeader: { flexDirection: 'row', justifyContent: 'space-between', paddingBottom: 5, borderBottomWidth: 1, borderBottomColor: 'rgba(153,182,211,.14)' }, roundTitle: { color: '#AEE6F5', fontSize: 9, fontWeight: '900' }, roundCount: { color: '#91A9C7', fontSize: 7 }, roundEntry: { minHeight: 25, flexDirection: 'row', alignItems: 'center', gap: 7 }, roundRank: { width: 20, color: '#AFC1D2', fontSize: 7, fontWeight: '900' }, roundName: { flex: 1, color: '#DCE6F0', fontSize: 7 }, roundScore: { width: 42, color: '#C5D7E5', fontSize: 7, textAlign: 'right' }, roundF1: { width: 43, color: '#B9F276', fontSize: 7, fontWeight: '900', textAlign: 'right' }, empty: { minHeight: 80, alignItems: 'center', justifyContent: 'center', gap: 7, padding: 14, borderRadius: 11, backgroundColor: '#0C2547' }, emptyText: { color: '#A8B9CA', fontSize: 9, lineHeight: 14, textAlign: 'center' }, footnote: { color: '#8FA4BA', fontSize: 7, lineHeight: 12, marginTop: 4 }, state: { minHeight: 220, alignItems: 'center', justifyContent: 'center', gap: 9 }, stateText: { color: '#BFCBDC', fontSize: 10 }, notice: { marginTop: 16, padding: 12, flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 11, backgroundColor: '#2B202D' }, noticeText: { flex: 1, color: '#FFD0C8', fontSize: 9, lineHeight: 14 },
});
