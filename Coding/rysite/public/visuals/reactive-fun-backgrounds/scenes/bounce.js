import { wash, rgba, clamp, rng } from './kit.js';

// Balls bouncing on an equalizer. Each column of the floor is one band; when
// it jumps up it kicks whatever is sitting on it, so a bass hit launches the
// balls on the left and hi-hats juggle the ones on the right.
const COLS = 24;

export default {
  id: 'bounce',
  name: 'Bounce',
  how: 'Balls of different sizes bouncing on an equalizer. Each column of the floor is one band, bass on the left and treble on the right. A rising column hands its speed to any ball resting on it, so a kick drum launches the balls on the left and hi-hats juggle the ones on the right. The balls fall under gravity, bounce off the walls and each other (heavy ones shove light ones), and squash a little when they land.',
  create(g) {
    const r = rng(7);
    const N = 26;
    const x = new Float32Array(N);
    const y = new Float32Array(N);
    const vx = new Float32Array(N);
    const vy = new Float32Array(N);
    const rad = new Float32Array(N);
    const squash = new Float32Array(N);
    const size = new Float32Array(N);
    for (let i = 0; i < N; i++) size[i] = 0.45 + Math.pow(r(), 2) * 1.4;
    const colH = new Float32Array(COLS);
    const colV = new Float32Array(COLS);
    let W = 0;
    let H = 0;
    function resize(w, h) {
      W = w; H = h;
      const u = Math.min(w, h) / 1000;
      for (let i = 0; i < N; i++) {
        rad[i] = 22 * u * size[i];
        x[i] = rad[i] + r() * (w - 2 * rad[i]);
        y[i] = r() * h * 0.5;
        vx[i] = (r() - 0.5) * 200 * u;
        vy[i] = 0;
      }
    }
    return {
      resize,
      frame(f) {
        const { w, h, u, a, pal } = f;
        if (w !== W || h !== H) resize(w, h);
        const dt = Math.min(f.dt, 1 / 30);
        wash(g, f, 0.6);
        const colW = w / COLS;
        const floor = h * 0.97;
        const reach = h * 0.42;

        // the floor: each column eases to its band; remember how fast it rose
        for (let c = 0; c < COLS; c++) {
          const target = 6 * u + a.bands[c] * reach;
          const prev = colH[c];
          colH[c] += (target - colH[c]) * (1 - Math.exp(-dt / 0.03));
          colV[c] = dt > 0 ? (colH[c] - prev) / dt : 0;
        }

        // the balls
        const grav = h * 2.4;
        for (let i = 0; i < N; i++) {
          vy[i] += grav * dt;
          vx[i] *= Math.exp(-dt * 0.15);
          x[i] += vx[i] * dt;
          y[i] += vy[i] * dt;
          const R = rad[i];
          if (x[i] < R) { x[i] = R; vx[i] = Math.abs(vx[i]) * 0.9; }
          if (x[i] > w - R) { x[i] = w - R; vx[i] = -Math.abs(vx[i]) * 0.9; }
          if (y[i] < R) { y[i] = R; vy[i] = Math.abs(vy[i]) * 0.5; }
          // the column under the ball (the tallest it overlaps)
          const c0 = clamp(Math.floor((x[i] - R * 0.7) / colW), 0, COLS - 1);
          const c1 = clamp(Math.floor((x[i] + R * 0.7) / colW), 0, COLS - 1);
          let top = Infinity;
          let rise = 0;
          for (let c = c0; c <= c1; c++) {
            const yt = floor - colH[c];
            if (yt < top) { top = yt; rise = colV[c]; }
          }
          if (y[i] + R > top) {
            y[i] = top - R;
            const impact = vy[i];
            // bounce, and take the column's upward speed with it
            vy[i] = Math.min(-Math.abs(vy[i]) * 0.62, -Math.min(rise * 1.25, h * 1.9));
            if (impact > 120 * u) squash[i] = Math.min(0.35, squash[i] + impact / (h * 3));
            // a little sideways kick so they don't stack into towers
            vx[i] += (Math.random() - 0.5) * Math.max(0, rise) * 0.3;
          }
          squash[i] *= Math.exp(-dt * 9);
        }
        // ball against ball: separate them and swap momentum along the line
        for (let i = 0; i < N; i++) {
          for (let j = i + 1; j < N; j++) {
            const dx = x[j] - x[i];
            const dy = y[j] - y[i];
            const min = rad[i] + rad[j];
            const d2 = dx * dx + dy * dy;
            if (d2 >= min * min || d2 === 0) continue;
            const d = Math.sqrt(d2);
            const nx = dx / d;
            const ny = dy / d;
            const mi = size[i] * size[i];
            const mj = size[j] * size[j];
            const over = min - d;
            x[i] -= nx * over * (mj / (mi + mj)); y[i] -= ny * over * (mj / (mi + mj));
            x[j] += nx * over * (mi / (mi + mj)); y[j] += ny * over * (mi / (mi + mj));
            const rel = (vx[j] - vx[i]) * nx + (vy[j] - vy[i]) * ny;
            if (rel >= 0) continue;
            const imp = (-(1 + 0.8) * rel) / (1 / mi + 1 / mj);
            vx[i] -= (imp / mi) * nx; vy[i] -= (imp / mi) * ny;
            vx[j] += (imp / mj) * nx; vy[j] += (imp / mj) * ny;
          }
        }

        // draw the floor
        for (let c = 0; c < COLS; c++) {
          const ch = colH[c];
          const col = pal[Math.min(4, Math.floor((c / COLS) * 5))];
          g.fillStyle = rgba(col, 0.25 + 0.6 * a.bands[c]);
          g.fillRect(c * colW + 1, floor - ch, colW - 2, ch + h);
          g.fillStyle = rgba(col, 0.95);
          g.fillRect(c * colW + 1, floor - ch, colW - 2, Math.max(2, 4 * u));
        }
        // draw the balls (squashed flat on landing, stretched when flying fast)
        for (let i = 0; i < N; i++) {
          const R = rad[i];
          const stretch = clamp(Math.abs(vy[i]) / (h * 3), 0, 0.18);
          const sy = 1 - squash[i] + stretch;
          const sx = 1 + squash[i] * 0.8 - stretch * 0.5;
          const col = pal[i % pal.length];
          g.fillStyle = rgba(col, 0.92);
          g.beginPath();
          g.ellipse(x[i], y[i] + R * (1 - sy), R * sx, R * sy, 0, 0, Math.PI * 2);
          g.fill();
          g.fillStyle = 'rgba(255,255,255,0.35)';
          g.beginPath();
          g.ellipse(x[i] - R * 0.3 * sx, y[i] + R * (1 - sy) - R * 0.35 * sy, R * 0.28 * sx, R * 0.2 * sy, -0.5, 0, Math.PI * 2);
          g.fill();
        }
      },
    };
  },
};
