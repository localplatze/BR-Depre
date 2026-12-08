import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Image, ImageBackground, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { MaterialDesignIcons } from '@react-native-vector-icons/material-design-icons';
import { auth, onAuthStateChanged } from '../services/firebaseAuth';
import { database, get, onValue, ref } from '../services/firebaseDatabase';
import { DEFAULT_AVATAR_CONFIG, normalizeAvatarConfig } from '../components/avatar-engine/config';
import { makeTeamInitials, PlayerAvatar, PlayerCrest } from '../components/IdentityArt';
import { calculateUserRoundScore } from '../utils/restaUm';

const YEAR = '2027';
const TOURNAMENT_PATH = `tournaments/supercopa/${YEAR}`;
const STADIUM = require('../../assets/brand/stadium-night.jpg');
const SERIES = [{ id: 'A', title: 'Supercopa' }, { id: 'B', title: 'Série B' }, { id: 'C', title: 'Série C' }];
const PHASES = [
  ['roundOf16', 'Oitavas de final'], ['quarterFinals', 'Quartas de final'], ['semiFinals', 'Semifinais'], ['final', 'Final'], ['thirdPlace', '3º lugar'],
];

export default function SupercopaScreen() {
  const router = useRouter();
  const [uid, setUid] = useState('');
  const [data, setData] = useState(null);
  const [rounds, setRounds] = useState([]);
  const [profiles, setProfiles] = useState({});
  const [teams, setTeams] = useState({});
  const [stage, setStage] = useState('');
  const [groupTab, setGroupTab] = useState('');
  const [tableScope, setTableScope] = useState('group');
  const [gameScope, setGameScope] = useState('mine');
  const [selectedPlayer, setSelectedPlayer] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    let stops = [];
    const stopAuth = onAuthStateChanged(auth, (user) => {
      stops.forEach((stop) => stop()); stops = [];
      if (!user) { router.replace('/entrar'); return; }
      setUid(user.uid); setLoading(true);
      stops.push(onValue(ref(database, TOURNAMENT_PATH), (snapshot) => { setData(snapshot.val() || {}); setLoading(false); }, () => { setError(true); setLoading(false); }));
      stops.push(onValue(ref(database, `seasons/${YEAR}/rounds`), (snapshot) => {
        setRounds(Object.entries(snapshot.val() || {}).map(([id, round]) => ({ id, ...round })).sort((a, b) => roundNumber(a) - roundNumber(b)));
      }, () => setError(true)));
    });
    return () => { stopAuth(); stops.forEach((stop) => stop()); };
  }, [router]);

  const groups = useMemo(() => groupEntries(data?.groups), [data]);
  const allPlayerIds = useMemo(() => [...new Set([...(Array.isArray(data?.participants) ? data.participants : ids(data?.participants)), ...groups.flatMap((group) => group.players), ...SERIES.flatMap(({ id }) => ids(data?.series?.[id]?.participants))])], [data, groups]);
  useEffect(() => {
    let alive = true;
    if (!allPlayerIds.length) return undefined;
    const fields = ['name', 'customTeamName', 'teamId', 'team', 'teamImage', 'avatarConfig', 'avatarUrl', 'useCustomShield', 'shieldConfig', 'customShield', 'shieldUrl', 'favoriteTeam'];
    Promise.all(allPlayerIds.map(async (playerId) => {
      const entries = await Promise.all(fields.map(async (field) => [field, (await get(ref(database, `users/${playerId}/${field}`))).val()]));
      return [playerId, Object.fromEntries(entries)];
    })).then(async (entries) => {
      if (!alive) return;
      const nextProfiles = Object.fromEntries(entries); setProfiles(nextProfiles);
      const teamIds = [...new Set(Object.values(nextProfiles).map((profile) => profile.teamId || profile.team).filter((id) => typeof id === 'string' && id))];
      const teamEntries = await Promise.all(teamIds.map(async (teamId) => [teamId, (await get(ref(database, `teams/${teamId}`))).val() || {}]));
      if (alive) setTeams(Object.fromEntries(teamEntries));
    }).catch(() => { if (alive) setError(true); });
    return () => { alive = false; };
  }, [allPlayerIds]);

  const playersById = useMemo(() => Object.fromEntries(allPlayerIds.map((playerId) => [playerId, { uid: playerId, ...(profiles[playerId] || {}) }])), [allPlayerIds, profiles]);
  const currentGroup = groups.find((group) => group.players.includes(uid));
  const standings = useMemo(() => calculateGroupTables(groups, asArray(data?.groupRounds), rounds, data?.standings, data?.participants, data?.config?.qualificationOverrides), [groups, data, rounds]);
  const ownSeries = SERIES.find(({ id }) => ids(data?.series?.[id]?.participants).includes(uid))?.id || '';
  const ownRank = currentGroup ? standings.groups[currentGroup.key]?.find((row) => row.uid === uid) : null;
  const stageFinished = ['knockout', 'finished'].includes(data?.config?.activeStage) || SERIES.some(({ id }) => Boolean(data?.series?.[id]?.bracketDraw));
  const stageTabs = stageFinished ? ['groups', 'knockout'] : ['groups'];
  const activeStage = stage || (data?.config?.activeStage === 'finished' ? 'knockout' : stageFinished ? 'knockout' : 'groups');
  const groupFinished = data?.groupRounds?.length > 0 && asArray(data.groupRounds).every((round) => Number(round.status) === 2);
  const campaign = getCampaign({ uid, data, currentGroup, ownRank, ownSeries, groupFinished, playersById, knockoutActive: ['knockout', 'finished'].includes(data?.config?.activeStage) });
  const groupOptions = activeStage === 'groups' ? groups : [];
  const selectedGroup = groupOptions.find((group) => group.key === groupTab) || currentGroup || groupOptions[0];
  const resolvedTableScope = tableScope === 'group' ? selectedGroup?.key : tableScope;
  const selectedTableRows = resolvedTableScope === 'all' ? standings.all : standings.groups[resolvedTableScope] || standings.groups[selectedGroup?.key] || [];
  const isOverallTable = resolvedTableScope === 'all';
  const groupRounds = asArray(data?.groupRounds).sort((a, b) => roundNumber(a) - roundNumber(b));
  const historyRows = useMemo(() => selectedPlayer ? playerHistory(selectedPlayer, data, rounds, playersById) : [], [selectedPlayer, data, rounds, playersById]);

  return <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
    <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
      <View style={styles.hero}>
        <ImageBackground source={STADIUM} resizeMode="cover" style={StyleSheet.absoluteFill} />
        <LinearGradient colors={['rgba(4,15,40,.25)', 'rgba(4,15,40,.95)']} style={StyleSheet.absoluteFill} />
        <Pressable accessibilityRole="button" accessibilityLabel="Voltar" onPress={() => router.back()} style={styles.back}><MaterialDesignIcons name="arrow-left" size={20} color="#EDF5FF" /></Pressable>
        <Text style={styles.heroTitle}>Supercopa</Text><Text style={styles.heroSubtitle}>Temporada {YEAR} · grupos e mata-mata</Text>
      </View>
      {error && <Notice text="Não consegui atualizar todos os dados da Supercopa. Confira sua conexão." />}
      {loading ? <View style={styles.loading}><ActivityIndicator size="large" color="#B9F276" /><Text style={styles.muted}>Carregando a competição…</Text></View> : <>
        <View style={styles.summaryCard}>
          <View style={styles.summaryMain}><Text style={styles.summaryStatus}>{campaign.status.toUpperCase()}</Text><Text style={styles.summaryTitle}>{campaign.title}</Text><Text style={styles.summaryDetail}>{campaign.detail}</Text></View>
          <View style={styles.summaryScore}><Text style={styles.summaryPosition}>{campaign.position || '—'}</Text><Text style={styles.summaryPositionLabel}>{campaign.positionLabel}</Text></View>
        </View>
        <View style={styles.phaseTabs}>{stageTabs.map((key) => <Tab key={key} label={key === 'groups' ? 'Grupos' : 'Mata-mata'} active={activeStage === key} onPress={() => setStage(key)} />)}</View>
        {activeStage === 'groups' ? <>
          <View style={styles.sectionHead}><View><Text style={styles.sectionTitle}>Fase de grupos</Text><Text style={styles.sectionCaption}>{currentGroup ? `Sua campanha · ${currentGroup.label}` : 'Jogos e classificação dos grupos'}</Text></View><MaterialDesignIcons name="account-group-outline" size={23} color="#B9F276" /></View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
            <Tab label="Geral" active={resolvedTableScope === 'all'} onPress={() => setTableScope('all')} compact />
            {groups.map((group) => <Tab key={group.key} label={group.label} active={resolvedTableScope === group.key} onPress={() => { setTableScope(group.key); setGroupTab(group.key); }} compact />)}
          </ScrollView>
          {!!selectedGroup && <>
            <View style={styles.tablePanel}>
              <View style={styles.panelHeading}><Text style={styles.panelTitle}>{isOverallTable ? 'Classificação geral' : selectedGroup.label}</Text><Text style={styles.muted}>{selectedTableRows.length} participantes</Text></View>
              <View style={styles.tableHead}><Text style={styles.rankHead}>#</Text><Text style={styles.playerCol}>JOGADOR</Text>{isOverallTable && <Text style={styles.groupCol}>GR</Text>}<Text style={styles.smallCol}>J</Text><Text style={styles.smallCol}>V</Text><Text style={styles.smallCol}>SG</Text><Text style={styles.smallCol}>GP</Text><Text style={styles.pointsCol}>PTS</Text><Text style={styles.formHead}>FORMA</Text></View>
              {selectedTableRows.map((row) => <Pressable key={row.uid} accessibilityRole="button" accessibilityLabel={`Abrir histórico de ${displayName(playersById[row.uid])}`} onPress={() => setSelectedPlayer(row.uid)} style={[styles.tableRow, row.uid === uid && styles.ownRow]}>
                <View style={styles.rankCol}><View style={[styles.rankBadge, row.qualification && styles[`rankBadge${row.qualification.id}`]]}><Text style={styles.rankBadgeText}>{row.position}</Text></View></View><View style={styles.playerColRow}><PlayerShield player={playersById[row.uid]} teams={teams} size={28} /><View style={styles.playerInfo}><Text numberOfLines={1} style={[styles.playerColName, row.uid === uid && styles.ownName]}>{displayName(playersById[row.uid])}{row.uid === uid ? ' · você' : ''}</Text><Text numberOfLines={1} style={styles.qualificationLabel}>{row.qualification?.label || 'Sem vaga'}{isOverallTable && row.groupLabel ? ` · ${row.groupLabel}` : ''}</Text></View></View>{isOverallTable && <Text style={styles.groupCol}>{row.groupLabel?.replace('Grupo ', '') || '—'}</Text>}<Text style={styles.smallCol}>{row.games}</Text><Text style={styles.smallCol}>{row.wins}</Text><Text style={styles.smallCol}>{row.goalDifference > 0 ? '+' : ''}{row.goalDifference}</Text><Text style={styles.smallCol}>{row.goalsFor}</Text><Text style={styles.pointsCol}>{row.points}</Text><FormDots values={row.form} />
              </Pressable>)}
              <Text style={styles.tableFoot}>Desempate: pontos · vitórias · saldo · gols pró · posição na Superliga.</Text>
              <View style={styles.qualificationLegend}><LegendItem color="#8FD8FF" label="Supercopa" /><LegendItem color="#B9F276" label="Série B" /><LegendItem color="#F3D477" label="Série C" /><LegendItem color="#667D95" label="Sem vaga" /></View>
            </View>
            <View style={styles.sectionHead}><View><Text style={styles.sectionTitle}>Jogos da Supercopa</Text><Text style={styles.sectionCaption}>Todos contra todos · pontuação da rodada vinculada</Text></View></View>
            <View style={styles.scopeTabs}><Tab label="Meus jogos" active={gameScope === 'mine'} onPress={() => setGameScope('mine')} compact /><Tab label="Todos os jogos" active={gameScope === 'all'} onPress={() => setGameScope('all')} compact /></View>
            {groupRounds.length ? groupRounds.map((round, index) => <GroupRound key={round.id || index} round={round} index={index} scope={gameScope} uid={uid} playersById={playersById} teams={teams} sourceRound={rounds.find((item) => item.id === round.sourceRoundId)} onPlayer={setSelectedPlayer} />) : <Empty text="O calendário de confrontos dos grupos ainda não foi publicado." />}
          </>}
          {!groups.length && <Empty text="Os grupos serão exibidos quando o sorteio e a edição forem publicados." />}
        </> : <>
          <View style={styles.sectionHead}><View><Text style={styles.sectionTitle}>Mata-mata da Supercopa</Text><Text style={styles.sectionCaption}>{ownSeries ? `Sua chave: ${seriesTitle(ownSeries)} · as demais ficam logo abaixo` : 'As Séries A, B e C fazem parte da mesma Supercopa'}</Text></View><MaterialDesignIcons name="tournament" size={23} color="#B9F276" /></View>
          {SERIES.map(({ id, title }) => <View key={id}><View style={{ marginTop: 15, marginBottom: 6, paddingBottom: 7, borderBottomWidth: 1, borderBottomColor: 'rgba(153,182,211,.16)' }}><Text style={{ color: '#EAF2FB', fontSize: 14, fontWeight: '900' }}>{title}</Text><Text style={{ marginTop: 2, color: '#9FB5CB', fontSize: 8 }}>Chave da Supercopa 2027</Text></View><BracketView seriesId={id} series={data?.series?.[id] || {}} playersById={playersById} rounds={rounds} data={data} uid={uid} onPlayer={setSelectedPlayer} /></View>)}
          <View style={styles.sectionHead}><View><Text style={styles.sectionTitle}>Fase de grupos</Text><Text style={styles.sectionCaption}>Histórico geral · selecione o grupo para rever as partidas</Text></View></View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>{groups.map((group) => <Tab key={group.key} label={group.label} active={selectedGroup?.key === group.key} onPress={() => setGroupTab(group.key)} compact />)}</ScrollView>
          {!!selectedGroup && asArray(data?.groupRounds).map((round, index) => <GroupRound key={round.id || index} round={round} index={index} scope="all" uid={uid} playersById={playersById} teams={teams} sourceRound={rounds.find((item) => item.id === round.sourceRoundId)} onPlayer={setSelectedPlayer} />)}
        </>}
      </>}
    </ScrollView>
    <Modal transparent visible={Boolean(selectedPlayer)} animationType="slide" onRequestClose={() => setSelectedPlayer('')}>
      <View style={styles.modalBackdrop}><Pressable accessibilityRole="button" accessibilityLabel="Fechar histórico" style={StyleSheet.absoluteFill} onPress={() => setSelectedPlayer('')} /><View style={styles.historySheet}>
        <View style={styles.sheetHandle} /><View style={styles.sheetHead}><View style={styles.historyIdentity}><PlayerAvatar config={normalizeAvatarConfig(playersById[selectedPlayer]?.avatarConfig || DEFAULT_AVATAR_CONFIG)} size={54} initials={makeTeamInitials(displayName(playersById[selectedPlayer]))} /><PlayerShield player={playersById[selectedPlayer]} teams={teams} size={34} /><View><Text style={styles.sheetTitle}>{displayName(playersById[selectedPlayer])}</Text><Text style={styles.sheetSub}>{playersById[selectedPlayer]?.customTeamName || 'Participante da Supercopa 2027'}</Text></View></View><Pressable accessibilityRole="button" accessibilityLabel="Fechar" onPress={() => setSelectedPlayer('')} style={styles.close}><MaterialDesignIcons name="close" size={20} color="#EAF1F9" /></Pressable></View>
        <Text style={styles.historyTitle}>Histórico de confrontos</Text>
        {!!historyRows.length && <HistoryChart entries={historyRows.slice(-8)} playersById={playersById} teams={teams} />}
        <ScrollView style={styles.historyList} showsVerticalScrollIndicator={false}>{historyRows.length ? [...historyRows].reverse().map((entry, index) => <HistoryRow key={`${entry.label}-${index}`} entry={entry} playersById={playersById} />) : <Empty text="Este jogador ainda não tem confrontos registrados na Supercopa." />}</ScrollView>
      </View></View>
    </Modal>
  </SafeAreaView>;
}

