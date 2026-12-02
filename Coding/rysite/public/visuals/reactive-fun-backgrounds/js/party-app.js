/**
 * Party mode controller
 * ─────────────────────
 * Full-screen, hands-free, sound-first visuals for a TV.
 * - One click starts a sound source (mic, demo beat or a file) and goes fullscreen.
 * - After that there is no UI: the cursor hides and the bottom bar fades away.
 *   Move the mouse (or press a key) and the bar comes back.
 * - The bar holds the sync slider for cast-to-TV lag, scene arrows,
 *   auto-cycle and colours. Settings are remembered in localStorage.
 * - When the room goes quiet, scenes keep breathing on a slow synthetic pulse.
 *
 * URL options, handy for a bookmarked TV tab:
 *   party.html?scene=lasers&auto=0&colours=neon&sync=-150
 */

import { createAudioEngine } from './audio-engine.js';
import { createDemoBeat } from './demo-beat.js';
import { SCENES } from '../scenes/index.js';
import { PALETTES } from '../scenes/kit.js';

const AUTO_SECONDS = 75;
const BAR_HIDE_MS = 3500;
const MAX_PIXELS = 2.4e6; // keeps 4K TVs and cast tabs smooth

// ── Settings (remembered per browser) ─────────────────
const store = {
  get(key, fallback) {
    try {
      const v = localStorage.getItem('party.' + key);
      return v == null ? fallback : JSON.parse(v);
    } catch { return fallback; }
  },
  set(key, value) {
    try { localStorage.setItem('party.' + key, JSON.stringify(value)); } catch { /* private mode */ }
  },
};

const params = new URLSearchParams(location.search);
const paletteKeys = Object.keys(PALETTES);
let sceneIndex = Math.max(0, SCENES.findIndex((s) => s.id === (params.get('scene') || store.get('scene', SCENES[0].id))));
let auto = params.has('auto') ? params.get('auto') !== '0' : store.get('auto', true);
let paletteKey = paletteKeys.includes(params.get('colours')) ? params.get('colours') : store.get('palette', 'town');
if (!PALETTES[paletteKey]) paletteKey = 'town';
let delayMs = params.has('sync') ? Number(params.get('sync')) || 0 : store.get('sync', 0);
delayMs = Math.max(-500, Math.min(500, delayMs));

// ── DOM ───────────────────────────────────────────────
const $ = (id) => document.getElementById(id);
const canvas = $('stage');
const g = canvas.getContext('2d');
const fader = $('fader');
const start = $('start');
const bar = $('bar');
const ui = {
  name: $('scene-name'), how: $('scene-how'), prev: $('prev'), next: $('next'), auto: $('auto'),
  palette: $('palette'), sync: $('sync'), syncOut: $('sync-out'), source: $('source'), bpm: $('bpm'),
  fs: $('fs'), msg: $('start-msg'), input: $('input'), meter: $('meter'), meterText: $('meter-text'),
};

const engine = createAudioEngine();
const reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// ── Canvas sizing ─────────────────────────────────────
let W = 0;
let H = 0;
let scene = null;
function resize() {
  W = window.innerWidth;
  H = window.innerHeight;
  let dpr = Math.min(window.devicePixelRatio || 1, 2);
  if (W * H * dpr * dpr > MAX_PIXELS) dpr = Math.sqrt(MAX_PIXELS / (W * H));
  canvas.width = Math.round(W * dpr);
  canvas.height = Math.round(H * dpr);
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.fillStyle = '#070908';
  g.fillRect(0, 0, W, H);
  if (scene) scene.resize(W, H);
}
window.addEventListener('resize', resize);

// ── Scenes ────────────────────────────────────────────
let sceneStart = 0;
let clock = 0;
function mountScene(i) {
  sceneIndex = (i + SCENES.length) % SCENES.length;
  const def = SCENES[sceneIndex];
  scene = def.create(g);
  scene.resize(W, H);
  g.fillStyle = '#070908';
  g.fillRect(0, 0, W, H);
  sceneStart = clock;
  ui.name.textContent = def.name;
  ui.how.textContent = def.how;
  ui.how.title = def.how;
  store.set('scene', def.id);
}
let switching = false;
function goTo(i) {
  if (switching) return;
  switching = true;
  fader.classList.add('on');
  setTimeout(() => {
    mountScene(i);
    fader.classList.remove('on');
    switching = false;
  }, 320);
}

