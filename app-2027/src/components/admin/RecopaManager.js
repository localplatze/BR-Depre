import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { MaterialDesignIcons } from '@react-native-vector-icons/material-design-icons';
import { database, onValue, ref, update } from '../../services/firebaseDatabase';

const SEASON = '2027';
const PATH = `tournaments/recopa/${SEASON}`;
const STATUS_OPTIONS = [
  ['pending', 'Aguardando'],
  ['active', 'Em andamento'],
  ['complete', 'Concluída'],
  ['cancelled', 'Não haverá edição'],
];

export default function RecopaManager({ players = [], seasonStatus, adminUid }) {
  const [data, setData] = useState({});
  const [competitorA, setCompetitorA] = useState('');
  const [competitorB, setCompetitorB] = useState('');
  const [scoreA, setScoreA] = useState('');
  const [scoreB, setScoreB] = useState('');
  const [status, setStatus] = useState('pending');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => onValue(ref(database, PATH), (snapshot) => {
    const value = snapshot.val() || {};
    const participants = value.participants || {};
    const legacyRoundId = asArray(value.scheduledRounds)[0];
    const legacyScore = legacyRoundId ? value.scores?.[legacyRoundId] || {} : {};
    const result = value.manualResult || {};
    setData(value);
    setCompetitorA(value.competitors?.a || participants.superligaChampion || '');
    setCompetitorB(value.competitors?.b || participants.supercopaChampion || '');
    setScoreA(asText(result.scoreA ?? legacyScore.home));
    setScoreB(asText(result.scoreB ?? legacyScore.away));
    setStatus(value.status === 'ready' ? 'pending' : value.status || (value.decision === 'no' ? 'cancelled' : 'pending'));
    setLoading(false);
  }, () => { setMessage('Não foi possível carregar a edição da Recopa.'); setLoading(false); }), []);

  const playersById = useMemo(() => Object.fromEntries(players.map((player) => [player.uid, player])), [players]);
  const seasonActive = normalizeStatus(seasonStatus) === 'em_andamento';
  const selectedA = playersById[competitorA];
  const selectedB = playersById[competitorB];
  const resultIsReady = scoreA !== '' && scoreB !== '';
  const resultLabel = resultIsReady && ['active', 'complete'].includes(status)
    ? Number(scoreA) === Number(scoreB)
      ? 'Empate'
      : `${status === 'active' ? 'À frente' : 'Venceu'}: ${playerName(Number(scoreA) > Number(scoreB) ? selectedA : selectedB)}`
    : '';

  async function save() {
    if (!adminUid || saving) return;
    const isCancelled = status === 'cancelled';
    if (!isCancelled && (!competitorA || !competitorB)) { setMessage('Selecione os dois competidores.'); return; }
    if (!isCancelled && competitorA === competitorB) { setMessage('Os competidores precisam ser diferentes.'); return; }
    if ((scoreA === '') !== (scoreB === '')) { setMessage('Preencha os dois lados do placar ou deixe ambos vazios.'); return; }
    if (status === 'complete' && !resultIsReady) { setMessage('Informe o placar completo antes de concluir a Recopa.'); return; }
    if (['active', 'complete'].includes(status) && !seasonActive) { setMessage('A temporada precisa estar Em Andamento para iniciar ou concluir a Recopa.'); return; }

    const now = Date.now();
    const numericA = scoreA === '' ? null : Number(scoreA);
    const numericB = scoreB === '' ? null : Number(scoreB);
    const winnerId = resultIsReady && Number(scoreA) !== Number(scoreB) ? Number(scoreA) > Number(scoreB) ? competitorA : competitorB : null;
    const next = {
      ...data,
      season: Number(SEASON),
      decision: isCancelled ? 'no' : 'yes',
      status,
      competitors: { ...(data.competitors || {}), a: isCancelled ? null : competitorA, b: isCancelled ? null : competitorB },
      participants: {
        ...(data.participants || {}),
        superligaChampion: isCancelled ? null : competitorA,
        supercopaChampion: isCancelled ? null : competitorB,
      },
      manualResult: { scoreA: isCancelled ? null : numericA, scoreB: isCancelled ? null : numericB },
      winnerId: isCancelled ? null : winnerId,
      updatedAt: now,
      updatedBy: adminUid,
    };

    setSaving(true); setMessage('');
    try {
      const updates = { [PATH]: next };
      if (Object.keys(data).length) updates[`backups/tournaments/recopa/${SEASON}/${now}`] = { reason: 'admin-recopa-update', createdAt: now, createdBy: adminUid, data };
      await update(ref(database), updates);
      setMessage('Recopa salva com backup da configuração anterior.');
    } catch { setMessage('Não foi possível salvar a Recopa. Confira a conexão e as regras do banco.'); }
    finally { setSaving(false); }
  }

  if (loading) return <View style={styles.loading}><ActivityIndicator color="#B9F276" /><Text style={styles.muted}>Carregando configuração da Recopa…</Text></View>;

  return <View style={styles.root}>
    <View style={styles.heading}>
      <View style={styles.flex}><Text style={styles.title}>Recopa 2027</Text><Text style={styles.muted}>Defina os competidores e atualize o placar manualmente. O registro do troféu fica na galeria.</Text></View>
      <MaterialDesignIcons name="trophy-outline" size={25} color="#B9F276" />
    </View>

    <Panel title="Status da edição" detail="Atualize conforme a Recopa se aproxima e acontece.">
      <Choices options={STATUS_OPTIONS} value={status} onChange={setStatus} />
    </Panel>

    {status !== 'cancelled' && <>
      <Panel title="Competidores" detail="Escolha manualmente os dois participantes da disputa.">
        <PlayerSelect label="COMPETIDOR 1" value={competitorA} players={players.filter((player) => player.uid !== competitorB)} onSelect={setCompetitorA} />
        <PlayerSelect label="COMPETIDOR 2" value={competitorB} players={players.filter((player) => player.uid !== competitorA)} onSelect={setCompetitorB} />
      </Panel>

      <Panel title="Placar" detail="O placar é informado pelo administrador. A tela dos jogadores exibe o resultado, sem cadastrar automaticamente o troféu.">
        <View style={styles.scoreCard}>
          <View style={styles.scoreSide}><Text numberOfLines={2} style={styles.playerLabel}>{playerName(selectedA)}</Text>{playerTeam(selectedA) ? <Text numberOfLines={1} style={styles.playerTeam}>{playerTeam(selectedA)}</Text> : null}<Score value={scoreA} onChange={setScoreA} /></View>
          <Text style={styles.vs}>×</Text>
          <View style={styles.scoreSide}><Text numberOfLines={2} style={styles.playerLabel}>{playerName(selectedB)}</Text>{playerTeam(selectedB) ? <Text numberOfLines={1} style={styles.playerTeam}>{playerTeam(selectedB)}</Text> : null}<Score value={scoreB} onChange={setScoreB} /></View>
        </View>
        {!!resultLabel && <View style={Number(scoreA) === Number(scoreB) ? styles.draw : styles.result}><MaterialDesignIcons name={Number(scoreA) === Number(scoreB) ? 'scale-balance' : 'check-circle-outline'} size={17} color={Number(scoreA) === Number(scoreB) ? '#FFD987' : '#B9F276'} /><Text style={Number(scoreA) === Number(scoreB) ? styles.drawText : styles.resultText}>{resultLabel}</Text></View>}
      </Panel>
    </>}

    {['active', 'complete'].includes(status) && !seasonActive && <Text style={styles.gate}>A temporada está {seasonStatus || 'sem status'}. Marque-a como Em Andamento para iniciar ou concluir a disputa.</Text>}
    {!!message && <Text accessibilityLiveRegion="polite" style={[styles.message, message.startsWith('Não') || message.includes('Selecione') || message.includes('precisam') || message.includes('Preencha') || message.includes('Informe') || message.includes('precisa') ? styles.error : null]}>{message}</Text>}
    <Pressable accessibilityRole="button" disabled={saving} onPress={save} style={[styles.save, saving && styles.disabled]}>
      {saving ? <ActivityIndicator color="#092447" /> : <MaterialDesignIcons name="content-save-outline" size={18} color="#092447" />}
      <Text style={styles.saveText}>{saving ? 'Salvando…' : 'Salvar Recopa'}</Text>
    </Pressable>
  </View>;
}

