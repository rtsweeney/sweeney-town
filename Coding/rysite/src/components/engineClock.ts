// ── One clock for the whole air engine page ────────────────────────────────────────
// The 3D model, the valve drawing and the phase adjuster all show the same engine, so
// they share this: the crank angle, whether it's running, whether the air is shown, and
// the phase setting. While it runs, the angle is a function of time, so anything drawing
// it reads `theta` in its own animation frame and they all agree, with no ticking here.

import { useSyncExternalStore } from 'react';
import { BEST_PHASE, PHASES, REST_THETA, wrap } from '@/lib/airEngine';

/** How fast it turns on the page: slow enough to follow. (The real one did well over 1000 rpm.) */
export const PAGE_RPM = 15;

export interface EngineView {
  playing: boolean;
  airflow: boolean;
  /** Index into PHASES. */
  setting: number;
  /** Bumped when the angle is set by hand, so paused drawings know to redraw. */
  version: number;
}

type Listener = () => void;

class EngineClock {
  private view: EngineView = { playing: false, airflow: false, setting: BEST_PHASE, version: 0 };
  private listeners = new Set<Listener>();
  private theta0 = REST_THETA;
  private t0 = 0;

  /** The crank angle now (degrees). */
  get theta(): number {
    if (!this.view.playing) return this.theta0;
    return wrap(this.theta0 + (PAGE_RPM * 6 * (performance.now() - this.t0)) / 1000);
  }

  /** The phase angle (degrees) of the current setting. */
  get phase(): number {
    return PHASES[this.view.setting].phase;
  }

  getView = (): EngineView => this.view;

  subscribe = (l: Listener) => {
    this.listeners.add(l);
    return () => {
      this.listeners.delete(l);
    };
  };

  private set(patch: Partial<EngineView>) {
    this.view = { ...this.view, ...patch };
    this.listeners.forEach((l) => l());
  }

  setPlaying(on: boolean) {
    if (on === this.view.playing) return;
    this.theta0 = this.theta;
    this.t0 = performance.now();
    this.set({ playing: on });
  }

  setTheta(deg: number) {
    this.theta0 = wrap(deg);
    this.t0 = performance.now();
    this.set({ version: this.view.version + 1 });
  }

  setAirflow(on: boolean) {
    this.set({ airflow: on });
  }

  setSetting(i: number) {
    this.set({ setting: Math.max(0, Math.min(PHASES.length - 1, i)), version: this.view.version + 1 });
  }
}

export const engineClock = new EngineClock();

const serverView: EngineView = { playing: false, airflow: false, setting: BEST_PHASE, version: 0 };

/** The clock's state, for React. (Not the angle: read engineClock.theta in a frame.) */
export function useEngineView(): EngineView {
  return useSyncExternalStore(engineClock.subscribe, engineClock.getView, () => serverView);
}
