import { aimPoint, clamp, goalFrame, simulateKick } from './penalty-physics.js';

export const CHALLENGE_KICKS = 5;
export const challengeSkill = { potencia: 84, precisao: 86, curva: 82, frieza: 85 };
const keeperSkill = { reflexo: 96, impulsao: 95, posicionamento: 96 };

export function challengeKick(shot, previous, random) {
  const target = aimPoint(shot);
  const reading = random() < .72 + Math.abs(previous) * .10;
  const predicted = reading
    ? (target.x - 50) / 26 + shot.spin * .19 + (random() - .5) * .66
    : previous * .75 + (random() - .5) * 1.55;
  const dive = {
    x: clamp(predicted * 1.28, -1, 1),
    y: clamp(shot.y * .8 + (random() - .5) * .75, -1, 1),
    power: .88 + random() * .12,
  };
  const replay = simulateKick(shot, dive, challengeSkill, keeperSkill, 0, random, true);
  const { x, y } = replay.impact;
  const { left, right, top, bottom } = goalFrame;
  const margin = Math.min(x - left, right - x, y - top, bottom - y);
  const quality = clamp(1 - margin / 10, 0, 1) * .7 + shot.power * .3;
  const points = replay.outcome === 'goal' ? 100 + Math.round(40 * quality)
    : replay.outcome === 'saved' && margin >= 0 ? 15 + Math.round(15 * quality)
    : replay.outcome === 'post' ? 10 : 0;
  return { replay, points };
}

export function challengeTopTen(entries) {
  return entries.sort((a, b) => b.points - a.points || a.date - b.date ||
    (a.uid < b.uid ? -1 : Number(a.uid !== b.uid))).slice(0, 10);
}