function GroupRound({ round, index, scope, uid, playersById, teams, sourceRound, onPlayer }) {
  const matches = asArray(round.matches).filter((match) => scope !== 'mine' || [match.player1Id, match.player2Id].includes(uid));
  if (!matches.length) return null;
  const status = Number(round.status);
  return <View style={styles.roundBlock}><View style={styles.roundHeader}><Text style={styles.roundTitle}>{round.label || `Rodada ${index + 1}`}</Text><Text style={[styles.roundStatus, status === 1 && styles.roundStatusLive]}>{status === 2 ? 'ENCERRADA' : status === 1 ? 'EM ANDAMENTO' : 'FUTURA'}</Text></View>{matches.map((match, matchIndex) => {
    const score1 = sourceRound && status === 1 ? calculateUserRoundScore(sourceRound, match.player1Id, { includeLive: true }) : match.player1Score;
    const score2 = sourceRound && status === 1 ? calculateUserRoundScore(sourceRound, match.player2Id, { includeLive: true }) : match.player2Score;
    const hasScore = score1 !== '' && score1 !== undefined && score1 !== null && score2 !== '' && score2 !== undefined && score2 !== null;
    return <View key={match.id || matchIndex} style={styles.duelRow}><Pressable accessibilityRole="button" onPress={() => onPlayer(match.player1Id)} style={styles.duelSide}><PlayerShield player={playersById[match.player1Id]} teams={teams} size={30} /><Text numberOfLines={2} style={styles.duelName}>{displayName(playersById[match.player1Id])}</Text></Pressable><Text style={styles.duelScore}>{hasScore ? score1 : '—'}<Text style={styles.duelX}> × </Text>{hasScore ? score2 : '—'}</Text><Pressable accessibilityRole="button" onPress={() => onPlayer(match.player2Id)} style={[styles.duelSide, styles.duelAway]}><Text numberOfLines={2} style={[styles.duelName, styles.duelAwayName]}>{displayName(playersById[match.player2Id])}</Text><PlayerShield player={playersById[match.player2Id]} teams={teams} size={30} /></Pressable></View>;
  })}</View>;
}

