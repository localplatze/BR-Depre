import * as THREE from 'three';
import { goalFrame, clamp } from '../penalty-physics.js';
import { createAvatar, loadBlenderAvatar } from './preview.js';

const FIELD = 0;
const BALL_RADIUS = .115;
const START = { x: 50, y: 86 };
const readyKeeper = { x: 50, y: 54 };
const postColor = 0xe5f2ee;
const mix = THREE.MathUtils.lerp;

function sample(path, progress) {
  const cursor = clamp(progress, 0, 1) * (path.length - 1);
  const index = Math.floor(cursor);
  const a = path[index], b = path[Math.min(index + 1, path.length - 1)];
  return { x: mix(a.x, b.x, cursor - index), y: mix(a.y, b.y, cursor - index) };
}

export function shootoutReplayFrame(replay, time, runUp) {
  const shot = replay.ball;
  const flight = shot.flight * 1000;
  const contactFraction = shot.contact ?? 1;
  const elapsed = time - runUp;
  const contact = flight * contactFraction;
  const points = shot.path ?? [START, shot];
  const hasRebound = points.length > 13;
  const progress = clamp(elapsed / contact, 0, 1);
  const rebound = hasRebound ? clamp((elapsed - contact) / 180, 0, 1) : 0;
  const impact = sample(hasRebound ? points.slice(0, -1) : points, progress);
  const target = points.at(-1);
  const keeper = replay.keeper ?? readyKeeper;
  const dive = (keeper.delay ?? 0) * 1000;
  return {
    shot,
    elapsed,
    contact,
    rebound,
    ball: { x: mix(impact.x, target.x, rebound), y: mix(impact.y, target.y, rebound) },
    depth: progress * contactFraction + (1 - contactFraction) * rebound,
    keeper: sample(keeper.path ?? [readyKeeper, keeper], elapsed / flight),
    direction: keeper.x < 50 ? -1 : 1,
    diveTime: elapsed < flight
      ? .3667 * clamp((elapsed - dive) / Math.max(1, Math.min(contact, flight) - dive), 0, 1)
      : .3667 + .2333 * clamp((elapsed - flight) / 380, 0, 1),
    kickTime: time < runUp ? .30 * clamp(time / runUp, 0, 1) : .30 + .30 * clamp(elapsed / 300, 0, 1),
  };
}

