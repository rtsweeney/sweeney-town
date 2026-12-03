'use client';

// ── The engine in section, running ──────────────────────────────────────────────────
// A to-scale drawing of the whole mechanism as seen from the front (cylinders on the left,
// crankshaft on the right, like the 3D model), on the page's engine clock: the valve's crank
// and slotted rod throwing the spool, the power crank and its piston, and the air in every
// chamber and line coloured by where it's connected. The valve is drawn above the power
// cylinder with its ports turned toward it, so the two ¼ in lines between them run straight.
// Under it, the timing of one turn, which you can scrub.

import { useEffect, useMemo, useRef } from 'react';
import AirKey from '@/components/AirKey';
import { engineClock, useEngineView } from '@/components/engineClock';
import { AIR_ENGINE as G } from '@/lib/airEngineGeometry';
import {
  AIR_COLOR,
  AIR_LABEL,
  engineAt,
  PHASES,
  powerAt,
  REST_PHASE,
  REST_THETA,
  SPOOL_BDC,
  SPOOL_TDC,
  spoolTravel,
  WRIST_MAX,
  WRIST_MIN,
  type Air,
  type EngineState,
} from '@/lib/airEngine';

// ── The drawing's frame: the CAD's millimetres, seen from the front ──
const OX = 196; // CAD x runs right to left
const YV = 58; // the valve's axis
const YP = 134; // the power cylinder's axis
const VIEW_W = 248;
const VIEW_H = 178;
const sx = (x: number) => OX - x;
const vy = (y: number) => YV - (y - G.valve.axis[0]);
const py = (y: number) => YP - (y - G.powerCrank.axisY);
/** An SVG rect's x and width for the CAD x range [x0, x1]. */
const span = (x0: number, x1: number) => ({ x: sx(x1), width: x1 - x0 });
const f = (n: number) => Math.round(n * 100) / 100;

const V = G.valve;
const BORE = V.bore / 2;
const OD = V.od / 2;
const PORT = V.portDia / 2;
const PC = G.powerCylinder;
const CYL = PC.bore / 2;
// Bodies, from the CAD's parts.
const CASING = { x0: 129.33, x1: 175.33, top: PC.top, bottom: 211.29 };
const ROD_BRACKET = [122.98, 129.33];
const CAP_BRACKET = [175.31, 181.66];
const VALVE_BRACKET = [114.12, 120.47];
const VALVE_BRACKET_FAR = [181.92, 188.27];
const LINEAR_BEARING = { x0: 98.24, x1: 120.47, r: 7.94 };
const SPOOL_ROD_END = 60.15; // the spool rod's crank end, at rest
// The piston and what drives it, relative to the head's rod-side face.
const PISTON_ROD = [-31, 0];
const THREADED_ROD = [-47, -12.1];
const CLEVIS = [-59.7, -34.3];

const SHAFT_X = sx(G.shaft[0]);
const VALVE_C = vy(G.shaft[1]);
const POWER_C = py(G.shaft[1]);
const REST = engineAt(REST_THETA, REST_PHASE);
const HEAD_REST = REST.power.head;
const LINK_REST = G.valveCrank.linkPinRest[0];

