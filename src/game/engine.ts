import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { Controls } from './controls';
import type { AudioManager } from './audio';
import { QUALITY_PRESETS, type Settings } from './settings';
import * as L from './level';
import * as TX from './textures';
import { BASE_COLORS, buildPbrLibrary, pbrMaterial, type PbrLibrary } from './materials';
import { OcclusionCuller, type OcclusionStats } from './occlusion';
import { addContact, addDoorwayArches, addRoomArchitecture, makeChandelier, makeDollhouseMansion, makeGrandfatherClock, makeKitchenCabinet, makeMusicNotes } from './modeling';
import { loadAssets, makeMonster, makeProp, playAnim, type Assets, type MonsterRig } from './assets';
import { Hands } from './hands';

export type InteractKind = 'p1' | 'p2' | 'p3' | 'note' | 'exit';

export interface HudState {
  lives: number;
  score: number;
  battery: number;
  stamina: number;
  level: number;
  time: number;
  danger: number;
  fps: number;
  prompt: string;
  batteriesLeft: number;
  map: MapData;
  occlusion: OcclusionStats;
}

export interface MapData {
  px: number;
  pz: number;
  yaw: number;
  monsters: { x: number; z: number; chasing: boolean }[];
  batteries: { x: number; z: number }[];
}

export interface EngineEvents {
  onHud: (h: HudState) => void;
  onInteract: (k: InteractKind) => void;
  onMessage: (text: string) => void;
  onGameOver: () => void;
  onAutoDegrade?: (patch: Partial<Settings>) => void;
}

interface Agent {
  rig: MonsterRig;
  state: 'wander' | 'chase' | 'stunned';
  path: [number, number][];
  stun: number;
  cooldown: number;
  repath: number;
  lost: number;
  growl: number;
  yaw: number;
}

interface Battery {
  mesh: THREE.Group;
  x: number;
  z: number;
  taken: boolean;
}

interface CeilingLight {
  light: THREE.PointLight;
  shade: THREE.Mesh;
  phase: number;
  roomId: number;
  baseIntensity: number;
}

const PROMPTS: Record<InteractKind, string> = {
  p1: 'E · صندوق الألوان الموسيقي',
  p2: 'E · الخزنة السرية',
  p3: 'E · لوح الأرقام المتحرك',
  note: 'E · اقرأ الورقة',
  exit: 'E · الباب الذهبي',
};

