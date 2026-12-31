// Grid-based house layout. Each cell is CELL meters wide.
// '.' = floor, '#' = wall, 'X' = exit door (solid wall with the golden door in front).

export const CELL = 2.5;
export const WALL_H = 3.2;
export const EYE_H = 1.35; // a child's eye height
export const W = 25;
export const H = 19;

const g: string[][] = Array.from({ length: H }, () => Array<string>(W).fill('#'));
const carve = (c0: number, c1: number, r0: number, r1: number) => {
  for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) g[r][c] = '.';
};

// Rooms
carve(1, 7, 1, 6); // غرفة النوم
carve(9, 15, 1, 6); // غرفة الألعاب
carve(17, 23, 1, 6); // بيت الدمى
carve(1, 23, 8, 10); // الممر الطويل
carve(1, 7, 12, 17); // المطبخ
carve(9, 15, 12, 17); // العلّية
carve(17, 23, 12, 17); // غرفة المخرج

// Doorways
carve(8, 8, 3, 3);
carve(16, 16, 3, 3);
carve(8, 8, 15, 15);
carve(16, 16, 15, 15);
carve(4, 4, 7, 7);
carve(12, 12, 7, 7);
carve(20, 20, 7, 7);
carve(4, 4, 11, 11);
carve(12, 12, 11, 11);
carve(20, 20, 11, 11);

g[15][24] = 'X';

export const grid = g;

export const FLOOR_CELLS: [number, number][] = [];
for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) if (g[r][c] === '.') FLOOR_CELLS.push([c, r]);

// Fractional cell coordinates of each zone centre (one ceiling fixture per zone)
export const ROOM_LIGHTS: [number, number][] = [
  [4, 3.5],  // 0 nursery
  [12, 3.5], // 1 toy room
  [20, 3.5], // 2 dollhouse room
  [4, 9],    // 3 west hall
  [12, 9],   // 4 central hall
  [20, 9],   // 5 east hall
  [4, 14.5], // 6 kitchen
  [12, 14.5],// 7 attic
  [20, 14.5],// 8 exit room
];

export interface RoomDef {
  id: number;
  name: string;
  c0: number;
  c1: number;
  r0: number;
  r1: number;
  portals: number[];
  /** Physically-based base color multiplier for wallpaper in this zone. */
  baseColor: number;
  /** Warm/cool ceiling light color for this zone. */
  lightColor: number;
  lightIntensity: number;
  accent: number;
}

export const ROOM_DEFS: RoomDef[] = [
  { id: 0, name: 'غرفة النوم', c0: 1, c1: 7, r0: 1, r1: 6, portals: [1, 3], baseColor: 0xd8b8e6, lightColor: 0xffc98a, lightIntensity: 11, accent: 0x8ad0ff },
  { id: 1, name: 'غرفة الألعاب', c0: 9, c1: 15, r0: 1, r1: 6, portals: [0, 2, 4], baseColor: 0xb7d6ec, lightColor: 0xffaee6, lightIntensity: 12, accent: 0xff6b9d },
  { id: 2, name: 'بيت الدمى', c0: 17, c1: 23, r0: 1, r1: 6, portals: [1, 5], baseColor: 0xe5a8b6, lightColor: 0xff7888, lightIntensity: 9.5, accent: 0xff2b46 },
  { id: 3, name: 'الممر الغربي', c0: 1, c1: 7, r0: 8, r1: 10, portals: [0, 4, 6], baseColor: 0x9e90ad, lightColor: 0xffbf78, lightIntensity: 7.5, accent: 0xc792ff },
  { id: 4, name: 'الممر الأوسط', c0: 8, c1: 15, r0: 8, r1: 10, portals: [1, 3, 5, 7], baseColor: 0x9e90ad, lightColor: 0xffb870, lightIntensity: 8, accent: 0xffc864 },
  { id: 5, name: 'الممر الشرقي', c0: 16, c1: 23, r0: 8, r1: 10, portals: [2, 4, 8], baseColor: 0x9e90ad, lightColor: 0xd5789c, lightIntensity: 7, accent: 0xff5268 },
  { id: 6, name: 'المطبخ', c0: 1, c1: 7, r0: 12, r1: 17, portals: [3, 7], baseColor: 0x9ec2c8, lightColor: 0x8ed4ff, lightIntensity: 11.5, accent: 0x7bd5ff },
  { id: 7, name: 'العلّية', c0: 9, c1: 15, r0: 12, r1: 17, portals: [4, 6, 8], baseColor: 0xcbb494, lightColor: 0xffb469, lightIntensity: 10, accent: 0xffd073 },
  { id: 8, name: 'غرفة المخرج', c0: 17, c1: 23, r0: 12, r1: 17, portals: [5, 7], baseColor: 0x9bb6a4, lightColor: 0x6effb8, lightIntensity: 10, accent: 0x3dff9a },
];