// ── Idle "breathing" when the room is quiet ───────────
// A slow synthetic 72 BPM signal the scenes drift on when nothing is heard.
// Buffers are made once and reused: allocating a new array every frame makes
// the browser pause for garbage collection now and then, which shows as a
// hitch in the animation.
const IDLE_PERIOD = 60 / 72;
let idleBeatK = 0;
const idle = { bands: new Float32Array(engine.BAND_COUNT), bass: 0, mid: 0.25, treble: 0.18, level: 0, beat: false, bpm: 72, phase: 0 };
function idleFeatures(t) {
  const breath = 0.5 + 0.5 * Math.sin((t * Math.PI * 2) / 8);
  const n = idle.bands.length;
  for (let i = 0; i < n; i++) {
    idle.bands[i] = 0.18 + 0.22 * breath * (1 - i / n) + 0.1 * Math.sin(t * 0.9 + i * 0.5) ** 2;
  }
  const k = Math.floor(t / IDLE_PERIOD);
  idle.beat = k > idleBeatK;
  idleBeatK = k;
  idle.bass = 0.25 + 0.25 * breath;
  idle.level = 0.25 + 0.1 * breath;
  idle.phase = (t / IDLE_PERIOD) % 1;
  return idle;
}
// What the scenes get: the live sound blended with the idle signal.
const mixed = { bands: new Float32Array(engine.BAND_COUNT), bass: 0, mid: 0, treble: 0, level: 0, beat: false, strength: 0, bpm: 0, confidence: 0, phase: 0, quiet: false, mode: 'none' };

// ── Smoothing between the sound and the picture ──────
// The analysis is jumpy by nature (beats are instants, tempo estimates get
// revised), so the app turns it into smooth motion before scenes see it:
//
// beatPos  A beat clock that always runs forward. It advances at the tempo
//          and is gently steered (never snapped) toward the beat grid, so
//          anything that sweeps or turns on the beat glides. Scenes used to
//          compute beats + phase themselves, which jumped back and forth by a
//          whole beat whenever a beat landed slightly before the grid said.
// pulse    The beat "hit". It rises over ~40 ms instead of in one frame, and
//          its height follows how sure the engine is (a beat coasted through
//          a breakdown is softer than one it heard).
// bpm      Eased, so a revised tempo speeds things up gradually.
const PULSE_ATTACK = 0.04;
const PULSE_DECAY = 4.5;     // per second
const STEER = 3;             // per second: how hard beatPos is pulled to the grid
let beatPos = 0;
let lastBeatClock = -1;
let bpmShown = 0;
let hit = 0;
const wrapHalf = (x) => x - Math.round(x); // -0.5..0.5

function smoothBeat(a, dt) {
  if (a.bpm) bpmShown = bpmShown ? bpmShown + (a.bpm - bpmShown) * (1 - Math.exp(-dt * 1.5)) : a.bpm;
  const rate = (bpmShown || 100) / 60; // beats per second
  if (a.beat) lastBeatClock = clock;
  // Where the beat should be: the engine's phase when it has a tempo, or
  // the time since the last heard beat when it doesn't.
  const want = a.bpm ? a.phase : lastBeatClock < 0 ? null : ((clock - lastBeatClock) * rate) % 1;
  let step = rate * dt;
  if (want !== null) step += wrapHalf(want - beatPos) * (1 - Math.exp(-dt * STEER));
  beatPos += Math.max(rate * dt * 0.25, step); // may slow down, never runs backward
}

// ── Main loop ─────────────────────────────────────────
let raf = 0;
let last = 0;
let beats = 0;
let pulse = 0;
let idleMix = 1;
let readoutTimer = 0;
const pointer = { x: 0, y: 0, active: false, lastMove: -1e9 };
const frameInfo = { t: 0, dt: 0, w: 0, h: 0, u: 1, a: mixed, pulse: 0, beats: 0, beatPos: 0, pal: null, flash: 1, pointer };

