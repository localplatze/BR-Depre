import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { MaterialDesignIcons } from '@react-native-vector-icons/material-design-icons';
import { auth, onAuthStateChanged } from '../services/firebaseAuth';
import { database, get, ref } from '../services/firebaseDatabase';
import TrophyArtwork, { TROPHY_CATEGORIES } from '../components/TrophyArtwork';

const ADMIN_PORTRAIT = require('../../assets/admin-hall-portrait.png');
const MONTHS = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];

export default function TrophyHallScreen() {
  const router = useRouter();
  const [uid, setUid] = useState(null);
  const [hall, setHall] = useState({});
  const [users, setUsers] = useState({});
  const [teams, setTeams] = useState({});
  const [collapsedTypes, setCollapsedTypes] = useState({});
  const [activeTab, setActiveTab] = useState('gallery');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => onAuthStateChanged(auth, (user) => {
    if (!user) { router.replace('/entrar'); return; }
    setUid(user.uid);
  }), [router]);

  useEffect(() => {
    if (!uid) return undefined;
    let alive = true;
    Promise.all([get(ref(database, 'hallOfFame')), get(ref(database, 'users')), get(ref(database, 'teams'))])
      .then(([hallSnapshot, usersSnapshot, teamsSnapshot]) => {
        if (!alive) return;
        setHall(hallSnapshot.val() || {}); setUsers(usersSnapshot.val() || {}); setTeams(teamsSnapshot.val() || {}); setError('');
      })
      .catch(() => { if (alive) setError('Não foi possível carregar o legado agora. Tente novamente em instantes.'); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [uid]);

  const types = useMemo(() => {
    const merged = Object.fromEntries(TROPHY_CATEGORIES.map((type) => [type.id, type]));
    Object.entries(hall.types || {}).forEach(([id, type]) => { merged[id] = { id, ...type }; });
    return Object.values(merged).sort((a, b) => Number(b.importance || 0) - Number(a.importance || 0) || String(a.name).localeCompare(String(b.name), 'pt-BR'));
  }, [hall.types]);
  const items = useMemo(() => Object.entries(hall.items || {}).map(([id, item]) => ({ id, ...item })), [hall.items]);
  const memorial = useMemo(() => Object.entries(hall.memorial || {}).map(([id, item]) => ({ id, ...item })).sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'pt-BR')), [hall.memorial]);
  const ranking = useMemo(() => buildHallRanking(items, users, teams, types), [items, users, teams, types]);

  function winnerShield(item) {
    const user = users[item.winnerUserId] || {};
    const teamId = user.teamId || (typeof user.team === 'string' ? user.team : user.team?.id);
    const team = teams[teamId] || {};
    return (user.useCustomShield && user.customShield) || user.favoriteTeam?.logo || user.teamImage || team.image || '';
  }

  function playerShield(playerId) {
    const user = users[playerId] || {};
    const teamId = user.teamId || (typeof user.team === 'string' ? user.team : user.team?.id);
    const team = teams[teamId] || {};
    return (user.useCustomShield && user.customShield) || user.favoriteTeam?.logo || user.teamImage || team.image || '';
  }

  return <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
    <View style={styles.header}>
      <Pressable accessibilityRole="button" accessibilityLabel="Voltar" onPress={() => router.back()} style={styles.back}><MaterialDesignIcons name="arrow-left" size={21} color="#F4F7FB" /></Pressable>
      <View style={styles.flex}><Text style={styles.title}>Sala de Troféus</Text><Text style={styles.subtitle}>O legado da turma, temporada após temporada</Text></View>
      <MaterialDesignIcons name="trophy-variant" size={24} color="#F5D05A" />
    </View>
    <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
      <View style={styles.adminFrame}>
        <View style={styles.adminFrameTop}><MaterialDesignIcons name="crown" size={15} color="#F5D05A" /><Text style={styles.adminKicker}>QUADRO DE HONRA</Text><MaterialDesignIcons name="crown" size={15} color="#F5D05A" /></View>
        <View style={styles.adminPortraitFrame}>
          <Image source={ADMIN_PORTRAIT} resizeMode="cover" style={styles.adminPortrait} />
          <View style={styles.adminRibbon}><Text style={styles.adminRibbonText}>ADM</Text></View>
        </View>
        <Text style={styles.adminName}>O líder absoluto e bondoso</Text>
        <Text style={styles.adminCaption}>Sua excelência administrativa e humildade incomparável estão registradas para a posteridade.</Text>
      </View>

      {loading ? <View style={styles.state}><ActivityIndicator color="#F5D05A" size="large" /><Text style={styles.stateText}>Abrindo a galeria do legado…</Text></View>
        : error ? <View style={styles.state}><MaterialDesignIcons name="cloud-alert-outline" size={28} color="#FF9E91" /><Text style={styles.stateText}>{error}</Text></View>
          : <>
            <View style={styles.tabs}>
              <HallTab label="Galeria" icon="trophy-outline" selected={activeTab === 'gallery'} onPress={() => setActiveTab('gallery')} />
              <HallTab label="Ranking" icon="podium-gold" selected={activeTab === 'ranking'} onPress={() => setActiveTab('ranking')} />
            </View>
            {activeTab === 'ranking' ? <RankingPanel ranking={ranking} /> : <>
            <View style={styles.stats}>
              <View style={styles.stat}><Text style={styles.statValue}>{items.length}</Text><Text style={styles.statLabel}>TÍTULOS</Text></View>
              <View style={styles.stat}><Text style={styles.statValue}>{types.length}</Text><Text style={styles.statLabel}>CATEGORIAS</Text></View>
              <View style={styles.stat}><Text style={styles.statValue}>{memorial.length}</Text><Text style={styles.statLabel}>MEMORIAL</Text></View>
            </View>
            <View style={styles.sectionHead}><Text style={styles.sectionTitle}>Estante de campeões</Text><Text style={styles.sectionDetail}>Registros históricos do site e do app</Text></View>
            {types.map((type) => {
              const group = items.filter((item) => item.typeId === type.id).sort((a, b) => Number(b.year || 0) - Number(a.year || 0) || Number(b.month || 0) - Number(a.month || 0) || String(a.title || '').localeCompare(String(b.title || ''), 'pt-BR'));
              const isCollapsed = Boolean(collapsedTypes[type.id]);
              return <View key={type.id} style={styles.group}>
                <Pressable accessibilityRole="button" accessibilityState={{ expanded: !isCollapsed }} accessibilityLabel={`${isCollapsed ? 'Expandir' : 'Recolher'} ${type.name}`} onPress={() => setCollapsedTypes((current) => ({ ...current, [type.id]: !current[type.id] }))} style={styles.groupHead}>
                  <TrophyArtwork typeId={type.id} typeName={type.name} size={40} /><View style={styles.flex}><Text style={styles.groupTitle}>{type.name}</Text><Text style={styles.groupSubtitle}>{getRankLabel(Number(type.importance || 0))}</Text></View><Text style={styles.count}>{group.length}</Text><MaterialDesignIcons name={isCollapsed ? 'chevron-down' : 'chevron-up'} size={21} color="#D5C17E" />
                </Pressable>
                {!isCollapsed && (group.length ? group.map((item) => <View key={item.id} style={styles.trophyCard}>
                  <View style={styles.trophyArt}><TrophyArtwork typeId={type.id} typeName={type.name} size={57} /></View>
                  <View style={styles.trophyCopy}><Text style={styles.year}>{formatTrophyPeriod(item)}</Text><Text style={styles.trophyName}>{item.title || `Campeão da ${type.name}`}</Text><View style={styles.winnerLine}>{winnerShield(item) ? <Image source={{ uri: winnerShield(item) }} resizeMode="contain" style={styles.winnerShield} /> : <MaterialDesignIcons name="account-circle-outline" size={18} color="#AFC5DD" />}<Text numberOfLines={2} style={styles.winner}>{item.winnerName || users[item.winnerUserId]?.name || 'Vencedor não informado'}</Text></View>
                    {!!item.runnerUpName && <View style={styles.runnerLine}><MaterialDesignIcons name="medal-outline" size={17} color="#D7DEE5" />{playerShield(item.runnerUpUserId) ? <Image source={{ uri: playerShield(item.runnerUpUserId) }} resizeMode="contain" style={styles.winnerShield} /> : null}<Text numberOfLines={2} style={styles.runnerText}>Vice · {item.runnerUpName}</Text></View>}
                    {!!item.thirdPlaceName && <View style={styles.runnerLine}><MaterialDesignIcons name="medal-outline" size={17} color="#C98B54" />{playerShield(item.thirdPlaceUserId) ? <Image source={{ uri: playerShield(item.thirdPlaceUserId) }} resizeMode="contain" style={styles.winnerShield} /> : null}<Text numberOfLines={2} style={styles.runnerText}>3º lugar · {item.thirdPlaceName}</Text></View>}
                    {type.id === 'cinturoes' && <Text style={styles.beltCount}>{Number(item.beltCount || item.quantity || item.count) || 1} cinturão(ões) neste registro</Text>}
                  </View>
                </View>) : <Text style={styles.empty}>Nenhum título registrado nesta categoria ainda.</Text>)}
              </View>;
            })}
            <View style={styles.sectionHead}><Text style={styles.sectionTitle}>Memorial da turma</Text><Text style={styles.sectionDetail}>Quem faz parte da história permanece</Text></View>
            {memorial.length ? <View style={styles.memorialGrid}>{memorial.map((person) => <View key={person.id} style={styles.memorialCard}>
              <View style={styles.memorialFrame}>{person.imageUrl ? <Image source={{ uri: person.imageUrl }} resizeMode="cover" style={styles.memorialImage} /> : <View style={styles.memorialFallback}><MaterialDesignIcons name="account-star-outline" size={32} color="#B1B1AA" /></View>}<View style={styles.memorialRibbon} /></View>
              <Text numberOfLines={2} style={styles.memorialName}>{person.name || 'Jogador da turma'}</Text><Text style={styles.memorialLabel}>MEMÓRIA ETERNA</Text>
            </View>)}</View> : <Text style={styles.emptyMemorial}>Ainda não há homenagens cadastradas no memorial.</Text>}
            </>}
          </>}
    </ScrollView>
  </SafeAreaView>;
}

