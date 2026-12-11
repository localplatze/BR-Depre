import * as THREE from 'three';
import { GLTFLoader } from 'https://cdn.jsdelivr.net/npm/three@0.180.0/examples/jsm/loaders/GLTFLoader.js';
import { avatarModel } from './model.js';

const assetUrl = new URL('./avatar-test.glb', import.meta.url);
let blenderGeometry;

export function loadBlenderAvatar() {
  blenderGeometry ??= new GLTFLoader().loadAsync(assetUrl.href).then(({ scene, animations }) => {
    const head = scene.getObjectByName('head-mesh');
    const glasses = scene.getObjectByName('glassesL-mesh');
    if (!head?.isMesh || !glasses?.isMesh) throw new Error('Avatar GLB is missing its mesh templates');
    const templates = {
      sphere: head.geometry.clone(),
      ring: glasses.geometry.clone().applyQuaternion(glasses.quaternion),
      clips: Object.fromEntries(animations.map(clip => [clip.name, clip])),
    };
    const geometries = new Set();
    const materials = new Set();
    scene.traverse(node => {
      if (node.isMesh) {
        geometries.add(node.geometry);
        materials.add(node.material);
      }
    });
    geometries.forEach(geometry => geometry.dispose());
    materials.forEach(material => material.dispose());
    return templates;
  }).catch(error => {
    blenderGeometry = undefined;
    throw error;
  });
  return blenderGeometry;
}

export function createAvatar(config, geometry) {
  const { nodes, colors } = avatarModel(config);
  const materials = Object.fromEntries(Object.entries(colors).map(([key, value]) =>
    [key, new THREE.MeshStandardMaterial({ color: value, roughness: .78 })]));
  const root = new THREE.Group();
  const joints = {};
  for (const node of nodes) {
    const pivot = new THREE.Group();
    pivot.name = node.name;
    pivot.position.set(...node.position);
    pivot.rotation.z = node.rotation;
    (joints[node.parent] || root).add(pivot);
    joints[node.name] = pivot;
    if (!node.size) continue;
    const mesh = new THREE.Mesh(geometry[node.shape], materials[node.material]);
    mesh.scale.set(...node.size);
    pivot.add(mesh);
  }
  return {
    root, joints,
    dispose() {
      for (const material of Object.values(materials)) material.dispose();
    },
  };
}

export function mountAvatar(canvas, config, geometry, angle = .35) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(33, 1, .1, 20);
  camera.position.set(0, 1.21, 4.7);
  camera.lookAt(0, 1.1, 0);
  scene.add(new THREE.HemisphereLight('#EFF6FF', '#475473', 2.1));
  const key = new THREE.DirectionalLight('#FFF0DF', 2.8);
  key.position.set(2, 4, 3);
  scene.add(key);
  const rim = new THREE.DirectionalLight('#71ADFF', 2);
  rim.position.set(-2, 2, -2);
  scene.add(rim);
  let avatar;
  function setConfig(nextConfig) {
    const nextAvatar = createAvatar(nextConfig, geometry);
    nextAvatar.root.rotation.y = avatar?.root.rotation.y ?? angle;
    if (avatar) {
      scene.remove(avatar.root);
      avatar.dispose();
    }
    avatar = nextAvatar;
    scene.add(avatar.root);
  }
  setConfig(config);
  const draw = () => renderer.render(scene, camera);
  const fit = () => {
    const { clientWidth: width, clientHeight: height } = canvas;
    if (!width || !height) return;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    draw();
  };
  const resize = new ResizeObserver(fit);
  resize.observe(canvas);
  fit();
  return {
    draw,
    setConfig,
    get avatar() { return avatar; },
    dispose() {
      resize.disconnect();
      avatar.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}

export async function mountAvatarPreview(canvas, config, turnButton) {
  const geometry = await loadBlenderAvatar();
  if (!canvas.isConnected) return;
  const view = mountAvatar(canvas, config, geometry);
  const turn = () => {
    view.avatar.root.rotation.y += Math.PI / 2;
    view.draw();
  };
  turnButton.addEventListener('click', turn);
  return () => {
    turnButton.removeEventListener('click', turn);
    view.dispose();
  };
}
