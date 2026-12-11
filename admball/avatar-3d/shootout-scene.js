import * as THREE from 'three';
import { goalFrame, clamp } from '../penalty-physics.js';
import { createAvatar, loadBlenderAvatar } from './preview.js';

const BALL_RADIUS = .115;
const START = { x: 50, y: 86 };
const readyKeeper = { x: 50, y: 54 };
export const pitchDimensions = { goalWidth: 7.32, goalHeight: 2.44, penaltyDistance: 11, postRadius: .06 };
const postColor = 0xf1f3ed;
const mix = THREE.MathUtils.lerp;
const goalSpan = goalFrame.bottom - goalFrame.top;
const goalLateral = x => (x - 50) * pitchDimensions.goalWidth / (goalFrame.right - goalFrame.left);
const goalHeight = y => (goalFrame.bottom - y) * pitchDimensions.goalHeight / goalSpan;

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
  const turfCanvas = document.createElement('canvas');
  turfCanvas.width = turfCanvas.height = 128;
  const brush = turfCanvas.getContext('2d');
  const pixels = brush.createImageData(128, 128);
  let seed = 7741;
  const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  for (let i = 0; i < pixels.data.length; i += 4) {
    const grain = 194 + Math.floor(random() * 62);
    pixels.data.set([grain, grain, grain, 255], i);
  }
  brush.putImageData(pixels, 0, 0);
  const turfMap = new THREE.CanvasTexture(turfCanvas);
  turfMap.colorSpace = THREE.SRGBColorSpace;
  turfMap.wrapS = turfMap.wrapT = THREE.RepeatWrapping;
  turfMap.repeat.set(64, 3);
  const grass = [0x367643, 0x45864a].map(color => new THREE.MeshStandardMaterial({ map: turfMap, color, roughness: 1 }));
  const turf = new THREE.PlaneGeometry(180, 8);
  for (let i = 0; i < 15; i++) {
    const stripe = new THREE.Mesh(turf, grass[i % 2]);
    stripe.rotation.x = -Math.PI / 2;
    stripe.position.z = 16 - 8 * i;
    pitch.add(stripe);
  }
  const white = new THREE.MeshStandardMaterial({ color: postColor, metalness: .12, roughness: .32 });
  const spotMarker = new THREE.Mesh(new THREE.CircleGeometry(.09, 18), white);
  spotMarker.rotation.x = -Math.PI / 2;
  const lineGeometry = new THREE.BoxGeometry(1, .012, .065);
  const areaMark = new THREE.Mesh(lineGeometry, white);
  const boxSides = [-1, 1].map(() => new THREE.Mesh(lineGeometry, white));
  const rails = new THREE.Group();
  scene.add(rails);
  const railGeometry = new THREE.CylinderGeometry(1, 1, 1, 18);
  const shafts = Array.from({ length: 8 }, () => {
    const mesh = new THREE.Mesh(railGeometry, white);
    rails.add(mesh);
    return mesh;
  });
  const up = new THREE.Vector3(0, 1, 0);
  const netGeometry = new THREE.BufferGeometry();
  const netMaterial = new THREE.LineBasicMaterial({ color: 0xe9ede0, transparent: true, opacity: .44 });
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
      const back = point => point.clone().add(new THREE.Vector3(0, 0, point.y > 1 ? -1.01 : -1.8));
      const [backBL, backBR, backTL, backTR] = corners.map(back);
      const segments = [[bl, tl], [br, tr], [tl, tr], [backBL, backTL], [backBR, backTR], [backTL, backTR], [tl, backTL], [tr, backTR]];
      segments.forEach(([a, b], i) => {
        const vector = b.clone().sub(a);
        shafts[i].position.copy(a).lerp(b, .5);
        shafts[i].quaternion.setFromUnitVectors(up, vector.clone().normalize());
        const radius = i < 3 ? pitchDimensions.postRadius : .022;
        shafts[i].scale.set(radius, vector.length(), radius);
      });
      meshPoints = [];
      panel(backTL, backTR, backBR, backBL, 32, 13);
      panel(tl, backTL, backBL, bl, 8, 13);
      panel(backTR, tr, br, backBR, 8, 13);
      panel(tl, tr, backTR, backTL, 32, 6);
      positions = new THREE.BufferAttribute(new Float32Array(meshPoints.length * 3), 3);
      netGeometry.setAttribute('position', positions);
      netMoving = true;
      meshWave();
      if (!spotMarker.parent) pitch.add(spotMarker);
      spotMarker.position.set(spot.x, .013, spot.z);
      const half = pitchDimensions.goalWidth / 2 + 5.5;
      areaMark.scale.set(half * 2, 1, 1);
      areaMark.position.set(0, .006, 5.5);
      if (!areaMark.parent) pitch.add(areaMark);
      boxSides.forEach((side, index) => {
        side.rotation.y = Math.PI / 2;
        side.scale.x = 5.5;
        side.position.set(index === 0 ? -half : half, .006, 2.75);
        if (!side.parent) pitch.add(side);
      });
    },
    meshWave,
  };

}

