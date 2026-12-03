'use client';

// ── The timing analysis's figures, redrawn ───────────────────────────────────────────
// Each figure of the MATLAB live script, drawn from the same numbers (src/lib/
// airEngineAnalysis.ts) at the width it's shown at, with a crosshair that reads out every
// series at a crank angle (or the nearest point, on the PV diagram), and the numbers in a
// table under each. Blue and orange mean what they mean everywhere on this page: air coming
// in and air going out.

import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { AIR_COLOR } from '@/lib/airEngine';
import {
  BDC,
  DX,
  MIDDLE,
  PHASE,
  PORTS,
  PV,
  SQUARE,
  SQUARE_SHIFT,
  STROKE_PP,
  TDC,
  THETA,
  V_BDC_ADMIT,
  V_TDC,
  V_TDC_ADMIT,
  powerPiston,
  spans,
  type PortKey,
} from '@/lib/airEngineAnalysis';

type XY = [number, number];

const INK = '#1a1a2e';
const GRID = '#e7e7e7';
const AXIS = '#c2c2c2';
const MUTED = '#9a9aab';
const POSITION = '#6a4ce2';

interface Series {
  key: string;
  label: string;
  color: string;
  points: XY[];
  width?: number;
  markers?: boolean;
}

interface Panel {
  height: number;
  y: [number, number];
  ticks: { v: number; label: string }[];
  title: string;
  series: Series[];
  /** Points called out on the plot, with a short label. */
  notes?: { x: number; y: number; label: string; color: string; below?: boolean }[];
}

interface Row {
  label: string;
  value: string;
  color: string;
}

interface ChartProps {
  label: string;
  x: [number, number];
  xTicks: number[];
  xTitle: string;
  xFormat?: (v: number) => string;
  panels: Panel[];
  /** The left margin, for the y ticks' labels (px). */
  left?: number;
  /** 'x': a crosshair reading out each series at a crank angle; 'points': the nearest point. */
  hover: 'x' | 'points';
  readout?: (x: number) => Row[];
  pointLabel?: (p: XY) => Row[];
}

/** The y at x on a series sampled in x order (exact x, or nothing). */
function valueAt(points: XY[], x: number): number | null {
  let lo = 0;
  let hi = points.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const v = points[mid][0];
    if (Math.abs(v - x) < 1e-9) return points[mid][1];
    if (v < x) lo = mid + 1;
    else hi = mid - 1;
  }
  return null;
}

const fmt = (v: number, d = 2) => (Math.abs(v) < 5e-7 ? 0 : v).toFixed(d);

