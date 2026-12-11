import { netMesh } from './penalty-stadium.js';
import { playMatchSound } from './match-audio.js';

const runUp = 310;

export function replayPenalty(stage, replay, elapsed, reveal) {
  const ball = stage.querySelector('.penalty-ball');
  const kicker = stage.querySelector('.penalty-kicker');
  const keeper = stage.querySelector('.penalty-keeper');
  const mesh = stage.querySelector('.penalty-mesh');
  const shadow = stage.querySelector('.penalty-ball-shadow');
  const impact = stage.querySelector('.penalty-impact');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const animations = [];
  let frame;
  stage.stopReplay = () => {
    animations.forEach(animation => animation.cancel());
    cancelAnimationFrame(frame);
    mesh.setAttribute('d', netMesh());
    delete stage.dataset.pose;
    delete stage.dataset.result;
    if (impact) delete impact.dataset.kind;
    stage.classList.remove('has-trail');
  };
  if (!replay.ball) { reveal(); return; }

  const shot = replay.ball;
  const path = shot.path ?? [{x: 50, y: 86}, shot];
  const flight = shot.flight * 1000;
  const contact = flight * (shot.contact ?? 1);
  const end = path.length > 13 ? 180 : 0;
  const impactAt = runUp + contact;
  const resultAt = impactAt + end;
  function markImpact(kind, point) {
    if (!impact || !point || reduced) return;
    const projected = stage.avatars?.aimProjection(point) ?? point;
    impact.style.left = projected.x + '%';
    impact.style.top = projected.y + '%';
    impact.dataset.kind = kind;
  }
  const animate = (element, keyframes, duration, delay = 0, seek = elapsed) => {
    if (reduced) {
      animations.push(element.animate([keyframes.at(-1), keyframes.at(-1)], {duration: 1, fill: 'both'}));
      return;
    }
    const animation = element.animate(keyframes, {duration, delay, fill: 'both'});
    animation.currentTime = seek;
    animations.push(animation);
  };
  animate(kicker, [
    {left:'45%', top:'90%'},
    {left:'46%', top:'88%', transform:'translate(-50%,-75%) rotate(9deg)', offset:.48},
    {left:'48%', top:'86%', transform:'translate(-50%,-75%) rotate(-17deg) scale(1.05,.94)'},
  ], runUp);
  const pose = (point, index, total) => ({
    left: point.x + '%', top: point.y + '%',
    transform: 'translate(-50%,-75%) rotate(' + (point.x - 50) * 2.9 * index / Math.max(1, total - 1) + 'deg)',
  });
  if (replay.keeper) animate(keeper, (replay.keeper.path ?? [{x:50,y:54}, replay.keeper]).map((point, i, points) => pose(point, i, points.length)), flight, runUp);
  const ballFrames = path.map((point, index) => {
    const progress = index / (path.length - 1);
    return {
      left: point.x + '%', top: point.y + '%',
      transform: 'translate(-50%,-50%) scale(' + (1 - progress * .58) + ') rotate('
        + progress * (280 + 680 * (shot.power ?? .65) + (shot.spin ?? 0) * 54) + 'deg)',
      offset: end && index < path.length - 1 ? index / 12 * contact / (contact + end) : progress,
    };
  });
  animate(ball, ballFrames, contact + end, runUp);
  animate(shadow, ballFrames.map(point => ({
    left: point.left, top: (87 - 29 * point.offset) + '%',
    transform: 'translate(-50%,-50%) scale(' + (1 - .6 * point.offset) + ')',
    offset: point.offset,
  })), contact + end, runUp);
  if (!reduced && shot.power >= .86) {
    stage.classList.add('has-trail');
    stage.querySelectorAll('.penalty-trail').forEach((ghost, index) => {
      animate(ghost, ballFrames, contact + end, runUp + 24 * (index + 1));
    });
  }

  const start = performance.now() - elapsed;
  let kicked = elapsed > runUp, contacted = elapsed > impactAt, resolved = false, meshTick = -1;
  function paint(now) {
    const time = now - start;
    if (!stage.isConnected) return;
    stage.avatars?.replay(time, runUp, replay);
    if (time >= runUp && !kicked) {
      kicked = true;
      playMatchSound('kick');
    }
    stage.dataset.pose = time < runUp ? 'run' : time < resultAt ? 'strike' : replay.outcome === 'goal' ? 'celebrate' : 'miss';
    if (time >= impactAt && !contacted) {
      contacted = true;
      if (replay.post || replay.outcome === 'post') {
        markImpact('post', replay.impact);
        playMatchSound('post');
        if (!reduced) animate(stage.querySelector('.penalty-art'), [
          {transform:'translateX(0)'}, {transform:'translateX(-1.5px)'},
          {transform:'translateX(1px)'}, {transform:'translateX(0)'},
        ], 140, 0, 0);
      }
      else if (replay.save) {
        markImpact('saved', replay.impact);
        playMatchSound('save');
      }
    }
    if (time >= resultAt && !resolved) {
      resolved = true;
      stage.classList.remove('has-trail');
      reveal();
      if (replay.outcome === 'goal' && elapsed <= resultAt) {
        playMatchSound('net');
        playMatchSound('goal');
      }
    }
    if (resolved && replay.outcome === 'goal' && !reduced) {
      const tick = Math.floor((time - resultAt) / 32);
      if (tick !== meshTick) {
        meshTick = tick;
        mesh.setAttribute('d', netMesh(path.at(-1), (time - resultAt) / 1000));
      }
    }
    if (time < resultAt + 720) frame = requestAnimationFrame(paint);
    else mesh.setAttribute('d', netMesh());
  }
  frame = requestAnimationFrame(paint);
}
