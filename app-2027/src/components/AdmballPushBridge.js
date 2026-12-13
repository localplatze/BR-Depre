import { useEffect } from 'react';
import { AppState } from 'react-native';
import { usePathname, useRootNavigationState, useRouter } from 'expo-router';
import { auth, onAuthStateChanged } from '../services/firebaseAuth';
import { loadNotifications, registerAdmballPush } from '../services/admballPush';

export default function AdmballPushBridge() {
  const router = useRouter();
  const pathname = usePathname();
  const ready = Boolean(useRootNavigationState()?.key);

  useEffect(() => {
    if (!ready) return undefined;
    let active = true;
    let cleanup;
    void loadNotifications().then(Notifications => {
      if (!active || !Notifications) return;
      let lastHandled;
      const openInvite = response => {
        const request = response?.notification.request;
        const data = request?.content.data;
        if (data?.type !== 'admball-invite' || data.recipientUid !== auth.currentUser?.uid ||
          response.actionIdentifier !== Notifications.DEFAULT_ACTION_IDENTIFIER || request.identifier === lastHandled) return;
        lastHandled = request.identifier;
        Notifications.clearLastNotificationResponse();
        router.navigate({ pathname: '/admball', params: { invites: String(Date.now()) } });
      };
      const refresh = (user, force = false) => {
        if (user) void registerAdmballPush(user, false, force).catch(() => {});
      };
      Notifications.setNotificationHandler({
        handleNotification: async notification => {
          const data = notification.request.content.data;
          const show = data.type === 'admball-invite' && data.recipientUid === auth.currentUser?.uid;
          return { shouldShowBanner: show, shouldShowList: show, shouldPlaySound: show, shouldSetBadge: false };
        },
      });
      const responseSubscription = Notifications.addNotificationResponseReceivedListener(openInvite);
      const tokenSubscription = Notifications.addPushTokenListener(() => refresh(auth.currentUser, true));
      const stateSubscription = AppState.addEventListener('change', state => {
        if (state === 'active') refresh(auth.currentUser);
      });
      const stopAuth = onAuthStateChanged(auth, user => {
        if (!user) return;
        const askOnHome = pathname === '/home';
        void registerAdmballPush(user, askOnHome ? 'initial' : false).catch(() => {});
        openInvite(Notifications.getLastNotificationResponse());
      });
      cleanup = () => {
        responseSubscription.remove();
        tokenSubscription.remove();
        stateSubscription.remove();
        stopAuth();
        Notifications.setNotificationHandler(null);
      };
    }).catch(() => {});
    return () => { active = false; cleanup?.(); };
  }, [pathname, ready, router]);

  return null;
}
