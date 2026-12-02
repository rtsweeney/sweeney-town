/**
 * Shared helpers for Party mode scenes.
 *
 * A scene module exports default { id, name, how, create(g) }.
 * create(g) gets the 2D context and returns { resize(w, h), frame(f) }.
 * frame(f) is called every animation frame with:
 *   f.t, f.dt         seconds since start, seconds since last frame
 *   f.w, f.h, f.u     canvas size in CSS px, and u = min(w, h) / 1000 (a size unit)
 *   f.a               audio: bands[24], bass, mid, treble, level, beat, bpm, phase, quiet
 *   f.pulse           0..1, rises quickly on each beat and decays (handy for "hits");
 *                     softer when the beat is predicted rather than heard
 *   f.beats           beats counted so far (whole number, for "every 16 beats")
 *   f.beatPos         a smooth beat clock: always increasing, 1.0 per beat, landing
 *                     on whole numbers at the beats. Use it for anything that sweeps
 *                     or turns with the music
 *   f.pal             five colours from the chosen palette
 *   f.flash           0..1 how much full-screen flashing is allowed
 *   f.pointer         {x, y, active} (secondary; party screens are hands-free)
 */

export const GROUND = '#070908';

export const PALETTES = {
  town: { name: 'Town', colors: ['#5cc398', '#86b3ec', '#f0875a', '#f0c04a', '#b89ad8'] },
  neon: { name: 'Neon', colors: ['#00f5a0', '#00b3ff', '#ff3d7f', '#ffd60a', '#b14dff'] },
  ice: { name: 'Ice', colors: ['#7df9ff', '#4cc9f0', '#4361ee', '#f72585', '#e8ecf5'] },
};

export function hexRgb(h) {
  const n = parseInt(h.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

const rgbCache = new Map();
export function rgba(hex, a) {
  let c = rgbCache.get(hex);
  if (!c) { c = hexRgb(hex); rgbCache.set(hex, c); }
  return `rgba(${c[0]},${c[1]},${c[2]},${a < 0 ? 0 : a > 1 ? 1 : a.toFixed(3)})`;
}

export function mix(hexA, hexB, t) {
  const a = hexRgb(hexA);
  const b = hexRgb(hexB);
  const m = (i) => Math.round(a[i] + (b[i] - a[i]) * t);
  return `rgb(${m(0)},${m(1)},${m(2)})`;
}

export const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a, b, t) => a + (b - a) * t;

/** Band value at position x in 0..1 (0 = bass, 1 = treble), linearly interpolated. */
export function bandAt(bands, x) {
  const p = clamp(x, 0, 1) * (bands.length - 1);
  const i = Math.floor(p);
  const fr = p - i;
  return bands[i] * (1 - fr) + (bands[Math.min(i + 1, bands.length - 1)] || 0) * fr;
}

/** Small seeded random generator (Park–Miller). */
export function rng(seed = 1) {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

/** 2D simplex noise, output roughly -1..1. */
export function makeNoise(seed = 7) {
  const r = rng(seed);
  const p = new Uint8Array(256);
  const perm = new Uint8Array(512);
  for (let i = 0; i < 256; i++) p[i] = i;
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    const t = p[i]; p[i] = p[j]; p[j] = t;
  }
  for (let i = 0; i < 512; i++) perm[i] = p[i & 255];
  const G = [[1, 1], [-1, 1], [1, -1], [-1, -1], [1, 0], [-1, 0], [0, 1], [0, -1]];
  const F2 = 0.5 * (Math.sqrt(3) - 1);
  const G2 = (3 - Math.sqrt(3)) / 6;
  return (xin, yin) => {
    const s = (xin + yin) * F2;
    const i = Math.floor(xin + s);
    const j = Math.floor(yin + s);
    const t = (i + j) * G2;
    const x0 = xin - (i - t);
    const y0 = yin - (j - t);
    const i1 = x0 > y0 ? 1 : 0;
    const j1 = 1 - i1;
    const x1 = x0 - i1 + G2;
    const y1 = y0 - j1 + G2;
    const x2 = x0 - 1 + 2 * G2;
    const y2 = y0 - 1 + 2 * G2;
    const ii = i & 255;
    const jj = j & 255;
    let n = 0;
    let tt = 0.5 - x0 * x0 - y0 * y0;
    if (tt > 0) { const g = G[perm[ii + perm[jj]] & 7]; tt *= tt; n += tt * tt * (g[0] * x0 + g[1] * y0); }
    tt = 0.5 - x1 * x1 - y1 * y1;
    if (tt > 0) { const g = G[perm[ii + i1 + perm[jj + j1]] & 7]; tt *= tt; n += tt * tt * (g[0] * x1 + g[1] * y1); }
    tt = 0.5 - x2 * x2 - y2 * y2;
    if (tt > 0) { const g = G[perm[ii + 1 + perm[jj + 1]] & 7]; tt *= tt; n += tt * tt * (g[0] * x2 + g[1] * y2); }
    return 70 * n;
  };
}

/**
 * Fill the whole canvas, optionally see-through for motion trails.
 * alpha is "per frame at 60 fps"; it's adjusted for the real frame time so
 * trails are the same length on a 30, 60 or 120 Hz screen.
 */
export function wash(g, f, alpha = 1, color = GROUND) {
  g.globalCompositeOperation = 'source-over';
  if (alpha < 1 && f.dt) alpha = 1 - Math.pow(1 - alpha, f.dt * 60);
  g.fillStyle = alpha >= 1 ? color : rgba(color, alpha);
  g.fillRect(0, 0, f.w, f.h);
}

/** An off-screen canvas for drawing at low resolution and scaling up. */
export function makeCanvas(w, h) {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h);
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}
