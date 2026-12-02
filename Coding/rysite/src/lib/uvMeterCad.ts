// ── The UV meter's enclosure, as the 3D viewer shows it ────────────────────────
// Plain data (no functions) so a server page can hand it to the client viewer.
//
// The GLB is built from 00_enclosure_assembly_all_parts.step (UV_meter_enclosure_v6):
// every part tessellated, plus the twelve M2.5 × 5 screws, which aren't in the
// STEP. Node names are the STEP's part names; `parts` below matches them by
// prefix, first rule wins.

/**
 * How a part looks. A translucent part is drawn twice: once to filter what's
 * behind it by `tint` (a multiply, the way coloured resin absorbs light, so a
 * white background turns red rather than pink), then once for its surface:
 * `color` at `opacity`, firming up toward the silhouette, plus reflections.
 */
export interface CadAppearance {
  label: string;
  /** What it is in the real world, for the legend. */
  note: string;
  /** Surface colour, and the legend swatch. */
  color: string;
  /** Light let through by each surface; omit for opaque parts. */
  tint?: string;
  /** Surface opacity, face-on. 1 = opaque. */
  opacity: number;
  metalness: number;
  roughness: number;
  clearcoat: number;
}

export interface CadPart {
  /** Node-name prefix from the GLB. */
  match: string;
  appearance: string;
  /**
   * Where the part goes when fully exploded, in mm, in the viewer's axes:
   * x right, y up (the CAD's +Z), z toward you (the CAD's −Y).
   */
  explode: [number, number, number];
  /**
   * Translucent parts that sit inside others draw first and write depth, so the
   * shells around them blend over them rather than hiding them.
   */
  inner?: boolean;
}

export interface CadModel {
  src: string;
  /** Screen-reader description of the canvas. */
  label: string;
  appearances: Record<string, CadAppearance>;
  parts: CadPart[];
  /** Camera direction from the model's centre (any length; viewer axes as above). */
  view: [number, number, number];
}

export const UV_METER_GLB = '/cad/uv-index-meter/uv-index-meter.glb';
export const UV_METER_STEP_ZIP = '/cad/uv-index-meter/uv-index-meter-step.zip';

export const UV_METER_CAD: CadModel = {
  src: UV_METER_GLB,
  label:
    'A 3D model of the UV index meter enclosure: a translucent red two-part shell with clear gaskets around the display and quartz windows, and twelve stainless steel screws. Drag to turn it, scroll or pinch to zoom.',
  appearances: {
    red: {
      label: 'Clear red resin',
      note: 'Top and bottom shells, quartz cradle and USB plug',
      color: '#d0121f',
      tint: '#f7737a',
      opacity: 0.12,
      metalness: 0,
      roughness: 0.16,
      clearcoat: 1,
    },
    clear: {
      label: 'Clear 50A',
      note: 'Perimeter, display and quartz lip gaskets',
      color: '#ffffff',
      tint: '#eef2f4',
      opacity: 0.2,
      metalness: 0,
      roughness: 0.28,
      clearcoat: 0.6,
    },
    steel: {
      label: 'Stainless steel',
      note: '12 × M2.5 × 5 socket head cap screws',
      color: '#c9ccd2',
      opacity: 1,
      metalness: 1,
      roughness: 0.26,
      clearcoat: 0,
    },
  },
  parts: [
    // The lid lifts off; the gaskets and the quartz cradle come out from under it.
    { match: '01_top_shell', appearance: 'red', explode: [0, 46, 0] },
    { match: '05_display_lip_gasket', appearance: 'clear', explode: [0, 26, 0], inner: true },
    { match: '06_quartz_lip_gasket', appearance: 'clear', explode: [0, 26, 0], inner: true },
    { match: '03_quartz_cradle', appearance: 'red', explode: [0, 14, 0], inner: true },
    { match: '04_perimeter_lip_gasket', appearance: 'clear', explode: [0, 0, 0], inner: true },
    { match: '02_bottom_shell', appearance: 'red', explode: [0, -22, 0] },
    // The plug rides with the bottom shell and pulls out of its port.
    { match: '07_usb_plug', appearance: 'red', explode: [14, -22, 0], inner: true },
    // A: up through the bottom shell into the lid. B: hold the e-ink FeatherWing to
    // the lid. C: hold the quartz cradle to the lid.
    { match: 'screw_A', appearance: 'steel', explode: [0, -52, 0] },
    { match: 'screw_B', appearance: 'steel', explode: [0, 14, 0] },
    { match: 'screw_C', appearance: 'steel', explode: [0, 2, 0] },
  ],
  view: [0.42, 0.85, 1],
};