function makeStadium(scene) {
  const pitch = new THREE.Group();
  scene.add(pitch);
  const grass = [0x326b43, 0x39784a].map(color => new THREE.MeshStandardMaterial({ color, roughness: 1 }));
  const turf = new THREE.PlaneGeometry(180, 8);
  for (let i = 0; i < 15; i++) {
    const stripe = new THREE.Mesh(turf, grass[i % 2]);
    stripe.rotation.x = -Math.PI / 2;
    stripe.position.z = 8 - 8 * i;
    pitch.add(stripe);
  }
  const white = new THREE.MeshStandardMaterial({ color: postColor, roughness: .38 });
  const spotMarker = new THREE.Mesh(new THREE.CircleGeometry(.09, 18), white);
  spotMarker.rotation.x = -Math.PI / 2;
  const lineGeometry = new THREE.BoxGeometry(1, .012, .065);
  const areaMark = new THREE.Mesh(lineGeometry, white);
  const boxSides = [-1, 1].map(() => new THREE.Mesh(lineGeometry, white));
  const rails = new THREE.Group();
  scene.add(rails);
  const railGeometry = new THREE.CylinderGeometry(1, 1, 1, 10);
  const shafts = Array.from({ length: 8 }, () => {
    const mesh = new THREE.Mesh(railGeometry, white);
    rails.add(mesh);
    return mesh;
  });
  const up = new THREE.Vector3(0, 1, 0);
  const netGeometry = new THREE.BufferGeometry();
  const netMaterial = new THREE.LineBasicMaterial({ color: 0xe1f0ec, transparent: true, opacity: .5 });
  const net = new THREE.LineSegments(netGeometry, netMaterial);
  net.frustumCulled = false;
  rails.add(net);
  let meshPoints = [];
  let positions;
  let netMoving = false;

  function line(a, b) {
    for (let i = 0; i < 4; i++) {
      meshPoints.push(a.clone().lerp(b, i / 4), a.clone().lerp(b, (i + 1) / 4));
    }
  }

  function panel(a, b, c, d, columns, rows) {
    for (let i = 0; i <= columns; i++) line(a.clone().lerp(b, i / columns), d.clone().lerp(c, i / columns));
    for (let i = 0; i <= rows; i++) line(a.clone().lerp(d, i / rows), b.clone().lerp(c, i / rows));
  }

  function meshWave(impact, seconds = 0) {
    if (!positions) return;
    if (!impact && !netMoving) return;
    netMoving = Boolean(impact);
    meshPoints.forEach((point, i) => {
      const distance = impact ? Math.hypot(point.x - impact.x, point.y - impact.y) : 0;
      const ripple = impact ? Math.sin(24 * seconds - 3 * distance) * .43 * Math.exp(-4 * seconds - distance) : 0;
      positions.setXYZ(i, point.x, point.y, point.z - ripple);
    });
    positions.needsUpdate = true;
  }

  return {
    fit(corners, spot) {
      const [bl, br, tl, tr] = corners;
      const back = point => point.clone().add(new THREE.Vector3(0, 0, -1.8));
      const [backBL, backBR, backTL, backTR] = corners.map(back);
      const segments = [[bl, tl], [br, tr], [tl, tr], [backBL, backTL], [backBR, backTR], [backTL, backTR], [tl, backTL], [tr, backTR]];
      segments.forEach(([a, b], i) => {
        const vector = b.clone().sub(a);
        shafts[i].position.copy(a).lerp(b, .5);
        shafts[i].quaternion.setFromUnitVectors(up, vector.clone().normalize());
        shafts[i].scale.set(i < 3 ? .06 : .025, vector.length(), i < 3 ? .06 : .025);
      });
      meshPoints = [];
      panel(backTL, backTR, backBR, backBL, 24, 13);
      panel(tl, backTL, backBL, bl, 6, 13);
      panel(backTR, tr, br, backBR, 6, 13);
      panel(tl, tr, backTR, backTL, 24, 6);
      positions = new THREE.BufferAttribute(new Float32Array(meshPoints.length * 3), 3);
      netGeometry.setAttribute('position', positions);
      netMoving = true;
      meshWave();
      if (!spotMarker.parent) pitch.add(spotMarker);
      spotMarker.position.set(spot.x, .013, spot.z);
      const half = Math.abs(br.x - bl.x) * .68;
      areaMark.scale.set(half * 2, 1, 1);
      areaMark.position.z = bl.z + 2.5;
      if (!areaMark.parent) pitch.add(areaMark);
      boxSides.forEach((side, index) => {
        side.rotation.y = Math.PI / 2;
        side.scale.x = 2.5;
        side.position.set(index === 0 ? -half : half, .006, bl.z + 1.25);
        if (!side.parent) pitch.add(side);
      });
    },
    meshWave,
  };

}

function makeBall(scene) {
  const ball = new THREE.Group();
  scene.add(ball);
  const shell = new THREE.MeshStandardMaterial({ color: 0xf6f3df, roughness: .62 });
  ball.add(new THREE.Mesh(new THREE.SphereGeometry(BALL_RADIUS, 24, 16), shell));
  const patch = new THREE.CircleGeometry(BALL_RADIUS * .29, 5);
  const dark = new THREE.MeshStandardMaterial({ color: 0x172335, side: THREE.DoubleSide });
  const axis = new THREE.Vector3(0, 0, 1);
  const pattern = new THREE.IcosahedronGeometry(1);
  const vertices = pattern.getAttribute('position');
  const seen = new Set();
  for (let i = 0; i < vertices.count; i++) {
    const normal = new THREE.Vector3().fromBufferAttribute(vertices, i).normalize();
    const key = normal.toArray().map(value => value.toFixed(3)).join(',');
    if (seen.has(key)) continue;
    seen.add(key);
    const panel = new THREE.Mesh(patch, dark);
    panel.position.copy(normal).multiplyScalar(BALL_RADIUS * .962);
    panel.quaternion.setFromUnitVectors(axis, normal);
    ball.add(panel);
  }
  pattern.dispose();
  return { ball, shell, dark };
}

