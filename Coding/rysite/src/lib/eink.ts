// ── The UV meter's e-ink screen, drawn the way the meter draws it ─────────────
// A port of the Adafruit GFX calls that uv_meter_v1_1.ino makes — the classic
// 5×7 font, drawCircle, fillCircle and fillTriangle (Adafruit GFX Library, BSD
// licence, © Adafruit Industries) — onto a 250 × 122 framebuffer like the 2.13"
// tri-color panel's. drawAviators() follows the sketch line for line, with its
// 32-bit float arithmetic, so the site shows what the device shows.
//
// Runs at build time: the browser only receives the finished SVG paths.

export const EINK_W = 250;
export const EINK_H = 122;

/** Path data per ink. `dither` is filled with a 2 × 1 one-pixel-on pattern. */
export interface EinkPaths {
  black: string;
  red: string;
  dither: string;
}

const WHITE = 0;
const BLACK = 1;
const RED = 2;
type Ink = typeof WHITE | typeof BLACK | typeof RED;

/** C floats are 32-bit; rounding through this keeps the lens edges identical. */
const f = Math.fround;
/** C integer division truncates toward zero. */
const idiv = (a: number, b: number) => Math.trunc(a / b);

// glcdfont.c (Adafruit GFX 1.12.1): five column bytes per character, bit 0 = the top
// row, for printable ASCII (32 to 126), as one hex string.
const FONT =
  '000000000000005f00000007000700147f147f14242a7f2a12231308646236495620500008070300001c2241000041221c00' +
  '2a1c7f1c2a08083e080800807030000808080808000060600020100804023e5149453e00427f400072494949462141494d33' +
  '1814127f1027454545393c4a49493141211109073649494936464949291e0000140000004034000000081422411414141414' +
  '004122140802015909063e415d594e7c1211127c7f494949363e414141227f4141413e7f494949417f090909013e41415173' +
  '7f0808087f00417f41002040413f017f081422417f404040407f021c027f7f0408107f3e4141413e7f090909063e4151215e' +
  '7f09192946264949493203017f01033f4040403f1f2040201f3f4038403f631408146303047804036159494d43007f414141' +
  '0204081020004141417f04020102044040404040000307080020545478407f284444383844444428384444287f3854545418' +
  '00087e090218a4a49c787f0804047800447d40002040403d007f1028440000417f40007c047804787c080404783844444438' +
  'fc1824241818242418fc7c08040408485454542404043f44243c4040207c1c2040201c3c4030403c44281028444c9090907c' +
  '4464544c440008364100000077000000413608000201020402';

function glyph(ch: string): number[] {
  const c = ch.charCodeAt(0);
  if (c < 32 || c > 126) throw new Error(`No glyph for "${ch}"`);
  const at = (c - 32) * 10;
  return [0, 1, 2, 3, 4].map((i) => parseInt(FONT.slice(at + i * 2, at + i * 2 + 2), 16));
}

class Panel {
  readonly px = new Uint8Array(EINK_W * EINK_H);
  /**
   * The lens dither, kept as spans instead of pixels: the sketch inks only even
   * columns of even rows, which is exactly a 2 × 1 pattern anchored at x = 0,
   * so one span per row draws the same pixels as ~40 separate dots. Nothing
   * draws white over a lens after its dither, so layering it under the black
   * and red paths matches the framebuffer.
   */
  readonly ditherSpans: string[] = [];

  ditherSpan(x: number, y: number, w: number) {
    if (w > 0 && y % 2 === 0) this.ditherSpans.push(`M${x} ${y}h${w}v1h-${w}z`);
  }

  pixel(x: number, y: number, c: Ink) {
    if (x >= 0 && y >= 0 && x < EINK_W && y < EINK_H) this.px[y * EINK_W + x] = c;
  }

  hline(x: number, y: number, w: number, c: Ink) {
    for (let i = 0; i < w; i++) this.pixel(x + i, y, c);
  }

  vline(x: number, y: number, h: number, c: Ink) {
    for (let i = 0; i < h; i++) this.pixel(x, y + i, c);
  }

  fillRect(x: number, y: number, w: number, h: number, c: Ink) {
    for (let j = 0; j < h; j++) this.hline(x, y + j, w, c);
  }

  drawRect(x: number, y: number, w: number, h: number, c: Ink) {
    this.hline(x, y, w, c);
    this.hline(x, y + h - 1, w, c);
    this.vline(x, y, h, c);
    this.vline(x + w - 1, y, h, c);
  }

