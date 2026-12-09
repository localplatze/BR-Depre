export const TARGETS = [
  'Alto à esquerda', 'Alto no meio', 'Alto à direita',
  'Meia altura à esquerda', 'Meia altura à direita',
  'Baixo à esquerda', 'Baixo no meio', 'Baixo à direita',
];
const ROUND_TIME = 12_000;
const REPLAY_TIME = 1_800;
const other = team => team === 'blue' ? 'red' : 'blue';
const label = team => team === 'blue' ? 'Azul' : 'Vermelho';
const side = team => team === 'blue' ? 0 : 1;

export function newShootout(now = Date.now()) {
  return {
    score: [0, 0], kicks: [0, 0], attempts: [[], []], round: 1,
    shooter: crypto.getRandomValues(new Uint8Array(1))[0] % 2 ? 'blue' : 'red',
    phase: 'pick', until: now + ROUND_TIME,
  };
}

export function resolveShootout(state, picks, now = Date.now()) {
  if (state.phase === 'pick') {
    const shot = picks.get(state.shooter), dive = picks.get(other(state.shooter));
    if ((shot === undefined || dive === undefined) && now < state.until) return false;
    const goal = shot !== undefined && shot !== dive;
    const index = side(state.shooter);
    state.kicks[index]++;
    const attempts = state.attempts ||= [];
    (attempts[index] ||= []).push(goal);
    if (goal) state.score[index]++;
    state.replay = { shot: shot ?? -1, dive: dive ?? -1, goal };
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

const sceneArt = `
<svg class="penalty-art" viewBox="0 0 640 360" preserveAspectRatio="none" aria-hidden="true">
  <defs>
    <linearGradient id="penalty-sky" x2="0" y2="1"><stop stop-color="#0c1431"/><stop offset="1" stop-color="#42657d"/></linearGradient>
    <linearGradient id="penalty-turf" x2="0" y2="1"><stop stop-color="#267052"/><stop offset="1" stop-color="#103e33"/></linearGradient>
    <pattern id="penalty-seats" width="24" height="12" patternUnits="userSpaceOnUse"><path d="M2 3h5v4H2zM11 4h5v4h-5zM19 2h3v5h-3z" fill="#8eadc5" opacity=".55"/></pattern>
    <pattern id="penalty-net" width="13" height="13" patternUnits="userSpaceOnUse"><path d="M0 0H13V13" fill="none" stroke="#e1f5f2" opacity=".4"/></pattern>
    <pattern id="penalty-grass" width="23" height="17" patternUnits="userSpaceOnUse"><path d="M2 6h3m8 6h4m1-10h2" stroke="#bcf0af" opacity=".13"/></pattern>
  </defs>
  <rect width="640" height="145" fill="url(#penalty-sky)"/>
  <path d="M0 85h640v58H0z" fill="#132842"/><path d="M0 88h640v49H0z" fill="url(#penalty-seats)"/>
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
  stage.className = 'penalty-stage';
  stage.setAttribute('aria-label', 'Disputa de pênaltis');
  stage.innerHTML = `${sceneArt}
    <div class="penalty-keeper penalty-player" aria-hidden="true"><i></i></div>
    <div class="penalty-kicker penalty-player" aria-hidden="true"><i></i></div>
    <div class="penalty-ball" aria-hidden="true"></div>
    <div class="penalty-targets">${TARGETS.map((name, index) =>
      `<button type="button" data-zone="${index}" aria-label="${name}"><span>${['↖','↑','↗','←','→','↙','↓','↘'][index]}</span></button>`).join('')}</div>
    <div class="penalty-status" aria-live="polite"></div>`;
  stage.addEventListener('click', event => {
    const target = event.target.closest('[data-zone]');
    if (target && !target.disabled) onPick(Number(target.dataset.zone));
  });
  parent.append(stage);
  return stage;
}

export function paintShootout(stage, state, viewerTeam, selected) {
  const shooting = viewerTeam === state.shooter;
  const choosing = Boolean(viewerTeam) && state.phase === 'pick' && selected === undefined;
  const replaying = state.phase === 'replay';
  const replay = state.replay;
  const options = stage.querySelector('.penalty-targets');
  options.hidden = !choosing;
  const status = stage.querySelector('.penalty-status');
  const text = replaying
    ? replay.shot < 0 ? 'Tempo esgotado' : replay.goal ? 'Gol!' : 'Defesa!'
    : !viewerTeam ? `O ${label(state.shooter)} vai cobrar`
    : selected !== undefined ? 'Aguardando o adversário'
    : shooting ? 'Escolha onde chutar' : 'Escolha onde defender';
  const instruction = state.phase === 'finished' ? 'Salvando resultado…' : text;
  if (status.textContent !== instruction) status.textContent = instruction;
  stage.dataset.shooter = state.shooter;
  const animationKey = state.round + ':' + state.phase;
  if (stage.dataset.animation === animationKey) return;
  stage.dataset.animation = animationKey;
  stage.classList.remove('is-shot', 'is-dive');
  const coord = zone => [[29,23],[50,23],[71,23],[29,38],[71,38],[29,52],[50,52],[71,52]][zone];
  if (replaying && replay.shot >= 0) {
    const [x, y] = coord(replay.shot);
    stage.style.setProperty('--shot-x', x + '%');
    stage.style.setProperty('--shot-y', y + '%');
    stage.classList.add('is-shot');
  }
  if (replaying && replay.dive >= 0) {
    const [x, y] = coord(replay.dive);
    stage.style.setProperty('--dive-x', x + '%');
    stage.style.setProperty('--dive-y', y + '%');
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
