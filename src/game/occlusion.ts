import * as THREE from 'three';
import { CELL, ROOM_DEFS } from './level';

/** Portal graph + camera-frustum occlusion culling for the 9 house zones. */
export interface OcclusionStats {
  visibleRooms: number;
  totalRooms: number;
  culledProps: number;
  activeLights: number;
}

interface Portal {
  to: number;
  centre: THREE.Vector3;
}

interface RoomBounds {
  box: THREE.Box3;
  sphere: THREE.Sphere;
  portals: Portal[];
}

export class OcclusionCuller {
  private rooms: RoomBounds[] = [];
  private frustum = new THREE.Frustum();
  private projScreen = new THREE.Matrix4();
  private visible = new Set<number>();
  private stats: OcclusionStats = { visibleRooms: ROOM_DEFS.length, totalRooms: ROOM_DEFS.length, culledProps: 0, activeLights: 0 };
  private tick = 0;

  constructor() {
    for (const def of ROOM_DEFS) {
      const x0 = def.c0 * CELL;
      const x1 = (def.c1 + 1) * CELL;
      const z0 = def.r0 * CELL;
      const z1 = (def.r1 + 1) * CELL;
      const box = new THREE.Box3(new THREE.Vector3(x0, 0, z0), new THREE.Vector3(x1, 3.2, z1));
      const sphere = box.getBoundingSphere(new THREE.Sphere());
      this.rooms.push({ box, sphere, portals: [] });
    }
    this.connect(0, 1, 8, 3.5);
    this.connect(1, 2, 16, 3.5);
    this.connect(0, 3, 4, 7);
    this.connect(1, 4, 12, 7);
    this.connect(2, 5, 20, 7);
    this.connect(6, 7, 8, 15);
    this.connect(7, 8, 16, 15);
    this.connect(3, 4, 7.5, 9);
    this.connect(4, 5, 15.5, 9);
    this.connect(3, 6, 4, 11);
    this.connect(4, 7, 12, 11);
    this.connect(5, 8, 20, 11);
  }

  private connect(a: number, b: number, c: number, r: number): void {
    const p = new THREE.Vector3((c + 0.5) * CELL, 1.4, (r + 0.5) * CELL);
    this.rooms[a].portals.push({ to: b, centre: p });
    this.rooms[b].portals.push({ to: a, centre: p });
  }

  getStats(): OcclusionStats {
    return this.stats;
  }

  disable(roomProps: THREE.Object3D[], roomLights: THREE.Light[]): void {
    roomProps.forEach((g) => (g.visible = true));
    roomLights.forEach((l) => (l.visible = true));
    this.stats = { visibleRooms: ROOM_DEFS.length, totalRooms: ROOM_DEFS.length, culledProps: 0, activeLights: roomLights.length };
  }

  isVisible(room: number): boolean {
    return this.visible.has(room);
  }

  /**
   * Portal traversal:
   * 1) Always render the player's current room and its immediate portal neighbours
   *    when the portal is within reach or in the camera's view frustum.
   * 2) From visible portal neighbours, allow seeing one more room through the next
   *    portal only when that portal's aperture is in view and unobstructed by a wall.
   * 3) Frustum-test every candidate room's bounding sphere.
   */
  update(camera: THREE.PerspectiveCamera, playerPos: THREE.Vector3, roomProps: THREE.Object3D[], roomLights: THREE.Light[]): void {
    this.tick++;
    // Refresh frustum every 2nd frame (6 Hz at 30 FPS) — negligible cost, faster rendering.
    if (this.tick % 2 === 1) {
      camera.updateMatrixWorld();
      this.projScreen.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      this.frustum.setFromProjectionMatrix(this.projScreen);
      this.computeVisibility(playerPos);
    }

    let culled = 0;
    for (let i = 0; i < roomProps.length; i++) {
      const visible = this.visible.has(i);
      const group = roomProps[i];
      if (group.visible !== visible) group.visible = visible;
      if (!visible) culled++;
    }

    // Keep at most 4 nearest visible room lights enabled for fast shader compilation.
    const ranked = ROOM_DEFS.map((d) => ({ id: d.id, dist: playerPos.distanceToSquared(this.rooms[d.id].sphere.center) }))
      .filter((r) => this.visible.has(r.id))
      .sort((a, b) => a.dist - b.dist);
    const allowed = new Set(ranked.slice(0, 4).map((r) => r.id));
    let activeLights = 0;
    for (let i = 0; i < roomLights.length; i++) {
      const on = allowed.has(i);
      roomLights[i].visible = on;
      if (on) activeLights++;
    }
    this.stats = {
      visibleRooms: this.visible.size,
      totalRooms: ROOM_DEFS.length,
      culledProps: culled,
      activeLights,
    };
  }

  private computeVisibility(playerPos: THREE.Vector3): void {
    this.visible.clear();
    // find room containing player (including doorways)
    let current = 4;
    let bestDist = Infinity;
    for (let i = 0; i < this.rooms.length; i++) {
      const b = this.rooms[i].box;
      if (b.containsPoint(playerPos)) {
        current = i;
        break;
      }
      const d = b.distanceToPoint(playerPos);
      if (d < bestDist) {
        bestDist = d;
        current = i;
      }
    }
    this.visible.add(current);

    // Current room always visible even if camera is looking at a wall.
    const queue: { id: number; depth: number }[] = [{ id: current, depth: 0 }];
    const visited = new Set<number>([current]);
    while (queue.length > 0) {
      const { id, depth } = queue.shift()!;
      const room = this.rooms[id];
      for (const portal of room.portals) {
        if (visited.has(portal.to)) continue;
        const dist = playerPos.distanceTo(portal.centre);
        const portalInView = this.frustum.containsPoint(portal.centre);
        // Traverse a portal if the player can see it, or is within 5.4m of the doorway.
        // Through a second portal (depth >= 1) require both line-of-sight and frustum visibility.
        const canPass = depth === 0
          ? (dist < 5.6 || portalInView)
          : (dist < 12 && portalInView && this.lineClear(playerPos, portal.centre));
        if (!canPass) continue;
        visited.add(portal.to);
        if (this.frustum.intersectsSphere(this.rooms[portal.to].sphere) || portalInView || depth === 0) {
          this.visible.add(portal.to);
        }
        if (depth < 1) queue.push({ id: portal.to, depth: depth + 1 });
      }
    }
  }

  /** Grid DDA/ray check against solid wall cells (only at eye height, ignores low furniture). */
  private lineClear(from: THREE.Vector3, to: THREE.Vector3): boolean {
    const steps = Math.ceil(from.distanceTo(to) / (CELL * 0.25));
    if (steps <= 0) return true;
    const { solid, cellOf } = this.levelRef;
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      const x = from.x + (to.x - from.x) * t;
      const z = from.z + (to.z - from.z) * t;
      const [c, r] = cellOf(x, z);
      if (solid(c, r)) return false;
    }
    return true;
  }

  private levelRef = { solid: (_c: number, _r: number) => false, cellOf: (_x: number, _z: number): [number, number] => [0, 0] };

  /** Inject the grid walkability test so second-portal occlusion checks respect solid walls. */
  setGridQuery(solid: (c: number, r: number) => boolean, cellOf: (x: number, z: number) => [number, number]): void {
    this.levelRef = { solid, cellOf };
  }
}
