export const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
export const aimPoint = ({x, y}) => ({x: 50 + 26 * x, y: 36 + 20 * y});
export const goalFrame = {left: 24, right: 76, top: 16, bottom: 56.4};

export function ratings(skill = {}) {
  return {
    potencia: skill.potencia ?? skill.shot ?? 80,
    precisao: skill.precisao ?? skill.shot ?? 80,
    curva: skill.curva ?? 80,
    frieza: skill.frieza ?? 80,
    reflexo: skill.reflexo ?? skill.dive ?? 80,
    impulsao: skill.impulsao ?? skill.dive ?? 80,
    posicionamento: skill.posicionamento ?? 80,
  };
}

// The ball travels towards the goal plane. The projected arc combines gravity
// with lateral acceleration from spin. All replay points are made by the host.
export function simulateKick(shot, dive, shooter, defender, pressure = 0, random = Math.random, improvedDefense = false) {
  if (!shot) return {outcome: 'timeout'};
  const a = ratings(shooter), d = ratings(defender);
  const target = aimPoint(shot);
  const power = shot.power;
  const flight = .96 - power * (.29 + a.potencia * .002);
  const spread = (100 - a.precisao) * (.025 + .31 * power ** 4)
    * (1 + pressure * (100 - a.frieza) / 100);
  const spin = (shot.spin ?? 0) * a.curva * .09;
  const x = target.x + spin + (random() * 2 - 1) * spread;
  const y = target.y + (random() * 2 - 1) * spread * .65 + (1 - power) ** 2 * 19;
  const point = t => ({
    x: 50 + (x - 50 - spin) * t + spin * t * t,
    y: 86 + (y - 86) * t - (5 + power * 5) * 4 * t * (1 - t),
  });
  const guessed = random() < d.posicionamento / 220;
  const direction = dive ?? {x: guessed ? Math.sign(x - 50) * .7 : 0, y: -.15, power: .55};
  const readsCorner = guessed && Math.sign(direction.x) === Math.sign(x - 50);
  const delay = .42 - d.reflexo * .003 - (readsCorner ? .035 : 0);
  const effort = .45 + direction.power * .55;
  const keeperPoint = t => {
    const travel = clamp((t - delay) / (improvedDefense ? .37 : .42), 0, 1);
    const jump = Math.sin(travel * Math.PI * .72);
    return {
      x: 50 + direction.x * d.impulsao * .31 * effort * travel,
      y: 54 + (direction.y * 11 * effort - d.impulsao * .17 * effort) * jump,
    };
  };
  const keeper = keeperPoint(flight);
  const {left, right, top, bottom} = goalFrame;
  const radius = 1.1;
  const frame = p => (Math.min(Math.abs(p.x - left), Math.abs(p.x - right)) <= radius
    && p.y >= top - radius && p.y <= bottom + radius)
    || (Math.abs(p.y - top) <= radius && p.x >= left - radius && p.x <= right + radius);
  const inside = p => p.x > left && p.x < right && p.y > top && p.y < bottom;
  let impact = {x, y}, contact = 1, post = false, save = null;
  let outcome = y >= bottom ? 'weak' : inside(impact) ? 'goal' : 'wide';
  // Resolve contact close to the goal plane, with the keeper's pose at that instant.
  const samples = improvedDefense ? 64 : 10;
  for (let i = 0; i < samples + Number(improvedDefense); i++) {
    const t = .85 + .15 * i / samples;
    const ball = point(t), pose = keeperPoint(flight * t);
    const reach = improvedDefense ? 5.1 + 4.2 * effort : 4 + 3 * effort;
    const gap = Math.hypot((pose.x - ball.x) / reach, (pose.y - 6 - ball.y) / (improvedDefense ? 9.5 : 8));
    if (improvedDefense && (ball.x < left - radius || ball.x > right + radius || ball.y < top - radius)) continue;
    if (gap > 1) continue;
    contact = t;
    impact = ball;
    save = power < .67 && gap < .64 ? 'catch' : 'parry';
    outcome = !improvedDefense && save === 'parry' && inside({x, y}) && gap > .76 && power > .74 ? 'goal' : 'saved';
    break;
  }
  if (!save && frame(impact)) {
    post = true;
    outcome = inside(impact) && power > .57 ? 'goal' : 'post';
  }
  const path = Array.from({length: 13}, (_, i) => point(contact * i / 12));
  if (save === 'parry' || post || outcome === 'goal') {
    path.push({
      x: outcome === 'goal' ? clamp(x + (50 - x) * .065, left + .5, right - .5)
        : clamp(impact.x + (impact.x < 50 ? 9 : -9), 3, 97),
      y: outcome === 'goal' ? clamp(y - 1.4, top + .5, bottom - .5) : clamp(impact.y + 12, 3, 90),
    });
  }
  return {
    ball: {x: path.at(-1).x, y: path.at(-1).y, flight, power, spin, path, contact},
    keeper: {...keeper, delay, path: Array.from({length: 13}, (_, i) => keeperPoint(flight * i / 12))},
    outcome, impact, post, save,
  };
}
