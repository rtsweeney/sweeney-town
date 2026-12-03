// ── Running the air engine in the 3D viewer ─────────────────────────────────────────
// A rig for src/components/CadViewer.tsx (see src/lib/cadRig.ts): every frame it reads the
// page's engine clock and moves the parts to match (the crankshaft turns, the slotted rod
// drives the spool, the power piston rides its crank), and when the air is shown, it turns
// the cylinders and tubing see-through and draws what's inside them: the air in each
// chamber and line, coloured by where it's connected, and specks of it moving the way
// it flows. All of it from src/lib/airEngine.ts, so it agrees with the page's drawings.

import * as THREE from 'three';
import type { CadRig, CadRigPart } from '@/lib/cadRig';
import { AIR_ENGINE as G } from '@/lib/airEngineGeometry';
import {
  AIR_COLOR,
  engineAt,
  PHASES,
  powerAngle,
  REST_PHASE,
  REST_THETA,
  spoolTravel,
  type Air,
  type EngineState,
} from '@/lib/airEngine';
import { engineClock } from '@/components/engineClock';

const RAD = Math.PI / 180;
const Z = new THREE.Vector3(0, 0, 1);
const SHAFT = new THREE.Vector3(G.shaft[0], G.shaft[1], 0);

// What moves how.
const CRANKSHAFT = [
  'shaft_middle', 'shaft_output', 'shaft_short', 'keyed_disc_1', 'keyed_disc_2',
  'valve_crank_1', 'valve_crank_2', 'valve_crank_pin', 'flywheel',
];
const INDEX_DISCS = ['index_disc_1', 'index_disc_2'];
const SPOOL = ['link_pin', 'spool_rod', 'spool'];
const PISTON = ['wrist_pin', 'wrist_bearing', 'piston_clevis', 'threaded_rod', 'power_piston'];

// Where the GLB has them.
const v3 = (x: number, y: number, z = 0) => new THREE.Vector3(x, y, z);
const VALVE_PIN_REST = v3(G.valveCrank.pinRest[0], G.valveCrank.pinRest[1]);
const LINK_REST_X = G.valveCrank.linkPinRest[0];
const VALVE_AXIS_Y = G.valve.axis[0];
const VALVE_ROD_REST = Math.atan2(G.valveCrank.linkPinRest[1] - VALVE_PIN_REST.y, LINK_REST_X - VALVE_PIN_REST.x);
const POWER_PIN_REST = v3(G.powerCrank.pinRest[0], G.powerCrank.pinRest[1]);
const WRIST_REST_X = G.powerCrank.wristRest[0];
const POWER_ROD_REST = Math.atan2(G.powerCrank.axisY - POWER_PIN_REST.y, WRIST_REST_X - POWER_PIN_REST.x);
const POWER_ANGLE_REST = powerAngle(REST_THETA, REST_PHASE);

// ── The air's shapes ─────────────────────────────────────────────────────────────────
const [VY, VZ] = G.valve.axis;
const BORE_R = G.valve.bore / 2;
const OD_R = G.valve.od / 2;
const CYL_Y = G.powerCrank.axisY;
const CYL_Z = G.powerCylinder.z;
const CYL_R = G.powerCylinder.bore / 2;
const MID_R = (BORE_R + G.valve.groove.d / 2) / 2; // halfway across the groove's annulus

/** A point on a circle about the valve's axis: φ from +Y toward +Z (so -90° faces the front). */
const ring = (x: number, r: number, phi: number) => v3(x, VY + r * Math.cos(phi * RAD), VZ + r * Math.sin(phi * RAD));
const phiOf = (dir: readonly number[]) => Math.atan2(dir[2], dir[1]) / RAD;
const PORT = G.valve.ports;
const PHI_A = phiOf(PORT.A.dir); // the work ports, on top
const PHI_B = phiOf(PORT.B.dir);
const PHI_P = phiOf(PORT.P.dir); // the inlet, underneath
const PHI_EA = phiOf(PORT.exhaustA.dir);
const PHI_EB = phiOf(PORT.exhaustB.dir);

