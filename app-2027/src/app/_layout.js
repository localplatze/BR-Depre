import { Stack } from 'expo-router';
import { ActivityIndicator, Platform, StyleSheet, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, useState } from 'react';
import * as Updates from 'expo-updates';
import { CryingBallLogo } from '../components/CryingBallLogo';
import AppBottomNavigation from '../components/AppBottomNavigation';
import AdmballPushBridge from '../components/AdmballPushBridge';

export default function RootLayout() {
  const updateState = Updates.useUpdates();
  const nativeUpdatesEnabled = !__DEV__ && Platform.OS !== 'web' && Updates.isEnabled;
  const [startupTimedOut, setStartupTimedOut] = useState(!nativeUpdatesEnabled);
  const reloadRequested = useRef(false);
  const fetchRequested = useRef(false);

  useEffect(() => {
    if (!nativeUpdatesEnabled) return undefined;
    const timeout = setTimeout(() => setStartupTimedOut(true), 15000);
    return () => clearTimeout(timeout);
  }, [nativeUpdatesEnabled]);

  useEffect(() => {
    if (updateState.isUpdatePending && !reloadRequested.current) {
      reloadRequested.current = true;
      Updates.reloadAsync().catch(() => setStartupTimedOut(true));
      return;
    }
    if (updateState.isUpdateAvailable && !updateState.isDownloading && !updateState.isUpdatePending && !fetchRequested.current) {
      fetchRequested.current = true;
      Updates.fetchUpdateAsync().then(() => {
        if (reloadRequested.current) return;
        reloadRequested.current = true;
        return Updates.reloadAsync();
      }).catch(() => setStartupTimedOut(true));
    }
  }, [updateState.isUpdatePending, updateState.isUpdateAvailable, updateState.isDownloading]);

  const updateCheckFailed = Boolean(updateState.checkError || updateState.downloadError);
  const updateCheckFinished = Boolean(updateState.lastCheckForUpdateTimeSinceRestart)
    && !updateState.isChecking
    && !updateState.isDownloading
    && !updateState.isStartupProcedureRunning
    && !updateState.isUpdateAvailable
    && !updateState.isUpdatePending;
  const startupResolved = !nativeUpdatesEnabled || startupTimedOut || updateCheckFailed || updateCheckFinished;

  return (
    <>
      <StatusBar style="light" />
      {!startupResolved ? <View style={styles.updateGate}>
        <CryingBallLogo size={62} animated={false} decorative />
        <ActivityIndicator color="#A6F16A" size="small" />
        <Text style={styles.updateTitle}>{updateState.isDownloading ? 'INSTALANDO ATUALIZAÇÃO' : 'CONFERINDO ATUALIZAÇÕES'}</Text>
        <Text style={styles.updateCopy}>Só um instante antes de entrar no jogo.</Text>
      </View> : <View style={styles.app}>
          <Stack screenOptions={{ headerShown: false, animation: 'fade', orientation: 'portrait' }}>
            <Stack.Screen name="admball" options={{ orientation: 'landscape' }} />
          </Stack>
          <AppBottomNavigation />
          <AdmballPushBridge />
        </View>}
    </>
  );
}

const styles = StyleSheet.create({
  app: { flex: 1, backgroundColor: '#06142F' },
  updateGate: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 13, backgroundColor: '#06142F' },
  updateTitle: { color: '#CDE1F5', fontSize: 10, letterSpacing: 1, fontWeight: '900' },
  updateCopy: { color: '#819AB5', fontSize: 10 },
});