function tick(now) {
  raf = requestAnimationFrame(tick);
  const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
  last = now;
  clock += dt;

  const live = engine.read(dt, delayMs);
  const wantIdle = live.quiet || engine.mode === 'none';
  // eased in both directions: ~2 s to drift into idle, ~0.4 s back to the music
  idleMix += ((wantIdle ? 1 : 0) - idleMix) * (1 - Math.exp(-dt * (wantIdle ? 0.6 : 3)));
  const id = idleFeatures(clock);
  const m = idleMix < 0.005 ? 0 : idleMix;
  const k = 1 - m;
  for (let i = 0; i < mixed.bands.length; i++) mixed.bands[i] = (live.bands ? live.bands[i] : 0) * k + id.bands[i] * m;
  mixed.bass = live.bass * k + id.bass * m;
  mixed.mid = live.mid * k + id.mid * m;
  mixed.treble = live.treble * k + id.treble * m;
  mixed.level = live.level * k + id.level * m;
  const fromIdle = m > 0.5;
  mixed.beat = fromIdle ? id.beat : live.beat;
  mixed.strength = fromIdle ? (id.beat ? 0.45 : 0) : live.strength;
  mixed.bpm = fromIdle ? id.bpm : live.bpm;
  mixed.phase = fromIdle ? id.phase : live.phase;
  mixed.confidence = live.confidence;
  mixed.quiet = live.quiet;
  mixed.mode = live.mode;

  smoothBeat(mixed, dt);
  mixed.bpm = bpmShown && mixed.bpm ? bpmShown : mixed.bpm;
  if (mixed.beat) { beats++; hit = Math.max(hit, mixed.strength || 1); }
  hit *= Math.exp(-dt * PULSE_DECAY);
  pulse += (hit - pulse) * (1 - Math.exp(-dt / PULSE_ATTACK));

  pointer.active = clock - pointer.lastMove < 2.5;
  const f = frameInfo;
  f.t = clock; f.dt = dt; f.w = W; f.h = H; f.u = Math.min(W, H) / 1000;
  f.pulse = pulse; f.beats = beats; f.beatPos = beatPos;
  f.pal = PALETTES[paletteKey].colors;
  f.flash = reducedMotion ? 0.2 : 1;
  scene.frame(f);

  if (meterOn) { drawMeter(live); meterText(live, dt); }

  if (auto && started && !switching && clock - sceneStart > AUTO_SECONDS && (mixed.beat || clock - sceneStart > AUTO_SECONDS + 4)) {
    goTo(sceneIndex + 1);
  }

  readoutTimer -= dt;
  if (readoutTimer <= 0) {
    readoutTimer = 0.5;
    ui.bpm.textContent = live.bpm && idleMix < 0.5 ? `${Math.round(bpmShown)} BPM` : '– BPM';
    const names = { mic: 'Mic', demo: 'Demo beat', file: 'Music file', none: 'No sound' };
    ui.source.textContent = names[engine.mode] + (engine.mode !== 'none' && idleMix > 0.5 ? ' (quiet)' : '');
  }
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden) { cancelAnimationFrame(raf); raf = 0; }
  else if (!raf) { last = 0; raf = requestAnimationFrame(tick); requestWakeLock(); }
});

// ── Start ─────────────────────────────────────────────
let started = false;
function enterFullscreen() {
  const el = document.documentElement;
  const rfs = el.requestFullscreen || el.webkitRequestFullscreen;
  if (rfs && !document.fullscreenElement) {
    try { const p = rfs.call(el); if (p && p.catch) p.catch(() => {}); } catch { /* not allowed here */ }
  }
}
function toggleFullscreen() {
  if (document.fullscreenElement || document.webkitFullscreenElement) {
    (document.exitFullscreen || document.webkitExitFullscreen).call(document);
  } else enterFullscreen();
}
// The browser drops the lock when the tab is hidden; we ask again when it's back.
async function requestWakeLock() {
  if (!started || !('wakeLock' in navigator)) return;
  try { await navigator.wakeLock.request('screen'); } catch { /* not allowed now */ }
}
function begin() {
  started = true;
  start.classList.add('gone');
  sceneStart = clock;
  requestWakeLock();
  hideBarSoon();
}

$('go-mic').addEventListener('click', async () => {
  enterFullscreen();
  ui.msg.textContent = 'Asking for the microphone…';
  try {
    await startMic();
    ui.msg.textContent = '';
    begin();
  } catch {
    ui.msg.textContent = 'The microphone is blocked here. Allow it in the browser’s site settings, or play the demo beat.';
  }
});
$('go-demo').addEventListener('click', () => {
  enterFullscreen();
  engine.useDemo(createDemoBeat);
  begin();
});
$('go-file').addEventListener('change', (e) => {
  const file = e.target.files && e.target.files[0];
  if (!file) return;
  const el = new Audio(URL.createObjectURL(file));
  el.loop = true;
  try {
    engine.useElement(el);
    begin();
  } catch {
    ui.msg.textContent = 'That file could not be played.';
  }
});

