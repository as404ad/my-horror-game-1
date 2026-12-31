import * as THREE from 'three';

// All textures are generated procedurally on canvas, so the game needs no image files.

function canvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function toTexture(c: HTMLCanvasElement, srgb = true): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = 8;
  return t;
}

function grain(g: CanvasRenderingContext2D, w: number, h: number, amount: number): void {
  const img = g.getImageData(0, 0, w, h);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (Math.random() - 0.5) * amount;
    d[i] += n;
    d[i + 1] += n;
    d[i + 2] += n;
  }
  g.putImageData(img, 0, 0);
}

function star(g: CanvasRenderingContext2D, x: number, y: number, r: number, color: string): void {
  g.beginPath();
  for (let i = 0; i < 10; i++) {
    const rad = i % 2 === 0 ? r : r * 0.45;
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    g.lineTo(x + Math.cos(a) * rad, y + Math.sin(a) * rad);
  }
  g.closePath();
  g.fillStyle = color;
  g.fill();
}

/** Faded purple wallpaper with gold stars and a darker wainscot band. */
export function wallpaperTexture(): THREE.CanvasTexture {
  const w = 512;
  const h = 512;
  const c = canvas(w, h);
  const g = c.getContext('2d') as CanvasRenderingContext2D;
  g.fillStyle = '#6a557e';
  g.fillRect(0, 0, w, h);
  for (let x = 0; x < w; x += 64) {
    g.fillStyle = 'rgba(255,205,235,0.07)';
    g.fillRect(x, 0, 28, h);
  }
  for (let i = 0; i < 70; i++) {
    star(g, Math.random() * w, Math.random() * h, 3 + Math.random() * 4, 'rgba(255,226,150,0.5)');
  }
  const grad = g.createLinearGradient(0, h * 0.8, 0, h);
  grad.addColorStop(0, 'rgba(0,0,0,0)');
  grad.addColorStop(1, 'rgba(0,0,0,0.5)');
  g.fillStyle = grad;
  g.fillRect(0, h * 0.8, w, h * 0.2);
  grain(g, w, h, 14);
  return toTexture(c);
}

/** Wooden floorboards with grain, seams, knots. */
export function woodTexture(): THREE.CanvasTexture {
  const w = 1024;
  const h = 1024;
  const c = canvas(w, h);
  const g = c.getContext('2d') as CanvasRenderingContext2D;
  const planks = 8;
  const ph = h / planks;
  for (let i = 0; i < planks; i++) {
    const hue = 25 + Math.random() * 6;
    const sat = 38 + Math.random() * 12;
    const light = 29 + Math.random() * 11;
    g.fillStyle = `hsl(${hue} ${sat}% ${light}%)`;
    g.fillRect(0, i * ph, w, ph);
    for (let k = 0; k < 70; k++) {
      const y = i * ph + Math.random() * ph;
      g.strokeStyle = `rgba(0,0,0,${0.05 + Math.random() * 0.12})`;
      g.lineWidth = 0.5 + Math.random() * 1.5;
      g.beginPath();
      g.moveTo(0, y);
      g.bezierCurveTo(
        w * 0.3,
        y + (Math.random() - 0.5) * 6,
        w * 0.6,
        y + (Math.random() - 0.5) * 6,
        w,
        y + (Math.random() - 0.5) * 4
      );
      g.stroke();
    }
    g.fillStyle = 'rgba(0,0,0,0.6)';
    g.fillRect(0, i * ph, w, 3);
    for (let k = 0; k < 2; k++) {
      g.fillStyle = 'rgba(20,8,0,0.35)';
      g.beginPath();
      g.ellipse(Math.random() * w, i * ph + ph * 0.5, 10 + Math.random() * 8, 4 + Math.random() * 4, 0, 0, Math.PI * 2);
      g.fill();
    }
    let x = Math.random() * 300;
    while (x < w) {
      g.fillStyle = 'rgba(0,0,0,0.5)';
      g.fillRect(x, i * ph, 2, ph);
      x += 300 + Math.random() * 400;
    }
  }
  grain(g, w, h, 10);
  return toTexture(c);
}