function getRankLabel(importance) {
  if (importance >= 100) return 'Elite máxima';
  if (importance >= 90) return 'Primeira prateleira';
  if (importance >= 80) return 'Taças internacionais';
  if (importance >= 70) return 'Conquistas especiais';
  return 'Arquivo histórico';
}

function formatTrophyPeriod(item) {
  if (item.typeId === 'cinturoes' && item.month) return `${MONTHS[Number(item.month) - 1] || `Mês ${item.month}`} ${item.year || ''}`.trim();
  return item.year || '—';
}

function HallTab({ label, icon, selected, onPress }) {
  return <Pressable accessibilityRole="tab" accessibilityState={{ selected }} onPress={onPress} style={[styles.tab, selected && styles.tabSelected]}><MaterialDesignIcons name={icon} size={16} color={selected ? '#F5D05A' : '#9BACBF'} /><Text style={[styles.tabText, selected && styles.tabTextSelected]}>{label}</Text></Pressable>;
}

function RankingPanel({ ranking }) {
  const totals = ranking.reduce((all, player) => ({ titles: all.titles + player.titles, runners: all.runners + player.runners, belts: all.belts + player.belts, relegations: all.relegations + player.relegations }), { titles: 0, runners: 0, belts: 0, relegations: 0 });
  return <View style={styles.rankingWrap}>
    <View style={styles.rankingHero}><MaterialDesignIcons name="podium-gold" size={22} color="#F5D05A" /><View style={styles.flex}><Text style={styles.rankingTitle}>Ranking histórico</Text><Text style={styles.sectionDetail}>Pontuação calculada pelos registros da galeria</Text></View><Text style={styles.rankingPlayers}>{ranking.length} jogadores</Text></View>
    <View style={styles.stats}>
      <View style={styles.stat}><Text style={styles.statValue}>{totals.titles}</Text><Text style={styles.statLabel}>TÍTULOS</Text></View>
      <View style={styles.stat}><Text style={styles.statValue}>{totals.runners}</Text><Text style={styles.statLabel}>VICES</Text></View>
      <View style={styles.stat}><Text style={styles.statValue}>{totals.belts}</Text><Text style={styles.statLabel}>CINTURÕES</Text></View>
    </View>
    <View style={styles.scoreInfo}><MaterialDesignIcons name="information-outline" size={15} color="#F5D05A" /><Text style={styles.scoreInfoText}>Superliga 100 · Supercopa 80 · Libertadores 75 · Recopa 70 · B e Fórmula 60 · Série C 45 · Resta Um 40 · Cinturão 8 por mês · vice vale 25% · rebaixamento −30.</Text></View>
    {ranking.length ? ranking.map((player, index) => <View key={player.key} style={[styles.rankCard, index === 0 && styles.rankCardFirst]}>
      <View style={[styles.rankPlace, index === 0 && styles.rankPlaceFirst]}><Text style={[styles.rankPlaceText, index === 0 && styles.rankPlaceTextFirst]}>{index + 1}º</Text></View>
      {player.shield ? <Image source={{ uri: player.shield }} resizeMode="contain" style={styles.rankShield} /> : <MaterialDesignIcons name="shield-account-outline" size={23} color="#AFC5DD" />}
      <View style={styles.rankPlayerCopy}><Text numberOfLines={1} style={styles.rankPlayerName}>{player.name}</Text><Text style={styles.rankPoints}>{player.points} pts históricos</Text><View style={styles.rankStatsLine}><Text style={styles.rankStat}>🏆 {player.titles} títulos</Text><Text style={styles.rankStat}>🥈 {player.runners} vices</Text><Text style={styles.rankStat}>Cinturões {player.belts}</Text>{player.relegations > 0 && <Text style={styles.rankNegative}>↓ {player.relegations} rebaix.</Text>}</View></View>
      <MaterialDesignIcons name={index === 0 ? 'crown' : index < 3 ? 'medal-outline' : 'chevron-right'} size={index < 3 ? 18 : 16} color={index === 0 ? '#F5D05A' : index === 1 ? '#D9E2EA' : index === 2 ? '#C99B6A' : '#71869D'} />
    </View>) : <Text style={styles.empty}>Ainda não há resultados históricos suficientes para formar o ranking.</Text>}
    {!!totals.relegations && <Text style={styles.relegationSummary}>{totals.relegations} registro(s) de rebaixamento reduziram a pontuação histórica.</Text>}
  </View>;
}

