const ROUND_TIME = 12_000;
const REPLAY_TIME = 2_100;
const rating = () => 70 + crypto.getRandomValues(new Uint16Array(1))[0] % 21;
const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
const other = team => team === 'blue' ? 'red' : 'blue';
const label = team => team === 'blue' ? 'Azul' : 'Vermelho';
const side = team => team === 'blue' ? 0 : 1;

export function newShootout(now = Date.now()) {
  return {
    score: [0, 0], kicks: [0, 0], attempts: [[], []], round: 1,
    shooter: crypto.getRandomValues(new Uint8Array(1))[0] % 2 ? 'blue' : 'red',
    skill: { blue: {shot: rating(), dive: rating()}, red: {shot: rating(), dive: rating()} },
    phase: 'pick', until: now + ROUND_TIME,
  };
}

export function resolveShootout(state, picks, now = Date.now()) {
  if (state.phase === 'pick') {
    const shot = picks.get(state.shooter), dive = picks.get(other(state.shooter));
    if ((shot === undefined || dive === undefined) && now < state.until) return false;
    const replay = simulateKick(shot, dive, state.skill?.[state.shooter]?.shot ?? 80,
      state.skill?.[other(state.shooter)]?.dive ?? 80);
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

function simulateKick(shot, dive, shotSkill, diveSkill) {
  const keeper = dive ? { x: 50 + dive.x * (10 + 18 * dive.power) * diveSkill / 80,
    y: 40 + dive.y * (8 + 10 * dive.power) * diveSkill / 80 } : null;
  if (!shot) return { keeper, outcome: 'timeout' };
  const drift = (100 - shotSkill) / 30 * (3 + 10 * shot.power ** 3);
  const x = 50 + shot.x * 23 + (Math.random() * 2 - 1) * drift;
  const y = 36 + shot.y * 17 + (Math.random() * 2 - 1) * drift * .7 + (1 - shot.power) * 6;
  const flight = .95 - shot.power * .48;
  const keeperTime = dive ? .25 + Math.hypot(dive.x, dive.y) * .2 / Math.max(.3, dive.power) + (90 - diveSkill) * .008 : Infinity;
  const reach = 6 + diveSkill * .04 + (dive?.power ?? 0) * 3;
  const hitFrame = ((Math.abs(x - 24) < 2 || Math.abs(x - 76) < 2) && y >= 15 && y <= 57)
    || (Math.abs(y - 16) < 2 && x >= 24 && x <= 76);
  const outcome = hitFrame ? 'post' : x < 24 || x > 76 || y < 16 ? 'wide'
    : keeper && keeperTime <= flight + .12 && Math.hypot(keeper.x - x, keeper.y - y) <= reach ? 'saved'
    : y > 57 || (shot.power < .20 && Math.abs(x - 50) < 12) ? 'weak' : 'goal';
  const endpoint = outcome === 'saved' ? keeper : { x, y: outcome === 'weak' ? Math.max(61, y) : y };
  return { ball: { x: clamp(endpoint.x, 5, 95), y: clamp(endpoint.y, 5, 70), flight }, keeper, outcome };
}

const sceneArt = `
<svg class="penalty-art" viewBox="0 0 640 360" preserveAspectRatio="none" aria-hidden="true">
  <defs>
    <linearGradient id="penalty-sky" x2="0" y2="1"><stop stop-color="#0c1431"/><stop offset="1" stop-color="#42657d"/></linearGradient>
    <linearGradient id="penalty-turf" x2="0" y2="1"><stop stop-color="#267052"/><stop offset="1" stop-color="#103e33"/></linearGradient>
    <pattern id="penalty-seats" width="24" height="12" patternUnits="userSpaceOnUse"><path d="M2 3h5v4H2zM11 4h5v4h-5zM19 2h3v5h-3z" fill="#8eadc5" opacity=".55"/></pattern>
    <pattern id="penalty-net" width="13" height="13" patternUnits="userSpaceOnUse"><path d="M0 0H13V13" fill="none" stroke="#e1f5f2" opacity=".4"/></pattern>
    <pattern id="penalty-grass" width="23" height="17" patternUnits="userSpaceOnUse"><path d="M2 6h3m8 6h4m1-10h2" stroke="#bcf0af" opacity=".13"/></pattern>
  </defs>
  <rect width="640" height="145" fill="url(#penalty-sky)" opacity=".12"/>
  <path d="M0 85h640v58H0z" fill="#132842" opacity=".55"/><path d="M0 88h640v49H0z" fill="url(#penalty-seats)"/>
  <path d="M0 133h640v227H0z" fill="url(#penalty-turf)"/><path d="M0 133h640v227H0z" fill="url(#penalty-grass)"/>
  <path d="M0 176h640M0 250h640M0 330h640" stroke="#b1dea1" opacity=".12" stroke-width="16"/>
  <path d="M153 57l19-13h296l19 13v146l-19 12H172l-19-12z" fill="#122c3d" stroke="#93b6bd" stroke-width="3"/>
  <path d="M153 57h334v146H153z" fill="url(#penalty-net)"/>
  <path d="M153 203V57h334v146" fill="none" stroke="#1b3444" stroke-width="12" stroke-linejoin="round"/>
  <path d="M153 203V57h334v146" fill="none" stroke="#eff8e8" stroke-width="7" stroke-linejoin="round"/>
  <path d="M153 203h334M153 203 75 301h490l-78-98" fill="none" stroke="#d6f4cb" stroke-width="3" opacity=".7"/>
  <circle cx="320" cy="310" r="4" fill="#f1f7df"/>
</svg>`;

export function makeShootoutView(parent, onPick) {
  const stage = document.createElement('section');
  stage.className = 'penalty-stage penalty-live';
  stage.setAttribute('aria-label', 'Disputa de pênaltis');
  stage.innerHTML = `${sceneArt}
    <div class="penalty-fans" aria-hidden="true"></div>
    <div class="penalty-keeper penalty-player" aria-hidden="true"><i></i><img alt="" hidden></div>
    <div class="penalty-kicker penalty-player" aria-hidden="true"><i></i><b>9</b></div>
    <div class="penalty-ball" aria-hidden="true"></div>
    <div class="penalty-input" hidden>
      <i class="penalty-aim" aria-hidden="true"></i>
      <div class="penalty-stick" tabindex="0" aria-label="Direção. Use as setas do teclado ou arraste."><span></span></div>
      <div class="penalty-charge"><meter min="0" max="1" value="0" aria-label="Força"></meter>
      <button type="button">Segure para chutar</button></div>
    </div>
    <div class="penalty-status" aria-live="polite"></div>`;
  const stick = stage.querySelector('.penalty-stick');
  const knob = stick.firstElementChild;
  const button = stage.querySelector('.penalty-charge button');
  const meter = stage.querySelector('meter');
  let aim = { x: 0, y: 0 }, aimId = null, charge = null;
  const strength = now => Math.min(1, .16 + (now - charge.start) / 900);
  function paintAim() {
    knob.style.transform = `translate(${aim.x * 16}px,${aim.y * 16}px)`;
    stage.style.setProperty('--aim-x', 50 + 23 * aim.x + '%');
    stage.style.setProperty('--aim-y', 36 + 17 * aim.y + '%');
  }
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
    requestAnimationFrame(chargeFrame);
  }
  button.onpointerdown = event => {
    if (charge || event.button !== 0) return;
    button.setPointerCapture(event.pointerId);
    charge = { start: performance.now(), id: event.pointerId };
    requestAnimationFrame(chargeFrame);
  };
  button.onpointerup = event => {
    if (charge?.id !== event.pointerId) return;
    const power = strength(performance.now());
    charge = null;
    onPick({ ...aim, power });
  };
  button.onpointercancel = button.onlostpointercapture = () => { charge = null; meter.value = 0; };
  button.onclick = event => { if (event.detail === 0) onPick({ ...aim, power: .65 }); };
  stage.resetInput = () => {
    charge = null;
    aimId = null;
    aim = { x: 0, y: 0 };
    paintAim();
    meter.value = 0;
  };
  parent.append(stage);
  return stage;
}

export function paintShootout(stage, state, viewerTeam, selected, players = [], avatarUrl = () => '') {
  const shooting = viewerTeam === state.shooter;
  const choosing = Boolean(viewerTeam) && state.phase === 'pick' && !selected;
  const replaying = state.phase === 'replay', replay = state.replay;
  const options = stage.querySelector('.penalty-input');
  options.hidden = !choosing;
  const status = stage.querySelector('.penalty-status');
  const outcomes = { timeout: 'Tempo esgotado', goal: 'Gol!', saved: 'Defesa!', post: 'Na trave!', wide: 'Pra fora!', weak: 'Chute fraco!' };
  const ownSkill = state.skill?.[viewerTeam]?.[shooting ? 'shot' : 'dive'];
  const instruction = state.phase === 'finished' ? 'Salvando resultado…'
    : replaying ? outcomes[replay.outcome]
    : !viewerTeam ? `O ${label(state.shooter)} vai cobrar`
    : selected ? 'Aguardando o adversário'
    : (shooting ? 'Mire e solte para chutar' : 'Mire e solte para saltar') + (ownSkill ? ' · Habilidade ' + ownSkill : '');
  if (status.textContent !== instruction) status.textContent = instruction;
  const command = shooting ? 'Segure para chutar' : 'Segure para saltar';
  const button = options.querySelector('button');
  if (button.textContent !== command) button.textContent = command;
  stage.dataset.shooter = state.shooter;
  const key = state.round + ':' + state.phase;
  if (stage.dataset.animation === key) return;
  stage.dataset.animation = key;
  if (state.phase === 'pick') stage.resetInput();
  const keeper = players.find(player => player.team === other(state.shooter));
  const kicker = players.find(player => player.team === state.shooter);
  const face = stage.querySelector('.penalty-keeper img');
  const url = avatarUrl(keeper);
  face.hidden = !url;
  if (url) face.src = url;
  const jersey = stage.querySelector('.penalty-kicker b');
  jersey.textContent = Number.isInteger(kicker?.number) ? kicker.number : '9';
  const fans = stage.querySelector('.penalty-fans');
  fans.replaceChildren(...players.filter(player => avatarUrl(player)).map(player => {
    const image = document.createElement('img');
    image.src = avatarUrl(player);
    image.alt = '';
    return image;
  }));
  stage.classList.remove('is-shot', 'is-dive');
  if (replaying && replay.ball) {
    stage.style.setProperty('--shot-x', replay.ball.x + '%');
    stage.style.setProperty('--shot-y', replay.ball.y + '%');
    stage.style.setProperty('--flight', replay.ball.flight + 's');
    stage.classList.add('is-shot');
  }
  if (replaying && replay.keeper) {
    stage.style.setProperty('--dive-x', replay.keeper.x + '%');
    stage.style.setProperty('--dive-y', replay.keeper.y + '%');
    stage.classList.add('is-dive');
  }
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
