/**
 * Audio engine for Party mode
 * ───────────────────────────
 * Turns a sound source (microphone, demo beat or a music file) into a small
 * set of numbers the scenes draw from, once per frame:
 *
 *   bands[24]   loudness of 24 log-spaced bands, 40 Hz to 14 kHz, 0..1
 *   bass/mid/treble/level   averages of those bands, 0..1
 *   beat        true on the frame a beat lands
 *   bpm, phase  tempo estimate and where we are inside the current beat (0..1)
 *   quiet       true after a few seconds of near silence
 *
 * How it works, in order:
 * 1. An AnalyserNode runs an FFT (2048 samples, about 21 Hz per bin at 44.1 kHz).
 * 2. Bins are grouped into 24 bands spaced evenly in log frequency, because
 *    we hear pitch on a log scale (each octave gets about 2.4 bands).
 * 3. Auto-gain: we track the loudest recent level (the peak decays by about
 *    a quarter per second) and divide by it, so a quiet room and a loud
 *    club both fill the screen.
 * 4. Beats: "spectral flux" = how much the bass bands rose since last frame.
 *    A beat fires when flux beats its own recent average by 1.6 standard
 *    deviations and at least 220 ms have passed (caps us at ~270 BPM).
 * 5. Tempo: time gaps between recent beats are folded into 80..170 BPM and
 *    voted into a histogram. The winner is the BPM; its share of the vote
 *    is the confidence. A phase-locked grid then predicts the next beat.
 * 6. Sync: every frame of features goes into a 2-second ring buffer.
 *    - Positive delay: we read the frame from `delay` ms ago, so visuals
 *      land later (fixes speakers that play behind the analysis, such as
 *      Bluetooth).
 *    - Negative delay: we can't see the future, so we use the tempo grid to
 *      fire beats early by that much (fixes a TV that shows the picture
 *      late when you cast to it). Smooth levels stay live; only the beat
 *      hits lead. With no steady tempo, beats fall back to live.
 */

const BAND_COUNT = 24;
const F_MIN = 40;
const F_MAX = 14000;
const HISTORY_MS = 2000;
const MIN_BEAT_GAP = 0.22; // seconds
const BPM_MIN = 80;
const BPM_MAX = 170;