// ── The air's lines, in drawing units ──
const VALVE_TOP = YV - OD;
const VALVE_BOTTOM = YV + OD;
const CASE_TOP = py(CASING.top);
const LINES = {
  supply: `M${f(sx(V.ports.P.x))} 9V${f(YV - BORE)}`,
  exhaustA: `M${f(sx(V.ports.exhaustA.x))} ${f(YV - BORE)}V9`,
  exhaustB: `M${f(sx(V.ports.exhaustB.x))} ${f(YV - BORE)}V9`,
  lineA: `M${f(sx(V.ports.A.x))} ${f(YV + BORE)}V${f(VALVE_BOTTOM + 6)}L${f(sx(PC.ports.A))} ${f(CASE_TOP - 6)}V${f(YP - CYL)}`,
  lineB: `M${f(sx(V.ports.B.x))} ${f(YV + BORE)}V${f(VALVE_BOTTOM + 6)}L${f(sx(PC.ports.B))} ${f(CASE_TOP - 6)}V${f(YP - 7)}H${f(sx(PC.x[1]))}`,
};
type LineName = keyof typeof LINES;
// The ¼ in tubing itself: only between the fittings (the exhausts are plain holes).
const TUBES = [
  `M${f(sx(V.ports.P.x))} 9V${f(VALVE_TOP)}`,
  `M${f(sx(V.ports.A.x))} ${f(VALVE_BOTTOM)}V${f(VALVE_BOTTOM + 6)}L${f(sx(PC.ports.A))} ${f(CASE_TOP - 6)}V${f(CASE_TOP)}`,
  `M${f(sx(V.ports.B.x))} ${f(VALVE_BOTTOM)}V${f(VALVE_BOTTOM + 6)}L${f(sx(PC.ports.B))} ${f(CASE_TOP - 6)}V${f(CASE_TOP)}`,
];
const LINE_NAMES = Object.keys(LINES) as LineName[];

/** The slotted rod, drawn along +x from its crank pin, with its slot cut out. */
const SLOT_HALF = 2.38;
const ROD_HALF = 6.6;
const slottedRod = (() => {
  const { bShort, bLong } = G.valveCrank;
  const e = bLong + 6.6;
  const outer = `M0 ${-ROD_HALF}H${f(e)}A${ROD_HALF} ${ROD_HALF} 0 0 1 ${f(e)} ${ROD_HALF}H0A${ROD_HALF} ${ROD_HALF} 0 0 1 0 ${-ROD_HALF}Z`;
  const slot = `M${f(bShort)} ${-SLOT_HALF}H${f(bLong)}A${SLOT_HALF} ${SLOT_HALF} 0 0 1 ${f(bLong)} ${SLOT_HALF}H${f(bShort)}A${SLOT_HALF} ${SLOT_HALF} 0 0 1 ${f(bShort)} ${-SLOT_HALF}Z`;
  return outer + slot;
})();
const powerRodPath = (len: number) =>
  `M0 -5H${f(len)}A5 5 0 0 1 ${f(len)} 5H0A5 5 0 0 1 0 -5Z`;

// ── Speeds of the specks of air: drawing mm per second at the page's 15 rpm ──
const PEAK_FLOW = ((Math.PI / 4) * PC.bore ** 2 * G.powerCrank.radius * (Math.PI / 180)) / 1000;
const speed = (flow: number) => 7 + 36 * Math.min(1, Math.abs(flow) / PEAK_FLOW);

function lineFlows(s: EngineState): Record<LineName, [number, Air]> {
  const a = s.rodSide;
  const b = s.capSide;
  const inA = a === 'supply' ? speed(Math.max(0, s.flowA)) : 0;
  const inB = b === 'supply' ? speed(Math.max(0, s.flowB)) : 0;
  const outA = a === 'exhaust' ? speed(Math.min(0, s.flowA)) : 0;
  const outB = b === 'exhaust' ? speed(Math.min(0, s.flowB)) : 0;
  return {
    supply: [Math.max(inA, inB), 'supply'],
    exhaustA: [outA, outA ? 'exhaust' : 'shut'],
    exhaustB: [outB, outB ? 'exhaust' : 'shut'],
    lineA: [a === 'supply' ? inA : -outA, a],
    lineB: [b === 'supply' ? inB : -outB, b],
  };
}

const spoolSays = (theta: number) => {
  const t = spoolTravel(theta);
  if (t >= SPOOL_TDC - 0.005) return 'held at the far end';
  if (t <= SPOOL_BDC + 0.005) return 'held at the crank end';
  return theta % 360 < 180 ? 'thrown toward the crank' : 'thrown toward the far end';
};