function BracketView({ seriesId, series, playersById, rounds, data, uid, onPlayer }) {
  const phases = PHASES.map(([id, title]) => ({ id, title, ...(series?.phases?.[id] || {}), matches: asArray(series?.phases?.[id]?.matches) })).filter((phase) => phase.matches.length);
  if (!series?.bracketDraw) return <Empty text={`${seriesTitle(seriesId)} ainda não tem chave sorteada.`} />;
  return <>
    {ids(series.participants).includes(uid) && <View style={styles.yourSeries}><MaterialDesignIcons name="account-check-outline" size={18} color="#B9F276" /><Text style={styles.yourSeriesText}>Você está na chave da {seriesTitle(seriesId)}.</Text></View>}
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.bracketScroll}>
      {phases.map((phase, phaseIndex) => <View key={phase.id} style={styles.bracketPhase}><View style={styles.bracketPhaseHead}><Text style={styles.bracketPhaseTitle}>{phase.title}</Text><Text style={[styles.roundStatus, Number(phase.status) === 1 && styles.roundStatusLive]}>{Number(phase.status) === 2 ? 'ENCERRADA' : Number(phase.status) === 1 ? 'EM ANDAMENTO' : 'A SEGUIR'}</Text></View>{phase.matches.map((match, index) => <BracketMatch key={match.id || index} match={match} index={index} phaseId={phase.id} playersById={playersById} rounds={rounds} data={data} onPlayer={onPlayer} />)}{phaseIndex < phases.length - 1 && <View style={styles.bracketArrow}><MaterialDesignIcons name="arrow-right" size={20} color="#7892AE" /></View>}</View>)}
    </ScrollView>
  </>;
}

function BracketMatch({ match, index, phaseId, playersById, rounds, data, onPlayer }) {
  const roundId = match.roundIdIda || match.roundIdVolta;
  const activeRound = rounds.find((round) => round.id === roundId);
  const leg1 = scoreLeg(match, 'Ida', rounds);
  const leg2 = scoreLeg(match, 'Volta', rounds);
  const aggregate1 = addScores(leg1.first, leg2.first); const aggregate2 = addScores(leg1.second, leg2.second);
  const winner = resolveMatchWinner(match, aggregate1, aggregate2, data);
  return <View style={[styles.bracketMatch, [match.player1Id, match.player2Id].includes('') && styles.matchWaiting]}>
    <Text style={styles.matchLabel}>{phaseId === 'thirdPlace' ? 'Disputa de 3º lugar' : `Confronto ${index + 1}`}{activeRound?.status === 1 ? ' · ao vivo' : ''}</Text>
    {[['player1Id', 'score1Ida', 'score1Volta', aggregate1], ['player2Id', 'score2Ida', 'score2Volta', aggregate2]].map(([playerKey, idaKey, voltaKey, total]) => {
      const playerId = match[playerKey];
      return <Pressable key={playerKey} accessibilityRole="button" onPress={() => playerId && onPlayer(playerId)} style={[styles.bracketPlayer, playerId === winner && styles.bracketWinner]}>
        <PlayerShield player={playersById[playerId]} size={25} /><Text numberOfLines={1} style={styles.bracketName}>{displayName(playersById[playerId])}</Text><Text style={styles.legPoints}>{leg1[playerKey === 'player1Id' ? 'first' : 'second'] ?? match[idaKey] ?? '—'} · {leg2[playerKey === 'player1Id' ? 'first' : 'second'] ?? match[voltaKey] ?? '—'}</Text><Text style={styles.bracketTotal}>{total ?? '—'}</Text>
      </Pressable>;
    })}
    <View style={styles.bracketLegend}><Text style={styles.roundStatus}>IDA · VOLTA</Text><Text style={styles.roundStatus}>AGREGADO</Text></View>
  </View>;
}

