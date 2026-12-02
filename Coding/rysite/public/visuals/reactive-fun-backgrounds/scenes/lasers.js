import { wash, rgba, rng } from './kit.js';

const PATTERNS = ['fan', 'cross', 'focus', 'sheet'];

export default {
  id: 'lasers',
  name: 'Laser show',
  how: 'Five emitters behind the crowd each throw seven beams. Their aim swings on the beat grid (one full sweep every four beats), the fan opens wider with the mids, and brightness follows overall loudness. Every 16 beats the rig changes pattern: fan, cross, focus or sheet.',
  create(g) {
    let crowd = [];
    return {
      resize(w, h) {
        const r = rng(3);
        crowd = [];
        let x = -20;
        while (x < w + 20) {
          const s = 0.8 + r() * 0.5;
          crowd.push({ x, s, p: r() * Math.PI * 2, arms: r() < 0.35, lift: 0 });
          x += (28 + r() * 26) * Math.max(0.5, Math.min(w, h) / 1000) * 1.6;
        }
      },
      frame(f) {
        const { w, h, u, a, pal } = f;
        wash(g, f);
        const beatPos = f.beatPos;
        const pattern = PATTERNS[Math.floor(f.beats / 16) % PATTERNS.length];
        const E = 5;
        const B = 7;
        const ey = h * 0.8;
        const L = Math.hypot(w, h) * 1.3;
        const bright = 0.25 + 0.75 * a.level;
        const sweep = Math.sin((beatPos * Math.PI) / 2);
        const fx = w / 2 + Math.sin((beatPos * Math.PI) / 4) * w * 0.3;
        const fy = h * 0.22;

        g.globalCompositeOperation = 'lighter';
        g.lineCap = 'round';
        for (let i = 0; i < E; i++) {
          const ex = w * (i + 0.5) / E;
          const c = pal[(i + Math.floor(f.beats / 16)) % pal.length];
          let base;
          let spread;
          if (pattern === 'fan') { base = -Math.PI / 2 + 0.55 * Math.sin((beatPos * Math.PI) / 2 + i * 0.8); spread = 0.2 + 0.6 * a.mid; }
          else if (pattern === 'cross') { base = -Math.PI / 2 + (i < E / 2 ? 1 : -1) * (0.3 + 0.25 * sweep); spread = 0.12 + 0.3 * a.mid; }
          else if (pattern === 'focus') { base = Math.atan2(fy - ey, fx - ex); spread = 0.04 + 0.12 * a.mid; }
          else { base = -Math.PI / 2 + sweep * 0.9; spread = 0.9 + 0.4 * a.mid; }
          for (let k = 0; k < B; k++) {
            const ang = base + spread * (k / (B - 1) - 0.5);
            const x1 = ex + Math.cos(ang) * L;
            const y1 = ey + Math.sin(ang) * L;
            g.strokeStyle = rgba(c, 0.06 * bright + 0.05 * f.pulse);
            g.lineWidth = (16 + 20 * f.pulse) * u;
            g.beginPath(); g.moveTo(ex, ey); g.lineTo(x1, y1); g.stroke();
            g.strokeStyle = rgba(c, 0.55 * bright + 0.35 * f.pulse);
            g.lineWidth = Math.max(1.5, (2.2 + 2 * f.pulse) * u);
            g.beginPath(); g.moveTo(ex, ey); g.lineTo(x1, y1); g.stroke();
          }
          const hot = g.createRadialGradient(ex, ey, 0, ex, ey, 90 * u);
          hot.addColorStop(0, rgba(c, 0.6 * bright));
          hot.addColorStop(1, rgba(c, 0));
          g.fillStyle = hot;
          g.fillRect(ex - 90 * u, ey - 90 * u, 180 * u, 180 * u);
        }
        // haze glow, strongest on the bass
        const haze = g.createLinearGradient(0, h * 0.4, 0, h);
        haze.addColorStop(0, rgba(pal[0], 0));
        haze.addColorStop(1, rgba(pal[0], (0.05 + 0.12 * a.bass) * f.flash));
        g.fillStyle = haze;
        g.fillRect(0, h * 0.4, w, h * 0.6);
        g.globalCompositeOperation = 'source-over';

        // crowd silhouettes bouncing on the beat
        g.fillStyle = '#010201';
        g.strokeStyle = '#010201';
        g.lineCap = 'round';
        const bounceBase = Math.abs(Math.sin(Math.PI * beatPos));
        for (const p of crowd) {
          // arms go up over ~80 ms on a beat, then slowly come down
          if (a.beat && p.arms) p.want = 1;
          p.want = (p.want || 0) * Math.exp(-f.dt * 2.5);
          p.lift += (p.want - p.lift) * (1 - Math.exp(-f.dt / 0.08));
          const s = p.s * Math.max(0.5, Math.min(w, h) / 1000) * 1.6;
          const bounce = (1 - bounceBase) * 10 * s * (0.3 + a.bass) + Math.sin(f.t * 2 + p.p) * 2 * s;
          const headY = h - 78 * s + bounce;
          g.beginPath();
          g.arc(p.x, headY, 11 * s, 0, Math.PI * 2);
          g.fill();
          g.beginPath();
          g.moveTo(p.x - 20 * s, h);
          g.quadraticCurveTo(p.x - 22 * s, headY + 18 * s, p.x, headY + 15 * s);
          g.quadraticCurveTo(p.x + 22 * s, headY + 18 * s, p.x + 20 * s, h);
          g.fill();
          if (p.arms && p.lift > 0.05) {
            g.lineWidth = 7 * s;
            const up = 40 * s * p.lift;
            g.beginPath();
            g.moveTo(p.x - 14 * s, headY + 22 * s);
            g.lineTo(p.x - 22 * s, headY + 10 * s - up);
            g.moveTo(p.x + 14 * s, headY + 22 * s);
            g.lineTo(p.x + 22 * s, headY + 10 * s - up);
            g.stroke();
          }
        }
      },
    };
  },
};