  drawCircle(x0: number, y0: number, r: number, c: Ink) {
    let f_ = 1 - r, ddFx = 1, ddFy = -2 * r, x = 0, y = r;
    this.pixel(x0, y0 + r, c);
    this.pixel(x0, y0 - r, c);
    this.pixel(x0 + r, y0, c);
    this.pixel(x0 - r, y0, c);
    while (x < y) {
      if (f_ >= 0) { y--; ddFy += 2; f_ += ddFy; }
      x++; ddFx += 2; f_ += ddFx;
      for (const [dx, dy] of [[x, y], [-x, y], [x, -y], [-x, -y], [y, x], [-y, x], [y, -x], [-y, -x]]) {
        this.pixel(x0 + dx, y0 + dy, c);
      }
    }
  }

  /** fillCircle → fillCircleHelper(corners = 3, delta = 0), whose delta++ makes spans 2y + 1. */
  fillCircle(x0: number, y0: number, r: number, c: Ink) {
    this.vline(x0, y0 - r, 2 * r + 1, c);
    let f_ = 1 - r, ddFx = 1, ddFy = -2 * r, x = 0, y = r, px = x, py = y;
    while (x < y) {
      if (f_ >= 0) { y--; ddFy += 2; f_ += ddFy; }
      x++; ddFx += 2; f_ += ddFx;
      if (x < y + 1) {
        this.vline(x0 + x, y0 - y, 2 * y + 1, c);
        this.vline(x0 - x, y0 - y, 2 * y + 1, c);
      }
      if (y !== py) {
        this.vline(x0 + py, y0 - px, 2 * px + 1, c);
        this.vline(x0 - py, y0 - px, 2 * px + 1, c);
        py = y;
      }
      px = x;
    }
  }

  fillTriangle(x0: number, y0: number, x1: number, y1: number, x2: number, y2: number, c: Ink) {
    // Sort by y (y2 >= y1 >= y0).
    if (y0 > y1) { [y0, y1] = [y1, y0]; [x0, x1] = [x1, x0]; }
    if (y1 > y2) { [y2, y1] = [y1, y2]; [x2, x1] = [x1, x2]; }
    if (y0 > y1) { [y0, y1] = [y1, y0]; [x0, x1] = [x1, x0]; }
    if (y0 === y2) {
      let a = x0, b = x0;
      if (x1 < a) a = x1; else if (x1 > b) b = x1;
      if (x2 < a) a = x2; else if (x2 > b) b = x2;
      this.hline(a, y0, b - a + 1, c);
      return;
    }
    const dx01 = x1 - x0, dy01 = y1 - y0, dx02 = x2 - x0, dy02 = y2 - y0, dx12 = x2 - x1, dy12 = y2 - y1;
    let sa = 0, sb = 0, y = y0;
    const last = y1 === y2 ? y1 : y1 - 1;
    for (; y <= last; y++) {
      let a = x0 + idiv(sa, dy01), b = x0 + idiv(sb, dy02);
      sa += dx01; sb += dx02;
      if (a > b) [a, b] = [b, a];
      this.hline(a, y, b - a + 1, c);
    }
    sa = dx12 * (y - y1);
    sb = dx02 * (y - y0);
    for (; y <= y2; y++) {
      let a = x1 + idiv(sa, dy12), b = x0 + idiv(sb, dy02);
      sa += dx12; sb += dx02;
      if (a > b) [a, b] = [b, a];
      this.hline(a, y, b - a + 1, c);
    }
  }

  /** print() with the built-in font: each set bit is a size × size block; 6 × size advance. */
  text(x: number, y: number, s: string, size: number, c: Ink) {
    for (const ch of s) {
      glyph(ch).forEach((col, i) => {
        for (let j = 0; j < 8; j++) if ((col >> j) & 1) this.fillRect(x + i * size, y + j * size, size, size, c);
      });
      x += 6 * size;
    }
  }

  /** writeLine(): Bresenham, as Adafruit GFX does it. */
  line(x0: number, y0: number, x1: number, y1: number, c: Ink) {
    const steep = Math.abs(y1 - y0) > Math.abs(x1 - x0);
    if (steep) { [x0, y0] = [y0, x0]; [x1, y1] = [y1, x1]; }
    if (x0 > x1) { [x0, x1] = [x1, x0]; [y0, y1] = [y1, y0]; }
    const dx = x1 - x0, dy = Math.abs(y1 - y0);
    let err = idiv(dx, 2);
    const ystep = y0 < y1 ? 1 : -1;
    for (; x0 <= x1; x0++) {
      if (steep) this.pixel(y0, x0, c); else this.pixel(x0, y0, c);
      err -= dy;
      if (err < 0) { y0 += ystep; err += dx; }
    }
  }