function buildHallRanking(items, users, teams, types) {
  const ranking = new Map();
  const aliases = new Map();
  Object.entries(users).forEach(([uid, user]) => {
    const teamId = user.teamId || (typeof user.team === 'string' ? user.team : user.team?.id);
    const team = teams[teamId] || {};
    [user.name, user.customTeamName, team.name].forEach((name) => {
      const key = normalizeName(name);
      if (key && !aliases.has(key)) aliases.set(key, uid);
    });
  });
  const resolve = (uid, name) => uid || aliases.get(normalizeName(name)) || `name:${normalizeName(name) || 'desconhecido'}`;
  const ensure = (id, name) => {
    const key = id;
    if (!ranking.has(key)) {
      const profile = users[id] || {};
      const teamId = profile.teamId || (typeof profile.team === 'string' ? profile.team : profile.team?.id);
      const team = teams[teamId] || {};
      ranking.set(key, { key, name: name || profile.customTeamName || profile.name || team.name || 'Jogador sem nome', shield: (profile.useCustomShield && profile.customShield) || profile.favoriteTeam?.logo || profile.teamImage || team.image || '', points: 0, titles: 0, runners: 0, belts: 0, relegations: 0 });
    }
    const player = ranking.get(key);
    if ((!player.name || player.name === 'Jogador sem nome') && name) player.name = name;
    return player;
  };
  const titlePoints = { superliga: 100, supercopa: 80, libertadores: 75, recopa: 70, formula_depre: 60, serie_b: 60, serie_c: 45, resta_um: 40, cinturoes: 8, rebaixamento: -30 };
  items.forEach((item) => {
    const typeId = normalizeTypeId(item.typeId);
    const amount = typeId === 'cinturoes' ? Math.max(1, Number(item.beltCount || item.quantity || item.count) || 1) : 1;
    const points = titlePoints[typeId] ?? Math.max(0, Math.round(Number(types.find((type) => type.id === item.typeId)?.importance || 0) * .6));
    const winnerId = resolve(item.winnerUserId, item.winnerName || users[item.winnerUserId]?.name);
    const winner = ensure(winnerId, item.winnerName || users[item.winnerUserId]?.customTeamName || users[item.winnerUserId]?.name);
    winner.points += points * amount;
    if (typeId === 'cinturoes') winner.belts += amount;
    else if (typeId === 'rebaixamento') winner.relegations += amount;
    else winner.titles += 1;
    if (item.runnerUpName || item.runnerUpUserId) {
      const runnerId = resolve(item.runnerUpUserId, item.runnerUpName || users[item.runnerUpUserId]?.name);
      const runner = ensure(runnerId, item.runnerUpName || users[item.runnerUpUserId]?.customTeamName || users[item.runnerUpUserId]?.name);
      runner.runners += 1;
      runner.points += typeId === 'rebaixamento' ? 0 : Math.max(1, Math.round(points * .25));
    }
  });
  return [...ranking.values()].sort((a, b) => b.points - a.points || b.titles - a.titles || a.relegations - b.relegations || b.runners - a.runners || a.name.localeCompare(b.name, 'pt-BR'));
}

