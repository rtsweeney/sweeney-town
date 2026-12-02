/**
 * Demo beat
 * ─────────
 * A tiny 124 BPM house loop synthesised with Web Audio, so Party mode can be
 * tried without a microphone. It goes through the same analyser as the mic,
 * so what you see is exactly what real music would drive.
 *
 * Pattern (16 steps per bar): kick on every quarter, clap on 2 and 4,
 * open hats on the off-beats, a rolling bassline, and a chord stab each bar.
 * Every 8th bar drops the drums for a 1-bar breakdown, then comes back in.
 */

const BPM = 124;
const STEP = 60 / BPM / 4; // sixteenth note, seconds
const BASS = [0, 0, 12, 0, 0, 0, 12, 0, 3, 0, 15, 0, 5, 0, 17, 0];
const CHORDS = [[0, 3, 7], [-2, 2, 5], [-4, 0, 3], [-5, -2, 2]];
const ROOT_HZ = 55; // A1

function hz(semi) { return ROOT_HZ * Math.pow(2, semi / 12); }

export function createDemoBeat(ctx) {
  const out = ctx.createGain();
  out.gain.value = 0.55;

  // one shared noise buffer for hats and claps
  const noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const d = noise.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;

  function kick(t) {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.frequency.setValueAtTime(150, t);
    o.frequency.exponentialRampToValueAtTime(45, t + 0.12);
    g.gain.setValueAtTime(1, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
    o.connect(g).connect(out);
    o.start(t);
    o.stop(t + 0.4);
  }

  function hiss(t, dur, freq, gainVal, q) {
    const s = ctx.createBufferSource();
    s.buffer = noise;
    const f = ctx.createBiquadFilter();
    f.type = q ? 'bandpass' : 'highpass';
    f.frequency.value = freq;
    if (q) f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(gainVal, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    s.connect(f).connect(g).connect(out);
    s.start(t, Math.random() * 0.5);
    s.stop(t + dur + 0.02);
  }

  function bass(t, semi) {
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.value = hz(semi);
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(900, t);
    f.frequency.exponentialRampToValueAtTime(180, t + STEP * 1.6);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.32, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + STEP * 1.8);
    o.connect(f).connect(g).connect(out);
    o.start(t);
    o.stop(t + STEP * 2);
  }

  function stab(t, chord, len) {
    for (const semi of chord) {
      const o = ctx.createOscillator();
      o.type = 'square';
      o.frequency.value = hz(semi + 36);
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = 2400;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.06, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, t + len);
      o.connect(f).connect(g).connect(out);
      o.start(t);
      o.stop(t + len + 0.05);
    }
  }

  let step = 0;
  let nextTime = ctx.currentTime + 0.1;
  function schedule() {
    while (nextTime < ctx.currentTime + 0.15) {
      const s16 = step % 16;
      const bar = Math.floor(step / 16);
      const breakdown = bar % 8 === 7;
      const chord = CHORDS[bar % CHORDS.length];
      if (!breakdown) {
        if (s16 % 4 === 0) kick(nextTime);
        if (s16 % 4 === 2) hiss(nextTime, 0.09, 8000, 0.22);
        if (s16 === 4 || s16 === 12) hiss(nextTime, 0.18, 1500, 0.5, 0.8);
        if (BASS[s16] || s16 % 2 === 0) bass(nextTime, BASS[s16] + chord[0]);
      }
      if (s16 === 0) stab(nextTime, chord, breakdown ? STEP * 14 : STEP * 3);
      if (s16 === 10 && !breakdown) stab(nextTime, chord, STEP * 2);
      step++;
      nextTime += STEP;
    }
  }
  schedule();
  const timer = setInterval(schedule, 25);

  return {
    output: out,
    stop() {
      clearInterval(timer);
      try { out.disconnect(); } catch { /* already gone */ }
    },
  };
}
