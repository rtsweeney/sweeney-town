// ── The UV meter, as the 3D viewer shows it ─────────────────────────────────────
// Plain data (no functions) so a server page can hand it to the client viewer.
//
// The GLB is built by scripts/build-uv-meter-glb.py from two STEPs: the enclosure
// (00_enclosure_assembly_all_parts.step, UV_meter_enclosure_v6) and the internals
// (Final_Look.step, from Onshape, fitted into it), plus the eight screws neither
// has. Enclosure nodes are named as in its STEP, internals int_<part>; `parts`
// below matches them by prefix, first rule wins.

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
  /** Keep the model's own materials (the internals, in their Onshape colours). */
  native?: boolean;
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
    'A 3D model of the UV index meter: a translucent red two-part shell with clear gaskets, a 16 mm stainless push button on top, and inside, the ESP32 Feather, the e-ink display, the AS7331 UV sensor under its quartz window, and a flat LiPo battery, held by twelve stainless screws. Drag to turn it, scroll or pinch to zoom, and explode it to see inside.',
  appearances: {
    red: {
      label: 'Clear red resin',
      note: 'Top and bottom shells and the quartz cradle',
      color: '#d0121f',
      tint: '#f7737a',
      opacity: 0.12,
      metalness: 0,
      roughness: 0.16,
      clearcoat: 1,
    },
    clear: {
      label: 'Clear 50A',
      note: 'Perimeter, display and quartz lip gaskets, and the USB plug',
      color: '#ffffff',
      tint: '#eef2f4',
      opacity: 0.2,
      metalness: 0,
      roughness: 0.28,
      clearcoat: 0.6,
    },
    quartz: {
      label: 'Fused quartz',
      note: 'The JGS2 window the UV sensor looks through',
      color: '#ffffff',
      tint: '#f3f9fb',
      opacity: 0.06,
      metalness: 0,
      roughness: 0.04,
      clearcoat: 1,
    },
    steel: {
      label: 'Stainless steel',
      note: '12 × M2.5 × 5 pan head Phillips (McMaster 92000A103)',
      color: '#c9ccd2',
      opacity: 1,
      metalness: 1,
      roughness: 0.26,
      clearcoat: 0,
    },
    native: {
      label: 'Electronics',
      note: 'Feather ESP32 V2, e-ink FeatherWing, AS7331 sensor, LiPo and 16 mm button',
      color: '#0b3767',
      opacity: 1,
      metalness: 0,
      roughness: 0.5,
      clearcoat: 0,
      native: true,
    },
  },
  // Exploded, top to bottom: the button rises out of the lid; the lid (with its heat-set
  // inserts); the gaskets; the quartz; the cradle, AS7331 and its screws, beside the
  // FeatherWing, its four screws and the Feather (fixed together when assembled, pulled apart
  // here to show both boards); the perimeter gasket; the LiPo lifts out of the bottom shell;
  // the closing screws drop out of the bottom.
  parts: [
    { match: 'int_button_16mm', appearance: 'native', explode: [0, 104, 0] },
    { match: '01_top_shell', appearance: 'red', explode: [0, 62, 0] },
    { match: 'int_heat_set_insert', appearance: 'native', explode: [0, 62, 0] },
    { match: '05_display_lip_gasket', appearance: 'clear', explode: [0, 42, 0], inner: true },
    { match: '06_quartz_lip_gasket', appearance: 'clear', explode: [0, 42, 0], inner: true },
    { match: 'int_quartz_window', appearance: 'quartz', explode: [0, 34, 0], inner: true },
    { match: '03_quartz_cradle', appearance: 'red', explode: [0, 26, 0], inner: true },
    { match: 'int_as7331_uv_sensor', appearance: 'native', explode: [0, 16, 0] },
    { match: 'int_sensor_screw', appearance: 'steel', explode: [0, 4, 0] },
    { match: 'int_eink_featherwing', appearance: 'native', explode: [0, 32, 0] },
    { match: 'int_feather_esp32_v2', appearance: 'native', explode: [0, 14, 0] },
    // B: hold the FeatherWing to the lid's bosses; exploded, between it and the Feather.
    { match: 'screw_B', appearance: 'steel', explode: [0, 14, 0] },
    { match: '04_perimeter_lip_gasket', appearance: 'clear', explode: [0, 0, 0], inner: true },
    { match: 'int_lipo_battery', appearance: 'native', explode: [0, -12, 0] },
    { match: 'int_battery_pad', appearance: 'native', explode: [0, -12, 0] },
    { match: '02_bottom_shell', appearance: 'red', explode: [0, -36, 0] },
    // The plug rides with the bottom shell and pulls out of its port.
    { match: '07_usb_plug', appearance: 'clear', explode: [18, -36, 0], inner: true },
    // A: close the case, up through the bottom shell into the lid.
    { match: 'screw_A', appearance: 'steel', explode: [0, -70, 0] },
  ],
  view: [0.42, 0.85, 1],
};