function asArray(value) { return Array.isArray(value) ? value : Object.keys(value || {}); }
function asText(value) { return value === undefined || value === null ? '' : String(value); }
function normalizeStatus(value) { return ({ active: 'em_andamento', open: 'em_andamento' })[value] || value; }
function playerName(player) { return player?.name || player?.customTeamName?.trim() || player?.teamName || 'A definir'; }
function playerTeam(player) { return player?.customTeamName?.trim() || player?.teamName || ''; }
function Panel({ title, detail, children }) { return <View style={styles.panel}><Text style={styles.panelTitle}>{title}</Text><Text style={styles.panelDetail}>{detail}</Text><View style={styles.body}>{children}</View></View>; }
function Choices({ options, value, onChange }) { return <View style={styles.choices}>{options.map(([id, label]) => <Pressable key={id} accessibilityRole="button" accessibilityState={{ selected: value === id }} onPress={() => onChange(id)} style={[styles.choice, value === id && styles.choiceOn]}><Text style={[styles.choiceText, value === id && styles.choiceTextOn]}>{label}</Text></Pressable>)}</View>; }
function PlayerSelect({ label, value, players, onSelect }) { return <View style={styles.playerSelect}><Text style={styles.fieldLabel}>{label}</Text><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>{players.map((player) => <Pressable key={player.uid} accessibilityRole="button" accessibilityState={{ selected: value === player.uid }} onPress={() => onSelect(value === player.uid ? '' : player.uid)} style={[styles.choice, value === player.uid && styles.choiceOn]}><Text numberOfLines={1} style={[styles.choiceText, value === player.uid && styles.choiceTextOn]}>{playerName(player)}{playerTeam(player) ? ` · ${playerTeam(player)}` : ''}</Text></Pressable>)}</ScrollView>{!players.length && <Text style={styles.muted}>Nenhum outro jogador disponível.</Text>}</View>; }
function Score({ value, onChange }) { return <TextInput value={value} onChangeText={(text) => onChange(text.replace(/[^0-9]/g, ''))} keyboardType="number-pad" style={styles.score} placeholder="—" placeholderTextColor="#8299B2" />; }

