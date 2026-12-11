import { aimPoint, clamp, ratings, simulateKick } from './penalty-physics.js';
import { stadiumArt, netMesh } from './penalty-stadium.js';
import { replayPenalty } from './penalty-replay.js';
import { playMatchSound } from './match-audio.js';

const ROUND_TIME = 12_000;
const REPLAY_TIME = 2_100;
const rating = () => 70 + crypto.getRandomValues(new Uint16Array(1))[0] % 21;
const profile = () => Object.fromEntries(Object.keys(ratings()).map(key => [key, rating()]));
const other = team => team === 'blue' ? 'red' : 'blue';
const label = team => team === 'blue' ? 'Azul' : 'Vermelho';
const side = team => team === 'blue' ? 0 : 1;

export function newShootout(now = Date.now()) {
  return {
    score: [0, 0], kicks: [0, 0], attempts: [[], []], round: 1,
    shooter: crypto.getRandomValues(new Uint8Array(1))[0] % 2 ? 'blue' : 'red',
    skill: { blue: profile(), red: profile() },
    phase: 'pick', until: now + ROUND_TIME,
  };
}

export function resolveShootout(state, picks, now = Date.now(), improvedDefense = false) {
  if (state.phase === 'pick') {
    const shot = picks.get(state.shooter), dive = picks.get(other(state.shooter));
    if ((shot === undefined || dive === undefined) && now < state.until) return false;
    const replay = simulateKick(shot, dive, state.skill?.[state.shooter],
      state.skill?.[other(state.shooter)], Math.min(1, (state.round - 1) / 9), Math.random, improvedDefense);
    const goal = replay.outcome === 'goal';
    const index = side(state.shooter);
    state.kicks[index]++;
    const attempts = state.attempts ||= [];
    (attempts[index] ||= []).push(goal);
    if (goal) state.score[index]++;
    state.replay = replay;
    state.phase = 'replay';
    state.until = now + REPLAY_TIME;
    picks.clear();
    return true;
  }
  if (state.phase !== 'replay' || now < state.until) return false;
  const [blue, red] = state.score;
  const [blueKicks, redKicks] = state.kicks;
  const clinched = blue > red + Math.max(0, 5 - redKicks)
    || red > blue + Math.max(0, 5 - blueKicks);
  const regulation = blueKicks < 5 || redKicks < 5;
  if (regulation ? clinched : blueKicks === redKicks && blue !== red) {
    state.phase = 'finished';
    return true;
  }
  state.round++;
  state.shooter = other(state.shooter);
  state.phase = 'pick';
  state.until = now + ROUND_TIME;
  delete state.replay;
  return true;
}

