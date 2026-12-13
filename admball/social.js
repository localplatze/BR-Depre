import { get, ref, set, remove, onValue, onDisconnect, push, serverTimestamp } from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-database.js';

function playerName(value) {
  const name = typeof value === 'string' ? value.trim() : '';
  return /^jogador$/i.test(name) ? '' : name;
}

export function startSocial(db, player, onChange) {
  const uid = player.uid;
  const session = push(ref(db, `admball/presence/${uid}`));
  let active = true;
  let presenceReady = false;
  let inboxReady = false;
  let players = {};
  let invites = {};
  let preferences = {};
  let pushDirectory = {};
  const resolvedNames = new Map();
  let available = true;
  let offset = 0;
  let registration = 0;
  const stops = [
    onValue(ref(db, '.info/serverTimeOffset'), snap => { offset = snap.val() || 0; }),
    onValue(ref(db, 'admball/presence'), snap => {
      players = snap.val() || {};
      presenceReady = true;
      onChange();
    }, () => { presenceReady = false; onChange(); }),
    onValue(ref(db, `admball/invites/${uid}`), snap => {
      invites = snap.val() || {};
      inboxReady = true;
      onChange();
    }, () => { invites = {}; inboxReady = true; onChange(); }),
    onValue(ref(db, `admball/inviteAvailability/${uid}`), snap => {
      available = snap.val() !== false;
      onChange();
    }, () => {}),
    onValue(ref(db, 'admball/inviteAvailability'), snap => {
      preferences = snap.val() || {};
      onChange();
    }, () => {}),
    onValue(ref(db, 'admball/pushDirectory'), snap => {
      pushDirectory = snap.val() || {};
      for (const [id, profile] of Object.entries(pushDirectory)) {
        if (id === uid || playerName(profile?.name) || resolvedNames.has(id)) continue;
        resolvedNames.set(id, '');
        void Promise.all(['name', 'customTeamName'].map(field =>
          get(ref(db, `users/${id}/${field}`)).then(value => playerName(value.val())).catch(() => ''),
        )).then(([name, team]) => {
          if (!active) return;
          resolvedNames.set(id, name || team);
          onChange();
        });
      }
      onChange();
    }, () => {}),
    onValue(ref(db, '.info/connected'), async snap => {
      const attempt = ++registration;
      if (snap.val() !== true) return;
      try {
        await onDisconnect(session).remove();
        if (!active || attempt !== registration) return;
        const entry = {
          name: String(player.name || 'Jogador').slice(0, 80),
          connectedAt: serverTimestamp(),
        };
        if (typeof player.avatarSvg === 'string' && player.avatarSvg.length <= 30000) entry.avatarSvg = player.avatarSvg;
        await set(session, entry);
        if (!active) await remove(session);
      } catch { /* Presence is available after its Firebase rules are published. */ }
    }),
  ];

  function onlinePlayers() {
    return Object.entries(players).flatMap(([id, sessions]) => {
      const latest = Object.values(sessions || {}).sort((a, b) => b.connectedAt - a.connectedAt)[0];
      return latest ? [{ ...latest, uid: id, acceptsInvites: preferences[id] !== false }] : [];
    }).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  }

  function receivedInvites() {
    const now = Date.now() + offset;
    return Object.entries(invites).flatMap(([sender, invite]) => {
      if (invite.expiresAt > now) return [{ sender, ...invite }];
      void remove(ref(db, `admball/invites/${uid}/${sender}`)).catch(() => {});
      return [];
    });
  }

  function inviteTargets() {
    const online = onlinePlayers();
    const onlineIds = new Set(online.map(player => player.uid));
    const directoryName = id => playerName(pushDirectory[id]?.name) || resolvedNames.get(id);
    const offline = Object.keys(pushDirectory).flatMap(id => {
      const name = directoryName(id);
      return name && !onlineIds.has(id) && preferences[id] !== false ? [{ uid: id, name, online: false }] : [];
    });
    const availableOnline = online.flatMap(player => {
      const name = playerName(player.name) || directoryName(player.uid);
      return name && player.acceptsInvites ? [{ ...player, name, online: true }] : [];
    });
    return [...availableOnline, ...offline];
  }
  const timer = setInterval(onChange, 15000);

  return {
    uid, onlinePlayers, receivedInvites, inviteTargets,
    get ready() { return presenceReady; },
    get inboxReady() { return inboxReady; },
    get available() { return available; },
    setAvailable(value) { return set(ref(db, `admball/inviteAvailability/${uid}`), value); },
    invite(to, roomId) {
      return set(ref(db, `admball/invites/${to}/${uid}`), {
        roomId, senderName: String(player.name || 'Jogador').slice(0, 80),
        expiresAt: Math.floor(Date.now() + offset + 120000),
      });
    },
    dismiss(sender) { return remove(ref(db, `admball/invites/${uid}/${sender}`)); },
    stop() {
      active = false;
      stops.forEach(stop => stop());
      clearInterval(timer);
      void remove(session).catch(() => {});
    },
  };
}