function HistoryRow({ entry, playersById }) {
  return <View style={styles.historyRow}><View style={styles.historyRound}><Text style={styles.historyRoundLabel}>{entry.label}</Text><Text style={styles.historyOpponent}>vs {displayName(playersById[entry.opponentId])}</Text></View><View style={styles.historyResult}><Text style={[styles.historyScore, entry.result === 'V' && styles.historyWin, entry.result === 'D' && styles.historyLoss]}>{entry.score || 'A disputar'}</Text><Text style={styles.historyResultLabel}>{entry.resultLabel}</Text></View></View>;
}

function HistoryChart({ entries, playersById, teams }) {
  const scored = entries.filter((entry) => numeric(entry.myPoints) && numeric(entry.opponentPoints));
  if (!entries.length) return null;
  const maxDiff = Math.max(3, ...scored.map((entry) => Math.abs(entry.myPoints - entry.opponentPoints)));
  return <View style={styles.formChartWrap}><Text style={styles.formChartTitle}>FORMA RECENTE <Text style={styles.formChartHint}>· últimos {entries.length} confrontos</Text></Text><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.formChart}>{entries.map((entry, index) => {
    const diff = numeric(entry.myPoints) && numeric(entry.opponentPoints) ? entry.myPoints - entry.opponentPoints : null;
    const height = diff === null ? 3 : Math.max(3, Math.abs(diff) / maxDiff * 29);
    return <View key={`${entry.label}-${index}`} style={styles.formColumn}><PlayerShield player={playersById[entry.opponentId]} teams={teams} size={23} /><View style={styles.formChartArea}><View style={styles.formBaseline} />{diff !== null ? <View style={[styles.formBar, diff > 0 ? styles.formBarWin : diff < 0 ? styles.formBarLoss : styles.formBarDraw, { height, bottom: diff >= 0 ? '50%' : undefined, top: diff < 0 ? '50%' : undefined }]} /> : <View style={[styles.formBar, styles.formBarPending]} />}</View><Text style={styles.formRoundLabel} numberOfLines={1}>{shortRound(entry.label)}</Text><Text style={styles.formScore}>{diff === null ? '—' : `${entry.myPoints}:${entry.opponentPoints}`}</Text></View>;
  })}</ScrollView></View>;
}

function PlayerShield({ player, teams = {}, size = 28 }) {
  const team = teams[player?.teamId] || (typeof player?.team === 'object' ? player.team : null) || player?.favoriteTeam || {};
  const crestConfig = player?.shieldConfig || player?.customShield?.config;
  if (crestConfig && player?.useCustomShield !== false) return <PlayerCrest config={crestConfig} initials={makeTeamInitials(player.customTeamName || player.name)} size={size} />;
  const image = player?.shieldUrl || (player?.useCustomShield && typeof player.customShield === 'string' ? player.customShield : null) || team.image || team.logo || team.crest || player?.favoriteTeam?.logo || player?.teamImage;
  if (typeof image === 'string' && image) return <Image source={{ uri: image }} resizeMode="contain" style={{ width: size, height: size }} />;
  return <View style={[styles.shieldFallback, { width: size, height: size }]}><MaterialDesignIcons name="shield-outline" size={Math.round(size * .7)} color="#AFC5DD" /></View>;
}

function FormDots({ values = [] }) {
  const slots = [...Array(Math.max(0, 5 - values.length)).fill(null), ...values.slice(-5)];
  return <View style={styles.formDots}>{slots.map((result, index) => {
    if (!result) return <Text key={`empty-${index}`} style={styles.formEmpty}>—</Text>;
    const win = result === 'V'; const draw = result === 'E';
    return <View key={`${result}-${index}`} style={[styles.formDot, win ? styles.formDotWin : draw ? styles.formDotDraw : styles.formDotLoss]}><MaterialDesignIcons name={win ? 'check-bold' : draw ? 'minus' : 'close'} size={9} color="#FFFFFF" /></View>;
  })}</View>;
}

function LegendItem({ color, label }) { return <View style={styles.legendItem}><View style={[styles.legendDot, { backgroundColor: color }]} /><Text style={styles.legendText}>{label}</Text></View>; }

function Tab({ label, active, onPress, compact = false }) { return <Pressable accessibilityRole="tab" accessibilityState={{ selected: Boolean(active) }} onPress={onPress} style={[styles.tab, compact && styles.tabCompact, active && styles.tabActive]}><Text style={[styles.tabText, active && styles.tabTextActive]}>{label}</Text></Pressable>; }
function Notice({ text }) { return <View style={styles.notice}><MaterialDesignIcons name="cloud-alert-outline" size={17} color="#FFC3B9" /><Text style={styles.noticeText}>{text}</Text></View>; }
function Empty({ text }) { return <View style={styles.empty}><MaterialDesignIcons name="trophy-outline" size={24} color="#B9F276" /><Text style={styles.emptyText}>{text}</Text></View>; }