export function makeShootoutView(parent, onPick, { website = false } = {}) {
  const stage = document.createElement('section');
  stage.className = 'penalty-stage penalty-live';
  stage.classList.toggle('penalty-website', website);
  const meterMarkup = '<meter min="0" max="1" value="0" aria-label="Força"></meter>';
  stage.tabIndex = -1;
  stage.setAttribute('aria-label', 'Disputa de pênaltis');
  stage.innerHTML = `${stadiumArt()}
    <div class="penalty-fans" aria-hidden="true"></div>
    <div class="penalty-keeper penalty-player" aria-hidden="true"><i></i><img alt="" hidden></div>
    <div class="penalty-kicker penalty-player" aria-hidden="true"><i></i><img alt="" hidden><b>9</b></div>
    <div class="penalty-ball-shadow" aria-hidden="true"></div>
    <div class="penalty-trail" aria-hidden="true"></div><div class="penalty-trail" aria-hidden="true"></div>
    <div class="penalty-ball" aria-hidden="true"></div>
    <div class="penalty-input" hidden>
      <i class="penalty-aim" aria-hidden="true"></i>
      <div class="penalty-stick" tabindex="0" aria-label="Direção. Use as setas do teclado ou arraste."><span></span></div>
      ${website ? `<div class="penalty-head-power" hidden>${meterMarkup}</div>` : ''}
      <div class="penalty-charge"><label class="penalty-spin"><span>Curva</span><input type="range" min="-1" max="1" step=".1" value="0">${website ? '<output>Reta</output>' : ''}</label>${website ? '' : meterMarkup}
      <button type="button">Segure para chutar</button></div>
    </div>
    ${website ? `<div class="penalty-skill" role="meter" aria-valuemin="0" aria-valuemax="100" hidden>
      <svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="20"/><circle cx="24" cy="24" r="20" pathLength="100"/></svg><b></b><small></small>
    </div><div class="penalty-result" aria-hidden="true"><span></span></div><i class="penalty-impact" aria-hidden="true"></i>` : ''}
    <div class="penalty-status" aria-live="polite"></div>`;
  const stick = stage.querySelector('.penalty-stick');
  const knob = stick.firstElementChild;
  const button = stage.querySelector('.penalty-charge button');
  const meter = stage.querySelector('meter');
  const spin = stage.querySelector('input');
  const spinValue = stage.querySelector('output');
  const powerHud = stage.querySelector('.penalty-head-power');
  function paintSpin() {
    if (!spinValue) return;
    const value = Number(spin.value);
    const percent = Math.round(Math.abs(value) * 100);
    const label = value === 0 ? 'Reta' : `${percent}% ${value < 0 ? 'à esquerda' : 'à direita'}`;
    spin.setAttribute('aria-valuetext', label);
    spinValue.value = label;
    spin.style.setProperty('--curve-position', `${50 + value * 50}%`);
  }
  spin.oninput = paintSpin;
  paintSpin();
  stage.querySelector('.penalty-mesh').setAttribute('d', netMesh());
  let aim = { x: 0, y: 0 }, aimId = null, charge = null, chargeAnimation = 0;
  const strength = now => Math.min(1, .16 + (now - charge.start) / 900);
  function paintAim() {
    knob.style.transform = `translate(${aim.x * 16}px,${aim.y * 16}px)`;
    const point = aimPoint(aim);
    const target = stage.avatars?.aimProjection(point) ?? point;
    stage.style.setProperty('--aim-x', target.x + '%');
    stage.style.setProperty('--aim-y', target.y + '%');
  }
  stage.repaintPenaltyAim = paintAim;
  function moveAim(event) {
    const rect = stick.getBoundingClientRect();
    aim = {
      x: clamp((event.clientX - rect.left - rect.width / 2) / (rect.width * .36), -1, 1),
      y: clamp((event.clientY - rect.top - rect.height / 2) / (rect.height * .36), -1, 1),
    };
    paintAim();
  }
  stick.onpointerdown = event => {
    if (aimId !== null || event.button !== 0) return;
    aimId = event.pointerId;
    stick.setPointerCapture(aimId);
    moveAim(event);
  };
  stick.onpointermove = event => { if (aimId === event.pointerId) moveAim(event); };
  stick.onpointerup = stick.onpointercancel = stick.onlostpointercapture = event => {
    if (aimId === event.pointerId) aimId = null;
  };
  stick.onkeydown = event => {
    const delta = { ArrowLeft: [-.2, 0], ArrowRight: [.2, 0], ArrowUp: [0, -.2], ArrowDown: [0, .2] }[event.key];
    if (!delta) return;
    event.preventDefault();
    aim.x = clamp(aim.x + delta[0], -1, 1);
    aim.y = clamp(aim.y + delta[1], -1, 1);
    paintAim();
  };
  function chargeFrame(now) {
    if (!charge) return;
    meter.value = strength(now);
    if (powerHud) {
      const role = stage.dataset.defending === 'true' ? 'keeper' : 'kicker';
      const point = stage.avatars?.headProjection(role) ?? (role === 'keeper' ? { x: 50, y: 38 } : { x: 45, y: 68 });
      powerHud.hidden = false;
      powerHud.style.setProperty('--power-x', `${clamp(point.x, 12, 88)}%`);
      powerHud.style.setProperty('--power-y', `${clamp(point.y, 12, 76)}%`);
      powerHud.style.setProperty('--power', meter.value);
    }
    chargeAnimation = requestAnimationFrame(chargeFrame);
  }
  button.onpointerdown = event => {
    if (charge || event.button !== 0) return;
    button.setPointerCapture(event.pointerId);
    charge = { start: performance.now(), id: event.pointerId };
    chargeAnimation = requestAnimationFrame(chargeFrame);
  };
  button.onpointerup = event => {
    if (charge?.id !== event.pointerId) return;
    release();
  };
  function cancelCharge() {
    charge = null;
    cancelAnimationFrame(chargeAnimation);
    meter.value = 0;
    if (powerHud) powerHud.hidden = true;
  }
  function release() {
    const power = strength(performance.now());
    cancelCharge();
    onPick({ ...aim, power, spin: Number(spin.value) });
  }
  button.onpointercancel = button.onlostpointercapture = cancelCharge;
  if (website) {
    button.onkeydown = event => {
      if (!['Enter', ' '].includes(event.key)) return;
      event.preventDefault();
      if (charge) return;
      charge = { start: performance.now(), id: event.key };
      chargeAnimation = requestAnimationFrame(chargeFrame);
    };
    button.onkeyup = event => {
      if (charge?.id !== event.key) return;
      event.preventDefault();
      release();
    };
    button.onblur = () => { if (typeof charge?.id === 'string') cancelCharge(); };
  }
  button.onclick = event => { if (event.detail === 0) onPick({ ...aim, power: .65, spin: Number(spin.value) }); };
  stage.resetInput = () => {
    cancelCharge();
    aimId = null;
    aim = { x: 0, y: 0 };
    spin.value = 0;
    paintSpin();
    paintAim();
    meter.value = 0;
  };
  parent.append(stage);
  import('./avatar-3d/shootout-scene.js').then(async ({ attachShootoutScene }) => {
    if (!stage.isConnected) return;
    const avatars = await attachShootoutScene(stage);
    if (stage.isConnected) {
      stage.avatars = avatars;
      paintAim();
    } else avatars?.dispose();
  }).catch(() => {
    // Keep the original players if the 3D renderer cannot load.
  });
  return stage;
}

