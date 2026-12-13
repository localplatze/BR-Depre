import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import { Platform } from 'react-native';
import { auth } from './firebaseAuth';

const STORAGE_KEY = 'admball.push.registration';
const INITIAL_PROMPT_KEY = 'admball.push.initialPromptShown';
const ENDPOINT = 'https://brdadepre.vercel.app/api/admball-push';
let queue = Promise.resolve();

export async function loadNotifications() {
  if (Platform.OS === 'web' || Constants.executionEnvironment === 'storeClient') return null;
  return import('expo-notifications');
}

async function sendRegistration(user, action, token) {
  const idToken = await user.getIdToken();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  try {
    const response = await fetch(ENDPOINT, {
      method: 'POST',
      headers: { Authorization: `Bearer ${idToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, token }),
      signal: controller.signal,
    });
    if (!response.ok) throw new Error('Não foi possível sincronizar as notificações.');
  } finally {
    clearTimeout(timeout);
  }
}

function serialize(work) {
  const result = queue.then(work);
  queue = result.catch(() => {});
  return result;
}

export function registerAdmballPush(user, askPermission = false, force = false) {
  return serialize(async () => {
    const Notifications = await loadNotifications();
    if (!Notifications || !user || auth.currentUser?.uid !== user.uid) return 'unsupported';
    const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
    if (!projectId) return 'unsupported';
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('admball-invites', {
        name: 'Notificações do Brasileirão da Depressão', importance: Notifications.AndroidImportance.HIGH,
      });
    }
    let permission = await Notifications.getPermissionsAsync();
    const initialPrompt = askPermission === 'initial' && permission.status === 'undetermined'
      && !await AsyncStorage.getItem(INITIAL_PROMPT_KEY);
    const prompted = (askPermission === true || initialPrompt) && !permission.granted && permission.canAskAgain;
    if (prompted) {
      permission = await Notifications.requestPermissionsAsync();
      if (initialPrompt) await AsyncStorage.setItem(INITIAL_PROMPT_KEY, '1');
    }
    const stored = JSON.parse(await AsyncStorage.getItem(STORAGE_KEY) || 'null');
    if (!permission.granted && permission.ios?.status !== Notifications.IosAuthorizationStatus.PROVISIONAL) {
      if (stored?.uid === user.uid) {
        await sendRegistration(user, 'unregister', stored.token);
        await AsyncStorage.removeItem(STORAGE_KEY);
      }
      return 'denied';
    }
    if (!force && !prompted && askPermission !== true && stored?.uid === user.uid && Date.now() - stored.updatedAt < 3600000) return 'registered';
    const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId });
    if (auth.currentUser?.uid !== user.uid) return 'unsupported';
    await sendRegistration(user, 'register', token);
    if (stored?.uid === user.uid && stored.token !== token) await sendRegistration(user, 'unregister', stored.token);
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify({ uid: user.uid, token, updatedAt: Date.now() }));
    return 'registered';
  });
}

export function unregisterAdmballPush(user) {
  return serialize(async () => {
    const stored = JSON.parse(await AsyncStorage.getItem(STORAGE_KEY) || 'null');
    if (!user || stored?.uid !== user.uid) return;
    await sendRegistration(user, 'unregister', stored.token);
    await AsyncStorage.removeItem(STORAGE_KEY);
  });
}
