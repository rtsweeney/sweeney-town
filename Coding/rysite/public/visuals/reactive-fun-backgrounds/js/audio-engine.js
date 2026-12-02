/**
 * Audio engine for Party mode
 * ───────────────────────────
 * Turns a sound source (microphone, demo beat or a music file) into a small
 * set of numbers the scenes draw from, once per frame:
 *
 *   bands[24]   how loud each of 24 bands is right now, 40 Hz to 14 kHz, 0..1
 *   bass/mid/treble/level   averages of those bands, 0..1
 *   beat        true on the frame a beat lands
 *   bpm, phase  tempo estimate and where we are inside the current beat (0..1)
 *   quiet       true after a few seconds with nothing above the room's noise
 *
 * How it works, in order:
 * 1. An AnalyserNode runs an FFT (2048 samples, about 23 Hz per bin) and
 *    gives each bin's loudness in decibels.
 * 2. Bins are grouped into 24 bands spaced evenly in log frequency, because
 *    we hear pitch on a log scale. Each band's power is averaged, then
 *    turned back into decibels.
 * 3. Noise floor: every band tracks how quiet it gets. The floor drops fast
 *    (12 dB/s) toward any new low and creeps up slowly (0.4 dB/s), so it
 *    settles on the quietest few percent of moments: the room's hum and
 *    chatter, or the gaps between kicks.
 * 4. Each band is shown as "how far above its floor", past a noise margin
 *    (wider for low bands made of few FFT bins, whose noise wobbles more),
 *    on a scale set by its own recent peak (at least 18 dB). Room noise sits at the floor and
 *    reads as zero; music jumps well above it. This replaced plain auto-gain,
 *    which scaled room noise up until it looked like music (see PARTY.md).
 * 5. Smoothing: values rise fast (about 25 ms) and fall slower (about 180 ms),
 *    like a VU meter, so shapes move fluidly instead of flickering.
 * 6. Beats: onset strength = how many dB the low and mid bands rose over the
 *    last ~35 ms, counting only bands that are clearly above their noise.
 *    A beat fires when that beats its own recent average by 1.5 standard
 *    deviations, clears an absolute minimum, and 220 ms have passed. Mids
 *    count too because laptop and phone mics barely hear below ~150 Hz.
 * 7. Tempo: time gaps between recent beats are folded into 80..170 BPM and
 *    voted into a histogram. The winner is the BPM; its share of the vote
 *    is the confidence. A phase-locked grid then predicts the next beat.
 * 8. Sync: every frame of features goes into a 2-second ring buffer.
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
const MIN_BEAT_GAP = 0.22; // seconds
const BPM_MIN = 80;
const BPM_MAX = 170;
const GRID_CONFIDENCE = 0.4; // above this, beats come from the tempo grid
// Onsets are found ~30 ms after the sound arrives (the FFT window has to
// fill). Grid beats are fired that much earlier to make up for it.
const ANALYSIS_LATENCY = 0.03;

const FLOOR_RISE = 0.4;    // dB per second the noise floor creeps up
const FLOOR_FALL = 12;     // dB per second it drops to a new low
const LEARN_TIME = 4;      // seconds after starting the mic when the floor
const LEARN_RISE = 3;      // may rise faster (dB/s) to find the room quickly
// With those two rates the floor settles near the quietest ~3% of moments.
const MIN_RANGE = 18;      // dB: the smallest span a band is stretched over
const PEAK_FALL = 4;       // dB per second a band's peak memory relaxes
const ATTACK = 0.025;      // seconds, display smoothing up
const RELEASE = 0.18;      // seconds, display smoothing down
const ONSET_LAG = 0.035;   // seconds between the frames compared for onsets
// onset weights by band: bass and low mids count most; up to ~4 kHz for kick "click"
const ONSET_W = new Float32Array(BAND_COUNT).map((_, i) => (i < 8 ? 1 : i < 13 ? 0.3 : i < 20 ? 0.15 : 0));
const ONSET_W_SUM = ONSET_W.reduce((a, b) => a + b, 0);

export function createAudioEngine() {
  let ctx = null;
  let analyser = null;
  let fdb = null;
  let binLo = null;
  let binHi = null;
  let input = null; // node feeding the analyser
  let stream = null;
  let mediaEl = null;
  let demo = null;
  let mode = 'none'; // 'mic' | 'demo' | 'file' | 'none'
  let deviceLabel = '';

  // per-band state, in dB
  const bandDb = new Float32Array(BAND_COUNT);
  const floor = new Float32Array(BAND_COUNT);
  const peakDb = new Float32Array(BAND_COUNT);
  const shown = new Float32Array(BAND_COUNT); // smoothed 0..1 values
  const margin = new Float32Array(BAND_COUNT).fill(3); // dB above the floor that still counts as noise
  let primed = false;
  // Onset comparison history: a small fixed pool of dB snapshots, reused.
  const DBH = 16;
  const dbHist = Array.from({ length: DBH }, () => ({ t: -1, db: new Float32Array(BAND_COUNT) }));
  let dbHead = 0; // index of the newest snapshot
  let quietFor = 0;
  let quietLevel = 0;   // smoothed "dB above the room", for the quiet test
  let learnFor = 0;     // seconds of fast floor learning left
  const fluxHist = new Float32Array(60); // last second of onset strength, ring
  let fluxN = 0;
  let fluxI = 0;
  let lastOnset = -1;
  const meter = { inputDb: -100, aboveFloorDb: 0, onset: 0, threshold: 0 };

  // tempo grid
  let period = 0.5;
  let gridT0 = 0;
  let confidence = 0;
  let lastBeatT = -Infinity; // shown time of the last beat fired

  // Every analysed frame is kept for HISTORY_MS so positive sync can replay
  // the past. It's a fixed ring of reused objects: nothing is allocated per
  // frame, so the garbage collector never has to pause the animation.
  const FRAME_CAP = 600; // 2 s of frames even on a 300 Hz screen (sync needs 0.5 s)
  const frames = Array.from({ length: FRAME_CAP }, () => ({
    t: -1, bands: new Float32Array(BAND_COUNT), bass: 0, mid: 0, treble: 0, level: 0, onset: false,
  }));
  let frameHead = -1; // newest
  let frameCount = 0;
  const frameAt = (age) => frames[(frameHead - age + FRAME_CAP) % FRAME_CAP]; // age 0 = newest
  let lastReadT = 0;

  function ensureContext() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      ctx = new AC();
      analyser = ctx.createAnalyser();
      analyser.fftSize = 2048;
      // Light smoothing inside the analyser keeps transients sharp for beat
      // detection; the display smoothing happens later, per band.
      analyser.smoothingTimeConstant = 0.5;
      fdb = new Float32Array(analyser.frequencyBinCount);
      const hzPerBin = ctx.sampleRate / analyser.fftSize;
      binLo = new Uint16Array(BAND_COUNT);
      binHi = new Uint16Array(BAND_COUNT);
      for (let i = 0; i < BAND_COUNT; i++) {
        const f0 = F_MIN * Math.pow(F_MAX / F_MIN, i / BAND_COUNT);
        const f1 = F_MIN * Math.pow(F_MAX / F_MIN, (i + 1) / BAND_COUNT);
        binLo[i] = Math.max(1, Math.floor(f0 / hzPerBin));
        binHi[i] = Math.max(binLo[i] + 1, Math.ceil(f1 / hzPerBin));
        // Noise wobbles more in bands made of few FFT bins (a 1-bin band
        // swings about 4 dB frame to frame), so those need a wider margin
        // before anything counts as sound.
        margin[i] = 3 + 7 / Math.sqrt(binHi[i] - binLo[i]);
      }
    }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }

  function resetLearning() {
    primed = false;
    learnFor = LEARN_TIME;
    quietFor = 0;
    fluxN = 0;
    for (const h of dbHist) h.t = -1;
    shown.fill(0);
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

  /** Start the microphone. deviceId picks a specific input (from listInputs). */
  async function useMic(deviceId) {
    ensureContext();
    const audio = { echoCancellation: false, noiseSuppression: false, autoGainControl: false };
    if (deviceId) audio.deviceId = { exact: deviceId };
    const s = await navigator.mediaDevices.getUserMedia({ audio });
    disconnect();
    stream = s;
    const track = s.getAudioTracks ? s.getAudioTracks()[0] : null;
    deviceLabel = track ? track.label : '';
    input = ctx.createMediaStreamSource(s);
    input.connect(analyser); // not to the speakers: no feedback
    if (ctx.state === 'suspended') await ctx.resume();
    mode = 'mic';
    resetLearning();
  }

  /** Audio inputs the browser will name (labels appear once mic access is granted). */
  async function listInputs() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) return [];
    const all = await navigator.mediaDevices.enumerateDevices();
    return all.filter((d) => d.kind === 'audioinput').map((d, i) => ({ id: d.deviceId, label: d.label || `Microphone ${i + 1}` }));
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
    resetLearning();
  }

  function useDemo(createDemo) {
    ensureContext();
    disconnect();
    demo = createDemo(ctx);
    input = demo.output;
    input.connect(analyser);
    input.connect(ctx.destination);
    mode = 'demo';
    resetLearning();
  }

  function now() { return ctx ? ctx.currentTime : performance.now() / 1000; }

  // ── Tempo and beat grid ─────────────────────────────
  // Onset strength is kept as a 100 Hz signal over the last 8 seconds.
  // Tempo: autocorrelate that signal. If something happens every 484 ms,
  // the signal lines up with itself shifted by 484 ms, so that shift scores
  // highest. A gentle preference for ~120 BPM breaks ties between 62 and 124.
  // Phase: slide a comb with that spacing across the signal and keep the
  // offset that collects the most onset strength. Kicks are usually the
  // strongest onsets, so the grid lands on them rather than on off-beats.
  const ODF_RATE = 100;
  const ODF_LEN = 8 * ODF_RATE;
  const odf = new Float32Array(ODF_LEN);
  let odfHead = -1; // absolute bin index of the newest bin
  let tempoTimer = 0;
  const LAG_MIN = Math.ceil((60 / BPM_MAX) * ODF_RATE);
  const LAG_MAX = Math.floor((60 / BPM_MIN) * ODF_RATE);
  const ac = new Float32Array(2 * LAG_MAX + 2);

  // A frame covers the time since the previous one, so it fills every bin in
  // that span. (Writing only one bin per frame would leave a regular pattern
  // of empty bins, 60 frames into 100 bins, which biases the tempo.)
  let odfLastT = -1;
  function odfPush(t, v) {
    const bin = Math.floor(t * ODF_RATE);
    if (odfHead < 0 || bin - odfHead > ODF_LEN) { odf.fill(0); odfHead = bin - 1; odfLastT = t; }
    const from = Math.min(bin, Math.floor(odfLastT * ODF_RATE) + 1);
    odfLastT = t;
    while (odfHead < bin) { odfHead++; odf[odfHead % ODF_LEN] = 0; }
    for (let b = Math.max(from, odfHead - ODF_LEN + 1); b <= bin; b++) {
      const i = b % ODF_LEN;
      if (v > odf[i]) odf[i] = v;
    }
  }
  const odfRaw = (abs) => (abs > odfHead || abs <= odfHead - ODF_LEN ? 0 : odf[abs % ODF_LEN]);
  // lightly smoothed (20 ms) view, so tiny timing jitter doesn't split peaks
  const odfAt = (abs) => 0.25 * odfRaw(abs - 1) + 0.5 * odfRaw(abs) + 0.25 * odfRaw(abs + 1);

  function updateTempo() {
    if (odfHead < 0) return;
    // autocorrelation over the lags we care about (and twice them)
    let mean = 0;
    for (let i = 0; i < ODF_LEN; i++) mean += odf[i];
    mean /= ODF_LEN;
    if (mean <= 1e-6) return;
    for (let lag = LAG_MIN; lag <= 2 * LAG_MAX + 1; lag++) {
      let sum = 0;
      for (let i = 0; i < ODF_LEN - lag; i++) sum += (odfAt(odfHead - i) - mean) * (odfAt(odfHead - i - lag) - mean);
      ac[lag] = sum / (ODF_LEN - lag);
    }
    let best = -1, bestScore = -Infinity, scoreSum = 0, n = 0;
    for (let lag = LAG_MIN; lag <= LAG_MAX; lag++) {
      const bpm = (60 * ODF_RATE) / lag;
      const prior = Math.exp(-0.5 * Math.pow(Math.log2(bpm / 120) / 0.8, 2));
      const score = (ac[lag] + 0.5 * Math.max(0, ac[2 * lag])) * prior;
      if (score > bestScore) { bestScore = score; best = lag; }
      scoreSum += Math.max(0, score); n++;
    }
    if (best < 0 || bestScore <= 0) { confidence *= 0.8; return; }
    // sub-bin refinement
    const y0 = ac[best - 1] || 0, y1 = ac[best], y2 = ac[best + 1] || 0;
    const d = y0 - 2 * y1 + y2;
    const lagF = best + (d < 0 ? Math.max(-0.5, Math.min(0.5, 0.5 * (y0 - y2) / d)) : 0);
    const newPeriod = lagF / ODF_RATE;
    // confidence: how far the best lag stands above the typical one
    const ratio = bestScore / Math.max(1e-9, scoreSum / n);
    const conf = Math.max(0, Math.min(1, (ratio - 1.5) / 3));
    if (Math.abs(newPeriod - period) / period < 0.06) period += (newPeriod - period) * 0.35;
    else if (conf > 0.3) period = newPeriod;
    confidence += (conf - confidence) * 0.4;

    // phase: comb over the last few beats, recent beats weigh more
    const lagI = period * ODF_RATE;
    let bestOff = 0, bestComb = -1;
    for (let off = 0; off < Math.round(lagI); off++) {
      let c = 0;
      for (let k = 0; k < 8; k++) {
        const at = Math.round(odfHead - off - k * lagI);
        const w = Math.pow(0.85, k);
        c += w * (odfAt(at) + 0.5 * (odfAt(at - 1) + odfAt(at + 1)));
      }
      if (c > bestComb) { bestComb = c; bestOff = off; }
    }
    const beatT = (odfHead - bestOff) / ODF_RATE - ANALYSIS_LATENCY;
    if (!gridT0) { gridT0 = beatT; return; }
    const k = Math.round((beatT - gridT0) / period);
    const err = beatT - (gridT0 + k * period);
    // small errors are nudged; a big, confident disagreement re-anchors
    if (Math.abs(err) < period * 0.15) gridT0 += err * 0.5;
    else if (conf > 0.35) gridT0 += err; // re-anchor (same grid numbering)
  }

  /** Analyse one frame. Call every animation frame. */
  function analyse(dt) {
    const t = now();
    let onset = false;
    frameHead = (frameHead + 1) % FRAME_CAP;
    if (frameCount < FRAME_CAP) frameCount++;
    const fr = frames[frameHead];
    const bands = fr.bands;

    if (analyser && mode !== 'none') {
      analyser.getFloatFrequencyData(fdb);
      // 1. bins -> band power in dB
      let totalPow = 0;
      for (let i = 0; i < BAND_COUNT; i++) {
        let pow = 0;
        for (let b = binLo[i]; b < binHi[i]; b++) {
          const d = fdb[b];
          if (d > -200) pow += Math.pow(10, d / 10);
        }
        totalPow += pow;
        bandDb[i] = pow > 0 ? 10 * Math.log10(pow / (binHi[i] - binLo[i])) : -160;
      }
      meter.inputDb = totalPow > 0 ? 10 * Math.log10(totalPow) : -160;

      if (!primed) {
        for (let i = 0; i < BAND_COUNT; i++) { floor[i] = bandDb[i]; peakDb[i] = bandDb[i] + MIN_RANGE; }
        primed = true;
      }

      // 2. noise floor, peak memory, and 0..1 "above the room" values
      const upK = 1 - Math.exp(-dt / ATTACK);
      const downK = 1 - Math.exp(-dt / RELEASE);
      let maxAbove = 0;
      const rise = learnFor > 0 ? LEARN_RISE : FLOOR_RISE;
      learnFor -= dt;
      for (let i = 0; i < BAND_COUNT; i++) {
        const x = bandDb[i];
        if (x < floor[i]) floor[i] = Math.max(x, floor[i] - FLOOR_FALL * dt);
        else floor[i] = Math.min(x, floor[i] + rise * dt);
        peakDb[i] = Math.max(x, peakDb[i] - PEAK_FALL * dt, floor[i] + margin[i] + MIN_RANGE);
        const above = x - floor[i] - margin[i];
        if (above > maxAbove) maxAbove = above;
        const v = Math.max(0, Math.min(1, above / (peakDb[i] - floor[i] - margin[i])));
        shown[i] += (v - shown[i]) * (v > shown[i] ? upK : downK);
        bands[i] = shown[i];
      }
      meter.aboveFloorDb = maxAbove;

      // 3. onsets: dB rise over ONSET_LAG, in bands clearly above their noise
      dbHead = (dbHead + 1) % DBH;
      dbHist[dbHead].t = t;
      dbHist[dbHead].db.set(bandDb);
      // reference = the newest snapshot at least ONSET_LAG old (or the oldest kept)
      let ref = dbHist[dbHead].db;
      for (let k = 1; k < DBH; k++) {
        const h = dbHist[(dbHead - k + DBH) % DBH];
        if (h.t < 0) break;
        ref = h.db;
        if (t - h.t >= ONSET_LAG) break;
      }
      let flux = 0;
      for (let i = 0; i < BAND_COUNT; i++) {
        if (!ONSET_W[i] || bandDb[i] < floor[i] + margin[i] + 3) continue;
        // weight each rise by how loud the band ends up (0..1 of its range):
        // a quiet note rising from silence counts less than a loud kick
        const loud = Math.min(1, (bandDb[i] - floor[i]) / (peakDb[i] - floor[i]));
        flux += ONSET_W[i] * loud * Math.max(0, bandDb[i] - ref[i]);
      }
      flux /= ONSET_W_SUM;
      fluxHist[fluxI] = flux;
      fluxI = (fluxI + 1) % fluxHist.length;
      if (fluxN < fluxHist.length) fluxN++;
      let mean = 0;
      for (let k = 0; k < fluxN; k++) mean += fluxHist[k];
      mean /= fluxN;
      let varc = 0;
      for (let k = 0; k < fluxN; k++) varc += (fluxHist[k] - mean) * (fluxHist[k] - mean);
      const thr = mean + 1.5 * Math.sqrt(varc / fluxN);
      meter.onset = flux;
      meter.threshold = Math.max(thr, 0.8);
      if (fluxN > 20 && flux > thr && flux > 0.8 && t - lastOnset > MIN_BEAT_GAP) {
        onset = true;
        lastOnset = t;
      }
      odfPush(t, Math.max(0, flux - mean));
      tempoTimer -= dt;
      if (tempoTimer <= 0) { tempoTimer = 0.25; updateTempo(); }

      // quiet = the loudest band, smoothed over ~half a second, stays within
      // a few dB of the room for 3 s (one stray click doesn't reset it)
      quietLevel += (maxAbove - quietLevel) * (1 - Math.exp(-dt / 0.5));
      quietFor = quietLevel < 4 ? quietFor + dt : 0;
    } else {
      quietFor += dt;
      for (let i = 0; i < BAND_COUNT; i++) { shown[i] *= Math.exp(-dt / RELEASE); bands[i] = shown[i]; }
    }
    if (t - lastOnset > 4) confidence *= Math.exp(-dt * 0.5);

    // Bass leans on 60..250 Hz as well as the very bottom, because small
    // mics and TV speakers barely reproduce the lowest octave.
    let bass = 0, mid = 0, treble = 0;
    for (let i = 0; i < 9; i++) bass += bands[i] / 9;
    for (let i = 9; i < 16; i++) mid += bands[i] / 7;
    for (let i = 16; i < BAND_COUNT; i++) treble += bands[i] / 8;
    const level = bass * 0.45 + mid * 0.35 + treble * 0.2;

    fr.t = t; fr.bass = bass; fr.mid = mid; fr.treble = treble; fr.level = level; fr.onset = onset;
    return t;
  }

  /**
   * Read the features the visuals should show now, given a sync offset in ms.
   * The same object is reused and updated on every call (no per-frame
   * garbage), so copy anything you want to keep.
   */
  function read(dt, delayMs) {
    const t = analyse(dt);
    const delay = delayMs / 1000;
    let frame = frameAt(0);
    let beat = false;
    let strength = 0;
    // The moment the viewer is shown: behind for +delay, ahead for -delay.
    const shownT = t - delay;

    if (delay > 0) {
      const target = t - delay;
      for (let age = 0; age < frameCount; age++) {
        frame = frameAt(age);
        if (frame.t <= target) break;
      }
    }

    if (gridT0 && confidence > GRID_CONFIDENCE) {
      // Steady tempo: beats come from the locked grid, so they land evenly on
      // the real beat and skip off-beat bass notes, hats and claps. Onsets
      // keep steering the grid (updateTempo). This also handles negative sync,
      // because shownT is then ahead of now.
      // Fire when we pass a grid point, at most once per beat. We remember
      // when the last beat was, not a beat number, so nudging the grid or
      // refining the tempo can never skip or double a beat.
      const gridPoint = gridT0 + Math.floor((shownT - gridT0) / period) * period;
      if (gridPoint > lastBeatT + period * 0.6) {
        if (shownT - gridPoint < 0.1) {
          beat = true;
          // full strength if the room is still giving us beats, softer if
          // we're coasting on the grid through a breakdown
          strength = t - lastOnset < period * 1.3 ? 1 : 0.55;
        }
        lastBeatT = gridPoint;
      }
    } else {
      if (delay > 0) {
        for (let age = 0; age < frameCount; age++) {
          const f = frameAt(age);
          if (f.t <= lastReadT) break;
          if (f.onset && f.t <= frame.t) beat = true;
        }
      } else {
        beat = frame.onset;
      }
      if (beat) { strength = 1; lastBeatT = shownT; }
    }
    lastReadT = delay > 0 ? frame.t : t;

    // Where we are between beats, 0..1. On the grid when there is one,
    // otherwise counted from the last beat we fired, so it always agrees
    // with the beats the scenes see.
    const phase = gridT0 && confidence > 0.2
      ? (((shownT - gridT0) / period) % 1 + 1) % 1
      : Math.min(0.999, Math.max(0, (shownT - lastBeatT) / period) % 1);

    out.bands = frame.bands;
    out.bass = frame.bass;
    out.mid = frame.mid;
    out.treble = frame.treble;
    out.level = frame.level;
    out.beat = beat;
    out.strength = strength;
    out.bpm = confidence > 0.2 ? 60 / period : 0;
    out.confidence = confidence;
    out.phase = phase;
    out.quiet = quietFor > 3;
    out.mode = mode;
    return out;
  }
  const out = {
    bands: null, bass: 0, mid: 0, treble: 0, level: 0, beat: false, strength: 0,
    bpm: 0, confidence: 0, phase: 0, quiet: false, mode: 'none', meter,
  };

  return {
    useMic,
    listInputs,
    useElement,
    useDemo,
    stop: disconnect,
    read,
    get mode() { return mode; },
    get context() { return ctx; },
    get deviceLabel() { return deviceLabel; },
    BAND_COUNT,
  };
}
