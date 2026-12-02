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
  fs: $('fs'), msg: $('start-msg'),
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
const IDLE_PERIOD = 60 / 72;
let idleBeatK = 0;
function idleFeatures(t) {
  const bands = new Float32Array(engine.BAND_COUNT);
  const breath = 0.5 + 0.5 * Math.sin((t * Math.PI * 2) / 8);
  for (let i = 0; i < bands.length; i++) {
    bands[i] = 0.18 + 0.22 * breath * (1 - i / bands.length) + 0.1 * Math.sin(t * 0.9 + i * 0.5) ** 2;
  }
  const k = Math.floor(t / IDLE_PERIOD);
  const beat = k > idleBeatK;
  idleBeatK = k;
  return { bands, bass: 0.25 + 0.25 * breath, mid: 0.25, treble: 0.18, level: 0.25 + 0.1 * breath, beat, bpm: 72, phase: (t / IDLE_PERIOD) % 1 };
}

// ── Main loop ─────────────────────────────────────────
let raf = 0;
let last = 0;
let beats = 0;
let pulse = 0;
let idleMix = 1;
let readoutTimer = 0;
const pointer = { x: 0, y: 0, active: false, lastMove: -1e9 };

function tick(now) {
  raf = requestAnimationFrame(tick);
  const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
  last = now;
  clock += dt;

  let a = engine.read(dt, delayMs);
  const wantIdle = a.quiet || engine.mode === 'none';
  idleMix += ((wantIdle ? 1 : 0) - idleMix) * Math.min(1, dt * (wantIdle ? 0.6 : 4));
  const idle = idleFeatures(clock);
  if (idleMix > 0.01) {
    const m = idleMix;
    const bands = new Float32Array(a.bands.length);
    for (let i = 0; i < bands.length; i++) bands[i] = a.bands[i] * (1 - m) + idle.bands[i] * m;
    a = {
      ...a,
      bands,
      bass: a.bass * (1 - m) + idle.bass * m,
      mid: a.mid * (1 - m) + idle.mid * m,
      treble: a.treble * (1 - m) + idle.treble * m,
      level: a.level * (1 - m) + idle.level * m,
      beat: m > 0.5 ? idle.beat : a.beat,
      bpm: m > 0.5 ? idle.bpm : a.bpm,
      phase: m > 0.5 ? idle.phase : a.phase,
    };
  }
  if (a.beat) { beats++; pulse = idleMix > 0.5 ? 0.45 : 1; }
  pulse *= Math.exp(-dt * 5);

  pointer.active = clock - pointer.lastMove < 2.5;
  scene.frame({
    t: clock, dt, w: W, h: H, u: Math.min(W, H) / 1000,
    a, pulse, beats,
    pal: PALETTES[paletteKey].colors,
    flash: reducedMotion ? 0.2 : 1,
    pointer,
  });

  if (auto && started && !switching && clock - sceneStart > AUTO_SECONDS && (a.beat || clock - sceneStart > AUTO_SECONDS + 4)) {
    goTo(sceneIndex + 1);
  }

  readoutTimer -= dt;
  if (readoutTimer <= 0) {
    readoutTimer = 0.5;
    ui.bpm.textContent = a.bpm && idleMix < 0.5 ? `${Math.round(a.bpm)} BPM` : '– BPM';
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
let wakeLock = null;
async function requestWakeLock() {
  if (!started || !('wakeLock' in navigator)) return;
  try { wakeLock = await navigator.wakeLock.request('screen'); } catch { wakeLock = null; }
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
    await engine.useMic();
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

// ── Bottom bar: show on a jiggle, fade when left alone ─
let hideTimer = 0;
let barHeld = false;
function showBar() {
  if (!started) return;
  bar.classList.add('show');
  document.body.classList.remove('idle');
  hideBarSoon();
}
function hideBarSoon() {
  clearTimeout(hideTimer);
  hideTimer = setTimeout(() => {
    if (barHeld) { hideBarSoon(); return; }
    bar.classList.remove('show');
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
  if (['ArrowRight', 'PageDown', 'MediaTrackNext', 'n', 'N'].includes(k) && document.activeElement !== ui.sync) { goTo(sceneIndex + 1); e.preventDefault(); }
  else if (['ArrowLeft', 'PageUp', 'MediaTrackPrevious'].includes(k) && document.activeElement !== ui.sync) { goTo(sceneIndex - 1); e.preventDefault(); }
  else if ((k === ' ' || k === 'Enter') && !onControl) { ui.auto.click(); e.preventDefault(); }
  else if (k === 'f' || k === 'F') toggleFullscreen();
  else if (k === 'c' || k === 'C') ui.palette.click();
  else if (k === '[') setSync(delayMs - 10);
  else if (k === ']') setSync(delayMs + 10);
  else if (k === 'm' || k === 'M') { if (engine.mode !== 'mic') engine.useMic().catch(() => {}); }
  else if (/^[1-9]$/.test(k) && Number(k) <= SCENES.length) goTo(Number(k) - 1);
  showBar();
});

// ── Go ────────────────────────────────────────────────
resize();
mountScene(sceneIndex);
renderControls();
raf = requestAnimationFrame(tick);

// Exposed for testing in the console.
window.partyMode = { engine, scenes: SCENES, goTo, setSync, get scene() { return SCENES[sceneIndex].id; } };
