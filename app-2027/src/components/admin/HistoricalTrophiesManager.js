import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { MaterialDesignIcons } from '@react-native-vector-icons/material-design-icons';
import { push } from 'firebase/database';
import { database, onValue, ref, update } from '../../services/firebaseDatabase';
import TrophyArtwork, { TROPHY_CATEGORIES } from '../TrophyArtwork';

const MONTHS = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];

export default function HistoricalTrophiesManager({ players = [], adminUid }) {
  const [hall, setHall] = useState({});
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [playerSearch, setPlayerSearch] = useState('');
  const [runnerUpSearch, setRunnerUpSearch] = useState('');
  const [draft, setDraft] = useState({ id: '', title: '', typeId: 'superliga', year: String(new Date().getFullYear()), month: '', winnerName: '', winnerUserId: '', runnerUpName: '', runnerUpUserId: '', beltCount: '1' });

  useEffect(() => onValue(ref(database, 'hallOfFame'), (snapshot) => setHall(snapshot.val() || {}), () => setMessage('Não foi possível ler o histórico da galeria.')), []);

  const types = useMemo(() => {
    const merged = Object.fromEntries(TROPHY_CATEGORIES.map((type) => [type.id, type]));
    Object.entries(hall.types || {}).forEach(([id, type]) => { merged[id] = { id, ...type }; });
    return Object.values(merged).sort((a, b) => Number(b.importance || 0) - Number(a.importance || 0) || String(a.name).localeCompare(String(b.name), 'pt-BR'));
  }, [hall.types]);
  const rows = useMemo(() => Object.entries(hall.items || {}).map(([id, item]) => ({ id, ...item })).sort((a, b) => Number(b.year || 0) - Number(a.year || 0) || Number(b.month || 0) - Number(a.month || 0) || String(a.winnerName || '').localeCompare(String(b.winnerName || ''), 'pt-BR')), [hall.items]);
  const filteredPlayers = useMemo(() => {
    const needle = playerSearch.trim().toLocaleLowerCase('pt-BR');
    if (!needle) return [];
    return players.filter((player) => player.name.toLocaleLowerCase('pt-BR').includes(needle)).slice(0, 6);
  }, [players, playerSearch]);
  const filteredRunnerUps = useMemo(() => {
    const needle = runnerUpSearch.trim().toLocaleLowerCase('pt-BR');
    if (!needle) return [];
    return players.filter((player) => player.uid !== draft.winnerUserId && player.name.toLocaleLowerCase('pt-BR').includes(needle)).slice(0, 6);
  }, [players, runnerUpSearch, draft.winnerUserId]);

  function setDraftValue(key, value) { setDraft((current) => ({ ...current, [key]: value, ...(key === 'typeId' && value === 'cinturoes' && !current.month ? { month: String(new Date().getMonth() + 1) } : {}) })); }
  function selectPlayer(player) { setDraft((current) => ({ ...current, winnerUserId: player.uid, winnerName: player.name, ...(current.runnerUpUserId === player.uid ? { runnerUpUserId: '', runnerUpName: '' } : {}) })); setPlayerSearch(''); }
  function selectRunnerUp(player) { setDraft((current) => ({ ...current, runnerUpUserId: player.uid, runnerUpName: player.name })); setRunnerUpSearch(''); }
  function resetDraft() { setDraft({ id: '', title: '', typeId: 'superliga', year: String(new Date().getFullYear()), month: '', winnerName: '', winnerUserId: '', runnerUpName: '', runnerUpUserId: '', beltCount: '1' }); setPlayerSearch(''); setRunnerUpSearch(''); }

  async function saveTrophy() {
    const year = Number(draft.year);
    if (!adminUid || saving) return;
    const beltCount = Number(draft.beltCount);
    const month = Number(draft.month);
    if (!draft.title.trim() || !draft.typeId || !draft.winnerName.trim() || !Number.isInteger(year) || year < 1900 || year > new Date().getFullYear() + 1 || (draft.typeId === 'cinturoes' && (!Number.isInteger(month) || month < 1 || month > 12 || !Number.isInteger(beltCount) || beltCount < 1))) {
      setMessage('Informe título, categoria e vencedor; para Cinturão, selecione mês, ano e quantidade válida.'); return;
    }
    if ((draft.winnerUserId && draft.winnerUserId === draft.runnerUpUserId) || (draft.runnerUpName.trim() && normalizePersonName(draft.winnerName) === normalizePersonName(draft.runnerUpName))) { setMessage('O campeão e o vice não podem ser a mesma pessoa.'); return; }
    const now = Date.now();
    const existing = draft.id ? hall.items?.[draft.id] || {} : {};
    const id = draft.id || push(ref(database, 'hallOfFame/items')).key;
    if (!id) { setMessage('Não consegui gerar o código deste troféu.'); return; }
    const trophy = {
      ...existing,
      title: draft.title.trim(), typeId: draft.typeId, winnerUserId: draft.winnerUserId || '',
      winnerName: draft.winnerName.trim(), year,
      ...(draft.typeId === 'cinturoes' ? { month } : { month: null }),
      runnerUpName: draft.runnerUpName.trim(), runnerUpUserId: draft.runnerUpUserId || '',
      ...(draft.typeId === 'cinturoes' ? { beltCount } : { beltCount: null }),
      createdAt: existing.createdAt || now, createdBy: existing.createdBy || adminUid,
      updatedAt: now, updatedBy: adminUid,
    };
    const type = types.find((item) => item.id === draft.typeId);
    const updates = {
      [`hallOfFame/items/${id}`]: trophy,
    };
    if (!hall.types?.[draft.typeId]) updates[`hallOfFame/types/${draft.typeId}`] = { name: type?.name || draft.typeId, importance: type?.importance || 0, createdAt: now, createdBy: adminUid };
    setSaving(true); setMessage('');
    try {
      await update(ref(database), updates);
      resetDraft();
      setMessage('Troféu histórico salvo na galeria compartilhada com o site.');
    } catch {
      setMessage('Não foi possível salvar o troféu. Confira a conexão e as permissões do banco.');
    } finally { setSaving(false); }
  }

  function editTrophy(item) {
    setDraft({ id: item.id, title: item.title || '', typeId: item.typeId || TROPHY_CATEGORIES[0].id, year: String(item.year || ''), month: item.month ? String(item.month) : '', winnerName: item.winnerName || '', winnerUserId: item.winnerUserId || '', runnerUpName: item.runnerUpName || '', runnerUpUserId: item.runnerUpUserId || '', beltCount: String(item.beltCount || item.quantity || item.count || 1) });
    setMessage('');
  }

  async function addMissingTypes() {
    if (!adminUid || saving) return;
    const now = Date.now();
    const updates = Object.fromEntries(TROPHY_CATEGORIES.filter((type) => !hall.types?.[type.id]).map((type) => [`hallOfFame/types/${type.id}`, { name: type.name, importance: type.importance, createdAt: now, createdBy: adminUid }]));
    if (!Object.keys(updates).length) { setMessage('Todas as categorias padrão já estão disponíveis.'); return; }
    setSaving(true); setMessage('');
    try { await update(ref(database), updates); setMessage('Categorias padrão adicionadas sem sobrescrever os tipos existentes.'); }
    catch { setMessage('Não foi possível cadastrar as categorias padrão.'); }
    finally { setSaving(false); }
  }

  return <View style={styles.root}>
    <View style={styles.heading}>
      <View style={styles.headingIcon}><MaterialDesignIcons name="history" size={20} color="#F5D05A" /></View>
      <View style={styles.flex}><Text style={styles.title}>Galeria histórica de troféus</Text><Text style={styles.detail}>Aceita ex-jogadores, jogadores sem cadastro e vencedores póstumos. Usa o mesmo histórico do site.</Text></View>
    </View>
    <View style={styles.metrics}><Text style={styles.metric}>{rows.length} troféu(s) no histórico</Text><Text style={styles.metric}>{Object.keys(hall.memorial || {}).length} homenagem(ns) no memorial</Text></View>
    <Pressable accessibilityRole="button" disabled={saving} onPress={addMissingTypes} style={styles.seedButton}><MaterialDesignIcons name="playlist-plus" size={16} color="#D1DEEB" /><Text style={styles.seedText}>Adicionar categorias padrão ausentes</Text></Pressable>
    <View style={styles.panel}>
      <Text style={styles.panelTitle}>{draft.id ? 'Editar troféu histórico' : 'Registrar título de temporada anterior'}</Text>
      <TrophyArtwork typeId={draft.typeId} size={64} />
      <Field label="TÍTULO / EDIÇÃO" value={draft.title} onChangeText={(value) => setDraftValue('title', value)} placeholder="Ex.: Campeão brasileiro de 2018" />
      <Text style={styles.fieldLabel}>CATEGORIA</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>{types.map((type) => <Pressable key={type.id} onPress={() => setDraftValue('typeId', type.id)} style={[styles.choice, draft.typeId === type.id && styles.choiceOn]}><TrophyArtwork typeId={type.id} typeName={type.name} size={34} /><Text style={[styles.choiceText, draft.typeId === type.id && styles.choiceTextOn]}>{type.name}</Text></Pressable>)}</ScrollView>
      {draft.typeId === 'cinturoes' && <Field label="QUANTOS CINTURÕES ESTE REGISTRO REPRESENTA" value={draft.beltCount} onChangeText={(value) => setDraftValue('beltCount', value.replace(/\D/g, '').slice(0, 3))} placeholder="1" keyboardType="number-pad" />}
      {draft.typeId === 'cinturoes' && <><Text style={styles.fieldLabel}>MÊS DO TÍTULO</Text><View style={styles.monthGrid}>{MONTHS.map((monthName, index) => { const selected = Number(draft.month) === index + 1; return <Pressable key={monthName} accessibilityRole="button" accessibilityState={{ selected }} onPress={() => setDraftValue('month', String(index + 1))} style={[styles.monthChoice, selected && styles.monthChoiceOn]}><Text style={[styles.monthText, selected && styles.monthTextOn]}>{monthName.slice(0, 3).toUpperCase()}</Text></Pressable>; })}</View><Text style={styles.monthHint}>O mês e o ano identificam a edição mensal do Cinturão.</Text></>}
      <Field label="ANO" value={draft.year} onChangeText={(value) => setDraftValue('year', value.replace(/\D/g, '').slice(0, 4))} placeholder="Ex.: 2018" keyboardType="number-pad" />
      <Field label="NOME DO VENCEDOR (CONTA OU REGISTRO MANUAL)" value={draft.winnerName} onChangeText={(value) => setDraft((current) => ({ ...current, winnerName: value, winnerUserId: '' }))} placeholder="Digite para localizar ou informe um nome histórico" />
      <TextInput accessibilityLabel="Buscar jogador cadastrado" value={playerSearch} onChangeText={setPlayerSearch} placeholder="Buscar jogador de qualquer temporada" placeholderTextColor="#8199B3" style={styles.search} />
      {filteredPlayers.map((player) => <Pressable key={player.uid} onPress={() => selectPlayer(player)} style={styles.playerResult}><View style={styles.flex}><Text style={styles.playerName}>{player.name}</Text><Text style={styles.playerMeta}>{player.teamName || 'Perfil cadastrado'} · aptidão atual não é exigida</Text></View><MaterialDesignIcons name="account-plus-outline" size={18} color="#B9F276" /></Pressable>)}
      {!!draft.winnerUserId && <Text style={styles.linked}>Vinculado ao perfil {draft.winnerUserId}</Text>}
      <Field label="VICE (OPCIONAL · NOME OU REGISTRO MANUAL)" value={draft.runnerUpName} onChangeText={(value) => setDraft((current) => ({ ...current, runnerUpName: value, runnerUpUserId: '' }))} placeholder="Informe o vice ou selecione abaixo" />
      <TextInput accessibilityLabel="Buscar vice entre os jogadores cadastrados" value={runnerUpSearch} onChangeText={setRunnerUpSearch} placeholder="Buscar vice entre todos os perfis" placeholderTextColor="#8199B3" style={styles.search} />
      {filteredRunnerUps.map((player) => <Pressable key={player.uid} onPress={() => selectRunnerUp(player)} style={styles.playerResult}><View style={styles.flex}><Text style={styles.playerName}>{player.name}</Text><Text style={styles.playerMeta}>{player.teamName || 'Perfil cadastrado'} · sem exigir aptidão atual</Text></View><MaterialDesignIcons name="medal-outline" size={18} color="#C9D1DA" /></Pressable>)}
      {!!draft.runnerUpUserId && <Text style={styles.linked}>Vice vinculado ao perfil {draft.runnerUpUserId}</Text>}
      <View style={styles.actions}><Pressable accessibilityRole="button" disabled={saving} onPress={saveTrophy} style={[styles.save, saving && styles.disabled]}>{saving ? <ActivityIndicator color="#092447" size="small" /> : <MaterialDesignIcons name="trophy-award" size={17} color="#092447" />}<Text style={styles.saveText}>{draft.id ? 'Salvar edição' : 'Registrar no histórico'}</Text></Pressable>{draft.id && <Pressable onPress={resetDraft} style={styles.cancel}><Text style={styles.cancelText}>Cancelar edição</Text></Pressable>}</View>
    </View>
    {!!message && <Text accessibilityLiveRegion="polite" style={styles.message}>{message}</Text>}
    <View style={styles.listHead}><Text style={styles.panelTitle}>Registros históricos</Text><Text style={styles.detail}>{rows.length} título(s)</Text></View>
    {rows.map((item) => <View key={item.id} style={styles.trophyRow}>
      <TrophyArtwork typeId={item.typeId} typeName={hall.types?.[item.typeId]?.name || item.typeId} size={43} />
      <View style={styles.flex}><Text style={styles.playerName}>{item.title || hall.types?.[item.typeId]?.name || 'Troféu'}</Text><Text style={styles.playerMeta}>{formatHistoricalDate(item)} · {hall.types?.[item.typeId]?.name || item.typeId} · {item.winnerName || 'Vencedor sem nome'}{item.runnerUpName ? ` · Vice: ${item.runnerUpName}` : ''}{item.typeId === 'cinturoes' ? ` · ${Number(item.beltCount) || 1} cinturão(ões)` : ''}</Text></View>
      <Pressable accessibilityRole="button" accessibilityLabel={`Editar ${item.title || 'troféu'}`} onPress={() => editTrophy(item)} style={styles.iconButton}><MaterialDesignIcons name="pencil-outline" size={17} color="#D1DEEB" /></Pressable>
    </View>)}
    {!rows.length && <Text style={styles.detail}>O histórico do site aparecerá aqui quando carregar. Os registros criados no app também serão compartilhados com a galeria web.</Text>}
  </View>;
}