export async function attachShootoutScene(stage) {
  const asset = await loadBlenderAvatar();
  if (!stage.isConnected) return;
  if (!['Kick', 'DiveLeft', 'DiveRight'].every(name => asset.clips[name])) {
    throw new Error('Missing Blender animation clips');
  }
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const canvas = document.createElement('canvas');
  canvas.className = 'penalty-scene-3d';
  canvas.setAttribute('aria-hidden', 'true');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setClearColor(0, 0);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(37, 1, .1, 180);
  camera.position.set(0, 3.2, 9);
  camera.lookAt(0, 1.8, -4);
  camera.updateMatrixWorld();
  scene.add(new THREE.HemisphereLight(0xf3f8ff, 0x789e63, 1.55));
  const key = new THREE.DirectionalLight(0xffedcb, 2.0);
  key.position.set(-5, 7, 5);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0x8bc6ff, 1.6);
  rim.position.set(4, 5, -11);
  scene.add(rim);
  const stadium = makeStadium(scene);
  const { ball, shell, dark } = makeBall(scene);
  const shadow = new THREE.Mesh(new THREE.CircleGeometry(.24, 20),
    new THREE.MeshBasicMaterial({ color: 0x0b2415, transparent: true, opacity: .36, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2;
  scene.add(shadow);
  stage.prepend(canvas);
  const actors = new Map();
  const contactPoint = new THREE.Vector3();
  const handPoint = new THREE.Vector3();
  const bootPoint = new THREE.Vector3();
  let start;
  let goalDepth;
  let frame;
  let ballStyle;

  function ray(point) {
    return new THREE.Vector3(point.x / 50 - 1, 1 - point.y / 50, .5)
      .unproject(camera).sub(camera.position);
  }

  function atDepth(point, z) {
    const vector = ray(point);
    return vector.multiplyScalar((z - camera.position.z) / vector.z).add(camera.position);
  }

  function ground(point, height = FIELD) {
    const vector = ray(point);
    return vector.multiplyScalar((height - camera.position.y) / vector.y).add(camera.position);
  }

  function pose(actor, name, seconds) {
    if (!actor || !actor.actions[name]) return;
    const action = actor.actions[name];
    if (actor.active !== action) {
      actor.active?.stop();
      actor.active = action;
      action.reset().play();
      action.paused = true;
    }
    action.time = Math.min(seconds, action.getClip().duration);
    actor.mixer.update(0);
  }

  function update(role, player, team) {
    const config = player?.avatarConfig;
    const previous = actors.get(role);
    if (previous && previous.team === team && previous.config === config) return;
    const signature = JSON.stringify([team, config]);
    if (previous?.signature === signature) {
      previous.config = config;
      return;
    }
    if (previous) remove(previous);
    const colors = { JERSEY: team === 'red' ? '#B63440' : '#126AC2', TRIM: '#E8F3FC', ...config?.colors };
    const avatar = createAvatar({ ...config, parts: config?.parts ?? [], colors }, asset);
    avatar.root.rotation.y = role === 'kicker' ? Math.PI : 0;
    scene.add(avatar.root);
    const mixer = new THREE.AnimationMixer(avatar.root);
    const actions = Object.fromEntries(Object.entries(asset.clips).map(([name, clip]) => [name, mixer.clipAction(clip)]));
    const actor = { ...avatar, mixer, actions, team, config, signature };
    actors.set(role, actor);
    if (role === 'kicker') {
      pose(actor, 'Kick', .30);
      actor.joints.bootR.localToWorld(bootPoint.set(0, .015, .115));
      actor.strikeOffset = bootPoint.clone().multiplyScalar(-1);
    }
    draw();
  }

  function remove(actor) {
    actor.mixer.stopAllAction();
    actor.mixer.uncacheRoot(actor.root);
    scene.remove(actor.root);
    actor.dispose();
  }

  function draw() {
    if (!start || disposed) return;
    const style = stage.closest('.game')?.dataset.ballModel ?? 'classic';
    if (style !== ballStyle) {
      ballStyle = style;
      shell.color.setHex(style === 'aurora' ? 0x8fe9ee : style === 'velocity' ? 0xffdf78 : 0xf6f3df);
      dark.color.setHex(style === 'aurora' ? 0x423a9b : style === 'velocity' ? 0xbd4124 : 0x172335);
    }
    const { replay, time, runUp } = frame ?? {};
    const motion = replay ? shootoutReplayFrame(replay, time, runUp) : null;
    const moving = !reduced && motion;
    const kicker = actors.get('kicker');
    const keeper = actors.get('keeper');
    const direction = motion?.direction ?? 1;
    const kickProgress = moving ? clamp(time / runUp, 0, 1) : 0;
    if (kicker) {
      pose(kicker, 'Kick', moving ? motion.kickTime : 0);
      const step = start.clone().add(new THREE.Vector3(-.68, -BALL_RADIUS, .74));
      const strike = start.clone().add(kicker.strikeOffset);
      strike.y = clamp(strike.y, 0, .24);
      kicker.root.position.copy(step).lerp(strike, kickProgress);
    }
    const keeperClip = direction < 0 ? 'DiveLeft' : 'DiveRight';
    if (keeper) {
      pose(keeper, keeperClip, moving ? motion.diveTime : 0);
      const point = motion?.keeper ?? readyKeeper;
      keeper.root.position.copy(atDepth({ x: point.x, y: goalFrame.bottom }, goalDepth + .6));
      keeper.root.position.y = Math.max(0, (54 - point.y) * .057);
      keeper.root.rotation.z = moving ? direction * -Math.sin(motion.diveTime / .6 * Math.PI) * .87 : 0;
    }
    const bounce = motion ? motion.rebound * (replay.outcome === 'goal' ? -.85 : .68) : 0;
    const depth = motion ? mix(start.z, goalDepth, motion.depth) + bounce : start.z;
    ball.position.copy(motion ? atDepth(motion.ball, depth) : start);
    ball.position.y = Math.max(BALL_RADIUS, ball.position.y);
    if (moving && replay.save && keeper) {
      const delta = motion.elapsed - motion.contact;
      const glove = direction < 0 ? keeper.joints.handL : keeper.joints.handR;
      glove.getWorldPosition(handPoint);
      const grip = clamp(1 - Math.abs(delta) / 90, 0, 1);
      const correction = contactPoint.copy(ball.position).sub(handPoint).clampLength(0, .9);
      keeper.root.position.addScaledVector(correction, grip);
      if (replay.save === 'catch' && delta >= 0) {
        glove.getWorldPosition(handPoint);
        ball.position.lerp(handPoint, clamp(delta / 90, 0, 1));
      }
    }
    ball.rotation.set(moving ? motion.elapsed * -.012 : 0, moving ? motion.elapsed * .005 : 0, 0);
    shadow.position.set(ball.position.x, .018, ball.position.z);
    shadow.material.opacity = .38 / (1 + Math.max(0, ball.position.y) * .8);
    if (moving && replay.outcome === 'goal' && motion.rebound === 1) {
      stadium.meshWave(ball.position, Math.max(0, (motion.elapsed - motion.contact - 180) / 1000));
    } else stadium.meshWave();
    renderer.render(scene, camera);
  }

  function fit() {
    const { clientWidth: width, clientHeight: height } = stage;
    if (!width || !height) return;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setSize(width, height, false);
    start = ground(START, BALL_RADIUS);
    const { left, right, top, bottom } = goalFrame;
    goalDepth = ground({ x: 50, y: bottom }).z;
    stadium.fit([{ x: left, y: bottom }, { x: right, y: bottom },
      { x: left, y: top }, { x: right, y: top }].map(point => atDepth(point, goalDepth)), start);
    draw();
  }

  const observer = new ResizeObserver(fit);
  const ballPicker = stage.closest('.game')?.querySelector('#penaltyBallModel');
  const refresh = () => queueMicrotask(draw);
  let disposed = false;
  function dispose() {
    if (disposed) return;
    disposed = true;
    observer.disconnect();
    ballPicker?.removeEventListener('change', refresh);
    actors.forEach(remove);
    actors.clear();
    const resources = new Set();
    scene.traverse(node => {
      if (node.geometry) resources.add(node.geometry);
      if (node.material) resources.add(node.material);
    });
    resources.forEach(resource => resource.dispose());
    renderer.dispose();
    if (!renderer.getContext().isContextLost()) renderer.forceContextLoss();
    canvas.remove();
    stage.classList.remove('has-shootout-3d');
  }
  canvas.addEventListener('webglcontextlost', dispose, { once: true });
  try {
    fit();
    observer.observe(stage);
    ballPicker?.addEventListener('change', refresh);
    stage.classList.add('has-shootout-3d');
  } catch (error) {
    dispose();
    throw error;
  }
  return {
    update(role, player, team) { if (!disposed) update(role, player, team); },
    rest() { if (!disposed) { frame = undefined; draw(); } },
    replay(time, runUp, replay) {
      if (disposed) return;
      frame = { time: reduced ? runUp + replay.ball.flight * 1000 + 180 : time, runUp, replay };
      draw();
    },
    dispose,
  };
}
