import { wash, rgba, bandAt, rng } from './kit.js';

// A mirror ball over a light-up dance floor. The ball turns a quarter turn
// every 8 beats, so the specks it throws on the walls glide with the music.
// The floor switches between four patterns every 8 beats.
const COLS = 9;
const ROWS = 6;

export default {
  id: 'disco',
  name: 'Disco',
  how: 'A mirror ball over a light-up dance floor. The ball turns with the beat clock, so the specks of light it throws on the walls glide in time; they sparkle harder with the treble. Two spotlights sweep across the floor on the beat. The floor changes pattern every 8 beats: a spectrum (each column is a band, lit from the front as it gets louder), a checkerboard that flips on every beat, a ripple that rolls out from the middle once per beat, and a chase that lights tiles one after another.',
  create(g) {
    const r = rng(42);
    const SPECKS = 90;
    const lon = new Float32Array(SPECKS);
    const lat = new Float32Array(SPECKS);
    const tw = new Float32Array(SPECKS);
    for (let i = 0; i < SPECKS; i++) { lon[i] = r() * Math.PI * 2; lat[i] = r(); tw[i] = r() * 10; }
    const lit = new Float32Array(COLS * ROWS); // eased tile brightness
    return {
      resize() {},
      frame(f) {
        const { w, h, u, a, pal, dt, t } = f;
        wash(g, f, 0.55);
        const turn = f.beatPos * (Math.PI / 16); // a quarter turn per 8 beats
        const bx = w / 2;
        const by = h * 0.17;
        const R = Math.min(w, h) * 0.085;
        const horizon = h * 0.58;

        // ── specks on the walls ──
        g.globalCompositeOperation = 'lighter';
        for (let i = 0; i < SPECKS; i++) {
          const L = lon[i] + turn;
          const front = Math.cos(L);
          if (front < 0) continue;
          const x = bx + Math.sin(L) * w * 0.62;
          const y = by + R + lat[i] * (horizon - by - R) * 1.05;
          const tws = 0.55 + 0.45 * Math.sin(t * (3 + 9 * a.treble) + tw[i]);
          const al = front * (0.25 + 0.5 * a.level + 0.35 * f.pulse) * tws * f.flash + 0.05;
          const s = (2 + 4 * front) * u * (1 + 0.6 * f.pulse);
          g.fillStyle = rgba(pal[i % pal.length], al);
          g.beginPath(); g.arc(x, y, Math.max(1, s * 1.6), 0, Math.PI * 2); g.fill();
        }

        // ── spotlights ──
        for (let s = 0; s < 2; s++) {
          const ox = s ? w * 0.98 : w * 0.02;
          const swing = Math.sin(f.beatPos * Math.PI * 0.25 + s * Math.PI) * 0.5 + 0.5;
          const tx = w * (s ? 0.15 + 0.55 * swing : 0.3 + 0.55 * swing);
          const ty = h * 0.86;
          const spread = w * 0.07;
          const al = (0.06 + 0.16 * a.bass + 0.12 * f.pulse) * f.flash;
          const grad = g.createLinearGradient(ox, 0, tx, ty);
          grad.addColorStop(0, rgba(pal[s ? 4 : 1], al));
          grad.addColorStop(1, rgba(pal[s ? 4 : 1], al * 0.3));
          g.fillStyle = grad;
          g.beginPath(); g.moveTo(ox, 0); g.lineTo(tx - spread, ty); g.lineTo(tx + spread, ty); g.closePath(); g.fill();
        }
        g.globalCompositeOperation = 'source-over';

        // ── the dance floor ──
        // Rows recede toward the horizon: screen y = horizon + depthScale / z.
        const zNear = 1;
        const zFar = 3.2;
        const depth = (h - horizon) * zNear * 1.08;
        const tileW = w * 0.2;
        const mode = Math.floor(f.beats / 8) % 4;
        const bi = Math.floor(f.beatPos);
        const fr = f.beatPos - bi;
        const ease = 1 - Math.exp(-dt / 0.06);
        for (let row = 0; row < ROWS; row++) {
          for (let col = 0; col < COLS; col++) {
            const front = ROWS - 1 - row; // 0 = nearest row
            let v = 0;
            if (mode === 0) {
              const m = Math.abs(col - (COLS - 1) / 2) / ((COLS - 1) / 2);
              v = bandAt(a.bands, m) * ROWS > front + 0.3 ? 1 : 0.08;
            } else if (mode === 1) {
              v = (col + row + bi) % 2 ? 0.9 : 0.06;
            } else if (mode === 2) {
              const d = Math.hypot(col - (COLS - 1) / 2, (row - (ROWS - 1) / 2) * 1.3);
              v = Math.max(0.06, 1 - Math.abs(d - fr * 6) * 0.9);
            } else {
              v = (col * ROWS + row) % 7 === bi % 7 ? 1 : 0.08 + 0.2 * a.level;
            }
            const k = row * COLS + col;
            lit[k] += (v - lit[k]) * ease;
            const z0 = zFar - ((zFar - zNear) * row) / ROWS;
            const z1 = zFar - ((zFar - zNear) * (row + 1)) / ROWS;
            const y0 = horizon + depth / z0;
            const y1 = horizon + depth / z1;
            const gap = 0.06;
            const xa = (col - COLS / 2 + gap);
            const xb = (col + 1 - COLS / 2 - gap);
            const yy0 = y0 + (y1 - y0) * gap;
            const yy1 = y1 - (y1 - y0) * gap;
            const za = z0 - (z0 - z1) * gap;
            const zb = z1 + (z0 - z1) * gap;
            const c = pal[(col + row * 2) % pal.length];
            const L = lit[k];
            g.fillStyle = rgba(c, 0.07 + 0.85 * L);
            g.beginPath();
            g.moveTo(bx + (xa * tileW) / za, yy0);
            g.lineTo(bx + (xb * tileW) / za, yy0);
            g.lineTo(bx + (xb * tileW) / zb, yy1);
            g.lineTo(bx + (xa * tileW) / zb, yy1);
            g.closePath();
            g.fill();
          }
        }

        // ── the mirror ball ──
        g.strokeStyle = 'rgba(200,200,200,0.35)';
        g.lineWidth = Math.max(1, 2 * u);
        g.beginPath(); g.moveTo(bx, 0); g.lineTo(bx, by - R); g.stroke();
        g.fillStyle = '#1a1d1c';
        g.beginPath(); g.arc(bx, by, R, 0, Math.PI * 2); g.fill();
        const BANDS = 9;
        const FACETS = 16;
        for (let b = 0; b < BANDS; b++) {
          const la0 = -Math.PI / 2 + (Math.PI * b) / BANDS;
          const la1 = la0 + Math.PI / BANDS;
          const y0 = by + Math.sin(la0) * R;
          const y1 = by + Math.sin(la1) * R;
          const r0 = Math.cos(la0) * R;
          const r1 = Math.cos(la1) * R;
          for (let q = 0; q < FACETS; q++) {
            const lo = (q / FACETS) * Math.PI * 2 + turn;
            const lo1 = lo + (Math.PI * 2) / FACETS;
            const c0 = Math.cos(lo);
            if (c0 < 0 && Math.cos(lo1) < 0) continue;
            const s0 = Math.sin(lo);
            const s1 = Math.sin(lo1);
            const shine = Math.max(0, c0) * (0.3 + 0.7 * Math.abs(Math.sin(lo * 3 + b + t * 2 * a.treble)));
            g.fillStyle = shine > 0.75 ? rgba(pal[(b + q) % pal.length], 0.5 + 0.5 * f.pulse) : `rgba(255,255,255,${(0.08 + 0.4 * shine).toFixed(3)})`;
            g.beginPath();
            g.moveTo(bx + s0 * r0, y0); g.lineTo(bx + s1 * r0, y0);
            g.lineTo(bx + s1 * r1, y1); g.lineTo(bx + s0 * r1, y1);
            g.closePath(); g.fill();
          }
        }
        const glow = g.createRadialGradient(bx, by, R * 0.5, bx, by, R * 3);
        glow.addColorStop(0, rgba(pal[3], (0.1 + 0.25 * f.pulse) * f.flash));
        glow.addColorStop(1, rgba(pal[3], 0));
        g.fillStyle = glow;
        g.fillRect(bx - R * 3, by - R * 3, R * 6, R * 6);
      },
    };
  },
};