function Chart({ label, x, xTicks, xTitle, xFormat = (v) => `${v}°`, panels, left = 52, hover, readout, pointLabel }: ChartProps) {
  const wrap = useRef<HTMLDivElement>(null);
  const id = useId().replace(/:/g, '');
  const [w, setW] = useState(680);
  const [hx, setHx] = useState<number | null>(null);
  const [hp, setHp] = useState<{ p: number; s: number; i: number } | null>(null);

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(260, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const M = { l: left, r: 14, t: 10, b: 40, gap: 18 };
  const plotW = w - M.l - M.r;
  const sx = (v: number) => M.l + ((v - x[0]) / (x[1] - x[0])) * plotW;
  let top = M.t;
  const laid = panels.map((p) => {
    const y0 = top;
    top += p.height + M.gap;
    return { ...p, y0 };
  });
  const H = top - M.gap + M.b;
  const sy = (p: (typeof laid)[number], v: number) => p.y0 + (1 - (v - p.y[0]) / (p.y[1] - p.y[0])) * p.height;
  const bottom = laid[laid.length - 1];
  const plotBottom = bottom.y0 + bottom.height;

  const toX = (clientX: number) => {
    const r = wrap.current!.getBoundingClientRect();
    return x[0] + ((clientX - r.left - M.l) / plotW) * (x[1] - x[0]);
  };
  const onMove = (e: React.PointerEvent<SVGRectElement>) => {
    if (hover === 'x') {
      setHx(Math.max(x[0], Math.min(x[1], Math.round(toX(e.clientX)))));
      return;
    }
    // The nearest point, within 24 px.
    const r = wrap.current!.getBoundingClientRect();
    const px = e.clientX - r.left;
    const py = e.clientY - r.top;
    let best: { p: number; s: number; i: number; d: number } | null = null;
    laid.forEach((p, pi) =>
      p.series.forEach((s, si) =>
        s.points.forEach(([vx, vy], i) => {
          const d = Math.hypot(sx(vx) - px, sy(p, vy) - py);
          if (d < 24 && (!best || d < best.d)) best = { p: pi, s: si, i, d };
        }),
      ),
    );
    setHp(best);
  };
  const onKey = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (hover !== 'x') return;
    const step = e.shiftKey ? 10 : 1;
    const now = hx ?? Math.round((x[0] + x[1]) / 2);
    if (e.key === 'ArrowRight') setHx(Math.min(x[1], now + step));
    else if (e.key === 'ArrowLeft') setHx(Math.max(x[0], now - step));
    else if (e.key === 'Escape') setHx(null);
    else return;
    e.preventDefault();
  };

  const path = (p: (typeof laid)[number], s: Series) =>
    'M' + s.points.map(([vx, vy]) => `${sx(vx).toFixed(1)} ${sy(p, vy).toFixed(1)}`).join('L');

  let tip: { left: number; top: number; title: string; rows: Row[] } | null = null;
  if (hover === 'x' && hx !== null && readout) {
    const px = sx(hx);
    tip = { left: px, top: M.t, title: xFormat(hx), rows: readout(hx) };
  }
  if (hover === 'points' && hp && pointLabel) {
    const p = laid[hp.p];
    const pt = p.series[hp.s].points[hp.i];
    tip = { left: sx(pt[0]), top: sy(p, pt[1]), title: `Point ${hp.i + 1}`, rows: pointLabel(pt) };
  }
  const flip = tip ? tip.left > w * 0.62 : false;

  return (
    <div
      ref={wrap}
      className="aen-chart-plot"
      tabIndex={hover === 'x' ? 0 : undefined}
      onKeyDown={onKey}
      onBlur={() => setHx(null)}
      aria-label={hover === 'x' ? `${label}. Use the arrow keys to read it degree by degree.` : undefined}
    >
      <svg width={w} height={H} viewBox={`0 0 ${w} ${H}`} role="img" aria-label={label}>
        <defs>
          {laid.map((p, i) => (
            <clipPath key={i} id={`${id}-clip-${i}`}>
              <rect x={M.l} y={p.y0 - 6} width={plotW} height={p.height + 12} />
            </clipPath>
          ))}
        </defs>
        {laid.map((p, pi) => (
          <g key={pi}>
            {p.ticks.map((t) => (
              <g key={t.v}>
                <line x1={M.l} x2={w - M.r} y1={sy(p, t.v)} y2={sy(p, t.v)} stroke={GRID} strokeWidth={1} />
                <text x={M.l - 8} y={sy(p, t.v) + 3.8} textAnchor="end" className="aen-chart-tick">
                  {t.label}
                </text>
              </g>
            ))}
            {xTicks.map((t) => (
              <line key={t} x1={sx(t)} x2={sx(t)} y1={p.y0} y2={p.y0 + p.height} stroke={GRID} strokeWidth={1} />
            ))}
            <text
              transform={`translate(12 ${p.y0 + p.height / 2}) rotate(-90)`}
              textAnchor="middle"
              className="aen-chart-axis-title"
            >
              {p.title}
            </text>
            <g clipPath={`url(#${id}-clip-${pi})`}>
              {p.series.map((s) => (
                <path
                  key={s.key}
                  d={path(p, s)}
                  fill="none"
                  stroke={s.color}
                  strokeWidth={s.width ?? 2}
                  strokeLinejoin="round"
                  strokeLinecap="round"
                />
              ))}
              {p.series
                .filter((s) => s.markers)
                .flatMap((s) =>
                  s.points.map(([vx, vy], i) => (
                    <circle key={`${s.key}${i}`} cx={sx(vx)} cy={sy(p, vy)} r={4} fill={s.color} stroke="#fff" strokeWidth={2} />
                  )),
                )}
            </g>
            {p.notes?.map((n) => (
              <g key={`${n.x}${n.label}`}>
                <circle cx={sx(n.x)} cy={sy(p, n.y)} r={4} fill={n.color} stroke="#fff" strokeWidth={2} />
                <text x={sx(n.x)} y={sy(p, n.y) + (n.below ? 16 : -9)} textAnchor="middle" className="aen-chart-note">
                  {n.label}
                </text>
              </g>
            ))}
          </g>
        ))}
        <line x1={M.l} x2={w - M.r} y1={plotBottom} y2={plotBottom} stroke={AXIS} strokeWidth={1} />
        {xTicks.map((t) => (
          <text key={t} x={sx(t)} y={plotBottom + 16} textAnchor="middle" className="aen-chart-tick">
            {xFormat(t)}
          </text>
        ))}
        <text x={M.l + plotW / 2} y={H - 4} textAnchor="middle" className="aen-chart-axis-title">
          {xTitle}
        </text>

        {/* The crosshair, and each series where it crosses. */}
        {hover === 'x' && hx !== null && (
          <g pointerEvents="none">
            <line x1={sx(hx)} x2={sx(hx)} y1={M.t} y2={plotBottom} stroke={INK} strokeOpacity={0.35} strokeWidth={1} />
            {laid.flatMap((p, pi) =>
              p.series.map((s) => {
                const v = valueAt(s.points, hx);
                return v === null ? null : (
                  <circle key={`${pi}${s.key}`} cx={sx(hx)} cy={sy(p, v)} r={4} fill={s.color} stroke="#fff" strokeWidth={2} />
                );
              }),
            )}
          </g>
        )}
        {hover === 'points' && hp && (
          <circle
            cx={sx(laid[hp.p].series[hp.s].points[hp.i][0])}
            cy={sy(laid[hp.p], laid[hp.p].series[hp.s].points[hp.i][1])}
            r={7}
            fill="none"
            stroke={INK}
            strokeWidth={1.5}
            pointerEvents="none"
          />
        )}
        <rect
          x={M.l}
          y={M.t}
          width={plotW}
          height={plotBottom - M.t}
          fill="transparent"
          onPointerMove={onMove}
          onPointerDown={onMove}
          onPointerLeave={() => {
            setHx(null);
            setHp(null);
          }}
          style={{ touchAction: 'pan-y' }}
        />
      </svg>
      {tip && (
        <div
          className="aen-chart-tip"
          style={{
            left: flip ? undefined : tip.left + 12,
            right: flip ? w - tip.left + 12 : undefined,
            top: tip.top,
          }}
          aria-hidden="true"
        >
          <div className="aen-chart-tip-title">{tip.title}</div>
          {tip.rows.map((r) => (
            <div key={r.label} className="aen-chart-tip-row">
              <span className="aen-chart-tip-key" style={{ background: r.color }} />
              <strong>{r.value}</strong>
              <span>{r.label}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function Figure({
  title,
  legend,
  children,
  table,
  note,
}: {
  title: string;
  legend?: { label: string; color: string; kind?: 'line' | 'dot' }[];
  children: ReactNode;
  table?: ReactNode;
  note?: ReactNode;
}) {
  return (
    <figure className="aen-chart">
      <figcaption className="aen-chart-title">{title}</figcaption>
      {legend && (
        <ul className="aen-chart-legend">
          {legend.map((l) => (
            <li key={l.label}>
              <span className={`aen-chart-key aen-chart-key-${l.kind ?? 'line'}`} style={{ background: l.color }} />
              {l.label}
            </li>
          ))}
        </ul>
      )}
      {children}
      {note && <p className="aen-chart-note-text">{note}</p>}
      {table && (
        <details className="aen-chart-table">
          <summary>The numbers</summary>
          {table}
        </details>
      )}
    </figure>
  );
}

// ── The series ──
const TURNS: [number, number] = [0, 720];
const X_TICKS = [0, 120, 240, 360, 480, 600, 720];
const PIN: XY[] = THETA.map((t) => [t, DX[t]]);
const SQUARE_XY: XY[] = THETA.map((t) => [t - SQUARE_SHIFT, SQUARE[t]]);
const MID: XY[] = [
  [0, MIDDLE],
  [720, MIDDLE],
];
const port = (k: PortKey): XY[] => THETA.map((t) => [t, PORTS[t][k]]);
const PORT_SERIES: Series[] = [
  { key: 'airOutLeft', label: 'HP air to left side', color: AIR_COLOR.supply, points: port('airOutLeft') },
  { key: 'airOutRight', label: 'HP air to right side', color: AIR_COLOR.supply, points: port('airOutRight') },
  { key: 'exhaustLeft', label: 'Left side exhausting', color: AIR_COLOR.exhaust, points: port('exhaustLeft') },
  { key: 'exhaustRight', label: 'Right side exhausting', color: AIR_COLOR.exhaust, points: port('exhaustRight') },
];
const PORT_TICKS = [
  { v: 1, label: 'Air to left' },
  { v: 0.5, label: 'Left exhausts' },
  { v: 0, label: '0' },
  { v: -0.5, label: 'Right exhausts' },
  { v: -1, label: 'Air to right' },
];
const portRows = (t: number): Row[] => {
  const p = PORTS[t];
  const side = (air: number, ex: number) => (air ? 'HP air in' : ex ? 'exhausting' : 'shut');
  const left = side(p.airOutLeft, p.exhaustLeft);
  const right = side(p.airOutRight, p.exhaustRight);
  const tone = (s: string) => (s === 'HP air in' ? AIR_COLOR.supply : s === 'exhausting' ? AIR_COLOR.exhaust : AIR_COLOR.shut);
  return [
    { label: 'left side', value: left, color: tone(left) },
    { label: 'right side', value: right, color: tone(right) },
  ];
};
const PISTON: XY[] = THETA.map((t) => [t, powerPiston(t)]);
const HALF = STROKE_PP / 2;

const spanText = (s: [number, number][]) => s.map(([a, b]) => `${a}°–${b}°`).join(', ');

export function PositionChart() {
  const rows = [0, 85, 90, 100, 120, 150, 180, 270, 280, 300, 330, 360];
  return (
    <Figure
      title="Position of the piston pin vs. crank angle"
      legend={[
        { label: 'Piston pin, slotted rod', color: POSITION },
        { label: 'Square wave: “lightswitch timing”', color: MUTED },
        { label: 'Mid-stroke', color: AXIS },
      ]}
      table={
        <table>
          <thead>
            <tr>
              <th>Crank angle</th>
              <th>Pin position [in]</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((t) => (
              <tr key={t}>
                <td>{t}°</td>
                <td>{DX[t].toFixed(3)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      }
    >
      <Chart
        label="Position of the timing cylinder's piston pin over two turns: held at top dead centre, 3.5 in, from 0 to 90 degrees, pulled to bottom dead centre, 3.02 in, by 180, held there until about 277, and pushed back by 360, next to a square wave switching at 90 and 270 degrees."
        x={TURNS}
        xTicks={X_TICKS}
        xTitle="Crank angle"
        hover="x"
        panels={[
          {
            height: 220,
            y: [2.92, 3.6],
            ticks: [
              { v: BDC, label: '3.02' },
              { v: MIDDLE, label: '3.26' },
              { v: TDC, label: '3.50' },
            ],
            title: 'Position [in]',
            series: [
              { key: 'mid', label: 'Mid-stroke', color: AXIS, points: MID, width: 1.5 },
              { key: 'square', label: 'Square wave', color: MUTED, points: SQUARE_XY, width: 1.5 },
              { key: 'pin', label: 'Piston pin', color: POSITION, points: PIN },
            ],
            notes: [
              { x: 45, y: TDC, label: 'TDC', color: POSITION },
              { x: 225, y: BDC, label: 'BDC', color: POSITION, below: true },
            ],
          },
        ]}
        readout={(t) => {
          const sq = valueAt(SQUARE_XY, t);
          return [
            { label: 'piston pin', value: `${DX[t].toFixed(3)} in`, color: POSITION },
            ...(sq === null ? [] : [{ label: 'square wave', value: `${sq.toFixed(2)} in`, color: MUTED }]),
          ];
        }}
      />
    </Figure>
  );
}

export function PortsChart() {
  return (
    <Figure
      title="What’s happening at each crank angle"
      legend={[
        { label: 'High-pressure air in', color: AIR_COLOR.supply },
        { label: 'Exhausting', color: AIR_COLOR.exhaust },
      ]}
      table={
        <table>
          <thead>
            <tr>
              <th>In one turn</th>
              <th>Crank angles</th>
            </tr>
          </thead>
          <tbody>
            {PORT_SERIES.map((s) => (
              <tr key={s.key}>
                <td>{s.label}</td>
                <td>{spanText(spans((t) => PORTS[t][s.key as PortKey] !== 0))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      }
    >
      <Chart
        label="Which side of the power cylinder each valve port feeds over two turns: high-pressure air to the left side from 120 to 304 degrees, and to the right side from 307 to 117, with each side exhausting while the other is fed; the switches take three or four degrees."
        x={TURNS}
        xTicks={X_TICKS}
        xTitle="Crank angle"
        left={104}
        hover="x"
        panels={[{ height: 200, y: [-1.15, 1.15], ticks: PORT_TICKS, title: '', series: PORT_SERIES }]}
        readout={portRows}
      />
    </Figure>
  );
}

export function PowerChart() {
  const dc = [PHASE, PHASE + 180, PHASE + 360, PHASE + 540];
  return (
    <Figure
      title="Valve functions vs. power piston position"
      legend={[
        { label: 'High-pressure air in', color: AIR_COLOR.supply },
        { label: 'Exhausting', color: AIR_COLOR.exhaust },
        { label: 'Power piston', color: POSITION },
      ]}
      note={
        <>
          Redrawn with the power piston at its dead centres at the phase angle, 131° and 311°. The script plots it as
          sin(θ − 131°), which puts them 90° earlier, at 41° and 221°, mid-way through the valve&apos;s strokes; the
          phase angle (and the 11° admission angle measured from it) puts them here, as −cos(θ − 131°).
        </>
      }
      table={
        <table>
          <thead>
            <tr>
              <th>Power piston</th>
              <th>Crank angle</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>Dead centre, nearest the crank</td>
              <td>131°, 491°</td>
            </tr>
            <tr>
              <td>Dead centre, farthest from the crank</td>
              <td>311°, 671°</td>
            </tr>
            <tr>
              <td>HP air to the left side</td>
              <td>{spanText(spans((t) => PORTS[t].airOutLeft !== 0))}</td>
            </tr>
            <tr>
              <td>HP air to the right side</td>
              <td>{spanText(spans((t) => PORTS[t].airOutRight !== 0))}</td>
            </tr>
          </tbody>
        </table>
      }
    >
      <Chart
        label="The valve ports' functions above the power piston's position over two turns. The piston reaches the end nearest the crank at 131 and 491 degrees, eleven degrees after high-pressure air switches to the left side, and the far end at 311 and 671, just after it switches back to the right."
        x={TURNS}
        xTicks={X_TICKS}
        xTitle="Crank angle"
        left={104}
        hover="x"
        panels={[
          { height: 150, y: [-1.15, 1.15], ticks: PORT_TICKS, title: '', series: PORT_SERIES },
          {
            height: 130,
            y: [-0.5, 0.5],
            ticks: [
              { v: -HALF, label: '−0.39 in' },
              { v: 0, label: '0' },
              { v: HALF, label: '0.39 in' },
            ],
            title: '',
            series: [{ key: 'piston', label: 'Power piston', color: POSITION, points: PISTON }],
            notes: dc.map((t) => ({
              x: t,
              y: powerPiston(t),
              label: `${t}°`,
              color: POSITION,
              below: Math.cos((t - PHASE) * (Math.PI / 180)) > 0,
            })),
          },
        ]}
        readout={(t) => [
          ...portRows(t),
          { label: 'power piston', value: `${fmt(powerPiston(t), 3)} in`, color: POSITION },
        ]}
      />
    </Figure>
  );
}

export function PvCharts() {
  const pointRows = ([v, p]: XY): Row[] => [
    { label: 'volume', value: `${v.toFixed(2)} cm³`, color: POSITION },
    { label: 'pressure', value: `${p} psia`, color: POSITION },
  ];
  const series: Series[] = [{ key: 'pv', label: 'PV', color: POSITION, points: PV, markers: true }];
  return (
    <Figure
      title="PVT diagram"
      table={
        <table>
          <thead>
            <tr>
              <th>Point</th>
              <th>Volume [cm³]</th>
              <th>Pressure [psia]</th>
            </tr>
          </thead>
          <tbody>
            {PV.slice(0, 8).map(([v, p], i) => (
              <tr key={i}>
                <td>{i + 1}</td>
                <td>{v.toFixed(3)}</td>
                <td>{p}</td>
              </tr>
            ))}
          </tbody>
        </table>
      }
    >
      <div className="aen-pv">
        <div>
          <p className="aen-pv-label">The whole cycle</p>
          <Chart
            label={`The PV diagram: a near-rectangle from 0 to ${V_TDC.toFixed(1)} cubic centimetres and 14 to 94 psia, with its corners cut by the 11 degree admission.`}
            x={[-1, 26]}
            xTicks={[0, 5, 10, 15, 20, 25]}
            xTitle="Volume [cm³]"
            xFormat={(v) => `${v}`}
            hover="points"
            left={44}
            panels={[
              {
                height: 220,
                y: [10, 100],
                ticks: [10, 30, 50, 70, 90].map((v) => ({ v, label: `${v}` })),
                title: 'Pressure [psia]',
                series,
              },
            ]}
            pointLabel={pointRows}
          />
        </div>
        <div>
          <p className="aen-pv-label">Zoomed in on the corner at full stroke</p>
          <Chart
            label={`Zoomed in on the PV diagram near full stroke: admission at ${V_TDC_ADMIT.toFixed(2)} cubic centimetres and 94 psia, falling to 83 psia at ${V_TDC.toFixed(2)}.`}
            x={[24, 25.6]}
            xTicks={[24, 24.4, 24.8, 25.2, 25.6]}
            xTitle="Volume [cm³]"
            xFormat={(v) => v.toFixed(1)}
            hover="points"
            left={44}
            panels={[
              {
                height: 220,
                y: [78, 96],
                ticks: [78, 82, 86, 90, 94].map((v) => ({ v, label: `${v}` })),
                title: 'Pressure [psia]',
                series,
              },
            ]}
            pointLabel={pointRows}
          />
        </div>
      </div>
      <p className="aen-chart-note-text">
        14 psia is the room and 94 psia the 80 psi shop air on top of it. The 11° admission angle cuts the corners: the
        piston sweeps {V_BDC_ADMIT.toFixed(2)} cm³ of its {V_TDC.toFixed(2)} cm³ stroke in those 11°, so the air
        switches at {V_TDC_ADMIT.toFixed(2)} cm³ and {V_BDC_ADMIT.toFixed(2)} cm³, before each end.
      </p>
    </Figure>
  );
}
