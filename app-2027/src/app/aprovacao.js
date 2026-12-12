import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { MaterialDesignIcons } from '@react-native-vector-icons/material-design-icons';
import { auth, onAuthStateChanged, signOut } from '../services/firebaseAuth';
import { database, onValue, ref } from '../services/firebaseDatabase';
import { unregisterAdmballPush } from '../services/admballPush';

export default function ApprovalScreen() {
  const router = useRouter();
  const [status, setStatus] = useState('loading');

  useEffect(() => {
    let uid = null;
    let stops = [];
    const stopAuth = onAuthStateChanged(auth, (user) => {
      stops.forEach((stop) => stop());
      stops = [];
      if (!user) { router.replace('/entrar'); return; }
      uid = user.uid;
      let approval = '';
      let eligible = false;
      const check = () => {
        if (eligible || ['approved', 'aprovado', 'aprovada'].includes(approval)) {
          setStatus('approved');
          router.replace('/home');
        } else setStatus(['rejected', 'recusado', 'recusada'].includes(approval) ? 'rejected' : ['suspended', 'suspenso', 'suspensa'].includes(approval) ? 'suspended' : 'pending');
      };
      stops = [
        onValue(ref(database, `users/${uid}/approval/status`), (snapshot) => { approval = String(snapshot.val() || 'pending').toLowerCase(); check(); }, () => setStatus('error')),
        onValue(ref(database, `seasons/2027/members/${uid}/eligible`), (snapshot) => { eligible = snapshot.val() === true; check(); }, () => setStatus('error')),
      ];
    });
    return () => { stopAuth(); stops.forEach((stop) => stop()); };
  }, [router]);

  async function leaveAccount() {
    await unregisterAdmballPush(auth.currentUser).catch(() => {});
    await signOut(auth);
    router.replace('/');
  }

  if (status === 'loading' || status === 'approved') return <SafeAreaView style={styles.loading}><ActivityIndicator color="#B9F276" size="large" /></SafeAreaView>;

  return <SafeAreaView style={styles.safe}>
    <View style={styles.card}>
      <View style={[styles.icon, ['rejected', 'suspended'].includes(status) && styles.iconRejected]}><MaterialDesignIcons name={['rejected', 'suspended'].includes(status) ? 'account-cancel-outline' : status === 'error' ? 'cloud-alert-outline' : 'account-clock-outline'} size={31} color={['rejected', 'suspended'].includes(status) ? '#FFB5AC' : '#FFD987'} /></View>
      <Text style={styles.kicker}>ENTRADA NA TEMPORADA</Text>
      <Text accessibilityRole="header" style={styles.title}>{status === 'rejected' ? 'Solicitação não aprovada' : status === 'suspended' ? 'Acesso suspenso' : status === 'error' ? 'Não foi possível conferir' : 'Perfil enviado para confirmação'}</Text>
      <Text style={styles.detail}>{['rejected', 'suspended'].includes(status) ? 'Fale com o administrador se acredita que houve algum engano.' : status === 'error' ? 'Confira sua conexão e tente novamente. Seu cadastro continua salvo.' : 'Seu cadastro está salvo. Assim que o administrador confirmar sua entrada, o acesso à temporada será liberado automaticamente.'}</Text>
      <Pressable accessibilityRole="button" onPress={leaveAccount} style={styles.button}><Text style={styles.buttonText}>SAIR DA CONTA</Text></Pressable>
    </View>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  safe: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 22, backgroundColor: '#06142F' },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#06142F' },
  card: { width: '100%', maxWidth: 440, padding: 22, alignItems: 'center', borderRadius: 19, borderWidth: 1, borderColor: '#29496B', backgroundColor: '#0C2547' },
  icon: { width: 64, height: 64, marginBottom: 16, alignItems: 'center', justifyContent: 'center', borderRadius: 20, backgroundColor: '#3A3426' },
  iconRejected: { backgroundColor: '#38272F' },
  kicker: { color: '#B9F276', fontSize: 9, fontWeight: '900', letterSpacing: 1 },
  title: { marginTop: 8, color: '#F2F6FC', fontSize: 20, fontWeight: '900', textAlign: 'center' },
  detail: { marginTop: 9, color: '#AFC5DD', fontSize: 12, lineHeight: 19, textAlign: 'center' },
  button: { minHeight: 44, marginTop: 20, paddingHorizontal: 18, alignItems: 'center', justifyContent: 'center', borderRadius: 10, borderWidth: 1, borderColor: '#44607D' },
  buttonText: { color: '#D6E4F2', fontSize: 10, fontWeight: '900', letterSpacing: .7 },
});
