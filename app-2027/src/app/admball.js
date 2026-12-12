import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, BackHandler, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { WebView } from 'react-native-webview';
import * as ScreenOrientation from 'expo-screen-orientation';
import { auth, onAuthStateChanged } from '../services/firebaseAuth';
import { database, get, onValue, ref } from '../services/firebaseDatabase';
import { makeTeamInitials } from '../components/IdentityArt';
import { normalizeAvatarConfig } from '../components/avatar-engine/config';
import { avatarXml } from '../components/avatar-engine/Avatar';
import { registerAdmballPush } from '../services/admballPush';

const GAME_URL = 'https://brdadepre.vercel.app/admball';
const PROFILE_FIELDS = ['name', 'customTeamName', 'team', 'teamId', 'teamImage', 'favoriteTeam', 'shieldUrl', 'shieldConfig', 'customShield', 'useCustomShield', 'avatarConfig'];
const AUTH_LOG_FIELDS = new Set(['attempt', 'native', 'hasToken', 'playerPresent', 'status', 'apiError', 'hasCustomToken', 'authenticated', 'errorCode', 'errorType', 'roomCount', 'hasRoomId', 'uidMatches', 'webviewReady']);

function logAdmballAuth(stage, details = {}) {
  const safeDetails = Object.fromEntries(Object.entries(details).filter(([key, value]) => AUTH_LOG_FIELDS.has(key) && (typeof value === 'boolean' || typeof value === 'number' || typeof value === 'string')).map(([key, value]) => [key, typeof value === 'string' ? value.slice(0, 80) : value]));
  console.info(`[ADMBallAuth][Expo] ${stage}`, safeDetails);
}

function receiveWebAuthLog(message) {
  if (message.type !== 'ADMBALL_AUTH_LOG' || typeof message.stage !== 'string') return false;
  logAdmballAuth(`web_${message.stage}`, message.details || {});
  return true;
}