export function createAudioEngine() {
  let ctx = null;
  let analyser = null;
  let freq = null;
  let binLo = null;
  let binHi = null;
  let input = null; // node feeding the analyser
  let stream = null;
  let mediaEl = null;
  let demo = null;
  let mode = 'none'; // 'mic' | 'demo' | 'file' | 'none'

  const raw = new Float32Array(BAND_COUNT);
  const prevRaw = new Float32Array(BAND_COUNT);
  let peak = 0.15;
  let quietFor = 0;
  const fluxHist = [];
  const onsets = []; // seconds
  let lastOnset = -1;

  // tempo grid
  let period = 0.5;
  let gridT0 = 0;
  let confidence = 0;
  let lastFiredK = -Infinity;

  const frames = []; // ring buffer of {t, bands, bass, mid, treble, level, onset}
  let lastReadT = 0;

  function ensureContext() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      ctx = new AC();
      analyser = ctx.createAnalyser();
      analyser.fftSize = 2048;
      analyser.smoothingTimeConstant = 0.55;
      freq = new Uint8Array(analyser.frequencyBinCount);
      const hzPerBin = ctx.sampleRate / analyser.fftSize;
      binLo = new Uint16Array(BAND_COUNT);
      binHi = new Uint16Array(BAND_COUNT);
      for (let i = 0; i < BAND_COUNT; i++) {
        const f0 = F_MIN * Math.pow(F_MAX / F_MIN, i / BAND_COUNT);
        const f1 = F_MIN * Math.pow(F_MAX / F_MIN, (i + 1) / BAND_COUNT);
        binLo[i] = Math.max(1, Math.floor(f0 / hzPerBin));
        binHi[i] = Math.max(binLo[i] + 1, Math.ceil(f1 / hzPerBin));
      }
    }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }

  function disconnect() {
    if (input) { try { input.disconnect(); } catch { /* already gone */ } }
    input = null;
    if (stream) stream.getTracks().forEach((t) => t.stop());
    stream = null;
    if (mediaEl) { mediaEl.pause(); }
    if (demo) { demo.stop(); demo = null; }
    mode = 'none';
  }

  async function useMic() {
    ensureContext();
    const s = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    });
    disconnect();
    stream = s;
    input = ctx.createMediaStreamSource(s);
    input.connect(analyser); // not to the speakers: no feedback
    mode = 'mic';
  }

  function useElement(el) {
    ensureContext();
    disconnect();
    if (!el.__partySource) el.__partySource = ctx.createMediaElementSource(el);
    input = el.__partySource;
    input.connect(analyser);
    input.connect(ctx.destination);
    mediaEl = el;
    el.play();
    mode = 'file';
  }

  function useDemo(createDemo) {
    ensureContext();
    disconnect();
    demo = createDemo(ctx);
    input = demo.output;
    input.connect(analyser);
    input.connect(ctx.destination);
    mode = 'demo';
  }

  function now() { return ctx ? ctx.currentTime : performance.now() / 1000; }

  function updateTempo() {
    // Vote every pair of recent onsets (not just neighbours) into a histogram.
    const hist = new Float32Array(BPM_MAX - BPM_MIN + 1);
    let total = 0;
    for (let i = 0; i < onsets.length; i++) {
      for (let j = i + 1; j < onsets.length && j < i + 5; j++) {
        let gap = onsets[j] - onsets[i];
        if (gap < 0.2) continue;
        let bpm = 60 / gap;
        while (bpm < BPM_MIN) bpm *= 2;
        while (bpm > BPM_MAX) bpm /= 2;
        const w = 1 / (j - i); // nearer pairs count more
        for (let d = -2; d <= 2; d++) {
          const b = Math.round(bpm) + d - BPM_MIN;
          if (b >= 0 && b < hist.length) {
            const v = w * Math.exp(-(d * d) / 2);
            hist[b] += v;
            total += v;
          }
        }
      }
    }
    if (total <= 0) return;
    let best = 0;
    for (let b = 1; b < hist.length; b++) if (hist[b] > hist[best]) best = b;
    // refine with neighbours
    const a = hist[best - 1] || 0;
    const c = hist[best + 1] || 0;
    const offset = (c - a) / (2 * Math.max(1e-6, 2 * hist[best] - a - c));
    const bpm = BPM_MIN + best + Math.max(-0.5, Math.min(0.5, offset));
    const conf = Math.min(1, (hist[best] * 5) / total);
    period = period * 0.7 + (60 / bpm) * 0.3;
    confidence = confidence * 0.7 + conf * 0.3;
  }

  function lockPhase(t) {
    // Nudge the beat grid toward the onset we just heard.
    if (!gridT0) { gridT0 = t; return; }
    const k = Math.round((t - gridT0) / period);
    const predicted = gridT0 + k * period;
    const err = t - predicted;
    if (Math.abs(err) < period * 0.3) gridT0 += err * 0.25;
    else if (confidence < 0.35) gridT0 = t;
  }

  /** Analyse one frame. Call every animation frame. */
  function analyse(dt) {
    const t = now();
    let bass = 0, mid = 0, treble = 0, level = 0, onset = false;
    const bands = new Float32Array(BAND_COUNT);

    if (analyser && mode !== 'none') {
      analyser.getByteFrequencyData(freq);
      let loudest = 0;
      for (let i = 0; i < BAND_COUNT; i++) {
        let s = 0;
        for (let b = binLo[i]; b < binHi[i]; b++) s += freq[b];
        const v = s / ((binHi[i] - binLo[i]) * 255);
        prevRaw[i] = raw[i];
        raw[i] = v;
        if (v > loudest) loudest = v;
      }
      // auto-gain
      peak = Math.max(loudest, peak * Math.exp(-dt * 0.3), 0.06);
      const gain = 1 / peak;
      for (let i = 0; i < BAND_COUNT; i++) {
        // gentle curve so mid-level sound still looks lively
        bands[i] = Math.min(1, Math.pow(raw[i] * gain, 1.4));
      }
      for (let i = 0; i < 5; i++) bass += bands[i] / 5;
      for (let i = 5; i < 15; i++) mid += bands[i] / 10;
      for (let i = 15; i < BAND_COUNT; i++) treble += bands[i] / 9;
      level = bass * 0.45 + mid * 0.35 + treble * 0.2;

      // beat: spectral flux on the bass bands
      let flux = 0;
      for (let i = 0; i < 6; i++) flux += Math.max(0, raw[i] - prevRaw[i]);
      fluxHist.push(flux);
      if (fluxHist.length > 50) fluxHist.shift();
      let mean = 0;
      for (const f of fluxHist) mean += f;
      mean /= fluxHist.length;
      let varc = 0;
      for (const f of fluxHist) varc += (f - mean) * (f - mean);
      const sd = Math.sqrt(varc / fluxHist.length);
      if (fluxHist.length > 20 && flux > mean + 1.6 * sd && flux > 0.1 * peak && t - lastOnset > MIN_BEAT_GAP) {
        onset = true;
        lastOnset = t;
        onsets.push(t);
        while (onsets.length && t - onsets[0] > 8) onsets.shift();
        updateTempo();
        lockPhase(t);
      }

      quietFor = loudest < 0.035 ? quietFor + dt : 0;
    } else {
      quietFor += dt;
    }
    if (t - lastOnset > 4) confidence *= Math.exp(-dt * 0.5);

    frames.push({ t, bands, bass, mid, treble, level, onset });
    while (frames.length > 2 && t - frames[0].t > HISTORY_MS / 1000) frames.shift();
    return t;
  }

  /**
   * Read the features the visuals should show now, given a sync offset in ms.
   * Returns a fresh object every call.
   */
  function read(dt, delayMs) {
    const t = analyse(dt);
    const delay = delayMs / 1000;
    let frame = frames[frames.length - 1];
    let beat = false;

    if (delay > 0) {
      const target = t - delay;
      for (let i = frames.length - 1; i >= 0; i--) {
        if (frames[i].t <= target) { frame = frames[i]; break; }
        frame = frames[0];
      }
      for (const f of frames) if (f.onset && f.t > lastReadT && f.t <= frame.t) beat = true;
      lastReadT = frame.t;
    } else {
      const lead = -delay;
      if (lead > 0 && confidence > 0.35 && gridT0) {
        const k = Math.floor((t + lead - gridT0) / period);
        if (k > lastFiredK) { if (lastFiredK !== -Infinity) beat = true; lastFiredK = k; }
      } else {
        beat = frame.onset;
        lastFiredK = gridT0 ? Math.floor((t - gridT0) / period) : -Infinity;
      }
      lastReadT = t;
    }

    // Phase follows the time the viewer is shown: behind for +delay, ahead for -delay.
    const shownT = t - delay;
    const phase = gridT0 && confidence > 0.2 ? (((shownT - gridT0) / period) % 1 + 1) % 1 : ((t * 2) % 1);

    return {
      bands: frame.bands,
      bass: frame.bass,
      mid: frame.mid,
      treble: frame.treble,
      level: frame.level,
      beat,
      bpm: confidence > 0.2 ? 60 / period : 0,
      confidence,
      phase,
      quiet: quietFor > 3,
      mode,
    };
  }

  return {
    useMic,
    useElement,
    useDemo,
    stop: disconnect,
    read,
    get mode() { return mode; },
    get context() { return ctx; },
    BAND_COUNT,
  };
}
