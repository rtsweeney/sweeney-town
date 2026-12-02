import { wash, rgba, bandAt } from './kit.js';

export default {
  id: 'rings',
  name: 'Bass rings',
  how: 'The spectrum is wrapped around a circle: bass at the top, running down both sides to treble at the bottom, so it stays symmetric. The core swells with the bass, and each detected beat launches a ring that travels outward at a speed set by the tempo.',
  create(g) {
    let rings = [];
    let spin = 0;
    return {
      resize() {},
      frame(f) {
        const { w, h, u, a, pal } = f;
        wash(g, f);
        const cx = w / 2;
        const cy = h / 2;
        const R = Math.min(w, h) * 0.2;

        const glow = g.createRadialGradient(cx, cy, 0, cx, cy, Math.max(w, h) * 0.7);
        glow.addColorStop(0, rgba(pal[0], 0.08 + (0.2 * a.bass + 0.12 * f.pulse) * f.flash));
        glow.addColorStop(1, rgba(pal[0], 0));
        g.fillStyle = glow;
        g.fillRect(0, 0, w, h);

        if (a.beat) rings.push({ r: R * (1 + 0.3 * a.bass), life: 1, c: pal[f.beats % pal.length], wd: 10 + 30 * a.bass });
        const speed = ((a.bpm || 120) / 120) * Math.max(w, h) * 0.45;
        g.lineCap = 'round';
        rings = rings.filter((r) => (r.life -= f.dt * 0.55) > 0);
        for (const r of rings) {
          r.r += speed * f.dt;
          g.strokeStyle = rgba(r.c, r.life * 0.9);
          g.lineWidth = Math.max(1, r.wd * u * r.life);
          g.beginPath();
          g.arc(cx, cy, r.r, 0, Math.PI * 2);
          g.stroke();
        }

        spin += f.dt * (0.04 + a.mid * 0.25);
        const N = 96;
        const core = R * (0.72 + 0.35 * a.bass + 0.1 * f.pulse);
        g.lineWidth = Math.max(2, 8 * u);
        for (let i = 0; i < N; i++) {
          const x = i / N;
          const m = x <= 0.5 ? x * 2 : (1 - x) * 2; // 0 at top (bass) .. 1 at bottom (treble)
          const v = bandAt(a.bands, m);
          const ang = -Math.PI / 2 + x * Math.PI * 2 + spin;
          const r0 = core * 1.14;
          const r1 = r0 + (0.05 + v * 1.25) * R;
          g.strokeStyle = rgba(pal[Math.min(4, Math.floor(m * 4.999))], 0.45 + 0.55 * v);
          g.beginPath();
          g.moveTo(cx + Math.cos(ang) * r0, cy + Math.sin(ang) * r0);
          g.lineTo(cx + Math.cos(ang) * r1, cy + Math.sin(ang) * r1);
          g.stroke();
        }

        g.fillStyle = rgba(pal[0], 0.12 + 0.45 * a.bass);
        g.beginPath();
        g.arc(cx, cy, core, 0, Math.PI * 2);
        g.fill();
        g.strokeStyle = rgba(pal[0], 0.95);
        g.lineWidth = Math.max(2, 5 * u);
        g.stroke();
      },
    };
  },
};