function Field({ label, value, onChangeText, placeholder, keyboardType }) {
  return <View><Text style={styles.fieldLabel}>{label}</Text><TextInput value={value} onChangeText={onChangeText} placeholder={placeholder} placeholderTextColor="#8199B3" keyboardType={keyboardType || 'default'} style={styles.input} /></View>;
}

function normalizePersonName(value) { return String(value || '').trim().toLocaleLowerCase('pt-BR').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' '); }
function formatHistoricalDate(item) { return item.typeId === 'cinturoes' && item.month ? `${MONTHS[Number(item.month) - 1] || `Mês ${item.month}`} de ${item.year || 'ano não informado'}` : item.year || 'Sem ano'; }

const styles = StyleSheet.create({
  root: { gap: 10, padding: 12, borderRadius: 14, borderWidth: 1, borderColor: '#806B3C', backgroundColor: '#111F32' },
  heading: { flexDirection: 'row', alignItems: 'center', gap: 9 }, headingIcon: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center', borderRadius: 10, backgroundColor: '#393422' },
  flex: { flex: 1, minWidth: 0 }, title: { color: '#F8E7A1', fontSize: 13, fontWeight: '900' }, detail: { color: '#AFC1D4', fontSize: 8, lineHeight: 13, marginTop: 3 },
  metrics: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 }, metric: { color: '#F5D05A', fontSize: 8, fontWeight: '900', paddingHorizontal: 8, paddingVertical: 6, borderRadius: 7, backgroundColor: '#282A2A' },
  seedButton: { minHeight: 34, flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 6, paddingHorizontal: 9, borderRadius: 8, borderWidth: 1, borderColor: '#36536F', backgroundColor: '#102844' }, seedText: { color: '#D1DEEB', fontSize: 8, fontWeight: '800' },
  panel: { gap: 8, padding: 10, borderRadius: 11, borderWidth: 1, borderColor: '#344C65', backgroundColor: '#0A1B30' }, panelTitle: { color: '#F0F5FA', fontSize: 11, fontWeight: '900' },
  fieldLabel: { color: '#AFC5DD', fontSize: 7, letterSpacing: .45, fontWeight: '900', marginBottom: 4 }, input: { minHeight: 36, paddingHorizontal: 9, color: '#F2F6FA', borderRadius: 8, borderWidth: 1, borderColor: '#3A5874', backgroundColor: '#08182C', fontSize: 9 }, search: { minHeight: 34, paddingHorizontal: 9, color: '#E8F0F7', borderRadius: 8, borderWidth: 1, borderColor: '#3A5874', backgroundColor: '#0D223A', fontSize: 9 },
  chips: { gap: 6, paddingVertical: 3 }, choice: { width: 78, minHeight: 74, alignItems: 'center', justifyContent: 'center', gap: 3, padding: 4, borderRadius: 9, borderWidth: 1, borderColor: '#36536F', backgroundColor: '#102844' }, choiceOn: { borderColor: '#D4B653', backgroundColor: '#383321' }, choiceText: { color: '#AFC2D5', fontSize: 7, fontWeight: '800', textAlign: 'center' }, choiceTextOn: { color: '#F8E7A1' }, monthGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 5 }, monthChoice: { width: '15%', minHeight: 29, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 5, borderRadius: 7, borderWidth: 1, borderColor: '#36536F', backgroundColor: '#102844' }, monthChoiceOn: { borderColor: '#D4B653', backgroundColor: '#383321' }, monthText: { color: '#AFC2D5', fontSize: 7, fontWeight: '800' }, monthTextOn: { color: '#F8E7A1' }, monthHint: { color: '#9FB5CB', fontSize: 7, lineHeight: 11 },
  playerResult: { minHeight: 40, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 8, borderRadius: 8, backgroundColor: '#102844' }, playerName: { color: '#E5EDF6', fontSize: 9, fontWeight: '900' }, playerMeta: { color: '#9FB5CB', fontSize: 7, marginTop: 3 }, linked: { color: '#B9F276', fontSize: 7, fontWeight: '800' }, actions: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginTop: 3 }, save: { minHeight: 37, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingHorizontal: 10, borderRadius: 8, backgroundColor: '#F5D05A' }, saveText: { color: '#092447', fontSize: 8, fontWeight: '900' }, cancel: { minHeight: 34, justifyContent: 'center', paddingHorizontal: 8 }, cancelText: { color: '#B9C9D8', fontSize: 8 }, disabled: { opacity: .55 }, message: { color: '#F5D05A', fontSize: 8, lineHeight: 13 },
  listHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, paddingTop: 5 }, trophyRow: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 7, paddingVertical: 4, borderTopWidth: 1, borderTopColor: 'rgba(153,182,211,.12)' }, iconButton: { width: 31, height: 31, alignItems: 'center', justifyContent: 'center', borderRadius: 8, backgroundColor: '#182A3B' },
});
