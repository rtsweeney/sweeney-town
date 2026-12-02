// ── The Indoor Ice Ax, as the 3D viewer shows it ────────────────────────────────
// The GLB is built by scripts/build-ice-ax.py from Ice_Axe_Complete.STEP: the three
// plates (split into faces and edges, with texture coordinates), the four square head
// screws and flange nuts, and the hook belting. `parts` matches node names by prefix.

import type { CadModel } from './cadModel';

export const ICE_AX_GLB = '/cad/indoor-ice-ax/indoor-ice-ax.glb';
export const ICE_AX_STEP_ZIP = '/cad/indoor-ice-ax/indoor-ice-ax-step.zip';

export const ICE_AX_CAD: CadModel = {
  src: ICE_AX_GLB,
  label:
    'A 3D model of the indoor ice ax: an aluminum center plate sandwiched between two wooden outer plates, bolted through with four square head screws and flange nuts, with belting over the pick. Drag to turn it, scroll or pinch to zoom, and explode it to see the layers.',
  appearances: {
    wood: {
      label: 'Wood',
      note: 'The two outer plates, ½ in',
      color: '#d9b98a',
      opacity: 1,
      metalness: 0,
      roughness: 0.72,
      clearcoat: 0.15,
      texture: 'wood',
    },
    aluminum: {
      label: 'Aluminum',
      note: 'The center plate, 0.090 in: the pick and the spine',
      color: '#c9ced3',
      opacity: 1,
      metalness: 1,
      roughness: 0.42,
      clearcoat: 0,
      texture: 'aluminum',
    },
    steel: {
      label: 'Steel',
      note: '4 square head screws and stainless serrated flange nuts (McMaster)',
      color: '#b4b8bd',
      opacity: 1,
      metalness: 1,
      roughness: 0.3,
      clearcoat: 0,
    },
    rubber: {
      label: 'Belting',
      note: 'Over the pick, so it hooks holds without chewing them',
      color: '#26262a',
      opacity: 1,
      metalness: 0,
      roughness: 0.82,
      clearcoat: 0,
    },
  },
  // The ax stands head up (its CAD is Y-up, like the viewer). Exploded, the sandwich comes
  // apart through its thickness (z): the right plate and its nuts come toward you, the left
  // plate and the screws go back, the aluminum stays put, the belting slides off the pick.
  parts: [
    { match: 'center_plate', appearance: 'aluminum', explode: [0, 0, 0] },
    { match: 'outer_right', appearance: 'wood', explode: [0, 0, 34] },
    { match: 'outer_left', appearance: 'wood', explode: [0, 0, -34] },
    { match: 'nut_', appearance: 'steel', explode: [0, 0, 66] },
    { match: 'screw_', appearance: 'steel', explode: [0, 0, -74] },
    { match: 'hook_belting', appearance: 'rubber', explode: [60, 0, 0] },
  ],
  view: [0.7, 0.28, 1],
};
