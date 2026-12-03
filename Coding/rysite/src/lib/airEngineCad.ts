// ── The air engine, as the 3D viewer shows it ───────────────────────────────────
// The GLB is built by scripts/build-air-engine.py from the team's SolidWorks assembly
// (Total_Assembly.STEP), one node per part, plus the three runs of ¼ in tubing the CAD
// doesn't have. `parts` matches node names by prefix, first rule wins.
//
// The CAD is Y-up with the crankshaft along Z and the cylinders toward +X, and the GLB
// keeps those axes. The engine's front, the side its power cylinder is on, faces -Z: the
// camera starts there, so the cylinders are on the left and the flywheel on the right,
// the way the team looked at it on the bench. Explode offsets are in the same axes.

import type { CadModel } from './cadModel';

export const AIR_ENGINE_GLB = '/cad/air-engine/air-engine.glb';
export const AIR_ENGINE_STEP_ZIP = '/cad/air-engine/air-engine-step.zip';

export const AIR_ENGINE_CAD: CadModel = {
  src: AIR_ENGINE_GLB,
  label:
    'A 3D model of the compressed-air engine: an aluminum base plate carrying a square power cylinder and a round valve cylinder on the left, and on the right a built-up crankshaft in four bearing mounts with a six-spoke flywheel. A slotted rod from one crank drives the valve; a rod from the other, adjustable crank is driven by the power piston. Yellow tubing loops between the two cylinders. Drag to turn it, scroll or pinch to zoom, play it to watch it run, and show the air to see inside.',
  appearances: {
    aluminum: {
      label: 'Aluminum',
      note: 'Nearly everything: plate, mounts, brackets, flywheel, discs, rods, both cylinder bodies',
      color: '#c9ced3',
      opacity: 1,
      metalness: 1,
      roughness: 0.42,
      clearcoat: 0,
      texture: 'aluminum',
    },
    steel: {
      label: 'Steel',
      note: 'Keyed 10 mm shafts, pins, the spool’s rod, the piston rod, bearings',
      color: '#b4b8bd',
      opacity: 1,
      metalness: 1,
      roughness: 0.3,
      clearcoat: 0,
    },
    nickel: {
      label: 'Push-to-connect fittings',
      note: '⅛ NPT to ¼ in tube (McMaster 5779K108), blue release collars',
      color: '#d5d7da',
      opacity: 1,
      metalness: 1,
      roughness: 0.24,
      clearcoat: 0,
    },
    collar: {
      label: 'Release collar',
      note: '',
      color: '#2457c5',
      opacity: 1,
      metalness: 0,
      roughness: 0.45,
      clearcoat: 0.3,
    },
    tubing: {
      label: '¼ in tubing',
      note: 'Shop air in, and the loops between the cylinders. Not in the CAD: drawn from the build',
      color: '#f4c20d',
      opacity: 1,
      metalness: 0,
      roughness: 0.32,
      clearcoat: 0.6,
    },
    // X-ray, for showing the air: the cylinders and tubing turn see-through.
    ghost: {
      label: 'Cylinder (x-ray)',
      note: '',
      color: '#dde3ea',
      opacity: 0.13,
      metalness: 0,
      roughness: 0.2,
      clearcoat: 0.8,
    },
    tubingGhost: {
      label: 'Tubing (x-ray)',
      note: '',
      color: '#f4c20d',
      opacity: 0.26,
      metalness: 0,
      roughness: 0.25,
      clearcoat: 0.8,
    },
  },
  // Exploded, the crankshaft comes apart along its axis (the phase adjuster's discs fan out so
  // both hole patterns show), the cylinders lift off their pistons, the rods stand clear, and
  // the base plate drops away.
  parts: [
    { match: 'base_plate', appearance: 'aluminum', explode: [0, -46, 0] },
    // The power cylinder: the casing and its fittings lift off the piston.
    { match: 'power_casing', appearance: 'aluminum', explode: [0, 46, 0], xray: 'ghost' },
    { match: 'fitting_power', appearance: 'nickel', explode: [0, 74, 0], materials: { collar: 'collar' } },
    { match: 'power_bracket_rod', appearance: 'aluminum', explode: [-14, 0, 0] },
    { match: 'power_bracket_cap', appearance: 'aluminum', explode: [26, 0, 0] },
    { match: 'power_piston', appearance: 'steel', explode: [-4, 0, -34] },
    { match: 'threaded_rod', appearance: 'steel', explode: [-14, 0, -34] },
    { match: 'piston_clevis', appearance: 'aluminum', explode: [-24, 0, -34] },
    { match: 'wrist_pin', appearance: 'steel', explode: [-24, 0, -56] },
    { match: 'wrist_bearing', appearance: 'steel', explode: [-24, 0, -34] },
    { match: 'power_rod', appearance: 'aluminum', explode: [-10, 0, -34] },
    { match: 'crank_bearing', appearance: 'steel', explode: [0, 0, -34] },
    // The valve: the body and its fittings lift off the spool.
    { match: 'valve_body', appearance: 'aluminum', explode: [0, 52, 22], xray: 'ghost' },
    { match: 'fitting_inlet', appearance: 'nickel', explode: [0, 28, 40], materials: { collar: 'collar' } },
    { match: 'fitting_', appearance: 'nickel', explode: [0, 82, 6], materials: { collar: 'collar' } },
    { match: 'valve_bracket_far', appearance: 'aluminum', explode: [30, 0, 0] },
    { match: 'valve_bracket', appearance: 'aluminum', explode: [-16, 0, 0] },
    { match: 'linear_bearing', appearance: 'steel', explode: [-16, 0, 0] },
    { match: 'spool_rod', appearance: 'steel', explode: [0, 0, 22] },
    { match: 'spool', appearance: 'aluminum', explode: [12, 0, 22] },
    { match: 'link_pin', appearance: 'steel', explode: [0, 0, 44] },
    { match: 'valve_rod', appearance: 'aluminum', explode: [0, 0, 30] },
    // The crankshaft, along its axis.
    { match: 'shaft_mount_1', appearance: 'aluminum', explode: [0, 0, -78] },
    { match: 'bearing_1', appearance: 'steel', explode: [0, 0, -78] },
    { match: 'shaft_middle', appearance: 'steel', explode: [0, 0, -96] },
    { match: 'keyed_disc_1', appearance: 'aluminum', explode: [0, 0, -60] },
    { match: 'index_disc_1', appearance: 'aluminum', explode: [0, 0, -46] },
    { match: 'power_crank_pin', appearance: 'steel', explode: [0, 0, -34] },
    { match: 'index_disc_2', appearance: 'aluminum', explode: [0, 0, -22] },
    { match: 'keyed_disc_2', appearance: 'aluminum', explode: [0, 0, -8] },
    { match: 'shaft_mount_2', appearance: 'aluminum', explode: [0, 0, 4] },
    { match: 'bearing_2', appearance: 'steel', explode: [0, 0, 4] },
    { match: 'flywheel', appearance: 'aluminum', explode: [0, 0, 14] },
    { match: 'shaft_output', appearance: 'steel', explode: [0, 0, 18] },
    { match: 'shaft_mount_3', appearance: 'aluminum', explode: [0, 0, 24] },
    { match: 'bearing_3', appearance: 'steel', explode: [0, 0, 24] },
    { match: 'valve_crank_1', appearance: 'aluminum', explode: [0, 0, 34] },
    { match: 'valve_crank_pin', appearance: 'steel', explode: [0, 0, 44] },
    { match: 'valve_crank_2', appearance: 'aluminum', explode: [0, 0, 54] },
    { match: 'shaft_mount_4', appearance: 'aluminum', explode: [0, 0, 70] },
    { match: 'bearing_4', appearance: 'steel', explode: [0, 0, 70] },
    { match: 'shaft_short', appearance: 'steel', explode: [0, 0, 86] },
    // The tubing rises with the fittings it plugs into.
    { match: 'tube_supply', appearance: 'tubing', explode: [0, 28, 40], xray: 'tubingGhost' },
    { match: 'tube_', appearance: 'tubing', explode: [0, 80, 4], xray: 'tubingGhost' },
  ],
  view: [0.5, 0.62, -1],
  zoom: 1.45,
};

/** The appearances the legend lists, in order. */
export const AIR_ENGINE_LEGEND = ['aluminum', 'steel', 'nickel', 'tubing'] as const;
