import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { MaterialDesignIcons } from '@react-native-vector-icons/material-design-icons';
import { auth, onAuthStateChanged } from '../services/firebaseAuth';
import { database, onValue, ref } from '../services/firebaseDatabase';
import { calculateUserRoundScore, getCutForRound, getSuperligaPosition, isCompletedRound, isRestaRound, roundNumber } from '../utils/restaUm';

const SEASON = '2027';

export default function RestaUmScreen() {
  const router = useRouter();
  const [uid, setUid] = useState(null);
  const [edition, setEdition] = useState({});
  const [rounds, setRounds] = useState([]);
  const [standings, setStandings] = useState({});
  const [users, setUsers] = useState({});
  const [teams, setTeams] = useState({});
  const [seasonStatus, setSeasonStatus] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => onAuthStateChanged(auth, (user) => {
    if (!user) { router.replace('/entrar'); return; }
    setUid(user.uid);
  }), [router]);

  useEffect(() => {
    if (!uid) return undefined;
    let alive = true;
    const stop = [
      onValue(ref(database, `tournaments/restaUm/${SEASON}`), (snapshot) => { if (alive) { setEdition(snapshot.val() || {}); setLoading(false); setError(false); } }, () => { if (alive) { setLoading(false); setError(true); } }),
      onValue(ref(database, `seasons/${SEASON}/rounds`), (snapshot) => { if (alive) setRounds(Object.entries(snapshot.val() || {}).map(([id, round]) => ({ id, ...round })).sort((a, b) => Number(a.roundNumber || a.seqNumber || 0) - Number(b.roundNumber || b.seqNumber || 0))); }, () => { if (alive) setError(true); }),
      onValue(ref(database, `tournaments/superliga/${SEASON}/regular/standings`), (snapshot) => { if (alive) setStandings(snapshot.val() || {}); }, () => {}),
      onValue(ref(database, 'users'), (snapshot) => { if (alive) setUsers(snapshot.val() || {}); }, () => {}),
      onValue(ref(database, 'teams'), (snapshot) => { if (alive) setTeams(snapshot.val() || {}); }, () => {}),
      onValue(ref(database, `seasons/${SEASON}/status`), (snapshot) => { if (alive) setSeasonStatus(snapshot.val() || ''); }, () => {}),
    ];
    return () => { alive = false; stop.forEach((unsubscribe) => unsubscribe()); };
  }, [uid]);

  const modernParticipants = participantIds(edition.participants);
  const activeEdition = edition;
  const roundList = rounds;
  const participants = useMemo(() => modernParticipants, [modernParticipants]);
  const eliminations = useMemo(() => edition.eliminations || {}, [edition.eliminations]);
  const eliminatedIds = useMemo(() => new Set(Object.values(eliminations).map((entry) => entry?.eliminatedUserId).filter(Boolean)), [eliminations]);
  const survivors = useMemo(() => participants.filter((id) => !eliminatedIds.has(id)), [participants, eliminatedIds]);
  const activeRound = useMemo(() => roundList.find((round) => Number(round.status) === 1 && isRestaRound(round)) || roundList.filter((round) => isCompletedRound(round) && isRestaRound(round)).at(-1) || null, [roundList]);
  const ranked = useMemo(() => survivors.map((playerId) => ({
    playerId,
    score: activeRound ? calculateUserRoundScore(activeRound, playerId, { includeLive: Number(activeRound.status) === 1 }) : 0,
    superligaPosition: getSuperligaPosition(standings, playerId),
    profile: users[playerId] || {},
  })).sort((a, b) => b.score - a.score || a.superligaPosition - b.superligaPosition || playerName(a.profile, teams).localeCompare(playerName(b.profile, teams), 'pt-BR')), [survivors, activeRound, standings, users, teams]);
  const configuredCut = Math.max(1, Number(activeEdition.config?.eliminationsPerRound) || 1);
  const confirmedCuts = activeRound ? getCutForRound(eliminations, activeRound.id).length : 0;
  const confirmedCutEntries = useMemo(() => activeRound ? getCutForRound(eliminations, activeRound.id).sort((a, b) => Number(a[1].order || 0) - Number(b[1].order || 0)) : [], [activeRound, eliminations]);
  const cutCount = activeRound && !confirmedCuts ? Math.min(configuredCut, Math.max(0, survivors.length - 1)) : 0;
  const cutIds = useMemo(() => new Set([...ranked].sort((a, b) => a.score - b.score || b.superligaPosition - a.superligaPosition).slice(0, cutCount).map((row) => row.playerId)), [ranked, cutCount]);
  const activeRoundIsLive = Boolean(activeRound && !isCompletedRound(activeRound));
  const editionStatus = activeEdition.status || 'pending';
  const myRank = ranked.findIndex((row) => row.playerId === uid) + 1;

  function shieldFor(profile) {
    const teamId = profile.teamId || (typeof profile.team === 'string' ? profile.team : profile.team?.id);
    const team = teams[teamId] || {};
    return profile.useCustomShield && profile.customShield ? profile.customShield : profile.favoriteTeam?.logo || profile.teamImage || team.image || '';
  }

  return <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
    <View style={styles.header}>
      <Pressable accessibilityRole="button" accessibilityLabel="Voltar" onPress={() => router.back()} style={styles.back}><MaterialDesignIcons name="arrow-left" size={21} color="#F4F7FB" /></Pressable>
      <View style={styles.flex}><Text style={styles.title}>Resta Um</Text><Text style={styles.subtitle}>Sobreviva à rodada. Um corte pode mudar tudo.</Text></View>
      <MaterialDesignIcons name="chess-king" size={25} color="#B9F276" />
    </View>
    <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
      {loading ? <View style={styles.state}><ActivityIndicator color="#B9F276" size="large" /><Text style={styles.muted}>Carregando disputa…</Text></View>
        : error ? <View style={styles.state}><MaterialDesignIcons name="cloud-alert-outline" size={28} color="#FF9E91" /><Text style={styles.muted}>Não foi possível sincronizar o Resta Um agora.</Text></View>
          : <>
            <View style={styles.hero}><View style={styles.heroIcon}><MaterialDesignIcons name={editionStatus === 'complete' ? 'trophy' : 'chess-king'} size={27} color="#B9F276" /></View><View style={styles.flex}><Text style={styles.kicker}>TEMPORADA {SEASON} · {statusLabel(editionStatus)}</Text><Text style={styles.heroTitle}>{editionStatus === 'complete' ? 'Temos um campeão' : 'A disputa continua'}</Text><Text style={styles.muted}>{survivors.length} sobrevivente(s) de {participants.length} participantes · temporada {seasonLabel(seasonStatus)}</Text></View></View>
            {editionStatus === 'pending' ? <View style={styles.notice}><MaterialDesignIcons name="clock-outline" size={19} color="#FFD987" /><Text style={styles.noticeText}>A edição ainda não começou. O administrador definirá quando a disputa será iniciada.</Text></View> : <>
              <View style={styles.metrics}><Metric label="VIVOS" value={survivors.length} /><Metric label="ELIMINADOS" value={eliminatedIds.size} /><Metric label="CORTE DA RODADA" value={confirmedCuts || cutCount || '—'} /></View>
              {activeEdition.winnerUid && <View style={styles.champion}><MaterialDesignIcons name="trophy" size={21} color="#F5D05A" /><Text style={styles.championText}>CAMPEÃO · {playerName(users[activeEdition.winnerUid] || {}, teams)}</Text></View>}
              <View style={styles.sectionHead}><View style={styles.flex}><Text style={styles.sectionTitle}>Classificação da rodada</Text><Text style={styles.muted}>{activeRound ? `Rodada ${roundNumber(activeRound)} · ${activeRoundIsLive ? 'ao vivo, parcial' : confirmedCuts ? 'corte confirmado' : 'resultado fechado'}` : 'Aguardando uma rodada válida para a disputa'}</Text></View><MaterialDesignIcons name="chart-box-outline" size={20} color="#AFC5DD" /></View>
              {activeRound && ranked.length ? <View style={styles.table}>
                <View style={styles.tableHeader}><Text style={styles.tableHeaderText}>POS.</Text><Text style={[styles.tableHeaderText, styles.playerColumn]}>JOGADOR</Text><Text style={styles.tableHeaderText}>PTS</Text><Text style={styles.tableHeaderText}>STATUS</Text></View>
                {ranked.map((row, index) => <View key={row.playerId}>
                  {index === ranked.length - cutCount && cutCount > 0 && <View style={styles.cutLine}><View style={styles.cutRule} /><Text style={styles.cutText}>LINHA DE CORTE · {cutCount} sai(em)</Text><View style={styles.cutRule} /></View>}
                  <View style={[styles.row, row.playerId === uid && styles.myRow, cutIds.has(row.playerId) && styles.atRisk]}>
                    <Text style={[styles.position, cutIds.has(row.playerId) && styles.dangerText]}>{String(index + 1).padStart(2, '0')}</Text>
                    {shieldFor(row.profile) ? <Image source={{ uri: shieldFor(row.profile) }} resizeMode="contain" style={styles.shield} /> : <MaterialDesignIcons name="shield-outline" size={18} color="#92A9C1" />}
                    <View style={[styles.flex, styles.nameWrap]}><Text numberOfLines={1} style={styles.playerName}>{playerName(row.profile, teams)}{row.playerId === uid ? ' · você' : ''}</Text><Text style={styles.detail}>{Number.isFinite(row.superligaPosition) && row.superligaPosition < 9999 ? `Superliga ${row.superligaPosition}º` : 'Sem posição na Superliga'}</Text></View>
                    <Text style={styles.points}>{row.score}<Text style={styles.pointUnit}> pts</Text></Text>
                    <MaterialDesignIcons name={cutIds.has(row.playerId) ? 'alert-circle-outline' : 'check-circle-outline'} size={17} color={cutIds.has(row.playerId) ? '#FF9E91' : '#B9F276'} />
                  </View>
                </View>)}
                {cutCount > 0 && <View style={styles.legend}><MaterialDesignIcons name="information-outline" size={16} color="#FFD987" /><Text style={styles.legendText}>{activeRoundIsLive ? 'Parcial: a pontuação muda conforme os resultados são atualizados.' : 'Corte estimado conforme a pontuação da rodada.'} Em empate, a pior posição vigente na Superliga fica abaixo.</Text></View>}
                {!!myRank && <Text style={cutIds.has(uid) ? styles.myRisk : styles.mySafe}>{confirmedCuts ? `Corte confirmado: ${confirmedCuts} eliminado(s) nesta rodada.` : cutCount ? cutIds.has(uid) ? `Você está na zona de corte (${myRank}º).` : `Você está em ${myRank}º e, neste momento, fora da zona de corte.` : `Sua posição nesta rodada: ${myRank}º.`}</Text>}
              </View> : <View style={styles.notice}><MaterialDesignIcons name="calendar-blank-outline" size={18} color="#AFC5DD" /><Text style={styles.noticeText}>A classificação aparece assim que houver uma rodada marcada para contar no Resta Um.</Text></View>}
              {confirmedCutEntries.length > 0 && <View style={styles.confirmedCut}><Text style={styles.confirmedCutTitle}>CORTE CONFIRMADO · RODADA {roundNumber(activeRound)}</Text>{confirmedCutEntries.map(([key, entry]) => <View key={key} style={styles.confirmedCutRow}><MaterialDesignIcons name="skull-outline" size={16} color="#FF9E91" /><Text style={styles.confirmedCutText}>{playerName(users[entry.eliminatedUserId] || {}, teams)} · {entry.score ?? '—'} pts{entry.tieBreakerUsed ? ' · desempate pela Superliga' : ''}</Text></View>)}</View>}
              <View style={styles.sectionHead}><View style={styles.flex}><Text style={styles.sectionTitle}>Eliminados</Text><Text style={styles.muted}>Registro da edição</Text></View><MaterialDesignIcons name="skull-outline" size={20} color="#FF9E91" /></View>
              {Object.entries(eliminations).filter(([, entry]) => entry?.eliminatedUserId).sort((a, b) => Number(a[1].timestamp || 0) - Number(b[1].timestamp || 0)).map(([key, entry]) => <View key={key} style={styles.elimination}><MaterialDesignIcons name="skull-outline" size={18} color="#FF9E91" /><View style={styles.flex}><Text style={styles.playerName}>{playerName(users[entry.eliminatedUserId] || {}, teams)}</Text><Text style={styles.detail}>{entry.isManual ? 'Eliminação manual' : `Rodada ${entry.roundNumber || '—'}`}{entry.score !== undefined ? ` · ${entry.score} pts` : ''}</Text></View><Text style={styles.eliminatedLabel}>ELIMINADO</Text></View>)}
              {!eliminatedIds.size && <Text style={styles.empty}>Ninguém foi eliminado ainda. Boa sorte para todos!</Text>}
            </>}
          </>}
    </ScrollView>
  </SafeAreaView>;
}

