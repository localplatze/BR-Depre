import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { MaterialDesignIcons } from '@react-native-vector-icons/material-design-icons';
import { auth, onAuthStateChanged } from '../services/firebaseAuth';
import { database, get, onValue, ref } from '../services/firebaseDatabase';
import { makeTeamInitials, PlayerCrest } from '../components/IdentityArt';
import { calculateCinturaoMonthlyRanking, currentManausMonth, formatManausMonth, recentManausMonths } from '../utils/cinturao';

const YEAR = '2027';
const BELT_PATH = `tournaments/cinturao/${YEAR}`;

export default function CinturaoScreen() {
  const router = useRouter();
  const [edition, setEdition] = useState({});
  const [rounds, setRounds] = useState([]);
  const [members, setMembers] = useState({});
  const [profiles, setProfiles] = useState({});
  const [teams, setTeams] = useState({});
  const [period, setPeriod] = useState(() => currentManausMonth());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => onAuthStateChanged(auth, (user) => { if (!user) router.replace('/entrar'); }), [router]);
  useEffect(() => {
    const stops = [
      onValue(ref(database, BELT_PATH), (snapshot) => { setEdition(snapshot.val() || {}); setLoading(false); setError(false); }, () => { setLoading(false); setError(true); }),
      onValue(ref(database, `seasons/${YEAR}/rounds`), (snapshot) => setRounds(Object.entries(snapshot.val() || {}).map(([id, round]) => ({ id, ...(round || {}) }))), () => setError(true)),
      onValue(ref(database, `seasons/${YEAR}/members`), (snapshot) => setMembers(snapshot.val() || {}), () => setError(true)),
    ];
    return () => stops.forEach((stop) => stop());
  }, []);

  const playerIds = useMemo(() => [...new Set([
    ...Object.entries(members).filter(([, member]) => member?.eligible === true).map(([uid]) => uid),
    edition.championId, edition.challengerId, edition.currentMatch?.championId, edition.currentMatch?.challengerId,
    ...Object.values(edition.history || {}).flatMap((item) => [item?.championId, item?.challengerId, item?.previousChampionId]),
  ].filter(Boolean))], [members, edition]);
  useEffect(() => {
    let alive = true;
    Promise.all(playerIds.map(async (uid) => {
      const snapshot = await get(ref(database, `users/${uid}`)).catch(() => null);
      return [uid, { ...(snapshot?.val?.() || {}), name: snapshot?.val?.()?.name || uid }];
    })).then((entries) => { if (alive) setProfiles((current) => ({ ...current, ...Object.fromEntries(entries) })); });
    return () => { alive = false; };
  }, [playerIds]);

  const teamIds = useMemo(() => [...new Set(Object.values(profiles).map((profile) => profile.teamId || (typeof profile.team === 'string' ? profile.team : profile.team?.id)).filter(Boolean))], [profiles]);
  useEffect(() => {
    let alive = true;
    Promise.all(teamIds.map(async (id) => [id, (await get(ref(database, `teams/${id}`)).catch(() => null))?.val?.() || {}]))
      .then((entries) => { if (alive) setTeams((current) => ({ ...current, ...Object.fromEntries(entries) })); });
    return () => { alive = false; };
  }, [teamIds]);

  const eligiblePlayers = useMemo(() => Object.entries(members).filter(([, member]) => member?.eligible === true).map(([uid]) => ({ uid, ...(profiles[uid] || { name: uid }) })), [members, profiles]);
  const months = useMemo(() => recentManausMonths(4), []);
  const selectedRanking = useMemo(() => calculateCinturaoMonthlyRanking(rounds, eligiblePlayers, period), [rounds, eligiblePlayers, period]);
  const monthHistory = useMemo(() => months.slice(1).map((month) => calculateCinturaoMonthlyRanking(rounds, eligiblePlayers, month)), [months, rounds, eligiblePlayers]);
  const championId = edition.championId || edition.currentMatch?.championId || '';
  const challengerId = edition.challengerId || edition.currentMatch?.challengerId || '';
  const champion = profileName(championId, profiles);
  const challenger = profileName(challengerId, profiles);
  const match = edition.currentMatch || {};
  const matchStatus = Number(match.status || 0);
  const statusLabel = ({ 0: 'AGUARDANDO', 1: 'EM ANDAMENTO', 2: 'CONCLUÍDO' })[matchStatus] || 'AGUARDANDO';
  const history = useMemo(() => Object.entries(edition.history || {}).map(([id, item]) => ({ id, ...(item || {}) })).sort((a, b) => Number(b.timestamp || 0) - Number(a.timestamp || 0)).slice(0, 10), [edition]);
  const latestResult = history[0];
  const showingLatestResult = Boolean(latestResult) && (matchStatus === 0 || !challengerId);

  return <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
    <View style={styles.header}>
      <Pressable accessibilityRole="button" accessibilityLabel="Voltar" onPress={() => router.back()} style={styles.back}><MaterialDesignIcons name="arrow-left" size={21} color="#F4F7FB" /></Pressable>
      <View style={styles.flex}><Text style={styles.title}>Cinturão do Mês</Text><Text style={styles.subtitle}>A disputa e a pontuação de todos, rodada a rodada.</Text></View>
      <MaterialDesignIcons name="belt" size={25} color="#F5D05A" />
    </View>
    <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
      {loading ? <State icon="belt" title="Carregando o Cinturão…" /> : error ? <Notice text="Não foi possível atualizar o Cinturão. Confira sua conexão e tente novamente." /> : <>
        <View style={styles.hero}>
          <View style={styles.heroTop}><Text style={styles.seasonLabel}>TEMPORADA {YEAR}</Text><View style={[styles.status, matchStatus === 1 && styles.statusLive, matchStatus === 2 && styles.statusDone]}><View style={[styles.dot, matchStatus === 1 && styles.dotLive, matchStatus === 2 && styles.dotDone]} /><Text style={styles.statusText}>{statusLabel}</Text></View></View>
          <View style={styles.championIdentity}>{championId && <PlayerShield profile={profiles[championId]} teams={teams} size={52} />}<View style={styles.flex}><Text style={styles.heroTitle}>{championId ? champion : 'Detentor a definir'}</Text><Text style={styles.heroSub}>{championId ? 'DETENTOR ATUAL' : 'A disputa ainda não começou'}</Text></View></View>
          <View style={styles.heroFoot}><View><Text style={styles.heroStatValue}>{Number(edition.defenses || 0)}</Text><Text style={styles.heroStatLabel}>DEFESAS</Text></View><View style={styles.heroDivider} /><View><Text style={styles.heroStatValue}>{formatManausMonth(match.processedMonth || period)}</Text><Text style={styles.heroStatLabel}>EDIÇÃO MENSAL</Text></View></View>
        </View>

        <View style={styles.sectionHead}><Text style={styles.sectionTitle}>{showingLatestResult ? 'Último resultado encerrado' : 'Confronto do cinturão'}</Text><Text style={styles.sectionAside}>{formatManausMonth(showingLatestResult ? latestResult.period : match.processedMonth || period)}</Text></View>
        {showingLatestResult ? <View style={styles.fight}>
          <Fighter name={latestResult.championName || profileName(latestResult.previousChampionId || latestResult.championId, profiles)} profile={profiles[latestResult.previousChampionId || latestResult.championId]} teams={teams} caption="DETENTOR NA ÉPOCA" />
          <View style={styles.scoreCenter}><Text style={styles.score}>{latestResult.champScore ?? '—'}<Text style={styles.scoreX}> × </Text>{latestResult.challengerScore ?? '—'}</Text><Text style={styles.fightStatus}>{latestResult.outcomeLabel || 'CONCLUÍDO'}</Text></View>
          <Fighter name={latestResult.challengerName || profileName(latestResult.challengerId, profiles)} profile={profiles[latestResult.challengerId]} teams={teams} caption="DESAFIANTE" />
        </View> : challengerId ? <View style={styles.fight}>
          <Fighter name={champion} profile={profiles[championId]} teams={teams} caption="DETENTOR" />
          <View style={styles.scoreCenter}><Text style={styles.score}>{match.champScore ?? '—'}<Text style={styles.scoreX}> × </Text>{match.challengerScore ?? '—'}</Text><Text style={styles.fightStatus}>{statusLabel}</Text></View>
          <Fighter name={challenger} profile={profiles[challengerId]} teams={teams} caption="DESAFIANTE" />
          {match.sourceRoundId && <Text style={styles.source}>Confronto vinculado à {String(match.sourceRoundId).replace(/^round/i, 'Rodada ')}</Text>}
        </View> : <View style={styles.emptyLine}><MaterialDesignIcons name="account-clock-outline" size={19} color="#F5D05A" /><Text style={styles.emptyText}>O próximo desafiante será definido após a apuração do mês.</Text></View>}

        <View style={styles.sectionHead}><View><Text style={styles.sectionTitle}>Pódio do mês</Text><Text style={styles.sectionHint}>Pontuação dos jogadores aptos nas rodadas vinculadas ao Cinturão.</Text></View></View>
        <MonthPicker months={months} value={period} onChange={setPeriod} />
        <View style={styles.rankingHeading}><Text style={styles.tableLabel}>{formatManausMonth(period)}</Text><Text style={styles.tableLabel}>{selectedRanking.rounds.length} RODADA(S)</Text></View>
        {!selectedRanking.rounds.length ? <View style={styles.emptyLine}><MaterialDesignIcons name="calendar-blank-outline" size={18} color="#93A9C1" /><Text style={styles.emptyText}>Nenhuma rodada do Cinturão neste mês.</Text></View> : selectedRanking.ranking.map((entry) => <View key={entry.uid} style={[styles.rankCard, entry.position === 1 && styles.rankLeader]}>
          <View style={styles.rankTop}><Text style={[styles.rankNumber, entry.position === 1 && styles.rankNumberFirst]}>{entry.position}º</Text><PlayerShield profile={profiles[entry.uid]} teams={teams} size={30} /><View style={styles.flex}><Text numberOfLines={1} style={styles.playerName}>{profileName(entry.uid, profiles)}</Text>{entry.uid === championId && <Text style={styles.championTag}>DETENTOR</Text>}</View><Text style={styles.points}>{entry.points} <Text style={styles.pointsUnit}>PTS</Text></Text></View>
          <Text style={styles.audit}>{entry.roundPoints.map((item) => `R${item.roundNumber} ${item.points > 0 ? '+' : ''}${item.points}${item.status === 'live' ? ' · AO VIVO' : ''}`).join('     ·     ')}</Text>
        </View>)}

        <View style={styles.sectionHead}><Text style={styles.sectionTitle}>Meses anteriores</Text><Text style={styles.sectionAside}>3 ÚLTIMOS</Text></View>
        {monthHistory.map((month) => <View key={month.period} style={styles.historyMonth}><Text style={styles.historyMonthTitle}>{formatManausMonth(month.period)}</Text>{month.rounds.length ? month.ranking.slice(0, 3).map((entry) => <View key={entry.uid} style={styles.historyRank}><Text style={styles.historyPosition}>{entry.position}º</Text><Text numberOfLines={1} style={styles.historyName}>{profileName(entry.uid, profiles)}</Text><Text style={styles.historyPoints}>{entry.points} pts</Text></View>) : <Text style={styles.emptyMonth}>Sem rodada do Cinturão registrada.</Text>}</View>)}

        <View style={styles.sectionHead}><View><Text style={styles.sectionTitle}>Histórico de defesas</Text><Text style={styles.sectionHint}>Resultados já registrados pelo administrador.</Text></View></View>
        {history.map((item) => <View key={item.id} style={styles.record}><View style={styles.recordTop}><Text style={styles.recordPeriod}>{item.periodLabel || formatManausMonth(item.period)}</Text><Text style={styles.recordScore}>{item.result || 'Resultado registrado'}</Text></View><Text style={styles.recordNames}>{item.championName || profileName(item.championId, profiles)} {item.outcomeLabel?.startsWith('Troca') ? 'perdeu para' : 'defendeu contra'} {item.challengerName || profileName(item.challengerId, profiles)}</Text><Text style={styles.recordOutcome}>{item.outcomeLabel || 'Duelo concluído'} · {item.defensesAfter || 0} defesa(s)</Text></View>)}
        {!history.length && <Text style={styles.emptyMonth}>Ainda não há defesas registradas nesta edição.</Text>}
        <Text style={styles.footnote}>Auditoria mensal: cada total é a soma dos pontos do palpite principal/coringa e dos artilheiros em cada rodada marcada para o Cinturão. “Ao vivo” indica uma rodada ainda em andamento.</Text>
      </>}
    </ScrollView>
  </SafeAreaView>;
}

