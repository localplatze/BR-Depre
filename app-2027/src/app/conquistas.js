import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { MaterialDesignIcons } from '@react-native-vector-icons/material-design-icons';
import Svg, { Circle, Path } from 'react-native-svg';
import { auth, onAuthStateChanged } from '../services/firebaseAuth';
import { database, onValue, ref } from '../services/firebaseDatabase';
import TrophyArtwork, { TROPHY_CATEGORIES } from '../components/TrophyArtwork';

export default function AchievementsScreen() {
  const router = useRouter();
  const [uid, setUid] = useState(null);
  const [achievements, setAchievements] = useState({});
  const [hall, setHall] = useState({});
  const [users, setUsers] = useState({});
  const [belt, setBelt] = useState({});
  const [loading, setLoading] = useState(true);

  useEffect(() => onAuthStateChanged(auth, (user) => {
    if (!user) { router.replace('/entrar'); return; }
    setUid(user.uid);
  }), [router]);

  useEffect(() => {
    if (!uid) return undefined;
    const received = new Set();
    const markLoaded = (key) => { received.add(key); if (received.size === 4) setLoading(false); };
    const stops = [
      onValue(ref(database, `users/${uid}/achievements`), (snapshot) => { setAchievements(snapshot.val() || {}); markLoaded('achievements'); }),
      onValue(ref(database, 'hallOfFame'), (snapshot) => { setHall(snapshot.val() || {}); markLoaded('hall'); }),
      onValue(ref(database, 'users'), (snapshot) => { setUsers(snapshot.val() || {}); markLoaded('users'); }),
      onValue(ref(database, 'tournaments/cinturao/2027'), (snapshot) => { setBelt(snapshot.val() || {}); markLoaded('belt'); }),
    ];
    return () => stops.forEach((stop) => stop());
  }, [uid]);

  const ownName = users[uid]?.name || auth.currentUser?.displayName || '';
  const normalizedName = normalizeName(ownName);
  const types = useMemo(() => {
    const merged = Object.fromEntries(TROPHY_CATEGORIES.map((type) => [type.id, type]));
    Object.entries(hall.types || {}).forEach(([id, type]) => { merged[id] = { id, ...type }; });
    merged.personal = { id: 'personal', name: 'Conquistas pessoais', importance: 10 };
    return merged;
  }, [hall.types]);
  const historicItems = useMemo(() => Object.entries(hall.items || {}).map(([id, item]) => ({ id, ...(item || {}) })), [hall.items]);

  const beltData = useMemo(() => {
    const counts = new Map();
    historicItems.filter((item) => item.typeId === 'cinturoes').forEach((item) => {
      const key = item.winnerUserId ? `uid:${item.winnerUserId}` : `name:${normalizeName(item.winnerName)}`;
      if (!key || key === 'name:') return;
      const current = counts.get(key) || { key, uid: item.winnerUserId || '', name: item.winnerName || users[item.winnerUserId]?.name || '', count: 0 };
      current.count += Math.max(1, Number(item.beltCount || item.quantity || item.count) || 1);
      counts.set(key, current);
    });
    const ranking = [...counts.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'pt-BR'));
    const ownKeys = new Set([`uid:${uid}`, ...(normalizedName ? [`name:${normalizedName}`] : [])]);
    const ownEntries = ranking.filter((entry) => ownKeys.has(entry.key));
    const rank = ownEntries.length ? Math.min(...ownEntries.map((entry) => ranking.findIndex((row) => row.key === entry.key) + 1)) : null;
    const records = historicItems.filter((item) => item.typeId === 'cinturoes' && (item.winnerUserId === uid || (!item.winnerUserId && normalizedName && normalizeName(item.winnerName) === normalizedName)))
      .sort((a, b) => Number(b.year || 0) - Number(a.year || 0) || Number(b.month || 0) - Number(a.month || 0) || Number(b.createdAt || 0) - Number(a.createdAt || 0));
    return { count: ownEntries.reduce((sum, entry) => sum + entry.count, 0), rank, total: ranking.length, top: ranking.slice(0, 3), records };
  }, [historicItems, uid, users, normalizedName]);

  const groupedItems = useMemo(() => {
    const rows = [];
    const nameMatches = (value) => normalizedName && normalizeName(value) === normalizedName;
    historicItems.forEach((item) => {
      const typeId = resolveType(item.typeId, types);
      if (typeId === 'cinturoes') return;
      const type = types[typeId] || types.personal;
      if (item.winnerUserId === uid || (!item.winnerUserId && nameMatches(item.winnerName))) {
        rows.push(makeRecord(item, type, 'champion'));
      }
      if (item.runnerUpUserId === uid || (!item.runnerUpUserId && nameMatches(item.runnerUpName))) {
        rows.push(makeRecord(item, type, 'runner-up'));
      }
    });
    Object.entries(achievements).forEach(([yearKey, yearValue]) => {
      const entries = isRecord(yearValue) && (yearValue.title || yearValue.description || yearValue.type) ? [[yearValue.id || yearKey, yearValue]] : Object.entries(yearValue || {});
      entries.forEach(([id, item]) => {
        if (!isRecord(item) || item.status === 'revoked') return;
        const typeId = resolveAchievementType(item, types);
        const type = types[typeId] || types.personal;
        rows.push({ ...makeRecord({ ...item, id, year: item.season || yearKey }, type, item.type === 'relegation' ? 'relegation' : 'achievement'), source: 'achievement' });
      });
    });

    const byType = new Map();
    rows.forEach((item) => {
      if (!byType.has(item.typeId)) byType.set(item.typeId, []);
      byType.get(item.typeId).push(item);
    });
    return [...byType.entries()].map(([typeId, entries]) => ({
      type: types[typeId] || types.personal,
      items: entries.sort((a, b) => roleOrder(a.role) - roleOrder(b.role) || b.year - a.year || b.timestamp - a.timestamp || a.title.localeCompare(b.title, 'pt-BR')),
    })).sort((a, b) => Number(b.type.importance || 0) - Number(a.type.importance || 0) || a.type.name.localeCompare(b.type.name, 'pt-BR'));
  }, [historicItems, achievements, types, uid, normalizedName]);

  const totalPersonal = groupedItems.reduce((count, group) => count + group.items.length, 0);
  const currentBeltHolder = belt.championId === uid;

  return <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
    <View style={styles.header}>
      <Pressable accessibilityRole="button" accessibilityLabel="Voltar" onPress={() => router.back()} style={styles.back}><MaterialDesignIcons name="arrow-left" size={21} color="#F4F7FB" /></Pressable>
      <View style={{ flex: 1 }}><Text style={styles.title}>Conquistas e troféus</Text><Text style={styles.subtitle}>Sua galeria pessoal · toda a sua história</Text></View>
      <MaterialDesignIcons name="trophy-award" size={23} color="#F5D05A" />
    </View>
    <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
      <View style={styles.galleryPlaque}>
        <MaterialDesignIcons name="star-four-points" size={15} color="#F3D477" />
        <Text style={styles.galleryPlaqueText}>ACERVO DO JOGADOR</Text>
        <MaterialDesignIcons name="star-four-points" size={15} color="#F3D477" />
      </View>
      {loading ? <View style={styles.loading}><ActivityIndicator color="#F5D05A" /><Text style={styles.infoText}>Reunindo suas temporadas…</Text></View> : <>
        <View style={styles.beltPanel}>
          <View style={styles.beltArt}><TrophyArtwork typeId="cinturoes" size={76} /></View>
          <View style={styles.beltCopy}><Text style={styles.beltLabel}>CARTEL DE CINTURÕES</Text><Text style={styles.beltCount}>{beltData.count}</Text><Text style={styles.beltDetail}>{beltData.count === 1 ? 'cinturão conquistado' : 'cinturões conquistados'}{currentBeltHolder ? ` · detentor atual com ${Number(belt.defenses) || 0} defesa(s)` : ''}</Text>{beltData.rank && <Text style={styles.rankText}>#{beltData.rank} no ranking histórico · {beltData.total} campeão(ões)</Text>}</View>
        </View>
        {!!beltData.records.length && <View style={styles.beltHistory}><Text style={styles.beltLeadersTitle}>ÚLTIMAS CONQUISTAS MENSAIS</Text>{beltData.records.slice(0, 6).map((item) => <View key={item.id} style={styles.leaderRow}><Text style={styles.leaderRank}>{formatBeltPeriod(item)}</Text><Text numberOfLines={1} style={styles.leaderName}>{item.title || 'Cinturão conquistado'}</Text><Text style={styles.leaderCount}>+{Number(item.beltCount || item.quantity || item.count) || 1}</Text></View>)}</View>}
        {!!beltData.top.length && <View style={styles.beltLeaders}><Text style={styles.beltLeadersTitle}>MAIORES CARTÉIS</Text>{beltData.top.map((player, index) => <View key={player.key} style={styles.leaderRow}><Text style={styles.leaderRank}>{index + 1}º</Text><Text numberOfLines={1} style={styles.leaderName}>{player.name || users[player.uid]?.name || 'Jogador histórico'}</Text><Text style={styles.leaderCount}>{player.count}×</Text></View>)}</View>}
        <View style={styles.summary}><Text style={styles.summaryNumber}>{totalPersonal}</Text><View style={{ flex: 1 }}><Text style={styles.summaryTitle}>{totalPersonal === 1 ? 'registro na galeria' : 'registros na galeria'}</Text><Text style={styles.summaryDetail}>Títulos e conquistas em ordem de expressão; os vices aparecem como prata.</Text></View></View>
        {groupedItems.map(({ type, items }) => <View key={type.id} style={styles.group}>
          <View style={styles.groupHead}><TrophyArtwork typeId={type.id} typeName={type.name} size={42} /><View style={{ flex: 1 }}><Text style={styles.groupTitle}>{type.name}</Text><Text style={styles.groupDetail}>{items.length} {items.length === 1 ? 'registro' : 'registros'} · {getRankLabel(Number(type.importance || 0))}</Text></View><View style={styles.groupCount}><Text style={styles.groupCountText}>{items.length}</Text></View></View>
          {items.map((item) => <View key={item.id} style={[styles.record, item.role === 'runner-up' && styles.runnerUpRecord]}>
            <View style={styles.recordArt}>{item.role === 'runner-up' ? <SilverMedal size={38} /> : item.role === 'relegation' ? <TrophyArtwork typeId="rebaixamento" size={41} /> : <TrophyArtwork typeId={type.id} typeName={type.name} size={41} />}</View>
            <View style={{ flex: 1 }}><View style={styles.recordTop}><Text style={styles.recordYear}>{item.year || 'Temporada sem ano'}</Text><Text style={[styles.roleBadge, item.role === 'runner-up' ? styles.silverBadge : item.role === 'relegation' ? styles.relegationBadge : styles.goldBadge]}>{roleLabel(item.role)}</Text></View><Text style={styles.recordTitle}>{item.role === 'runner-up' ? `Vice · ${item.title}` : item.title}</Text>{!!item.description && <Text style={styles.recordDescription}>{item.description}</Text>}</View>
          </View>)}
        </View>)}
        {!totalPersonal && <View style={styles.empty}><MaterialDesignIcons name="trophy-outline" size={34} color="#C6A958" /><Text style={styles.emptyTitle}>Sua estante está esperando</Text><Text style={styles.emptyDetail}>Títulos históricos e conquistas aparecerão aqui quando forem registrados.</Text></View>}
      </>}
    </ScrollView>
  </SafeAreaView>;
}

