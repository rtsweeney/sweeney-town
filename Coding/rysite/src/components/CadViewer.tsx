'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { CadAppearance, CadModel, CadPart } from '@/lib/cadModel';
import type { CadRig, CadRigHandle, CadRigPart } from '@/lib/cadRig';
import { brushedAluminum, plywoodEdge, woodFace } from '@/components/cadTextures';

/** How much a translucent surface firms up toward its silhouette, as real tinted resin does. */
const RIM = 0.75;

// Draw order. Opaque parts (the screws) go first, as always. Then every translucent
// surface multiplies the picture by its tint: multiplying commutes, so these need no
// sorting. Then the surfaces' reflections: parts that sit inside others first, writing
// depth, so the shells around them blend over them instead of hiding them.
const ORDER_TINT = 1;
const ORDER_INNER = 2;
const ORDER_OUTER = 3;

/** The filter pass: background × tint, per surface crossed. */
function makeTint(a: CadAppearance): THREE.Material {
  return new THREE.MeshBasicMaterial({
    color: a.tint,
    blending: THREE.MultiplyBlending,
    premultipliedAlpha: true,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
}

type TextureKind = 'woodFace' | 'woodEdge' | 'aluminumFace';
const PAINTERS: Record<TextureKind, () => THREE.Texture> = {
  woodFace,
  woodEdge: plywoodEdge,
  aluminumFace: brushedAluminum,
};

/** Which procedural texture, if any, a face or an edge of this appearance gets. */
function textureFor(a: CadAppearance, edge: boolean): TextureKind | null {
  if (a.texture === 'wood') return edge ? 'woodEdge' : 'woodFace';
  if (a.texture === 'aluminum' && !edge) return 'aluminumFace';
  return null;
}

/** The surface pass: colour, clearcoat reflections, and a Fresnel rim on translucent parts. */
function makeSurface(a: CadAppearance, inner: boolean, map: THREE.Texture | null = null): THREE.Material {
  const m = new THREE.MeshPhysicalMaterial({
    // A texture carries the colour itself.
    color: map ? '#ffffff' : a.color,
    map,
    metalness: a.metalness,
    roughness: a.roughness,
    clearcoat: a.clearcoat,
    clearcoatRoughness: 0.08,
  });
  if (a.opacity < 1) {
    m.transparent = true;
    m.opacity = a.opacity;
    m.side = THREE.DoubleSide; // three draws back faces, then front faces
    m.depthWrite = inner;
    // Fresnel opacity: facing you it's as clear as `opacity`; edge-on it's nearly solid.
    m.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `{
          float facing = abs( dot( normal, normalize( vViewPosition ) ) );
          diffuseColor.a = mix( diffuseColor.a, 1.0, ${RIM.toFixed(2)} * pow( 1.0 - facing, 3.0 ) );
        }
        #include <opaque_fragment>`,
      );
    };
  }
  return m;
}

/** Paint one screen (pixel-run path data) into a canvas, `scale` canvas pixels per screen pixel. */
function paintScreen(
  canvas: HTMLCanvasElement,
  d: NonNullable<CadModel['display']>,
  screen: NonNullable<CadModel['display']>['screens'][number],
  scale = 4,
) {
  canvas.width = d.width * scale;
  canvas.height = d.height * scale;
  const g = canvas.getContext('2d')!;
  const [paper, ink, red] = d.inks;
  g.imageSmoothingEnabled = false;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.fillStyle = paper;
  g.fillRect(0, 0, canvas.width, canvas.height);
  g.setTransform(scale, 0, 0, scale, 0, 0);
  if (screen.dither) {
    // One inked pixel in every two, anchored at x = 0, as the firmware's lens shading.
    const tile = document.createElement('canvas');
    tile.width = 2;
    tile.height = 1;
    const t = tile.getContext('2d')!;
    t.fillStyle = ink;
    t.fillRect(0, 0, 1, 1);
    g.fillStyle = g.createPattern(tile, 'repeat')!;
    g.fill(new Path2D(screen.dither));
  }
  g.fillStyle = ink;
  g.fill(new Path2D(screen.black));
  g.fillStyle = red;
  g.fill(new Path2D(screen.red));
}