// ── Sound check: what the app hears, drawn while the bar is showing ──
// Bars: the 24 bands as the scenes get them (0 = room noise, 1 = loud).
// Right-hand strip: onset strength against the beat threshold; it flashes
// when a beat fires. The text gives the raw input level, how far the
// loudest band is above the room, and the tempo with how sure it is.
let meterOn = false;
let beatFlash = 0;
const mg = ui.meter.getContext('2d');
function drawMeter(a) {
  const cw = ui.meter.clientWidth;
  const ch = ui.meter.clientHeight;
  if (!cw) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  if (ui.meter.width !== Math.round(cw * dpr)) { ui.meter.width = Math.round(cw * dpr); ui.meter.height = Math.round(ch * dpr); }
  mg.setTransform(dpr, 0, 0, dpr, 0, 0);
  mg.clearRect(0, 0, cw, ch);
  const n = a.bands ? a.bands.length : 0;
  const stripW = 46;
  const bw = (cw - stripW - 8) / Math.max(1, n);
  for (let i = 0; i < n; i++) {
    const v = a.bands[i];
    mg.fillStyle = i < 9 ? '#5cc398' : i < 16 ? '#86b3ec' : '#f0c04a';
    const bh = Math.max(1, v * (ch - 2));
    mg.fillRect(i * bw + 1, ch - bh, Math.max(1, bw - 2), bh);
  }
  // onset vs threshold
  const m = a.meter || { onset: 0, threshold: 1 };
  const x0 = cw - stripW;
  const scale = (ch - 2) / Math.max(1, m.threshold * 2);
  mg.fillStyle = '#2b2f29';
  mg.fillRect(x0, 0, 18, ch);
  mg.fillStyle = '#b0b3a9';
  const oh = Math.min(ch, m.onset * scale);
  mg.fillRect(x0 + 3, ch - oh, 12, oh);
  mg.fillStyle = '#f0875a';
  mg.fillRect(x0, ch - m.threshold * scale - 1, 18, 2);
  // beat dot
  if (a.beat) beatFlash = 1;
  beatFlash *= 0.85;
  mg.fillStyle = `rgba(240,135,90,${0.15 + 0.85 * beatFlash})`;
  mg.beginPath();
  mg.arc(cw - 12, ch / 2, 9, 0, Math.PI * 2);
  mg.fill();
}
let meterTextTimer = 0;
function meterText(a, dt) {
  meterTextTimer -= dt;
  if (meterTextTimer > 0) return;
  meterTextTimer = 0.25;
  if (engine.mode === 'none') { ui.meterText.textContent = 'No sound yet'; return; }
  const m = a.meter;
  const parts = [`${Math.round(m.inputDb)} dB in`, `${Math.max(0, Math.round(m.aboveFloorDb))} dB over the room`];
  parts.push(a.bpm ? `${Math.round(a.bpm)} BPM, ${Math.round(Math.min(1, a.confidence) * 100)}% sure` : 'finding the beat');
  ui.meterText.textContent = parts.join(' · ');
}

// Input picker. Device names only appear after mic permission is granted,
// so the list is filled when the mic starts and whenever devices change.
async function fillInputs() {
  let list = [];
  try { list = await engine.listInputs(); } catch { return; }
  const saved = store.get('input', '');
  const opts = [new Option('Default microphone', '')];
  for (const d of list) {
    if (!d.id || d.id === 'default') continue;
    opts.push(new Option(d.label, d.id));
  }
  ui.input.replaceChildren(...opts);
  ui.input.value = list.some((d) => d.id === saved) ? saved : '';
}
ui.input.addEventListener('change', async () => {
  const id = ui.input.value;
  store.set('input', id);
  try {
    await engine.useMic(id || undefined);
    if (!started) begin();
  } catch {
    ui.meterText.textContent = 'That input could not be opened.';
  }
});
if (navigator.mediaDevices && navigator.mediaDevices.addEventListener) {
  navigator.mediaDevices.addEventListener('devicechange', fillInputs);
}
async function startMic() {
  const saved = store.get('input', '');
  try {
    await engine.useMic(saved || undefined);
  } catch (e) {
    // a remembered device that's been unplugged: fall back to the default
    if (!saved) throw e;
    store.set('input', '');
    await engine.useMic();
  }
  fillInputs();
}

