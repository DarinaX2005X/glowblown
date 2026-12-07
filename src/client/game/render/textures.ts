// Procedural canvas textures for the workshop: no image files, seeded so every load is the same.

import * as THREE from 'three';

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  if (!g) throw new Error('2D canvas unavailable');
  return [c, g];
}

function tex(c: HTMLCanvasElement, srgb = true): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** Old brick wall, soot-darkened toward the top where the furnace heat rose for years. */
export function brickTexture(seed = 11): THREE.CanvasTexture {
  const [c, g] = canvas(512, 512);
  const r = rng(seed);
  g.fillStyle = '#2a211c';
  g.fillRect(0, 0, 512, 512);
  const bw = 64;
  const bh = 26;
  for (let row = 0; row < 512 / bh + 1; row++) {
    const off = row % 2 ? bw / 2 : 0;
    for (let col = -1; col < 512 / bw + 1; col++) {
      const x = col * bw + off;
      const y = row * bh;
      const l = 30 + r() * 16;
      const hue = 10 + r() * 16;
      g.fillStyle = `hsl(${hue}, ${30 + r() * 20}%, ${l}%)`;
      g.fillRect(x + 2, y + 2, bw - 4, bh - 4);
      // a lighter top edge: each brick catches the light a little
      g.fillStyle = 'rgba(255,220,190,0.06)';
      g.fillRect(x + 2, y + 2, bw - 4, 3);
      for (let k = 0; k < 16; k++) {
        g.fillStyle = `rgba(${r() < 0.6 ? '0,0,0' : '255,230,210'},${r() * 0.16})`;
        g.fillRect(x + 2 + r() * (bw - 6), y + 2 + r() * (bh - 6), 2 + r() * 5, 1 + r() * 3);
      }
    }
  }
  const grd = g.createLinearGradient(0, 0, 0, 512);
  grd.addColorStop(0, 'rgba(0,0,0,0.35)');
  grd.addColorStop(0.55, 'rgba(0,0,0,0.05)');
  grd.addColorStop(1, 'rgba(0,0,0,0.18)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 512, 512);
  return tex(c);
}

/** Refractory brick face of the furnace: pale, scorched dark around the mouth, white-hot at the lip. */
export function furnaceFaceTexture(): THREE.CanvasTexture {
  const [c, g] = canvas(512, 512);
  const r = rng(5);
  g.fillStyle = '#3a3029';
  g.fillRect(0, 0, 512, 512);
  const bw = 96;
  const bh = 44;
  for (let row = 0; row < 13; row++) {
    const off = row % 2 ? bw / 2 : 0;
    for (let col = -1; col < 7; col++) {
      const x = col * bw + off;
      const y = row * bh;
      g.fillStyle = `hsl(${28 + r() * 10}, ${14 + r() * 10}%, ${44 + r() * 14}%)`;
      g.fillRect(x + 3, y + 3, bw - 6, bh - 6);
      for (let k = 0; k < 30; k++) {
        g.fillStyle = `rgba(${r() < 0.5 ? '0,0,0' : '255,240,220'},${r() * 0.12})`;
        g.fillRect(x + 3 + r() * (bw - 8), y + 3 + r() * (bh - 8), 1 + r() * 3, 1 + r() * 3);
      }
    }
  }
  const grd = g.createRadialGradient(256, 256, 70, 256, 256, 256);
  grd.addColorStop(0, 'rgba(255,210,150,0.55)');
  grd.addColorStop(0.3, 'rgba(40,14,6,0.8)');
  grd.addColorStop(0.62, 'rgba(14,8,5,0.35)');
  grd.addColorStop(1, 'rgba(0,0,0,0.45)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 512, 512);
  return tex(c);
}

/** Concrete floor with scale, scorch marks and old drips of glass. */
export function floorTexture(): THREE.CanvasTexture {
  const [c, g] = canvas(512, 512);
  const r = rng(23);
  g.fillStyle = '#3a332e';
  g.fillRect(0, 0, 512, 512);
  for (let k = 0; k < 2600; k++) {
    g.fillStyle = `rgba(${r() < 0.55 ? '0,0,0' : '220,205,190'},${r() * 0.09})`;
    const s = 1 + r() * 5;
    g.fillRect(r() * 512, r() * 512, s, s);
  }
  for (let k = 0; k < 36; k++) {
    g.fillStyle = `rgba(0,0,0,${0.08 + r() * 0.16})`;
    g.beginPath();
    g.ellipse(r() * 512, r() * 512, 6 + r() * 34, 4 + r() * 20, r() * 3, 0, Math.PI * 2);
    g.fill();
  }
  // old glass drips: little glossy dark-green puddles
  for (let k = 0; k < 9; k++) {
    g.fillStyle = `rgba(60,90,80,${0.25 + r() * 0.2})`;
    g.beginPath();
    g.ellipse(r() * 512, r() * 512, 3 + r() * 7, 2 + r() * 5, r() * 3, 0, Math.PI * 2);
    g.fill();
  }
  g.strokeStyle = 'rgba(0,0,0,0.45)';
  g.lineWidth = 3;
  g.strokeRect(1, 1, 510, 510);
  return tex(c);
}

/** Brushed steel with heat-tint stains (marver, bench rails, furnace bands). */
export function steelTexture(): THREE.CanvasTexture {
  const [c, g] = canvas(256, 256);
  const r = rng(77);
  g.fillStyle = '#9a9b9e';
  g.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y++) {
    g.fillStyle = `rgba(${r() < 0.5 ? '0,0,0' : '255,255,255'},${r() * 0.08})`;
    g.fillRect(0, y, 256, 1);
  }
  for (let k = 0; k < 70; k++) {
    g.strokeStyle = `rgba(30,20,10,${r() * 0.25})`;
    g.lineWidth = 0.5 + r() * 1.5;
    g.beginPath();
    const x = r() * 256;
    const y = r() * 256;
    g.moveTo(x, y);
    g.lineTo(x + (r() - 0.5) * 70, y + (r() - 0.5) * 6);
    g.stroke();
  }
  for (let k = 0; k < 8; k++) {
    const x = r() * 256;
    const y = r() * 256;
    const grd = g.createRadialGradient(x, y, 2, x, y, 20 + r() * 40);
    grd.addColorStop(0, 'rgba(90,70,140,0.16)');
    grd.addColorStop(0.5, 'rgba(170,120,50,0.12)');
    grd.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, 256, 256);
  }
  return tex(c);
}