export function paintShootout(stage, state, viewerTeam, selected, players = [], avatarUrl = () => '') {
  const shooting = viewerTeam === state.shooter;
  const choosing = Boolean(viewerTeam) && state.phase === 'pick' && !selected;
  const replaying = state.phase === 'replay', replay = state.replay;
  const options = stage.querySelector('.penalty-input');
  if (!choosing && options.contains(document.activeElement)) stage.focus({preventScroll:true});
  options.hidden = !choosing;
  const status = stage.querySelector('.penalty-status');
  const outcomes = { timeout: 'Tempo esgotado', goal: 'Gol!', saved: 'Defesa!', post: 'Na trave!', wide: 'Pra fora!', weak: 'Chute fraco!' };
  const skill = ratings(state.skill?.[viewerTeam]);
  const ownSkill = shooting ? skill.precisao : skill.reflexo;
  const skillHud = stage.querySelector('.penalty-skill');
  if (skillHud) {
    skillHud.hidden = !viewerTeam || state.phase !== 'pick';
    const label = shooting ? 'Precisão' : 'Reflexo';
    const signature = label + ownSkill;
    if (skillHud.dataset.rating !== signature) {
      skillHud.dataset.rating = signature;
      skillHud.setAttribute('aria-label', label);
      skillHud.setAttribute('aria-valuenow', ownSkill);
      skillHud.style.setProperty('--skill', ownSkill);
      skillHud.querySelector('b').textContent = ownSkill;
      skillHud.querySelector('small').textContent = label;
    }
    stage.dataset.defending = String(!shooting);
  }
  const instruction = state.phase === 'finished' ? 'Salvando resultado…'
    : replaying ? (stage.dataset.revealed === String(state.round) ? outcomes[replay.outcome] : 'Cobrança em andamento')
    : !viewerTeam ? `O ${label(state.shooter)} vai cobrar`
    : selected ? 'Aguardando o adversário'
    : (shooting ? 'Mire e solte para chutar' : 'Mire e solte para saltar') + (!skillHud && ownSkill ? ' · ' + (shooting ? 'Precisão ' : 'Reflexo ') + ownSkill : '');
  if (status.textContent !== instruction) status.textContent = instruction;
  const command = shooting ? 'Segure para chutar' : 'Segure para saltar';
  const button = options.querySelector('button');
  if (button.textContent !== command) button.textContent = command;
  stage.dataset.shooter = state.shooter;
  options.querySelector('.penalty-spin').hidden = !shooting;
  stage.style.setProperty('--aim-size', (29 - skill.precisao * .16) + 'px');
  const keeper = players.find(player => player.team === other(state.shooter));
  const kicker = players.find(player => player.team === state.shooter);
  stage.avatars?.update('keeper', keeper, other(state.shooter));
  stage.avatars?.update('kicker', kicker, state.shooter);
  const key = state.round + ':' + state.phase;
  if (stage.dataset.animation === key) return;
  stage.dataset.animation = key;
  stage.stopReplay?.();
  stage.avatars?.rest();
  if (state.phase === 'pick') {
    stage.resetInput();
    stage.dataset.pose = 'ready';
    playMatchSound('whistle');
    if (choosing && [document.body, stage].includes(document.activeElement)) options.querySelector('.penalty-stick').focus({preventScroll:true});
  }
  const face = stage.querySelector('.penalty-keeper img');
  const url = avatarUrl(keeper);
  face.hidden = !url;
  if (url) face.src = url;
  const shooterFace = stage.querySelector('.penalty-kicker img');
  const shooterUrl = avatarUrl(kicker);
  shooterFace.hidden = !shooterUrl;
  if (shooterUrl) shooterFace.src = shooterUrl;
  const jersey = stage.querySelector('.penalty-kicker b');
  jersey.textContent = Number.isInteger(kicker?.number) ? kicker.number : '9';
  const fans = stage.querySelector('.penalty-fans');
  fans.replaceChildren(...players.filter(player => avatarUrl(player)).map(player => {
    const image = document.createElement('img');
    image.src = avatarUrl(player);
    image.alt = '';
    return image;
  }));
  if (replaying) replayPenalty(stage, replay, Math.max(0, Date.now() - (state.until - REPLAY_TIME)), () => {
    stage.dataset.revealed = String(state.round);
    if (skillHud) {
      const result = stage.querySelector('.penalty-result');
      result.firstElementChild.textContent = outcomes[replay.outcome];
      stage.dataset.result = replay.outcome;
      status.textContent = outcomes[replay.outcome];
    }
  });
}

export function paintAttempts(state) {
  const played = Math.max(...state.kicks);
  for (const [index, id] of ['penaltyBlueAttempts', 'penaltyRedAttempts'].entries()) {
    const target = document.getElementById(id);
    const attempts = state.attempts?.[index] || [];
    const extra = played > 5 ? played - 5 : 0;
    const visible = extra ? attempts.slice(5 + extra - 1, 5 + extra) : attempts.slice(0, 5);
    const total = extra ? 1 : 5;
    const key = extra + ':' + visible.join(',');
    if (target.dataset.attempts === key) continue;
    target.dataset.attempts = key;
    target.replaceChildren();
    if (extra) {
      const tag = document.createElement('span');
      tag.textContent = '+' + extra;
      target.append(tag);
    }
    for (let i = 0; i < total; i++) {
      const dot = document.createElement('i');
      const result = visible[i];
      dot.className = result === true ? 'scored' : result === false ? 'missed' : '';
      dot.setAttribute('role', 'img');
      dot.setAttribute('aria-label', result === true ? 'Gol' : result === false ? 'Perdido' : 'A cobrar');
      target.append(dot);
    }
  }
}
