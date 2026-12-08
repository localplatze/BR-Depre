import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, BackHandler, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { WebView } from 'react-native-webview';
import * as ScreenOrientation from 'expo-screen-orientation';
import { auth, onAuthStateChanged } from '../services/firebaseAuth';
import { database, get, onValue, ref } from '../services/firebaseDatabase';
import { makeTeamInitials } from '../components/IdentityArt';
import { normalizeAvatarConfig } from '../components/avatar-engine/config';
import { avatarXml } from '../components/avatar-engine/Avatar';

const GAME_URL = 'https://brdadepre.vercel.app/admball';
const PROFILE_FIELDS = ['name', 'customTeamName', 'team', 'teamId', 'teamImage', 'favoriteTeam', 'shieldUrl', 'shieldConfig', 'customShield', 'useCustomShield', 'avatarConfig'];

export default function AdmballScreen() {
  const router = useRouter();
  const webView = useRef(null);
  const identitySendInFlight = useRef(null);
  const [uid, setUid] = useState(null);
  const [profile, setProfile] = useState({});
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  useEffect(() => onAuthStateChanged(auth, (user) => {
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

  useEffect(() => {
    if (Platform.OS === 'web') return undefined;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      router.back();
      return true;
    });
    return () => subscription.remove();
  }, [router]);

  const sendIdentity = () => {
    if (!uid) return Promise.resolve();
    if (identitySendInFlight.current) return identitySendInFlight.current;
    identitySendInFlight.current = (async () => {
      try {
        const user = auth.currentUser;
        const idToken = await user?.getIdToken();
        if (!idToken) throw new Error('missing_id_token');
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
        webView.current?.postMessage(JSON.stringify({
          type: 'ADMBALL_APP_IDENTITY',
          idToken,
          player: {
            uid,
            name: currentProfile.name || user?.displayName || 'Jogador',
            teamName: currentProfile.customTeamName || 'Time sem nome',
            shield: { ...customCrest, initials: makeTeamInitials(currentProfile.customTeamName || currentProfile.name || 'FC') },
            avatarSvg,
          },
        }));
      } catch (error) {
        webView.current?.postMessage(JSON.stringify({ type: 'ADMBALL_APP_IDENTITY_ERROR', code: error?.code || 'identity_unavailable' }));
      }
    })().finally(() => { identitySendInFlight.current = null; });
    return identitySendInFlight.current;
  };

  const onMessage = (event) => {
    try {
      const message = JSON.parse(event.nativeEvent.data || '{}');
      if (message.type === 'ADMBALL_REQUEST_IDENTITY') sendIdentity();
      if (message.type === 'ADMBALL_EXIT') router.back();
    } catch { /* Mensagem desconhecida da página. */ }
  };

  if (!uid) return <View style={styles.loading}><ActivityIndicator color="#b9f276" /><Text style={styles.muted}>Conectando ao ADMBall…</Text></View>;

  return <View style={styles.container}>
    {Platform.OS !== 'web' && <WebView
      ref={webView}
      source={{ uri: GAME_URL }}
      style={styles.web}
      originWhitelist={['https://brdadepre.vercel.app']}
      javaScriptEnabled
      domStorageEnabled
      allowsInlineMediaPlayback
      onLoadStart={() => { setLoading(true); setFailed(false); }}
      onLoadEnd={() => { setLoading(false); sendIdentity(); }}
      onError={() => { setLoading(false); setFailed(true); }}
      onHttpError={() => { setLoading(false); setFailed(true); }}
      onMessage={onMessage}
      onShouldStartLoadWithRequest={(request) => request.url === GAME_URL || request.url.startsWith(`${GAME_URL}/`)}
    />}
    {Platform.OS === 'web' && <iframe title="ADMBall" src={GAME_URL} style={{ width: '100%', height: '100%', border: 0 }} />}
    {loading && Platform.OS !== 'web' && <View style={styles.overlay}><ActivityIndicator color="#b9f276" /><Text style={styles.muted}>Abrindo o campo…</Text></View>}
    {failed && <View style={styles.error}><Text style={styles.errorTitle}>A página do ADMBall ainda não está publicada</Text><Text style={styles.muted}>Quando a rota /admball subir no site, ela abrirá aqui.</Text><Pressable onPress={() => webView.current?.reload()} style={styles.retry}><Text style={styles.retryText}>Tentar novamente</Text></Pressable></View>}
    <Pressable accessibilityRole="button" accessibilityLabel="Sair do ADMBall" onPress={() => router.back()} style={styles.exit}><Text style={styles.exitText}>×</Text></Pressable>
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
