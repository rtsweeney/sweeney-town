import { wash, rgba, bandAt, rng } from './kit.js';

export default {
  id: 'skyline',
  name: 'Town EQ',
  how: 'Every building is one bar of a graphic equalizer: its band of the spectrum (bass on the left, treble on the right) sets how tall it stands and how many floors light up, like a VU meter. The red roof light is a peak hold that falls slowly. Searchlights sway once per two beats.',
  create(g) {
    let front = [];
    let back = [];
    let stars = [];
    function build(w, h, seed) {
      const r = rng(seed);
      const list = [];
      let x = -r() * 20;
      while (x < w) {
        const bw = w * (0.03 + r() * 0.045);
        list.push({ x, w: bw, base: 0.1 + r() * 0.16, v: 0, peak: 0, seed: Math.floor(r() * 1e6) });
        x += bw + w * (0.003 + r() * 0.006);
      }
      return list;
    }
    return {
      resize(w, h) {
        front = build(w, h, 11);
        back = build(w, h, 29);
        const r = rng(5);
        stars = Array.from({ length: 70 }, () => ({ x: r() * w, y: r() * h * 0.5, s: 0.5 + r() * 1.5, p: r() * 6 }));
      },
      frame(f) {
        const { w, h, u, a, pal, dt } = f;
        const groundY = h * 0.94;
        const sky = g.createLinearGradient(0, 0, 0, groundY);
        sky.addColorStop(0, '#060a14');
        sky.addColorStop(1, '#0d1424');
        g.fillStyle = sky;
        g.fillRect(0, 0, w, h);
        const glow = g.createLinearGradient(0, groundY - h * 0.5, 0, groundY);
        glow.addColorStop(0, rgba(pal[2], 0));
        glow.addColorStop(1, rgba(pal[2], 0.12 + 0.2 * a.bass * f.flash));
        g.fillStyle = glow;
        g.fillRect(0, groundY - h * 0.5, w, h * 0.5);

        g.fillStyle = '#e8ecf5';
        for (const s of stars) {
          g.globalAlpha = 0.25 + 0.5 * Math.abs(Math.sin(f.t * 1.5 + s.p)) * (0.4 + a.treble);
          g.fillRect(s.x, s.y, s.s * u * 2, s.s * u * 2);
        }
        g.globalAlpha = 1;
        g.fillStyle = rgba('#e8ecf5', 0.85);
        g.beginPath();
        g.arc(w * 0.84, h * 0.16, Math.min(w, h) * 0.045, 0, Math.PI * 2);
        g.fill();

        // searchlights, tempo locked
        const beatPos = f.beats + a.phase;
        g.globalCompositeOperation = 'lighter';
        [[0.28, pal[1]], [0.7, pal[0]]].forEach(([bx, c], i) => {
          const ang = -Math.PI / 2 + 0.45 * Math.sin((beatPos * Math.PI) / 2 + i * Math.PI);
          const L = h * 1.2;
          const spread = 0.05;
          const x0 = w * bx;
          g.fillStyle = rgba(c, 0.07 + 0.1 * a.level);
          g.beginPath();
          g.moveTo(x0, groundY);
          g.lineTo(x0 + Math.cos(ang - spread) * L, groundY + Math.sin(ang - spread) * L);
          g.lineTo(x0 + Math.cos(ang + spread) * L, groundY + Math.sin(ang + spread) * L);
          g.closePath();
          g.fill();
        });
        g.globalCompositeOperation = 'source-over';

        const maxH = h * 0.78;
        const cell = Math.max(7, 16 * u);
        const draw = (list, body, isBack) => {
          const lit = [new Path2D(), new Path2D(), new Path2D()];
          const dark = new Path2D();
          const beacons = new Path2D();
          g.fillStyle = body;
          for (const b of list) {
            const centre = (b.x + b.w / 2) / w;
            const target = isBack ? bandAt(a.bands, 0.15 + centre * 0.85) * 0.8 : bandAt(a.bands, centre);
            b.v = target > b.v ? b.v + (target - b.v) * 0.5 : b.v * Math.exp(-dt * 3) + target * (1 - Math.exp(-dt * 3));
            const bh = (b.base + (isBack ? 0.12 : 0)) * h + b.v * (maxH - b.base * h) * (isBack ? 0.85 : 1);
            b.peak = Math.max(bh, b.peak - dt * h * 0.12);
            const top = groundY - bh;
            g.fillRect(b.x, top, b.w, bh);
            beacons.rect(b.x + b.w / 2 - cell * 0.25, groundY - b.peak - cell * 0.6, cell * 0.5, cell * 0.35);
            const cols = Math.max(1, Math.floor((b.w - cell * 0.4) / cell));
            const pad = (b.w - cols * cell) / 2 + cell * 0.2;
            const rows = Math.floor((bh - cell * 0.6) / cell);
            const litRows = Math.round(rows * Math.min(1, b.v * 1.05));
            for (let r = 0; r < rows; r++) {
              const y = groundY - (r + 1) * cell;
              for (let c = 0; c < cols; c++) {
                const x = b.x + pad + c * cell;
                if (r < litRows) {
                  const tier = r > litRows - 2 ? 2 : r > rows * 0.55 ? 1 : 0;
                  lit[tier].rect(x, y, cell * 0.56, cell * 0.62);
                } else if (((b.seed + r * 7 + c * 13) % 11) === 0) {
                  lit[0].rect(x, y, cell * 0.56, cell * 0.62);
                } else {
                  dark.rect(x, y, cell * 0.56, cell * 0.62);
                }
              }
            }
          }
          const dim = isBack ? 0.45 : 1;
          g.fillStyle = rgba('#ffffff', 0.04);
          g.fill(dark);
          g.fillStyle = rgba(pal[3], (0.75 + 0.25 * f.pulse) * dim);
          g.fill(lit[0]);
          g.fillStyle = rgba(pal[0], (0.85 + 0.15 * f.pulse) * dim);
          g.fill(lit[1]);
          g.fillStyle = rgba(pal[2], dim);
          g.fill(lit[2]);
          if (!isBack) {
            g.fillStyle = rgba('#ff4a3d', 0.9);
            g.fill(beacons);
          }
        };
        draw(back, '#0f1520', true);
        draw(front, '#131a22', false);
        g.fillStyle = '#040506';
        g.fillRect(0, groundY, w, h - groundY);
      },
    };
  },
};
