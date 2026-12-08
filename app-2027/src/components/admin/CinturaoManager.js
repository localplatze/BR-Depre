import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { MaterialDesignIcons } from '@react-native-vector-icons/material-design-icons';
import { database, onValue, ref, update } from '../../services/firebaseDatabase';
import { calculateCinturaoMonthlyRanking, recentManausMonths } from '../../utils/cinturao';

const SEASON = '2027';
const PATH = `tournaments/cinturao/${SEASON}`;
const MATCH_STATUS = [['0', 'Marcado'], ['1', 'Em andamento'], ['2', 'Finalizado']];
const MONTHS = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];

export default function CinturaoManager({ players = [], memberships = {}, seasonStatus, adminUid }) {
  const [data, setData] = useState({});
  const [supercopa, setSupercopa] = useState({});
  const [rounds, setRounds] = useState([]);
  const [championId, setChampionId] = useState('');
  const [challengerId, setChallengerId] = useState('');
  const [defenses, setDefenses] = useState('0');
  const [currentMatch, setCurrentMatch] = useState({ status: 0, champScore: '', challengerScore: '' });
  const [period, setPeriod] = useState(() => currentManausMonth());
  const [rankingPeriod, setRankingPeriod] = useState(() => currentManausMonth());
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => {
    const stopBelt = onValue(ref(database, PATH), (snapshot) => {
      const value = snapshot.val() || {}; const match = value.currentMatch || {};
      setData(value); setChampionId(value.championId || ''); setChallengerId(value.challengerId || ''); setDefenses(String(value.defenses || 0));
      setCurrentMatch({ ...match, status: Number(match.status || 0), champScore: match.champScore == null ? '' : String(match.champScore), challengerScore: match.challengerScore == null ? '' : String(match.challengerScore) });
      setPeriod(match.processedMonth || currentManausMonth()); setLoading(false);
    }, () => { setMessage('Não foi possível carregar a edição do Cinturão.'); setLoading(false); });
    const stopSupercopa = onValue(ref(database, `tournaments/supercopa/${SEASON}`), (snapshot) => setSupercopa(snapshot.val() || {}));
    const stopRounds = onValue(ref(database, `seasons/${SEASON}/rounds`), (snapshot) => setRounds(Object.entries(snapshot.val() || {}).map(([id, round]) => ({ id, ...round }))));
    return () => { stopBelt(); stopSupercopa(); stopRounds(); };
  }, []);

  const eligiblePlayers = useMemo(() => players.filter((player) => memberships[player.uid]?.eligible === true).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')), [players, memberships]);
  const playersById = useMemo(() => Object.fromEntries(players.map((player) => [player.uid, player])), [players]);
  const eligibleIds = useMemo(() => new Set(eligiblePlayers.map((player) => player.uid)), [eligiblePlayers]);
  const completedDuels = useMemo(() => {
    const enabledRoundIds = new Set(rounds.filter((round) => round.tournamentConfig?.cinturao?.enabled === true || round.tournamentConfig?.cinturao === true || round.tournaments?.includes?.('cinturao')).map((round) => round.id));
    return asArray(supercopa.groupRounds).flatMap((round) => asArray(round.matches).filter((match) => Number(round.status) === 2 && enabledRoundIds.has(round.sourceRoundId) && eligibleIds.has(match.player1Id) && eligibleIds.has(match.player2Id) && match.player1Score !== '' && match.player2Score !== '').map((match) => ({ ...match, roundLabel: round.label || round.id, sourceRoundId: round.sourceRoundId, sourceSupercopaRoundId: round.id })));
  }, [supercopa, rounds, eligibleIds]);
  const monthlyResult = useMemo(() => calculateCinturaoMonthlyRanking(rounds, eligiblePlayers, rankingPeriod), [eligiblePlayers, rounds, rankingPeriod]);
  const monthlyRanking = monthlyResult.ranking;
  const periodOptions = useMemo(() => recentManausMonths(4), []);
  const monthNumber = Number(period.slice(5, 7)) || 1;
  const periodYear = period.slice(0, 4) || '2027';
  const champion = playersById[championId];
  const challenger = playersById[challengerId];
  const resultReady = currentMatch.status === 2 && currentMatch.champScore !== '' && currentMatch.challengerScore !== '' && challengerId;
  const resultWinner = resultReady ? Number(currentMatch.champScore) >= Number(currentMatch.challengerScore) ? championId : challengerId : '';
  const seasonActive = normalizeStatus(seasonStatus) === 'em_andamento';

  function importSupercopaDuel(duel) {
    if (!championId || ![duel.player1Id, duel.player2Id].includes(championId)) { setMessage('O duelo selecionado precisa incluir o detentor atual do Cinturão.'); return; }
    const isPlayer1Champion = duel.player1Id === championId;
    setChallengerId(isPlayer1Champion ? duel.player2Id : duel.player1Id);
    setCurrentMatch((current) => ({ ...current, status: 2, champScore: String(isPlayer1Champion ? duel.player1Score : duel.player2Score), challengerScore: String(isPlayer1Champion ? duel.player2Score : duel.player1Score), sourceRoundId: duel.sourceRoundId || null, sourceSupercopaRoundId: duel.sourceSupercopaRoundId, processedFromSupercopaMatchKey: duel.id, matchKey: `supercopa-${duel.sourceSupercopaRoundId}-${duel.id}` }));
    setMessage(`Duelo encerrado importado: ${duel.roundLabel}. Confira o mês antes de salvar.`);
  }

  async function save() {
    if (!adminUid || saving) return;
    if (!championId || !eligibleIds.has(championId)) { setMessage('Defina como detentor um jogador apto na temporada 2027.'); return; }
    if (challengerId && (challengerId === championId || !eligibleIds.has(challengerId))) { setMessage('O desafiante precisa ser diferente do detentor e estar apto na temporada 2027.'); return; }
    if (!Number.isInteger(Number(defenses)) || Number(defenses) < 0) { setMessage('Informe um número válido de defesas.'); return; }
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(period)) { setMessage('Use o período no formato AAAA-MM.'); return; }
    if (Number(currentMatch.status) > 0 && !seasonActive) { setMessage('A temporada precisa estar Em Andamento para iniciar ou atualizar o duelo.'); return; }
    if (Number(currentMatch.status) === 2 && (!challengerId || currentMatch.champScore === '' || currentMatch.challengerScore === '')) { setMessage('Para finalizar o duelo, informe desafiante e os dois placares.'); return; }
    const now = Date.now();
    const currentMatchKey = currentMatch.matchKey || `belt-2027-${now}`;
    let finalChampionId = championId; let finalChallengerId = challengerId; let finalDefenses = Number(defenses);
    const history = { ...(data.history || {}) };
    if (Number(currentMatch.status) === 2) {
      const previousHistory = Object.values(history).find((item) => item?.matchKey === currentMatchKey);
      if (!previousHistory && Object.values(history).some((item) => item?.processedMonth === period)) { setMessage('Já existe uma disputa do Cinturão registrada neste mês de Manaus.'); return; }
      if (!previousHistory) {
        const champScore = Number(currentMatch.champScore); const challengerScore = Number(currentMatch.challengerScore);
        const winner = challengerScore > champScore ? challengerId : championId;
        const outcomeLabel = winner === challengerId ? 'Troca de cinturão: o desafiante venceu.' : 'Defesa bem-sucedida: o campeão manteve o cinturão.';
        finalChampionId = winner; finalDefenses = winner === challengerId ? 1 : finalDefenses + 1;
        finalChallengerId = '';
        const historyKey = `belt-${now}`;
        history[historyKey] = { matchKey: currentMatchKey, period, periodLabel: formatPeriod(period), previousChampionId: championId, championId: winner, challengerId, championName: displayName(playersById[championId]), challengerName: displayName(playersById[challengerId]), champScore, challengerScore, result: `${champScore} x ${challengerScore}`, outcomeLabel, defensesAfter: finalDefenses, processedMonth: period, sourceRoundId: currentMatch.sourceRoundId || null, sourceSupercopaRoundId: currentMatch.sourceSupercopaRoundId || null, timestamp: now, updatedBy: adminUid };
      }
    }
    const nowMatch = Number(currentMatch.status) === 2 && !Object.values(data.history || {}).some((item) => item?.matchKey === currentMatchKey)
      ? { ...currentMatch, matchKey: currentMatchKey, championId: finalChampionId, challengerId: finalChallengerId, champScore: '', challengerScore: '', status: 0, processedMonth: period, timestamp: now }
      : { ...currentMatch, matchKey: currentMatchKey, championId, challengerId, status: Number(currentMatch.status), champScore: currentMatch.champScore === '' ? null : Number(currentMatch.champScore), challengerScore: currentMatch.challengerScore === '' ? null : Number(currentMatch.challengerScore), processedMonth: period, timestamp: now };
    const next = { ...data, season: Number(SEASON), championId: finalChampionId, challengerId: finalChallengerId, defenses: finalDefenses, currentMatch: nowMatch, history, updatedAt: now, updatedBy: adminUid };
    delete next.challengerQueue;
    setSaving(true); setMessage('');
    try {
      const updates = { [PATH]: next };
      if (Object.keys(data).length) updates[`backups/tournaments/cinturao/${SEASON}/${now}`] = { reason: 'admin-config-update', createdAt: now, createdBy: adminUid, data };
      await update(ref(database), updates); setMessage('Estado do Cinturão salvo com backup da versão anterior.');
    } catch { setMessage('Não foi possível salvar o Cinturão. Confira a conexão e as regras do banco.'); }
    finally { setSaving(false); }
  }

  if (loading) return <View style={styles.loading}><ActivityIndicator color="#B9F276" /><Text style={styles.muted}>Carregando o Cinturão…</Text></View>;
  return <View style={styles.root}>
    <View style={styles.heading}><View style={styles.flex}><Text style={styles.title}>Cinturão 2027</Text><Text style={styles.muted}>Participantes aptos · disputa mensal · histórico de defesas.</Text></View><MaterialDesignIcons name="belt" size={25} color="#F5D05A" /></View>
    <View style={styles.summary}><Stat label="DETENTOR" value={displayName(champion)} /><Stat label="DESAFIANTE" value={displayName(challenger)} /><Stat label="DEFESAS" value={Number(defenses) || 0} /><Stat label="PERÍODO" value={formatPeriod(period)} /></View>
    <Panel title="Detentor e desafiante" detail="O desafiante é definido pela pontuação mensal entre os jogadores aptos.">
      <PlayerChoices label="DETENTOR DO CINTURÃO" players={eligiblePlayers} selected={championId} onSelect={(id) => { setChampionId(id); if (id === challengerId) setChallengerId(''); }} />
      <PlayerChoices label="DESAFIANTE DO MÊS" players={eligiblePlayers.filter((player) => player.uid !== championId)} selected={challengerId} onSelect={setChallengerId} />
      <Field label="DEFESAS CONSECUTIVAS" value={defenses} onChangeText={setDefenses} keyboardType="number-pad" />
    </Panel>
    <Panel title="Duelo atual" detail="O mês é registrado no fuso de Manaus; só é permitido um resultado por mês.">
      <Text style={styles.fieldLabel}>MÊS DA DISPUTA</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={extraStyles.months}>{MONTHS.map((month, index) => <Pressable key={month} accessibilityRole="button" accessibilityState={{ selected: monthNumber === index + 1 }} onPress={() => setPeriod(`${periodYear}-${String(index + 1).padStart(2, '0')}`)} style={[extraStyles.monthChip, monthNumber === index + 1 && extraStyles.monthChipSelected]}><Text style={[extraStyles.monthChipText, monthNumber === index + 1 && extraStyles.monthChipTextSelected]}>{month}</Text></Pressable>)}</ScrollView>
      <Field label="ANO" value={periodYear} onChangeText={(year) => { const normalized = year.replace(/[^0-9]/g, '').slice(0, 4); setPeriod(`${normalized}-${String(monthNumber).padStart(2, '0')}`); }} keyboardType="number-pad" />
      <Text style={extraStyles.selectedPeriod}>{formatPeriod(period)} · horário de Manaus</Text>
      <Text style={styles.fieldLabel}>STATUS DO CONFRONTO</Text><Choices options={MATCH_STATUS} value={String(currentMatch.status)} onChange={(value) => setCurrentMatch((current) => ({ ...current, status: Number(value) }))} />
      <View style={styles.scoreLine}><Text style={styles.sideLabel}>{displayName(champion)}</Text><Score value={currentMatch.champScore} onChange={(value) => setCurrentMatch((current) => ({ ...current, champScore: value }))} /><Text style={styles.vs}>×</Text><Score value={currentMatch.challengerScore} onChange={(value) => setCurrentMatch((current) => ({ ...current, challengerScore: value }))} /><Text style={styles.sideLabel}>{displayName(challenger)}</Text></View>
      {resultReady && <Text style={styles.winner}>Resultado: {displayName(playersById[resultWinner])} {resultWinner === championId ? 'defende o cinturão' : 'assume o cinturão'}</Text>}
      <Text style={styles.fieldLabel}>IMPORTAR UM DUELO ENCERRADO DA SUPERCOPA 2027</Text>
      {completedDuels.filter((match) => [match.player1Id, match.player2Id].includes(championId)).map((match) => <Pressable key={`${match.sourceSupercopaRoundId}-${match.id}`} accessibilityRole="button" onPress={() => importSupercopaDuel(match)} style={styles.importRow}><MaterialDesignIcons name="download-outline" size={16} color="#B9F276" /><Text style={styles.importText}>{match.roundLabel} · {roundName(match.sourceRoundId)} · {displayName(playersById[match.player1Id])} {match.player1Score} × {match.player2Score} {displayName(playersById[match.player2Id])}</Text></Pressable>)}
      {!completedDuels.some((match) => [match.player1Id, match.player2Id].includes(championId)) && <Text style={styles.muted}>Nenhum duelo encerrado do detentor está disponível para importar.</Text>}
      {!!currentMatch.sourceRoundId && <Text style={styles.muted}>Vinculado à rodada 2027: {roundName(currentMatch.sourceRoundId)}</Text>}
    </Panel>
    <Panel title={`Ranking do mês · ${formatPeriod(rankingPeriod)}`} detail="Pontuação das rodadas concluídas ou em andamento marcadas para o Cinturão. A auditoria mostra a contribuição de cada rodada.">
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={extraStyles.months}>{periodOptions.map((option) => <Pressable key={option} accessibilityRole="button" accessibilityState={{ selected: rankingPeriod === option }} onPress={() => setRankingPeriod(option)} style={[extraStyles.monthChip, rankingPeriod === option && extraStyles.monthChipSelected]}><Text style={[extraStyles.monthChipText, rankingPeriod === option && extraStyles.monthChipTextSelected]}>{formatPeriod(option)}</Text></Pressable>)}</ScrollView>
      {!monthlyResult.rounds.length && <Text style={styles.muted}>Nenhuma rodada do Cinturão foi registrada neste mês.</Text>}
      {monthlyResult.rounds.length > 0 && monthlyRanking.slice(0, 3).map((entry) => <View key={entry.uid} style={[extraStyles.monthRankCard, entry.position === 1 && extraStyles.monthRankLeader]}><View style={extraStyles.monthRankRow}><Text style={extraStyles.monthRankPosition}>{entry.position}º</Text><View style={styles.flex}><Text style={styles.historyTitle}>{displayName(playersById[entry.uid])}</Text>{entry.uid === championId && <Text style={styles.muted}>Detentor atual</Text>}</View><Text style={extraStyles.monthRankPoints}>{entry.points} pts</Text>{entry.uid !== championId && <Pressable accessibilityRole="button" accessibilityLabel={`Definir ${displayName(playersById[entry.uid])} como desafiante`} onPress={() => { setChallengerId(entry.uid); setMessage(`${displayName(playersById[entry.uid])} selecionado como desafiante do mês.`); }} style={extraStyles.selectChallenger}><Text style={extraStyles.selectChallengerText}>{challengerId === entry.uid ? 'Selecionado' : 'Desafiante'}</Text></Pressable>}</View><Text style={extraStyles.monthAudit}>{entry.roundPoints.map((item) => `R${item.roundNumber} ${item.points > 0 ? '+' : ''}${item.points}${item.status === 'live' ? ' • ao vivo' : ''}`).join('   ·   ')}</Text></View>)}
      {!eligiblePlayers.length && <Text style={styles.muted}>Nenhum jogador está apto a disputar o Cinturão.</Text>}
    </Panel>
    <Panel title="Histórico de defesas" detail="Resultados preservados com desafiante, placar, período e consequência no cinturão.">
      {Object.entries(data.history || {}).map(([id, item]) => ({ id, ...item })).sort((a, b) => Number(b.timestamp || 0) - Number(a.timestamp || 0)).slice(0, 10).map((item) => <View key={item.id} style={styles.historyRow}><Text style={styles.historyTitle}>{item.championName || displayName(playersById[item.championId])} {item.result || ''} {item.challengerName || displayName(playersById[item.challengerId])}</Text><Text style={styles.muted}>{item.periodLabel || formatPeriod(item.period) || 'Período sem registro'} · {item.outcomeLabel || 'Duelo processado'} · {item.defensesAfter || 0} defesa(s)</Text></View>)}
      {!Object.keys(data.history || {}).length && <Text style={styles.muted}>Ainda não há histórico nesta edição.</Text>}
    </Panel>
    {!seasonActive && <Text style={styles.gate}>Temporada {seasonStatus || 'sem status'}: defina o detentor e o desafiante mensal. Para iniciar ou finalizar um duelo, a temporada precisa estar Em Andamento.</Text>}
    {!!message && <Text accessibilityLiveRegion="polite" style={[styles.message, message.startsWith('Não') || message.includes('precisa') || message.includes('Defina') || message.includes('informe') ? styles.error : null]}>{message}</Text>}
    <Pressable accessibilityRole="button" disabled={saving} onPress={save} style={[styles.save, saving && styles.disabled]}>{saving ? <ActivityIndicator color="#092447" /> : <MaterialDesignIcons name="content-save-outline" size={18} color="#092447" />}<Text style={styles.saveText}>{saving ? 'Salvando…' : 'Salvar estado do Cinturão'}</Text></Pressable>
  </View>;
}

