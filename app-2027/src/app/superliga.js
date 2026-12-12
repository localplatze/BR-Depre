import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Image, ImageBackground, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { MaterialDesignIcons } from '@react-native-vector-icons/material-design-icons';
import { makeTeamInitials, PlayerAvatar, PlayerCrest } from '../components/IdentityArt';
import { DEFAULT_AVATAR_CONFIG, normalizeAvatarConfig } from '../components/avatar-engine/config';
import { auth, onAuthStateChanged } from '../services/firebaseAuth';
import { database, get, onValue, ref } from '../services/firebaseDatabase';
import { calculateUserRoundScore, isCompletedRound } from '../utils/restaUm';

const STADIUM = require('../../assets/brand/stadium-night.jpg');
const SEASON = '2027';
const EMPTY_OBJECT = Object.freeze({});
const TABS = [
  ['regular', 'GERAL', 'table-large'],
  ['top8', 'LIGA TOP 8', 'trophy-outline'],
  ['secondary', 'X-SALADA', 'table-large'],
];

export default function SuperligaScreen() {
  const router = useRouter();
  const [phase, setPhase] = useState(null);
  const [seasonData, setSeasonData] = useState(null);
  const [seasonStatus, setSeasonStatus] = useState(null);
  const [seasonMembers, setSeasonMembers] = useState({});
  const [liveRounds, setLiveRounds] = useState([]);
  const [users, setUsers] = useState({});
  const [teams, setTeams] = useState({});
  const [playerUid, setPlayerUid] = useState(null);
  const [loadingLeague, setLoadingLeague] = useState(true);
  const [loadingMembers, setLoadingMembers] = useState(true);
  const [error, setError] = useState(false);
  const [selectedPlayer, setSelectedPlayer] = useState(null);
  const [playerHistory, setPlayerHistory] = useState([]);
  const [detailLoading, setDetailLoading] = useState(false);
  const [seasonRounds, setSeasonRounds] = useState(null);
  const uid = playerUid;

  useEffect(() => {
    let alive = true;
    let stops = [];
    const stopAuth = onAuthStateChanged(auth, (user) => {
      if (!user) {
        router.replace('/entrar');
        return;
      }
      setPlayerUid(user.uid);
      stops.forEach((stop) => stop());
      stops = [];
      setLoadingLeague(true);
      setLoadingMembers(true);
      setError(false);
      stops.push(onValue(ref(database, `tournaments/superliga/${SEASON}`), (snapshot) => {
        if (alive) { setSeasonData(snapshot.val() || null); setLoadingLeague(false); }
      }, () => { if (alive) { setError(true); setLoadingLeague(false); } }));
      stops.push(onValue(ref(database, `seasons/${SEASON}/status`), (snapshot) => {
        if (alive) setSeasonStatus(snapshot.val());
      }, () => {}));
      stops.push(onValue(ref(database, `seasons/${SEASON}/members`), (snapshot) => {
        if (alive) { setSeasonMembers(snapshot.val() || {}); setLoadingMembers(false); }
      }, () => { if (alive) { setError(true); setLoadingMembers(false); } }));
      stops.push(onValue(ref(database, `seasons/${SEASON}/rounds`), (snapshot) => {
        if (alive) setLiveRounds(Object.entries(snapshot.val() || {}).filter(([, round]) => Number(round?.status) === 1).map(([id, round]) => ({ id, ...round })));
      }, () => { if (alive) setError(true); }));
    });
    return () => {
      alive = false;
      stopAuth();
      stops.forEach((stop) => stop());
    };
  }, [router]);

  const displayData = seasonData;
  const regular = displayData?.regular || EMPTY_OBJECT;
  const top8 = displayData?.top8 || EMPTY_OBJECT;
  const secondary = displayData?.secondary || EMPTY_OBJECT;
  const eligibleIds = useMemo(() => new Set(Object.entries(seasonMembers).filter(([, member]) => member?.eligible === true).map(([id]) => id)), [seasonMembers]);
  const rosterIds = useMemo(() => [...new Set([
    uid,
    ...eligibleIds,
    ...participantIds(regular.participants),
    ...participantIds(regular.standings || regular.table),
    ...participantIds(top8.participants),
    ...participantIds(top8.standings || top8.table),
    ...participantIds(secondary.participants),
    ...participantIds(secondary.standings || secondary.table),
  ].filter((id) => id && eligibleIds.has(id)))].sort(), [uid, regular, top8, secondary, eligibleIds]);
  const profilesLoaded = rosterIds.every((id) => Object.prototype.hasOwnProperty.call(users, id));
  const loading = loadingLeague || loadingMembers || !profilesLoaded;
  const teamIds = useMemo(() => [...new Set(Object.values(users).map((user) => user?.teamId || user?.team).filter(Boolean))].sort(), [users]);
  const regularRows = useMemo(() => standingsRows(regular.standings || regular.table, users, eligibleIds, undefined, teams, [...eligibleIds]), [regular, users, teams, eligibleIds]);
  const regularLiveRound = useMemo(() => phaseLiveRound(liveRounds, 'regular', regular.status, displayData?.config?.roundStages), [liveRounds, regular.status, displayData]);
  const regularLive = Boolean(regularLiveRound && hasLiveRoundProgress(regularLiveRound));
  const regularDisplayRows = useMemo(() => regularLive ? addLiveRoundPoints(regularRows, regularLiveRound) : regularRows, [regularRows, regularLiveRound, regularLive]);
  const top8Ids = useMemo(() => participantIds(top8.participants), [top8.participants]);
  const eligibleTop8Ids = useMemo(() => top8Ids.filter((id) => eligibleIds.has(id)), [top8Ids, eligibleIds]);
  const top8Rows = useMemo(() => standingsRows(top8.standings || top8.table, users, eligibleTop8Ids, top8.startingBonus || top8.startingBonusByUid, teams, eligibleTop8Ids), [top8, users, eligibleTop8Ids, teams]);
  const top8LiveRound = useMemo(() => phaseLiveRound(liveRounds, 'top8', top8.status, displayData?.config?.roundStages), [liveRounds, top8.status, displayData]);
  const top8Live = Boolean(top8LiveRound && hasLiveRoundProgress(top8LiveRound));
  const top8DisplayRows = useMemo(() => top8Live ? addLiveRoundPoints(top8Rows, top8LiveRound) : top8Rows, [top8Rows, top8LiveRound, top8Live]);
  const secondaryIds = useMemo(() => participantIds(secondary.participants).filter((id) => eligibleIds.has(id)), [secondary, eligibleIds]);
  const secondaryRows = useMemo(() => standingsRows(secondary.standings || secondary.table, users, secondaryIds, undefined, teams, secondaryIds), [secondary, users, secondaryIds, teams]);
  const secondaryLiveRound = useMemo(() => phaseLiveRound(liveRounds, 'secondary', secondary.status, displayData?.config?.roundStages), [liveRounds, secondary.status, displayData]);
  const secondaryLive = Boolean(secondaryLiveRound && hasLiveRoundProgress(secondaryLiveRound));
  const secondaryDisplayRows = useMemo(() => secondaryLive ? addLiveRoundPoints(secondaryRows, secondaryLiveRound) : secondaryRows, [secondaryRows, secondaryLiveRound, secondaryLive]);
  const cutoff = Number(regular.cutoffBrasileiraoRound || displayData?.config?.cutoffBrasileiraoRound || 30);
  const currentBrazilRound = Number(regular.currentBrasileiraoRound || regular.brasileiraoRoundNumber || regular.brasileiraoRound || 0);
  const phaseStatuses = [regular.status, top8.status, secondary.status];
  const showSeasonSetup = !displayData || phaseStatuses.every((status) => !status);
  const splitStageAvailable = isPhaseActive(top8.status) || isPhaseFinished(top8.status) || isPhaseActive(secondary.status) || isPhaseFinished(secondary.status);
  const selectedPhase = phase || (splitStageAvailable ? eligibleTop8Ids.includes(uid) ? 'top8' : secondaryIds.includes(uid) ? 'secondary' : 'regular' : 'regular');
  const regularClosed = isPhaseFinished(regular.status);
  const cutoffProgress = regularClosed ? 100 : Math.min(100, Math.max(0, (currentBrazilRound / cutoff) * 100));

  useEffect(() => {
    let alive = true;
    if (!rosterIds.length) return () => { alive = false; };
    const fields = ['name', 'customTeamName', 'teamId', 'team', 'useCustomShield', 'shieldConfig', 'customShield', 'favoriteTeam', 'teamImage', 'avatarConfig'];
    Promise.all(rosterIds.map(async (id) => {
      const values = await Promise.all(fields.map(async (field) => {
        const snapshot = await get(ref(database, `users/${id}/${field}`));
        return snapshot.val();
      }));
      return [id, Object.fromEntries(fields.map((field, index) => [field, values[index]]))];
    })).then((entries) => { if (alive) setUsers(Object.fromEntries(entries)); })
      .catch(() => { if (alive) { setError(true); setUsers((current) => ({ ...current, ...Object.fromEntries(rosterIds.map((id) => [id, current[id] || {}])) })); } });
    return () => { alive = false; };
  }, [rosterIds]);

  useEffect(() => {
    let alive = true;
    if (!teamIds.length) return () => { alive = false; };
    Promise.all(teamIds.map(async (id) => {
      const snapshot = await get(ref(database, `teams/${id}`));
      return [id, snapshot.val() || {}];
    })).then((entries) => { if (alive) setTeams(Object.fromEntries(entries)); })
      .catch(() => { if (alive) setError(true); });
    return () => { alive = false; };
  }, [teamIds]);

  async function openPlayerDetails(row, position, phaseKey) {
    setSelectedPlayer({ row, position, phaseKey });
    setPlayerHistory([]);
    setDetailLoading(true);
    try {
      let rounds = seasonRounds;
      if (!rounds) {
        const snapshot = await get(ref(database, `seasons/${SEASON}/rounds`));
        rounds = Object.entries(snapshot.val() || {}).map(([id, round]) => ({ id, ...round }));
        setSeasonRounds(rounds);
      }
      const completed = rounds.filter((round) => isCompletedRound(round) && roundBelongsToPhase(round, phaseKey, displayData?.config?.roundStages))
        .sort((a, b) => Number(a.roundNumber || a.seqNumber || 0) - Number(b.roundNumber || b.seqNumber || 0));
      const history = completed.filter((round) => hasUserPrediction(round, row.uid)).map((round) => ({
        round: round.roundNumber || round.seqNumber || '—',
        points: calculateUserRoundScore(round, row.uid),
      })).slice(-12);
      setPlayerHistory(history);
    } catch {
      setPlayerHistory([]);
      setError(true);
    } finally {
      setDetailLoading(false);
    }
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
      <ScrollView style={styles.scroll} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.masthead}>
          <ImageBackground source={STADIUM} resizeMode="cover" style={StyleSheet.absoluteFill} />
          <LinearGradient colors={['rgba(5,18,43,.35)', 'rgba(5,18,43,.96)']} style={StyleSheet.absoluteFill} />
          <View style={styles.navbar}>
            <Pressable accessibilityRole="button" accessibilityLabel="Voltar" onPress={() => router.back()} style={styles.backButton}>
              <MaterialDesignIcons name="arrow-left" size={20} color="#E6F1FF" />
            </Pressable>
          <View style={styles.seasonStamp}><Text style={styles.seasonStampText}>TEMPORADA {SEASON} · {readableSeasonStatus(seasonStatus).toUpperCase()}</Text></View>
            <View style={styles.ballMark}><MaterialDesignIcons name="soccer" size={19} color="#B9F276" /></View>
          </View>
          <Text accessibilityRole="header" style={styles.title}>SUPERLIGA</Text>
          <Text style={styles.subtitle}>Classificação da temporada · corte na {cutoff}ª rodada do Brasileirão</Text>
          <View style={styles.cutoffCompact}>
            <View style={styles.cutoffCompactTrack}><View style={[styles.progressFill, { width: `${cutoffProgress}%` }]} /></View>
            <Text style={styles.cutoffCompactLabel}>{regularClosed ? 'CORTE ENCERRADO' : currentBrazilRound > 0 ? `BR ${currentBrazilRound}/${cutoff}` : `CORTE · ${cutoff}ª`}</Text>
          </View>
        </View>

        {error && <View style={styles.errorBanner}><MaterialDesignIcons name="cloud-alert-outline" size={18} color="#FFB5A9" /><Text style={styles.errorText}>Não consegui atualizar a classificação. Confira sua conexão.</Text></View>}
        {splitStageAvailable && <View style={styles.phaseTabs}>
          {TABS.map(([key, label, icon]) => {
            const selected = selectedPhase === key;
            const status = phaseStatus(key, regular, top8, secondary);
            return <Pressable key={key} accessibilityRole="tab" accessibilityState={{ selected }} onPress={() => setPhase(key)} style={[styles.phaseTab, selected && styles.phaseTabSelected]}>
              <MaterialDesignIcons name={icon} size={17} color={selected ? '#071B38' : '#91A9C7'} />
              <Text numberOfLines={1} style={[styles.phaseTabLabel, selected && styles.phaseTabLabelSelected]}>{label}</Text>
              <Text style={[styles.phaseTabStatus, selected && styles.phaseTabStatusSelected]}>{status}</Text>
            </Pressable>;
          })}
        </View>}

        {loading ? <View style={styles.loading}><ActivityIndicator color="#A6F16A" size="large" /><Text style={styles.loadingText}>Buscando a classificação…</Text></View> : (
          selectedPhase === 'regular'
            ? <RegularSeasonPanel data={regular} rows={regularDisplayRows} uid={uid} cutoff={cutoff} configured={!showSeasonSetup} teams={teams} liveRound={regularLive ? regularLiveRound : null} onSelectPlayer={(row, position) => openPlayerDetails(row, position, 'regular')} />
            : selectedPhase === 'top8'
            ? <Top8Panel data={top8} rows={top8DisplayRows} uid={uid} teams={teams} liveRound={top8Live ? top8LiveRound : null} onSelectPlayer={(row, position) => openPlayerDetails(row, position, 'top8')} />
              : <SecondaryPanel data={secondary} rows={secondaryDisplayRows} teams={teams} uid={uid} liveRound={secondaryLive ? secondaryLiveRound : null} onSelectPlayer={(row, position) => openPlayerDetails(row, position, 'secondary')} />
        )}

        <View style={styles.rulesStrip}>
          <MaterialDesignIcons name="scale-balance" size={18} color="#91A9C7" />
          <Text style={styles.rulesCopy}>Empate: pontos totais, pontos na última rodada concluída e melhor posição na rodada anterior.</Text>
        </View>
      </ScrollView>
      <Modal transparent visible={Boolean(selectedPlayer)} animationType="slide" onRequestClose={() => setSelectedPlayer(null)}>
        <View style={styles.playerModalBackdrop}>
          <Pressable accessibilityRole="button" accessibilityLabel="Fechar detalhes do jogador" style={StyleSheet.absoluteFill} onPress={() => setSelectedPlayer(null)} />
          <View style={styles.playerModal}>
            <View style={styles.modalHandle} />
            <View style={styles.modalTitleRow}><Text style={styles.modalTitle}>Ficha do jogador</Text><Pressable accessibilityRole="button" accessibilityLabel="Fechar" onPress={() => setSelectedPlayer(null)} style={styles.modalClose}><MaterialDesignIcons name="close" size={20} color="#EAF1F9" /></Pressable></View>
            {selectedPlayer && <>
              <View style={styles.profileSummary}>
                <View style={styles.avatarFrame}><PlayerAvatar config={normalizeAvatarConfig(selectedPlayer.row.player?.avatarConfig || DEFAULT_AVATAR_CONFIG)} size={88} initials={makeTeamInitials(selectedPlayer.row.name)} /></View>
                <View style={styles.profileIdentity}><Text style={styles.profilePlayerName}>{selectedPlayer.row.player?.name || 'Jogador'}</Text><Text style={styles.profileTeamName}>{selectedPlayer.row.player?.customTeamName || teams[selectedPlayer.row.player?.teamId || selectedPlayer.row.player?.team]?.name || selectedPlayer.row.player?.favoriteTeam?.name || selectedPlayer.row.name}</Text><View style={styles.profileClub}><TeamBadge user={selectedPlayer.row.player} teams={teams} displayName={selectedPlayer.row.name} size={29} /><Text style={styles.profileClubText}>{(teams[selectedPlayer.row.player?.teamId || selectedPlayer.row.player?.team] || {}).name || selectedPlayer.row.player?.favoriteTeam?.name || 'Time não definido'}</Text></View></View>
              </View>
              <View style={styles.detailStats}>
                <DetailStat label="POSIÇÃO" value={String(selectedPlayer.position).padStart(2, '0')} />
                <DetailStat label="PONTOS" value={hasStandingsData(({ regular, top8, secondary })[selectedPlayer.phaseKey]?.standings || ({ regular, top8, secondary })[selectedPlayer.phaseKey]?.table) ? selectedPlayer.row.points : '—'} />
                <DetailStat label="MÉDIA · 12 R" value={playerHistory.length ? average(playerHistory).toFixed(1) : '—'} />
                <DetailStat label="MELHOR RODADA" value={playerHistory.length ? Math.max(...playerHistory.map((item) => item.points)) : '—'} />
              </View>
              <View style={styles.historyHeading}><Text style={styles.historyTitle}>Últimas rodadas na liga</Text><Text style={styles.historyCaption}>até 12 rodadas concluídas</Text></View>
              {detailLoading ? <View style={styles.historyLoading}><ActivityIndicator color="#B9F276" /><Text style={styles.modalMuted}>Carregando desempenho…</Text></View> : playerHistory.length ? <ScrollView style={styles.historyList} showsVerticalScrollIndicator={false}>{[...playerHistory].reverse().map((item, index) => <View key={`${item.round}-${index}`} style={styles.historyRow}><Text style={styles.historyRound}>RODADA {item.round}</Text><Text style={[styles.historyPoints, item.points < 0 && styles.historyNegative]}>{item.points > 0 ? '+' : ''}{item.points}<Text style={styles.historyUnit}> pts</Text></Text></View>)}</ScrollView> : <Text style={styles.modalMuted}>Ainda não há rodadas concluídas vinculadas a esta fase.</Text>}
            </>}
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

function RegularSeasonPanel({ data, rows, uid, cutoff, configured, teams, liveRound, onSelectPlayer }) {
  const status = phaseStatus('regular', data, {}, {});
  const closed = isPhaseFinished(data.status);
  const hasPublishedStandings = hasStandingsData(data.standings || data.table) || Boolean(liveRound);
  return <View style={styles.panel}>
    <View style={styles.panelHeading}>
      <View><Text style={styles.panelTitle}>{hasPublishedStandings ? 'Classificação geral' : 'Jogadores aptos'}</Text><Text style={styles.panelSub}>{hasPublishedStandings ? `Brasileirão · corte na ${cutoff}ª rodada` : `Superliga 2027 · corte na ${cutoff}ª rodada`}</Text></View>
      <StatusPill label={status} active={isPhaseActive(data.status)} />
    </View>
    {!rows.length ? <EmptyPhase title="A lista de jogadores ainda não apareceu" detail={configured ? 'Não há participantes aptos vinculados à Superliga 2027.' : 'Os jogadores aptos aparecerão assim que a temporada for configurada.'} icon="table-large" /> : <>
      {!hasPublishedStandings && <Text style={styles.tableNotice}>Pontos ainda não publicados · lista de jogadores aptos</Text>}
      {hasPublishedStandings && <View style={styles.legendRow}>
        <View style={styles.legendItem}><View style={[styles.legendMark, styles.legendTop8]} /><Text style={styles.legendText}>Top 8</Text></View>
        <View style={styles.legendItem}><View style={[styles.legendMark, styles.legendCut]} /><Text style={styles.legendText}>Corte</Text></View>
        <View style={styles.legendItem}><View style={[styles.legendMark, styles.legendDrop]} /><Text style={styles.legendText}>Últimos 4</Text></View>
      </View>}
      <View style={styles.tableHeader}><Text style={styles.colPosition}>POS</Text><Text style={styles.colTeam}>TIME</Text><Text style={styles.colRound}>ÚLT.</Text><Text style={styles.colPoints}>PTS</Text></View>
      {rows.map((row, index) => {
        const position = index + 1;
        const isTop8 = hasPublishedStandings && position <= 8;
        const isBottomFour = hasPublishedStandings && position > rows.length - 4;
        const isLantern = position === rows.length && closed;
        return <View key={row.uid}>
          {hasPublishedStandings && position === 9 && rows.length > 8 && <View style={styles.cutDivider}><View style={styles.cutDividerLine} /><Text style={styles.cutDividerLabel}>LINHA DO CORTE · TOP 8</Text><View style={styles.cutDividerLine} /></View>}
          <Pressable accessibilityRole="button" accessibilityLabel={`Ver ficha de ${row.name}, posição ${position}`} onPress={() => onSelectPlayer(row, position)} style={[styles.tableRow, row.uid === uid && styles.ownRow, isTop8 && styles.top8Row, isBottomFour && styles.bottomFourRow]}>
            <View style={[styles.positionRail, isTop8 && styles.positionRailTop8, isBottomFour && styles.positionRailDrop]} />
            <Text style={[styles.positionText, isLantern && styles.lanternText]}>{hasPublishedStandings ? String(position).padStart(2, '0') : '—'}</Text>
            <View style={styles.teamCell}>
              <TeamBadge user={row.player} teams={teams} displayName={row.name} />
              <Text numberOfLines={1} style={[styles.teamName, row.uid === uid && styles.ownTeamName]}>{row.name}</Text>
              {isBottomFour && closed && <Text style={styles.relegatedTag}>REBAIXADO</Text>}
              {row.uid === uid && <Text style={styles.youTag}>VOCÊ</Text>}
            </View>
            <Text style={styles.roundPoints}>{hasPublishedStandings ? `${row.roundPoints > 0 ? '+' : ''}${row.roundPoints}` : '—'}</Text>
            <Text style={styles.pointsText}>{hasPublishedStandings ? row.points : '—'}</Text>
          </Pressable>
        </View>;
      })}
      <View style={styles.tableFooter}><Text style={styles.tableFooterCopy}>{liveRound ? 'Classificação parcial: os pontos da rodada entram na tabela antes do encerramento.' : !hasPublishedStandings ? 'A classificação começa quando os pontos da temporada forem publicados.' : closed ? `Classificação congelada após o corte da ${cutoff}ª rodada` : 'Zona de risco provisória: os quatro últimos após o corte recebem registro de rebaixamento.'}</Text></View>
    </>}
  </View>;
}

function Top8Panel({ data, rows, uid, teams, liveRound, onSelectPlayer }) {
  const active = isPhaseActive(data.status);
  const unlocked = isPhaseUnlocked(data.status);
  const hasPublishedStandings = hasStandingsData(data.standings || data.table) || Boolean(liveRound);
  const bonuses = data.startingBonusByPosition || { 1: 6, 2: 4, 3: 2, 4: 1 };
  const bonusCopy = [1, 2, 3, 4].map((position) => `${position}º +${Number(bonuses[position] || 0)}`).join(' · ');
  return <View style={[styles.panel, styles.topPanel]}>
    <View style={styles.panelHeading}>
      <View><Text style={styles.panelTitle}>Liga do Top 8</Text><Text style={styles.panelSub}>Pontos corridos até a última rodada</Text></View>
      <StatusPill label={phaseStatus('top8', {}, data, {})} active={active} />
    </View>
      {liveRound && <LiveRoundNotice round={liveRound} />}
    {!unlocked ? <EmptyPhase title="Oito vagas. Uma liga só deles." detail="A Liga do Top 8 começa depois que a fase geral for encerrada e segue em pontos corridos até o fim da temporada." icon="trophy-outline" /> : <>
      <View style={styles.bonusCard}><MaterialDesignIcons name="rocket-launch-outline" size={21} color="#B9F276" /><View style={styles.bonusCopy}><Text style={styles.bonusTitle}>BÔNUS DE LARGADA</Text><Text style={styles.bonusDetail}>{bonusCopy} pontos</Text></View></View>
      {!hasPublishedStandings && rows.length > 0 && <Text style={styles.tableNotice}>Pontos ainda não publicados · classificados e bônus de largada</Text>}
      {rows.length ? <StandingsList rows={rows} uid={uid} teams={teams} published={hasPublishedStandings} onSelectPlayer={onSelectPlayer} /> : <EmptyPhase title="A lista do Top 8 ainda não foi publicada" detail="Quando os oito participantes forem definidos, a tabela de pontos corridos aparecerá aqui." icon="table-large" />}
    </>}
  </View>;
}

function SecondaryPanel({ data, rows, teams, uid, liveRound, onSelectPlayer }) {
  const active = isPhaseActive(data.status);
  const unlocked = isPhaseUnlocked(data.status);
  const hasPublishedStandings = hasStandingsData(data.standings || data.table) || Boolean(liveRound);
  return <View style={[styles.panel, styles.secondaryPanel]}>
    <View style={styles.panelHeading}>
      <View><Text style={styles.panelTitle}>Classificação do X-Salada</Text><Text style={styles.panelSub}>Pontos corridos · prêmio simbólico</Text></View>
      <StatusPill label={phaseStatus('secondary', {}, {}, data)} active={active} />
    </View>
      {liveRound && <LiveRoundNotice round={liveRound} />}
    {!unlocked ? <EmptyPhase title="A disputa começa após o corte" detail="Os jogadores fora do Top 8 formam uma liga independente por pontos corridos." icon="table-large" /> : <>
      {!hasPublishedStandings && rows.length > 0 && <Text style={styles.tableNotice}>Pontos ainda não publicados · participantes definidos</Text>}
      {rows.length ? <StandingsList rows={rows} uid={uid} teams={teams} published={hasPublishedStandings} onSelectPlayer={onSelectPlayer} /> : <EmptyPhase title="Os participantes ainda não foram definidos" detail="A tabela do X-Salada aparecerá aqui depois que os participantes forem configurados." icon="table-large" />}
    </>}
  </View>;
}

function StandingsList({ rows, uid, teams, published, onSelectPlayer }) {
  return <View style={styles.miniTable}>
    <View style={styles.miniHeader}><Text style={styles.miniPos}>#</Text><Text style={styles.miniTeam}>TIME</Text><Text style={styles.miniRound}>ÚLT.</Text><Text style={styles.miniPts}>PTS</Text></View>
    {rows.map((row, index) => <Pressable key={row.uid} accessibilityRole="button" accessibilityLabel={`Ver ficha de ${row.name}, posição ${index + 1}`} onPress={() => onSelectPlayer(row, index + 1)} style={[styles.miniRow, row.uid === uid && styles.ownRow]}>
      <Text style={styles.miniPos}>{published ? String(index + 1).padStart(2, '0') : '—'}</Text><TeamBadge user={row.player} teams={teams} displayName={row.name} /><Text numberOfLines={1} style={[styles.miniTeamName, row.uid === uid && styles.ownTeamName]}>{row.name}</Text><Text style={styles.miniRound}>{published ? `${row.roundPoints > 0 ? '+' : ''}${row.roundPoints}` : '—'}</Text><Text style={styles.miniPtsValue}>{published ? row.points : '—'}</Text>
    </Pressable>)}
  </View>;
}

function TeamBadge({ user = {}, teams = {}, displayName, size = 27 }) {
  const team = teams[user.teamId || user.team] || {};
  if (user.useCustomShield && user.shieldConfig) {
    return <View style={[styles.teamBadge, { width: size, height: size }]}>
      <PlayerCrest config={user.shieldConfig} initials={makeTeamInitials(user.customTeamName || displayName || user.name)} size={size - 2} />
    </View>;
  }
  const legacyShield = user.useCustomShield && typeof user.customShield === 'string' ? user.customShield : null;
  const image = legacyShield || team.image || user.favoriteTeam?.logo || user.teamImage || null;
  return <View style={[styles.teamBadge, { width: size, height: size }]}>
    {image ? <Image source={{ uri: image }} resizeMode="contain" style={styles.teamBadgeImage} />
      : <MaterialDesignIcons name="shield-outline" size={Math.round(size * .62)} color="#AFC5DD" />}
  </View>;
}

function EmptyPhase({ title, detail, icon }) {
  return <View style={styles.emptyPhase}><MaterialDesignIcons name={icon} size={29} color="#718BAA" /><Text style={styles.emptyTitle}>{title}</Text><Text style={styles.emptyDetail}>{detail}</Text></View>;
}

function StatusPill({ label, active }) {
  return <View style={[styles.statusPill, active && styles.statusPillActive]}><View style={[styles.statusDot, active && styles.statusDotActive]} /><Text style={[styles.statusText, active && styles.statusTextActive]}>{label}</Text></View>;
}

function LiveRoundNotice({ round }) {
  const roundLabel = round.roundNumber || round.number || round.name || round.id;
  return <View style={styles.liveRoundNotice}>
    <View style={styles.liveRoundDot} />
    <View style={styles.liveRoundCopy}>
      <Text style={styles.liveRoundTitle}>CLASSIFICAÇÃO AO VIVO · RODADA {roundLabel}</Text>
      <Text style={styles.liveRoundDetail}>Parciais incluídas; a pontuação pode mudar até o fim dos jogos.</Text>
    </View>
  </View>;
}

function standingsRows(raw, users, participantFilter, bonuses = {}, teams = {}, fallbackIds = []) {
  const entries = !raw
    ? fallbackIds.map((uid) => [uid, { uid, points: 0, roundPoints: 0 }])
    : Array.isArray(raw)
    ? raw.map((entry, index) => [entry?.playerId || entry?.uid || entry?.userId || String(index), entry])
    : Object.entries(raw);
  const listedIds = new Set(entries.map(([id, entry]) => entry?.playerId || entry?.uid || entry?.userId || id));
  fallbackIds.forEach((uid) => { if (!listedIds.has(uid)) entries.push([uid, { uid, points: 0, roundPoints: 0 }]); });
  const filter = participantFilter instanceof Set ? participantFilter : Array.isArray(participantFilter) ? new Set(participantFilter) : null;
  const rows = entries.map(([uid, entry]) => {
    const playerId = entry?.playerId || entry?.uid || entry?.userId || uid;
    const user = users[playerId] || {};
    const oldTeam = teams[user.teamId || user.team] || {};
    const initialBonus = Number(bonuses[playerId] ?? entry?.startingBonus ?? entry?.bonus ?? 0) || 0;
    const earned = Number(entry?.earnedPoints ?? entry?.pointsEarned ?? entry?.points ?? entry?.totalPoints ?? entry?.pts ?? 0) || 0;
    const includesBonus = entry?.bonusIncluded === true || entry?.pointsIncludeBonus === true;
    const points = includesBonus ? earned : earned + initialBonus;
    return {
      uid: playerId,
      name: entry?.name || user.customTeamName?.trim?.() || user.name || oldTeam.name || user.favoriteTeam?.name || `Jogador ${playerId.slice?.(0, 5) || ''}`,
      points,
      roundPoints: Number(entry?.lastRoundPoints ?? entry?.roundPoints ?? 0) || 0,
      bonus: initialBonus,
      previousPosition: Number(entry?.previousPosition) || 999,
      savedPosition: Number(entry?.position) || 999,
      player: user,
    };
  }).filter((entry) => !filter || filter.has(entry.uid));
  const previousRoundRanks = new Map([...rows]
    .sort((a, b) => (b.points - b.roundPoints) - (a.points - a.roundPoints) || a.previousPosition - b.previousPosition)
    .map((row, index) => [row.uid, index + 1]));
  rows.forEach((row) => {
    if (row.previousPosition === 999) row.previousPosition = previousRoundRanks.get(row.uid) || 999;
  });
  return rows.sort(compareStandings);
}

function hasStandingsData(value) { return Array.isArray(value) ? value.length > 0 : Boolean(value && typeof value === 'object' && Object.keys(value).length); }
function phaseLiveRound(rounds, phase, status, configuredStages) {
  if (!isPhaseActive(status)) return null;
  return rounds.find((round) => roundBelongsToPhase(round, phase, configuredStages)) || null;
}
function hasLiveRoundProgress(round) {
  const matches = Array.isArray(round?.matches) ? round.matches : Object.values(round?.matches || {});
  return matches.some((match) => {
    const official = match?.finalResult;
    if (official && Number.isInteger(Number(official.homeScore)) && Number.isInteger(Number(official.awayScore))) return true;
    return ['LIVE', 'HT'].includes(match?.liveStatus)
      && isScoreValue(match?.liveScore?.home)
      && isScoreValue(match?.liveScore?.away);
  });
}
function isScoreValue(value) { return value !== null && value !== undefined && value !== '' && Number.isInteger(Number(value)) && Number(value) >= 0; }
function addLiveRoundPoints(rows, round) {
  const previousRoundRanks = new Map([...rows]
    .sort((a, b) => b.points - a.points || b.roundPoints - a.roundPoints || a.previousPosition - b.previousPosition)
    .map((row, index) => [row.uid, index + 1]));
  return rows.map((row) => {
    const roundPoints = calculateUserRoundScore(round, row.uid, { includeLive: true });
    return { ...row, points: row.points + roundPoints, roundPoints, previousPosition: previousRoundRanks.get(row.uid) || row.previousPosition, liveRoundPoints: roundPoints };
  }).sort(compareStandings);
}
function compareStandings(a, b) { return b.points - a.points || b.roundPoints - a.roundPoints || a.previousPosition - b.previousPosition; }
function roundBelongsToPhase(round, phase, configuredStages) {
  const explicitStage = round.superligaStages ?? round.superligaStage ?? configuredStages?.[round.id];
  if (explicitStage === undefined || explicitStage === null) {
    const markedForSuperliga = round.tournaments?.some((item) => String(item).toLowerCase() === 'superliga')
      || round.tournamentConfig?.superliga === true
      || round.tournamentConfig?.superliga?.enabled === true;
    return phase === 'regular' && markedForSuperliga;
  }
  const raw = explicitStage;
  const stages = Array.isArray(raw) ? raw : raw ? [raw] : [];
  return stages.includes(phase);
}
function average(history) { return history.length ? history.reduce((sum, item) => sum + item.points, 0) / history.length : 0; }
function hasUserPrediction(round, uid) {
  const matches = Array.isArray(round?.matches) ? round.matches : Object.values(round?.matches || {});
  return matches.some((match) => {
    const prediction = match?.predictions?.[uid];
    return prediction && prediction.homeScore !== undefined && prediction.awayScore !== undefined;
  });
}
function DetailStat({ label, value }) { return <View style={styles.detailStat}><Text style={styles.detailStatValue}>{value}</Text><Text style={styles.detailStatLabel}>{label}</Text></View>; }

function participantIds(value) {
  if (Array.isArray(value)) return value.map((entry) => typeof entry === 'string' ? entry : entry?.uid || entry?.playerId).filter(Boolean);
  if (value && typeof value === 'object') return Object.entries(value).filter(([, member]) => member !== false && member !== null).map(([uid]) => uid);
  return [];
}

function phaseStatus(key, regular, top8, secondary) {
  const rawStatus = ({ regular, top8, secondary })[key]?.status;
  const status = rawStatus === 1 || rawStatus === true ? 'active' : rawStatus === 2 ? 'complete' : String(rawStatus || '').toLowerCase();
  return ({ active: 'EM ANDAMENTO', ready: 'PRONTA', complete: 'ENCERRADA', finished: 'ENCERRADA', locked: 'AGUARDANDO', pending: 'AGUARDANDO' })[status] || 'AGUARDANDO';
}

function isPhaseFinished(status) {
  return status === 2 || ['complete', 'finished', 'closed'].includes(String(status || '').toLowerCase());
}

function isPhaseActive(status) {
  return status === 1 || status === true || String(status || '').toLowerCase() === 'active';
}

function isPhaseUnlocked(status) {
  return status === 1 || status === 2 || status === true || ['ready', 'active', 'complete', 'finished', 'closed'].includes(String(status || '').toLowerCase());
}

function readableSeasonStatus(status) {
  const normalized = String(status || '').trim().toLowerCase().replace(/[ -]/g, '_');
  const aliases = { draft: 'a_iniciar', preparation: 'a_iniciar', prepared: 'a_iniciar', active: 'em_andamento', open: 'em_andamento', finished: 'concluida', complete: 'concluida', closed: 'concluida' };
  return ({ a_iniciar: 'A Iniciar', em_andamento: 'Em Andamento', concluida: 'Concluída' })[aliases[normalized] || normalized] || 'Não definida';
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#071735' },
  scroll: { flex: 1 },
  content: { paddingBottom: 28 },
  masthead: { minHeight: 228, paddingHorizontal: 18, paddingTop: 6, paddingBottom: 14, justifyContent: 'flex-end', overflow: 'hidden' },
  navbar: { position: 'absolute', top: 7, left: 16, right: 16, zIndex: 2, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  backButton: { width: 42, height: 42, borderRadius: 13, backgroundColor: 'rgba(8,29,57,.88)', borderWidth: 1, borderColor: '#45668D', alignItems: 'center', justifyContent: 'center' },
  seasonStamp: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 20, borderWidth: 1, borderColor: 'rgba(185,242,118,.54)', backgroundColor: 'rgba(10,45,58,.8)' },
  seasonStampText: { color: '#D5F9AA', fontSize: 8, fontWeight: '900', letterSpacing: .65 },
  ballMark: { width: 42, height: 42, alignItems: 'center', justifyContent: 'center', borderRadius: 13, backgroundColor: 'rgba(8,29,57,.88)', borderWidth: 1, borderColor: '#45668D' },
  title: { color: '#F6F8FC', fontSize: 34, lineHeight: 40, fontWeight: '900', letterSpacing: -1.2 },
  subtitle: { maxWidth: 330, color: '#D5E0ED', fontSize: 10, lineHeight: 14, marginTop: 2 },
  cutoffCompact: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 9 },
  cutoffCompactTrack: { flex: 1, height: 3, borderRadius: 3, overflow: 'hidden', backgroundColor: '#53647A' },
  progressFill: { height: 3, borderRadius: 3, backgroundColor: '#A6F16A' },
  cutoffCompactLabel: { color: '#C5D3E2', fontSize: 7, fontWeight: '900', letterSpacing: .4 },
  errorBanner: { marginHorizontal: 16, marginTop: 12, flexDirection: 'row', alignItems: 'center', gap: 8, padding: 11, borderRadius: 12, backgroundColor: '#3B202C' },
  errorText: { flex: 1, color: '#FFD9D1', fontSize: 11, lineHeight: 16 },
  phaseTabs: { marginHorizontal: 16, marginTop: 10, flexDirection: 'row', gap: 7 },
  phaseTab: { flex: 1, minHeight: 54, paddingHorizontal: 6, paddingVertical: 7, borderRadius: 10, backgroundColor: '#0B2141', borderWidth: 1, borderColor: '#28476A', alignItems: 'center', justifyContent: 'center', gap: 3 },
  phaseTabSelected: { backgroundColor: '#B9F276', borderColor: '#D6FFA9' },
  phaseTabLabel: { color: '#CBD8E7', fontSize: 8, letterSpacing: .3, fontWeight: '900', textAlign: 'center' },
  phaseTabLabelSelected: { color: '#071B38' },
  phaseTabStatus: { color: '#829AB6', fontSize: 7, fontWeight: '800', textAlign: 'center' },
  phaseTabStatusSelected: { color: '#244723' },
  panel: { marginHorizontal: 16, marginTop: 9, padding: 12, borderRadius: 14, backgroundColor: '#0B2141', borderWidth: 1, borderColor: '#28476A' },
  topPanel: { borderColor: '#41644D' },
  secondaryPanel: { borderColor: '#675B3B' },
  panelHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 8 },
  panelTitle: { color: '#F0F5FC', fontSize: 15, fontWeight: '900' },
  panelSub: { color: '#9FB4CA', fontSize: 10, marginTop: 3 },
  statusPill: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 8, paddingVertical: 6, borderRadius: 20, backgroundColor: '#1C304C' },
  statusPillActive: { backgroundColor: '#19453F' },
  statusDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#8AA0BA' },
  statusDotActive: { backgroundColor: '#A6F16A' },
  statusText: { color: '#B3C2D3', fontSize: 7, fontWeight: '900', letterSpacing: .4 },
  statusTextActive: { color: '#C9F5A3' },
  liveRoundNotice: { flexDirection: 'row', alignItems: 'center', gap: 9, marginBottom: 10, paddingHorizontal: 10, paddingVertical: 9, borderRadius: 10, backgroundColor: 'rgba(24,87,67,.34)', borderWidth: 1, borderColor: 'rgba(91,199,137,.38)' },
  liveRoundDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#69E69B' },
  liveRoundCopy: { flex: 1, gap: 2 },
  liveRoundTitle: { color: '#A8F2C0', fontSize: 8, fontWeight: '900', letterSpacing: .45 },
  liveRoundDetail: { color: '#BED8CA', fontSize: 9, lineHeight: 13 },
  legendRow: { flexDirection: 'row', alignItems: 'center', gap: 13, marginBottom: 9 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  legendMark: { width: 9, height: 9, borderRadius: 3 },
  legendTop8: { backgroundColor: '#A6F16A', borderRadius: 2 },
  legendCut: { width: 16, height: 3, borderRadius: 2, backgroundColor: '#56D6D1' },
  legendDrop: { backgroundColor: '#FF827A', borderRadius: 2 },
  legendText: { color: '#AFC1D4', fontSize: 9 },
  tableNotice: { color: '#AFC3D8', fontSize: 9, paddingBottom: 7 },
  tableHeader: { minHeight: 31, flexDirection: 'row', alignItems: 'center', borderBottomWidth: 1, borderColor: '#294563' },
  colPosition: { width: 35, color: '#7993AF', fontSize: 8, fontWeight: '900' },
  colTeam: { flex: 1, color: '#7993AF', fontSize: 8, fontWeight: '900' },
  colRound: { width: 37, color: '#7993AF', fontSize: 8, fontWeight: '900', textAlign: 'right' },
  colPoints: { width: 43, color: '#C1D1E1', fontSize: 8, fontWeight: '900', textAlign: 'right' },
  tableRow: { minHeight: 46, flexDirection: 'row', alignItems: 'center', borderBottomWidth: 1, borderBottomColor: 'rgba(153,182,211,.11)', paddingRight: 2 },
  cutDivider: { minHeight: 25, flexDirection: 'row', alignItems: 'center', gap: 7 },
  cutDividerLine: { flex: 1, height: 2, backgroundColor: '#56D6D1' },
  cutDividerLabel: { color: '#78E4DF', fontSize: 7, fontWeight: '900', letterSpacing: .75 },
  ownRow: { backgroundColor: 'rgba(166,241,106,.08)' },
  top8Row: { backgroundColor: 'rgba(166,241,106,.085)' },
  bottomFourRow: { backgroundColor: 'rgba(255,106,106,.045)' },
  positionRail: { position: 'absolute', left: -13, width: 3, height: 23, backgroundColor: 'transparent' },
  positionRailTop8: { width: 4, backgroundColor: '#A6F16A' },
  positionRailDrop: { backgroundColor: '#F16A70' },
  positionText: { width: 35, color: '#9CB2C8', fontSize: 11, fontWeight: '800', fontVariant: ['tabular-nums'] },
  lanternText: { color: '#FF8A80' },
  teamCell: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6 },
  teamBadge: { flexShrink: 0, alignItems: 'center', justifyContent: 'center', overflow: 'hidden', borderRadius: 9, backgroundColor: '#123254', borderWidth: 1, borderColor: '#365B80' },
  teamBadgeImage: { width: '88%', height: '88%' },
  teamName: { flexShrink: 1, color: '#E0E9F3', fontSize: 11, fontWeight: '700' },
  ownTeamName: { color: '#C8F99A', fontWeight: '900' },
  youTag: { color: '#09213D', backgroundColor: '#B9F276', paddingHorizontal: 5, paddingVertical: 2, borderRadius: 4, fontSize: 6, fontWeight: '900' },
  relegatedTag: { color: '#FFD2CF', backgroundColor: '#772E37', paddingHorizontal: 4, paddingVertical: 2, borderRadius: 4, fontSize: 6, fontWeight: '900' },
  roundPoints: { width: 37, color: '#9DB1C7', textAlign: 'right', fontSize: 10, fontVariant: ['tabular-nums'] },
  pointsText: { width: 43, color: '#F5F8FC', textAlign: 'right', fontSize: 16, fontWeight: '900', fontVariant: ['tabular-nums'] },
  tableFooter: { paddingTop: 9 },
  tableFooterCopy: { color: '#8198B2', fontSize: 9, lineHeight: 14 },
  bonusCard: { flexDirection: 'row', alignItems: 'center', gap: 9, marginBottom: 10, padding: 10, borderRadius: 11, backgroundColor: '#143C3A', borderWidth: 1, borderColor: '#38705A' },
  bonusCopy: { flex: 1 },
  bonusTitle: { color: '#D7F4C0', fontSize: 8, letterSpacing: .7, fontWeight: '900' },
  bonusDetail: { color: '#F1F7E9', fontSize: 11, fontWeight: '900', marginTop: 2 },
  miniTable: { borderTopWidth: 1, borderColor: '#2A4D51' },
  miniHeader: { minHeight: 27, flexDirection: 'row', alignItems: 'center', borderBottomWidth: 1, borderColor: '#2A4D51' },
  miniPos: { width: 34, color: '#829BB2', fontSize: 8, fontWeight: '900' },
  miniTeam: { flex: 1, color: '#829BB2', fontSize: 8, fontWeight: '900' },
  miniRound: { width: 38, color: '#9DB1C7', fontSize: 10, textAlign: 'right', fontVariant: ['tabular-nums'] },
  miniPts: { width: 43, color: '#C4D2E1', fontSize: 8, fontWeight: '900', textAlign: 'right' },
  miniRow: { minHeight: 39, flexDirection: 'row', alignItems: 'center', borderBottomWidth: 1, borderBottomColor: 'rgba(153,182,211,.1)', paddingHorizontal: 2 },
  miniTeamName: { flex: 1, color: '#E0E9F3', fontSize: 11, fontWeight: '700' },
  miniPtsValue: { width: 43, color: '#F5F8FC', fontSize: 15, fontWeight: '900', textAlign: 'right', fontVariant: ['tabular-nums'] },
  emptyPhase: { minHeight: 180, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20, paddingVertical: 22, borderRadius: 12, borderWidth: 1, borderColor: 'rgba(148,175,204,.16)', backgroundColor: 'rgba(6,20,40,.42)' },
  emptyTitle: { color: '#EAF1F9', fontSize: 13, fontWeight: '900', marginTop: 10, textAlign: 'center' },
  emptyDetail: { maxWidth: 290, color: '#9CB2C9', fontSize: 10, lineHeight: 15, marginTop: 5, textAlign: 'center' },
  playerModalBackdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(2,10,24,.76)' },
  playerModal: { maxHeight: '86%', minHeight: 390, paddingHorizontal: 18, paddingTop: 9, paddingBottom: 24, borderTopLeftRadius: 22, borderTopRightRadius: 22, borderWidth: 1, borderColor: '#355574', backgroundColor: '#0A1D39' },
  modalHandle: { alignSelf: 'center', width: 38, height: 4, marginBottom: 12, borderRadius: 3, backgroundColor: '#7188A1' },
  modalTitleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 },
  modalTitle: { color: '#F2F6FC', fontSize: 16, fontWeight: '900' },
  modalClose: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center', borderRadius: 10, backgroundColor: '#17304D' },
  profileSummary: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 7 },
  avatarFrame: { width: 92, height: 100, alignItems: 'center', justifyContent: 'center', overflow: 'hidden', borderRadius: 14, backgroundColor: '#102B4B' },
  profileIdentity: { flex: 1, gap: 4 },
  profilePlayerName: { color: '#F4F7FB', fontSize: 16, fontWeight: '900' },
  profileTeamName: { color: '#C2F095', fontSize: 12, fontWeight: '800' },
  profileClub: { flexDirection: 'row', alignItems: 'center', gap: 7, marginTop: 3 },
  profileClubText: { color: '#B6C8DA', fontSize: 10, fontWeight: '700' },
  detailStats: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginTop: 12 },
  detailStat: { width: '48%', minHeight: 55, paddingHorizontal: 10, paddingVertical: 7, borderRadius: 9, backgroundColor: '#102844' },
  detailStatValue: { color: '#F5F8FC', fontSize: 16, fontWeight: '900', fontVariant: ['tabular-nums'] },
  detailStatLabel: { color: '#9DB3C9', fontSize: 7, fontWeight: '900', letterSpacing: .45, marginTop: 3 },
  historyHeading: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 8, marginTop: 16, marginBottom: 5 },
  historyTitle: { color: '#EDF3F9', fontSize: 12, fontWeight: '900' },
  historyCaption: { color: '#829BB4', fontSize: 8 },
  historyLoading: { minHeight: 90, alignItems: 'center', justifyContent: 'center', gap: 8 },
  historyList: { flexGrow: 0, maxHeight: 190 },
  historyRow: { minHeight: 34, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderBottomWidth: 1, borderBottomColor: 'rgba(153,182,211,.11)' },
  historyRound: { color: '#AFC3D8', fontSize: 9, fontWeight: '800' },
  historyPoints: { color: '#D8F5BF', fontSize: 11, fontWeight: '900', fontVariant: ['tabular-nums'] },
  historyNegative: { color: '#FF9E91' },
  historyUnit: { color: '#91A8BE', fontSize: 8 },
  modalMuted: { color: '#9FB5CB', fontSize: 10, lineHeight: 15, paddingVertical: 12 },
  loading: { minHeight: 160, alignItems: 'center', justifyContent: 'center', gap: 9 },
  loadingText: { color: '#AFC3D8', fontSize: 11 },
  rulesStrip: { marginHorizontal: 18, marginTop: 12, flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  rulesCopy: { flex: 1, color: '#849BB4', fontSize: 9, lineHeight: 14 },
});
