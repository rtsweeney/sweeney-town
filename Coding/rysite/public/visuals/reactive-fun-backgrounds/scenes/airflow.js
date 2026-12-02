import { wash, rgba, makeNoise, clamp } from './kit.js';

// The obstacles: where each one lives (as a fraction of the screen), its size
// relative to the big one, which part of the music swells it, and which way it
// spins (0 = not at all). The first one follows the mouse when it moves.
const BALLS = [
  { hx: 0.36, hy: 0.5, size: 1, band: 'bass', spin: 0 },
  { hx: 0.64, hy: 0.27, size: 0.56, band: 'mid', spin: 1 },
  { hx: 0.7, hy: 0.73, size: 0.44, band: 'mid', spin: -1 },
  { hx: 0.15, hy: 0.22, size: 0.3, band: 'treble', spin: -1 },
  { hx: 0.17, hy: 0.8, size: 0.24, band: 'treble', spin: 1 },
  { hx: 0.87, hy: 0.48, size: 0.34, band: 'bass', spin: 0 },
];

export default {
  id: 'airflow',
  name: 'Airflow',
  how: 'Air streams past six round filters of different sizes. Each one is potential flow past a cylinder (a uniform wind plus a doublet at each filter), so the flow speeds up over their tops and bottoms and stalls at their noses. Some filters spin, which adds circulation around them and bends the streams up or down: the Magnus effect that makes a curveball curve. The bass sets the wind speed, the treble stirs in turbulence, and each filter swells with its own part of the music (the big ones with bass, the small ones with treble) and puffs up on the beat. Colour shows local speed: blue is slow, green is the free stream, gold and orange are faster.',
  create(g) {
    const noise = makeNoise(17);
    let P = new Float32Array(0);
    let n = 0;
    let U = 0;
    const N = BALLS.length;
    // per ball: smoothed position, radius, circulation / 2 pi, pleat angle
    const bx = new Float32Array(N);
    const by = new Float32Array(N);
    const br = new Float32Array(N);
    const bg = new Float32Array(N);
    const ang = new Float32Array(N);
    let placed = false;
    function spawn(i, w, h, anywhere) {
      P[i * 4] = anywhere ? Math.random() * w : -Math.random() * 40;
      P[i * 4 + 1] = Math.random() * h;
      P[i * 4 + 2] = 0;
      P[i * 4 + 3] = 0;
    }
    return {
      resize(w, h) {
        n = Math.round(clamp((w * h) / 800, 800, 3000));
        P = new Float32Array(n * 4);
        for (let i = 0; i < n; i++) spawn(i, w, h, true);
        placed = false;
      },
      frame(f) {
        const { w, h, u, a, pal, dt, t } = f;
        wash(g, f, 0.4);
        U += ((60 + 520 * a.bass + 160 * a.level) * u * 1.4 - U) * Math.min(1, dt * 4);
        const base = Math.min(w, h) * 0.105;
        const ease = placed ? 1 - Math.exp(-dt * 5) : 1;
        placed = true;

        // Where each filter wants to be: drifting slowly around its home, the
        // big one following the mouse. Every move is eased, never a jump.
        for (let i = 0; i < N; i++) {
          const B = BALLS[i];
          const level = B.band === 'bass' ? a.bass : B.band === 'mid' ? a.mid : a.treble;
          br[i] = base * B.size * (1 + 0.3 * level + 0.42 * f.pulse);
          let tx = w * B.hx + Math.sin(t * (0.17 + 0.05 * i) + i * 2.1) * w * 0.05;
          let ty = h * B.hy + Math.sin(t * (0.27 + 0.04 * i) + i * 1.3) * h * 0.07;
          if (i === 0 && f.pointer.active) { tx = f.pointer.x; ty = f.pointer.y; }
          bx[i] += (tx - bx[i]) * ease;
          by[i] += (ty - by[i]) * ease;
          // Spinning filters: the surface moves at a share of the wind speed.
          // Under 2x the wind the flow still parts cleanly around them.
          const share = B.spin * (0.35 + 0.6 * a.mid);
          bg[i] = U * share * br[i];
          ang[i] += ((U * share) / br[i]) * dt;
        }
        // Keep them apart: push overlapping pairs away, the smaller one more.
        for (let pass = 0; pass < 2; pass++) {
          for (let i = 0; i < N; i++) {
            for (let j = i + 1; j < N; j++) {
              const dx = bx[j] - bx[i];
              const dy = by[j] - by[i];
              const d = Math.hypot(dx, dy) || 1;
              const need = (br[i] + br[j]) * 1.3;
              if (d >= need) continue;
              const push = need - d;
              const wi = i === 0 && f.pointer.active ? 0 : BALLS[j].size / (BALLS[i].size + BALLS[j].size);
              bx[i] -= (dx / d) * push * wi; by[i] -= (dy / d) * push * wi;
              bx[j] += (dx / d) * push * (1 - wi); by[j] += (dy / d) * push * (1 - wi);
            }
          }
        }
        for (let i = 0; i < N; i++) {
          bx[i] = clamp(bx[i], br[i], w - br[i]);
          by[i] = clamp(by[i], br[i], h - br[i]);
        }

        const turb = U * (0.12 + 0.7 * a.treble);
        const k = 0.0025 / Math.max(0.4, u);
        const cap = U * 3 + 1;
        const paths = [new Path2D(), new Path2D(), new Path2D(), new Path2D()];
        for (let p = 0; p < n; p++) {
          const j = p * 4;
          let x = P[j];
          let y = P[j + 1];
          // never inside a filter: nudge out to its surface
          for (let i = 0; i < N; i++) {
            const dx = x - bx[i];
            const dy = y - by[i];
            const r2 = dx * dx + dy * dy;
            const R = br[i];
            if (r2 < R * R) {
              const s = (R * 1.01) / Math.sqrt(r2 + 1e-6);
              x = bx[i] + dx * s; y = by[i] + dy * s;
            }
          }
          // the wind, plus a doublet (and for spinners a vortex) per filter
          let vx = U;
          let vy = 0;
          for (let i = 0; i < N; i++) {
            const dx = x - bx[i];
            const dy = y - by[i];
            const r2 = dx * dx + dy * dy + 1e-3;
            const R2 = br[i] * br[i];
            const r4 = r2 * r2;
            vx -= (U * R2 * (dx * dx - dy * dy)) / r4;
            vy -= (U * 2 * R2 * dx * dy) / r4;
            if (bg[i]) {
              vx -= (bg[i] * dy) / r2;
              vy += (bg[i] * dx) / r2;
            }
          }
          vx += turb * noise(x * k, y * k + t * 0.4);
          vy += turb * noise(x * k + 40, y * k - t * 0.4);
          // where two filters' flows add up, keep the step sane
          let sp = Math.hypot(vx, vy);
          if (sp > cap) { vx *= cap / sp; vy *= cap / sp; sp = cap; }
          x += vx * dt;
          y += vy * dt;
          if (x > w + 20 || x < -60 || y < -30 || y > h + 30) { spawn(p, w, h, false); continue; }
          P[j] = x; P[j + 1] = y;
          const rel = sp / Math.max(1, U);
          const b = rel < 0.75 ? 0 : rel < 1.15 ? 1 : rel < 1.5 ? 2 : 3;
          const L = 0.045;
          paths[b].moveTo(x - vx * L, y - vy * L);
          paths[b].lineTo(x, y);
        }
        g.lineCap = 'round';
        g.lineWidth = Math.max(1.3, 2.4 * u);
        const cols = [pal[1], pal[0], pal[3], pal[2]];
        for (let b = 0; b < 4; b++) {
          g.strokeStyle = rgba(cols[b], 0.85);
          g.stroke(paths[b]);
        }

        // the filters: round pleated cartridges, seen end on
        for (let i = 0; i < N; i++) {
          const cx = bx[i];
          const cy = by[i];
          const R = br[i];
          const s = Math.sqrt(BALLS[i].size);
          const ring = i === 0 ? pal[0] : pal[(i + 1) % pal.length];
          g.fillStyle = '#0d110f';
          g.beginPath(); g.arc(cx, cy, R, 0, Math.PI * 2); g.fill();
          g.strokeStyle = rgba(ring, 0.35 + 0.5 * f.pulse);
          g.lineWidth = Math.max(1, 1.6 * u * s);
          g.beginPath();
          const pleats = Math.max(12, Math.round(36 * BALLS[i].size));
          for (let q = 0; q <= pleats * 2; q++) {
            const th = (q / (pleats * 2)) * Math.PI * 2 + ang[i];
            const rr = q % 2 ? R * 0.92 : R * 0.7;
            const px = cx + Math.cos(th) * rr;
            const py = cy + Math.sin(th) * rr;
            if (q) g.lineTo(px, py); else g.moveTo(px, py);
          }
          g.stroke();
          g.strokeStyle = rgba(ring, 0.9);
          g.lineWidth = Math.max(1.5, 4 * u * s);
          g.beginPath(); g.arc(cx, cy, R, 0, Math.PI * 2); g.stroke();
        }
      },
    };
  },
};
