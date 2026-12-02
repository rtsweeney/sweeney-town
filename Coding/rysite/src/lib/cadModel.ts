// ── What the 3D viewer needs to know about a model ─────────────────────────────
// Plain data (no functions), so a server page can hand it to the client viewer.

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
  /**
   * A procedural texture, drawn in the browser: 'wood' grains the faces and shows plies on
   * the edges, 'aluminum' brushes the faces. Needs the model's texture coordinates; a mesh
   * whose material is named *_edge gets the edge version.
   */
  texture?: 'wood' | 'aluminum';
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

/** A model for src/components/CadViewer.tsx. */
export interface CadModel {
  src: string;
  /** Screen-reader description of the canvas. */
  label: string;
  appearances: Record<string, CadAppearance>;
  parts: CadPart[];
  /** Camera direction from the model's centre (any length; viewer axes as above). */
  view: [number, number, number];
}
