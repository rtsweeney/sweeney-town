import { wash, hexRgb, clamp, rng, makeNoise, makeCanvas } from './kit.js';

// A lava lamp. The blobs are metaballs: every pixel adds up r^2 / d^2 from
// each blob, and wherever the total passes 1 it's lava. Where two blobs come
// close their fields add up and they melt into one, then pull apart again.
// It's worked out on a small grid and scaled up, which also softens the edges.
const GW = 160;
const BLOBS = 9;

export default {
  id: 'lava',
  name: 'Lava lamp',
  how: 'A lava lamp made of metaballs: each blob gives off a field that fades with distance, the fields add up, and wherever the total passes a threshold it is drawn as lava, so blobs melt into each other when they meet and stretch apart again. The bass is the heater: the louder it is, the faster the blobs rise and sink. Every beat swells them so they merge more, the treble fizzes bubbles up through the glass, and the colours run from the bottom of the palette to the top.',
  create(g) {
    const r = rng(11);
    const noise = makeNoise(5);
    const hx = new Float32Array(BLOBS);
    const ph = new Float32Array(BLOBS);
    const rate = new Float32Array(BLOBS);
    const size = new Float32Array(BLOBS);
    const bx = new Float32Array(BLOBS);
    const by = new Float32Array(BLOBS);
    const br2 = new Float32Array(BLOBS);
    const stretch = new Float32Array(BLOBS);
    for (let i = 0; i < BLOBS; i++) {
      hx[i] = 0.1 + 0.8 * r();
      ph[i] = r() * Math.PI * 2;
      rate[i] = 0.12 + 0.16 * r();
      size[i] = 0.04 + 0.05 * r();
    }
    let off = null;
    let og = null;
    let img = null;
    let GH = 0;
    const bubbles = [];
    return {
      resize(w, h) {
        GH = clamp(Math.round((GW * h) / w), 40, 360);
        off = makeCanvas(GW, GH);
        og = off.getContext('2d');
        img = og.createImageData(GW, GH);
        bubbles.length = 0;
      },
      frame(f) {
        const { w, h, u, a, pal, dt, t } = f;
        if (!img) return;
        const gmin = Math.min(GW, GH);
        const heat = 0.3 + 1.6 * a.bass + 0.4 * a.level;
        for (let i = 0; i < BLOBS; i++) {
          ph[i] += dt * rate[i] * heat;
          const rr = gmin * size[i] * (1 + 0.2 * f.pulse + 0.1 * a.bass);
          br2[i] = rr * rr;
          bx[i] = GW * (hx[i] + 0.07 * noise(i * 3.1, t * 0.05));
          by[i] = GH * (0.5 - 0.42 * Math.sin(ph[i]));
          // moving blobs stretch out up and down, like real wax
          stretch[i] = 1 + 0.6 * Math.abs(Math.cos(ph[i])) * Math.min(1, heat);
        }
        const lo = hexRgb(pal[2]);
        const hi = hexRgb(pal[3]);
        const bgc = hexRgb(pal[4]);
        const D = img.data;
        const pool = GH * 0.06;
        for (let y = 0; y < GH; y++) {
          const fy = y / (GH - 1);
          // a pool of wax at the bottom and a little at the top, which the
          // blobs melt into when they arrive
          const base = 1.15 * Math.exp(-(GH - 1 - y) / pool) + 0.7 * Math.exp(-y / (pool * 0.6));
          const cr = lo[0] + (hi[0] - lo[0]) * (1 - fy);
          const cg = lo[1] + (hi[1] - lo[1]) * (1 - fy);
          const cb = lo[2] + (hi[2] - lo[2]) * (1 - fy);
          for (let x = 0; x < GW; x++) {
            let F = base;
            for (let i = 0; i < BLOBS; i++) {
              const dx = x - bx[i];
              const dy = (y - by[i]) / stretch[i];
              F += br2[i] / (dx * dx + dy * dy + 0.5);
            }
            const k = F <= 0.82 ? 0 : F >= 1.12 ? 1 : (F - 0.82) / 0.3;
            const ks = k * k * (3 - 2 * k);
            const halo = F < 1 ? 0.22 * F * F : 0.22;
            const shine = 1 + 0.25 * clamp(F - 1.6, 0, 1); // brighter in the thick middle
            const j = (y * GW + x) * 4;
            D[j] = 7 + bgc[0] * halo * 0.25 + (cr * shine - 7) * ks;
            D[j + 1] = 9 + bgc[1] * halo * 0.25 + (cg * shine - 9) * ks;
            D[j + 2] = 8 + bgc[2] * halo * 0.25 + (cb * shine - 8) * ks;
            D[j + 3] = 255;
          }
        }
        og.putImageData(img, 0, 0);
        g.imageSmoothingEnabled = true;
        g.globalCompositeOperation = 'source-over';
        g.drawImage(off, 0, 0, w, h);

        // bubbles fizzing up with the treble
        if (Math.random() < a.treble * dt * 30 && bubbles.length < 60) {
          bubbles.push({ x: Math.random() * w, y: h + 10, v: (120 + Math.random() * 200) * u, s: (2 + Math.random() * 5) * u, p: Math.random() * 6 });
        }
        g.strokeStyle = 'rgba(255,255,255,0.45)';
        g.lineWidth = Math.max(1, 1.5 * u);
        for (let i = bubbles.length - 1; i >= 0; i--) {
          const b = bubbles[i];
          b.y -= b.v * dt;
          if (b.y < -10) { bubbles.splice(i, 1); continue; }
          g.beginPath();
          g.arc(b.x + Math.sin(b.y * 0.02 + b.p) * 6 * u, b.y, Math.max(1, b.s), 0, Math.PI * 2);
          g.stroke();
        }
        // a soft glow on the beat
        if (f.pulse > 0.02) wash(g, { w, h, dt: 0 }, 0.12 * f.pulse * f.flash, pal[3]);
      },
    };
  },
};
