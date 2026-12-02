import { wash, rgba, makeNoise, clamp } from './kit.js';

export default {
  id: 'airflow',
  name: 'Airflow',
  how: 'Air streams past a round obstacle using potential flow past a cylinder: a uniform wind plus a doublet at the obstacle, so the flow speeds up over its top and bottom and stalls at its nose. The bass sets the wind speed, the treble stirs in turbulence, and every beat puffs the obstacle bigger. Colour shows local speed: blue is slow, green is the free stream, gold and orange are faster.',
  create(g) {
    const noise = makeNoise(17);
    let P = new Float32Array(0);
    let n = 0;
    let U = 0;
    let cxS = null;
    let cyS = null;
    function spawn(i, w, h, anywhere) {
      P[i * 4] = anywhere ? Math.random() * w : -Math.random() * 40;
      P[i * 4 + 1] = Math.random() * h;
      P[i * 4 + 2] = 0;
      P[i * 4 + 3] = 0;
    }
    return {
      resize(w, h) {
        n = Math.round(clamp((w * h) / 900, 700, 2600));
        P = new Float32Array(n * 4);
        for (let i = 0; i < n; i++) spawn(i, w, h, true);
      },
      frame(f) {
        const { w, h, u, a, pal, dt, t } = f;
        wash(g, f, 0.4);
        U += ((60 + 520 * a.bass + 160 * a.level) * u * 1.4 - U) * Math.min(1, dt * 4);
        // the filter drifts on its own, or follows the mouse; either way it
        // glides there rather than jumping when the mouse starts or stops
        const tx = f.pointer.active ? f.pointer.x : w * 0.42 + Math.sin(t * 0.21) * w * 0.06;
        const ty = f.pointer.active ? f.pointer.y : h * 0.5 + Math.sin(t * 0.33) * h * 0.08;
        const ease = cxS === null ? 1 : 1 - Math.exp(-dt * 5);
        cxS = cxS === null ? tx : cxS + (tx - cxS) * ease;
        cyS = cyS === null ? ty : cyS + (ty - cyS) * ease;
        const cx = cxS;
        const cy = cyS;
        const R = Math.min(w, h) * (0.11 + 0.035 * a.bass + 0.045 * f.pulse);
        const R2 = R * R;
        const turb = U * (0.12 + 0.7 * a.treble);
        const k = 0.0025 / Math.max(0.4, u);
        const paths = [new Path2D(), new Path2D(), new Path2D(), new Path2D()];
        for (let i = 0; i < n; i++) {
          const j = i * 4;
          let x = P[j];
          let y = P[j + 1];
          let dx = x - cx;
          let dy = y - cy;
          let r2 = dx * dx + dy * dy;
          if (r2 < R2) {
            const s = R / Math.sqrt(r2 + 1e-6);
            x = cx + dx * s * 1.01; y = cy + dy * s * 1.01;
            dx = x - cx; dy = y - cy; r2 = dx * dx + dy * dy;
          }
          const r4 = r2 * r2;
          let vx = U * (1 - (R2 * (dx * dx - dy * dy)) / r4);
          let vy = (-U * 2 * R2 * dx * dy) / r4;
          vx += turb * noise(x * k, y * k + t * 0.4);
          vy += turb * noise(x * k + 40, y * k - t * 0.4);
          x += vx * dt;
          y += vy * dt;
          if (x > w + 20 || y < -30 || y > h + 30) { spawn(i, w, h, false); continue; }
          P[j] = x; P[j + 1] = y;
          const sp = Math.hypot(vx, vy) / Math.max(1, U);
          const b = sp < 0.75 ? 0 : sp < 1.15 ? 1 : sp < 1.5 ? 2 : 3;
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
        // the obstacle: a round pleated filter cartridge, seen end on
        g.fillStyle = '#0d110f';
        g.beginPath(); g.arc(cx, cy, R, 0, Math.PI * 2); g.fill();
        g.strokeStyle = rgba(pal[0], 0.35 + 0.5 * f.pulse);
        g.lineWidth = Math.max(1, 1.6 * u);
        g.beginPath();
        const pleats = 36;
        for (let i = 0; i <= pleats * 2; i++) {
          const ang = (i / (pleats * 2)) * Math.PI * 2;
          const rr = i % 2 ? R * 0.92 : R * 0.7;
          const px = cx + Math.cos(ang) * rr;
          const py = cy + Math.sin(ang) * rr;
          if (i) g.lineTo(px, py); else g.moveTo(px, py);
        }
        g.stroke();
        g.strokeStyle = rgba(pal[0], 0.9);
        g.lineWidth = Math.max(2, 4 * u);
        g.beginPath(); g.arc(cx, cy, R, 0, Math.PI * 2); g.stroke();
      },
    };
  },
};
