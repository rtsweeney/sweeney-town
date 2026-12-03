// ── The timing analysis, as its MATLAB live script computes it ──────────────────────────
// A line-for-line port of the analysis (public/code/air-engine/valve_timing_analysis.m), so
// the page redraws its figures from the same numbers. Inches and degrees, two turns, one
// sample per degree: θ = 0…720°, as the script's arrays run (index i is θ = i − 1).
//
// One change, in powerPiston(): the script plots the power piston as sin(θ − 131°), which puts
// its dead centres at 41° and 221°. The phase angle is where they should be (131° and 311°:
// the analysis's admission angle, 131° − 120°, is measured from one), so it's −cos(θ − 131°).

const RAD = Math.PI / 180;

export const A = 0.5; // crank length [in]
export const B_SHORT = 3; // connecting rod length [in] at the beginning of the slot
export const B_LONG = B_SHORT + 0.52; // ... at the end of the slot
export const C = 0; // vertical offset [in] from crank origin to piston
export const N = 2; // number of cycles to plot

export const BDC = B_LONG - A;
export const TDC = A + B_SHORT;
export const STROKE = TDC - BDC; // 0.48 in
export const STROKE_PP = 0.787402; // stroke of the power piston [in]: 20 mm
export const BORE_PP = 1.5748; // bore of the power cylinder [in]: 40 mm
export const MIDDLE = (TDC + BDC) / 2;

const COUNT = 1 + 360 * N;
/** The crank angles the script samples: 0…720°. */
export const THETA = Array.from({ length: COUNT }, (_, i) => i);

/** The timing cylinder's piston pin position [in], dX in the script. */
export const DX: number[] = (() => {
  const dX = new Array<number>(COUNT).fill(0);
  const at = (i: number, b: number) => {
    const t = (i - 1) * RAD;
    const t2 = Math.asin((C - A * Math.sin(t)) / b);
    return A * Math.cos(t) + b * Math.cos(t2);
  };
  for (let j = 1; j <= N; j++) {
    const o = 360 * (j - 1);
    for (let i = 1 + o; i <= 91 + o; i++) dX[i - 1] = TDC;
    for (let i = 91 + o; i <= 181 + o; i++) dX[i - 1] = at(i, B_LONG);
    for (let i = 181 + o; i <= 271 + o; i++) dX[i - 1] = BDC;
    for (let i = 271 + o; i <= 361 + o; i++) dX[i - 1] = at(i, B_SHORT);
    for (let i = 1; i <= 1 + 360 * j; i++) if (dX[i - 1] < BDC) dX[i - 1] = BDC;
  }
  return dX;
})();

/** "Lightswitch timing": the square wave the script compares against, plotted 90° later. */
export const SQUARE_SHIFT = -90;
export const SQUARE: number[] = (() => {
  const s = new Array<number>(COUNT).fill(0);
  for (let j = 1; j <= N; j++) {
    const o = 360 * (j - 1);
    for (let i = 1 + o; i <= 180 + o; i++) s[i - 1] = BDC;
    for (let i = 181 + o; i <= 361 + o; i++) s[i - 1] = TDC;
  }
  return s;
})();

/** The ports' functions, with the script's encoding: ±1 high-pressure air, ±0.5 exhausting. */
export const PORTS = DX.map((dx) => ({
  airOutLeft: dx + 3.01 < BDC + 3.24 ? 1 : 0,
  airOutRight: dx + 3.74 > BDC + 3.99 ? -1 : 0,
  exhaustLeft: dx + 2.75 > BDC + 2.99 ? 0.5 : 0,
  exhaustRight: dx + 4.0 < BDC + 4.24 ? -0.5 : 0,
}));
export type PortKey = keyof (typeof PORTS)[number];

export const PHASE = 131; // [deg]
export const ADMISSION = 11; // [deg]

/** The power piston's position [in] about mid-stroke: at its dead centres at the phase angle. */
export const powerPiston = (theta: number) => -(STROKE_PP / 2) * Math.cos((theta - PHASE) * RAD);
/** As the script has it: sin(θ − 131°). */
export const powerPistonAsScripted = (theta: number) => (STROKE_PP / 2) * Math.sin((theta - PHASE) * RAD);

// ── The PV diagram ──
const IN3_TO_CM3 = 16.3871;
const AREA = Math.PI * (BORE_PP / 2) ** 2;
export const V_BDC = 0;
export const V_BDC_ADMIT = AREA * (0.5 * STROKE_PP - 0.5 * STROKE_PP * Math.cos(ADMISSION * RAD)) * IN3_TO_CM3;
export const V_TDC = AREA * STROKE_PP * IN3_TO_CM3;
export const V_TDC_ADMIT = V_TDC - V_BDC_ADMIT;
export const PV: [number, number][] = [
  [V_BDC_ADMIT, 14],
  [V_BDC, 25],
  [V_BDC, 83],
  [V_BDC_ADMIT, 94],
  [V_TDC_ADMIT, 94],
  [V_TDC, 83],
  [V_TDC, 25],
  [V_TDC_ADMIT, 14],
  [V_BDC_ADMIT, 14],
];

/** Where a 0/1 function of θ switches on and off over one turn: [on, off) in degrees. */
export function spans(on: (i: number) => boolean, from = 0, to = 360): [number, number][] {
  const out: [number, number][] = [];
  let start: number | null = null;
  for (let t = from; t <= to; t++) {
    const now = t < to && on(t);
    if (now && start === null) start = t;
    if (!now && start !== null) {
      out.push([start, t]);
      start = null;
    }
  }
  return out;
}