function displayName(player) { return player?.teamName ? `${player.teamName} (${player.name})` : player?.name || 'A definir'; }
function roundName(id) { return String(id || '').replace(/^round/i, 'Rodada '); }
function currentManausMonth() { return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Manaus', year: 'numeric', month: '2-digit' }).format(new Date()); }
function formatPeriod(value) { const [year, month] = String(value || '').split('-'); return year && MONTHS[Number(month) - 1] ? `${MONTHS[Number(month) - 1]} de ${year}` : 'Escolha o mês'; }
function normalizeStatus(value) { return ({ active: 'em_andamento', open: 'em_andamento' })[value] || value; }
function asArray(value) { return Array.isArray(value) ? value.filter(Boolean) : Object.entries(value || {}).map(([id, item]) => ({ id, ...(item || {}) })); }
function Panel({ title, detail, children }) { return <View style={styles.panel}><Text style={styles.panelTitle}>{title}</Text><Text style={styles.panelDetail}>{detail}</Text><View style={styles.body}>{children}</View></View>; }
function Field({ label, value, onChangeText, keyboardType }) { return <View><Text style={styles.fieldLabel}>{label}</Text><TextInput value={String(value ?? '')} onChangeText={onChangeText} keyboardType={keyboardType || 'default'} style={styles.input} /></View>; }
function Choices({ options, value, onChange }) { return <View style={styles.choices}>{options.map(([id, label]) => <Pressable key={id} accessibilityRole="button" accessibilityState={{ selected: value === id }} onPress={() => onChange(id)} style={[styles.choice, value === id && styles.choiceOn]}><Text style={[styles.choiceText, value === id && styles.choiceTextOn]}>{label}</Text></Pressable>)}</View>; }
function PlayerChoices({ label, players, selected, onSelect }) { return <View><Text style={styles.fieldLabel}>{label}</Text><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>{players.map((player) => <Pressable key={player.uid} accessibilityRole="button" accessibilityState={{ selected: selected === player.uid }} onPress={() => onSelect(selected === player.uid ? '' : player.uid)} style={[styles.choice, selected === player.uid && styles.choiceOn]}><Text numberOfLines={1} style={[styles.choiceText, selected === player.uid && styles.choiceTextOn]}>{displayName(player)}</Text></Pressable>)}</ScrollView></View>; }
function Score({ value, onChange }) { return <TextInput value={String(value ?? '')} onChangeText={(text) => onChange(text.replace(/[^0-9-]/g, ''))} keyboardType="number-pad" style={styles.score} placeholder="0" placeholderTextColor="#8299B2" />; }
function Stat({ label, value }) { return <View style={styles.stat}><Text numberOfLines={1} style={styles.statValue}>{value}</Text><Text style={styles.statLabel}>{label}</Text></View>; }

const styles = StyleSheet.create({ root: { gap: 12, paddingTop: 10, paddingBottom: 28 }, flex: { flex: 1, minWidth: 0 }, loading: { minHeight: 180, alignItems: 'center', justifyContent: 'center', gap: 8 }, heading: { flexDirection: 'row', alignItems: 'center', gap: 12 }, title: { color: '#F6F8FC', fontSize: 23, fontWeight: '900' }, muted: { color: '#9FB5CB', fontSize: 8, lineHeight: 13, marginTop: 3 }, summary: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 }, stat: { flexGrow: 1, minWidth: '22%', padding: 9, borderRadius: 10, borderWidth: 1, borderColor: '#29496B', backgroundColor: '#0C2547' }, statValue: { color: '#F5D05A', fontSize: 10, fontWeight: '900' }, statLabel: { color: '#AFC5DD', fontSize: 7, marginTop: 3 }, panel: { padding: 13, borderRadius: 14, borderWidth: 1, borderColor: '#29496B', backgroundColor: '#0C2547' }, panelTitle: { color: '#F0F5FA', fontSize: 13, fontWeight: '900' }, panelDetail: { color: '#91A9C7', fontSize: 8, lineHeight: 13, marginTop: 4 }, body: { gap: 9, marginTop: 12 }, fieldLabel: { color: '#9FB5CB', fontSize: 7, letterSpacing: .45, fontWeight: '900', marginTop: 3 }, input: { minHeight: 36, paddingHorizontal: 9, color: '#F2F6FA', borderRadius: 8, borderWidth: 1, borderColor: '#3A5874', backgroundColor: '#0A1F3A', fontSize: 10 }, chips: { gap: 5, paddingVertical: 4 }, choices: { flexDirection: 'row', flexWrap: 'wrap', gap: 5 }, choice: { maxWidth: 190, minHeight: 30, paddingHorizontal: 8, justifyContent: 'center', borderRadius: 8, borderWidth: 1, borderColor: '#36536F', backgroundColor: '#102844' }, choiceOn: { borderColor: '#756C40', backgroundColor: '#383321' }, choiceText: { color: '#AFC2D5', fontSize: 7, fontWeight: '800' }, choiceTextOn: { color: '#F8E7A1' }, scoreLine: { flexDirection: 'row', alignItems: 'center', gap: 5 }, sideLabel: { flex: 1, color: '#DDE8F4', fontSize: 7, fontWeight: '800' }, score: { width: 46, height: 36, textAlign: 'center', color: '#F2F6FA', borderRadius: 8, borderWidth: 1, borderColor: '#3A5874', backgroundColor: '#0A1F3A', fontSize: 10 }, vs: { color: '#F5D05A', fontWeight: '900' }, winner: { color: '#F5D05A', fontSize: 9, fontWeight: '900' }, importRow: { minHeight: 36, flexDirection: 'row', alignItems: 'center', gap: 7, paddingHorizontal: 8, borderRadius: 8, backgroundColor: '#102844' }, importText: { flex: 1, color: '#D1DEEB', fontSize: 7 }, action: { minHeight: 34, paddingHorizontal: 9, flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 5, borderRadius: 8, backgroundColor: '#F5D05A' }, actionText: { color: '#092447', fontSize: 8, fontWeight: '900' }, historyRow: { gap: 3, padding: 9, borderRadius: 8, borderWidth: 1, borderColor: '#29496B', backgroundColor: '#102844' }, historyTitle: { color: '#F0F5FA', fontSize: 8, fontWeight: '900' }, gate: { padding: 10, color: '#FFD987', fontSize: 8, lineHeight: 13, borderRadius: 9, backgroundColor: '#382F28' }, message: { color: '#F5D05A', fontSize: 8, lineHeight: 13 }, error: { color: '#FFB5A9' }, save: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, borderRadius: 10, backgroundColor: '#F5D05A' }, saveText: { color: '#092447', fontSize: 9, fontWeight: '900' }, disabled: { opacity: .5 } });

