// ── Moving a model in the 3D viewer ─────────────────────────────────────────────────
// A rig is client code a page hands src/components/CadViewer.tsx (through a client
// component, since it's a function): once the model has loaded, the viewer calls it with
// the parts, and then calls its frame() every animation frame while the viewer is on
// screen. Parts move rigidly from where the GLB has them; the viewer adds the explode
// offset on top, so the explode slider keeps working while things move.

import type { Group, Quaternion, Vector3 } from 'three';

export interface CadRigPart {
  name: string;
  /**
   * Move the part from where the GLB has it: turn it by `rotation` (about the GLB's
   * origin), then shift it by `translation` (mm, in the GLB's axes). Null for no motion.
   */
  move(rotation: Quaternion | null, translation: Vector3 | null): void;
}

export interface CadRigContext {
  /** The model's parts, by GLB node name. */
  parts: Map<string, CadRigPart>;
  /**
   * For drawing things the model doesn't have (air, say): its children are placed in the
   * GLB's own millimetres. The viewer hides it while the model is exploded.
   */
  overlay: Group;
  /** Swap the parts that have an x-ray appearance into it, or back. */
  setXray(on: boolean): void;
  /** True for the build cards' stills (?poster): hold still. */
  poster: boolean;
}

export interface CadRigHandle {
  /** Called every animation frame while the viewer is on screen. True when anything changed. */
  frame(): boolean;
  dispose(): void;
}

export type CadRig = (ctx: CadRigContext) => CadRigHandle;