function makeRecord(item, type, role) {
  const year = Number(item.year || item.season || 0) || 0;
  return { id: `${item.id}:${role}`, title: String(item.title || type.name), description: item.description || item.criterion || '', year, timestamp: Number(item.awardedAt || item.createdAt || item.updatedAt || 0), typeId: type.id, role };
}

function resolveType(typeId, types) {
  if (types[typeId]) return typeId;
  const normalized = normalizeName(typeId);
  const exactName = Object.values(types).find((type) => normalizeName(type.name) === normalized);
  if (exactName) return exactName.id;
  if (normalized.includes('rebaix')) return 'rebaixamento';
  if (normalized.includes('formula')) return 'formula_depre';
  if (normalized.includes('cintur')) return 'cinturoes';
  return 'personal';
}

function resolveAchievementType(item, types) {
  if (item.type === 'relegation') return 'rebaixamento';
  return resolveType(item.typeId || item.tournamentId || item.tournament || item.competition, types);
}

function roleOrder(role) { return role === 'runner-up' ? 1 : 0; }
function roleLabel(role) { return role === 'runner-up' ? 'VICE · PRATA' : role === 'relegation' ? 'REGISTRO' : role === 'achievement' ? 'CONQUISTA' : 'CAMPEÃO'; }
function getRankLabel(importance) { if (importance >= 100) return 'Prioridade máxima'; if (importance >= 90) return 'Primeira prateleira'; if (importance >= 80) return 'Títulos internacionais'; if (importance >= 70) return 'Conquistas especiais'; return 'Arquivo pessoal'; }
function normalizeName(value) { return String(value || '').trim().toLocaleLowerCase('pt-BR').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' '); }
function formatBeltPeriod(item) { const month = Number(item.month); return `${month >= 1 && month <= 12 ? `${String(month).padStart(2, '0')}/` : ''}${item.year || '—'}`; }
function isRecord(value) { return Boolean(value && typeof value === 'object' && !Array.isArray(value)); }

