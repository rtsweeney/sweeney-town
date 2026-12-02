import { wash, rgba, rng } from './kit.js';

export default {
  id: 'warp',
  name: 'Warp',
  how: 'A 3D starfield flown through at a speed set by loudness, with a jump on every beat. Each star is projected with x / z and y / z, so stars spread out and streak as they get close. Every star is tied to one frequency band and glows when that band is loud, and the treble spins the whole field.',
  create(g) {
    let S = new Float32Array(0);
    let n = 0;
    let spin = 0;
    const r = rng(23);
    function reset(i, far) {
      S[i * 5] = (r() * 2 - 1) * 1.2;
      S[i * 5 + 1] = (r() * 2 - 1) * 1.2;
      S[i * 5 + 2] = far ? 1 : 0.05 + r() * 0.95;
      S[i * 5 + 3] = Math.floor(r() * 24);
      S[i * 5 + 4] = Math.floor(r() * 5);
    }
    return {
      resize(w, h) {
        n = Math.round(Math.min(1400, Math.max(500, (w * h) / 1600)));
        S = new Float32Array(n * 5);
        for (let i = 0; i < n; i++) reset(i, false);
      },
      frame(f) {
        const { w, h, u, a, pal, dt, t } = f;
        wash(g, f, 0.32);
        const speed = 0.18 + 1.3 * a.level + 2.2 * f.pulse;
        spin += dt * (0.03 + 0.5 * a.treble);
        const cx = w / 2 + Math.sin(t * 0.13) * w * 0.05;
        const cy = h / 2 + Math.cos(t * 0.11) * h * 0.05;
        const fov = Math.max(w, h) * 0.45;
        const cs = Math.cos(spin);
        const sn = Math.sin(spin);
        const paths = [];
        for (let c = 0; c < 10; c++) paths.push(new Path2D());
        for (let i = 0; i < n; i++) {
          const j = i * 5;
          const x = S[j] * cs - S[j + 1] * sn;
          const y = S[j] * sn + S[j + 1] * cs;
          const z0 = S[j + 2];
          const z1 = z0 - speed * dt * 0.5;
          if (z1 <= 0.02) { reset(i, true); continue; }
          S[j + 2] = z1;
          const x0p = cx + (x / z0) * fov;
          const y0p = cy + (y / z0) * fov;
          const x1p = cx + (x / z1) * fov;
          const y1p = cy + (y / z1) * fov;
          if (x1p < -50 || x1p > w + 50 || y1p < -50 || y1p > h + 50) { reset(i, true); continue; }
          const loud = a.bands[S[j + 3]] || 0;
          const bucket = S[j + 4] * 2 + (loud > 0.45 ? 1 : 0);
          paths[bucket].moveTo(x0p, y0p);
          paths[bucket].lineTo(x1p, y1p);
        }
        g.lineCap = 'round';
        for (let c = 0; c < 10; c++) {
          const bright = c % 2;
          g.strokeStyle = rgba(pal[c >> 1], bright ? 0.95 : 0.45);
          g.lineWidth = Math.max(1, (bright ? 3.2 : 1.6) * u);
          g.stroke(paths[c]);
        }
        const core = g.createRadialGradient(cx, cy, 0, cx, cy, Math.min(w, h) * 0.25);
        core.addColorStop(0, rgba(pal[4], (0.1 + 0.35 * f.pulse) * f.flash));
        core.addColorStop(1, rgba(pal[4], 0));
        g.fillStyle = core;
        g.fillRect(0, 0, w, h);
      },
    };
  },
};