export function roomAtCell(c: number, r: number): number {
  for (const z of ROOM_DEFS) {
    if (c >= z.c0 && c <= z.c1 && r >= z.r0 && r <= z.r1) return z.id;
  }
  // doorway cells belong to the room on the side of the doorway
  if (c >= 1 && c <= 7) return r <= 7 ? 0 : 3;
  if (c >= 9 && c <= 15) return r <= 7 ? 1 : 4;
  if (c >= 17 && c <= 23) return r <= 7 ? 2 : 5;
  if (c === 8) return r <= 6 ? 0 : r <= 10 ? 4 : 7;
  if (c === 16) return r <= 6 ? 1 : r <= 10 ? 5 : 8;
  return 4;
}

export function roomAtWorld(x: number, z: number): number {
  const [c, r] = cellOf(x, z);
  return roomAtCell(c, r);
}
export const DOORWAYS: [number, number][] = [
  [8, 3],
  [16, 3],
  [4, 7],
  [12, 7],
  [20, 7],
  [8, 15],
  [16, 15],
  [4, 11],
  [12, 11],
  [20, 11],
];
export const BATTERY_CELLS: [number, number][] = [
  [6, 3],
  [2, 9],
  [20, 9],
  [13, 16],
  [22, 2],
];
export const MONSTER_SPAWNS: [number, number][] = [
  [1, 9],
  [22, 9],
  [9, 16],
  [21, 2],
  [12, 1],
];
export const PLAYER_SPAWN: [number, number] = [5, 4];

export function clamp(v: number, a: number, b: number): number {
  return Math.min(b, Math.max(a, v));
}

/** Fractional cell coordinates -> world position of that cell's centre. */
export function worldOf(cx: number, cz: number): [number, number] {
  return [(cx + 0.5) * CELL, (cz + 0.5) * CELL];
}

export function cellOf(x: number, z: number): [number, number] {
  return [Math.floor(x / CELL), Math.floor(z / CELL)];
}

export function solid(c: number, r: number): boolean {
  if (c < 0 || r < 0 || c >= W || r >= H) return true;
  return g[r][c] !== '.';
}

/** Axis-aligned circle-vs-grid test used for player collision. */
export function blocked(x: number, z: number, rad: number): boolean {
  const xs = [x - rad, x + rad];
  const zs = [z - rad, z + rad];
  for (const px of xs) {
    for (const pz of zs) {
      const [c, r] = cellOf(px, pz);
      if (solid(c, r)) return true;
    }
  }
  return false;
}

/** Breadth-first search on the grid. Returns the cells to walk through (excluding start). */
export function bfs(sc: number, sr: number, tc: number, tr: number): [number, number][] {
  if (sc === tc && sr === tr) return [];
  const key = (c: number, r: number) => r * W + c;
  const start = key(sc, sr);
  const goal = key(tc, tr);
  const prev = new Map<number, number>();
  prev.set(start, -1);
  const queue: number[] = [start];
  let head = 0;
  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];
  while (head < queue.length) {
    const cur = queue[head++];
    if (cur === goal) break;
    const c = cur % W;
    const r = Math.floor(cur / W);
    for (const [dc, dr] of dirs) {
      const nc = c + dc;
      const nr = r + dr;
      if (solid(nc, nr)) continue;
      const k = key(nc, nr);
      if (prev.has(k)) continue;
      prev.set(k, cur);
      queue.push(k);
    }
  }
  if (!prev.has(goal)) return [];
  const path: [number, number][] = [];
  let cur = goal;
  while (cur !== start) {
    path.push([cur % W, Math.floor(cur / W)]);
    cur = prev.get(cur) as number;
  }
  return path.reverse();
}

export function randomFloorCell(): [number, number] {
  return FLOOR_CELLS[Math.floor(Math.random() * FLOOR_CELLS.length)];
}

export interface LevelConfig {
  monsters: number;
  walk: number;
  chase: number;
  hear: number;
  drain: number;
  batteries: number;
}

/** Difficulty grows with every chapter (level). */
export function levelConfig(level: number): LevelConfig {
  const L = Math.max(1, level);
  return {
    monsters: Math.min(L, 3),
    walk: 0.9 + 0.2 * (L - 1),
    chase: Math.min(3.4, 1.9 + 0.35 * (L - 1)),
    hear: 9 + 1.5 * (L - 1),
    drain: 1 + 0.2 * (L - 1),
    batteries: Math.max(3, 5 - (L - 1)),
  };
}
