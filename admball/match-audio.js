const button = document.querySelector('#soundToggle');
const AudioApi = window.AudioContext || window.webkitAudioContext;
const preference = 'admball.soundMuted';
let muted = false;
try { muted = localStorage.getItem(preference) === 'true'; } catch {}
let audio, master, crowd, crowdGain, crowdBuffer;
let inMatch = false;

function updateButton() {
  button.setAttribute('aria-pressed', String(!muted));
  button.title = muted ? 'Ativar som' : 'Silenciar som';
}
button.hidden = !AudioApi;
updateButton();

function unlockAudio() {
  if (muted || !AudioApi) return;
  try {
    if (!audio) {
      audio = new AudioApi();
      master = audio.createGain();
      master.connect(audio.destination);
    }
    if (audio.state !== 'running') audio.resume().catch(() => {});
    if (inMatch) startCrowd();
  } catch {
    // The match remains playable when the browser cannot open audio.
  }
}
document.addEventListener('click', unlockAudio);
document.addEventListener('pointerdown', () => { if (inMatch && !crowd) unlockAudio(); });
button.onclick = () => {
  muted = !muted;
  try { localStorage.setItem(preference, String(muted)); } catch {}
  updateButton();
  if (master) master.gain.setValueAtTime(muted ? 0 : 1, audio.currentTime);
  if (!muted) unlockAudio();
};

function startCrowd() {
  if (!audio || !master || crowd || muted) return;
  if (!crowdBuffer) {
    const length = audio.sampleRate * 8;
    crowdBuffer = audio.createBuffer(1, length, audio.sampleRate);
    const samples = crowdBuffer.getChannelData(0);
    let rumble = 0;
    for (let i = 0; i < length; i++) {
      const noise = Math.random() * 2 - 1;
      rumble = rumble * .94 + noise * .06;
      const phase = 2 * Math.PI * i / length;
      samples[i] = (rumble + noise * .07) * (.8 + .14 * Math.sin(phase) + .06 * Math.cos(phase * 5));
    }
  }
  crowd = audio.createBufferSource();
  crowd.buffer = crowdBuffer;
  crowd.loop = true;
  const filter = audio.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = 580;
  filter.Q.value = .55;
  crowdGain = audio.createGain();
  crowdGain.gain.value = .24;
  crowd.connect(filter).connect(crowdGain).connect(master);
  crowd.start();
}

export function setMatchAudio(active) {
  inMatch = active;
  if (active) {
    startCrowd();
  } else if (crowd) {
    crowd.stop();
    crowd.disconnect();
    crowdGain.disconnect();
    crowd = crowdGain = null;
  }
  if (master) master.gain.setValueAtTime(active && !muted ? 1 : 0, audio.currentTime);
}

function tone(frequency, endFrequency, duration, volume, type, delay = 0) {
  const start = audio.currentTime + delay;
  const oscillator = audio.createOscillator();
  const gain = audio.createGain();
  oscillator.type = type;
  oscillator.frequency.setValueAtTime(frequency, start);
  oscillator.frequency.exponentialRampToValueAtTime(endFrequency, start + duration);
  gain.gain.setValueAtTime(.0001, start);
  gain.gain.exponentialRampToValueAtTime(volume, start + .012);
  gain.gain.exponentialRampToValueAtTime(.0001, start + duration);
  oscillator.connect(gain).connect(master);
  oscillator.start(start);
  oscillator.stop(start + duration);
  oscillator.onended = () => gain.disconnect();
}

export function playMatchSound(kind) {
  if (!inMatch || muted || audio?.state !== 'running') return;
  if (kind === 'whistle' || kind === 'kickoff') {
    const starting = kind === 'kickoff';
    tone(1780, 1580, starting ? .38 : .14, .07, 'sine');
    tone(2210, 2140, starting ? .34 : .12, .025, 'sine', .02);
  } else if (kind === 'goal') {
    [392, 523, 659, 784].forEach((note, index) => tone(note, note, .38, .065, 'triangle', index * .105));
    if (crowdGain) {
      const now = audio.currentTime;
      crowdGain.gain.cancelScheduledValues(now);
      crowdGain.gain.setTargetAtTime(1.05, now, .13);
      crowdGain.gain.setTargetAtTime(.24, now + 1.1, .55);
    }
  } else if (kind === 'post') {
    tone(920, 700, .16, .12, 'triangle');
    tone(1720, 1630, .11, .05, 'sine');
  } else if (kind === 'kick' || kind === 'save') {
    tone(kind === 'kick' ? 142 : 215, 47, .16, .16, 'triangle');
    tone(350, 98, .062, .04, 'triangle');
  } else if (kind === 'net' && crowdBuffer) {
    const now = audio.currentTime;
    const rustle = audio.createBufferSource();
    const filter = audio.createBiquadFilter();
    const gain = audio.createGain();
    rustle.buffer = crowdBuffer;
    filter.type = 'highpass';
    filter.frequency.value = 2100;
    gain.gain.setValueAtTime(.38, now);
    gain.gain.exponentialRampToValueAtTime(.0001, now + .35);
    rustle.connect(filter).connect(gain).connect(master);
    rustle.start(now);
    rustle.stop(now + .35);
    rustle.onended = () => gain.disconnect();
  }
}