  /** Each colour's pixels as one SVG path of horizontal runs. */
  toPaths(): EinkPaths {
    const out: Record<number, string[]> = { [BLACK]: [], [RED]: [] };
    for (let y = 0; y < EINK_H; y++) {
      let x = 0;
      while (x < EINK_W) {
        const c = this.px[y * EINK_W + x];
        let end = x + 1;
        while (end < EINK_W && this.px[y * EINK_W + end] === c) end++;
        if (c !== WHITE) out[c].push(`M${x} ${y}h${end - x}v1h-${end - x}z`);
        x = end;
      }
    }
    return { black: out[BLACK].join(''), red: out[RED].join(''), dither: this.ditherSpans.join('') };
  }
}

// ── From uv_meter_v1_1.ino ─────────────────────────────────────────────────────

/** lensShape(): a teardrop aviator lens, scanline by scanline. Mode 1 is the 25% dither. */
function lensShape(p: Panel, x: number, y: number, w: number, h: number, flip: boolean, color: Ink, mode: 0 | 1) {
  const r = f(h * f(0.24));
  for (let j = 0; j < h; j++) {
    const t = f(j / (h - 1));
    const inset = j < r ? f(r - f(Math.sqrt(f(r * r - f((r - j) * (r - j)))))) : 0;
    let taper = 0;
    const lean = f(f(t * t) * f(w * f(0.1)));
    if (t > f(0.45)) {
      const u = f(f(t - f(0.45)) / f(0.55));
      taper = f(f(Math.pow(u, f(1.7))) * f(w * f(0.55)));
    }
    const L = flip ? f(f(x + inset) + taper) : f(f(x + inset) + lean);
    const R = flip ? f(f(x + w - inset) - lean) : f(f(x + w - inset) - taper);
    if (f(R - L) < 1) continue;
    if (mode === 0) p.hline(Math.trunc(L), y + j, Math.trunc(f(R - L)), color);
    // Sketch: for px in [(int)L, (int)R): if px even and row even, drawPixel.
    else p.ditherSpan(Math.trunc(L), y + j, Math.trunc(R) - Math.trunc(L));
  }
}

function drawLens(p: Panel, x: number, y: number, w: number, h: number, flip: boolean, gray: boolean) {
  lensShape(p, x, y, w, h, flip, BLACK, 0);
  lensShape(p, x + 3, y + 3, w - 6, h - 6, flip, WHITE, 0);
  if (gray) lensShape(p, x + 3, y + 3, w - 6, h - 6, flip, BLACK, 1);
}

function drawHeart(p: Panel, cx: number, cy: number, s: number) {
  p.fillCircle(cx - idiv(s, 3), cy, idiv(s, 3) + 1, RED);
  p.fillCircle(cx + idiv(s, 3), cy, idiv(s, 3) + 1, RED);
  p.fillTriangle(cx - idiv(s * 2, 3) - 1, cy + 1, cx + idiv(s * 2, 3) + 1, cy + 1, cx, cy + s, RED);
}

function drawFlames(p: Panel, cx: number, cy: number) {
  p.fillTriangle(cx - 6, cy, cx - 3, cy - 9, cx, cy, RED);
  p.fillTriangle(cx - 1, cy, cx + 3, cy - 12, cx + 6, cy, RED);
}

/** Screen 1, "giant aviators": the UV index, one digit per lens. */
function drawAviators(p: Panel, uviIn: number, batteryPct: number) {
  const uvi = f(uviIn);
  const gray = uvi > 3.0;
  const digitCol: Ink = uvi >= 8.0 ? RED : BLACK;

  drawLens(p, 22, 30, 92, 62, false, gray);
  drawLens(p, 136, 30, 92, 62, true, gray);
  p.fillRect(114, 40, 22, 4, BLACK); // double bridge
  p.fillRect(114, 50, 22, 3, BLACK);

  let d1: number, d2: number, showDot: boolean;
  if (uvi < 10) {
    d1 = Math.trunc(uvi);
    d2 = Math.trunc(f(uvi * 10)) % 10;
    showDot = true;
  } else {
    const u = Math.min(Math.trunc(f(uvi + f(0.5))), 19);
    d1 = idiv(u, 10);
    d2 = u % 10;
    showDot = false;
  }
  p.text(50, 38, String(d1), 6, digitCol);
  p.text(164, 38, String(d2), 6, digitCol);
  if (showDot) p.fillCircle(125, 86, 4, digitCol);

  p.drawRect(4, 4, 32, 13, BLACK); // battery
  p.fillRect(36, 7, 3, 7, BLACK);
  p.text(8, 7, `${batteryPct}%`, 1, BLACK);

  if (uvi >= 3.0) { // hearts join the party at 3+
    drawHeart(p, 12, 104, 9);
    drawHeart(p, 238, 104, 9);
    if (uvi >= 9.0) { // and catch fire at 9+
      drawFlames(p, 12, 96);
      drawFlames(p, 238, 96);
    }
  }
}