/** The stage: a soft light-grey sweep, brightest just above the model (matches .cadv-stage). */
function makeBackdrop(): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  const lin = g.createLinearGradient(0, 0, 0, 256);
  lin.addColorStop(0, '#f3f3f7');
  lin.addColorStop(1, '#e4e5ec');
  g.fillStyle = lin;
  g.fillRect(0, 0, 256, 256);
  const rad = g.createRadialGradient(128, 97, 0, 128, 97, 150);
  rad.addColorStop(0, 'rgba(255, 255, 255, 1)');
  rad.addColorStop(1, 'rgba(255, 255, 255, 0)');
  g.fillStyle = rad;
  g.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** A soft round shadow to stand the model on: cheaper and calmer than real shadow maps. */
function makeContactShadow(): THREE.Mesh {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, 'rgba(20, 8, 12, 0.34)');
  grad.addColorStop(0.55, 'rgba(20, 8, 12, 0.12)');
  grad.addColorStop(1, 'rgba(20, 8, 12, 0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false }),
  );
  mesh.rotation.x = -Math.PI / 2;
  mesh.renderOrder = -1;
  return mesh;
}

/** One part: a glTF node, which is a Mesh, or a Group of Meshes when it has several materials. */
interface Placed {
  node: THREE.Object3D;
  base: THREE.Vector3;
  /** How the GLB turns it. */
  q0: THREE.Quaternion;
  explode: THREE.Vector3;
  /** Geometry bounds, mm, about the node's own origin. */
  box: THREE.Box3;
  /** A rig's motion, in the GLB's millimetres: turn by mq, then shift by mt. */
  mq: THREE.Quaternion | null;
  mt: THREE.Vector3 | null;
}

/** How a mesh is drawn in one of its looks: its material, draw order and tint pass, if any. */
interface Finish {
  material: THREE.Material;
  order: number;
  tint: THREE.Mesh | null;
}

function meshesOf(node: THREE.Object3D): THREE.Mesh[] {
  const out: THREE.Mesh[] = [];
  node.traverse((o) => { if ((o as THREE.Mesh).isMesh) out.push(o as THREE.Mesh); });
  return out;
}

type Status = 'loading' | 'ready' | 'error';

