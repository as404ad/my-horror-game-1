import * as THREE from 'three';
import * as TX from './textures';

/** Cohesive physically-based base color palette for the haunted dollhouse. */
export const BASE_COLORS = {
  background: 0x07040b,
  fog: 0x120918,
  floor: 0xdfd2c2,
  ceiling: 0xc2b7cc,
  woodFurniture: 0x9e704f,
  darkWood: 0x42281b,
  carvedTrim: 0x7c543a,
  brass: 0xd8b268,
  iron: 0x3a3f4c,
  clothCream: 0xefe2cf,
  toyCrimson: 0x9d1b2c,
  toyBlue: 0x3164ad,
  toyGold: 0xe4ba52,
  slimeGreen: 0x42e89b,
  bloodRed: 0xd41930,
} as const;

export interface PbrMaps {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}

export interface PbrLibrary {
  wall: PbrMaps;
  wood: PbrMaps;
  ceiling: PbrMaps;
  carpet: PbrMaps;
  tile: PbrMaps;
  darkWood: PbrMaps;
  fabric: PbrMaps;
  aoShadow: THREE.CanvasTexture;
  scratchDecal: THREE.CanvasTexture;
  dispose(): void;
}

function heightToBump(source: HTMLCanvasElement, strength: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = source.width;
  c.height = source.height;
  const g = c.getContext('2d') as CanvasRenderingContext2D;
  g.drawImage(source, 0, 0);
  const img = g.getImageData(0, 0, c.width, c.height);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const l = (d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11) * strength;
    d[i] = l;
    d[i + 1] = l;
    d[i + 2] = l;
    d[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.NoColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function heightToRoughness(source: HTMLCanvasElement, min: number, max: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = source.width;
  c.height = source.height;
  const g = c.getContext('2d') as CanvasRenderingContext2D;
  g.drawImage(source, 0, 0);
  const img = g.getImageData(0, 0, c.width, c.height);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const l = (d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11) / 255;
    const r = Math.floor((max - (max - min) * l) * 255);
    d[i] = r;
    d[i + 1] = r;
    d[i + 2] = r;
    d[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.NoColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function sourceCanvas(tex: THREE.CanvasTexture): HTMLCanvasElement {
  return tex.image as HTMLCanvasElement;
}

function makePbr(albedo: THREE.CanvasTexture, bumpStrength: number, rMin: number, rMax: number): PbrMaps {
  const src = sourceCanvas(albedo);
  return {
    map: albedo,
    bumpMap: heightToBump(src, bumpStrength),
    roughnessMap: heightToRoughness(src, rMin, rMax),
  };
}

/** Ambient-occlusion contact shadow decal placed under furniture and toys. */
function contactShadowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const g = c.getContext('2d') as CanvasRenderingContext2D;
  const grad = g.createRadialGradient(64, 64, 4, 64, 64, 60);
  grad.addColorStop(0, 'rgba(8,2,6,0.68)');
  grad.addColorStop(0.5, 'rgba(8,2,6,0.32)');
  grad.addColorStop(1, 'rgba(8,2,6,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Hairline cracks and claw scratches for wall decals. */
function scratchTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const g = c.getContext('2d') as CanvasRenderingContext2D;
  g.strokeStyle = 'rgba(18,2,7,0.68)';
  g.lineCap = 'round';
  for (let i = 0; i < 14; i++) {
    let x = 25 + Math.random() * 206;
    let y = 25 + Math.random() * 206;
    g.lineWidth = 0.8 + Math.random() * 1.6;
    g.beginPath();
    g.moveTo(x, y);
    for (let s = 0; s < 4; s++) {
      x += (Math.random() - 0.5) * 44;
      y += 8 + Math.random() * 28;
      g.lineTo(x, y);
    }
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Build all PBR albedo/bump/roughness maps from the canvas textures in textures.ts. */
export function buildPbrLibrary(): PbrLibrary {
  const wall = makePbr(TX.wallpaperTexture(), 2.2, 0.66, 1.0);
  const wood = makePbr(TX.woodTexture(), 2.4, 0.36, 0.88);
  const ceiling = makePbr(TX.ceilingTexture(), 1.5, 0.76, 1.0);
  const carpet = makePbr(TX.carpetTexture(), 2.6, 0.78, 1.0);
  const tile = makePbr(TX.tileTexture(), 1.4, 0.24, 0.68);
  const darkWood = makePbr(TX.woodTexture(), 1.8, 0.42, 0.84);
  const fabric = makePbr(TX.pajamaTexture(), 1.7, 0.75, 1.0);
  const aoShadow = contactShadowTexture();
  const scratchDecal = scratchTexture();

  const all: PbrMaps[] = [wall, wood, ceiling, carpet, tile, darkWood, fabric];
  return {
    wall,
    wood,
    ceiling,
    carpet,
    tile,
    darkWood,
    fabric,
    aoShadow,
    scratchDecal,
    dispose() {
      for (const p of all) {
        p.map.dispose();
        p.bumpMap.dispose();
        p.roughnessMap.dispose();
      }
      aoShadow.dispose();
      scratchDecal.dispose();
    },
  };
}

/** Creates a MeshStandardMaterial with PBR maps and a base-color multiplier. */
export function pbrMaterial(maps: PbrMaps, baseColor: number, roughness = 1, metalness = 0, bumpScale = 0.025): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color: baseColor,
    map: maps.map,
    bumpMap: maps.bumpMap,
    bumpScale,
    roughnessMap: maps.roughnessMap,
    roughness,
    metalness,
    envMapIntensity: metalness > 0.3 ? 1.1 : 0.55,
  });
}
