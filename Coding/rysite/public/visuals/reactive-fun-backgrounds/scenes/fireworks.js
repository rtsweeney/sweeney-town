import { wash, rgba, rng } from './kit.js';

export default {
  id: 'fireworks',
  name: 'Fireworks',
  how: 'Each beat launches a shell; heavy bass launches two. A shell rises against gravity and bursts at the top of its arc into 70 to 150 sparks (more when the bass is strong) that slow with air drag and fall. The treble makes the sparks glitter.',
  create(g) {
    let shells = [];
    let sparks = [];
    const r = rng(41);
    let hills = [];
    return {
      resize(w, h) {
        hills = [];
        for (let i = 0; i <= 24; i++) hills.push(h * (0.9 + 0.04 * Math.sin(i * 1.3) + 0.02 * Math.sin(i * 3.1)));
      },
      frame(f) {
        const { w, h, u, a, pal, dt } = f;
        wash(g, f, 0.22);
        const grav = h * 0.55;
        if (a.beat) {
          const count = a.bass > 0.7 ? 2 : 1;
          for (let i = 0; i < count; i++) {
            const ci = (f.beats + i * 2) % pal.length;
            const c = pal[ci];
            shells.push({ ci, ci2: (f.beats + 3) % pal.length,
              x: w * (0.15 + r() * 0.7), y: h, vx: (r() - 0.5) * w * 0.08,
              vy: -Math.sqrt(2 * grav * h * (0.45 + r() * 0.3)), c, power: 0.6 + a.bass,
            });
          }
        }
        g.globalCompositeOperation = 'lighter';
        g.lineCap = 'round';
        const keep = [];
        for (const s of shells) {
          const px = s.x;
          const py = s.y;
          s.vy += grav * dt;
          s.x += s.vx * dt;
          s.y += s.vy * dt;
          g.strokeStyle = rgba(s.c, 0.9);
          g.lineWidth = Math.max(2, 4 * u);
          g.beginPath(); g.moveTo(px, py); g.lineTo(s.x, s.y); g.stroke();
          if (s.vy > -h * 0.04) {
            const k = Math.round(70 + 80 * Math.min(1, s.power - 0.6));
            const speed = Math.min(w, h) * (0.35 + 0.25 * r()) * Math.min(1.4, s.power);
            for (let i = 0; i < k && sparks.length < 3500; i++) {
              const ang = r() * Math.PI * 2;
              const sp = speed * (0.35 + 0.65 * Math.sqrt(r()));
              sparks.push({ x: s.x, y: s.y, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp, life: 1, ci: r() < 0.3 ? s.ci2 : s.ci, d: 0.45 + r() * 0.35 });
            }
          } else keep.push(s);
        }
        shells = keep;
        // Sparks are batched into one path per colour and brightness step,
        // so thousands of them cost about twenty strokes.
        const glitter = a.treble;
        const STEPS = 4;
        const paths = [];
        for (let i = 0; i < pal.length * STEPS; i++) paths.push(new Path2D());
        sparks = sparks.filter((p) => {
          const px = p.x;
          const py = p.y;
          const drag = Math.exp(-dt * 1.8);
          p.vx *= drag;
          p.vy = p.vy * drag + grav * 0.35 * dt;
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          p.life -= dt * p.d;
          if (p.life <= 0) return false;
          const flick = glitter > 0.3 && Math.random() < glitter * 0.5 ? 1.6 : 1;
          const step = Math.min(STEPS - 1, Math.floor(p.life * flick * STEPS));
          const path = paths[p.ci * STEPS + step];
          path.moveTo(px, py);
          path.lineTo(p.x, p.y);
          return true;
        });
        for (let i = 0; i < paths.length; i++) {
          const step = i % STEPS;
          const level = (step + 1) / STEPS;
          g.strokeStyle = rgba(pal[Math.floor(i / STEPS)], level);
          g.lineWidth = Math.max(1.2, 2.6 * u * level);
          g.stroke(paths[i]);
        }
        g.globalCompositeOperation = 'source-over';
        g.fillStyle = '#020302';
        g.beginPath();
        g.moveTo(0, h);
        hills.forEach((y, i) => g.lineTo((w * i) / (hills.length - 1), y));
        g.lineTo(w, h);
        g.fill();
      },
    };
  },
};