// Post-processing: vignette, film grain and a red "scare" tint.
const VIGNETTE_SHADER = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uVignette: { value: 0.5 },
    uDamage: { value: 0 },
    uGrain: { value: 0.03 },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uVignette;
    uniform float uDamage;
    uniform float uGrain;
    varying vec2 vUv;
    float rnd(vec2 co) { return fract(sin(dot(co, vec2(12.9898, 78.233))) * 43758.5453); }
    void main() {
      vec4 col = texture2D(tDiffuse, vUv);
      vec2 d = vUv - 0.5;
      float v = smoothstep(0.9, 0.2, length(d) * (1.2 + uVignette));
      col.rgb *= mix(0.3, 1.0, v);
      col.rgb = mix(col.rgb, col.rgb * vec3(1.3, 0.5, 0.5) + vec3(0.07, 0.0, 0.0), uDamage * 0.75);
      float n = rnd(vUv * 1024.0 + fract(uTime * 13.0)) - 0.5;
      col.rgb += n * uGrain;
      gl_FragColor = col;
    }
  `,
};

function mesh(geo: THREE.BufferGeometry, mat: THREE.Material, cast = true): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = cast;
  m.receiveShadow = true;
  return m;
}

function box(w: number, h: number, d: number, mat: THREE.Material, cast = true): THREE.Mesh {
  return mesh(new THREE.BoxGeometry(w, h, d), mat, cast);
}

/** A small glossy rubber duck built from primitives (the downloadable one needs Draco decoding). */
function makeDuck(): THREE.Group {
  const g = new THREE.Group();
  const yellow = new THREE.MeshPhysicalMaterial({ color: 0xffd21f, roughness: 0.35, clearcoat: 0.6, clearcoatRoughness: 0.2 });
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.16, 24, 16), yellow);
  body.scale.set(1.25, 0.8, 1);
  body.position.y = 0.13;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.1, 20, 14), yellow);
  head.position.set(0.12, 0.27, 0);
  const beak = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.1, 14), new THREE.MeshStandardMaterial({ color: 0xff7a1a, roughness: 0.4 }));
  beak.rotation.z = -Math.PI / 2;
  beak.position.set(0.23, 0.25, 0);
  const eye = new THREE.Mesh(new THREE.SphereGeometry(0.018, 10, 8), new THREE.MeshStandardMaterial({ color: 0x111111 }));
  eye.position.set(0.16, 0.31, 0.06);
  [body, head, beak, eye].forEach((m) => {
    m.castShadow = true;
    m.receiveShadow = true;
    g.add(m);
  });
  return g;
}

function findKind(o: THREE.Object3D | null): InteractKind | null {
  let cur: THREE.Object3D | null = o;
  while (cur) {
    const k = cur.userData.kind as InteractKind | undefined;
    if (k) return k;
    cur = cur.parent;
  }
  return null;
}

function plushMat(color: number): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.95 });
}

/** Teddy bear from soft spheres — the mascot toy of the house. */
function makeTeddy(scale: number): THREE.Group {
  const g = new THREE.Group();
  const fur = plushMat(0x8a5a33);
  const belly = mesh(new THREE.SphereGeometry(0.26, 18, 14), fur);
  belly.scale.set(1, 1.15, 0.85);
  belly.position.y = 0.33;
  const head = mesh(new THREE.SphereGeometry(0.2, 18, 14), fur);
  head.position.y = 0.72;
  const muzzle = mesh(new THREE.SphereGeometry(0.09, 12, 10), plushMat(0xd9b285));
  muzzle.position.set(0, 0.68, 0.16);
  const nose = mesh(new THREE.SphereGeometry(0.025, 8, 6), plushMat(0x2a1408));
  nose.position.set(0, 0.71, 0.25);
  g.add(belly, head, muzzle, nose);
  for (const sx of [-1, 1]) {
    const ear = mesh(new THREE.SphereGeometry(0.07, 12, 8), fur);
    ear.position.set(sx * 0.15, 0.88, 0);
    const arm = mesh(new THREE.CapsuleGeometry(0.06, 0.16, 4, 8), fur);
    arm.position.set(sx * 0.27, 0.4, 0.06);
    arm.rotation.z = sx * -0.7;
    const leg = mesh(new THREE.SphereGeometry(0.1, 12, 8), fur);
    leg.scale.set(1, 0.8, 1.2);
    leg.position.set(sx * 0.15, 0.08, 0.1);
    const eye = mesh(new THREE.SphereGeometry(0.028, 8, 6), plushMat(0x14100c));
    eye.position.set(sx * 0.08, 0.76, 0.17);
    g.add(ear, arm, leg, eye);
  }
  const bow = mesh(new THREE.BoxGeometry(0.16, 0.06, 0.04), plushMat(0xa01220));
  bow.position.set(0, 0.53, 0.2);
  g.add(bow);
  g.scale.setScalar(scale);
  return g;
}

function makeRockingHorse(): THREE.Group {
  const g = new THREE.Group();
  const wood = new THREE.MeshStandardMaterial({ color: 0x9c6b3d, roughness: 0.6 });
  const body = mesh(new THREE.SphereGeometry(0.22, 16, 12), wood);
  body.scale.set(1.4, 0.9, 0.8);
  body.position.y = 0.55;
  const neck = mesh(new THREE.CylinderGeometry(0.07, 0.1, 0.35, 10), wood);
  neck.position.set(0.28, 0.78, 0);
  neck.rotation.z = -0.5;
  const head = mesh(new THREE.BoxGeometry(0.28, 0.16, 0.14), wood);
  head.position.set(0.42, 0.92, 0);
  const saddle = mesh(new THREE.BoxGeometry(0.24, 0.05, 0.22), plushMat(0x8f1020));
  saddle.position.set(-0.02, 0.72, 0);
  g.add(body, neck, head, saddle);
  for (const sx of [-0.14, 0.14]) {
    const rocker = mesh(new THREE.TorusGeometry(0.42, 0.035, 8, 20, Math.PI), wood);
    rocker.rotation.set(0, 0, Math.PI);
    rocker.rotation.y = Math.PI / 2;
    rocker.position.set(0, 0.42, sx);
    g.add(rocker);
  }
  for (const [lx, lz] of [[0.15, 0.12], [-0.15, 0.12], [0.15, -0.12], [-0.15, -0.12]]) {
    const leg = mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.35, 8), wood);
    leg.position.set(lx, 0.28, lz);
    leg.rotation.z = lx > 0 ? 0.3 : -0.3;
    g.add(leg);
  }
  return g;
}

function makeBalloons(): THREE.Group {
  const g = new THREE.Group();
  const colors = [0xc1121f, 0x3b6fd4, 0xd4a017];
  colors.forEach((c, i) => {
    const b = mesh(new THREE.SphereGeometry(0.16, 16, 12), new THREE.MeshStandardMaterial({ color: c, roughness: 0.25, emissive: c, emissiveIntensity: 0.06 }));
    b.scale.y = 1.15;
    b.position.set(i * 0.3 - 0.3, 1.9 + (i % 2) * 0.25, (i % 2) * 0.2);
    const str = mesh(new THREE.CylinderGeometry(0.004, 0.004, 1.7, 4), plushMat(0xcccccc), false);
    str.position.set(b.position.x, b.position.y - 0.95, b.position.z);
    g.add(b, str);
  });
  return g;
}

/** Wooden blocks spelling «ض ح ك» (laugh) — the doll's signature. */
function makeLetterBlocks(): THREE.Group {
  const g = new THREE.Group();
  ['ض', 'ح', 'ك'].forEach((ch, i) => {
    const b = box(0.3, 0.3, 0.3, new THREE.MeshStandardMaterial({ map: TX.letterTexture(ch), roughness: 0.6 }));
    b.position.set(i * 0.36, i === 1 ? 0.45 : 0.15, (i % 2) * 0.1);
    b.rotation.y = i * 0.4;
    g.add(b);
  });
  return g;
}

function makeWardrobe(): THREE.Group {
  const g = new THREE.Group();
  const wood = new THREE.MeshStandardMaterial({ color: 0x4a2c18, roughness: 0.55 });
  const body = box(1.1, 2.1, 0.6, wood);
  body.position.y = 1.05;
  g.add(body);
  for (const sx of [-0.27, 0.27]) {
    const door = box(0.5, 1.9, 0.04, new THREE.MeshStandardMaterial({ color: 0x5c3a20, roughness: 0.5 }));
    door.position.set(sx, 1.05, 0.31);
    g.add(door);
    const handle = mesh(new THREE.SphereGeometry(0.03, 8, 6), new THREE.MeshStandardMaterial({ color: 0xc9a14a, metalness: 1, roughness: 0.3 }));
    handle.position.set(sx * 0.3, 1.05, 0.35);
    g.add(handle);
  }
  return g;
}

function makeToyChest(): THREE.Group {
  const g = new THREE.Group();
  const body = box(1.1, 0.6, 0.65, plushMat(0x7a2437));
  body.position.y = 0.3;
  const lid = box(1.14, 0.14, 0.69, plushMat(0xe7c27d));
  lid.position.set(0, 0.67, -0.1);
  lid.rotation.x = -0.35;
  g.add(body, lid);
  const ball = mesh(new THREE.SphereGeometry(0.14, 14, 10), plushMat(0x3b9dff));
  ball.position.set(0.2, 0.66, 0.1);
  g.add(ball);
  return g;
}

function makeJackInBox(): THREE.Group {
  const g = new THREE.Group();
  const body = box(0.32, 0.32, 0.32, new THREE.MeshStandardMaterial({ color: 0x27408b, roughness: 0.5 }));
  body.position.y = 0.16;
  const spring = mesh(new THREE.ConeGeometry(0.08, 0.3, 10), new THREE.MeshStandardMaterial({ color: 0x888888, metalness: 0.8, roughness: 0.3 }));
  spring.position.y = 0.45;
  const head = mesh(new THREE.SphereGeometry(0.11, 14, 10), plushMat(0xf2e6d0));
  head.position.y = 0.66;
  const hat = mesh(new THREE.ConeGeometry(0.09, 0.16, 10), plushMat(0x8f1020));
  hat.position.y = 0.8;
  g.add(body, spring, head, hat);
  for (const sx of [-0.045, 0.045]) {
    const eye = mesh(new THREE.SphereGeometry(0.02, 8, 6), plushMat(0x14100c));
    eye.position.set(sx, 0.68, 0.1);
    g.add(eye);
  }
  return g;
}

function makeDoll(): THREE.Group {
  const g = new THREE.Group();
  const dress = mesh(new THREE.ConeGeometry(0.22, 0.55, 12), plushMat(0x6d1f7a));
  dress.position.y = 0.28;
  const head = mesh(new THREE.SphereGeometry(0.13, 14, 10), plushMat(0xe8d0b8));
  head.position.y = 0.66;
  const hair = mesh(new THREE.SphereGeometry(0.135, 14, 10), plushMat(0x2a1608));
  hair.scale.y = 0.7;
  hair.position.y = 0.74;
  g.add(dress, head, hair);
  for (const sx of [-1, 1]) {
    const arm = mesh(new THREE.CapsuleGeometry(0.035, 0.2, 4, 8), plushMat(0xe8d0b8));
    arm.position.set(sx * 0.18, 0.42, 0.04);
    arm.rotation.z = sx * -1.1;
    g.add(arm);
    const eye = mesh(new THREE.SphereGeometry(0.02, 8, 6), plushMat(0x0a0a0a));
    eye.position.set(sx * 0.05, 0.68, 0.11);
    g.add(eye);
  }
  return g;
}

function makeToyTrain(): THREE.Group {
  const g = new THREE.Group();
  const colors = [0x8f1020, 0x27408b, 0x1e6b3a];
  colors.forEach((c, i) => {
    const car = box(0.34, 0.2, 0.2, plushMat(c));
    car.position.set(i * 0.42 - 0.4, 0.18, 0);
    g.add(car);
    for (const sx of [-0.1, 0.1]) {
      for (const sz of [-0.1, 0.1]) {
        const wheel = mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.03, 10), plushMat(0x222222));
        wheel.rotation.x = Math.PI / 2;
        wheel.position.set(i * 0.42 - 0.4 + sx, 0.05, sz);
        g.add(wheel);
      }
    }
  });
  const chimney = mesh(new THREE.CylinderGeometry(0.04, 0.05, 0.14, 10), plushMat(0x222222));
  chimney.position.set(-0.5, 0.34, 0);
  g.add(chimney);
  return g;
}

/** Two small candles with glowing flames (emissive only, no extra lights). */
function makeCandlePair(): THREE.Group {
  const g = new THREE.Group();
  for (const dx of [-0.06, 0.07]) {
    const stick = mesh(new THREE.CylinderGeometry(0.025, 0.03, 0.18, 10), plushMat(0xf4ead8));
    stick.position.set(dx, 0.09, dx * 0.6);
    const flame = new THREE.Mesh(
      new THREE.SphereGeometry(0.02, 8, 6),
      new THREE.MeshStandardMaterial({ color: 0xffcc66, emissive: 0xff9a2a, emissiveIntensity: 2.4, toneMapped: false } as unknown as THREE.MeshStandardMaterialParameters)
    );
    flame.scale.y = 1.7;
    flame.position.set(dx, 0.21, dx * 0.6);
    g.add(stick, flame);
  }
  const plate = mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.015, 18), new THREE.MeshStandardMaterial({ color: 0x3a3a3a, metalness: 0.7, roughness: 0.4 }));
  plate.position.y = 0.008;
  g.add(plate);
  return g;
}

/** Nursery mobile: a ring with stars hanging on strings above the bed. */
function makeMobile(): THREE.Group {
  const g = new THREE.Group();
  const ring = mesh(new THREE.TorusGeometry(0.35, 0.02, 8, 24), plushMat(0xe7c27d));
  ring.rotation.x = Math.PI / 2;
  g.add(ring);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const x = Math.cos(a) * 0.33;
    const z = Math.sin(a) * 0.33;
    const str = mesh(new THREE.CylinderGeometry(0.003, 0.003, 0.3, 4), plushMat(0xaaaaaa), false);
    str.position.set(x, -0.15, z);
    const starM = mesh(new THREE.OctahedronGeometry(0.06), new THREE.MeshStandardMaterial({ color: 0xffd84d, emissive: 0xffb300, emissiveIntensity: 0.5 }));
    starM.position.set(x, -0.34, z);
    g.add(str, starM);
  }
  const rod = mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.8, 6), plushMat(0x888888), false);
  rod.position.y = 0.4;
  g.add(rod);
  return g;
}

const CENTER = new THREE.Vector2(0, 0);

export class GameEngine {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(68, 1, 0.05, 160);
  private composer: EffectComposer;
  private bloom: UnrealBloomPass;
  private vignette: ShaderPass;
  private flashlight: THREE.SpotLight;
  private hands: Hands;
  private raycaster = new THREE.Raycaster();
  private assets: Assets | null = null;
  private built = false;
  private interactables: THREE.Object3D[] = [];
  private batteries: Battery[] = [];
  private agents: Agent[] = [];
  private ceilingLights: CeilingLight[] = [];
  private roomGroups: THREE.Group[] = [];
  private roomLights: THREE.PointLight[] = [];
  private pbr: PbrLibrary | null = null;
  private culler = new OcclusionCuller();
  private musicNotes: THREE.Group | null = null;
  private exitMat!: THREE.MeshStandardMaterial;
  private noteMat!: THREE.MeshStandardMaterial;

  private settings: Settings;
  private controls: Controls;
  private audio: AudioManager;
  private ev: EngineEvents;

  private cfg: L.LevelConfig = L.levelConfig(1);
  private level = 1;

  // player
  private px = 0;
  private pz = 0;
  private yaw = 0;
  private pitch = 0;
  private eyeY = L.EYE_H;
  private bobT = 0;
  private stepT = 0;
  private moving = false;
  private running = false;
  private flashOn = true;
  private battery = 100;
  private stamina = 100;
  private lives = 3;
  private score = 0;
  private time = 0;
  private invuln = 0;
  private shake = 0;
  private flash = 0;
  private danger = 0;
  private blackout = 0;
  private flickerT = 10;
  private whisperT = 20;
  private doorT = 40;
  private paused = true;
  private over = false;
  private prompt = '';
  private vx = 0;
  private vz = 0;
  private lean = 0;
  private spinners: THREE.Object3D[] = [];
  private shaftMat: THREE.MeshBasicMaterial | null = null;
  private lowFpsT = 0;
  private lowFpsWarned = false;
  private pausedNeedsFrame = true;
  private perfSlowSeconds = 0;
  private autoDegraded = false;

  // loop bookkeeping
  private frameInterval = 0;
  private lastFrame = 0;
  private prevT = 0;
  private fpsCount = 0;
  private fpsT = 0;
  private fps = 0;
  private hudT = 0;
  private raf = 0;
  private disposed = false;

  private readonly v1 = new THREE.Vector3();
  private readonly v2 = new THREE.Vector3();
  private readonly v3 = new THREE.Vector3();

  constructor(canvas: HTMLCanvasElement, controls: Controls, audio: AudioManager, settings: Settings, ev: EngineEvents) {
    this.controls = controls;
    this.audio = audio;
    this.settings = settings;
    this.ev = ev;
    const q = QUALITY_PRESETS[settings.quality];

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.28;
    this.renderer.shadowMap.enabled = settings.shadows;
    this.renderer.shadowMap.type = q.softShadows ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
    this.renderer.setClearColor(BASE_COLORS.background, 1);

    this.scene.background = new THREE.Color(BASE_COLORS.background);
    this.scene.fog = new THREE.FogExp2(BASE_COLORS.fog, 0.021);
    this.scene.environmentIntensity = 0.44;
    this.camera.rotation.order = 'YXZ';
    this.scene.add(this.camera);

    const rt = new THREE.WebGLRenderTarget(Math.max(1, window.innerWidth), Math.max(1, window.innerHeight), {
      type: THREE.HalfFloatType,
      samples: q.samples,
    });
    this.composer = new EffectComposer(this.renderer, rt);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.32, 0.55, 0.82);
    this.bloom.enabled = settings.bloom;
    this.composer.addPass(this.bloom);
    this.vignette = new ShaderPass(VIGNETTE_SHADER);
    this.composer.addPass(this.vignette);
    this.composer.addPass(new OutputPass());

    // flashlight (attached to the camera, casts the only real-time shadows)
    this.flashlight = new THREE.SpotLight(0xfff0d8, 24, 30, 0.42, 0.4, 2);
    this.flashlight.castShadow = true;
    this.flashlight.shadow.bias = -0.0002;
    this.flashlight.shadow.normalBias = 0.03;
    this.flashlight.shadow.camera.near = 0.2;
    this.flashlight.shadow.camera.far = 30;
    this.flashlight.position.set(0.18, -0.12, -0.25);
    this.flashlight.target.position.set(0.12, -0.2, -2);
    this.camera.add(this.flashlight);
    this.camera.add(this.flashlight.target);
    this.setShadowSize(q.shadowSize);

    this.hands = new Hands(this.camera, TX.pajamaTexture());

    window.addEventListener('resize', this.resize);
    this.applySettings(settings);
  }

  // ---------- public API ----------

  async init(): Promise<void> {
    if (this.built) return;
    try {
      await document.fonts.load('900 72px Cairo');
    } catch {
      /* font optional */
    }
    this.assets = await loadAssets();
    this.buildWorld(this.assets);
    this.built = true;
    this.lastFrame = performance.now();
    this.prevT = this.lastFrame;
    this.fpsT = this.lastFrame;
    this.raf = requestAnimationFrame(this.loop);
  }

  startLevel(level: number, carryScore: number, code: string): void {
    this.level = level;
    this.cfg = L.levelConfig(level);
    this.score = carryScore;
    this.lives = 3;
    this.battery = 100;
    this.stamina = 100;
    this.time = 0;
    this.flashOn = true;
    this.over = false;
    this.invuln = 1.5;
    this.shake = 0;
    this.flash = 0;
    this.danger = 0;
    this.px = (L.PLAYER_SPAWN[0] + 0.5) * L.CELL;
    this.pz = (L.PLAYER_SPAWN[1] + 0.5) * L.CELL;
    this.yaw = 0;
    this.pitch = 0;
    this.eyeY = L.EYE_H;
    this.blackout = 0;
    this.flickerT = 8;
    this.whisperT = 15;
    this.doorT = 35;
    this.setNoteCode(code);
    this.setExitUnlocked(false);
    this.batteries.forEach((b, i) => {
      b.taken = i >= this.cfg.batteries;
      b.mesh.visible = !b.taken;
    });
    this.spawnAgents();
    this.roomGroups.forEach((g) => (g.visible = true));
    this.roomLights.forEach((l) => (l.visible = true));
    this.culler.update(this.camera, new THREE.Vector3(this.px, L.EYE_H, this.pz), this.roomGroups, this.roomLights);
    this.paused = false;
    this.audio.startAmbient();
  }

  setPaused(p: boolean): void {
    if (this.paused === p) return;
    this.paused = p;
    if (p) {
      // Kill residual velocity and input so resuming never lurches or sticks.
      this.vx = 0;
      this.vz = 0;
      this.lean = 0;
      this.moving = false;
      this.running = false;
      this.prompt = '';
      this.pausedNeedsFrame = true; // draw one static frame, then stop burning GPU
    } else {
      this.prevT = performance.now();
      this.lastFrame = this.prevT;
      this.pausedNeedsFrame = true;
    }
  }

  setExitUnlocked(open: boolean): void {
    if (!this.exitMat) return;
    this.exitMat.emissive.set(open ? 0x3dff9a : 0xff2d3d);
    this.exitMat.emissiveIntensity = open ? 1.6 : 0.6;
    if (this.shaftMat) this.shaftMat.opacity = open ? 0.22 : 0.04;
  }

  addScore(n: number): void {
    this.score += n;
  }

  getStats(): { score: number; time: number; lives: number; level: number } {
    return { score: this.score, time: this.time, lives: this.lives, level: this.level };
  }

  requestLock(): void {
    this.controls.requestLock();
  }

  applySettings(s: Settings): void {
    const prev = this.settings;
    const q = QUALITY_PRESETS[s.quality];
    const pr = Math.min(window.devicePixelRatio || 1, q.pixelRatio);
    const prChanged = Math.abs(this.renderer.getPixelRatio() - pr) > 0.01;
    const shadowsChanged = prev.shadows !== s.shadows;
    const shadowTypeChanged = (q.softShadows ? 1 : 0) !== (QUALITY_PRESETS[prev.quality].softShadows ? 1 : 0);

    this.settings = s;
    if (prChanged) {
      this.renderer.setPixelRatio(pr);
      this.composer.setPixelRatio(pr);
      this.resize();
    }
    // Toggling shadowMap.enabled + light.castShadow is handled by three.js at draw time;
    // avoid the expensive global material.needsUpdate traversal that froze weak devices.
    if (shadowsChanged) this.renderer.shadowMap.enabled = s.shadows;
    if (shadowTypeChanged || (shadowsChanged && s.shadows)) {
      this.renderer.shadowMap.type = q.softShadows ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
    }
    this.flashlight.castShadow = s.shadows && s.quality !== 'low';
    if (s.shadows && s.quality !== 'low') this.setShadowSize(q.shadowSize);
    this.bloom.enabled = s.bloom && s.quality !== 'low';
    this.frameInterval = s.fpsLimit > 0 ? 1000 / s.fpsLimit : 0;
    this.audio.applySettings(s);
    this.pausedNeedsFrame = true;
  }

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    window.removeEventListener('resize', this.resize);
    this.pbr?.dispose();
    this.renderer.dispose();
  }

  // ---------- setup ----------

  private resize = (): void => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, true);
    this.composer.setSize(w, h);
  };

  private setShadowSize(n: number): void {
    const sh = this.flashlight.shadow;
    if (sh.mapSize.x === n) return;
    sh.mapSize.set(n, n);
    if (sh.map) {
      sh.map.dispose();
      sh.map = null;
    }
  }

  private buildWorld(a: Assets): void {
    const scene = this.scene;
    const mapW = L.W * L.CELL;
    const mapD = L.H * L.CELL;

    // PBR albedo + bump + roughness library (no external image fetches needed)
    this.pbr = buildPbrLibrary();
    const pbr = this.pbr;

    // Reflections & layered lighting — generate the PMREM cubemap only on medium+ quality.
    if (this.settings.quality !== 'low') {
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      pmrem.dispose();
      scene.environmentIntensity = this.settings.quality === 'medium' ? 0.34 : 0.46;
    } else {
      scene.environmentIntensity = 0.25;
    }
    scene.add(new THREE.HemisphereLight(0x645380, 0x2a1614, 0.52));
    scene.add(new THREE.AmbientLight(0x301d2a, 0.18));
    const moon = new THREE.DirectionalLight(0x9fb8ff, 0.42);
    moon.position.set(6, 11, -4);
    scene.add(moon);

    // PBR wood-plank floor with reflections and bump depth
    pbr.wood.map.repeat.set(mapW / 3, mapD / 3);
    pbr.wood.bumpMap.repeat.set(mapW / 3, mapD / 3);
    pbr.wood.roughnessMap.repeat.set(mapW / 3, mapD / 3);
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(mapW, mapD),
      pbrMaterial(pbr.wood, BASE_COLORS.floor, 0.85, 0.04, 0.035)
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(mapW / 2, 0, mapD / 2);
    floor.receiveShadow = true;
    scene.add(floor);

    // PBR plaster ceiling
    pbr.ceiling.map.repeat.set(mapW / 4, mapD / 4);
    pbr.ceiling.bumpMap.repeat.set(mapW / 4, mapD / 4);
    pbr.ceiling.roughnessMap.repeat.set(mapW / 4, mapD / 4);
    const ceil = new THREE.Mesh(
      new THREE.PlaneGeometry(mapW, mapD),
      pbrMaterial(pbr.ceiling, BASE_COLORS.ceiling, 1, 0, 0.018)
    );
    ceil.rotation.x = Math.PI / 2;
    ceil.position.set(mapW / 2, L.WALL_H, mapD / 2);
    ceil.receiveShadow = true;
    scene.add(ceil);

    // Instanced walls with PBR wallpaper bump/roughness and per-room base-color tint
    let count = 0;
    for (let r = 0; r < L.H; r++) for (let c = 0; c < L.W; c++) if (L.grid[r][c] !== '.') count++;
    const walls = new THREE.InstancedMesh(
      new THREE.BoxGeometry(L.CELL, L.WALL_H, L.CELL),
      pbrMaterial(pbr.wall, 0xffffff, 0.95, 0, 0.025),
      count
    );
    walls.castShadow = true;
    walls.receiveShadow = true;
    const m4 = new THREE.Matrix4();
    const tmpColor = new THREE.Color();
    let idx = 0;
    for (let r = 0; r < L.H; r++) {
      for (let c = 0; c < L.W; c++) {
        if (L.grid[r][c] === '.') continue;
        m4.makeTranslation((c + 0.5) * L.CELL, L.WALL_H / 2, (r + 0.5) * L.CELL);
        walls.setMatrixAt(idx, m4);
        const room = L.roomAtCell(c, r);
        tmpColor.setHex(L.ROOM_DEFS[room].baseColor);
        walls.setColorAt(idx, tmpColor);
        idx++;
      }
    }
    walls.instanceMatrix.needsUpdate = true;
    if (walls.instanceColor) walls.instanceColor.needsUpdate = true;
    scene.add(walls);

    // One occlusion group per house zone (props + moulding + local decorations)
    this.roomGroups = L.ROOM_DEFS.map((z, i) => {
      const grp = new THREE.Group();
      grp.name = `room:${z.name}`;
      scene.add(grp);
      addRoomArchitecture(grp, i, pbr, pbrMaterial(pbr.darkWood, BASE_COLORS.carvedTrim, 0.8, 0.05, 0.016), new THREE.MeshStandardMaterial({ color: BASE_COLORS.brass, metalness: 0.9, roughness: 0.32 }));
      return grp;
    });
    this.culler.setGridQuery(L.solid, L.cellOf);
    addDoorwayArches(scene, pbrMaterial(pbr.darkWood, BASE_COLORS.darkWood, 0.8, 0.05, 0.015), new THREE.MeshStandardMaterial({ color: BASE_COLORS.brass, metalness: 0.9, roughness: 0.3 }));

    // Rugs and kitchen tiles inside their own occlusion groups
    const rugMaps = pbr.carpet;
    const rugMat = pbrMaterial(rugMaps, 0xe6c4c8, 1, 0, 0.028);
    const rug = new THREE.Mesh(new THREE.PlaneGeometry(5 * L.CELL, 3 * L.CELL), rugMat);
    rug.rotation.x = -Math.PI / 2;
    rug.position.set(4 * L.CELL, 0.008, 4 * L.CELL);
    rug.receiveShadow = true;
    this.roomGroups[0].add(rug);
    pbr.tile.map.repeat.set(3.6, 3.1);
    pbr.tile.bumpMap.repeat.set(3.6, 3.1);
    pbr.tile.roughnessMap.repeat.set(3.6, 3.1);
    const tiles = new THREE.Mesh(new THREE.PlaneGeometry(7 * L.CELL, 6 * L.CELL), pbrMaterial(pbr.tile, 0xe3eff2, 0.85, 0.08, 0.018));
    tiles.rotation.x = -Math.PI / 2;
    tiles.position.set(4 * L.CELL, 0.006, 14.5 * L.CELL);
    tiles.receiveShadow = true;
    this.roomGroups[6].add(tiles);

    // Nine room fixtures: each group owns its visual lamp; its PointLight is toggled by occlusion culling.
    const shadeGeo = new THREE.SphereGeometry(0.22, 18, 12);
    const brassMat = new THREE.MeshStandardMaterial({ color: BASE_COLORS.brass, metalness: 0.95, roughness: 0.3 });

    this.ceilingLights = [];
    this.roomLights = [];
    L.ROOM_DEFS.forEach((def, i) => {
      const [cx, cz] = L.ROOM_LIGHTS[i];
      const [x, z] = L.worldOf(cx, cz);
      const shadeMat = new THREE.MeshStandardMaterial({ color: def.lightColor, emissive: def.lightColor, emissiveIntensity: 1.7, roughness: 0.45, toneMapped: false });
      const shade = new THREE.Mesh(shadeGeo, shadeMat);
      shade.position.set(x, L.WALL_H - 0.28, z);
      shade.scale.set(1, 0.55, 1);
      this.roomGroups[i].add(shade);
      if (i === 1 || i === 2 || i === 8) {
        const chand = makeChandelier(brassMat, shadeMat);
        chand.position.set(x, L.WALL_H - 0.15, z);
        this.roomGroups[i].add(chand);
      }
      const light = new THREE.PointLight(def.lightColor, def.lightIntensity, 15, 2);
      light.position.set(x, L.WALL_H - 0.55, z);
      scene.add(light);
      this.roomLights.push(light);
      this.ceilingLights.push({ light, shade, phase: i * 1.1, roomId: i, baseIntensity: def.lightIntensity });
    });

    // Room-aware placement helper: automatically attaches props to the right occlusion group.
    const roomAdd = (roomId: number, o: THREE.Object3D): void => {
      this.roomGroups[roomId].add(o);
    };
    const place = (o: THREE.Object3D | null, x: number, z: number, rotY = 0): void => {
      if (!o) return;
      o.position.set(x, 0, z);
      o.rotation.y = rotY;
      roomAdd(L.roomAtWorld(x, z), o);
    };

    const woodMat = pbrMaterial(pbr.darkWood, BASE_COLORS.woodFurniture, 0.8, 0.06, 0.02);
    const goldMat = new THREE.MeshStandardMaterial({ color: BASE_COLORS.brass, metalness: 0.95, roughness: 0.28 });
    const steelMat = new THREE.MeshStandardMaterial({ color: BASE_COLORS.iron, metalness: 0.85, roughness: 0.32, envMapIntensity: 1.2 });
    const cloth = (color: number) => new THREE.MeshStandardMaterial({ color, roughness: 0.95, bumpMap: pbr.fabric.bumpMap, bumpScale: 0.006 });
    const toyColors = [0xe53935, 0x1e88e5, 0x43a047, 0xfdd835, 0xab47bc, 0xff7043];

    // ---- nursery (غرفة النوم) ----
    const bed = new THREE.Group();
    const frame = box(1.5, 0.35, 2.1, woodMat);
    frame.position.y = 0.25;
    bed.add(frame);
    const mattress = box(1.38, 0.2, 2.0, cloth(0xf6e7ee));
    mattress.position.set(0, 0.52, 0.02);
    bed.add(mattress);
    const blanket = box(1.42, 0.08, 1.25, cloth(0x6fa8dc));
    blanket.position.set(0, 0.64, 0.38);
    bed.add(blanket);
    const headboard = box(1.6, 0.95, 0.12, woodMat);
    headboard.position.set(0, 0.6, -1.0);
    bed.add(headboard);
    const pillow = mesh(new THREE.SphereGeometry(0.22, 16, 12), cloth(0xffffff));
    pillow.scale.set(1.6, 0.5, 1.0);
    pillow.position.set(0, 0.7, -0.7);
    bed.add(pillow);
    place(bed, 4.2, 3.6);

    addContact(this.roomGroups[0], pbr.aoShadow, 4.2, 3.6, 2.3, 3.0);
    const nightstand = box(0.5, 0.6, 0.5, woodMat);
    nightstand.position.set(5.65, 0.3, 2.85);
    this.roomGroups[0].add(nightstand);
    this.noteMat = new THREE.MeshStandardMaterial({ roughness: 0.9 });
    const note = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.32), this.noteMat);
    note.rotation.x = -Math.PI / 2;
    note.rotation.z = 0.2;
    note.position.set(5.65, 0.615, 2.85);
    note.userData.kind = 'note';
    this.roomGroups[0].add(note);
    this.interactables.push(note);

    [
      [6.4, 5.2, 0.36],
      [6.8, 5.2, 0.3],
      [6.6, 4.7, 0.36],
      [7.0, 4.6, 0.3],
      [6.4, 4.3, 0.3],
    ].forEach(([x, z, s], i) => {
      const b = box(s, s, s, cloth(toyColors[i % toyColors.length]));
      b.position.set(x, s / 2, z);
      b.rotation.y = i * 0.5;
      this.roomGroups[0].add(b);
    });

    const pictureMat = (hue: number) => new THREE.MeshStandardMaterial({ map: TX.pictureTexture(hue), roughness: 0.6, bumpMap: pbr.darkWood.bumpMap, bumpScale: 0.01 });
    const picture = (x: number, z: number, rotY: number, hue: number) => {
      const p = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.75), pictureMat(hue));
      p.position.set(x, 1.7, z);
      p.rotation.y = rotY;
      this.roomGroups[L.roomAtWorld(x, z)].add(p);
    };
    picture(6.8, 2.53, 0, 280);
    picture(26.5, 2.53, 0, 200);

    place(makeProp(a.boombox, 0.5), 3.2, 6.0, 0.6);
    place(makeDuck(), 7.4, 4.9, 0.8);

    // ---- toy room (غرفة الألعاب) + music box puzzle ----
    const table = box(1.4, 0.75, 0.9, woodMat);
    table.position.set(31.25, 0.375, 6.25);
    this.roomGroups[1].add(table);
    addContact(this.roomGroups[1], pbr.aoShadow, 31.25, 6.25, 2.1, 1.7);
    const musicBox = new THREE.Group();
    const mbBody = box(0.42, 0.22, 0.3, new THREE.MeshPhysicalMaterial({ color: BASE_COLORS.toyCrimson, roughness: 0.4, clearcoat: 0.6, clearcoatRoughness: 0.25 }));
    mbBody.position.y = 0.11;
    musicBox.add(mbBody);
    const brass = goldMat;
    const mbTop = box(0.44, 0.02, 0.32, brass);
    mbTop.position.y = 0.23;
    musicBox.add(mbTop);
    const buttonColors = [0xff3b57, 0x3b9dff, 0x3be08a, 0xffd23b];
    [
      [-0.1, -0.07],
      [0.1, -0.07],
      [-0.1, 0.07],
      [0.1, 0.07],
    ].forEach(([x, z], i) => {
      const btn = new THREE.Mesh(
        new THREE.CylinderGeometry(0.035, 0.035, 0.03, 16),
        new THREE.MeshStandardMaterial({ color: buttonColors[i], emissive: buttonColors[i], emissiveIntensity: 0.5, roughness: 0.3 })
      );
      btn.position.set(x, 0.25, z);
      musicBox.add(btn);
    });
    const notes = makeMusicNotes();
    notes.position.set(0, 0.45, 0);
    musicBox.add(notes);
    this.musicNotes = notes;
    musicBox.position.set(31.25, 0.75, 6.25);
    musicBox.userData.kind = 'p1';
    this.roomGroups[1].add(musicBox);
    this.interactables.push(musicBox);

    const shelf = box(4.0, 0.12, 0.4, woodMat);
    shelf.position.set(30.5, 1.6, 2.7);
    this.roomGroups[1].add(shelf);
    [28.9, 29.6, 30.4, 31.2, 32.0].forEach((x, i) => {
      const toy = mesh(i % 2 ? new THREE.SphereGeometry(0.12, 14, 10) : new THREE.BoxGeometry(0.22, 0.22, 0.22), cloth(toyColors[i]));
      toy.position.set(x, 1.8, 2.7);
      this.roomGroups[1].add(toy);
    });
    place(makeProp(a.robot, 1.15), 37.5, 9.0, -0.6);

    // ---- dollhouse room (بيت الدمى) ----
    place(makeProp(a.chair, 1.05), 46.8, 6.2, 0.2);
    place(makeProp(a.lamp, 2.2), 56.8, 4.2, 0.3);
    const dollhouse = makeDollhouseMansion();
    dollhouse.position.set(53.5, 0, 11.5);
    this.roomGroups[2].add(dollhouse);
    addContact(this.roomGroups[2], pbr.aoShadow, 53.5, 11.5, 3.5, 2.6);
    picture(44.5, 2.53, 0, 320);

    // ---- hallway (three separate corridor occlusion zones) ----
    place(makeDuck(), 6.0, 22.8, -0.5);
    place(makeProp(a.lamp, 2.0), 30.0, 20.6, 0);
    const clock = makeGrandfatherClock(woodMat, goldMat);
    clock.position.set(31.25, 0, 20.42);
    this.roomGroups[4].add(clock);
    addContact(this.roomGroups[4], pbr.aoShadow, 31.25, 20.42, 1.1, 0.9);

    // ---- kitchen: safe puzzle + cabinets + table ----
    const safe = new THREE.Group();
    const safeBody = box(0.9, 1.1, 0.7, steelMat);
    safeBody.position.y = 0.55;
    safe.add(safeBody);
    const safeDoor = box(0.76, 0.82, 0.04, steelMat);
    safeDoor.position.set(0, 0.57, 0.36);
    safe.add(safeDoor);
    const keypad = new THREE.Mesh(
      new THREE.PlaneGeometry(0.22, 0.3),
      new THREE.MeshStandardMaterial({ color: 0x0d1a12, emissive: 0x2dff7a, emissiveIntensity: 1.4 })
    );
    keypad.position.set(0.2, 0.72, 0.39);
    safe.add(keypad);
    const dial = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.02, 10, 24), goldMat);
    dial.position.set(-0.2, 0.57, 0.39);
    safe.add(dial);
    safe.position.set(2.85, 0, 33.75);
    safe.rotation.y = Math.PI / 2;
    safe.userData.kind = 'p2';
    this.roomGroups[6].add(safe);
    addContact(this.roomGroups[6], pbr.aoShadow, 2.85, 33.75, 1.5, 1.3);
    this.interactables.push(safe);

    const kTable = box(1.6, 0.75, 1.0, woodMat);
    kTable.position.set(9.0, 0.375, 37.0);
    this.roomGroups[6].add(kTable);
    addContact(this.roomGroups[6], pbr.aoShadow, 9.0, 37.0, 2.0, 1.4);
    [
      [8.6, 36.8],
      [9.4, 37.2],
    ].forEach(([x, z]) => {
      const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.02, 24), cloth(0xf4f1ea));
      plate.position.set(x, 0.77, z);
      this.roomGroups[6].add(plate);
    });
    place(makeProp(a.chair, 1.05), 9.0, 35.5, Math.PI);
    const cabinet = makeKitchenCabinet(woodMat, goldMat);
    cabinet.position.set(5.5, 0, 42.4);
    this.roomGroups[6].add(cabinet);

    // ---- attic: sliding-tile board ----
    const boardGroup = new THREE.Group();
    const boardFrame = box(1.7, 1.7, 0.12, woodMat);
    boardGroup.add(boardFrame);
    const boardFace = new THREE.Mesh(
      new THREE.PlaneGeometry(1.45, 1.45),
      new THREE.MeshStandardMaterial({ map: TX.boardTexture(), roughness: 0.5 })
    );
    boardFace.position.z = -0.07;
    boardFace.rotation.y = Math.PI;
    boardGroup.add(boardFace);
    boardGroup.position.set(31.25, 1.5, 44.9);
    boardGroup.userData.kind = 'p3';
    this.roomGroups[7].add(boardGroup);
    addContact(this.roomGroups[7], pbr.aoShadow, 31.25, 44.5, 2.2, 1.1);
    this.interactables.push(boardGroup);
    const crate = box(1.6, 0.9, 1.2, woodMat);
    crate.position.set(31.25, 0.45, 42.0);
    this.roomGroups[7].add(crate);

    // ---- exit room: the golden/green door ----
    const exitFrame = box(0.14, 2.6, 1.95, pbrMaterial(pbr.darkWood, BASE_COLORS.darkWood, 0.7, 0.05, 0.02));
    exitFrame.position.set(59.9, 1.3, 38.75);
    this.roomGroups[8].add(exitFrame);
    this.exitMat = new THREE.MeshStandardMaterial({ color: 0x24120a, emissive: 0xff2d3d, emissiveIntensity: 0.7, roughness: 0.36, metalness: 0.22 });
    const exitPanel = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 2.4), this.exitMat);
    exitPanel.position.set(59.8, 1.2, 38.75);
    exitPanel.rotation.y = -Math.PI / 2;
    exitPanel.userData.kind = 'exit';
    this.roomGroups[8].add(exitPanel);
    this.interactables.push(exitPanel);
    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(1.6, 0.5),
      new THREE.MeshBasicMaterial({ map: TX.signTexture(), toneMapped: false })
    );
    sign.position.set(59.77, 2.85, 38.75);
    sign.rotation.y = -Math.PI / 2;
    this.roomGroups[8].add(sign);
    const colL = mesh(new THREE.CylinderGeometry(0.09, 0.11, 2.6, 12), goldMat);
    colL.position.set(59.72, 1.3, 37.78);
    const colR = colL.clone();
    colR.position.z = 39.72;
    const arch = mesh(new THREE.TorusGeometry(1.0, 0.09, 10, 28, Math.PI), goldMat);
    arch.rotation.set(0, Math.PI / 2, 0);
    arch.position.set(59.72, 2.55, 38.75);
    const knob = mesh(new THREE.SphereGeometry(0.07, 16, 12), goldMat);
    knob.position.set(59.7, 1.05, 38.15);
    this.roomGroups[8].add(colL, colR, arch, knob);
    // soft green shaft of light spilling from the door seam once it opens
    this.shaftMat = new THREE.MeshBasicMaterial({ color: 0x59ffb0, transparent: true, opacity: 0.04, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
    const shaft = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 2.6), this.shaftMat);
    shaft.rotation.y = -Math.PI / 2;
    shaft.rotation.z = 0.5;
    shaft.position.set(58.6, 1.25, 38.75);
    this.roomGroups[8].add(shaft);

    // ---- extra toys & spooky props ----
    place(makeTeddy(0.55), 5.6, 5.9, 0.6);
    place(makeTeddy(1.25), 52.0, 10.0, -0.7);
    place(makeRockingHorse(), 26.0, 9.0, 0.9);
    place(makeBalloons(), 38.5, 3.2, 0);
    place(makeLetterBlocks(), 3.1, 10.6, 0.4);
    place(makeWardrobe(), 2.9, 3.1, Math.PI / 2);
    place(makeToyChest(), 36.2, 11.0, -0.4);
    place(makeJackInBox(), 33.5, 8.6, 0.8);
    place(makeDoll(), 54.5, 9.6, -2.3);
    place(makeToyTrain(), 15.0, 22.6, 0);
    place(makeCandlePair(), 9.0, 36.6, 0);
    place(makeCandlePair(), 44.2, 26.2, 0.5);
    const mobile = makeMobile();
    mobile.position.set(4.2, 2.35, 3.6);
    this.roomGroups[0].add(mobile);
    this.spinners.push(mobile);
    const poster1 = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 1.1), new THREE.MeshStandardMaterial({ map: TX.handprintTexture(), roughness: 0.85 }));
    poster1.position.set(10.5, 1.7, 20.04);
    this.roomGroups[3].add(poster1);
    const poster2 = poster1.clone();
    poster2.position.set(34.0, 1.7, 20.04);
    this.roomGroups[4].add(poster2);
    for (const [rx, rz, sx, sz] of [
      [5.6, 5.9, 0.8, 0.8],
      [52.0, 10.0, 1.6, 1.6],
      [26.0, 9.0, 1.5, 1.3],
      [36.2, 11.0, 1.7, 1.2],
      [33.5, 8.6, 0.7, 0.7],
      [54.5, 9.6, 0.8, 0.8],
    ] as [number, number, number, number][]) {
      addContact(this.roomGroups[L.roomAtWorld(rx, rz)], pbr.aoShadow, rx, rz, sx, sz);
    }

    // ---- batteries ----
    const battMat = new THREE.MeshStandardMaterial({ color: 0xffd23b, emissive: 0xffb300, emissiveIntensity: 1.2, metalness: 0.4, roughness: 0.3 });
    const capMat = new THREE.MeshStandardMaterial({ color: 0x333333 });
    for (const [cx, cz] of L.BATTERY_CELLS) {
      const [x, z] = L.worldOf(cx, cz);
      const g = new THREE.Group();
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.22, 18), battMat);
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.03, 14), capMat);
      cap.position.y = 0.125;
      g.add(body, cap);
      g.position.set(x, 0.3, z);
      scene.add(g);
      this.batteries.push({ mesh: g, x, z, taken: false });
    }
  }

  private setNoteCode(code: string): void {
    if (!this.noteMat) return;
    const old = this.noteMat.map;
    this.noteMat.map = TX.noteTexture(code);
    this.noteMat.needsUpdate = true;
    old?.dispose();
  }

  private farSpawn(minDist: number): [number, number] {
    const pool = L.MONSTER_SPAWNS.filter(([cx, cz]) => {
      const [x, z] = L.worldOf(cx, cz);
      return Math.hypot(x - this.px, z - this.pz) > minDist;
    });
    const list = pool.length ? pool : L.MONSTER_SPAWNS;
    return list[Math.floor(Math.random() * list.length)];
  }

  private spawnAgents(): void {
    for (const a of this.agents) this.scene.remove(a.rig.root);
    this.agents = [];
    for (let i = 0; i < this.cfg.monsters; i++) {
      const rig = makeMonster(this.assets?.monster ?? null, 2.25);
      const [cx, cz] = this.farSpawn(16);
      const [x, z] = L.worldOf(cx, cz);
      rig.root.position.set(x, 0, z);
      this.scene.add(rig.root);
      playAnim(rig, 'idle');
      this.agents.push({
        rig,
        state: 'wander',
        path: [],
        stun: 0,
        cooldown: 0,
        repath: 0,
        lost: 0,
        growl: 3 + Math.random() * 4,
        yaw: 0,
      });
    }
  }

  // ---------- main loop ----------

  private maybeDegradeQuality(): void {
    if (this.autoDegraded || this.settings.quality === 'low') return;
    if (this.fps >= 30) {
      this.perfSlowSeconds = 0;
      return;
    }
    this.perfSlowSeconds += 1;
    if (this.perfSlowSeconds < 4) return;
    this.autoDegraded = true;
    const nextQuality = this.settings.quality === 'ultra' ? 'medium' : 'low';
    const patch: Partial<Settings> = { quality: nextQuality, bloom: false, shadows: false, fpsLimit: 45 };
    this.applySettings({ ...this.settings, ...patch } as Settings);
    this.ev.onAutoDegrade?.(patch);
    this.msg('⚡ تم تخفيض الجودة تلقائياً لتحسين السلاسة على هذا الجهاز');
  }

  private renderScene(): void {
    // Bypass post-processing entirely on low quality with bloom off — huge win on weak GPUs.
    if (this.settings.quality === 'low' && !this.settings.bloom) {
      this.renderer.render(this.scene, this.camera);
    } else {
      this.vignette.uniforms.uDamage.value = this.flash;
      this.vignette.uniforms.uVignette.value = 0.5 + this.danger * 0.9;
      this.composer.render();
    }
  }

  private loop = (now: number): void => {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this.loop);

    // Don't burn battery/GPU when the tab is hidden; reset clock to avoid a dt spike on return.
    if (document.hidden) {
      this.prevT = now;
      return;
    }

    if (this.paused) {
      this.prevT = now;
      this.controls.pendingInteract = false;
      this.controls.pendingFlash = false;
      this.controls.lookX = 0;
      this.controls.lookY = 0;
      // Draw only one static frame after pausing, then let the GPU rest for menus/puzzles.
      if (this.pausedNeedsFrame) {
        this.pausedNeedsFrame = false;
        this.renderScene();
        this.ev.onHud(this.hudState());
      }
      return;
    }

    const elapsed = now - this.lastFrame;
    if (this.frameInterval > 0 && elapsed < this.frameInterval - 1.5) return;
    this.lastFrame = this.frameInterval > 0 ? now - (elapsed % this.frameInterval) : now;
    const dt = Math.min(0.05, Math.max(0, (now - this.prevT) / 1000));
    this.prevT = now;

    this.fpsCount++;
    if (now - this.fpsT >= 1000) {
      this.fps = Math.round((this.fpsCount * 1000) / (now - this.fpsT));
      this.fpsCount = 0;
      this.fpsT = now;
      this.maybeDegradeQuality();
    }

    this.update(dt);
    if (this.settings.quality !== 'low' && this.settings.bloom) {
      this.vignette.uniforms.uTime.value = now / 1000;
    }
    this.renderScene();

    // Throttle React HUD updates on weak devices to keep the main thread responsive.
    const hudInterval = this.settings.quality === 'low' ? 260 : 150;
    if (now - this.hudT > hudInterval) {
      this.hudT = now;
      this.ev.onHud(this.hudState());
    }
  };

  private hudState(): HudState {
    return {
      lives: this.lives,
      score: this.score,
      battery: this.battery,
      stamina: this.stamina,
      level: this.level,
      time: this.time,
      danger: this.danger,
      fps: this.fps,
      prompt: this.prompt,
      batteriesLeft: this.batteries.filter((b) => !b.taken).length,
      map: {
        px: this.px,
        pz: this.pz,
        yaw: this.yaw,
        monsters: this.agents
          .filter((a) => {
            const d = Math.hypot(a.rig.root.position.x - this.px, a.rig.root.position.z - this.pz);
            return a.state === 'chase' || d < 9;
          })
          .map((a) => ({ x: a.rig.root.position.x, z: a.rig.root.position.z, chasing: a.state === 'chase' })),
        batteries: this.batteries.filter((b) => !b.taken).map((b) => ({ x: b.x, z: b.z })),
      },
      occlusion: this.culler.getStats(),
    };
  }

  private msg(text: string): void {
    this.ev.onMessage(text);
  }

  private update(dt: number): void {
    const c = this.controls;
    const s = this.settings;
    const cfg = this.cfg;
    this.time += dt;
    this.invuln = Math.max(0, this.invuln - dt);

    // ---- look ----
    const sens = s.lookSpeed * 0.0021;
    this.yaw -= c.lookX * sens;
    this.pitch = L.clamp(this.pitch - c.lookY * sens * (s.invertY ? -1 : 1), -1.3, 1.3);
    this.hands.sway(c.lookX, c.lookY);
    c.lookX = 0;
    c.lookY = 0;

    // ---- movement ----
    const k = c.keys;
    let f = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0) + c.moveY;
    let sd = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0) + c.moveX;
    f = L.clamp(f, -1, 1);
    sd = L.clamp(sd, -1, 1);
    const mag = Math.min(1, Math.hypot(f, sd));
    const wantRun = k.has('ShiftLeft') || k.has('ShiftRight') || c.runHeld;
    this.running = mag > 0.1 && wantRun && this.stamina > 3;
    this.stamina = this.running ? Math.max(0, this.stamina - 20 * dt) : Math.min(100, this.stamina + 12 * dt);
    const speed = (this.running ? 4.0 : 2.3) * s.moveSpeed;
    const sinY = Math.sin(this.yaw);
    const cosY = Math.cos(this.yaw);
    const dx = -sinY * f + cosY * sd;
    const dz = -cosY * f - sinY * sd;
    const len = Math.hypot(dx, dz);
    let tvx = 0;
    let tvz = 0;
    if (len > 0.0001 && mag > 0.01) {
      const sc = (speed * mag) / len;
      tvx = dx * sc;
      tvz = dz * sc;
    }
    // smoothed acceleration makes walking feel fluid instead of jerky
    const acc = this.running ? 12 : 9;
    const blend = Math.min(1, dt * acc);
    this.vx += (tvx - this.vx) * blend;
    this.vz += (tvz - this.vz) * blend;
    if (Math.abs(this.vx) + Math.abs(this.vz) < 0.02) {
      this.vx = 0;
      this.vz = 0;
    }
    const mx = this.vx * dt;
    const mz = this.vz * dt;
    const R = 0.28;
    if (!L.blocked(this.px + mx, this.pz, R)) this.px += mx;
    else this.vx = 0;
    if (!L.blocked(this.px, this.pz + mz, R)) this.pz += mz;
    else this.vz = 0;
    this.moving = Math.hypot(this.vx, this.vz) > 0.35;
    const targetLean = -sd * 0.055;
    this.lean += (targetLean - this.lean) * Math.min(1, dt * 8);

    if (this.moving) {
      this.bobT += dt * (this.running ? 11 : 7.5);
      this.stepT -= dt;
      if (this.stepT <= 0) {
        this.audio.playStep(this.running);
        this.stepT = this.running ? 0.3 : 0.48;
      }
    } else {
      this.stepT = Math.min(this.stepT, 0.05);
    }
    const bobY = this.moving ? Math.sin(this.bobT) * (this.running ? 0.05 : 0.028) : 0;
    this.eyeY += (L.EYE_H + bobY - this.eyeY) * Math.min(1, dt * 12);

    // ---- camera transform ----
    const cam = this.camera;
    const sh = this.shake * 0.12;
    cam.position.set(
      this.px + (Math.random() - 0.5) * sh,
      this.eyeY + (Math.random() - 0.5) * sh,
      this.pz + (Math.random() - 0.5) * sh
    );
    cam.rotation.set(this.pitch, this.yaw, this.lean + (Math.random() - 0.5) * sh * 0.04);
    cam.updateMatrixWorld(true);

    // ---- portal + frustum occlusion culling (or unculled comparison mode) ----
    if (this.settings.occlusion) {
      this.culler.update(cam, cam.position, this.roomGroups, this.roomLights);
    } else {
      this.culler.disable(this.roomGroups, this.roomLights);
    }

    // ---- flashlight ----
    if (c.pendingFlash) {
      c.pendingFlash = false;
      if (this.flashOn) {
        this.flashOn = false;
        this.audio.click();
      } else if (this.battery > 0) {
        this.flashOn = true;
        this.audio.click();
      } else {
        this.msg('🔦 البطارية فارغة! اجمع بطارية جديدة');
      }
    }
    if (this.flashOn) {
      this.battery = Math.max(0, this.battery - cfg.drain * dt);
      if (this.battery <= 0) {
        this.flashOn = false;
        this.msg('🔦 انطفأ المصباح! اجمع البطاريات بسرعة');
      }
    }
    const flick = this.flashOn && this.battery < 18 && Math.random() < 0.08 ? 0.15 : 1;
    this.flashlight.intensity = this.flashOn ? 24 * flick : 0;
    this.hands.setFlash(this.flashOn);

    // ---- interaction (ray from screen centre) ----
    this.raycaster.setFromCamera(CENTER, cam);
    this.raycaster.far = 3.2;
    let kind: InteractKind | null = null;
    const visible = this.interactables.filter((obj) => {
      let cur: THREE.Object3D | null = obj;
      while (cur) {
        if (!cur.visible) return false;
        cur = cur.parent;
      }
      return true;
    });
    const hits = this.raycaster.intersectObjects(visible, true);
    for (const h of hits) {
      kind = findKind(h.object);
      if (kind) break;
    }
    this.prompt = kind ? PROMPTS[kind] : '';
    if (c.pendingInteract && kind) {
      this.hands.push();
      this.ev.onInteract(kind);
    }
    c.pendingInteract = false;

    // ---- battery pickups ----
    for (const b of this.batteries) {
      if (b.taken) continue;
      b.mesh.rotation.y += dt * 1.8;
      b.mesh.position.y = 0.3 + Math.sin(this.time * 2.6 + b.x) * 0.04;
      if (Math.hypot(b.x - this.px, b.z - this.pz) < 1.2) {
        b.taken = true;
        b.mesh.visible = false;
        this.battery = Math.min(100, this.battery + 40);
        this.score += 100;
        this.audio.chime();
        this.msg('🔋 بطارية جديدة! +40 شحن و+100 نقطة');
      }
    }

    // ---- lights: flicker and blackouts ----
    this.flickerT -= dt;
    if (this.flickerT <= 0) {
      this.blackout = 0.35 + Math.random() * 0.45;
      this.flickerT = 8 + Math.random() * 10;
    }
    this.blackout = Math.max(0, this.blackout - dt);
    for (const cl of this.ceilingLights) {
      const wob = 0.94 + 0.06 * Math.sin(this.time * 6 + cl.phase);
      const on = this.blackout > 0 ? (Math.sin(this.time * 31) > 0.2 ? 1 : 0.02) : 1;
      cl.light.intensity = cl.baseIntensity * wob * on;
      const shadeMat = cl.shade.material as THREE.MeshStandardMaterial;
      if (shadeMat.emissiveIntensity !== undefined) shadeMat.emissiveIntensity = 1.7 * on;
    }

    // ---- monsters ----
    for (const a of this.agents) {
      const room = L.roomAtWorld(a.rig.root.position.x, a.rig.root.position.z);
      const seen = !this.settings.occlusion || this.culler.isVisible(room);
      a.rig.root.visible = seen;
      a.rig.light.visible = false; // enable only for nearest chasing monster below
      if (seen) this.updateAgent(a, dt);
    }
    let nearestChaser: Agent | null = null;
    let nearestDist = 13;
    for (const a of this.agents) {
      if (a.state !== 'chase' || !a.rig.root.visible) continue;
      const d = Math.hypot(a.rig.root.position.x - this.px, a.rig.root.position.z - this.pz);
      if (d < nearestDist) {
        nearestDist = d;
        nearestChaser = a;
      }
    }
    if (nearestChaser) nearestChaser.rig.light.visible = true;
    let dangerTarget = 0;
    for (const a of this.agents) {
      const d = Math.hypot(a.rig.root.position.x - this.px, a.rig.root.position.z - this.pz);
      const p = L.clamp(1 - d / 14, 0, 1) * (a.state === 'chase' ? 1 : 0.5);
      dangerTarget = Math.max(dangerTarget, p);
    }
    this.danger += (dangerTarget - this.danger) * Math.min(1, dt * 3);

    // ---- ambient events ----
    this.whisperT -= dt;
    if (this.whisperT <= 0) {
      this.audio.playOneShot('whisper', 0.35, 1, Math.random() * 1.4 - 0.7);
      this.whisperT = 22 + Math.random() * 25;
    }
    this.doorT -= dt;
    if (this.doorT <= 0) {
      const [cx, cz] = L.DOORWAYS[Math.floor(Math.random() * L.DOORWAYS.length)];
      const [x, z] = L.worldOf(cx, cz);
      this.audio.playSpatial('door', { x, y: 1.2, z }, 0.9);
      this.doorT = 40 + Math.random() * 40;
    }

    // ---- audio listener & heartbeat ----
    const fwd = cam.getWorldDirection(this.v1);
    this.audio.setListener({ x: cam.position.x, y: cam.position.y, z: cam.position.z }, { x: fwd.x, y: fwd.y, z: fwd.z });
    this.audio.setHeartbeat(this.danger);

    // ---- feedback decay ----
    this.flash = Math.max(0, this.flash - dt * 0.9);
    this.shake = Math.max(0, this.shake - dt * 1.4);
    this.hands.update(dt, this.time, this.moving, this.running);

    for (const sp of this.spinners) sp.rotation.y += dt * 0.5;
    if (this.musicNotes && this.roomGroups[1].visible) {
      this.musicNotes.rotation.y += dt * 1.6;
      this.musicNotes.position.y = 0.45 + Math.sin(this.time * 3.2) * 0.07;
    }

    // suggest a lower quality when the frame rate struggles
    if (this.fps > 0 && this.fps < 38 && !this.lowFpsWarned) {
      this.lowFpsT += dt;
      if (this.lowFpsT > 5) {
        this.lowFpsWarned = true;
        this.msg('⚙️ الأداء منخفض — قلّل الجودة من قائمة الإعدادات');
      }
    }
  }

  private inBeam(p: THREE.Vector3): boolean {
    const camPos = this.camera.getWorldPosition(this.v2);
    const dir = this.camera.getWorldDirection(this.v3);
    const to = this.v1.set(p.x - camPos.x, 1.2 - camPos.y, p.z - camPos.z);
    const d = to.length();
    if (d < 0.01) return true;
    to.multiplyScalar(1 / d);
    return dir.dot(to) > Math.cos(0.4) && d < 11;
  }

  private updateAgent(a: Agent, dt: number): void {
    const r = a.rig;
    r.mixer.update(dt);
    const pos = r.root.position;
    const dx = this.px - pos.x;
    const dz = this.pz - pos.z;
    const dist = Math.hypot(dx, dz);
    a.cooldown = Math.max(0, a.cooldown - dt);
    a.stun = Math.max(0, a.stun - dt);

    // flashlight beam stuns the monster
    if (this.flashOn && this.battery > 0 && a.stun <= 0 && dist < 11 && this.inBeam(pos)) {
      a.stun = 1.6;
      a.state = 'stunned';
      a.path = [];
      this.audio.hiss();
    }
    if (a.stun > 0) {
      playAnim(r, 'idle');
      a.yaw = Math.atan2(dx, dz);
      r.root.rotation.y = a.yaw;
      return;
    }

    // detection: hears you when you are close (running is louder)
    const hearR = this.cfg.hear * (this.running ? 1.6 : 1) * (this.flashOn ? 1.15 : 1);
    if (dist < hearR) {
      a.state = 'chase';
      a.lost = 0;
    } else if (a.state === 'chase') {
      a.lost += dt;
      if (a.lost > 7 || dist > hearR * 2.2) {
        a.state = 'wander';
        a.path = [];
      }
    } else {
      a.state = 'wander';
    }

    // pathfinding on the grid
    const [ac, ar] = L.cellOf(pos.x, pos.z);
    const speed = a.state === 'chase' ? this.cfg.chase : this.cfg.walk;
    if (a.state === 'chase') {
      a.repath -= dt;
      if (a.repath <= 0 || a.path.length === 0) {
        const [pc, pr] = L.cellOf(this.px, this.pz);
        a.path = L.bfs(ac, ar, pc, pr);
        a.repath = 0.45;
      }
    } else if (a.path.length === 0) {
      const t = L.randomFloorCell();
      a.path = L.bfs(ac, ar, t[0], t[1]);
    }

    let tx = 0;
    let tz = 0;
    let hasTarget = false;
    const onPath = a.path.length > 0;
    if (onPath) {
      [tx, tz] = L.worldOf(a.path[0][0], a.path[0][1]);
      hasTarget = true;
    } else if (a.state === 'chase') {
      tx = this.px;
      tz = this.pz;
      hasTarget = true;
    }

    let moving = false;
    if (hasTarget) {
      const ex = tx - pos.x;
      const ez = tz - pos.z;
      const d = Math.hypot(ex, ez);
      const step = speed * dt;
      if (d <= step) {
        pos.x = tx;
        pos.z = tz;
        if (onPath) a.path.shift();
      } else {
        pos.x += (ex / d) * step;
        pos.z += (ez / d) * step;
      }
      moving = d > 0.01;
      if (d > 0.01) a.yaw = Math.atan2(ex, ez);
    }
    r.root.rotation.y = a.yaw;
    playAnim(r, !moving ? 'idle' : a.state === 'chase' ? 'run' : 'walk');

    if (a.state === 'chase') {
      a.growl -= dt;
      if (a.growl <= 0) {
        this.audio.playSpatial('growl', { x: pos.x, y: 1.6, z: pos.z }, 1.0);
        a.growl = 3.5 + Math.random() * 3;
      }
    }

    if (dist < 1.05 && this.invuln <= 0 && !this.over) this.caught(a);
  }

  private caught(a: Agent): void {
    this.lives -= 1;
    this.invuln = 2.2;
    this.shake = 1;
    this.flash = 1;
    this.score = Math.max(0, this.score - 50);
    this.audio.playOneShot('scream', 1, 1, 0);
    this.audio.playOneShot('sting', 0.9, 1, 0);
    const [cx, cz] = this.farSpawn(16);
    const [x, z] = L.worldOf(cx, cz);
    a.rig.root.position.set(x, 0, z);
    a.path = [];
    a.state = 'wander';
    a.cooldown = 3;
    if (this.lives <= 0) {
      this.over = true;
      this.ev.onGameOver();
    } else {
      this.msg(`👻 الضحكة أمسكت بك! تبقّى ${this.lives} قلوب`);
    }
  }

}
