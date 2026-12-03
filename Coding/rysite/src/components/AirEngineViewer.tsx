'use client';

// The air engine in 3D, running: the CAD viewer with the engine's rig (src/components/
// airEngineRig.ts), and controls to run it, turn it by hand and show the air inside.

import dynamic from 'next/dynamic';
import { useEffect, useRef, type ReactNode } from 'react';
import { AIR_ENGINE_CAD } from '@/lib/airEngineCad';
import AirKey from '@/components/AirKey';
import { engineClock, useEngineView } from '@/components/engineClock';

const Loading = () => (
  <div className="cadv">
    <div className="cadv-stage">
      <p className="cadv-status" role="status">Loading the model…</p>
    </div>
  </div>
);

// three.js, the viewer and the rig load in the browser only, and only on this page.
const RiggedViewer = dynamic(
  async () => {
    const [{ default: CadViewer }, { airEngineRig }] = await Promise.all([
      import('@/components/CadViewer'),
      import('@/components/airEngineRig'),
    ]);
    return function AirEngineCadViewer({ controls }: { controls: ReactNode }) {
      return <CadViewer model={AIR_ENGINE_CAD} rig={airEngineRig} controls={controls} />;
    };
  },
  { ssr: false, loading: Loading },
);

function Controls() {
  const view = useEngineView();
  const angleRef = useRef<HTMLInputElement>(null);
  const readoutRef = useRef<HTMLSpanElement>(null);

  // The slider follows the crank while it runs (set in a frame, not by re-rendering).
  useEffect(() => {
    let raf = 0;
    const show = () => {
      const deg = Math.round(engineClock.theta) % 360;
      if (angleRef.current) angleRef.current.value = String(deg);
      if (readoutRef.current) readoutRef.current.textContent = `${deg}°`;
    };
    const tick = () => {
      show();
      raf = requestAnimationFrame(tick);
    };
    if (view.playing) tick();
    else show();
    return () => cancelAnimationFrame(raf);
  }, [view.playing, view.version]);

  return (
    <>
      <button
        type="button"
        className="cadv-reset aen-play"
        aria-pressed={view.playing}
        onClick={() => engineClock.setPlaying(!view.playing)}
      >
        <span aria-hidden="true" className="aen-play-icon">{view.playing ? '❚❚' : '▶'}</span>
        {view.playing ? 'Pause' : 'Run it'}
      </button>
      <label className="cadv-explode aen-crank">
        Crank
        <input
          ref={angleRef}
          type="range"
          min={0}
          max={359}
          step={1}
          defaultValue={0}
          aria-label="Crank angle, in degrees from the valve's top dead centre"
          onChange={(e) => {
            engineClock.setPlaying(false);
            engineClock.setTheta(Number(e.currentTarget.value));
          }}
        />
        <span ref={readoutRef} className="aen-crank-deg" aria-hidden="true">0°</span>
      </label>
      <button
        type="button"
        className="cadv-reset aen-air-toggle"
        aria-pressed={view.airflow}
        onClick={() => engineClock.setAirflow(!view.airflow)}
      >
        {view.airflow ? 'Hide the air' : 'Show the air'}
      </button>
    </>
  );
}

export default function AirEngineViewer() {
  const view = useEngineView();

  // Run it from the start, unless the visitor would rather things kept still (or this is the
  // still for the build card).
  useEffect(() => {
    const still =
      window.matchMedia('(prefers-reduced-motion: reduce)').matches ||
      new URLSearchParams(window.location.search).has('poster');
    if (!still) engineClock.setPlaying(true);
    return () => engineClock.setPlaying(false);
  }, []);

  return (
    <div className="aen-viewer">
      <RiggedViewer controls={<Controls />} />
      {view.airflow && (
        <div className="aen-airnote">
          <AirKey />
          <p>
            The cylinders and tubing are see-through. Blue is shop air on its way in, orange is air on its way out;
            the specks move as fast as the piston draws or pushes them.
          </p>
        </div>
      )}
    </div>
  );
}