function Fighter({ name, profile, teams, caption }) { return <View style={styles.fighter}><PlayerShield profile={profile} teams={teams} size={48} /><Text numberOfLines={2} style={styles.fighterName}>{name}</Text><Text style={styles.fighterCaption}>{caption}</Text></View>; }
function PlayerShield({ profile = {}, teams = {}, size = 36 }) {
  const teamId = profile.teamId || (typeof profile.team === 'string' ? profile.team : profile.team?.id);
  const team = teams[teamId] || {};
  const crestConfig = profile.shieldConfig || profile.customShield?.config;
  if (profile.useCustomShield === true && crestConfig) return <PlayerCrest config={crestConfig} initials={makeTeamInitials(profile.customTeamName || profile.name)} size={size} />;
  const legacy = profile.useCustomShield && typeof profile.customShield === 'string' ? profile.customShield : '';
  const uri = profile.shieldUrl || legacy || profile.favoriteTeam?.logo || profile.teamImage || team.image || team.logo || team.crest;
  if (uri) return <Image source={{ uri }} resizeMode="contain" style={{ width: size, height: size }} />;
  return <View style={[styles.fighterMark, { width: size, height: size }]}><MaterialDesignIcons name="shield-outline" size={Math.round(size * .62)} color="#F5D05A" /></View>;
}
function MonthPicker({ months, value, onChange }) { return <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.months}>{months.map((month) => <Pressable key={month} accessibilityRole="button" accessibilityState={{ selected: value === month }} onPress={() => onChange(month)} style={[styles.monthChip, value === month && styles.monthChipActive]}><Text style={[styles.monthChipText, value === month && styles.monthChipTextActive]}>{formatManausMonth(month)}</Text></Pressable>)}</ScrollView>; }
function State({ icon, title }) { return <View style={styles.state}><ActivityIndicator color="#F5D05A" /><MaterialDesignIcons name={icon} size={22} color="#F5D05A" /><Text style={styles.stateText}>{title}</Text></View>; }
function Notice({ text }) { return <View style={styles.notice}><MaterialDesignIcons name="cloud-alert-outline" size={20} color="#FFB5A9" /><Text style={styles.noticeText}>{text}</Text></View>; }
function profileName(uid, profiles) { if (!uid) return 'A definir'; const profile = profiles[uid] || {}; return profile.name || profile.customTeamName || uid; }

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#071735' }, content: { paddingHorizontal: 18, paddingBottom: 30, gap: 12 }, header: { minHeight: 70, paddingHorizontal: 18, flexDirection: 'row', alignItems: 'center', gap: 12, borderBottomWidth: 1, borderBottomColor: '#203A60', backgroundColor: '#091B39' }, back: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center', borderRadius: 12, backgroundColor: '#102C54' }, flex: { flex: 1, minWidth: 0 }, title: { color: '#F4F7FB', fontSize: 18, fontWeight: '900' }, subtitle: { color: '#A6B9CF', fontSize: 9, marginTop: 3 },
  hero: { marginTop: 14, padding: 17, borderRadius: 16, borderWidth: 1, borderColor: '#75643A', backgroundColor: '#17283E' }, heroTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, seasonLabel: { color: '#E8D089', fontSize: 8, letterSpacing: 1, fontWeight: '900' }, status: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 8, paddingVertical: 5, borderRadius: 12, backgroundColor: '#3B3425' }, statusLive: { backgroundColor: '#15372F' }, statusDone: { backgroundColor: '#343321' }, dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#F5D05A' }, dotLive: { backgroundColor: '#B9F276' }, dotDone: { backgroundColor: '#F5D05A' }, statusText: { color: '#E7EAF0', fontSize: 7, fontWeight: '900' }, championIdentity: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 12 }, heroTitle: { color: '#FFF4CA', fontSize: 22, fontWeight: '900' }, heroSub: { color: '#C5B77E', fontSize: 8, letterSpacing: 1, fontWeight: '900', marginTop: 3 }, heroFoot: { flexDirection: 'row', alignItems: 'center', gap: 18, marginTop: 17, paddingTop: 13, borderTopWidth: 1, borderTopColor: 'rgba(218,199,143,.2)' }, heroStatValue: { color: '#F7F3E7', fontSize: 14, fontWeight: '900' }, heroStatLabel: { color: '#9DAFC1', fontSize: 7, marginTop: 3 }, heroDivider: { width: 1, height: 30, backgroundColor: '#435166' },
  sectionHead: { marginTop: 10, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }, sectionTitle: { color: '#F3F7FC', fontSize: 14, fontWeight: '900' }, sectionHint: { color: '#96ABC2', fontSize: 8, lineHeight: 12, marginTop: 3 }, sectionAside: { color: '#CDBA75', fontSize: 7, fontWeight: '900', letterSpacing: .5 }, fight: { padding: 13, flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 7, borderRadius: 13, borderWidth: 1, borderColor: '#334762', backgroundColor: '#0C2547' }, fighter: { flex: 1, minWidth: 92, alignItems: 'center', gap: 5 }, fighterMark: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 13, backgroundColor: '#282E38' }, fighterName: { color: '#EDF3F9', fontSize: 9, fontWeight: '900', textAlign: 'center' }, fighterCaption: { color: '#9BACBE', fontSize: 7, letterSpacing: .7, fontWeight: '900' }, scoreCenter: { alignItems: 'center', justifyContent: 'center', minWidth: 90 }, score: { color: '#FFF3C8', fontSize: 18, fontWeight: '900' }, scoreX: { color: '#9DAFC1', fontSize: 12 }, fightStatus: { color: '#D3C17E', fontSize: 7, fontWeight: '900', marginTop: 4, textAlign: 'center' }, source: { width: '100%', textAlign: 'center', color: '#9BAFC5', fontSize: 7, marginTop: 4 }, emptyLine: { minHeight: 52, padding: 12, flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 11, backgroundColor: '#102844' }, emptyText: { flex: 1, color: '#B9C7D6', fontSize: 9, lineHeight: 14 },
  months: { gap: 6, paddingVertical: 2 }, monthChip: { minHeight: 33, paddingHorizontal: 10, justifyContent: 'center', borderRadius: 8, borderWidth: 1, borderColor: '#354B64', backgroundColor: '#0C2547' }, monthChipActive: { borderColor: '#9A8241', backgroundColor: '#383321' }, monthChipText: { color: '#B4C4D4', fontSize: 8, fontWeight: '800' }, monthChipTextActive: { color: '#F8E7A1' }, rankingHeading: { minHeight: 30, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderBottomWidth: 1, borderBottomColor: '#30445D' }, tableLabel: { color: '#91A9C7', fontSize: 7, fontWeight: '900', letterSpacing: .7 }, rankCard: { paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: 'rgba(153,182,211,.12)' }, rankLeader: { backgroundColor: 'rgba(245,208,90,.07)' }, rankTop: { flexDirection: 'row', alignItems: 'center', gap: 9 }, rankNumber: { width: 27, color: '#C4D1DF', fontSize: 11, fontWeight: '900' }, rankNumberFirst: { color: '#F5D05A' }, playerName: { color: '#EDF3F9', fontSize: 10, fontWeight: '800' }, championTag: { color: '#E6C95F', fontSize: 6, fontWeight: '900', marginTop: 2 }, points: { color: '#FFF4CF', fontSize: 12, fontWeight: '900' }, pointsUnit: { color: '#9CAFC3', fontSize: 7 }, audit: { color: '#9FB1C4', fontSize: 7, lineHeight: 12, paddingLeft: 36, paddingTop: 5 },
  historyMonth: { paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: 'rgba(153,182,211,.12)' }, historyMonthTitle: { color: '#D5C783', fontSize: 9, fontWeight: '900', marginBottom: 5 }, historyRank: { minHeight: 24, flexDirection: 'row', alignItems: 'center', gap: 7 }, historyPosition: { width: 20, color: '#AFC0D2', fontSize: 8, fontWeight: '900' }, historyName: { flex: 1, color: '#DEE8F2', fontSize: 8 }, historyPoints: { color: '#C8D4E1', fontSize: 8, fontWeight: '800' }, emptyMonth: { color: '#8FA5BC', fontSize: 8, lineHeight: 12 }, record: { paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: 'rgba(153,182,211,.12)' }, recordTop: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 }, recordPeriod: { color: '#DBC56F', fontSize: 8, fontWeight: '900' }, recordScore: { color: '#EAF0F7', fontSize: 8, fontWeight: '900' }, recordNames: { color: '#D4DFE9', fontSize: 9, fontWeight: '800', marginTop: 4 }, recordOutcome: { color: '#94A9C0', fontSize: 7, marginTop: 3 }, footnote: { color: '#8FA4BA', fontSize: 7, lineHeight: 12, marginTop: 5 }, state: { minHeight: 230, alignItems: 'center', justifyContent: 'center', gap: 9 }, stateText: { color: '#BFCBDC', fontSize: 10 }, notice: { marginTop: 16, padding: 12, flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 11, backgroundColor: '#2B202D' }, noticeText: { flex: 1, color: '#FFD0C8', fontSize: 9, lineHeight: 14 },
});