// ── One turn, for the timing strip ──
const DEG = Array.from({ length: 361 }, (_, i) => i);
function runs(states: Air[]) {
  const out: { from: number; to: number; air: Air }[] = [];
  states.forEach((air, i) => {
    const last = out[out.length - 1];
    if (last && last.air === air) last.to = i + 1;
    else out.push({ from: i, to: i + 1, air });
  });
  return out;
}
const curve = (ys: number[]) => 'M' + ys.map((y, i) => `${i} ${f(y)}`).join('L');
const SPOOL_CURVE = curve(DEG.map((d) => 1 + (8 * (SPOOL_TDC - spoolTravel(d))) / (SPOOL_TDC - SPOOL_BDC)));
const TURN = DEG.slice(0, 360).map((d) => engineAt(d, REST_PHASE));
const ROD_RUNS = runs(TURN.map((s) => s.rodSide));
const CAP_RUNS = runs(TURN.map((s) => s.capSide));

export default function ValveSection() {
  const view = useEngineView();
  const phase = PHASES[view.setting].phase;
  const root = useRef<HTMLDivElement>(null);
  const el = useRef<Record<string, SVGElement | HTMLElement | null>>({});
  const ref = (k: string) => (node: SVGElement | HTMLElement | null) => {
    el.current[k] = node;
  };

  const pistonCurve = useMemo(
    () => curve(DEG.map((d) => 1 + (8 * (WRIST_MAX - powerAt(d, phase).wrist)) / (WRIST_MAX - WRIST_MIN))),
    [phase],
  );

  useEffect(() => {
    const host = root.current;
    if (!host) return;
    const E = el.current;
    const attr = (k: string, a: string, v: string | number) => E[k]?.setAttribute(a, String(v));
    const offsets: Record<string, number> = Object.fromEntries(LINE_NAMES.map((n) => [n, 0]));
    let lastTheta = NaN;
    let lastSetting = -1;
    let last = performance.now();
    let visible = true;
    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
    });
    io.observe(host);

    const draw = (s: EngineState) => {
      // The valve's crank, its slotted rod, and the spool on its link pin.
      const a = (s.theta * Math.PI) / 180;
      const pin = { x: SHAFT_X - G.valveCrank.radius * Math.cos(a), y: VALVE_C - G.valveCrank.radius * Math.sin(a) };
      const shift = s.spool.shift;
      const link = { x: sx(LINK_REST + shift), y: YV };
      attr('vArm', 'x2', f(pin.x));
      attr('vArm', 'y2', f(pin.y));
      attr('vPin', 'cx', f(pin.x));
      attr('vPin', 'cy', f(pin.y));
      const rodAngle = (Math.atan2(link.y - pin.y, link.x - pin.x) * 180) / Math.PI;
      attr('vRod', 'transform', `translate(${f(pin.x)} ${f(pin.y)}) rotate(${f(rodAngle)})`);
      attr('spool', 'transform', `translate(${f(-shift)} 0)`);
      // The valve's chambers.
      const left = span(V.x[0], s.spool.left[0]);
      attr('vLeft', 'x', f(left.x));
      attr('vLeft', 'width', f(Math.max(0, left.width)));
      const groove = span(s.spool.left[1], s.spool.right[0]);
      attr('vGroove', 'x', f(groove.x));
      attr('vGroove', 'width', f(groove.width));
      const right = span(s.spool.right[1], V.x[1]);
      attr('vRight', 'x', f(right.x));
      attr('vRight', 'width', f(Math.max(0, right.width)));
      // The power crank, its rod, and the piston.
      const { pin: pp, wrist, head } = s.power;
      const p = { x: sx(pp.x), y: py(pp.y) };
      const w = { x: sx(wrist), y: YP };
      attr('pArm', 'x2', f(p.x));
      attr('pArm', 'y2', f(p.y));
      attr('pPin', 'cx', f(p.x));
      attr('pPin', 'cy', f(p.y));
      attr('pRod', 'transform', `translate(${f(p.x)} ${f(p.y)}) rotate(${f((Math.atan2(w.y - p.y, w.x - p.x) * 180) / Math.PI)})`);
      attr('piston', 'transform', `translate(${f(-(head - HEAD_REST))} 0)`);
      const rodSide = span(PC.x[0], head);
      attr('pRodSide', 'x', f(rodSide.x));
      attr('pRodSide', 'width', f(Math.max(0, rodSide.width)));
      const capSide = span(head + PC.head, PC.x[1]);
      attr('pCapSide', 'x', f(capSide.x));
      attr('pCapSide', 'width', f(Math.max(0, capSide.width)));
      // Colour by connection.
      attr('vLeft', 'fill', AIR_COLOR[s.ports.ae > 0 ? 'exhaust' : 'shut']);
      attr('vRight', 'fill', AIR_COLOR[s.ports.be > 0 ? 'exhaust' : 'shut']);
      attr('pRodSide', 'fill', AIR_COLOR[s.rodSide]);
      attr('pCapSide', 'fill', AIR_COLOR[s.capSide]);
      const flows = lineFlows(s);
      for (const n of LINE_NAMES) attr(`${n}Core`, 'stroke', AIR_COLOR[flows[n][1]]);
      // The words.
      const deg = Math.round(s.theta) % 360;
      if (E.deg) E.deg.textContent = `${deg}°`;
      if (E.spoolSays) E.spoolSays.textContent = spoolSays(s.theta);
      for (const [k, air] of [['rodSays', s.rodSide], ['capSays', s.capSide]] as const) {
        const node = E[k];
        if (node) {
          node.textContent = AIR_LABEL[air].toLowerCase();
          (node as HTMLElement).style.setProperty('--air', AIR_COLOR[air]);
        }
      }
      const cursor = E.cursor as HTMLElement | null;
      if (cursor) cursor.style.left = `${(s.theta / 360) * 100}%`;
      E.plot?.setAttribute('aria-valuenow', String(deg));
      E.plot?.setAttribute('aria-valuetext', `${deg}°`);
    };

    const flow = (s: EngineState, dt: number) => {
      const flows = lineFlows(s);
      for (const n of LINE_NAMES) {
        const [v] = flows[n];
        offsets[n] = (offsets[n] - v * dt) % 1000;
        attr(`${n}Specks`, 'stroke-dashoffset', f(offsets[n]));
        attr(`${n}Specks`, 'opacity', v === 0 ? 0 : 1);
      }
    };

    let raf = 0;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      const now = performance.now();
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      if (!visible) return;
      const v = engineClock.getView();
      const theta = engineClock.theta;
      if (theta === lastTheta && v.setting === lastSetting && !v.playing) return;
      const s = engineAt(theta, PHASES[v.setting].phase);
      if (theta !== lastTheta || v.setting !== lastSetting) draw(s);
      flow(s, v.playing ? dt : 0);
      lastTheta = theta;
      lastSetting = v.setting;
    };
    loop();
    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
    };
  }, []);

  // Scrubbing the timing strip turns the crank by hand.
  const scrub = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.type === 'pointermove' && e.buttons === 0) return;
    const r = e.currentTarget.getBoundingClientRect();
    const t = Math.max(0, Math.min(359, Math.round(((e.clientX - r.left) / r.width) * 360)));
    engineClock.setPlaying(false);
    engineClock.setTheta(t);
  };
  const key = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? 10 : 1;
    const now = Math.round(engineClock.theta);
    let to: number | null = null;
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') to = now + step;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') to = now - step;
    if (e.key === 'Home') to = 0;
    if (to === null) return;
    e.preventDefault();
    engineClock.setPlaying(false);
    engineClock.setTheta(to);
  };

  const portHole = (x: number, y0: number, y1: number, k?: string, air?: Air) => (
    <rect
      ref={k ? ref(k) : undefined}
      x={f(sx(x) - PORT)}
      y={f(Math.min(y0, y1))}
      width={V.portDia}
      height={f(Math.abs(y1 - y0))}
      className="aen-sec-port"
      fill={air ? AIR_COLOR[air] : undefined}
    />
  );
  const flowLine = (n: LineName) => (
    <g key={n}>
      <path ref={ref(`${n}Core`)} d={LINES[n]} className="aen-sec-core" stroke={AIR_COLOR.shut} />
      <path ref={ref(`${n}Specks`)} d={LINES[n]} className="aen-sec-specks" opacity={0} />
    </g>
  );

  const spoolRest = { left: [V.spoolEnds[0], V.groove.x[0]], right: [V.groove.x[1], V.spoolEnds[1]] };

  return (
    <div className="aen-sec" ref={root}>
      <div className="aen-sec-read" aria-live="off">
        <span>
          Crank <strong ref={ref('deg')}>0°</strong>
        </span>
        <span>
          Spool <strong ref={ref('spoolSays')}>held at the crank end</strong>
        </span>
        <span>
          Rod side <strong ref={ref('rodSays')} className="aen-sec-air">shut in</strong>
        </span>
        <span>
          Cap side <strong ref={ref('capSays')} className="aen-sec-air">shut in</strong>
        </span>
        <span>
          Phase <strong>{PHASES[view.setting].nominal}°</strong>
        </span>
      </div>

      <div className="aen-sec-scroll">
        <svg
          className="aen-sec-svg"
          viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
          role="img"
          aria-label="A section through the engine from the front: the valve's crank and slotted rod moving the spool in the timing cylinder, the power crank and rod moving the piston in the power cylinder, and the air in each chamber and line coloured by where it is connected."
        >
          {/* ── The valve ── */}
          <g>
            {/* Brackets and the bearing the spool's rod slides in. */}
            <rect {...span(VALVE_BRACKET[0], VALVE_BRACKET[1])} y={YV - 22} height={44} className="aen-sec-bracket" />
            <rect {...span(VALVE_BRACKET_FAR[0], VALVE_BRACKET_FAR[1])} y={YV - 22} height={44} className="aen-sec-bracket" />
            <rect {...span(LINEAR_BEARING.x0, LINEAR_BEARING.x1)} y={YV - LINEAR_BEARING.r} height={LINEAR_BEARING.r * 2} className="aen-sec-steel" />
            {/* Body: the bore, with the air in it. */}
            <rect {...span(V.x[0], V.x[1])} y={YV - OD} height={OD * 2} className="aen-sec-body" />
            <rect {...span(V.x[0], V.x[1])} y={YV - BORE} height={BORE * 2} className="aen-sec-bore" />
            <rect ref={ref('vLeft')} {...span(V.x[0], spoolRest.left[0])} y={YV - BORE} height={BORE * 2} className="aen-sec-air-fill" fill={AIR_COLOR.exhaust} />
            <rect ref={ref('vGroove')} {...span(spoolRest.left[1], spoolRest.right[0])} y={YV - BORE} height={BORE * 2} className="aen-sec-air-fill" fill={AIR_COLOR.supply} />
            <rect ref={ref('vRight')} {...span(spoolRest.right[1], V.x[1])} y={YV - BORE} height={BORE * 2} className="aen-sec-air-fill" fill={AIR_COLOR.exhaust} />
            {/* Ports: the inlet and the exhausts on one side, A and B on the other. */}
            {portHole(V.ports.P.x, VALVE_TOP, YV - BORE, undefined, 'supply')}
            {portHole(V.ports.exhaustA.x, VALVE_TOP, YV - BORE)}
            {portHole(V.ports.exhaustB.x, VALVE_TOP, YV - BORE)}
            {portHole(V.ports.A.x, YV + BORE, VALVE_BOTTOM)}
            {portHole(V.ports.B.x, YV + BORE, VALVE_BOTTOM)}
            {/* The spool, its rod and the link pin, which move together. */}
            <g ref={ref('spool')}>
              <rect {...span(SPOOL_ROD_END, spoolRest.left[0])} y={YV - V.spoolRod / 2} height={V.spoolRod} className="aen-sec-steel" />
              <rect {...span(spoolRest.left[0], spoolRest.left[1])} y={YV - BORE} height={BORE * 2} className="aen-sec-spool" />
              <rect {...span(spoolRest.left[1], spoolRest.right[0])} y={YV - V.groove.d / 2} height={V.groove.d} className="aen-sec-spool" />
              <rect {...span(spoolRest.right[0], spoolRest.right[1])} y={YV - BORE} height={BORE * 2} className="aen-sec-spool" />
              <circle cx={sx(LINK_REST)} cy={YV} r={SLOT_HALF} className="aen-sec-pin" />
            </g>
            {/* The crank and the slotted rod. */}
            <circle cx={SHAFT_X} cy={VALVE_C} r={21.3} className="aen-sec-disc" />
            <line ref={ref('vArm')} x1={SHAFT_X} y1={VALVE_C} x2={SHAFT_X} y2={VALVE_C} className="aen-sec-arm" />
            <g ref={ref('vRod')}>
              <path d={slottedRod} fillRule="evenodd" className="aen-sec-rod" />
            </g>
            <circle ref={ref('vPin')} cx={SHAFT_X} cy={VALVE_C} r={3.17} className="aen-sec-pin" />
            <circle cx={SHAFT_X} cy={VALVE_C} r={5} className="aen-sec-shaft" />
          </g>

          {/* ── The power cylinder ── */}
          <g>
            <rect {...span(ROD_BRACKET[0], ROD_BRACKET[1])} y={f(py(263.64))} height={f(YP + 34 - py(263.64))} className="aen-sec-bracket" />
            <rect {...span(CAP_BRACKET[0], CAP_BRACKET[1])} y={f(py(263.64))} height={f(YP + 34 - py(263.64))} className="aen-sec-bracket" />
            <rect {...span(CASING.x0, CASING.x1)} y={f(py(CASING.top))} height={f(py(CASING.bottom) - py(CASING.top))} className="aen-sec-body" />
            <rect {...span(PC.x[0], PC.x[1])} y={YP - CYL} height={CYL * 2} className="aen-sec-bore" />
            <rect {...span(CASING.x0, PC.x[0])} y={YP - PC.rod / 2} height={PC.rod} className="aen-sec-bore" />
            <rect ref={ref('pRodSide')} {...span(PC.x[0], HEAD_REST)} y={YP - CYL} height={CYL * 2} className="aen-sec-air-fill" fill={AIR_COLOR.shut} />
            <rect ref={ref('pCapSide')} {...span(HEAD_REST + PC.head, PC.x[1])} y={YP - CYL} height={CYL * 2} className="aen-sec-air-fill" fill={AIR_COLOR.shut} />
            {/* Port A straight into the rod side; B through the cap end to the bore's end. */}
            {portHole(PC.ports.A, CASE_TOP, YP - CYL)}
            <path
              d={`M${f(sx(PC.ports.B) - PORT)} ${f(CASE_TOP)}V${f(YP - 7 + PORT)}H${f(sx(PC.x[1]))}V${f(YP - 7 - PORT)}H${f(sx(PC.ports.B) + PORT)}V${f(CASE_TOP)}Z`}
              className="aen-sec-port"
            />
            {/* The piston, its rod, the threaded rod and the clevis, which move together. */}
            <g ref={ref('piston')}>
              <rect {...span(HEAD_REST + CLEVIS[0], HEAD_REST + CLEVIS[1])} y={YP - 9.5} height={19} rx={1.5} className="aen-sec-alu" />
              <rect {...span(HEAD_REST + THREADED_ROD[0], HEAD_REST + THREADED_ROD[1])} y={YP - 3.9} height={7.8} className="aen-sec-steel" />
              <rect {...span(HEAD_REST + PISTON_ROD[0], HEAD_REST + PISTON_ROD[1])} y={YP - PC.rod / 2} height={PC.rod} className="aen-sec-steel" />
              <rect {...span(HEAD_REST, HEAD_REST + PC.head)} y={YP - CYL} height={CYL * 2} className="aen-sec-head" />
            </g>
            <circle cx={SHAFT_X} cy={POWER_C} r={26.67} className="aen-sec-disc" />
            <line ref={ref('pArm')} x1={SHAFT_X} y1={POWER_C} x2={SHAFT_X} y2={POWER_C} className="aen-sec-arm" />
            <g ref={ref('pRod')}>
              <path d={powerRodPath(G.powerCrank.rodLength)} className="aen-sec-rod" />
              <circle cx={G.powerCrank.rodLength} cy={0} r={1.6} className="aen-sec-pin" />
            </g>
            <circle ref={ref('pPin')} cx={SHAFT_X} cy={POWER_C} r={2} className="aen-sec-pin" />
            <circle cx={SHAFT_X} cy={POWER_C} r={5} className="aen-sec-shaft" />
          </g>

          {/* The shaft both cranks are on. */}
          <line x1={SHAFT_X} y1={VALVE_C + 22} x2={SHAFT_X} y2={POWER_C - 27} className="aen-sec-shaftline" />

          {/* ── The air's lines ── */}
          {TUBES.map((d) => (
            <path key={d} d={d} className="aen-sec-tube" />
          ))}
          {LINE_NAMES.map(flowLine)}

          {/* ── Words ── */}
          <g className="aen-sec-label">
            <text x={sx(V.ports.P.x)} y={6} textAnchor="middle">shop air in</text>
            <text x={sx(V.ports.exhaustA.x) + 3.5} y={11} textAnchor="start">exhaust</text>
            <text x={sx(V.ports.exhaustB.x) - 3.5} y={11} textAnchor="end">exhaust</text>
            <text x={sx(V.ports.A.x) + 4} y={VALVE_BOTTOM + 12} textAnchor="start" className="aen-sec-port-label">A</text>
            <text x={sx(V.ports.B.x) - 4} y={VALVE_BOTTOM + 12} textAnchor="end" className="aen-sec-port-label">B</text>
            <text x={sx(VALVE_BRACKET[0]) + 2.5} y={YV + OD + 6.5} textAnchor="start">timing valve</text>
            <text x={sx(CAP_BRACKET[1])} y={VIEW_H - 3} textAnchor="start">power cylinder</text>
            <text x={sx(PC.x[1]) - 1.5} y={f(py(CASING.bottom) + 4.6)} textAnchor="start" className="aen-sec-small">cap side</text>
            <text x={sx(PC.x[0]) + 1.5} y={f(py(CASING.bottom) + 4.6)} textAnchor="end" className="aen-sec-small">rod side</text>
            <text x={sx(30)} y={YV - 17} textAnchor="middle">slotted rod</text>
            <text x={SHAFT_X} y={VIEW_H - 3} textAnchor="middle">one crankshaft</text>
          </g>
        </svg>
      </div>

      {/* ── One turn ── */}
      <div className="aen-strip">
        <div className="aen-strip-labels" aria-hidden="true">
          <span>Spool</span>
          <span>Rod side</span>
          <span>Cap side</span>
          <span>Piston</span>
        </div>
        <div
          ref={ref('plot')}
          className="aen-strip-plot"
          role="slider"
          tabIndex={0}
          aria-label="Crank angle: drag across the timing of one turn"
          aria-valuemin={0}
          aria-valuemax={359}
          aria-valuenow={Math.round(REST_THETA)}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            scrub(e);
          }}
          onPointerMove={scrub}
          onKeyDown={key}
        >
          <svg viewBox="0 0 360 10" preserveAspectRatio="none" className="aen-strip-row">
            <path d={SPOOL_CURVE} className="aen-strip-curve" />
          </svg>
          {[ROD_RUNS, CAP_RUNS].map((rs, i) => (
            <svg key={i} viewBox="0 0 360 10" preserveAspectRatio="none" className="aen-strip-row">
              {rs.map((r) => (
                <rect key={r.from} x={r.from} width={r.to - r.from} y={1.5} height={7} fill={AIR_COLOR[r.air]} />
              ))}
            </svg>
          ))}
          <svg viewBox="0 0 360 10" preserveAspectRatio="none" className="aen-strip-row">
            <path d={pistonCurve} className="aen-strip-curve" />
          </svg>
          <span ref={ref('cursor')} className="aen-strip-cursor" aria-hidden="true" />
        </div>
        <div className="aen-strip-axis" aria-hidden="true">
          {[0, 90, 180, 270, 360].map((d) => (
            <span key={d} style={{ left: `${(d / 360) * 100}%` }}>
              {d}°
            </span>
          ))}
        </div>
      </div>
      <div className="aen-sec-foot">
        <AirKey />
        <p>
          Up is away from the crank: the spool toward the valve&apos;s far end, the piston toward its cap. Drag across
          the strip to turn the engine by hand.
        </p>
      </div>
    </div>
  );
}