/** Around the bore, inside the annulus, by way of its front (the side the camera starts on). */
function arc(x0: number, phi0: number, x1: number, phi1: number, n = 10): THREE.Vector3[] {
  // Go whichever way passes -90°.
  let d = phi1 - phi0;
  const passesFront = (a: number, b: number) => {
    const lo = Math.min(a, b);
    const hi = Math.max(a, b);
    return [-90, 270, -450].some((f) => f >= lo && f <= hi);
  };
  if (!passesFront(phi0, phi0 + d)) d = d > 0 ? d - 360 : d + 360;
  return Array.from({ length: n + 1 }, (_, i) => ring(x0 + ((x1 - x0) * i) / n, MID_R, phi0 + (d * i) / n));
}

const pts = (a: readonly (readonly number[])[]) => a.map((p) => v3(p[0], p[1], p[2]));
const along = (p: readonly number[], d: readonly number[], k: number) => v3(p[0] + d[0] * k, p[1] + d[1] * k, p[2] + d[2] * k);

/** The lines the air takes, in the GLB's millimetres. */
function lines() {
  const F = G.fittings;
  const portOut = (x: number, phi: number) => [ring(x, MID_R, phi), ring(x, OD_R, phi)];
  const powerA = F.fitting_power_a.end;
  const powerB = F.fitting_power_b.end;
  const top = G.powerCylinder.top;
  const cylTop = CYL_Y + CYL_R;
  const x0 = G.powerCylinder.x[0];
  const x1 = G.powerCylinder.x[1];
  return {
    // Shop air: down the supply tube, through the inlet fitting into the groove.
    supply: [...pts(G.tubes.tube_supply).reverse(), ...portOut(PORT.P.x, PHI_P).reverse()],
    grooveA: arc(PORT.P.x, PHI_P, PORT.A.x, PHI_A),
    grooveB: arc(PORT.P.x, PHI_P, PORT.B.x, PHI_B),
    // A: out of the valve, round the loop, down into the rod side of the power piston.
    lineA: [
      ...portOut(PORT.A.x, PHI_A),
      ...pts(G.tubes.tube_a),
      v3(powerA[0], top, powerA[2]),
      v3(powerA[0], cylTop - 1.5, powerA[2]),
      v3(x0 + 2.2, cylTop - 4, CYL_Z),
    ],
    // B: the same to the cap side, through a passage in the cap end.
    lineB: [
      ...portOut(PORT.B.x, PHI_B),
      ...pts(G.tubes.tube_b),
      v3(powerB[0], top, powerB[2]),
      v3(powerB[0], cylTop - 6, powerB[2]),
      v3(x1 - 1.5, cylTop - 9, CYL_Z),
    ],
    // Exhaust: back into the valve, round the end of the bore, out of its hole into the room.
    exhaustA: [
      ...arc(PORT.A.x, PHI_A, PORT.exhaustA.x, PHI_EA),
      ring(PORT.exhaustA.x, OD_R, PHI_EA),
      along(ring(PORT.exhaustA.x, OD_R, PHI_EA).toArray(), PORT.exhaustA.dir, 16),
    ],
    exhaustB: [
      ...arc(PORT.B.x, PHI_B, PORT.exhaustB.x, PHI_EB),
      ring(PORT.exhaustB.x, OD_R, PHI_EB),
      along(ring(PORT.exhaustB.x, OD_R, PHI_EB).toArray(), PORT.exhaustB.dir, 16),
    ],
  };
}
type LineName = keyof ReturnType<typeof lines>;

/** A polyline, evenly resampled every `step` mm, for placing specks along it quickly. */
class Path {
  readonly pts: THREE.Vector3[];
  readonly length: number;
  constructor(src: THREE.Vector3[], step = 1) {
    const curve = new THREE.CatmullRomCurve3(src, false, 'centripetal');
    this.length = curve.getLength();
    const n = Math.max(2, Math.ceil(this.length / step));
    this.pts = curve.getSpacedPoints(n);
  }
  at(s: number, out: THREE.Vector3) {
    const u = Math.max(0, Math.min(1, s / this.length)) * (this.pts.length - 1);
    const i = Math.min(this.pts.length - 2, Math.floor(u));
    return out.copy(this.pts[i]).lerp(this.pts[i + 1], u - i);
  }
}