function drawPageDots(p: Panel, screenIdx: number) {
  for (let i = 0; i < 3; i++) {
    if (i === screenIdx) p.fillCircle(226 + i * 10, 116, 2, BLACK);
    else p.drawCircle(226 + i * 10, 116, 2, BLACK);
  }
}

/** The aviators screen at a given UV index, as SVG path data. */
export function aviatorsScreen(uvi: number, batteryPct = 82): EinkPaths {
  const p = new Panel();
  drawAviators(p, uvi, batteryPct);
  drawPageDots(p, 0);
  return p.toPaths();
}

// ── The other screens ─────────────────────────────────────────────────────────

/** printf("%.Nf") of a C float. */
const fixed = (x: number, digits: number) => f(x).toFixed(digits);

export interface Channels {
  uva: number;
  uvb: number;
  uvc: number;
  /** All-time records, kept in flash (defaults 5000, 250 and 10 until beaten). */
  maxA: number;
  maxB: number;
  maxC: number;
}

/** channelRow(): name, reading, a bar against the record, and the record. */
function channelRow(p: Panel, y: number, name: string, val: number, vmax: number, col: Ink) {
  p.text(4, y, name, 2, col);
  const buf = fixed(val, 0);
  p.text(100 - buf.length * 12, y, buf, 2, col);
  p.drawRect(106, y + 1, 96, 13, BLACK);
  const fillW = vmax > 0 ? Math.trunc(f(Math.min(f(f(val) / f(vmax)), 1) * 92)) : 0;
  if (fillW > 0) p.fillRect(108, y + 3, fillW, 9, col);
  p.text(206, y + 4, fixed(vmax, 0), 1, BLACK);
}

/** Screen 2: each UV channel against its all-time record. */
export function channelsScreen(c: Channels): EinkPaths {
  const p = new Panel();
  p.text(4, 4, 'uv channels (uW/cm2)', 1, BLACK);
  p.text(222, 4, 'best', 1, BLACK);
  channelRow(p, 28, 'UVA', c.uva, c.maxA, BLACK);
  channelRow(p, 58, 'UVB', c.uvb, c.maxB, RED); // the tanning band
  channelRow(p, 88, 'UVC', c.uvc, c.maxC, BLACK);
  drawPageDots(p, 1);
  return p.toPaths();
}

const CHART_SLOT_SECONDS = 300;

/** formatElapsed(): "+Nm" under an hour, else "+Nh" or "+N.Nh". */
function formatElapsed(totalSeconds: number): string {
  const mins = Math.trunc(totalSeconds / 60);
  if (mins < 60) return `+${mins}m`;
  const hrs = f(mins / 60);
  if (Math.abs(f(hrs - Math.round(hrs))) < f(0.05)) return `+${Math.round(hrs)}h`;
  return `+${fixed(hrs, 1)}h`;
}

/**
 * Screen 3: the UV index since power-on, one point per 5-minute slot (stored as
 * UVI × 10), with the sun dose so far.
 */
