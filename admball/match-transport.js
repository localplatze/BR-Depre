const ICE_SERVERS = [{ urls: 'stun:stun.cloudflare.com:3478' }];

async function localDescription(peer, type) {
  await peer.setLocalDescription(type === 'offer' ? await peer.createOffer() : await peer.createAnswer());
  if (peer.iceGatheringState !== 'complete') {
    await new Promise(resolve => {
      const done = () => {
        clearTimeout(timer);
        peer.removeEventListener('icegatheringstatechange', changed);
        resolve();
      };
      const changed = () => { if (peer.iceGatheringState === 'complete') done(); };
      const timer = setTimeout(done, 4000);
      peer.addEventListener('icegatheringstatechange', changed);
      changed();
    });
  }
  return peer.localDescription.toJSON();
}

export function createMatchTransport({ uid, hostUid, signal, onMessage, onStatus }) {
  const hosting = uid === hostUid;
  const peers = new Map();
  let active = true;
  let stopOffers;

  function drop(id, slot) {
    if (peers.get(id) !== slot) return;
    peers.delete(id);
    clearTimeout(slot.timeout);
    clearTimeout(slot.disconnect);
    slot.stop?.();
    slot.peer.close();
    onStatus();
  }

  function attach(id, slot, channel) {
    if (!['state', 'events'].includes(channel.label)) return channel.close();
    slot[channel.label] = channel;
    channel.onopen = () => {
      if (ready(id)) clearTimeout(slot.timeout);
      onStatus();
    };
    channel.onclose = () => drop(id, slot);
    channel.onmessage = event => {
      if (!active || peers.get(id) !== slot || typeof event.data !== 'string' || event.data.length > 16000) return;
      try { onMessage(id, JSON.parse(event.data)); } catch { /* Ignore malformed peer messages. */ }
    };
  }

  function open(id, nonce) {
    const old = peers.get(id);
    if (old) drop(id, old);
    const peer = new RTCPeerConnection({ iceServers: ICE_SERVERS });
    const slot = { peer, nonce };
    peers.set(id, slot);
    slot.timeout = setTimeout(() => drop(id, slot), 16000);
    peer.onconnectionstatechange = () => {
      clearTimeout(slot.disconnect);
      if (peer.connectionState === 'failed') drop(id, slot);
      if (peer.connectionState === 'disconnected') slot.disconnect = setTimeout(() => drop(id, slot), 5000);
    };
    return slot;
  }

  async function invite(id) {
    const nonce = crypto.randomUUID();
    const slot = open(id, nonce);
    try {
      attach(id, slot, slot.peer.createDataChannel('state', { ordered: false, maxRetransmits: 0 }));
      attach(id, slot, slot.peer.createDataChannel('events'));
      const offer = await localDescription(slot.peer, 'offer');
      if (!active || peers.get(id) !== slot) return;
      slot.stop = signal.watch(id, 'answer', answer => {
        if (answer?.nonce !== nonce || slot.answering) return;
        slot.answering = true;
        slot.peer.setRemoteDescription(answer.description).catch(() => drop(id, slot));
      });
      await signal.write(id, 'offer', { nonce, description: offer });
    } catch (error) {
      console.warn('ADMBall: falha na oferta WebRTC', error);
      drop(id, slot);
    }
  }

  if (!hosting) {
    stopOffers = signal.watch(uid, 'offer', async offer => {
      if (!active || !offer?.nonce || peers.get(hostUid)?.nonce === offer.nonce) return;
      const slot = open(hostUid, offer.nonce);
      slot.peer.ondatachannel = event => attach(hostUid, slot, event.channel);
      try {
        await slot.peer.setRemoteDescription(offer.description);
        const answer = await localDescription(slot.peer, 'answer');
        if (active && peers.get(hostUid) === slot) {
          await signal.write(uid, 'answer', { nonce: offer.nonce, description: answer });
        }
      } catch (error) {
        console.warn('ADMBall: falha na resposta WebRTC', error);
        drop(hostUid, slot);
      }
    });
  }

  function ready(id) {
    const peer = peers.get(id);
    return peer?.state?.readyState === 'open' && peer.events?.readyState === 'open';
  }

  function sendPacket(id, packet, reliable) {
    const slot = peers.get(id);
    const channel = reliable ? slot?.events : slot?.state;
    if (channel?.readyState !== 'open' || (!reliable && channel.bufferedAmount > 4096)) return false;
    try { channel.send(packet); return true; } catch { return false; }
  }

  return {
    ready,
    send(id, message, reliable = false) {
      return sendPacket(id, JSON.stringify(message), reliable);
    },
    broadcast(message, reliable) {
      const packet = JSON.stringify(message);
      for (const id of peers.keys()) sendPacket(id, packet, reliable);
    },
    sync(ids) {
      if (!hosting || !active) return;
      const members = new Set(ids);
      for (const [id, slot] of peers) {
        if (!members.has(id)) drop(id, slot);
      }
      for (const id of members) {
        if (id !== uid && !peers.has(id)) void invite(id);
      }
    },
    close() {
      active = false;
      stopOffers?.();
      for (const [id, slot] of peers) drop(id, slot);
    },
  };
}