/** Dim plaster ceiling with a few stains. */
export function ceilingTexture(): THREE.CanvasTexture {
  const c = canvas(512, 512);
  const g = c.getContext('2d') as CanvasRenderingContext2D;
  g.fillStyle = '#443a52';
  g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 12; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const r = 20 + Math.random() * 60;
    const grad = g.createRadialGradient(x, y, 1, x, y, r);
    grad.addColorStop(0, 'rgba(0,0,0,0.22)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grad;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  grain(g, 512, 512, 10);
  return toTexture(c);
}

/** Rug with a border and star pattern. */
export function carpetTexture(): THREE.CanvasTexture {
  const c = canvas(512, 512);
  const g = c.getContext('2d') as CanvasRenderingContext2D;
  g.fillStyle = '#7a2437';
  g.fillRect(0, 0, 512, 512);
  g.strokeStyle = '#e7c27d';
  g.lineWidth = 22;
  g.strokeRect(36, 36, 440, 440);
  g.lineWidth = 6;
  g.strokeRect(70, 70, 372, 372);
  for (let y = 120; y < 420; y += 100) {
    for (let x = 120; x < 420; x += 100) star(g, x, y, 26, 'rgba(231,194,125,0.8)');
  }
  grain(g, 512, 512, 12);
  return toTexture(c);
}

/** Kitchen checkered tiles. */
export function tileTexture(): THREE.CanvasTexture {
  const c = canvas(512, 512);
  const g = c.getContext('2d') as CanvasRenderingContext2D;
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      g.fillStyle = (x + y) % 2 === 0 ? '#c9ccd0' : '#8e949c';
      g.fillRect(x * 64, y * 64, 64, 64);
    }
  }
  g.strokeStyle = '#4a4f56';
  g.lineWidth = 3;
  for (let i = 0; i <= 8; i++) {
    g.beginPath();
    g.moveTo(i * 64, 0);
    g.lineTo(i * 64, 512);
    g.moveTo(0, i * 64);
    g.lineTo(512, i * 64);
    g.stroke();
  }
  grain(g, 512, 512, 10);
  return toTexture(c);
}

/** Blue pyjamas with yellow stars (for the player's sleeves). */
export function pajamaTexture(): THREE.CanvasTexture {
  const c = canvas(256, 256);
  const g = c.getContext('2d') as CanvasRenderingContext2D;
  g.fillStyle = '#3d6fc4';
  g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 14; i++) star(g, Math.random() * 256, Math.random() * 256, 7 + Math.random() * 5, '#ffd84d');
  grain(g, 256, 256, 8);
  return toTexture(c);
}

/** Glowing "EXIT" sign. */
export function signTexture(): THREE.CanvasTexture {
  const c = canvas(512, 160);
  const g = c.getContext('2d') as CanvasRenderingContext2D;
  g.fillStyle = '#06220f';
  g.fillRect(0, 0, 512, 160);
  g.strokeStyle = '#3dff9a';
  g.lineWidth = 8;
  g.strokeRect(14, 14, 484, 132);
  g.fillStyle = '#c8ffe0';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = '900 78px Cairo, sans-serif';
  g.fillText('مَخرج  EXIT', 256, 84);
  return toTexture(c);
}

/** Handwritten-style note that reveals the safe code. */
export function noteTexture(code: string): THREE.CanvasTexture {
  const c = canvas(512, 680);
  const g = c.getContext('2d') as CanvasRenderingContext2D;
  g.fillStyle = '#e8d9b5';
  g.fillRect(0, 0, 512, 680);
  for (let i = 0; i < 16; i++) {
    g.fillStyle = 'rgba(120,70,20,0.07)';
    g.beginPath();
    g.ellipse(Math.random() * 512, Math.random() * 680, 30 + Math.random() * 60, 20 + Math.random() * 40, 0, 0, Math.PI * 2);
    g.fill();
  }
  g.fillStyle = '#3a1a10';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = '900 40px Cairo, sans-serif';
  g.fillText('رسالة من العم ضحكة', 256, 70);
  g.font = '26px Cairo, sans-serif';
  g.fillText('يا ريان الصغير... الخزنة تنتظرك.', 256, 130);
  g.fillText('الكود مكتوب هنا، فلا تنسه أبداً:', 256, 170);
  g.font = '900 34px Cairo, sans-serif';
  g.fillText('الكود السري للخزنة', 256, 245);
  for (let i = 0; i < 4; i++) {
    const x = 90 + i * 85;
    g.strokeStyle = '#3a1a10';
    g.lineWidth = 4;
    g.strokeRect(x, 290, 70, 100);
    g.font = '900 72px Cairo, sans-serif';
    g.fillText(code[i] ?? '0', x + 35, 343);
  }
  g.font = '24px Cairo, sans-serif';
  g.fillText('ولا تنظر خلفك... الدمى تحب الهمس.', 256, 470);
  g.fillText('وإذا سمعت الضحكة، اختبئ بسرعة!', 256, 510);
  g.font = 'italic 22px Cairo, sans-serif';
  g.fillText('- ضحكة (وقّع بخط مرتعش)', 256, 620);
  grain(g, 512, 680, 10);
  return toTexture(c);
}

