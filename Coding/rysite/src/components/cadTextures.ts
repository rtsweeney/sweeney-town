// ── Procedural textures for the 3D viewer ──────────────────────────────────────
// Drawn into canvases in the browser, so there are no image files to download or license.
// Every pattern tiles: the noise is periodic over the canvas.
//
// Texture coordinates come from the model (scripts/build-ice-ax.py): on faces, u runs
// across the part and v along it, one repeat per 160 mm; on edges, u runs along the edge
// and v through the part's thickness, 0 at one face and 1 at the other.

import * as THREE from 'three';

/** A repeatable pseudo-random value per lattice point. */
function hash(i: number, j: number, seed: number): number {
  let h = (i * 374761393 + j * 668265263 + seed * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

/** Smooth value noise that wraps every `px` by `py` lattice cells. */
function noise(x: number, y: number, px: number, py: number, seed: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const fx = x - xi;
  const fy = y - yi;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const w = (i: number, j: number) => hash(((i % px) + px) % px, ((j % py) + py) % py, seed);
  const a = w(xi, yi) + (w(xi + 1, yi) - w(xi, yi)) * sx;
  const b = w(xi, yi + 1) + (w(xi + 1, yi + 1) - w(xi, yi + 1)) * sx;
  return a + (b - a) * sy;
}

type Rgb = [number, number, number];
const hex = (h: string): Rgb => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) as Rgb;
const mix = (a: Rgb, b: Rgb, t: number): Rgb => [0, 1, 2].map((i) => a[i] + (b[i] - a[i]) * t) as Rgb;

function paint(w: number, h: number, colour: (u: number, v: number) => Rgb, wrapV = true): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d')!;
  const img = g.createImageData(w, h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const [r, gg, b] = colour(x / w, 1 - y / h); // canvas rows run down; v runs up
      const k = (y * w + x) * 4;
      img.data[k] = r;
      img.data[k + 1] = gg;
      img.data[k + 2] = b;
      img.data[k + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = wrapV ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  t.anisotropy = 8;
  return t;
}

/** Birch face veneer: soft grain lines running along the part (along v), gently wandering. */
export function woodFace(): THREE.CanvasTexture {
  const light = hex('#ecd3a8');
  const dark = hex('#c79f68');
  const LINES = 30; // grain lines per 160 mm
  return paint(1024, 1024, (u, v) => {
    const wander = 1.6 * noise(u * 6, v * 3, 6, 3, 1) + 0.45 * noise(u * 24, v * 10, 24, 10, 2);
    const t = u * LINES + wander;
    const ring = Math.pow(0.5 + 0.5 * Math.sin(2 * Math.PI * t), 4);
    const fleck = noise(u * 180, v * 14, 180, 14, 3);
    return mix(light, dark, 0.45 * ring + 0.2 * fleck);
  });
}

/** Plywood edge: nine plies through the thickness (v), with thin glue lines between them. */
export function plywoodEdge(): THREE.CanvasTexture {
  const tones: Rgb[] = [hex('#e6c896'), hex('#d9b47c')];
  const glue = hex('#9a7a4e');
  const PLIES = 9;
  return paint(512, 256, (u, v) => {
    const p = v * PLIES;
    const ply = Math.min(PLIES - 1, Math.floor(p));
    const f = p - ply;
    const streak = noise(u * 64, p * 3, 64, PLIES * 3, 4);
    const c = mix(tones[ply % 2], hex('#c49a62'), 0.25 * streak);
    const atGlue = (f < 0.04 && ply > 0) || (f > 0.96 && ply < PLIES - 1);
    return atGlue ? mix(c, glue, 0.7) : c;
  }, false);
}

/** Brushed aluminium: fine streaks along the part (along v). */
export function brushedAluminum(): THREE.CanvasTexture {
  // A metal's colour is its reflectance: keep it bright, or the metal reads dark.
  const base = hex('#eef1f4');
  const dark = hex('#cdd2d7');
  return paint(512, 512, (u, v) => {
    const s = 0.6 * noise(u * 400, v * 6, 400, 6, 5) + 0.4 * noise(u * 90, v * 2, 90, 2, 6);
    return mix(base, dark, 0.35 * s);
  });
}