function playerName(profile, teams) {
  const teamId = profile.teamId || (typeof profile.team === 'string' ? profile.team : profile.team?.id);
  const team = teams[teamId] || {};
  return profile.customTeamName?.trim() || profile.name || team.name || 'Jogador';
}
function participantIds(value) { return Array.isArray(value) ? value.filter(Boolean) : Object.keys(value || {}); }
function statusLabel(status) { return ({ pending: 'AGUARDANDO INÍCIO', active: 'EM ANDAMENTO', em_andamento: 'EM ANDAMENTO', complete: 'CONCLUÍDA', concluida: 'CONCLUÍDA' })[status] || 'NÃO CONFIGURADA'; }
function seasonLabel(status) { return ({ a_iniciar: 'a iniciar', em_andamento: 'em andamento', concluida: 'concluída' })[status] || 'sem status'; }
function Metric({ label, value }) { return <View style={styles.metric}><Text style={styles.metricValue}>{value}</Text><Text style={styles.metricLabel}>{label}</Text></View>; }

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#06142F' }, header: { minHeight: 70, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, borderBottomWidth: 1, borderBottomColor: '#203A60' }, back: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center', borderRadius: 12, backgroundColor: '#102844' }, flex: { flex: 1, minWidth: 0 }, title: { color: '#F4F7FB', fontSize: 18, fontWeight: '900' }, subtitle: { color: '#A7BBD5', fontSize: 10, marginTop: 3 }, content: { padding: 16, paddingBottom: 30, gap: 15 }, state: { minHeight: 180, alignItems: 'center', justifyContent: 'center', gap: 10 }, muted: { color: '#9FB5CB', fontSize: 10, lineHeight: 15 }, hero: { flexDirection: 'row', alignItems: 'center', gap: 13, padding: 15, borderRadius: 17, borderWidth: 1, borderColor: '#355574', backgroundColor: '#0C2547' }, heroIcon: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center', borderRadius: 14, backgroundColor: '#183A35' }, kicker: { color: '#B9F276', fontSize: 8, fontWeight: '900', letterSpacing: 1 }, heroTitle: { color: '#F4F7FB', fontSize: 17, fontWeight: '900', marginTop: 4 }, notice: { flexDirection: 'row', alignItems: 'center', gap: 9, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: '#645331', backgroundColor: '#302B23' }, noticeText: { flex: 1, color: '#E6D6AE', fontSize: 10, lineHeight: 15 }, metrics: { flexDirection: 'row', gap: 8 }, metric: { flex: 1, padding: 11, borderRadius: 12, borderWidth: 1, borderColor: '#29496B', backgroundColor: '#0C2547' }, metricValue: { color: '#B9F276', fontSize: 19, fontWeight: '900' }, metricLabel: { color: '#AFC5DD', fontSize: 7, fontWeight: '800', marginTop: 4 }, champion: { minHeight: 47, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 9, borderRadius: 12, borderWidth: 1, borderColor: '#79683D', backgroundColor: '#342F24' }, championText: { color: '#FFE39A', fontSize: 11, fontWeight: '900' }, sectionHead: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 2 }, sectionTitle: { color: '#F2F6FA', fontSize: 15, fontWeight: '900' }, table: { padding: 10, borderRadius: 14, borderWidth: 1, borderColor: '#29496B', backgroundColor: '#0B2241' }, tableHeader: { minHeight: 27, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 4 }, tableHeaderText: { color: '#8199B3', fontSize: 7, fontWeight: '900', width: 29, textAlign: 'center' }, playerColumn: { flex: 1, textAlign: 'left' }, row: { minHeight: 55, flexDirection: 'row', alignItems: 'center', gap: 7, paddingHorizontal: 5, borderBottomWidth: 1, borderBottomColor: 'rgba(153,182,211,.1)' }, myRow: { backgroundColor: 'rgba(185,242,118,.07)', borderRadius: 8 }, atRisk: { borderColor: 'rgba(255,158,145,.28)', backgroundColor: 'rgba(255,120,110,.055)' }, position: { width: 26, color: '#AFC5DD', textAlign: 'center', fontSize: 10, fontWeight: '900' }, dangerText: { color: '#FF9E91' }, shield: { width: 23, height: 23 }, nameWrap: { marginLeft: 1 }, playerName: { color: '#F0F5FA', fontSize: 10, fontWeight: '800' }, detail: { color: '#8EA6C0', fontSize: 8, marginTop: 3 }, points: { minWidth: 38, color: '#F2F6FA', fontSize: 12, textAlign: 'right', fontWeight: '900' }, pointUnit: { color: '#8EA6C0', fontSize: 7, fontWeight: '700' }, cutLine: { minHeight: 32, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 3 }, cutRule: { flex: 1, height: 1, backgroundColor: '#FF8377' }, cutText: { color: '#FF9E91', fontSize: 7, letterSpacing: .7, fontWeight: '900' }, legend: { flexDirection: 'row', alignItems: 'flex-start', gap: 7, paddingTop: 9 }, legendText: { flex: 1, color: '#B4C3D3', fontSize: 8, lineHeight: 13 }, myRisk: { color: '#FF9E91', fontSize: 9, fontWeight: '900', marginTop: 5 }, mySafe: { color: '#B9F276', fontSize: 9, fontWeight: '900', marginTop: 5 }, confirmedCut: { gap: 7, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: '#593F4B', backgroundColor: '#261F36' }, confirmedCutTitle: { color: '#FF9E91', fontSize: 9, fontWeight: '900', letterSpacing: .4 }, confirmedCutRow: { flexDirection: 'row', alignItems: 'center', gap: 7 }, confirmedCutText: { flex: 1, color: '#F1D6D9', fontSize: 9, fontWeight: '700' }, elimination: { minHeight: 53, flexDirection: 'row', alignItems: 'center', gap: 10, padding: 11, borderRadius: 11, borderWidth: 1, borderColor: '#593F4B', backgroundColor: '#261F36' }, eliminatedLabel: { color: '#FF9E91', fontSize: 7, fontWeight: '900' }, empty: { color: '#9FB5CB', fontSize: 10, padding: 12, textAlign: 'center' },
});