/** A hollow cylinder (an annulus swept along +X, length 1), or a solid one with r0 = 0. */
function slug(r0: number, r1: number): THREE.BufferGeometry {
  const g =
    r0 > 0
      ? new THREE.LatheGeometry([new THREE.Vector2(r0, 0), new THREE.Vector2(r1, 0), new THREE.Vector2(r1, 1), new THREE.Vector2(r0, 1), new THREE.Vector2(r0, 0)], 48)
      : new THREE.CylinderGeometry(r1, r1, 1, 48).translate(0, 0.5, 0);
  return g.rotateZ(-Math.PI / 2); // the lathe's axis, Y, onto X
}

const SPECK_GAP = 7; // mm between specks of air
const SLOW = 40; // mm/s, the least a moving speck goes (at the page's 15 rpm)
const FAST = 260; // mm/s more, at the piston's fastest
const PEAK_FLOW = ((Math.PI / 4) * G.powerCylinder.bore ** 2 * G.powerCrank.radius * RAD) / 1000; // cm³/deg

export const airEngineRig: CadRig = (ctx) => {
  const part = (name: string): CadRigPart => {
    const p = ctx.parts.get(name);
    if (!p) throw new Error(`air engine: no part ${name}`);
    return p;
  };
  const q = new THREE.Quaternion();
  const t = new THREE.Vector3();
  const tmp = new THREE.Vector3();
  /** Turn a part `deg` about the shaft. */
  const turn = (p: CadRigPart, deg: number) => {
    q.setFromAxisAngle(Z, deg * RAD);
    t.copy(SHAFT).sub(tmp.copy(SHAFT).applyQuaternion(q));
    p.move(q, t);
  };
  /** Turn a part `deg` (about Z) and carry the point that was at `from` to `to`. */
  const carry = (p: CadRigPart, deg: number, from: THREE.Vector3, to: THREE.Vector3) => {
    q.setFromAxisAngle(Z, deg * RAD);
    t.copy(to).sub(tmp.copy(from).applyQuaternion(q));
    p.move(q, t);
  };
  const shift = (p: CadRigPart, dx: number, dy = 0) => p.move(null, t.set(dx, dy, 0));

  const crankshaft = CRANKSHAFT.map(part);
  const indexDiscs = INDEX_DISCS.map(part);
  const spool = SPOOL.map(part);
  const piston = PISTON.map(part);
  const crankPin = part('power_crank_pin');
  const valveRod = part('valve_rod');
  const powerRod = part('power_rod');
  const crankBearing = part('crank_bearing');
  const pinNow = new THREE.Vector3();

  const pose = (s: EngineState, setting: number) => {
    const d = s.theta - REST_THETA;
    for (const p of crankshaft) turn(p, d);
    // The index discs carry the power crank pin: turned by the shaft, and by the adjuster.
    for (const p of indexDiscs) turn(p, d + PHASES[setting].rho - G.vernier.rest.rho);
    turn(crankPin, powerAngle(s.theta, s.phase) - POWER_ANGLE_REST);
    // The valve's slotted rod, from its crank pin to the link pin.
    const a = s.theta * RAD;
    pinNow.set(SHAFT.x + G.valveCrank.radius * Math.cos(a), SHAFT.y + G.valveCrank.radius * Math.sin(a), 0);
    const linkX = SHAFT.x + spoolTravel(s.theta);
    carry(valveRod, (Math.atan2(VALVE_AXIS_Y - pinNow.y, linkX - pinNow.x) - VALVE_ROD_REST) / RAD, VALVE_PIN_REST, pinNow);
    for (const p of spool) shift(p, linkX - LINK_REST_X);
    // The power rod, from its crank pin to the wrist pin.
    const { pin, wrist } = s.power;
    pinNow.set(pin.x, pin.y, 0);
    carry(powerRod, (Math.atan2(G.powerCrank.axisY - pin.y, wrist - pin.x) - POWER_ROD_REST) / RAD, POWER_PIN_REST, pinNow);
    shift(crankBearing, pin.x - POWER_PIN_REST.x, pin.y - POWER_PIN_REST.y);
    for (const p of piston) shift(p, wrist - WRIST_REST_X);
  };

  // ── The air ──
  const air = new THREE.Group();
  air.visible = false;
  ctx.overlay.add(air);
  const disposables: { dispose(): void }[] = [];
  const own = <T extends { dispose(): void }>(x: T) => {
    disposables.push(x);
    return x;
  };
  const tone = (c: string) => new THREE.Color(c);
  const COLORS: Record<Air, THREE.Color> = { supply: tone(AIR_COLOR.supply), exhaust: tone(AIR_COLOR.exhaust), shut: tone(AIR_COLOR.shut) };
  const glow = (opacity: number) =>
    own(new THREE.MeshBasicMaterial({ color: COLORS.supply, transparent: true, opacity, depthWrite: false, toneMapped: false }));

  // Chambers: slugs of air that stretch and shrink as the spool and piston move.
  const chamber = (geo: THREE.BufferGeometry, y: number, z: number) => {
    const m = new THREE.Mesh(own(geo), glow(0.42));
    m.renderOrder = 2; // inside the x-rayed cylinders, which draw at 3
    m.position.set(0, y, z);
    air.add(m);
    return m;
  };
  const valveLeft = chamber(slug(G.valve.spoolRod / 2, BORE_R), VY, VZ);
  const groove = chamber(slug(G.valve.groove.d / 2, BORE_R), VY, VZ);
  const valveRight = chamber(slug(0, BORE_R), VY, VZ);
  const rodSide = chamber(slug(G.powerCylinder.rod / 2, CYL_R), CYL_Y, CYL_Z);
  const capSide = chamber(slug(0, CYL_R), CYL_Y, CYL_Z);
  const stretch = (m: THREE.Mesh, x0: number, x1: number) => {
    m.position.x = x0;
    m.scale.x = Math.max(0.01, x1 - x0);
  };
  const paint = (m: THREE.Mesh, a: Air) => (m.material as THREE.MeshBasicMaterial).color.copy(COLORS[a]);
  paint(valveLeft, 'exhaust');
  paint(valveRight, 'exhaust');
  paint(groove, 'supply');

  // Lines: a core of colour down each run of tubing and port.
  const L = lines();
  const paths = Object.fromEntries(Object.entries(L).map(([k, v]) => [k, new Path(v)])) as Record<LineName, Path>;
  const core = (name: LineName, r: number) => {
    const p = paths[name];
    const m = new THREE.Mesh(own(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(p.pts), Math.ceil(p.length / 2), r, 10)), glow(0.5));
    m.renderOrder = 2;
    air.add(m);
    return m;
  };
  const cores: Partial<Record<LineName, THREE.Mesh>> = {
    supply: core('supply', 1.7),
    lineA: core('lineA', 1.7),
    lineB: core('lineB', 1.7),
  };
  paint(cores.supply!, 'supply');

  // Specks of air, moving along the lines while their ports are open.
  const names = Object.keys(paths) as LineName[];
  const counts = names.map((n) => Math.max(3, Math.floor(paths[n].length / SPECK_GAP)));
  const total = counts.reduce((a, b) => a + b, 0);
  const specks = new THREE.InstancedMesh(own(new THREE.SphereGeometry(1.05, 10, 8)), own(new THREE.MeshBasicMaterial({ toneMapped: false })), total);
  specks.frustumCulled = false;
  air.add(specks);
  const offset: Record<string, number> = Object.fromEntries(names.map((n) => [n, 0]));
  const m4 = new THREE.Matrix4();
  const pos = new THREE.Vector3();
  const one = new THREE.Vector3(1, 1, 1);
  const none = new THREE.Vector3(0, 0, 0);
  const rot = new THREE.Quaternion();
  const sz = new THREE.Vector3();
  const lighter = (c: THREE.Color) => c.clone().lerp(new THREE.Color('#ffffff'), 0.35);
  const SPECK: Record<Air, THREE.Color> = { supply: lighter(COLORS.supply), exhaust: lighter(COLORS.exhaust), shut: COLORS.shut };

  /** Speed (mm/s, + downstream) and colour of each line now. */
  const flows = (s: EngineState): Record<LineName, [number, Air]> => {
    const speed = (flow: number) => SLOW + FAST * Math.min(1, Math.abs(flow) / PEAK_FLOW);
    const a = s.rodSide;
    const b = s.capSide;
    const fedA = a === 'supply' ? speed(Math.max(0, s.flowA)) : 0;
    const fedB = b === 'supply' ? speed(Math.max(0, s.flowB)) : 0;
    const outA = a === 'exhaust' ? speed(Math.min(0, s.flowA)) : 0;
    const outB = b === 'exhaust' ? speed(Math.min(0, s.flowB)) : 0;
    return {
      supply: [Math.max(fedA, fedB), 'supply'],
      grooveA: [fedA, 'supply'],
      grooveB: [fedB, 'supply'],
      lineA: [a === 'supply' ? fedA : -outA, a],
      lineB: [b === 'supply' ? fedB : -outB, b],
      exhaustA: [outA, 'exhaust'],
      exhaustB: [outB, 'exhaust'],
    };
  };

  const updateAir = (s: EngineState, dt: number) => {
    stretch(valveLeft, G.valve.x[0], s.spool.left[0]);
    stretch(groove, s.spool.left[1], s.spool.right[0]);
    stretch(valveRight, s.spool.right[1], G.valve.x[1]);
    stretch(rodSide, G.powerCylinder.x[0], s.power.head);
    stretch(capSide, s.power.head + G.powerCylinder.head, G.powerCylinder.x[1]);
    paint(rodSide, s.rodSide);
    paint(capSide, s.capSide);
    paint(cores.lineA!, s.rodSide);
    paint(cores.lineB!, s.capSide);
    const f = flows(s);
    let k = 0;
    names.forEach((n, i) => {
      const path = paths[n];
      const [v, a] = f[n];
      offset[n] = (((offset[n] + v * dt) % SPECK_GAP) + SPECK_GAP) % SPECK_GAP;
      const show = v !== 0;
      const fade = n === 'exhaustA' || n === 'exhaustB' ? 16 : 0; // puffs thin out into the room
      for (let j = 0; j < counts[i]; j++, k++) {
        const along = j * SPECK_GAP + offset[n];
        let scale = show && along <= path.length ? 1 : 0;
        if (scale && fade && along > path.length - fade) scale = (path.length - along) / fade;
        path.at(along, pos);
        m4.compose(pos, rot, scale === 1 ? one : scale === 0 ? none : sz.setScalar(scale));
        specks.setMatrixAt(k, m4);
        specks.setColorAt(k, SPECK[a]);
      }
    });
    specks.instanceMatrix.needsUpdate = true;
    if (specks.instanceColor) specks.instanceColor.needsUpdate = true;
  };

  let lastTheta = NaN;
  let lastSetting = -1;
  let lastAir = false;
  let lastNow = performance.now();

  return {
    frame() {
      const view = engineClock.getView();
      const theta = engineClock.theta;
      const now = performance.now();
      const dt = Math.min(0.1, (now - lastNow) / 1000);
      lastNow = now;
      let changed = false;
      const airOn = view.airflow && !ctx.poster;
      if (airOn !== lastAir) {
        ctx.setXray(airOn);
        air.visible = airOn;
        lastAir = airOn;
        changed = true;
      }
      const moved = theta !== lastTheta || view.setting !== lastSetting;
      if (moved || (airOn && view.playing)) {
        const s = engineAt(theta, PHASES[view.setting].phase);
        if (moved) pose(s, view.setting);
        if (airOn) updateAir(s, view.playing ? dt : 0);
        lastTheta = theta;
        lastSetting = view.setting;
        changed = true;
      } else if (changed && airOn) {
        updateAir(engineAt(theta, PHASES[view.setting].phase), 0);
      }
      return changed;
    },
    dispose() {
      ctx.overlay.remove(air);
      disposables.forEach((d) => d.dispose());
    },
  };
};
