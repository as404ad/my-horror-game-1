import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { CELL, DOORWAYS, ROOM_DEFS, WALL_H, solid } from './level';
import { BASE_COLORS, type PbrLibrary } from './materials';

function m(geo: THREE.BufferGeometry, mat: THREE.Material, cast = true, receive = true): THREE.Mesh {
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = cast;
  mesh.receiveShadow = receive;
  return mesh;
}

function add(o: THREE.Object3D, parent: THREE.Object3D, x: number, y: number, z: number): void {
  o.position.set(x, y, z);
  parent.add(o);
}

/** Soft baked AO contact shadow plane underneath a prop. */
export function addContact(parent: THREE.Object3D, ao: THREE.Texture, x: number, z: number, sx: number, sz: number): void {
  const plane = m(new THREE.PlaneGeometry(sx, sz), new THREE.MeshBasicMaterial({ map: ao, transparent: true, opacity: 0.72, depthWrite: false }), false, false);
  plane.rotation.x = -Math.PI / 2;
  plane.position.set(x, 0.012, z);
  plane.renderOrder = 1;
  parent.add(plane);
}

/** Adds architectural moulding (baseboards, chair rail, crown moulding, ceiling beams) for one room. */
export function addRoomArchitecture(group: THREE.Group, roomId: number, pbr: PbrLibrary, trimMat: THREE.Material, goldMat: THREE.Material): void {
  const z = ROOM_DEFS[roomId];
  const x0 = z.c0 * CELL;
  const x1 = (z.c1 + 1) * CELL;
  const z0 = z.r0 * CELL;
  const z1 = (z.r1 + 1) * CELL;
  const w = x1 - x0;
  const d = z1 - z0;
  const cx = (x0 + x1) / 2;

  // Merge each material's trim pieces into ONE mesh per room (keeps draw calls low).
  const trimGeos: THREE.BufferGeometry[] = [];
  const goldGeos: THREE.BufferGeometry[] = [];
  const panelGeos: THREE.BufferGeometry[] = [];
  const collect = (list: THREE.BufferGeometry[], geo: THREE.BufferGeometry, x: number, y: number, zz: number) => {
    geo.translate(x, y, zz);
    list.push(geo);
  };
  const edge = (e: 'N' | 'S' | 'W' | 'E', y: number, h: number, depth: number, list: THREE.BufferGeometry[]) => {
    if (e === 'N' || e === 'S') {
      const dr = e === 'N' ? -1 : 1;
      for (let c = z.c0; c <= z.c1; c++) {
        if (!solid(c, z.r0 + (e === 'N' ? 0 : z.r1 - z.r0) + dr)) continue;
        collect(list, new THREE.BoxGeometry(CELL, h, depth), (c + 0.5) * CELL, y, e === 'N' ? z0 + depth * 0.5 : z1 - depth * 0.5);
      }
    } else {
      const dc = e === 'W' ? -1 : 1;
      for (let r = z.r0; r <= z.r1; r++) {
        if (!solid(z.c0 + (e === 'W' ? 0 : z.c1 - z.c0) + dc, r)) continue;
        collect(list, new THREE.BoxGeometry(depth, h, CELL), e === 'W' ? x0 + depth * 0.5 : x1 - depth * 0.5, y, (r + 0.5) * CELL);
      }
    }
  };

  (['N', 'S', 'W', 'E'] as const).forEach((side) => {
    edge(side, 0.12, 0.24, 0.08, trimGeos);          // baseboard
    edge(side, 1.02, 0.07, 0.055, goldGeos);         // brass chair-rail inlay
    edge(side, 1.09, 0.12, 0.06, trimGeos);          // wooden chair rail
    edge(side, WALL_H - 0.09, 0.18, 0.11, trimGeos); // crown moulding
  });

  // Ceiling coffers / decorative beams per room (2 cross-beams)
  for (const f of [1 / 3, 2 / 3]) {
    collect(trimGeos, new THREE.BoxGeometry(w - 0.1, 0.14, 0.13), cx, WALL_H - 0.08, z0 + d * f);
  }

  // Carved wainscot panels along the back wall
  for (let x = x0 + 1.4; x < x1 - 1.1; x += 2.2) {
    collect(panelGeos, new THREE.BoxGeometry(1.3, 0.62, 0.035), x, 0.56, z0 + 0.04);
    collect(goldGeos, new THREE.BoxGeometry(1.42, 0.04, 0.045), x, 0.9, z0 + 0.05);
  }

  const merged = (geos: THREE.BufferGeometry[], mat: THREE.Material) => {
    if (!geos.length) return;
    const geometry = mergeGeometries(geos, false);
    geos.forEach((g) => g.dispose());
    if (!geometry) return;
    const mesh = new THREE.Mesh(geometry, mat);
    mesh.receiveShadow = true;
    group.add(mesh);
  };
  merged(trimGeos, trimMat);
  merged(goldGeos, goldMat);
  const panelMat = new THREE.MeshStandardMaterial({ color: z.baseColor, map: pbr.darkWood.map, roughness: 0.78, bumpMap: pbr.darkWood.bumpMap, bumpScale: 0.012 });
  merged(panelGeos, panelMat);

  // Wall-mounted vintage portrait / mirror on north wall (not a doorway)
  if (roomId !== 3 && roomId !== 4 && roomId !== 5) {
    const frame = m(new THREE.BoxGeometry(0.85, 1.08, 0.06), goldMat, false);
    add(frame, group, cx + 1.5, 1.85, z0 + 0.05);
    const canvas = m(new THREE.PlaneGeometry(0.7, 0.92), new THREE.MeshStandardMaterial({ color: 0x3b1a2a, roughness: 0.7 }), false);
    canvas.position.set(cx + 1.5, 1.85, z0 + 0.09);
    group.add(canvas);
    // glowing creepy pin-prick eyes in the portrait
    for (const sx of [-0.14, 0.14]) {
      const eye = m(new THREE.SphereGeometry(0.022, 8, 6), new THREE.MeshBasicMaterial({ color: z.accent, toneMapped: false }), false, false);
      add(eye, group, cx + 1.5 + sx, 1.97, z0 + 0.12);
    }
  }

  // Two wall crack/scratch decals
  for (let k = 0; k < 2; k++) {
    const decal = m(new THREE.PlaneGeometry(0.85, 0.9), new THREE.MeshBasicMaterial({ map: pbr.scratchDecal, transparent: true, opacity: 0.45, depthWrite: false }), false, false);
    decal.position.set(x0 + 2.2 + k * (w - 4.4), 1.35, z0 + 0.025);
    group.add(decal);
  }
}