function SilverMedal({ size = 38 }) {
  return <Svg width={size} height={size} viewBox="0 0 48 48">
    <Path d="M15 3h8l5 15-7 4L13 9l2-6Zm18 0h-8l-5 15 7 4 8-13-2-6Z" fill="#AAB4C0" stroke="#67727F" strokeWidth="1.5" />
    <Circle cx="24" cy="29" r="13" fill="#DCE2E8" stroke="#8F9AA6" strokeWidth="2" />
    <Circle cx="24" cy="29" r="9" fill="#B8C1CA" stroke="#F6F8FA" strokeWidth="1.5" />
    <Path d="m24 22 2.1 4.3 4.7.7-3.4 3.3.8 4.7-4.2-2.2-4.2 2.2.8-4.7-3.4-3.3 4.7-.7 2.1-4.3Z" fill="#F7F9FB" />
  </Svg>;
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#071522' }, header: { minHeight: 64, paddingHorizontal: 15, flexDirection: 'row', alignItems: 'center', gap: 11, borderBottomWidth: 1, borderBottomColor: '#344354', backgroundColor: '#0A1927' }, back: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center', borderRadius: 10, backgroundColor: '#172A3D' }, title: { color: '#F4F7FB', fontSize: 16, fontWeight: '900' }, subtitle: { color: '#AAB9C8', fontSize: 8, marginTop: 3 },
  content: { gap: 11, padding: 13, paddingBottom: 28 }, galleryPlaque: { minHeight: 33, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 9, borderTopWidth: 1, borderBottomWidth: 1, borderColor: '#75643C', backgroundColor: '#171F27' }, galleryPlaqueText: { color: '#E8D28C', fontSize: 8, fontWeight: '900', letterSpacing: 1.4 }, loading: { minHeight: 120, alignItems: 'center', justifyContent: 'center', gap: 8 }, infoText: { color: '#AEBCCC', fontSize: 9 },
  beltPanel: { minHeight: 112, flexDirection: 'row', alignItems: 'center', gap: 8, padding: 12, borderRadius: 13, borderWidth: 1, borderColor: '#BF9948', backgroundColor: '#292718' }, beltArt: { width: 80, height: 82, alignItems: 'center', justifyContent: 'center' }, beltCopy: { flex: 1 }, beltLabel: { color: '#F4D77D', fontSize: 8, fontWeight: '900', letterSpacing: .9 }, beltCount: { color: '#FFF3C5', fontSize: 31, lineHeight: 35, fontWeight: '900' }, beltDetail: { color: '#D9D0B5', fontSize: 8 }, rankText: { color: '#B9F276', fontSize: 7, fontWeight: '800', marginTop: 4 }, beltLeaders: { padding: 10, borderRadius: 11, borderWidth: 1, borderColor: '#675934', backgroundColor: '#171F27' }, beltHistory: { padding: 10, borderRadius: 11, borderWidth: 1, borderColor: '#675934', backgroundColor: '#171F27' }, beltLeadersTitle: { color: '#D5C17E', fontSize: 7, letterSpacing: 1, fontWeight: '900', marginBottom: 5 }, leaderRow: { minHeight: 25, flexDirection: 'row', alignItems: 'center', gap: 8, borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,.06)' }, leaderRank: { width: 30, color: '#F1D77C', fontSize: 8, fontWeight: '900' }, leaderName: { flex: 1, color: '#E2E7EC', fontSize: 8 }, leaderCount: { color: '#F5D05A', fontSize: 9, fontWeight: '900' },
  summary: { minHeight: 59, flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10, borderRadius: 10, backgroundColor: '#11283B' }, summaryNumber: { color: '#F5D05A', fontSize: 22, fontWeight: '900' }, summaryTitle: { color: '#ECF1F6', fontSize: 9, fontWeight: '900' }, summaryDetail: { color: '#A8B7C6', fontSize: 7, lineHeight: 11, marginTop: 3 },
  group: { gap: 7, padding: 10, borderRadius: 12, borderWidth: 1, borderColor: '#5B523B', backgroundColor: '#111E2B' }, groupHead: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingBottom: 6, borderBottomWidth: 1, borderBottomColor: 'rgba(221,191,112,.2)' }, groupTitle: { color: '#F1E3B8', fontSize: 11, fontWeight: '900' }, groupDetail: { color: '#AEB9C5', fontSize: 7, marginTop: 2 }, groupCount: { minWidth: 25, height: 25, alignItems: 'center', justifyContent: 'center', borderRadius: 7, backgroundColor: '#302D23' }, groupCountText: { color: '#F5D05A', fontSize: 8, fontWeight: '900' },
  record: { minHeight: 69, flexDirection: 'row', alignItems: 'center', gap: 8, padding: 7, borderRadius: 9, backgroundColor: 'rgba(255,255,255,.025)' }, runnerUpRecord: { backgroundColor: 'rgba(205,214,224,.055)' }, recordArt: { width: 44, height: 48, alignItems: 'center', justifyContent: 'center' }, recordTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 5 }, recordYear: { color: '#D7C48D', fontSize: 7, fontWeight: '900' }, roleBadge: { overflow: 'hidden', paddingHorizontal: 5, paddingVertical: 3, borderRadius: 5, fontSize: 6, fontWeight: '900' }, goldBadge: { color: '#F8E4A4', backgroundColor: '#4A4128' }, silverBadge: { color: '#EEF2F5', backgroundColor: '#48515B' }, relegationBadge: { color: '#FFD3CD', backgroundColor: '#5B3238' }, recordTitle: { color: '#EDF1F5', fontSize: 9, lineHeight: 13, fontWeight: '900', marginTop: 3 }, recordDescription: { color: '#AEBBC8', fontSize: 7, lineHeight: 11, marginTop: 2 },
  empty: { alignItems: 'center', gap: 7, padding: 22, borderRadius: 12, borderWidth: 1, borderColor: '#5B523B', backgroundColor: '#111E2B' }, emptyTitle: { color: '#F1E3B8', fontSize: 11, fontWeight: '900' }, emptyDetail: { color: '#AEB9C5', fontSize: 8, lineHeight: 13, textAlign: 'center' },
});
