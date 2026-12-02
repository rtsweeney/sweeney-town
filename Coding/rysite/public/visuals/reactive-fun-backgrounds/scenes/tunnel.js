import { wash, rgba } from './kit.js';

const N = 30;
const SHAPES = [6, 4, 3, 8];

export default {
  id: 'tunnel',
  name: 'Tunnel',
  how: 'Thirty polygon rings sit at evenly spaced depths and are drawn at radius 1 / depth, so they rush toward you. Loudness sets the flying speed, each beat twists the whole tunnel an eighth of a turn and steps the colours one ring deeper, and each ring gets thicker with its own frequency band. The shape changes every 32 beats.',
  create(g) {
    let travel = 0;
    let twist = 0;
    return {
      resize() {},
      frame(f) {
        const { w, h, u, a, pal, dt, t } = f;
        wash(g, f, 0.55);
        travel += dt * (0.12 + 0.9 * a.level + 0.7 * f.pulse);
        const targetTwist = (f.beats + a.phase) * (Math.PI / 4);
        twist += (targetTwist - twist) * Math.min(1, dt * 6);
        const sides = SHAPES[Math.floor(f.beats / 32) % SHAPES.length];
        const cx = w / 2 + Math.sin(t * 0.4) * w * 0.05;
        const cy = h / 2 + Math.cos(t * 0.3) * h * 0.05;
        const R0 = Math.min(w, h) * 0.09;
        g.lineJoin = 'round';
        const order = [];
        for (let k = 0; k < N; k++) {
          const z = (((k / N - travel) % 1) + 1) % 1 + 0.03;
          order.push({ k, z });
        }
        order.sort((p, q) => q.z - p.z);
        for (const { k, z } of order) {
          const rr = R0 / z;
          if (rr > Math.hypot(w, h)) continue;
          const band = a.bands[k % a.bands.length] || 0;
          const fade = Math.min(1, (1.03 - z) * 3) * Math.min(1, z * 6);
          const c = pal[(k + f.beats) % pal.length];
          const rot = twist + z * 2.2;
          g.beginPath();
          for (let s = 0; s <= sides; s++) {
            const ang = rot + (s / sides) * Math.PI * 2;
            const x = cx + Math.cos(ang) * rr;
            const y = cy + Math.sin(ang) * rr;
            if (s) g.lineTo(x, y); else g.moveTo(x, y);
          }
          g.strokeStyle = rgba(c, fade * (0.35 + 0.65 * band));
          g.lineWidth = Math.max(1, (1.5 + 10 * band) * u / Math.sqrt(z));
          g.stroke();
        }
        const glow = g.createRadialGradient(cx, cy, 0, cx, cy, R0 * 3);
        glow.addColorStop(0, rgba(pal[0], (0.25 + 0.5 * f.pulse) * f.flash));
        glow.addColorStop(1, rgba(pal[0], 0));
        g.fillStyle = glow;
        g.fillRect(cx - R0 * 3, cy - R0 * 3, R0 * 6, R0 * 6);
      },
    };
  },
};
