import { wash, rgba, bandAt } from './kit.js';

const ROWS = 34;
const PTS = 72;

export default {
  id: 'ridgeline',
  name: 'Ridgeline',
  how: 'A spectrogram drawn as stacked ridges, the way pulsar plots are drawn. Thirty times a second the current spectrum becomes a new ridge at the front, mirrored so bass peaks in the middle and treble trails off to the edges. Older ridges move back and fade, so you see the last second of music as a mountain range.',
  create(g) {
    const rows = [];
    let acc = 0;
    let pendingBeat = false;
    return {
      resize() {},
      frame(f) {
        const { w, h, u, a, pal, dt } = f;
        wash(g, f);
        acc += dt;
        if (a.beat) pendingBeat = true;
        if (acc > 1 / 30 || rows.length === 0) {
          acc = Math.min(acc - 1 / 30, 1 / 30);
          if (acc < 0) acc = 0;
          // reuse the array of the ridge that falls off the back
          const r = rows.length >= ROWS ? rows.shift().v : new Float32Array(PTS);
          for (let i = 0; i < PTS; i++) {
            const x = i / (PTS - 1);
            const m = Math.abs(2 * x - 1); // 0 centre .. 1 edge
            const env = Math.pow(Math.sin(Math.PI * x), 1.6);
            r[i] = bandAt(a.bands, m * 0.95) * env + 0.04 * env * Math.random() * (0.3 + a.treble);
          }
          rows.push({ v: r, beat: pendingBeat });
          pendingBeat = false;
        }
        const y0 = h * 0.16;
        const y1 = h * 0.9;
        const gap = (y1 - y0) / ROWS;
        const amp = gap * 9;
        g.lineJoin = 'round';
        // Ridges glide back continuously between new rows (rows arrive 30
        // times a second but the screen draws 60+, so stepping a whole row
        // at a time looked like judder).
        const glide = Math.min(1, acc * 30);
        for (let k = 0; k < rows.length; k++) {
          const depth = (rows.length - 1 - k + glide) / ROWS; // 0 front .. 1 back
          const base = y1 - depth * (y1 - y0);
          const span = w * (0.78 - depth * 0.3);
          const left = (w - span) / 2;
          const row = rows[k];
          g.beginPath();
          g.moveTo(left, base);
          for (let i = 0; i < PTS; i++) {
            const x = left + (span * i) / (PTS - 1);
            const y = base - row.v[i] * amp * (1 - depth * 0.35);
            if (i === 0) g.lineTo(x, y);
            else {
              const px = left + (span * (i - 1)) / (PTS - 1);
              const py = base - row.v[i - 1] * amp * (1 - depth * 0.35);
              g.quadraticCurveTo(px, py, (px + x) / 2, (py + y) / 2);
            }
          }
          g.lineTo(left + span, base);
          g.fillStyle = '#070908';
          g.fill();
          const front = 1 - depth;
          const c = row.beat ? pal[2] : k === rows.length - 1 ? pal[0] : pal[1];
          g.strokeStyle = rgba(c, 0.15 + 0.85 * front * front);
          g.lineWidth = Math.max(1, (1 + 2.5 * front) * u * 1.4);
          g.stroke();
        }
      },
    };
  },
};