function makeStands(scene) {
  const rows = 9, seats = 110;
  const shirt = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0),
    new THREE.MeshLambertMaterial({ color: 0xffffff }), rows * seats);
  const heads = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0),
    new THREE.MeshLambertMaterial({ color: 0xffffff }), rows * seats);
  const colors = [0x416d9f, 0xc15447, 0xe2cfb2, 0x667774, 0x232c3c, 0xd2a750];
  const skin = [0x6f4831, 0xa66c4c, 0xd99b75, 0x4c342b, 0xe6bba1];
  const dummy = new THREE.Object3D();
  const shade = new THREE.Color();
  const steps = new THREE.BoxGeometry(68, .22, .78);
  const concrete = new THREE.MeshLambertMaterial({ color: 0x384556 });
  for (let row = 0; row < rows; row++) {
    const y = .63 + row * .32;
    const z = -7.2 - row * .73;
    const terrace = new THREE.Mesh(steps, concrete);
    terrace.position.set(0, y - .17, z);
    scene.add(terrace);
    for (let column = 0; column < seats; column++) {
      const i = row * seats + column;
      const variation = (Math.imul(i + 83, 2654435761) >>> 0) / 4294967296;
      dummy.position.set((column - (seats - 1) / 2) * .58 + (row % 2) * .27, y + variation * .23, z);
      dummy.scale.set(.23, .32, .18);
      dummy.updateMatrix();
      shirt.setMatrixAt(i, dummy.matrix);
      shirt.setColorAt(i, shade.setHex(colors[Math.floor(variation * colors.length)]));
      dummy.position.y += .35;
      dummy.scale.set(.12, .15, .12);
      dummy.updateMatrix();
      heads.setMatrixAt(i, dummy.matrix);
      heads.setColorAt(i, shade.setHex(skin[(column + row * 3) % skin.length]));
    }
  }
  const barrier = new THREE.Mesh(new THREE.BoxGeometry(68, .64, .25),
    new THREE.MeshStandardMaterial({ color: 0x243b52, roughness: .68 }));
  barrier.position.set(0, .33, -6.4);
  scene.add(barrier, shirt, heads);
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
  const camera = new THREE.PerspectiveCamera(32, 1, .1, 180);
  camera.position.set(0, 2.35, 18.8);
  camera.lookAt(0, .19, 0);
  camera.updateMatrixWorld();
  scene.add(new THREE.HemisphereLight(0xf3f8ff, 0x789e63, 1.55));
  const key = new THREE.DirectionalLight(0xffedcb, 2.0);
  key.position.set(-5, 7, 5);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0x8bc6ff, 1.6);
  rim.position.set(4, 5, -11);
  scene.add(rim);
  const stadium = makeStadium(scene);
  makeStands(scene);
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
  const start = new THREE.Vector3(0, BALL_RADIUS, pitchDimensions.penaltyDistance);
  const groundDisc = new THREE.CircleGeometry(1, 24);
  const shadowMaterial = new THREE.MeshBasicMaterial({ color: 0x0d2b18, transparent: true, opacity: .27, depthWrite: false });
  const shadows = ['kicker', 'keeper'].map(() => {
    const decal = new THREE.Mesh(groundDisc, shadowMaterial);
    decal.rotation.x = -Math.PI / 2;
    decal.scale.set(.43, .28, 1);
    scene.add(decal);
    return decal;
  });
  let frame;
  let ballStyle;

  function aimProjection(point) {
    if (disposed) return null;
    const projection = new THREE.Vector3(goalLateral(point.x), goalHeight(point.y), 0).project(camera);
    return { x: (projection.x + 1) * 50, y: (1 - projection.y) * 50 };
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
    const number = config?.jerseyNumber || player?.number || (role === 'keeper' ? '1' : '9');
    const previous = actors.get(role);
    if (previous && previous.team === team && previous.config === config && previous.number === number) return;
    const signature = JSON.stringify([team, config, number]);
    if (previous?.signature === signature) {
      previous.config = config;
      return;
    }
    if (previous) remove(previous);
    const colors = { JERSEY: team === 'red' ? '#B63440' : '#126AC2', TRIM: '#E8F3FC', ...config?.colors };
    const avatar = createAvatar({ ...config, parts: config?.parts ?? [], colors, jerseyNumber: number }, asset, role);
    avatar.root.rotation.y = role === 'kicker' ? Math.PI : 0;
    avatar.root.scale.setScalar(role === 'keeper' ? 1.04 : .98);
    scene.add(avatar.root);
    const mixer = new THREE.AnimationMixer(avatar.root);
    const actions = Object.fromEntries(Object.entries(asset.clips).map(([name, clip]) => [name, mixer.clipAction(clip)]));
    const actor = { ...avatar, mixer, actions, team, config, signature, number };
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
    if (disposed) return;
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
      const step = start.clone().add(new THREE.Vector3(-.96, -BALL_RADIUS, 1.22));
      const strike = start.clone().add(kicker.strikeOffset);
      strike.y = clamp(strike.y, 0, .24);
      const approach = kickProgress * kickProgress * (3 - 2 * kickProgress);
      kicker.root.position.copy(step).lerp(strike, approach);
      kicker.root.position.y += Math.sin(kickProgress * Math.PI * 2) ** 2 * .055;
      kicker.root.rotation.y = Math.PI + .35 * (1 - approach);
    }
    const keeperClip = direction < 0 ? 'DiveLeft' : 'DiveRight';
    if (keeper) {
      pose(keeper, keeperClip, moving ? motion.diveTime : 0);
      const point = motion?.keeper ?? readyKeeper;
      const lift = Math.max(0, goalHeight(point.y) - goalHeight(readyKeeper.y));
      keeper.root.position.set(goalLateral(point.x), lift, .38);
      keeper.root.rotation.z = moving ? direction * -Math.sin(motion.diveTime / .6 * Math.PI) * .87 : 0;
    }
    if (motion) {
      const reboundDepth = replay.outcome === 'goal' ? -.85 : .68;
      const baseline = mix(START.y, goalFrame.bottom, motion.depth);
      const height = (baseline - motion.ball.y) * pitchDimensions.goalHeight / goalSpan;
      ball.position.set(goalLateral(motion.ball.x), Math.max(BALL_RADIUS, height + BALL_RADIUS * (1 - motion.depth)),
        mix(start.z, 0, motion.depth) + motion.rebound * reboundDepth);
    } else ball.position.copy(start);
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
    [kicker, keeper].forEach((actor, index) => {
      shadows[index].visible = Boolean(actor);
      if (actor) shadows[index].position.set(actor.root.position.x, .022, actor.root.position.z);
    });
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
    stage.repaintPenaltyAim?.();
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
      if (node.material) {
        resources.add(node.material);
        if (node.material.map) resources.add(node.material.map);
      }
    });
    resources.forEach(resource => resource.dispose());
    renderer.dispose();
    if (!renderer.getContext().isContextLost()) renderer.forceContextLoss();
    canvas.remove();
    stage.classList.remove('has-shootout-3d');
    stage.repaintPenaltyAim?.();
  }
  canvas.addEventListener('webglcontextlost', dispose, { once: true });
  try {
    const half = pitchDimensions.goalWidth / 2 + pitchDimensions.postRadius;
    const top = pitchDimensions.goalHeight + pitchDimensions.postRadius;
    stadium.fit([[-half, 0], [half, 0], [-half, top], [half, top]]
      .map(([x, y]) => new THREE.Vector3(x, y, 0)), start);
    fit();
    observer.observe(stage);
    ballPicker?.addEventListener('change', refresh);
    stage.classList.add('has-shootout-3d');
  } catch (error) {
    dispose();
    throw error;
  }
  return {
    aimProjection,
    headProjection(role) {
      const actor = actors.get(role);
      if (disposed || !actor) return null;
      const head = actor.joints.head;
      const point = head
        ? head.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, .29, 0))
        : actor.root.localToWorld(new THREE.Vector3(0, 2, 0));
      point.project(camera);
      return { x: (point.x + 1) * 50, y: (1 - point.y) * 50 };
    },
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
