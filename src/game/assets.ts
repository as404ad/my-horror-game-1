import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';

// 3D models downloaded from the three.js examples repository (public/models).

const BASE = import.meta.env.BASE_URL;
const loader = new GLTFLoader();

export interface Assets {
  monster: GLTF | null;
  boombox: GLTF | null;
  robot: GLTF | null;
  chair: GLTF | null;
  lamp: GLTF | null;
}

function load(name: string): Promise<GLTF | null> {
  return loader.loadAsync(BASE + 'models/' + name).catch((e) => {
    console.warn('Model failed to load:', name, e);
    return null;
  });
}

export async function loadAssets(): Promise<Assets> {
  const [monster, boombox, robot, chair, lamp] = await Promise.all([
    load('Xbot.glb'),
    load('BoomBox.glb'),
    load('RobotExpressive.glb'),
    load('SheenChair.glb'),
    load('IridescenceLamp.glb'),
  ]);
  return { monster, boombox, robot, chair, lamp };
}

/** Scales an object so its largest dimension equals maxDim, and puts its base on y = 0 at the origin. */
export function fitToSize(obj: THREE.Object3D, maxDim: number): void {
  obj.updateMatrixWorld(true);
  const size = new THREE.Box3().setFromObject(obj).getSize(new THREE.Vector3());
  const m = Math.max(size.x, size.y, size.z) || 1;
  obj.scale.multiplyScalar(maxDim / m);
  obj.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(obj);
  const c = box.getCenter(new THREE.Vector3());
  obj.position.x -= c.x;
  obj.position.z -= c.z;
  obj.position.y -= box.min.y;
}

export function makeProp(gltf: GLTF | null, maxDim: number): THREE.Group | null {
  if (!gltf) return null;
  const holder = new THREE.Group();
  const obj = gltf.scene.clone(true);
  holder.add(obj);
  fitToSize(obj, maxDim);
  holder.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh) {
      m.castShadow = true;
      m.receiveShadow = true;
    }
  });
  return holder;
}

export interface MonsterRig {
  root: THREE.Group;
  mixer: THREE.AnimationMixer;
  actions: Record<string, THREE.AnimationAction>;
  light: THREE.PointLight;
  current: string;
}

/** A simple faceless mannequin figure, used only if the model file cannot be loaded. */
function makeFallbackFigure(): THREE.Object3D {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: 0xd9d4cc, roughness: 0.6 });
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.3, 1.1, 6, 12), mat);
  body.position.y = 1.2;
  g.add(body);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.28, 20, 16), mat);
  head.position.y = 2.1;
  g.add(head);
  for (const s of [-1, 1]) {
    const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.09, 1.3, 4, 8), mat);
    arm.position.set(s * 0.42, 1.25, 0.1);
    arm.rotation.x = -0.35;
    g.add(arm);
  }
  return g;
}

/** Creates a dark, glowing-eyed monster from the Xbot model (or the fallback figure). */
export function makeMonster(gltf: GLTF | null, height: number): MonsterRig {
  const root = new THREE.Group();
  const model: THREE.Object3D = gltf ? SkeletonUtils.clone(gltf.scene) : makeFallbackFigure();
  root.add(model);
  fitToSize(model, height);

  model.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    const toDark = (mt: THREE.Material): THREE.Material => {
      const m2 = mt.clone() as THREE.MeshPhysicalMaterial;
      if (m2.color) m2.color.multiply(new THREE.Color(0x55242a));
      else m2.color = new THREE.Color(0x33141a);
      m2.emissive = new THREE.Color(0x3a0509);
      m2.emissiveIntensity = 0.65;
      m2.roughness = 0.68;
      m2.metalness = Math.max(0.25, m2.metalness ?? 0.25);
      if (m2.clearcoat !== undefined) m2.clearcoat = 0.35;
      m2.envMapIntensity = 0.55;
      return m2;
    };
    mesh.material = Array.isArray(mesh.material) ? mesh.material.map(toDark) : toDark(mesh.material);
  });

  // Creepier proportions: bigger head, longer arms (bone scaling affects the skinned mesh).
  root.updateMatrixWorld(true);
  const bones: THREE.Object3D[] = [];
  model.traverse((o) => {
    if (o.type === 'Bone') bones.push(o);
  });
  const head = bones.find((b) => /head/i.test(b.name));
  try {
    if (head) head.scale.setScalar(1.32);
    bones.filter((b) => /forearm/i.test(b.name)).forEach((b) => b.scale.set(1.0, 1.3, 1.0));
  } catch {
    /* bone scaling is cosmetic */
  }
  root.updateMatrixWorld(true);
  const headPos = new THREE.Vector3(0, height * 0.9, 0);
  if (head) head.getWorldPosition(headPos);
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0xff2238, toneMapped: false });
  const eyeGeo = new THREE.SphereGeometry(0.035, 12, 8);
  for (const sx of [-0.06, 0.06]) {
    const e = new THREE.Mesh(eyeGeo, eyeMat);
    e.position.set(headPos.x + sx, headPos.y + 0.01, headPos.z + 0.11);
    root.add(e);
  }

  // faint glowing mouth below the eyes
  const mouth = new THREE.Mesh(
    new THREE.PlaneGeometry(0.16, 0.045),
    new THREE.MeshBasicMaterial({ color: 0xff4455, transparent: true, opacity: 0.85, toneMapped: false })
  );
  mouth.position.set(headPos.x, headPos.y - 0.09, headPos.z + 0.12);
  root.add(mouth);

  // tattered dark cloak hanging from the shoulders
  const cloak = new THREE.Mesh(
    new THREE.ConeGeometry(0.58, height * 0.78, 10, 1, true),
    new THREE.MeshPhysicalMaterial({ color: 0x220812, roughness: 0.92, sheen: 0.85, sheenColor: new THREE.Color(0x8a1f34), sheenRoughness: 0.65, side: THREE.DoubleSide })
  );
  cloak.position.set(0, height * 0.42, -0.08);
  cloak.castShadow = true;
  root.add(cloak);

  // jagged shoulder spikes
  for (const sx of [-0.24, 0.24]) {
    const spike = new THREE.Mesh(
      new THREE.ConeGeometry(0.05, 0.24, 6),
      new THREE.MeshStandardMaterial({ color: 0x0d0203, roughness: 0.9 })
    );
    spike.position.set(sx, height * 0.72, 0);
    spike.rotation.z = -sx * 1.4;
    spike.castShadow = true;
    root.add(spike);
  }

  const light = new THREE.PointLight(0xff2a2a, 0.7, 5, 2);
  light.position.set(0, height * 0.85, 0.35);
  root.add(light);

  const mixer = new THREE.AnimationMixer(model);
  const actions: Record<string, THREE.AnimationAction> = {};
  if (gltf) {
    for (const clip of gltf.animations) actions[clip.name] = mixer.clipAction(clip);
  }
  return { root, mixer, actions, light, current: '' };
}

export function playAnim(rig: MonsterRig, name: string): void {
  if (rig.current === name) return;
  const next = rig.actions[name];
  const prev = rig.actions[rig.current];
  rig.current = name;
  if (!next) return;
  next.reset().fadeIn(0.25).play();
  if (prev) prev.fadeOut(0.25);
}