const styles = StyleSheet.create({
  root: { gap: 12, paddingTop: 10, paddingBottom: 28 }, flex: { flex: 1, minWidth: 0 }, loading: { minHeight: 180, alignItems: 'center', justifyContent: 'center', gap: 8 }, heading: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 6 }, title: { color: '#F6F8FC', fontSize: 23, fontWeight: '900' }, muted: { color: '#9FB5CB', fontSize: 9, lineHeight: 14, marginTop: 4 }, panel: { padding: 13, borderRadius: 14, borderWidth: 1, borderColor: '#29496B', backgroundColor: '#0C2547' }, panelTitle: { color: '#F0F5FA', fontSize: 13, fontWeight: '900' }, panelDetail: { color: '#91A9C7', fontSize: 9, lineHeight: 14, marginTop: 4 }, body: { gap: 11, marginTop: 12 }, choices: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 }, choice: { minHeight: 34, maxWidth: 220, paddingHorizontal: 10, justifyContent: 'center', borderRadius: 9, borderWidth: 1, borderColor: '#36536F', backgroundColor: '#102844' }, choiceOn: { borderColor: '#55754D', backgroundColor: '#15372F' }, choiceText: { color: '#AFC2D5', fontSize: 9, fontWeight: '800' }, choiceTextOn: { color: '#D7EFC2' }, playerSelect: { gap: 4 }, fieldLabel: { color: '#9FB5CB', fontSize: 8, letterSpacing: .55, fontWeight: '900' }, chips: { gap: 6, paddingVertical: 4 }, scoreCard: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: '#36536F', backgroundColor: '#102844' }, scoreSide: { flex: 1, alignItems: 'center', gap: 5 }, playerLabel: { minHeight: 25, color: '#EAF1F9', fontSize: 9, lineHeight: 13, textAlign: 'center', fontWeight: '900' }, playerTeam: { color: '#91A9C7', fontSize: 7, textAlign: 'center' }, score: { width: 64, height: 52, marginTop: 4, borderRadius: 10, borderWidth: 1, borderColor: '#4C6A87', backgroundColor: '#091D38', color: '#F4F7FB', textAlign: 'center', fontSize: 22, fontWeight: '900' }, vs: { color: '#B9F276', fontSize: 16, fontWeight: '900' }, result: { flexDirection: 'row', alignItems: 'center', gap: 7, padding: 10, borderRadius: 9, backgroundColor: '#15372F' }, resultText: { color: '#D7F7B9', fontSize: 10, fontWeight: '900' }, draw: { flexDirection: 'row', alignItems: 'center', gap: 7, padding: 10, borderRadius: 9, backgroundColor: '#382F28' }, drawText: { color: '#FFD987', fontSize: 10, fontWeight: '900' }, gate: { padding: 10, color: '#FFD987', fontSize: 9, lineHeight: 14, borderRadius: 9, backgroundColor: '#382F28' }, message: { color: '#B9F276', fontSize: 9, lineHeight: 14 }, error: { color: '#FFB5A9' }, save: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, borderRadius: 10, backgroundColor: '#B9F276' }, saveText: { color: '#092447', fontSize: 10, fontWeight: '900' }, disabled: { opacity: .5 },
});