function groupEntries(raw = {}) { return Object.entries(raw).filter(([key, value]) => key.startsWith('group') && Array.isArray(value)).map(([key, players]) => ({ key, players, label: `Grupo ${String.fromCharCode(64 + Number(key.replace('group', '')) || 1)}` })); }
function ids(value) { if (Array.isArray(value)) return value.map((item) => typeof item === 'string' ? item : item?.uid || item?.playerId).filter(Boolean); return Object.entries(value || {}).filter(([, item]) => item !== false && item != null).map(([id]) => id); }
function asArray(value) { return Array.isArray(value) ? value.filter(Boolean) : Object.values(value || {}).filter(Boolean); }
function roundNumber(round) { return Number(round?.roundNumber || round?.seqNumber || 0); }
function displayName(player) { return player?.customTeamName || player?.name || 'Jogador'; }
function seriesTitle(id) { return SERIES.find((item) => item.id === id)?.title || 'Supercopa'; }
function shortRound(label) { return String(label || '').replace(/.*?(rodada|fase)\s*/i, '').slice(0, 5) || '—'; }
function calculateGroupTables(groups, groupRounds, rounds, savedStandings, participants, qualificationOverrides = {}) {
  const idsInSchedule = groupRounds.flatMap((round) => asArray(round.matches).flatMap((match) => [match.player1Id, match.player2Id]));
  const participantIds = [...new Set([...ids(participants), ...groups.flatMap((group) => group.players), ...idsInSchedule].filter(Boolean))];
  const savedRows = Object.values(savedStandings?.all || {}).length ? Object.values(savedStandings.all) : Object.values(savedStandings?.groups || {}).flatMap((group) => Object.values(group || {}));
  const table = Object.fromEntries(participantIds.map((playerId) => {
    const saved = savedRows.find((row) => (row.uid || row.playerId) === playerId) || {};
    return [playerId, { uid: playerId, games: 0, wins: 0, draws: 0, losses: 0, points: 0, goalsFor: 0, goalsAgainst: 0, form: [], superligaPosition: Number(saved.superligaPosition) || 999 }];
  }));
  [...groupRounds].sort((a, b) => roundNumber(a) - roundNumber(b)).filter((round) => [1, 2].includes(Number(round.status))).forEach((round) => asArray(round.matches).forEach((match) => {
    const a = table[match.player1Id]; const b = table[match.player2Id];
    if (!a || !b) return;
    const source = rounds.find((item) => item.id === round.sourceRoundId);
    const manual = match.scoreSource === 'manual';
    if (source && Number(source.status) === 1 && !manual && !roundHasLiveActivity(source)) return;
    const first = source && !manual ? calculateUserRoundScore(source, match.player1Id, { includeLive: Number(source.status) === 1 }) : numeric(match.player1Score) ? Number(match.player1Score) : null;
    const second = source && !manual ? calculateUserRoundScore(source, match.player2Id, { includeLive: Number(source.status) === 1 }) : numeric(match.player2Score) ? Number(match.player2Score) : null;
    if (!numeric(first) || !numeric(second)) return;
    a.games += 1; b.games += 1; a.goalsFor += first; a.goalsAgainst += second; b.goalsFor += second; b.goalsAgainst += first;
    if (first > second) { a.points += 3; a.wins += 1; b.losses += 1; a.form.push('V'); b.form.push('D'); }
    else if (second > first) { b.points += 3; b.wins += 1; a.losses += 1; a.form.push('D'); b.form.push('V'); }
    else { a.points += 1; b.points += 1; a.draws += 1; b.draws += 1; a.form.push('E'); b.form.push('E'); }
  }));
  const ordered = Object.values(table).map((row) => ({ ...row, goalDifference: row.goalsFor - row.goalsAgainst, form: row.form.slice(-5) }))
    .sort((a, b) => b.points - a.points || b.wins - a.wins || b.goalDifference - a.goalDifference || b.goalsFor - a.goalsFor || a.superligaPosition - b.superligaPosition)
    .map((row, index) => ({ ...row, position: index + 1 }));
  const groupTables = Object.fromEntries(groups.map((group) => {
    const slots = qualificationSlots(group.players.length); const counts = { A: 0, B: 0, C: 0 };
    const rows = group.players.map((playerId) => ordered.find((row) => row.uid === playerId)).filter(Boolean).sort((a, b) => a.position - b.position);
    const qualifiedRows = rows.map((row, index) => {
      const groupPosition = index + 1;
      const automatic = qualificationForPosition(groupPosition, group.players.length)?.id || null;
      const requested = Object.prototype.hasOwnProperty.call(qualificationOverrides || {}, row.uid) ? qualificationOverrides[row.uid] : automatic;
      const selected = ['A', 'B', 'C'].includes(requested) && counts[requested] < slots[requested] ? requested : null;
      if (selected) counts[selected] += 1;
      const qualification = selected ? { id: selected, label: { A: 'Supercopa', B: 'Série B', C: 'Série C' }[selected] } : null;
      return { ...row, position: groupPosition, groupPosition, groupKey: group.key, groupLabel: group.label, qualification };
    });
    return [group.key, qualifiedRows];
  }));
  const groupByPlayer = Object.fromEntries(Object.values(groupTables).flat().map((row) => [row.uid, row]));
  const all = ordered.map((row) => ({ ...row, ...(groupByPlayer[row.uid] || {}), position: row.position, overallPosition: row.position }));
  return { all, groups: groupTables };
}