export default function AdmballScreen() {
  const router = useRouter();
  const { mode, invites } = useLocalSearchParams();
  const route = mode === 'tic-tac-toe' ? 'jogo-da-velha' : mode === 'shootout' ? 'shootout' : '';
  const gameUrl = route ? `${GAME_URL}/${route}` : invites ? `${GAME_URL}?invites=${encodeURIComponent(String(invites))}` : GAME_URL;
  const gameTitle = mode === 'tic-tac-toe' ? 'Jogo da Velha' : mode === 'shootout' ? 'Duelo de Pênaltis' : 'ADMBall';
  const webView = useRef(null);
  const identitySendInFlight = useRef(null);
  const [uid, setUid] = useState(null);
  const [profile, setProfile] = useState({});
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  useEffect(() => onAuthStateChanged(auth, (user) => {
    logAdmballAuth('native_auth_state', { authenticated: Boolean(user) });
    if (!user) {
      router.replace('/entrar');
      return;
    }
    setUid(user.uid);
  }), [router]);

  useEffect(() => {
    if (!uid) return undefined;
    const stops = PROFILE_FIELDS.map((field) => onValue(ref(database, `users/${uid}/${field}`), (snapshot) => {
      setProfile((current) => ({ ...current, [field]: snapshot.val() }));
    }, () => {}));
    return () => stops.forEach((stop) => stop());
  }, [uid]);

  useFocusEffect(useCallback(() => {
    if (Platform.OS === 'web') return undefined;
    ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.LANDSCAPE).catch(() => {});
    return () => { ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT).catch(() => {}); };
  }, []));

  const confirmExit = useCallback(() => {
    Alert.alert('Sair do ADMBall?', 'Se você for o anfitrião, sair pode encerrar a sala.', [
      { text: 'Continuar', style: 'cancel' },
      { text: 'Sair', style: 'destructive', onPress: () => router.back() },
    ]);
  }, [router]);

  useEffect(() => {
    if (Platform.OS === 'web') return undefined;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      confirmExit();
      return true;
    });
    return () => subscription.remove();
  }, [confirmExit]);

  const sendIdentity = () => {
    if (!uid) { logAdmballAuth('identity_send_skipped', { errorCode: 'missing_uid' }); return Promise.resolve(); }
    if (identitySendInFlight.current) { logAdmballAuth('identity_send_coalesced'); return identitySendInFlight.current; }
    identitySendInFlight.current = (async () => {
      try {
        const user = auth.currentUser;
        logAdmballAuth('identity_send_started', { authenticated: Boolean(user), uidMatches: user?.uid === uid, webviewReady: Boolean(webView.current) });
        const idToken = await user?.getIdToken();
        if (!idToken) throw new Error('missing_id_token');
        logAdmballAuth('id_token_ready', { hasToken: true });
        const values = await Promise.all(PROFILE_FIELDS.map(async (field) => {
          try { return (await get(ref(database, `users/${uid}/${field}`))).val(); }
          catch { return profile[field]; }
        }));
        const currentProfile = { ...profile, ...Object.fromEntries(PROFILE_FIELDS.map((field, index) => [field, values[index] ?? profile[field]])) };
        const club = typeof currentProfile.team === 'object' ? currentProfile.team : {};
        const favoriteTeam = typeof currentProfile.favoriteTeam === 'object' ? currentProfile.favoriteTeam : {};
        const crestConfig = currentProfile.shieldConfig || currentProfile.customShield?.config;
        const customCrest = currentProfile.useCustomShield === true
          ? (crestConfig ? { config: crestConfig } : { url: typeof currentProfile.customShield === 'string' ? currentProfile.customShield : currentProfile.shieldUrl || null })
          : { url: currentProfile.shieldUrl || favoriteTeam.logo || club.image || club.logo || currentProfile.teamImage || null };
        const normalizedAvatar = currentProfile.avatarConfig ? normalizeAvatarConfig(currentProfile.avatarConfig) : null;
        const avatarSvg = normalizedAvatar ? avatarXml(normalizedAvatar) : null;
        if (!webView.current) { logAdmballAuth('identity_send_failed', { errorCode: 'webview_not_ready' }); return; }
        webView.current.postMessage(JSON.stringify({
          type: 'ADMBALL_APP_IDENTITY',
          idToken,
          player: {
            uid,
            name: currentProfile.name || user?.displayName || 'Jogador',
            teamName: currentProfile.customTeamName || 'Time sem nome',
            shield: { ...customCrest, initials: makeTeamInitials(currentProfile.customTeamName || currentProfile.name || 'FC') },
            avatarSvg,
            pushSupported: true,
          },
        }));
        logAdmballAuth('identity_posted_to_webview', { webviewReady: true });
      } catch (error) {
        logAdmballAuth('identity_send_failed', { errorCode: error?.code || error?.name || 'unknown' });
        webView.current?.postMessage(JSON.stringify({ type: 'ADMBALL_APP_IDENTITY_ERROR', code: error?.code || 'identity_unavailable' }));
      }
    })().finally(() => { identitySendInFlight.current = null; });
    return identitySendInFlight.current;
  };

  const onMessage = (event) => {
    try {
      const message = JSON.parse(event.nativeEvent.data || '{}');
      if (receiveWebAuthLog(message)) return;
      if (message.type === 'ADMBALL_REQUEST_IDENTITY') { logAdmballAuth('identity_request_received'); sendIdentity(); }
      if (message.type === 'ADMBALL_ENABLE_PUSH' && Platform.OS !== 'web') {
        void registerAdmballPush(auth.currentUser, true).then(result => {
          const copy = result === 'registered' ? 'Você pode receber convites neste aparelho.'
            : result === 'denied' ? 'Permita notificações nas configurações do aparelho para receber convites.'
            : 'Abra uma versão do app com suporte a notificações.';
          Alert.alert('Convites do ADMBall', copy);
        }).catch(() => Alert.alert('Convites do ADMBall', 'Não foi possível ativar as notificações agora.'));
      }
      if (message.type === 'ADMBALL_EXIT') { logAdmballAuth('webview_exit_requested'); router.back(); }
    } catch { /* Mensagem desconhecida da página. */ }
  };

  if (!uid) return <View style={styles.loading}><ActivityIndicator color="#b9f276" /><Text style={styles.muted}>Conectando ao ADMBall…</Text></View>;

  return <View style={styles.container}>
    <Stack.Screen options={{ gestureEnabled: false }} />
    {Platform.OS !== 'web' && <WebView
      ref={webView}
      source={{ uri: gameUrl }}
      style={styles.web}
      originWhitelist={['https://brdadepre.vercel.app']}
      javaScriptEnabled
      domStorageEnabled
      allowsInlineMediaPlayback
      onLoadStart={() => { logAdmballAuth('webview_load_start'); setLoading(true); setFailed(false); }}
      onLoadEnd={() => { logAdmballAuth('webview_load_end'); setLoading(false); sendIdentity(); }}
      onError={(event) => { logAdmballAuth('webview_load_error', { errorCode: event.nativeEvent?.code || 'unknown' }); setLoading(false); setFailed(true); }}
      onHttpError={(event) => { logAdmballAuth('webview_http_error', { status: event.nativeEvent?.statusCode || 0 }); setLoading(false); setFailed(true); }}
      onMessage={onMessage}
      onShouldStartLoadWithRequest={(request) =>
        request.url === GAME_URL || request.url.startsWith(`${GAME_URL}/`) || request.url.startsWith(`${GAME_URL}?`)}
    />}
    {Platform.OS === 'web' && <iframe title={gameTitle} src={gameUrl} style={{ width: '100%', height: '100%', border: 0 }} />}
    {loading && Platform.OS !== 'web' && <View style={styles.overlay}><ActivityIndicator color="#b9f276" /><Text style={styles.muted}>Abrindo o campo…</Text></View>}
    {failed && <View style={styles.error}><Text style={styles.errorTitle}>A página do ADMBall ainda não está publicada</Text><Text style={styles.muted}>Quando a rota /admball subir no site, ela abrirá aqui.</Text><Pressable onPress={() => webView.current?.reload()} style={styles.retry}><Text style={styles.retryText}>Tentar novamente</Text></Pressable></View>}
    <Pressable accessibilityRole="button" accessibilityLabel="Sair do ADMBall" onPress={Platform.OS === 'web' ? () => router.back() : confirmExit} style={styles.exit}><Text style={styles.exitText}>×</Text></Pressable>
  </View>;
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#06142f' }, web: { flex: 1 },
  loading: { flex: 1, gap: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: '#06142f' },
  overlay: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center', gap: 10, backgroundColor: '#06142f' },
  error: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24, backgroundColor: '#06142f' },
  errorTitle: { color: '#fff', fontSize: 18, fontWeight: '900', textAlign: 'center' },
  muted: { color: '#b7c9dc', textAlign: 'center' },
  retry: { paddingHorizontal: 18, paddingVertical: 12, borderRadius: 8, backgroundColor: '#254b72' }, retryText: { color: '#fff', fontWeight: '800' },
  exit: { position: 'absolute', top: 8, left: 10, width: 40, height: 40, alignItems: 'center', justifyContent: 'center', borderRadius: 20, backgroundColor: '#06142fc9' }, exitText: { color: '#fff', fontSize: 26, lineHeight: 30 },
});