function normalizeName(value) { return String(value || '').trim().toLocaleLowerCase('pt-BR').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' '); }
function normalizeTypeId(value) { return String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '').replace('formuladepre', 'formula_depre').replace('restaum', 'resta_um').replace('serieb', 'serie_b').replace('seriec', 'serie_c'); }

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#07111F' }, flex: { flex: 1, minWidth: 0 },
  header: { minHeight: 62, flexDirection: 'row', alignItems: 'center', gap: 11, paddingHorizontal: 14, borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,.09)', backgroundColor: '#091422' },
  back: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center', borderRadius: 10, backgroundColor: '#14243A' }, title: { color: '#F7F8FA', fontSize: 16, fontWeight: '900' }, subtitle: { color: '#9BACBF', fontSize: 8, marginTop: 3 },
  content: { gap: 12, padding: 13, paddingBottom: 30 }, adminFrame: { alignItems: 'center', gap: 6, padding: 13, borderRadius: 15, borderWidth: 1, borderColor: '#A17B32', backgroundColor: '#171D24' }, adminFrameTop: { flexDirection: 'row', alignItems: 'center', gap: 7 }, adminKicker: { color: '#F4D77D', fontSize: 8, fontWeight: '900', letterSpacing: 1.3 }, adminPortraitFrame: { width: 130, height: 158, padding: 5, borderRadius: 9, borderWidth: 2, borderColor: '#D3AC4A', backgroundColor: '#2A2418', position: 'relative' }, adminPortrait: { width: '100%', height: '100%', borderRadius: 4 }, adminRibbon: { position: 'absolute', top: 13, left: -6, minWidth: 39, paddingVertical: 4, alignItems: 'center', backgroundColor: '#7D302A', borderTopWidth: 1, borderBottomWidth: 1, borderColor: '#E4C36A', transform: [{ rotate: '-8deg' }] }, adminRibbonText: { color: '#FFF0BE', fontSize: 8, fontWeight: '900', letterSpacing: 1 }, adminName: { color: '#F6DE9A', fontSize: 12, fontWeight: '900', textAlign: 'center' }, adminCaption: { maxWidth: 280, color: '#B9B6A9', fontSize: 8, lineHeight: 13, textAlign: 'center' },
  state: { minHeight: 120, alignItems: 'center', justifyContent: 'center', gap: 9, padding: 15 }, stateText: { color: '#AFBED0', fontSize: 9, textAlign: 'center', lineHeight: 14 }, stats: { flexDirection: 'row', gap: 7 }, stat: { flex: 1, alignItems: 'center', padding: 9, borderRadius: 9, borderWidth: 1, borderColor: '#293A4E', backgroundColor: '#111E2F' }, statValue: { color: '#F5D05A', fontSize: 16, fontWeight: '900' }, statLabel: { color: '#9AAEC2', fontSize: 7, fontWeight: '900', letterSpacing: .6, marginTop: 2 },
  sectionHead: { marginTop: 5 }, sectionTitle: { color: '#F3F5F8', fontSize: 15, fontWeight: '900' }, sectionDetail: { color: '#91A2B5', fontSize: 8, marginTop: 3 }, group: { gap: 8, padding: 10, borderRadius: 12, borderWidth: 1, borderColor: '#293A4E', backgroundColor: '#0D1A29' }, groupHead: { flexDirection: 'row', alignItems: 'center', gap: 7 }, groupTitle: { color: '#E4EDF6', fontSize: 11, fontWeight: '900' }, groupSubtitle: { color: '#9AABBD', fontSize: 7, marginTop: 2 }, count: { color: '#F3D36F', fontSize: 9, fontWeight: '900' },
  trophyCard: { minHeight: 82, flexDirection: 'row', alignItems: 'center', gap: 9, padding: 8, borderRadius: 10, borderWidth: 1, borderColor: 'rgba(255,255,255,.07)', backgroundColor: 'rgba(255,255,255,.025)' }, trophyArt: { width: 59, height: 61, alignItems: 'center', justifyContent: 'center' }, trophyCopy: { flex: 1, minWidth: 0 }, year: { color: '#F3D36F', fontSize: 8, fontWeight: '900' }, trophyName: { color: '#F0F3F7', fontSize: 10, lineHeight: 14, fontWeight: '800', marginTop: 2 }, winnerLine: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 5 }, runnerLine: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 3 }, runnerText: { flex: 1, color: '#D7DEE5', fontSize: 7, fontWeight: '800' }, beltCount: { color: '#F4D77D', fontSize: 7, fontWeight: '800', marginTop: 4 }, winnerShield: { width: 20, height: 20 }, winner: { flex: 1, color: '#AFC0D1', fontSize: 8 }, empty: { padding: 10, color: '#91A2B5', fontSize: 8, lineHeight: 13 },
  memorialGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 9 }, memorialCard: { width: '47%', alignItems: 'center', gap: 5, padding: 10, borderRadius: 11, borderWidth: 1, borderColor: '#55575A', backgroundColor: '#171B20' }, memorialFrame: { width: 92, height: 112, padding: 4, borderWidth: 2, borderColor: '#86827B', backgroundColor: '#22272D', position: 'relative' }, memorialImage: { width: '100%', height: '100%', opacity: .82 }, memorialFallback: { flex: 1, alignItems: 'center', justifyContent: 'center' }, memorialRibbon: { position: 'absolute', top: 9, left: -6, width: 28, height: 7, backgroundColor: '#151719', transform: [{ rotate: '-38deg' }] }, memorialName: { color: '#E2E2DF', fontSize: 9, fontWeight: '900', textAlign: 'center' }, memorialLabel: { color: '#A9A9A4', fontSize: 6, fontWeight: '900', letterSpacing: 1 }, emptyMemorial: { padding: 12, color: '#9BA8B5', fontSize: 8, borderRadius: 10, backgroundColor: '#101B29' },
  tabs: { flexDirection: 'row', gap: 7, padding: 4, borderRadius: 11, backgroundColor: '#101D2C' }, tab: { flex: 1, minHeight: 38, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, borderRadius: 8 }, tabSelected: { backgroundColor: '#2B2A20', borderWidth: 1, borderColor: '#806B3C' }, tabText: { color: '#A5B5C6', fontSize: 9, fontWeight: '800' }, tabTextSelected: { color: '#F5D98C' },
  rankingWrap: { gap: 9 }, rankingHero: { flexDirection: 'row', alignItems: 'center', gap: 9, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: '#806B3C', backgroundColor: '#171D24' }, rankingTitle: { color: '#F6DE9A', fontSize: 13, fontWeight: '900' }, rankingPlayers: { color: '#D8C27F', fontSize: 8, fontWeight: '800' }, scoreInfo: { flexDirection: 'row', alignItems: 'flex-start', gap: 7, padding: 10, borderRadius: 9, backgroundColor: '#1B2630' }, scoreInfoText: { flex: 1, color: '#B8C5D1', fontSize: 8, lineHeight: 13 }, rankCard: { minHeight: 71, flexDirection: 'row', alignItems: 'center', gap: 8, padding: 9, borderRadius: 11, borderWidth: 1, borderColor: '#293A4E', backgroundColor: '#101D2C' }, rankCardFirst: { borderColor: '#A17B32', backgroundColor: '#211F1A' }, rankPlace: { width: 31, height: 31, alignItems: 'center', justifyContent: 'center', borderRadius: 9, backgroundColor: '#1D3043' }, rankPlaceFirst: { backgroundColor: '#594722' }, rankPlaceText: { color: '#D8E1EA', fontSize: 9, fontWeight: '900' }, rankPlaceTextFirst: { color: '#FFE59A' }, rankShield: { width: 29, height: 29 }, rankPlayerCopy: { flex: 1, minWidth: 0 }, rankPlayerName: { color: '#F0F3F7', fontSize: 10, fontWeight: '900' }, rankPoints: { color: '#F3D36F', fontSize: 8, fontWeight: '900', marginTop: 2 }, rankStatsLine: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginTop: 4 }, rankStat: { color: '#AEBCCC', fontSize: 7 }, rankNegative: { color: '#FF9E91', fontSize: 7, fontWeight: '800' }, relegationSummary: { color: '#FF9E91', fontSize: 8, textAlign: 'center', padding: 5 },
});