export function chartScreen(chart: number[], doseUVIh: number): EinkPaths {
  const p = new Panel();
  p.text(4, 4, 'uv index', 1, BLACK);
  const sed = `SED: ${fixed(f(f(doseUVIh) * f(0.9)), 1)}`;
  p.text(246 - sed.length * 6, 4, sed, 1, BLACK);

  const x0 = 24, x1 = 240, y0 = 100, y1 = 22;
  p.hline(x0, y0, x1 - x0, BLACK);
  p.vline(x0, y1, y0 - y1, BLACK);
  const y7 = y0 - Math.trunc(f(f(7 / 12) * (y0 - y1)));
  for (let x = x0; x < x1; x += 8) p.hline(x, y7, 4, RED);
  p.text(12, y7 - 3, '7', 1, RED);

  const steps = chart.length > 1 ? chart.length - 1 : 1;
  const dx = f((x1 - x0) / steps);
  let px = -1, py = -1;
  chart.forEach((v, i) => {
    const uvi = f(v / 10);
    const cx = x0 + Math.trunc(f(i * dx));
    const cy = y0 - Math.trunc(f(f(Math.min(uvi, 12) / 12) * (y0 - y1)));
    if (px >= 0) p.line(px, py, cx, cy, BLACK);
    px = cx; py = cy;
  });
  if (px >= 0) p.fillCircle(px, py, 3, RED); // "now"

  const totalSec = chart.length > 1 ? (chart.length - 1) * CHART_SLOT_SECONDS : 0;
  const xMid = idiv(x0 + x1, 2);
  p.vline(xMid, y0 + 1, 3, BLACK);
  p.vline(x1, y0 + 1, 3, BLACK);
  const midLbl = formatElapsed(idiv(totalSec, 2));
  const endLbl = formatElapsed(totalSec);
  p.text(x0, 104, 'start', 1, BLACK);
  p.text(xMid - midLbl.length * 3, 104, midLbl, 1, BLACK);
  p.text(x1 - endLbl.length * 6, 104, endLbl, 1, BLACK);
  p.text(4, 114, `sun dose: ${fixed(doseUVIh, 1)} uvi-h`, 1, BLACK);
  drawPageDots(p, 2);
  return p.toPaths();
}

/** The long-press screen: the session just saved, and the last five (newest first). */
export function summaryScreen(hist: number[]): EinkPaths {
  const p = new Panel();
  p.text(4, 4, 'last tanning session', 1, BLACK);
  p.text(168, 4, 'last 5', 1, BLACK);
  p.text(4, 24, `${fixed(hist[0], 1)} uvi-h`, 2, BLACK);
  p.text(4, 46, `SED ${fixed(f(f(hist[0]) * f(0.9)), 1)}`, 1, BLACK);
  let vmax = f(0.1);
  for (let i = 0; i < 5; i++) if (f(hist[i]) > vmax) vmax = f(hist[i]);
  for (let i = 0; i < 5; i++) {
    const v = f(hist[4 - i]);
    const barH = Math.trunc(f(f(v / vmax) * 52));
    if (barH > 0) p.fillRect(150 + i * 20, 72 - barH, 14, barH, i === 4 ? RED : BLACK);
  }
  p.hline(146, 73, 100, BLACK);
  p.text(4, 98, 'press to tan again!', 2, RED);
  drawHeart(p, 240, 106, 8);
  return p.toPaths();
}

/** Below 3.5 V: save the session, say so, and sleep. */
export function chargeScreen(): EinkPaths {
  const p = new Panel();
  p.drawRect(85, 40, 70, 32, BLACK);
  p.fillRect(155, 50, 6, 12, BLACK);
  p.fillRect(89, 44, 14, 24, RED);
  p.text(62, 88, 'charge me!', 2, RED);
  return p.toPaths();
}

// ── One afternoon at the beach, for the screens on the site ──────────────────

/** Three hours from about 11:30, one point per 5 minutes, ending at UV 6.8. */
export const DEMO_CHART: number[] = (() => {
  const out: number[] = [];
  for (let i = 0; i <= 36; i++) {
    const t = i / 12; // hours
    let uvi = 8.9 - 0.9 * (t - 1.4) ** 2 + 0.25 * Math.sin(i * 1.7);
    if (i >= 21 && i <= 24) uvi -= [1.8, 3.6, 3.1, 1.2][i - 21]; // a cloud
    out.push(Math.trunc(Math.max(0, uvi) * 10));
  }
  out[out.length - 1] = 68;
  return out;
})();

/** The dose those points add up to: UVI-hours, a slot at a time. */
export const DEMO_DOSE = DEMO_CHART.slice(1).reduce((s, v) => f(s + f(f(v / 10) / 12)), 0);

/** UVI = 0.025 × UVB + 0.0004 × UVA = 4.6 + 2.2 = 6.8, as on the aviators. */
export const DEMO_CHANNELS: Channels = { uva: 5500, uvb: 184, uvc: 3, maxA: 7420, maxB: 251, maxC: 10 };

/** Today's session first, then the four before it. */
export const DEMO_HISTORY = [DEMO_DOSE, 12.3, 4.1, 17.8, 9.6];