/** Worn wooden plank (bench seat, shelf, windowsill). */
export function woodTexture(): THREE.CanvasTexture {
  const [c, g] = canvas(256, 64);
  const r = rng(41);
  g.fillStyle = '#5a3c27';
  g.fillRect(0, 0, 256, 64);
  for (let y = 0; y < 64; y++) {
    const w = Math.sin(y * 0.5 + r() * 0.4) * 0.5 + 0.5;
    g.fillStyle = `rgba(${w > 0.5 ? '30,18,10' : '140,100,70'},${0.08 + r() * 0.1})`;
    g.fillRect(0, y, 256, 1);
  }
  for (let k = 0; k < 5; k++) {
    g.fillStyle = 'rgba(20,10,5,0.35)';
    g.beginPath();
    g.ellipse(r() * 256, r() * 64, 4 + r() * 6, 1.5 + r() * 2, 0, 0, Math.PI * 2);
    g.fill();
  }
  // scorch marks where hot pipes were laid down
  for (let k = 0; k < 4; k++) {
    g.fillStyle = 'rgba(10,5,3,0.4)';
    g.fillRect(r() * 256, 0, 3 + r() * 6, 64);
  }
  return tex(c);
}

/** Soft radial sprite for glows, sparks and light pools. */
export function glowSprite(): THREE.CanvasTexture {
  const [c, g] = canvas(64, 64);
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.25, 'rgba(255,255,255,0.55)');
  grd.addColorStop(0.6, 'rgba(255,255,255,0.12)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}