function qualificationForPosition(position, groupSize) {
  const { A: aSlots, B: bSlots, C: cSlots } = qualificationSlots(groupSize);
  if (position <= aSlots) return { id: 'A', label: 'Supercopa' };
  if (position <= aSlots + bSlots) return { id: 'B', label: 'Série B' };
  if (position <= aSlots + bSlots + cSlots) return { id: 'C', label: 'Série C' };
  return null;
}
function qualificationSlots(groupSize) { return { A: Math.min(2, groupSize), B: groupSize >= 5 ? 2 : groupSize >= 3 ? 1 : 0, C: groupSize >= 6 ? 2 : groupSize >= 4 ? 1 : 0 }; }
function roundHasLiveActivity(round) {
  return asArray(round?.matches).some((match) => {
    const result = match?.finalResult || {};
    const hasFinal = numeric(result.homeScore) && numeric(result.awayScore);
    const live = ['LIVE', 'HT', 'FT'].includes(match?.liveStatus);
    return hasFinal || (live && numeric(match?.liveScore?.home) && numeric(match?.liveScore?.away));
  });
}
function getCampaign({ uid, data, currentGroup, ownRank, ownSeries, groupFinished, playersById, knockoutActive }) {
  if (data?.config?.activeStage === 'finished' || Number(data?.status) === 2) {
    const podium = data?.champions || {};
    const championSeries = SERIES.find(({ id }) => podium[id] === uid);
    if (championSeries) return { status: 'Edição encerrada', title: `Campeão · ${championSeries.title}`, detail: 'Sua campanha terminou no topo da série.', position: '1º', positionLabel: 'LUGAR' };
    if ([podium.A, podium.winner].includes(uid)) return { status: 'Edição encerrada', title: 'Campeão da Supercopa', detail: 'Sua campanha terminou no topo do torneio.', position: '1º', positionLabel: 'LUGAR' };
    if (podium.runnerUp === uid) return { status: 'Edição encerrada', title: 'Vice-campeão', detail: 'Você chegou à final da Supercopa.', position: '2º', positionLabel: 'LUGAR' };
    if (podium.third === uid) return { status: 'Edição encerrada', title: '3º lugar', detail: 'Pódio da Supercopa 2027.', position: '3º', positionLabel: 'LUGAR' };
  }
  const series = SERIES.find(({ id }) => ids(data?.series?.[id]?.participants).includes(uid))?.id || ownSeries;
  if (series && knockoutActive) {
    const tournamentSeries = data?.series?.[series] || {};
    const phaseRows = PHASES.map(([id, title], index) => ({ id, title, index, ...(tournamentSeries.phases?.[id] || {}), matches: asArray(tournamentSeries.phases?.[id]?.matches) }));
    const finalPhase = phaseRows.find((phase) => phase.id === 'final' && Number(phase.status) === 2);
    const finalMatch = finalPhase?.matches?.[0];
    if (finalMatch && [finalMatch.player1Id, finalMatch.player2Id].includes(uid)) {
      const ida = scoreLeg(finalMatch, 'Ida', []); const volta = scoreLeg(finalMatch, 'Volta', []);
      const winner = resolveMatchWinner(finalMatch, addScores(ida.first, volta.first), addScores(ida.second, volta.second), data);
      if (winner === uid) return { status: 'Final encerrada', title: `Campeão · ${seriesTitle(series)}`, detail: 'Seu título será incluído na galeria quando a edição for encerrada.', position: '1º', positionLabel: 'LUGAR' };
      if (winner && winner !== uid) return { status: 'Final encerrada', title: `Vice · ${seriesTitle(series)}`, detail: 'Você chegou à decisão desta série.', position: '2º', positionLabel: 'LUGAR' };
    }
    const active = phaseRows.find((phase) => Number(phase.status) === 1 && phase.matches.some((match) => [match.player1Id, match.player2Id].includes(uid)));
    if (active) {
      const match = active.matches.find((item) => [item.player1Id, item.player2Id].includes(uid));
      const opponent = match.player1Id === uid ? match.player2Id : match.player1Id;
      return { status: 'Classificado · em disputa', title: seriesTitle(series), detail: `${active.title} · contra ${displayName(playersById[opponent])}`, position: ownRank ? `${ownRank.position || '—'}º` : '—', positionLabel: 'GRUPO' };
    }
    const completed = phaseRows.filter((phase) => Number(phase.status) === 2 && phase.matches.some((match) => [match.player1Id, match.player2Id].includes(uid))).reverse().find((phase) => !phaseRows.some((later) => later.index > phase.index && later.index < 4 && later.matches.some((match) => [match.player1Id, match.player2Id].includes(uid))));
    if (completed) {
      const match = completed.matches.find((item) => [item.player1Id, item.player2Id].includes(uid));
      const ida = scoreLeg(match, 'Ida', []); const volta = scoreLeg(match, 'Volta', []);
      const winner = resolveMatchWinner(match, addScores(ida.first, volta.first), addScores(ida.second, volta.second), data);
      if (winner && winner !== uid) return { status: 'Eliminado', title: `Saiu nas ${completed.title.toLowerCase()}`, detail: `${seriesTitle(series)} · sua campanha continua no histórico.`, position: '—', positionLabel: 'LUGAR' };
    }
    return { status: 'Classificado', title: seriesTitle(series), detail: 'Aguardando a próxima fase da chave.', position: ownRank ? `${ownRank.position || '—'}º` : '—', positionLabel: 'GRUPO' };
  }
  if (currentGroup && (groupFinished || data?.config?.activeStage !== 'groups')) return { status: 'Fase de grupos encerrada', title: 'Fora das vagas do mata-mata', detail: `${currentGroup.label} · campanha e resultados continuam disponíveis abaixo.`, position: ownRank ? `${ownRank.position || '—'}º` : '—', positionLabel: 'GRUPO' };
  if (currentGroup) return { status: 'Fase de grupos', title: currentGroup.label, detail: ownRank?.games ? `${ownRank.position}º lugar · ${ownRank.points} pts · ${ownRank.games} confrontos` : 'Aguardando a primeira rodada do grupo.', position: ownRank?.games ? `${ownRank.position}º` : '—', positionLabel: 'GRUPO' };
  return { status: 'Aguardando classificação', title: 'Supercopa 2027', detail: 'Seu grupo e sua participação aparecerão após a publicação da edição.', position: '—', positionLabel: 'LUGAR' };
}
function scoreLeg(match, suffix, rounds) {
  const source = rounds.find((round) => round.id === match[`roundId${suffix}`]);
  if (source && match[`scoreSource${suffix}`] !== 'manual') return { first: calculateUserRoundScore(source, match.player1Id, { includeLive: Number(source.status) === 1 }), second: calculateUserRoundScore(source, match.player2Id, { includeLive: Number(source.status) === 1 }) };
  const first = match[`score1${suffix}`]; const second = match[`score2${suffix}`];
  return { first: numeric(first) ? Number(first) : null, second: numeric(second) ? Number(second) : null };
}
function addScores(a, b) { return numeric(a) && numeric(b) ? Number(a) + Number(b) : null; }
function numeric(value) { return value !== '' && value !== null && value !== undefined && Number.isFinite(Number(value)); }
function resolveMatchWinner(match, first, second, data = {}) {
  if (first == null || second == null) return '';
  if (first !== second) return first > second ? match.player1Id : match.player2Id;
  const tieBreak = data?.config?.aggregateTieBreak;
  if (tieBreak === 'extraMatch' && numeric(match.score1Extra) && numeric(match.score2Extra) && Number(match.score1Extra) !== Number(match.score2Extra)) return Number(match.score1Extra) > Number(match.score2Extra) ? match.player1Id : match.player2Id;
  if (match.winnerId) return match.winnerId;
  const rows = Object.values(data?.standings?.groups || {}).flatMap((group) => Object.values(group || {}));
  const rowFor = (uid) => rows.find((row) => row.uid === uid || row.playerId === uid) || {};
  const firstRank = Number(rowFor(match.player1Id)[tieBreak === 'groupPosition' ? 'position' : 'superligaPosition']);
  const secondRank = Number(rowFor(match.player2Id)[tieBreak === 'groupPosition' ? 'position' : 'superligaPosition']);
  if (['groupPosition', 'superligaPosition'].includes(tieBreak) && firstRank && secondRank && firstRank !== secondRank) return firstRank < secondRank ? match.player1Id : match.player2Id;
  return '';
}
function playerHistory(playerId, data, rounds, playersById) {
  const records = [];
  asArray(data?.groupRounds).forEach((round, index) => asArray(round.matches).filter((match) => [match.player1Id, match.player2Id].includes(playerId)).forEach((match) => {
    const source = rounds.find((item) => item.id === round.sourceRoundId);
    const first = source ? calculateUserRoundScore(source, match.player1Id, { includeLive: Number(source.status) === 1 }) : match.player1Score;
    const second = source ? calculateUserRoundScore(source, match.player2Id, { includeLive: Number(source.status) === 1 }) : match.player2Score;
    const isFirst = match.player1Id === playerId; const myPoints = isFirst ? first : second; const opponentPoints = isFirst ? second : first;
    records.push({ label: round.label || `Grupo · rodada ${index + 1}`, opponentId: isFirst ? match.player2Id : match.player1Id, myPoints, opponentPoints, score: numeric(first) && numeric(second) ? `${myPoints} × ${opponentPoints}` : '', result: numeric(first) && numeric(second) ? (first === second ? 'E' : (isFirst ? first > second : second > first) ? 'V' : 'D') : '', resultLabel: numeric(first) && numeric(second) ? (first === second ? 'Empate' : (isFirst ? first > second : second > first) ? 'Vitória' : 'Derrota') : 'A disputar' });
  }));
  SERIES.forEach(({ id }) => PHASES.forEach(([phaseId, phaseTitle]) => asArray(data?.series?.[id]?.phases?.[phaseId]?.matches).filter((match) => [match.player1Id, match.player2Id].includes(playerId)).forEach((match) => {
    const ida = scoreLeg(match, 'Ida', rounds); const volta = scoreLeg(match, 'Volta', rounds); const first = addScores(ida.first, volta.first); const second = addScores(ida.second, volta.second);
    const isFirst = match.player1Id === playerId; const winner = resolveMatchWinner(match, first, second, data);
    const myPoints = isFirst ? first : second; const opponentPoints = isFirst ? second : first;
    records.push({ label: `${seriesTitle(id)} · ${phaseTitle}`, opponentId: isFirst ? match.player2Id : match.player1Id, myPoints, opponentPoints, score: first == null || second == null ? '' : `${myPoints} × ${opponentPoints}`, result: winner ? winner === playerId ? 'V' : 'D' : '', resultLabel: winner ? winner === playerId ? 'Vitória' : 'Derrota' : 'A disputar' });
  })));
  return records.filter((record) => record.opponentId && playersById[record.opponentId]);
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#071735' }, content: { paddingBottom: 30 }, hero: { height: 190, justifyContent: 'flex-end', paddingHorizontal: 19, paddingBottom: 18, overflow: 'hidden' }, back: { position: 'absolute', top: 8, left: 16, zIndex: 2, width: 42, height: 42, alignItems: 'center', justifyContent: 'center', borderRadius: 13, backgroundColor: 'rgba(7,23,53,.76)', borderWidth: 1, borderColor: '#537094' }, heroTitle: { color: '#F4F8FF', fontSize: 30, fontWeight: '900', letterSpacing: -.6 }, heroSubtitle: { marginTop: 4, color: '#D5E3F2', fontSize: 12 }, loading: { minHeight: 210, alignItems: 'center', justifyContent: 'center', gap: 10 }, muted: { color: '#AFC2D5', fontSize: 10 }, summaryCard: { minHeight: 112, marginHorizontal: 16, marginTop: -2, padding: 15, flexDirection: 'row', alignItems: 'center', borderRadius: 15, borderWidth: 1, borderColor: '#36536F', backgroundColor: '#0D2444' }, summaryMain: { flex: 1 }, summaryStatus: { color: '#B9F276', fontSize: 8, fontWeight: '900', letterSpacing: 1 }, summaryTitle: { marginTop: 5, color: '#F1F6FD', fontSize: 17, fontWeight: '900' }, summaryDetail: { marginTop: 4, color: '#B7C9DD', fontSize: 10, lineHeight: 15 }, summaryScore: { width: 61, alignItems: 'center' }, summaryPosition: { color: '#F6F9FF', fontSize: 24, fontWeight: '900', fontVariant: ['tabular-nums'] }, summaryPositionLabel: { marginTop: 2, color: '#90A8C0', fontSize: 7, fontWeight: '900' }, phaseTabs: { flexDirection: 'row', gap: 7, paddingHorizontal: 16, paddingTop: 15 }, tab: { minHeight: 40, paddingHorizontal: 15, justifyContent: 'center', alignItems: 'center', borderRadius: 10, backgroundColor: '#102744', borderWidth: 1, borderColor: '#2F4B69' }, tabCompact: { minHeight: 34, paddingHorizontal: 12 }, tabActive: { backgroundColor: '#B9F276', borderColor: '#B9F276' }, tabText: { color: '#B9CDE0', fontSize: 10, fontWeight: '800' }, tabTextActive: { color: '#092447' }, chips: { gap: 7, paddingHorizontal: 16, paddingBottom: 8 }, sectionHead: { marginHorizontal: 17, marginTop: 20, marginBottom: 10, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, sectionTitle: { color: '#F4F8FF', fontSize: 17, fontWeight: '900' }, sectionCaption: { marginTop: 3, color: '#9FB5CB', fontSize: 9 }, tablePanel: { marginHorizontal: 15, marginTop: 7, paddingHorizontal: 11, paddingTop: 12, paddingBottom: 9, borderRadius: 14, borderWidth: 1, borderColor: '#2A4766', backgroundColor: '#0A1F3C' }, panelHeading: { minHeight: 29, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, panelTitle: { color: '#EAF1F9', fontSize: 13, fontWeight: '900' }, tableHead: { minHeight: 28, flexDirection: 'row', alignItems: 'center', borderBottomWidth: 1, borderColor: '#304966' }, rankHead: { width: 26, color: '#9FB5CB', textAlign: 'center', fontSize: 8, fontWeight: '900' }, rankCol: { width: 26, alignItems: 'center', justifyContent: 'center' }, rankBadge: { width: 22, height: 22, alignItems: 'center', justifyContent: 'center', borderRadius: 11, backgroundColor: '#263D57' }, rankBadgeA: { backgroundColor: '#3976A0' }, rankBadgeB: { backgroundColor: '#528444' }, rankBadgeC: { backgroundColor: '#937639' }, rankBadgeText: { color: '#E9F0F8', fontSize: 8, fontWeight: '900' }, playerCol: { flex: 1, color: '#9FB5CB', fontSize: 8, fontWeight: '900' }, playerColRow: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 6 }, playerInfo: { flex: 1, minWidth: 0, justifyContent: 'center' }, playerColName: { color: '#DEE8F3', fontSize: 9, fontWeight: '800' }, qualificationLabel: { marginTop: 2, color: '#8FA8C1', fontSize: 7, fontWeight: '700' }, ownName: { color: '#D9F6B7' }, groupCol: { width: 19, color: '#B7C9DD', textAlign: 'center', fontSize: 8, fontWeight: '800' }, smallCol: { width: 23, color: '#B7C9DD', textAlign: 'center', fontSize: 8, fontVariant: ['tabular-nums'] }, pointsCol: { width: 34, color: '#F4F8FF', textAlign: 'center', fontSize: 10, fontWeight: '900', fontVariant: ['tabular-nums'] }, formHead: { width: 68, marginLeft: 6, color: '#9FB5CB', textAlign: 'center', fontSize: 7, fontWeight: '900' }, tableRow: { minHeight: 49, flexDirection: 'row', alignItems: 'center', borderBottomWidth: 1, borderColor: 'rgba(153,182,211,.09)' }, formDots: { width: 68, marginLeft: 6, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, formDot: { width: 12, height: 12, alignItems: 'center', justifyContent: 'center', borderRadius: 6 }, formDotWin: { backgroundColor: '#28A66A' }, formDotDraw: { backgroundColor: '#64748B' }, formDotLoss: { backgroundColor: '#D34C54' }, formEmpty: { width: 12, color: '#71869C', textAlign: 'center', fontSize: 10, fontWeight: '700' }, ownRow: { backgroundColor: 'rgba(185,242,118,.08)' }, tableFoot: { paddingTop: 8, color: '#91A9C7', fontSize: 8, lineHeight: 13 }, qualificationLegend: { marginTop: 9, flexDirection: 'row', flexWrap: 'wrap', gap: 9 }, legendItem: { flexDirection: 'row', alignItems: 'center', gap: 4 }, legendDot: { width: 7, height: 7, borderRadius: 4 }, legendText: { color: '#9FB5CB', fontSize: 7, fontWeight: '700' }, scopeTabs: { flexDirection: 'row', gap: 7, paddingHorizontal: 16, paddingBottom: 8 }, roundBlock: { marginHorizontal: 16, marginBottom: 9, paddingHorizontal: 10, paddingVertical: 7, borderRadius: 12, borderWidth: 1, borderColor: '#2D4865', backgroundColor: '#0A1F3C' }, roundHeader: { minHeight: 25, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, roundTitle: { color: '#E7EFF8', fontSize: 10, fontWeight: '900' }, roundStatus: { color: '#93A9BF', fontSize: 7, fontWeight: '900', letterSpacing: .5 }, roundStatusLive: { color: '#B9F276' }, duelRow: { minHeight: 53, flexDirection: 'row', alignItems: 'center', gap: 5, borderTopWidth: 1, borderColor: 'rgba(153,182,211,.1)' }, duelSide: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-start', gap: 6 }, duelAway: { justifyContent: 'flex-end' }, duelName: { flex: 1, minWidth: 0, color: '#DDE8F4', fontSize: 9, fontWeight: '800' }, duelAwayName: { textAlign: 'right' }, shieldFallback: { alignItems: 'center', justifyContent: 'center', borderRadius: 8, borderWidth: 1, borderColor: '#52708D', backgroundColor: '#153454' }, duelScore: { minWidth: 61, textAlign: 'center', color: '#F5F8FC', fontSize: 13, fontWeight: '900', fontVariant: ['tabular-nums'] }, duelX: { color: '#85A0BA', fontSize: 10 }, bracketScroll: { gap: 11, paddingHorizontal: 16, paddingBottom: 8 }, bracketPhase: { width: 276, position: 'relative', gap: 9 }, bracketPhaseHead: { minHeight: 43, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 11, borderRadius: 10, backgroundColor: '#122B49', borderWidth: 1, borderColor: '#355473' }, bracketPhaseTitle: { color: '#EFF5FC', fontSize: 12, fontWeight: '900' }, bracketMatch: { padding: 10, borderRadius: 12, borderWidth: 1, borderColor: '#344F6D', backgroundColor: '#0A1F3C' }, matchWaiting: { opacity: .84 }, matchLabel: { marginBottom: 6, color: '#9FB5CB', fontSize: 8, fontWeight: '900', textTransform: 'uppercase' }, bracketPlayer: { minHeight: 38, flexDirection: 'row', alignItems: 'center', gap: 6, borderTopWidth: 1, borderColor: 'rgba(153,182,211,.1)' }, bracketWinner: { backgroundColor: 'rgba(185,242,118,.08)' }, bracketName: { flex: 1, color: '#E5EEF8', fontSize: 9, fontWeight: '800' }, legPoints: { width: 49, color: '#AFC2D5', textAlign: 'center', fontSize: 8, fontVariant: ['tabular-nums'] }, bracketTotal: { width: 30, color: '#F5F8FC', textAlign: 'right', fontSize: 11, fontWeight: '900', fontVariant: ['tabular-nums'] }, bracketLegend: { marginTop: 4, flexDirection: 'row', justifyContent: 'space-between', color: '#7991AA', fontSize: 7 }, bracketArrow: { position: 'absolute', right: -18, top: '50%', zIndex: 1, width: 25, alignItems: 'center' }, yourSeries: { marginHorizontal: 16, marginBottom: 9, flexDirection: 'row', alignItems: 'center', gap: 7 }, yourSeriesText: { color: '#B9F276', fontSize: 10, fontWeight: '800' }, empty: { minHeight: 100, marginHorizontal: 16, marginVertical: 9, padding: 16, alignItems: 'center', justifyContent: 'center', gap: 9, borderRadius: 13, backgroundColor: '#0D2444' }, emptyText: { color: '#AFC2D5', fontSize: 10, lineHeight: 15, textAlign: 'center' }, notice: { marginHorizontal: 16, marginTop: 9, padding: 10, flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 10, backgroundColor: '#332A2B' }, noticeText: { flex: 1, color: '#FFC3B9', fontSize: 9, lineHeight: 14 }, modalBackdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(1,7,18,.72)' }, historySheet: { maxHeight: '82%', minHeight: '48%', paddingHorizontal: 17, paddingTop: 9, paddingBottom: 24, borderTopLeftRadius: 22, borderTopRightRadius: 22, borderTopWidth: 1, borderColor: '#3C5A79', backgroundColor: '#0B1F3A' }, sheetHandle: { alignSelf: 'center', width: 38, height: 4, marginBottom: 10, borderRadius: 4, backgroundColor: '#607A94' }, sheetHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, historyIdentity: { flexDirection: 'row', alignItems: 'center', gap: 10 }, sheetTitle: { color: '#F2F6FB', fontSize: 15, fontWeight: '900' }, sheetSub: { marginTop: 3, color: '#9FB5CB', fontSize: 9 }, close: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center', borderRadius: 10, backgroundColor: '#183653' }, historyTitle: { marginTop: 16, marginBottom: 5, color: '#DAE6F3', fontSize: 12, fontWeight: '900' }, formChartWrap: { paddingVertical: 9, paddingHorizontal: 10, borderRadius: 11, backgroundColor: '#102744' }, formChartTitle: { marginBottom: 8, color: '#B9F276', fontSize: 8, fontWeight: '900', letterSpacing: .6 }, formChartHint: { color: '#8FA8C1', fontWeight: '600', letterSpacing: 0 }, formChart: { alignItems: 'flex-start', gap: 11, paddingRight: 3 }, formColumn: { width: 42, alignItems: 'center', gap: 3 }, formChartArea: { width: 29, height: 40, position: 'relative', justifyContent: 'center' }, formBaseline: { position: 'absolute', left: 0, right: 0, top: '50%', height: 1, backgroundColor: '#48627C' }, formBar: { position: 'absolute', left: 5, right: 5, borderRadius: 3 }, formBarWin: { backgroundColor: '#8EDB68' }, formBarLoss: { backgroundColor: '#F07870' }, formBarDraw: { backgroundColor: '#D9B45C' }, formBarPending: { top: '48%', height: 3, backgroundColor: '#778DA4' }, formRoundLabel: { maxWidth: 42, color: '#96ADC3', fontSize: 7 }, formScore: { color: '#EAF1F9', fontSize: 7, fontWeight: '800', fontVariant: ['tabular-nums'] }, historyList: { marginTop: 4 }, historyRow: { minHeight: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, borderBottomWidth: 1, borderColor: 'rgba(153,182,211,.12)' }, historyRound: { flex: 1 }, historyRoundLabel: { color: '#E7EFF8', fontSize: 10, fontWeight: '800' }, historyOpponent: { marginTop: 2, color: '#93A9BF', fontSize: 8 }, historyResult: { alignItems: 'flex-end' }, historyScore: { color: '#EDF3FA', fontSize: 13, fontWeight: '900', fontVariant: ['tabular-nums'] }, historyWin: { color: '#B9F276' }, historyLoss: { color: '#FF9A91' }, historyResultLabel: { marginTop: 1, color: '#96ADC3', fontSize: 8 },
});