/** Framed "toy portrait" for the walls. */
export function pictureTexture(hue: number): THREE.CanvasTexture {
  const c = canvas(256, 320);
  const g = c.getContext('2d') as CanvasRenderingContext2D;
  const grad = g.createLinearGradient(0, 0, 0, 320);
  grad.addColorStop(0, `hsl(${hue} 40% 35%)`);
  grad.addColorStop(1, `hsl(${hue} 30% 12%)`);
  g.fillStyle = grad;
  g.fillRect(0, 0, 256, 320);
  g.fillStyle = '#f2e6d0';
  g.beginPath();
  g.arc(128, 150, 70, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#111';
  g.beginPath();
  g.arc(102, 140, 9, 0, Math.PI * 2);
  g.arc(154, 140, 9, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = '#7a1020';
  g.lineWidth = 5;
  g.beginPath();
  g.arc(128, 175, 26, 0.2, Math.PI - 0.2);
  g.stroke();
  g.fillStyle = '#8b1e2e';
  g.fillRect(40, 240, 176, 60);
  grain(g, 256, 320, 10);
  return toTexture(c);
}

/** Wooden toy block with a painted Arabic letter. */
export function letterTexture(ch: string): THREE.CanvasTexture {
  const c = canvas(128, 128);
  const g = c.getContext('2d') as CanvasRenderingContext2D;
  g.fillStyle = '#d9b77a';
  g.fillRect(0, 0, 128, 128);
  g.strokeStyle = '#8a6434';
  g.lineWidth = 8;
  g.strokeRect(6, 6, 116, 116);
  g.fillStyle = '#8f1020';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = '900 74px Cairo, sans-serif';
  g.fillText(ch, 64, 70);
  grain(g, 128, 128, 8);
  return toTexture(c);
}

/** Faded wallpaper poster covered in small red handprints. */
export function handprintTexture(): THREE.CanvasTexture {
  const c = canvas(256, 320);
  const g = c.getContext('2d') as CanvasRenderingContext2D;
  g.fillStyle = '#3d3244';
  g.fillRect(0, 0, 256, 320);
  const hand = (x: number, y: number, s: number, rot: number) => {
    g.save();
    g.translate(x, y);
    g.rotate(rot);
    g.scale(s, s);
    g.fillStyle = 'rgba(143,16,32,0.75)';
    g.beginPath();
    g.ellipse(0, 0, 14, 18, 0, 0, Math.PI * 2);
    g.fill();
    for (let f = 0; f < 5; f++) {
      const a = -0.9 + f * 0.45;
      g.beginPath();
      g.ellipse(Math.sin(a) * 18, -Math.cos(a) * 20 - 8, 4, 10, a, 0, Math.PI * 2);
      g.fill();
    }
    g.restore();
  };
  hand(70, 90, 1.4, 0.3);
  hand(180, 200, 1.1, -0.5);
  hand(120, 270, 0.9, 0.1);
  g.strokeStyle = 'rgba(143,16,32,0.5)';
  g.lineWidth = 3;
  g.beginPath();
  g.moveTo(70, 100);
  g.lineTo(60, 240);
  g.stroke();
  grain(g, 256, 320, 14);
  return toTexture(c);
}

/** Picture of the sliding-tile board (hint on the attic wall). */
export function boardTexture(): THREE.CanvasTexture {
  const c = canvas(512, 512);
  const g = c.getContext('2d') as CanvasRenderingContext2D;
  g.fillStyle = '#5a3a22';
  g.fillRect(0, 0, 512, 512);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = '900 60px Cairo, sans-serif';
  const vals = ['1', '2', '3', '4', '5', '6', '7', '8', ''];
  vals.forEach((v, i) => {
    const x = 40 + (i % 3) * 145;
    const y = 40 + Math.floor(i / 3) * 145;
    g.fillStyle = v ? '#f3e1b8' : '#2a1a10';
    g.fillRect(x, y, 130, 130);
    g.fillStyle = '#3a1a10';
    g.fillText(v, x + 65, y + 68);
  });
  grain(g, 512, 512, 8);
  return toTexture(c);
}