const extraStyles = StyleSheet.create({
  months: { gap: 6, paddingVertical: 3 },
  monthChip: { minHeight: 34, paddingHorizontal: 10, justifyContent: 'center', borderRadius: 8, borderWidth: 1, borderColor: '#36536F', backgroundColor: '#102844' },
  monthChipSelected: { borderColor: '#756C40', backgroundColor: '#383321' },
  monthChipText: { color: '#AFC2D5', fontSize: 8, fontWeight: '800' },
  monthChipTextSelected: { color: '#F8E7A1' },
  selectedPeriod: { color: '#F5D05A', fontSize: 9, fontWeight: '900' },
  monthRankRow: { minHeight: 43, flexDirection: 'row', alignItems: 'center', gap: 7, borderBottomWidth: 1, borderBottomColor: 'rgba(153,182,211,.1)' },
  monthRankCard: { gap: 2, paddingHorizontal: 7, borderRadius: 8, borderTopWidth: 1, borderTopColor: 'rgba(153,182,211,.1)' },
  monthRankLeader: { backgroundColor: 'rgba(245,208,90,.08)' },
  monthAudit: { color: '#91A9C7', fontSize: 7, lineHeight: 12, paddingLeft: 33, paddingBottom: 6 },
  monthRankPosition: { width: 26, color: '#F5D05A', fontSize: 10, fontWeight: '900' },
  monthRankPoints: { color: '#F4F7FB', fontSize: 9, fontWeight: '900' },
  selectChallenger: { minHeight: 30, paddingHorizontal: 8, justifyContent: 'center', borderRadius: 7, backgroundColor: '#F5D05A' },
  selectChallengerText: { color: '#092447', fontSize: 7, fontWeight: '900' },
});
