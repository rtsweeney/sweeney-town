import { wash, rgba, bandAt } from './kit.js';

// One wedge of shapes is drawn and then repeated: turned 6 times and mirrored
// each time, like the glass in a kaleidoscope (12 copies in all).
const SLICES = 6;
const SHAPES = 18;

export default {
  id: 'kaleido',
  name: 'Kaleidoscope',
  how: 'One slice of shapes is drawn and then copied twelve times, turned and mirrored like the mirrors in a kaleidoscope. Along the slice, each shape belongs to a band, bass near the middle and treble at the rim; its size follows that band and it swings across the slice with the beat clock. The whole pattern turns a little on every beat, zooms in on the hits, and the colours shift every 8 beats.',
  create(g) {
    const paths = [];
    return {
      resize() {},
      frame(f) {
        const { w, h, u, a, pal, t } = f;
        wash(g, f, 0.28);
        const cx = w / 2;
        const cy = h / 2;
        const Rmax = Math.hypot(w, h) * 0.55;
        const wedge = Math.PI / SLICES; // half a slice; mirroring doubles it
        const shift = Math.floor(f.beats / 8);

        // build the wedge once per frame, one path per colour
        for (let c = 0; c < pal.length; c++) paths[c] = new Path2D();
        for (let i = 0; i < SHAPES; i++) {
          const m = i / (SHAPES - 1);
          const v = bandAt(a.bands, m);
          const r = Rmax * (0.06 + 0.9 * Math.pow(m, 1.15));
          // sweep from one mirror to the other and back, two beats each way
          const swing = 0.5 + 0.5 * Math.sin(f.beatPos * Math.PI * 0.5 + i * 0.7);
          const th = wedge * (0.08 + 0.84 * swing);
          const px = Math.cos(th) * r;
          const py = Math.sin(th) * r;
          const s = (6 + 70 * v * v + 20 * f.pulse * (1 - m)) * u * (0.6 + m);
          const p = paths[(i + shift) % pal.length];
          if (i % 3 === 0) {
            p.moveTo(px + s, py);
            p.arc(px, py, s, 0, Math.PI * 2);
          } else if (i % 3 === 1) {
            p.moveTo(px + s, py); p.lineTo(px, py + s); p.lineTo(px - s, py); p.lineTo(px, py - s); p.closePath();
          } else {
            const s2 = s * 0.35;
            p.moveTo(px - s * 1.4, py - s2); p.lineTo(px + s * 1.4, py - s2);
            p.lineTo(px + s * 1.4, py + s2); p.lineTo(px - s * 1.4, py + s2); p.closePath();
          }
        }

        const spin = f.beatPos * (Math.PI / 48) + t * 0.02;
        const zoom = 1 + 0.07 * f.pulse + 0.05 * a.bass;
        g.globalCompositeOperation = 'lighter';
        for (let k = 0; k < SLICES * 2; k++) {
          g.save();
          g.translate(cx, cy);
          g.scale(zoom, zoom);
          g.rotate(spin + Math.floor(k / 2) * wedge * 2);
          if (k % 2) g.scale(1, -1);
          for (let c = 0; c < pal.length; c++) {
            g.fillStyle = rgba(pal[c], 0.22 + 0.3 * a.level);
            g.fill(paths[c]);
          }
          g.restore();
        }
        // a bright eye in the middle that throbs with the bass
        const eye = Math.min(w, h) * (0.02 + 0.035 * a.bass + 0.02 * f.pulse);
        const glow = g.createRadialGradient(cx, cy, 0, cx, cy, eye * 3);
        glow.addColorStop(0, rgba(pal[(shift + 3) % pal.length], 0.6));
        glow.addColorStop(1, rgba(pal[(shift + 3) % pal.length], 0));
        g.fillStyle = glow;
        g.fillRect(cx - eye * 3, cy - eye * 3, eye * 6, eye * 6);
        g.globalCompositeOperation = 'source-over';
      },
    };
  },
};
