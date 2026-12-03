'use client';

// ── The phase adjuster: a vernier in two discs ───────────────────────────────────────
// The power crank's pin doesn't sit in a crank arm: it's carried by an index disc that
// rides free on the shaft and is bolted to a keyed disc that turns with it. The index disc
// has ten bolt holes 34° apart and nine pin holes 36° apart, so moving the bolts one hole
// round (34°) and the pin one hole back (36°) moves the pin by just 2°. Drawn from the CAD's
// own outlines (scripts/build-air-engine.py), seen from the front, turned so the valve's
// crank points straight up. Choosing a setting here sets it on the 3D model and the section.

import { useEffect, useRef, useState } from 'react';
import { engineClock, useEngineView } from '@/components/engineClock';
import { AIR_ENGINE as G } from '@/lib/airEngineGeometry';
import { BEST_PHASE, PHASES } from '@/lib/airEngine';

const VN = G.vernier;
/** Turns the drawing so the valve crank points up. */
const TURN = 90 - VN.valvePin;
const BOLTS = VN.pairs[PHASES[0].pair];
const R_PIN = VN.pinHoles[0].r;
const R_BOLT = VN.boltHoles[0].r;
const f = (n: number) => Math.round(n * 100) / 100;

/** A CAD angle about the shaft (counterclockwise from +X, seen from behind) on this drawing. */
const at = (deg: number, r: number, turn = 0) => {
  const a = ((deg + turn) * Math.PI) / 180;
  return { x: f(-r * Math.cos(a)), y: f(-r * Math.sin(a)) };
};
/** The same, once the drawing is turned (SVG's rotate(+t) adds t to these angles). */
const shown = (deg: number, r: number) => at(deg, r, TURN);