// ── Bottom bar: show on a jiggle, fade when left alone ─
let hideTimer = 0;
let barHeld = false;
function showBar() {
  if (!started) return;
  bar.classList.add('show');
  meterOn = true;
  document.body.classList.remove('idle');
  hideBarSoon();
}
function hideBarSoon() {
  clearTimeout(hideTimer);
  hideTimer = setTimeout(() => {
    if (barHeld) { hideBarSoon(); return; }
    bar.classList.remove('show');
    // keep drawing the meter while the bar fades out
    setTimeout(() => { if (!bar.classList.contains('show')) meterOn = false; }, 2500);
    document.body.classList.add('idle');
    if (document.activeElement && bar.contains(document.activeElement)) document.activeElement.blur();
  }, BAR_HIDE_MS);
}
let lastX = null;
let lastY = null;
window.addEventListener('pointermove', (e) => {
  pointer.x = e.clientX;
  pointer.y = e.clientY;
  // ignore the tiny phantom moves some TVs and cast receivers send
  if (lastX !== null && Math.abs(e.clientX - lastX) + Math.abs(e.clientY - lastY) > 3) {
    pointer.lastMove = clock;
    showBar();
  }
  lastX = e.clientX;
  lastY = e.clientY;
}, { passive: true });
window.addEventListener('pointerdown', showBar, { passive: true });
bar.addEventListener('pointerenter', () => { barHeld = true; });
bar.addEventListener('pointerleave', () => { barHeld = false; hideBarSoon(); });

// ── Controls ──────────────────────────────────────────
function renderControls() {
  ui.auto.setAttribute('aria-pressed', String(auto));
  ui.palette.textContent = 'Colours: ' + PALETTES[paletteKey].name;
  ui.sync.value = String(delayMs);
  ui.syncOut.textContent = (delayMs > 0 ? '+' : '') + delayMs + ' ms';
}
function setSync(v) {
  delayMs = Math.max(-500, Math.min(500, Math.round(v / 10) * 10));
  store.set('sync', delayMs);
  renderControls();
}
ui.prev.addEventListener('click', () => goTo(sceneIndex - 1));
ui.next.addEventListener('click', () => goTo(sceneIndex + 1));
ui.auto.addEventListener('click', () => { auto = !auto; store.set('auto', auto); renderControls(); });
ui.palette.addEventListener('click', () => {
  paletteKey = paletteKeys[(paletteKeys.indexOf(paletteKey) + 1) % paletteKeys.length];
  store.set('palette', paletteKey);
  renderControls();
});
ui.sync.addEventListener('input', () => setSync(Number(ui.sync.value)));
ui.fs.addEventListener('click', toggleFullscreen);

document.addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const k = e.key;
  if (!started) {
    if (k === 'Enter' && document.activeElement === document.body) $('go-mic').click();
    return;
  }
  const onControl = document.activeElement && document.activeElement !== document.body;
  if (document.activeElement === ui.input) { showBar(); return; }
  if (['ArrowRight', 'PageDown', 'MediaTrackNext', 'n', 'N'].includes(k) && document.activeElement !== ui.sync) { goTo(sceneIndex + 1); e.preventDefault(); }
  else if (['ArrowLeft', 'PageUp', 'MediaTrackPrevious'].includes(k) && document.activeElement !== ui.sync) { goTo(sceneIndex - 1); e.preventDefault(); }
  else if ((k === ' ' || k === 'Enter') && !onControl) { ui.auto.click(); e.preventDefault(); }
  else if (k === 'f' || k === 'F') toggleFullscreen();
  else if (k === 'c' || k === 'C') ui.palette.click();
  else if (k === '[') setSync(delayMs - 10);
  else if (k === ']') setSync(delayMs + 10);
  else if (k === 'm' || k === 'M') { if (engine.mode !== 'mic') startMic().catch(() => {}); }
  else if (/^[0-9]$/.test(k)) { const i = k === '0' ? 9 : Number(k) - 1; if (i < SCENES.length) goTo(i); }
  showBar();
});

// ── Go ────────────────────────────────────────────────
resize();
mountScene(sceneIndex);
renderControls();
fillInputs();
raf = requestAnimationFrame(tick);

// Exposed for testing in the console.
window.partyMode = { engine, scenes: SCENES, goTo, setSync, get scene() { return SCENES[sceneIndex].id; }, get frame() { return frameInfo; } };