/** Adds carved wooden arches framing every doorway between rooms. */
export function addDoorwayArches(scene: THREE.Scene, wood: THREE.Material, brass: THREE.Material): void {
  for (const [c, r] of DOORWAYS) {
    const cx = (c + 0.5) * CELL;
    const cz = (r + 0.5) * CELL;
    const horizontal = (r === 7 || r === 11) || (r === 3 || r === 15) && (c === 8 || c === 16);
    const arch = new THREE.Group();
    const span = CELL * 0.52;
    for (const s of [-1, 1]) {
      const post = m(new THREE.CylinderGeometry(0.065, 0.08, 2.55, 10), wood);
      if (horizontal) add(post, arch, cx + s * span, 1.275, cz);
      else add(post, arch, cx, 1.275, cz + s * span);
      const cap = m(new THREE.SphereGeometry(0.085, 10, 8), brass);
      if (horizontal) add(cap, arch, cx + s * span, 2.45, cz);
      else add(cap, arch, cx, 2.45, cz + s * span);
    }
    const lintel = m(new THREE.BoxGeometry(horizontal ? CELL + 0.15 : 0.18, 0.18, horizontal ? 0.18 : CELL + 0.15), wood);
    add(lintel, arch, cx, 2.62, cz);
    const archCurve = m(new THREE.TorusGeometry(span * 0.72, 0.055, 8, 20, Math.PI), brass);
    archCurve.position.set(cx, 2.15, cz);
    if (horizontal) archCurve.rotation.y = 0;
    else archCurve.rotation.y = Math.PI / 2;
    arch.add(archCurve);
    scene.add(arch);
  }
}

/** Ornate grandfather clock for the hallway. */
export function makeGrandfatherClock(wood: THREE.Material, gold: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const body = m(new THREE.BoxGeometry(0.55, 1.95, 0.32), wood);
  add(body, g, 0, 0.975, 0);
  const trim = m(new THREE.BoxGeometry(0.7, 0.12, 0.4), gold);
  add(trim, g, 0, 1.98, 0);
  const face = m(new THREE.CylinderGeometry(0.18, 0.18, 0.03, 24), new THREE.MeshStandardMaterial({ color: 0xeee3c8, roughness: 0.6 }));
  face.rotation.x = Math.PI / 2;
  add(face, g, 0, 1.66, 0.18);
  const hand1 = m(new THREE.BoxGeometry(0.018, 0.12, 0.015), new THREE.MeshStandardMaterial({ color: 0x111111 }));
  add(hand1, g, 0, 1.7, 0.2);
  const hand2 = m(new THREE.BoxGeometry(0.11, 0.018, 0.015), new THREE.MeshStandardMaterial({ color: 0x111111 }));
  add(hand2, g, 0.04, 1.66, 0.2);
  return g;
}