/** Ease a number toward its target the short way round (degrees). */
function useTurning(target: number, ms = 700) {
  const [value, setValue] = useState(target);
  const from = useRef(target);
  useEffect(() => {
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const start = from.current;
    const delta = ((((target - start) % 360) + 540) % 360) - 180;
    if (still || Math.abs(delta) < 0.01) {
      from.current = start + delta;
      setValue(start + delta);
      return;
    }
    const t0 = performance.now();
    let raf = 0;
    const step = () => {
      const t = Math.min(1, (performance.now() - t0) / ms);
      const e = t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
      const v = start + delta * e;
      from.current = v;
      setValue(v);
      if (t < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target, ms]);
  return value;
}

/** An arc about the shaft from one CAD angle on to a later one: clockwise, seen from the front. */
const arcPath = (a0: number, a1: number, r: number) => {
  const p0 = shown(a0, r);
  const p1 = shown(a1, r);
  const span = (((a1 - a0) % 360) + 360) % 360;
  return `M${p0.x} ${p0.y}A${r} ${r} 0 ${span > 180 ? 1 : 0} 1 ${p1.x} ${p1.y}`;
};

export default function VernierDiscs() {
  const view = useEngineView();
  const setting = PHASES[view.setting];
  const rho = useTurning(setting.rho);
  const pin = useTurning(setting.pinAngle);
  const prev = view.setting > 0 ? PHASES[view.setting - 1] : null;

  const pinAt = at(pin, R_PIN);
  const lead = (((pin - VN.valvePin) % 360) + 360) % 360;
  const leadLabel = shown(VN.valvePin + lead / 2, 31.5);
  const pinLabel = shown(pin, 37);

  return (
    <div className="aen-vern">
      <figure className="aen-vern-fig">
        <svg
          viewBox="-44 -44 88 88"
          role="img"
          aria-label={`The phase adjuster from the front: the index disc bolted to the keyed disc through two of its ten outer holes, the crank pin in one of its nine inner holes, ${Math.round(lead)} degrees ahead of the valve crank: a phase angle of ${setting.nominal} degrees.`}
        >
          <g transform={`rotate(${f(TURN)})`}>
            <path d={VN.keyedDisc} fillRule="evenodd" className="aen-vern-keyed" />
            <g transform={`rotate(${f(rho)})`}>
              <path d={VN.indexDisc} fillRule="evenodd" className="aen-vern-index" />
              {/* The two rings of holes. */}
              {VN.boltHoles.map((h) => {
                const p = at(h.angle, h.r);
                return <circle key={`b${h.angle}`} cx={p.x} cy={p.y} r={2.75} className="aen-vern-ring-outer" />;
              })}
              {VN.pinHoles.map((h) => {
                const p = at(h.angle, h.r);
                return <circle key={`p${h.angle}`} cx={p.x} cy={p.y} r={1.95} className="aen-vern-ring-inner" />;
              })}
            </g>
            {/* The valve crank's direction, and the power crank pin's. */}
            <line x1={0} y1={0} {...(() => { const p = at(VN.valvePin, 30); return { x2: p.x, y2: p.y }; })()} className="aen-vern-ref" />
            <line x1={0} y1={0} x2={pinAt.x} y2={pinAt.y} className="aen-vern-arm" />
            {BOLTS.map((b) => {
              const p = at(b, R_BOLT);
              return (
                <g key={b} transform={`translate(${p.x} ${p.y})`}>
                  <circle r={3.9} className="aen-vern-washer" />
                  <polygon
                    points={Array.from({ length: 6 }, (_, i) => {
                      const a = (i * 60 * Math.PI) / 180;
                      return `${f(2.75 * Math.cos(a))},${f(2.75 * Math.sin(a))}`;
                    }).join(' ')}
                    className="aen-vern-bolt"
                  />
                </g>
              );
            })}
            <circle cx={pinAt.x} cy={pinAt.y} r={4.75} className="aen-vern-bearing" />
            <circle cx={pinAt.x} cy={pinAt.y} r={1.585} className="aen-vern-pin" />
          </g>
          <path d={arcPath(VN.valvePin, VN.valvePin + lead, 31.5)} className="aen-vern-arc" />
          <text x={0} y={-36.5} textAnchor="middle" className="aen-vern-label">valve crank</text>
          <text
            x={pinLabel.x}
            y={pinLabel.y + 1.4}
            textAnchor={pinLabel.x > 0 ? 'start' : 'end'}
            className="aen-vern-label"
          >
            crank pin
          </text>
          <text x={leadLabel.x + 1.5} y={leadLabel.y - 1.5} textAnchor="start" className="aen-vern-lead">
            {Math.round(lead)}°
          </text>
        </svg>
        <ul className="aen-vern-key" aria-hidden="true">
          <li>
            <span className="aen-vern-key-outer" /> 10 bolt holes, 34° apart
          </li>
          <li>
            <span className="aen-vern-key-inner" /> 9 pin holes, 36° apart
          </li>
        </ul>
        <figcaption>
          The index disc from the front, the keyed disc behind it. The pin leads the valve crank by {Math.round(lead)}°, so the power piston turns around{' '}
          {setting.nominal}° of crank after the valve crank&apos;s dead centre: a phase angle of{' '}
          <strong>{setting.nominal}°</strong>.
        </figcaption>
      </figure>

      <div className="aen-vern-text">
        <p>
          The power crank has no arm. Its pin rides in an <strong>index disc</strong> that turns freely on the shaft
          until it&apos;s bolted to a <strong>keyed disc</strong> that turns with it, so where the bolts go sets
          where the pin is, and with it the phase angle: when, in the valve&apos;s cycle, the power piston turns
          around.
        </p>
        <p>
          The trick is in the two rings of holes. The outer ring has ten bolt holes <strong>34°</strong> apart; the
          inner ring has nine pin holes <strong>36°</strong> apart. Bolt the disc one hole further round and it
          turns 34°; move the pin one hole back and it gives back 36°. The pin ends up just{' '}
          <strong>2°</strong> from where it was: a vernier, cut into two aluminum discs. Mate the outer holes, line
          up the inner ones, and the timing moves a degree or two at a time, from 117° to 133°, with two bolts and a
          pin.
        </p>
        <div className="aen-vern-pick" role="radiogroup" aria-label="Phase angle">
          {PHASES.map((p, i) => (
            <button
              key={p.nominal}
              type="button"
              role="radio"
              aria-checked={i === view.setting}
              className={`aen-vern-btn${i === BEST_PHASE ? ' aen-vern-best' : ''}`}
              onClick={() => engineClock.setSetting(i)}
            >
              {p.nominal}°
            </button>
          ))}
        </div>
        <p className="aen-vern-step">
          {prev ? (
            <>
              From {prev.nominal}°: the bolts one hole round (the disc turns 34°), the pin one hole back (−36°):{' '}
              <strong>2°</strong> later.
            </>
          ) : (
            <>The earliest setting: the pin as far ahead of the valve crank as the holes allow.</>
          )}{' '}
          {view.setting === BEST_PHASE ? <>The engine ran best here, at 131°.</> : null}
        </p>
        <p className="aen-vern-note">
          Change it here and the 3D model and the section above follow. The team planned it in the analysis below:
          centred on 125°, four 2° steps either way.
        </p>
      </div>
    </div>
  );
}
