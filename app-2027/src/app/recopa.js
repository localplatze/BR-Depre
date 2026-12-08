import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { MaterialDesignIcons } from '@react-native-vector-icons/material-design-icons';
import { auth, onAuthStateChanged } from '../services/firebaseAuth';
import { database, onValue, ref } from '../services/firebaseDatabase';

const SEASON = '2027';

export default function RecopaScreen() {
  const router = useRouter();
  const [uid, setUid] = useState(null);
  const [edition, setEdition] = useState({});
  const [users, setUsers] = useState({});
  const [teams, setTeams] = useState({});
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
      onValue(ref(database, `tournaments/recopa/${SEASON}`), (snapshot) => { if (alive) { setEdition(snapshot.val() || {}); setLoading(false); setError(false); } }, () => { if (alive) { setLoading(false); setError(true); } }),
      onValue(ref(database, 'users'), (snapshot) => { if (alive) setUsers(snapshot.val() || {}); }, () => {}),
      onValue(ref(database, 'teams'), (snapshot) => { if (alive) setTeams(snapshot.val() || {}); }, () => {}),
    ];
    return () => { alive = false; unsubscribers.forEach((unsubscribe) => unsubscribe()); };
  }, [uid]);

  const competitors = useMemo(() => ({
    a: edition.competitors?.a || edition.participants?.superligaChampion || '',
    b: edition.competitors?.b || edition.participants?.supercopaChampion || '',
  }), [edition]);
  const result = useMemo(() => {
    if (edition.manualResult) return { a: edition.manualResult.scoreA, b: edition.manualResult.scoreB };
    const firstRoundId = asArray(edition.scheduledRounds)[0];
    const legacy = firstRoundId ? edition.scores?.[firstRoundId] || {} : {};
    return { a: legacy.home, b: legacy.away };
  }, [edition]);

  function shieldFor(profile = {}) {
    const teamId = profile.teamId || (typeof profile.team === 'string' ? profile.team : profile.team?.id);
    const team = teams[teamId] || {};
    return profile.useCustomShield && profile.customShield ? profile.customShield : profile.shieldUrl || profile.favoriteTeam?.logo || profile.teamImage || team.image || '';
  }

  const status = edition.status || (edition.decision === 'no' ? 'cancelled' : 'pending');
  const finished = status === 'complete';
  const hasNoEdition = status === 'cancelled' || edition.decision === 'no';
  const scoreReady = result.a !== null && result.a !== undefined && result.b !== null && result.b !== undefined && result.a !== '' && result.b !== '';
  const tied = scoreReady && Number(result.a) === Number(result.b);
  const winnerId = scoreReady && !tied ? Number(result.a) > Number(result.b) ? competitors.a : competitors.b : '';

  return <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
    <View style={styles.header}>
      <Pressable accessibilityRole="button" accessibilityLabel="Voltar" onPress={() => router.back()} style={styles.back}><MaterialDesignIcons name="arrow-left" size={21} color="#F4F7FB" /></Pressable>
      <View style={styles.flex}><Text style={styles.title}>Recopa</Text><Text style={styles.subtitle}>Acompanhe a disputa e o resultado da temporada.</Text></View>
      <MaterialDesignIcons name="trophy-outline" size={24} color="#B9F276" />
    </View>
    <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
      {loading ? <View style={styles.state}><ActivityIndicator size="large" color="#B9F276" /><Text style={styles.muted}>Carregando a Recopa…</Text></View>
        : error ? <View style={styles.notice}><MaterialDesignIcons name="cloud-alert-outline" size={20} color="#FF9E91" /><Text style={styles.noticeText}>Não foi possível carregar a Recopa agora.</Text></View>
          : hasNoEdition ? <View style={styles.emptyCard}><MaterialDesignIcons name="calendar-remove-outline" size={30} color="#AFC5DD" /><Text style={styles.cardTitle}>Sem edição em {SEASON}</Text><Text style={styles.muted}>O administrador definiu que a Recopa não acontecerá nesta temporada.</Text></View>
            : <>
              <View style={styles.hero}>
                <View style={styles.heroTop}><View style={styles.seasonBadge}><MaterialDesignIcons name="shield-star-outline" size={15} color="#B9F276" /><Text style={styles.seasonText}>TEMPORADA {SEASON}</Text></View><View style={[styles.statusBadge, finished && styles.statusFinished, status === 'active' && styles.statusLive]}><View style={[styles.statusDot, finished && styles.dotFinished, status === 'active' && styles.dotLive]} /><Text style={styles.statusText}>{statusLabel(status)}</Text></View></View>
                <Text style={styles.heroTitle}>{finished ? 'Resultado final' : status === 'active' ? 'Disputa em andamento' : 'Confronto da Recopa'}</Text>
                {edition.autoChampion && competitors.a && competitors.a === competitors.b
                  ? <View style={styles.autoChampion}><MaterialDesignIcons name="check-decagram" size={20} color="#F5D05A" /><Text style={styles.autoChampionText}>{profileName(users[competitors.a], teams)} venceu as duas competições classificatórias.</Text></View>
                  : competitors.a && competitors.b ? <View style={styles.matchCard}>
                    <Competitor profile={users[competitors.a] || { name: 'Competidor 1' }} team={teamFor(users[competitors.a], teams)} uri={shieldFor(users[competitors.a])} />
                    <View style={styles.scoreCenter}><Text style={[styles.score, !scoreReady && styles.scorePending]}>{scoreReady ? result.a : '—'}</Text><Text style={styles.vs}>×</Text><Text style={[styles.score, !scoreReady && styles.scorePending]}>{scoreReady ? result.b : '—'}</Text></View>
                    <Competitor profile={users[competitors.b] || { name: 'Competidor 2' }} team={teamFor(users[competitors.b], teams)} uri={shieldFor(users[competitors.b])} />
                  </View> : <View style={styles.awaiting}><MaterialDesignIcons name="account-clock-outline" size={20} color="#FFD987" /><Text style={styles.awaitingText}>Os competidores ainda não foram definidos.</Text></View>}
                {!!winnerId && <View style={styles.outcome}><MaterialDesignIcons name="check-circle" size={18} color="#B9F276" /><Text style={styles.outcomeText}>{finished ? 'Venceu o confronto' : 'Está à frente'}: {profileName(users[winnerId], teams)}</Text></View>}
                {tied && <View style={styles.draw}><MaterialDesignIcons name="scale-balance" size={18} color="#FFD987" /><Text style={styles.drawText}>{finished ? 'A disputa foi encerrada empatada.' : 'Placar empatado até o momento.'}</Text></View>}
              </View>
              <View style={styles.infoCard}><MaterialDesignIcons name="information-outline" size={17} color="#8FE6FF" /><Text style={styles.infoText}>{finished ? 'Resultado registrado pelo administrador. O troféu da Recopa é publicado separadamente na galeria.' : status === 'active' ? 'O administrador atualiza o placar nesta tela conforme a disputa acontece.' : 'Acompanhe aqui os competidores, o status e o placar da edição.'}</Text></View>
            </>}
    </ScrollView>
  </SafeAreaView>;
}