/** Dollhouse facade with roof, windows, miniature door and glowing attic window. */
export function makeDollhouseMansion(): THREE.Group {
  const g = new THREE.Group();
  const wood = new THREE.MeshStandardMaterial({ color: 0x6d3b2d, roughness: 0.65 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x381424, roughness: 0.8 });
  const body = m(new THREE.BoxGeometry(2.3, 1.35, 1.5), wood);
  add(body, g, 0, 0.675, 0);
  const roof = m(new THREE.ConeGeometry(1.85, 0.95, 4), roofMat);
  roof.rotation.y = Math.PI / 4;
  add(roof, g, 0, 1.82, 0);
  const glow = new THREE.MeshStandardMaterial({ color: 0xffcc77, emissive: 0xff9a3c, emissiveIntensity: 1.5, toneMapped: false });
  for (const sx of [-0.65, 0.65]) {
    const win = m(new THREE.BoxGeometry(0.42, 0.42, 0.03), glow, false);
    add(win, g, sx, 0.68, 0.77);
    const atticWin = m(new THREE.BoxGeometry(0.32, 0.32, 0.03), glow, false);
    add(atticWin, g, sx, 1.46, 0.6);
  }
  const door = m(new THREE.BoxGeometry(0.35, 0.65, 0.03), new THREE.MeshStandardMaterial({ color: BASE_COLORS.toyCrimson, roughness: 0.5 }));
  add(door, g, 0, 0.33, 0.77);
  return g;
}

/** Kitchen cupboard counter with drawers and brass handles. */
export function makeKitchenCabinet(wood: THREE.Material, gold: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const base = m(new THREE.BoxGeometry(2.4, 0.85, 0.65), wood);
  add(base, g, 0, 0.425, 0);
  const top = m(new THREE.BoxGeometry(2.5, 0.07, 0.72), new THREE.MeshStandardMaterial({ color: 0x9ea5aa, metalness: 0.25, roughness: 0.32 }));
  add(top, g, 0, 0.88, 0);
  for (const dx of [-0.55, 0.55]) {
    const knob = m(new THREE.SphereGeometry(0.035, 10, 8), gold);
    add(knob, g, dx, 0.56, 0.35);
  }
  const upper = m(new THREE.BoxGeometry(2.2, 0.7, 0.35), wood);
  add(upper, g, 0, 1.85, -0.2);
  return g;
}

/** Floating glowing music notes above the puzzle music box (animated by engine). */
export function makeMusicNotes(): THREE.Group {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: 0xffd76b, emissive: 0xffb838, emissiveIntensity: 1.8, toneMapped: false });
  for (let i = 0; i < 3; i++) {
    const note = new THREE.Group();
    const head = m(new THREE.SphereGeometry(0.035, 10, 8), mat, false, false);
    head.scale.set(1.3, 0.8, 0.7);
    const stem = m(new THREE.CylinderGeometry(0.008, 0.008, 0.16, 6), mat, false, false);
    stem.position.set(0.03, 0.085, 0);
    note.add(head, stem);
    add(note, g, (i - 1) * 0.18, 0.35 + (i % 2) * 0.16, (i % 2) * 0.1);
  }
  return g;
}

/** Hanging ceiling chandelier modeled from metal rings and candle bulbs. */
export function makeChandelier(gold: THREE.Material, glow: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const chain = m(new THREE.CylinderGeometry(0.015, 0.015, 0.35, 8), gold, false);
  add(chain, g, 0, 0.18, 0);
  const ring = m(new THREE.TorusGeometry(0.38, 0.025, 8, 24), gold, false);
  ring.rotation.x = Math.PI / 2;
  add(ring, g, 0, -0.02, 0);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    const bulb = m(new THREE.SphereGeometry(0.045, 10, 8), glow, false, false);
    add(bulb, g, Math.cos(a) * 0.38, 0.03, Math.sin(a) * 0.38);
  }
  return g;
}