export default function CadViewer({
  model,
  rig,
  controls: extraControls,
}: {
  model: CadModel;
  /** Moves the model (see src/lib/cadRig.ts). */
  rig?: CadRig;
  /** More controls, before the explode slider. */
  controls?: ReactNode;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const applyRef = useRef<((t: number) => void) | null>(null);
  const resetRef = useRef<(() => void) | null>(null);
  const pressRef = useRef<(() => void) | null>(null);
  const [screenIdx, setScreenIdx] = useState(0);
  const [status, setStatus] = useState<Status>('loading');
  const [explode, setExplode] = useState(0);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    // ?poster: a still on plain white, for the build cards' renders (scripts/render-cad-cards.js).
    const poster = new URLSearchParams(window.location.search).has('poster');

    // Opaque, with the backdrop drawn in WebGL: a multiply needs real pixels to filter.
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.toneMapping = THREE.NeutralToneMapping;
    renderer.domElement.setAttribute('role', 'img');
    renderer.domElement.setAttribute('aria-label', model.label);
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const backdrop = makeBackdrop();
    scene.background = poster ? new THREE.Color('#ffffff') : backdrop;
    const pmrem = new THREE.PMREMGenerator(renderer);
    const room = new RoomEnvironment();
    const env = pmrem.fromScene(room, 0.03).texture;
    scene.environment = env;
    const key = new THREE.DirectionalLight(0xffffff, 1.6);
    key.position.set(60, 140, 90);
    scene.add(key, new THREE.HemisphereLight(0xffffff, 0x442233, 0.5));

    const camera = new THREE.PerspectiveCamera(28, 1, 1, 5000);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.autoRotate = !reduceMotion && !poster;
    controls.autoRotateSpeed = 0.7;
    controls.addEventListener('start', () => { controls.autoRotate = false; });

    const shadow = makeContactShadow();
    scene.add(shadow);

    const placed: Placed[] = [];
    // The model's centre, in the GLB's millimetres: the viewer turns it about this.
    const centre = new THREE.Vector3();
    // Things a rig draws, in the GLB's millimetres; hidden while the model is exploded.
    const overlay = new THREE.Group();
    overlay.name = 'rig-overlay';
    let handle: CadRigHandle | null = null;
    let screenTex: THREE.CanvasTexture | null = null;
    let pressTargets: THREE.Object3D[] = [];
    const viewDir = new THREE.Vector3(...model.view).normalize();
    let fitDist = 1;
    let explodeNow = 0;
    let dirty = true;

    // Bounds of the layout at explode t: for centring, fitting and the shadow.
    const layoutBox = (t: number) => {
      const all = new THREE.Box3();
      const b = new THREE.Box3();
      for (const p of placed) {
        b.copy(p.box).translate(p.base).translate(p.explode.clone().multiplyScalar(t));
        all.union(b);
      }
      return all;
    };

    /**
     * How far the camera must be, looking along `dir`, to frame the box. The box is wrapped
     * in an upright cylinder (radius: half its footprint's diagonal), so the fit holds while
     * the model turns about the vertical, auto-rotating or dragged; long, flat parts fill the
     * frame instead of sitting small inside a sphere. The extremes are measured from the
     * cylinder's nearest edge, which perspective makes largest.
     */
    const distanceToFit = (box: THREE.Box3, dir: THREE.Vector3) => {
      const size = box.getSize(new THREE.Vector3());
      const r = Math.hypot(size.x, size.z) / 2;
      const sinUp = Math.min(1, Math.abs(dir.y) / dir.length());
      const cosUp = Math.sqrt(1 - sinUp * sinUp);
      const tanV = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2);
      const tanH = tanV * camera.aspect;
      const halfH = r * sinUp + (size.y / 2) * cosUp;
      const nearest = r * cosUp + (size.y / 2) * sinUp;
      return (nearest + Math.max(r / tanH, halfH / tanV)) * 1.04;
    };

    // Where a part goes: where the GLB has it, moved by the rig (if it's moving it), plus the
    // explode offset. The rig's motion is in the GLB's frame, so it's applied about `centre`.
    const place = (p: Placed) => {
      p.node.position.copy(p.base);
      p.node.quaternion.copy(p.q0);
      if (p.mq || p.mt) {
        p.node.position.add(centre);
        if (p.mq) {
          p.node.position.applyQuaternion(p.mq);
          p.node.quaternion.premultiply(p.mq);
        }
        if (p.mt) p.node.position.add(p.mt);
        p.node.position.sub(centre);
      }
      p.node.position.addScaledVector(p.explode, explodeNow);
    };

    const apply = (t: number) => {
      explodeNow = t;
      overlay.visible = t === 0;
      for (const p of placed) place(p);
      const box = layoutBox(t);
      const centre = box.getCenter(new THREE.Vector3());
      // Keep the visitor's own zoom and angle; follow the model's centre and size.
      const zoom = camera.position.distanceTo(controls.target) / fitDist;
      const dir = camera.position.clone().sub(controls.target).normalize();
      fitDist = distanceToFit(box, dir);
      controls.target.copy(centre);
      camera.position.copy(centre).addScaledVector(dir, fitDist * zoom);
      const size = box.getSize(new THREE.Vector3());
      shadow.position.set(centre.x, box.min.y - 0.4, centre.z);
      shadow.scale.set(size.x * 1.5, size.z * 1.5, 1);
      dirty = true;
    };

    const reset = () => {
      const box = layoutBox(0);
      explodeNow = 0;
      overlay.visible = true;
      for (const p of placed) place(p);
      fitDist = distanceToFit(box, viewDir);
      controls.target.copy(box.getCenter(new THREE.Vector3()));
      // A poster frames the whole model, shadow and all, for its card; visitors start closer in.
      camera.position.copy(controls.target).addScaledVector(viewDir, fitDist / (poster ? 1 : (model.zoom ?? 1)));
      controls.update();
      const size = box.getSize(new THREE.Vector3());
      shadow.position.set(controls.target.x, box.min.y - 0.4, controls.target.z);
      shadow.scale.set(size.x * 1.5, size.z * 1.5, 1);
      dirty = true;
    };

    const resize = () => {
      const w = host.clientWidth;
      const h = host.clientHeight;
      if (!w || !h) return;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      if (placed.length) {
        // Hold the zoom the visitor chose while the frame changes shape.
        const zoom = camera.position.distanceTo(controls.target) / fitDist;
        const box = layoutBox(explodeNow);
        const dir = camera.position.clone().sub(controls.target).normalize();
        fitDist = distanceToFit(box, dir);
        camera.position.copy(controls.target).addScaledVector(dir, fitDist * zoom);
      }
      dirty = true;
    };

    const rules = (name: string): CadPart | undefined => model.parts.find((p) => name.startsWith(p.match));
    const materials = new Map<string, THREE.Material>();
    // Meshes with an x-ray look, and both their finishes.
    const xrays: { mesh: THREE.Mesh; normal: Finish; xray: Finish }[] = [];
    const textures = new Map<TextureKind, THREE.Texture>();
    const texture = (kind: TextureKind | null) => {
      if (!kind) return null;
      if (!textures.has(kind)) textures.set(kind, PAINTERS[kind]());
      return textures.get(kind)!;
    };
    const scaled = new Set<THREE.BufferGeometry>();
    let disposed = false;

    /** Dress a mesh in an appearance: its surface, and a tint pass if it filters light. */
    const finish = (mesh: THREE.Mesh, key: string, look: CadAppearance, inner: boolean): Finish => {
      // A plate's edges are their own primitive, with a material named *_edge.
      const edge = (mesh.userData.glbMaterial as string).endsWith('_edge');
      const kind = textureFor(look, edge);
      const matKey = `${key}:${inner ? 'in' : 'out'}:${kind ?? 'plain'}`;
      if (!materials.has(matKey)) materials.set(matKey, makeSurface(look, inner, texture(kind)));
      let tint: THREE.Mesh | null = null;
      if (look.tint) {
        const tintKey = `${key}:tint`;
        if (!materials.has(tintKey)) materials.set(tintKey, makeTint(look));
        tint = new THREE.Mesh(mesh.geometry, materials.get(tintKey)!);
        tint.renderOrder = ORDER_TINT;
        mesh.add(tint); // rides along when the part explodes
      }
      const order = look.opacity < 1 ? (inner ? ORDER_INNER : ORDER_OUTER) : 0;
      return { material: materials.get(matKey)!, order, tint };
    };
    const wear = (mesh: THREE.Mesh, f: Finish, on: boolean) => {
      if (on) {
        mesh.material = f.material;
        mesh.renderOrder = f.order;
      }
      if (f.tint) f.tint.visible = on;
    };

    new GLTFLoader().load(
      model.src,
      (gltf) => {
        if (disposed) return;
        // The part nodes are the children of the GLB's one root node.
        const root = gltf.scene.children.length === 1 ? gltf.scene.children[0] : gltf.scene;
        for (const node of [...root.children]) {
          const rule = rules(node.name);
          const look = model.appearances[rule?.appearance ?? ''];
          if (!rule || !look) continue;
          const meshes = meshesOf(node);
          // glTF is in metres; work in millimetres, like the CAD. (The screw geometry is shared.)
          for (const mesh of meshes) {
            if (!scaled.has(mesh.geometry)) {
              mesh.geometry.scale(1000, 1000, 1000);
              mesh.geometry.computeBoundingBox();
              scaled.add(mesh.geometry);
            }
          }
          node.position.multiplyScalar(1000);
          const box = new THREE.Box3();
          for (const mesh of meshes) box.union(mesh.geometry.boundingBox!);
          // Parts that share one mesh (the Ice Ax's screws and nuts) are each turned their own way.
          box.applyMatrix4(new THREE.Matrix4().makeRotationFromQuaternion(node.quaternion));

          if (look.native) {
            // Keep the part's own colours, from the CAD.
          } else {
            for (const mesh of meshes) {
              const glbMaterial = (mesh.material as THREE.Material).name;
              mesh.userData.glbMaterial = glbMaterial;
              // A part with two finishes names the second by the GLB material it's on.
              const key = rule.materials?.[glbMaterial] ?? rule.appearance;
              const normal = finish(mesh, key, model.appearances[key] ?? look, !!rule.inner);
              wear(mesh, normal, true);
              const xlook = rule.xray ? model.appearances[rule.xray] : undefined;
              if (rule.xray && xlook) {
                const xray = finish(mesh, rule.xray, xlook, !!rule.inner);
                wear(mesh, xray, false);
                xrays.push({ mesh, normal, xray });
              }
            }
          }
          placed.push({
            node,
            base: node.position.clone(),
            q0: node.quaternion.clone(),
            explode: new THREE.Vector3(...rule.explode),
            box,
            mq: null,
            mt: null,
          });
        }
        // Centre the assembled model on the origin so it turns about its middle.
        layoutBox(0).getCenter(centre);
        for (const p of placed) p.base.sub(centre);
        gltf.scene.updateMatrixWorld(true);
        scene.add(gltf.scene);
        overlay.position.copy(centre).negate();
        scene.add(overlay);

        // The screen: the firmware's screens, painted onto the e-paper.
        const display = model.display;
        if (display) {
          const canvas = document.createElement('canvas');
          let shown = 0;
          paintScreen(canvas, display, display.screens[0]);
          screenTex = new THREE.CanvasTexture(canvas);
          screenTex.colorSpace = THREE.SRGBColorSpace;
          screenTex.anisotropy = 8;
          const paper = new THREE.MeshStandardMaterial({ map: screenTex, roughness: 0.9, metalness: 0 });
          gltf.scene.traverse((o) => {
            const m = o as THREE.Mesh;
            if (m.isMesh && (m.material as THREE.Material).name === display.material) m.material = paper;
          });
          const button = display.press ? placed.find((p) => p.node.name.startsWith(display.press!)) : undefined;
          if (button) pressTargets = meshesOf(button.node);
          pressRef.current = () => {
            shown = (shown + 1) % display.screens.length;
            paintScreen(canvas, display, display.screens[shown]);
            screenTex!.needsUpdate = true;
            setScreenIdx(shown);
            if (button) {
              // A short press: the button dips a millimetre and comes back.
              button.node.position.y -= 1;
              setTimeout(() => {
                place(button);
                dirty = true;
              }, 140);
            }
            dirty = true;
          };
        }
        if (rig) {
          const parts = new Map<string, CadRigPart>();
          for (const p of placed) {
            parts.set(p.node.name, {
              name: p.node.name,
              move: (q, t) => {
                p.mq = q ? (p.mq ?? new THREE.Quaternion()).copy(q) : null;
                p.mt = t ? (p.mt ?? new THREE.Vector3()).copy(t) : null;
                place(p);
                dirty = true;
              },
            });
          }
          handle = rig({
            parts,
            overlay,
            poster,
            setXray: (on) => {
              for (const x of xrays) {
                wear(x.mesh, on ? x.xray : x.normal, true);
                wear(x.mesh, on ? x.normal : x.xray, false);
              }
              dirty = true;
            },
          });
        }
        resize();
        reset();
        applyRef.current = (t) => apply(t);
        resetRef.current = () => {
          explodeNow = 0;
          setExplode(0);
          reset();
        };
        setStatus('ready');
      },
      undefined,
      () => { if (!disposed) setStatus('error'); },
    );

    let visible = true;
    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; });
    io.observe(host);
    const ro = new ResizeObserver(resize);
    ro.observe(host);
    controls.addEventListener('change', () => { dirty = true; });

    // Clicking the model's button presses it (a click, not the end of a drag).
    const ray = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    const overButton = (e: PointerEvent) => {
      if (!pressTargets.length) return false;
      const r = renderer.domElement.getBoundingClientRect();
      ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(ndc, camera);
      return ray.intersectObjects(pressTargets, false).length > 0;
    };
    let downAt: [number, number] | null = null;
    const onDown = (e: PointerEvent) => { downAt = [e.clientX, e.clientY]; };
    const onUp = (e: PointerEvent) => {
      if (downAt && Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) < 5 && overButton(e)) pressRef.current?.();
      downAt = null;
    };
    const onMove = (e: PointerEvent) => {
      if (e.buttons === 0) renderer.domElement.style.cursor = overButton(e) ? 'pointer' : '';
    };
    renderer.domElement.addEventListener('pointerdown', onDown);
    renderer.domElement.addEventListener('pointerup', onUp);
    renderer.domElement.addEventListener('pointermove', onMove);

    let raf = 0;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      if (!visible) return;
      controls.update();
      if (handle?.frame()) dirty = true;
      if (dirty) {
        renderer.render(scene, camera);
        dirty = false;
      }
    };
    loop();

    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      handle?.dispose();
      io.disconnect();
      ro.disconnect();
      controls.dispose();
      applyRef.current = null;
      resetRef.current = null;
      scene.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh) {
          m.geometry.dispose();
          const mats = Array.isArray(m.material) ? m.material : [m.material];
          mats.forEach((mat) => {
            (mat as THREE.MeshBasicMaterial).map?.dispose();
            mat.dispose();
          });
        }
      });
      env.dispose();
      backdrop.dispose();
      textures.forEach((t) => t.dispose());
      room.dispose();
      pmrem.dispose();
      screenTex?.dispose();
      pressRef.current = null;
      renderer.domElement.removeEventListener('pointerdown', onDown);
      renderer.domElement.removeEventListener('pointerup', onUp);
      renderer.domElement.removeEventListener('pointermove', onMove);
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, [model, rig]);

  return (
    <div className="cadv">
      <div ref={hostRef} className="cadv-stage">
        {status !== 'ready' && (
          <p className="cadv-status" role="status">
            {status === 'loading' ? 'Loading the model…' : 'The 3D model didn’t load. The STEP download below still works.'}
          </p>
        )}
      </div>
      <div className="cadv-controls">
        {extraControls}
        <label className="cadv-explode">
          <span>Explode</span>
          <input
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={explode}
            disabled={status !== 'ready'}
            onChange={(e) => {
              const t = Number(e.target.value);
              setExplode(t);
              applyRef.current?.(t);
            }}
          />
        </label>
        {model.display && (
          <button type="button" className="cadv-reset" disabled={status !== 'ready'} onClick={() => pressRef.current?.()}>
            Press the button
          </button>
        )}
        <button type="button" className="cadv-reset" disabled={status !== 'ready'} onClick={() => resetRef.current?.()}>
          Reset view
        </button>
        {model.display && (
          <span className="sr-only" aria-live="polite">
            {status === 'ready' ? `The screen shows ${model.display.screens[screenIdx].label}` : ''}
          </span>
        )}
      </div>
    </div>
  );
}