function Competitor({ profile, team, uri }) {
  return <View style={styles.competitor}>
    <View style={styles.crest}>{uri ? <Image source={{ uri }} resizeMode="contain" style={styles.crestImage} /> : <MaterialDesignIcons name="shield-outline" size={29} color="#90A9C2" />}</View>
    <Text numberOfLines={2} style={styles.competitorName}>{profileName(profile, {})}</Text>
    {!!team && <Text numberOfLines={1} style={styles.teamName}>{team}</Text>}
  </View>;
}

function asArray(value) { return Array.isArray(value) ? value.filter(Boolean) : Object.keys(value || {}); }
function statusLabel(status) { return ({ pending: 'AGUARDANDO', ready: 'PREPARADA', active: 'EM ANDAMENTO', complete: 'CONCLUÍDA', cancelled: 'SEM EDIÇÃO' })[status] || 'AGUARDANDO'; }
function teamFor(profile = {}, teams = {}) { const teamId = profile.teamId || (typeof profile.team === 'string' ? profile.team : profile.team?.id); return profile.customTeamName || profile.teamName || teams[teamId]?.name || ''; }
function profileName(profile = {}) { return profile.name || profile.customTeamName?.trim() || 'Jogador'; }

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#06142F' }, header: { minHeight: 70, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, borderBottomWidth: 1, borderBottomColor: '#203A60' }, back: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center', borderRadius: 12, backgroundColor: '#102844' }, flex: { flex: 1, minWidth: 0 }, title: { color: '#F4F7FB', fontSize: 18, fontWeight: '900' }, subtitle: { color: '#A7BBD5', fontSize: 10, marginTop: 3 }, content: { padding: 16, paddingBottom: 30, gap: 15 }, state: { minHeight: 180, alignItems: 'center', justifyContent: 'center', gap: 10 }, muted: { color: '#9FB5CB', fontSize: 10, lineHeight: 15, marginTop: 5, textAlign: 'center' }, hero: { gap: 14, padding: 16, borderRadius: 17, borderWidth: 1, borderColor: '#355574', backgroundColor: '#0C2547' }, heroTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }, seasonBadge: { flexDirection: 'row', alignItems: 'center', gap: 5 }, seasonText: { color: '#B9F276', fontSize: 8, fontWeight: '900', letterSpacing: .7 }, statusBadge: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 9, paddingVertical: 6, borderRadius: 20, backgroundColor: '#26354B' }, statusLive: { backgroundColor: '#15372F' }, statusFinished: { backgroundColor: '#342F24' }, statusDot: { width: 6, height: 6, borderRadius: 4, backgroundColor: '#FFD987' }, dotLive: { backgroundColor: '#B9F276' }, dotFinished: { backgroundColor: '#F5D05A' }, statusText: { color: '#E2EAF2', fontSize: 7, fontWeight: '900' }, heroTitle: { color: '#F4F7FB', fontSize: 19, fontWeight: '900' }, matchCard: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 13, borderRadius: 14, backgroundColor: '#091D38' }, competitor: { flex: 1, minWidth: 0, alignItems: 'center', gap: 6 }, crest: { width: 52, height: 52, alignItems: 'center', justifyContent: 'center', borderRadius: 15, borderWidth: 1, borderColor: '#355574', backgroundColor: '#102844' }, crestImage: { width: 38, height: 38 }, competitorName: { color: '#F1F5F9', fontSize: 9, fontWeight: '900', textAlign: 'center' }, teamName: { color: '#91A9C7', fontSize: 8, textAlign: 'center' }, scoreCenter: { flexDirection: 'row', alignItems: 'center', gap: 7 }, score: { minWidth: 29, color: '#F6F8FC', fontSize: 24, fontWeight: '900', textAlign: 'center' }, scorePending: { color: '#839AB3' }, vs: { color: '#B9F276', fontSize: 15, fontWeight: '900' }, outcome: { flexDirection: 'row', alignItems: 'center', gap: 7, padding: 10, borderRadius: 9, backgroundColor: '#15372F' }, outcomeText: { color: '#D7F7B9', fontSize: 10, fontWeight: '900' }, draw: { flexDirection: 'row', alignItems: 'center', gap: 7, padding: 10, borderRadius: 9, backgroundColor: '#382F28' }, drawText: { color: '#FFD987', fontSize: 9, fontWeight: '800' }, awaiting: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 12, borderRadius: 10, backgroundColor: '#302B23' }, awaitingText: { flex: 1, color: '#E6D6AE', fontSize: 9, lineHeight: 14 }, autoChampion: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 12, borderRadius: 11, backgroundColor: '#342F24' }, autoChampionText: { flex: 1, color: '#FFE39A', fontSize: 10, lineHeight: 15, fontWeight: '800' }, infoCard: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: '#29496B', backgroundColor: '#0C2547' }, infoText: { flex: 1, color: '#AFC5DD', fontSize: 9, lineHeight: 14 }, emptyCard: { alignItems: 'center', padding: 24, borderRadius: 16, borderWidth: 1, borderColor: '#29496B', backgroundColor: '#0C2547' }, cardTitle: { marginTop: 10, color: '#F0F5FA', fontSize: 15, fontWeight: '900' }, notice: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: '#593F4B', backgroundColor: '#261F36' }, noticeText: { flex: 1, color: '#F1D6D9', fontSize: 10, lineHeight: 15 },
});
