"""Build the Indoor Ice Ax's 3D model and its cut sheets from its two STEP files.

    python3 -m venv .venv && .venv/bin/pip install cadquery-ocp numpy shapely
    unzip public/cad/indoor-ice-ax/indoor-ice-ax-step.zip -d /tmp/iceax
    .venv/bin/python scripts/build-ice-ax.py /tmp/iceax/Ice_Axe_Complete.STEP \\
        /tmp/iceax/Packing_Config.STEP public/cad/indoor-ice-ax/indoor-ice-ax.glb src/lib/iceAxSheets.ts

Writes two things:
  * the GLB: the three plates, the four square head screws and flange nuts, and the hook
    belting, one node each. The plates are split into faces and edges, with texture
    coordinates, so the site can grain the wood and brush the aluminium: faces are mapped flat
    (millimetres, along the ax), edges by height through the plate's own thickness (0 to 1), so
    plies line up with each plate's faces, pockets included;
  * src/lib/iceAxSheets.ts: the plates laid out on 12 x 24 in sheets as SVG paths. The two-up
    nest is Packing_Config's own (two centre plates, the second turned 179.891 degrees), rotated
    as a whole so its tightest bounding rectangle is square with the sheet, and centred. All
    three plates share one outline, so the wood sheet nests the left and right outer plates
    the same way.
"""
import json
import os
import sys

import numpy as np
from shapely import affinity, set_precision
from shapely.geometry import LineString, Polygon
from shapely.ops import polygonize, unary_union
from OCP.BRepAdaptor import BRepAdaptor_Curve
from OCP.BRepAlgoAPI import BRepAlgoAPI_Section
from OCP.GCPnts import GCPnts_QuasiUniformDeflection
from OCP.gp import gp_Dir, gp_Pln, gp_Pnt
from OCP.TopAbs import TopAbs_EDGE
from OCP.TopExp import TopExp_Explorer
from OCP.TopoDS import TopoDS

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from cadlib import Glb, bbox, gltf_rotation, leaves, load, tessellate  # noqa: E402
from cadlib import faces as faces_of  # noqa: E402
import cadlib  # noqa: E402

# The ax is drawn standing along +Y, head up: already glTF's up, so no axis swap.
cadlib.CAD_TO_GLTF = cadlib.Y_UP

SHEET_W, SHEET_H = 12 * 25.4, 24 * 25.4  # mm, portrait
GRAIN = 160.0  # mm of plate per repeat of the face textures

# STEP part name prefix -> (node name, look). Looks: the site's appearances for this model.
PARTS = [
    ("Ice_Axe_-_Outer_Left", "outer_left", "wood"),
    ("Ice_Axe_-_Outer_Right", "outer_right", "wood"),
    ("Ice_Axe", "center_plate", "aluminum"),
    ("91465A113", "screw", "steel"),
    ("93776A441", "nut", "stainless"),
    ("Hook Belting", "hook_belting", "rubber"),
]
LOOKS = {  # fallback materials for anyone opening the GLB elsewhere: colour, metallic, roughness
    "wood": ("#d9b98a", 0.0, 0.7), "aluminum": ("#c9ced3", 1.0, 0.35), "steel": ("#9ea3a8", 1.0, 0.35),
    "stainless": ("#c9ccd2", 1.0, 0.28), "rubber": ("#202022", 0.0, 0.8),
}


# ── Plate outlines ────────────────────────────────────────────────────────────────────────
def section(shape, z, defl=0.02):
    """Cross-section of a flat (Z-thickness) part at height z, as a shapely (Multi)Polygon."""
    sec = BRepAlgoAPI_Section(shape, gp_Pln(gp_Pnt(0, 0, z), gp_Dir(0, 0, 1)))
    sec.Build()
    lines = []
    exp = TopExp_Explorer(sec.Shape(), TopAbs_EDGE)
    while exp.More():
        d = GCPnts_QuasiUniformDeflection(BRepAdaptor_Curve(TopoDS.Edge(exp.Current())), defl)
        pts = [(d.Value(i).X(), d.Value(i).Y()) for i in range(1, d.NbPoints() + 1)]
        if len(pts) >= 2:
            lines.append(set_precision(LineString(pts), 1e-4))
        exp.Next()
    # polygonize returns each face with its holes cut out and every hole as a face too, so
    # nest by exterior rings: a ring inside an odd number of others is a hole.
    rings = sorted((Polygon(f.exterior) for f in polygonize(unary_union(lines))), key=lambda r: -r.area)
    out = None
    for r in rings:
        depth = sum(1 for q in rings if q is not r and q.area > r.area and q.contains(r.representative_point()))
        out = (r if out is None else out.union(r)) if depth % 2 == 0 else out.difference(r)
    return out


def layers(shape):
    """The part's constant-section layers: the heights of its flat (Z-facing) faces cut it into
    slabs whose cross-section doesn't change. Returns (z_low, z_high) per slab."""
    from OCP.BRepAdaptor import BRepAdaptor_Surface
    from OCP.GeomAbs import GeomAbs_Plane
    heights = set()
    for f in faces_of(shape):
        if BRepAdaptor_Surface(f).GetType() == GeomAbs_Plane:
            lo, hi = bbox(f)
            if hi[2] - lo[2] < 1e-6:
                heights.add(round(float(lo[2]), 4))
    zs = sorted(heights)
    return [(a, b) for a, b in zip(zs, zs[1:]) if b - a > 1e-3]


def profile_and_pockets(shape):
    """The through-cut profile (material in any layer: outline minus through-holes) and the
    pockets (what's missing from some layers), each with its depth in mm. Sections are taken
    mid-layer, never on a flat face, where a section is degenerate."""
    slabs = layers(shape)
    secs = [section(shape, (a + b) / 2) for a, b in slabs]
    profile = unary_union(secs)
    lo, hi = slabs[0][0], slabs[-1][1]
    pockets = []
    missing = unary_union([profile.difference(s) for s in secs]).buffer(-0.01).buffer(0.01)
    for g in getattr(missing, "geoms", [missing]):
        if g.area < 1.0:
            continue
        open_slabs = [ab for ab, s in zip(slabs, secs) if s.intersection(g).area < 0.5 * g.area]
        depth = (hi - min(a for a, _ in open_slabs)) if open_slabs[-1][1] == hi else (max(b for _, b in open_slabs) - lo)
        pockets.append((g, depth))
    return profile, pockets


def placed_xy(geom, trsf):
    """Apply the in-plane (X/Y) part of a placement to a shapely geometry."""
    a, b, c = (trsf.Value(1, j) for j in (1, 2, 4))
    d, e, f = (trsf.Value(2, j) for j in (1, 2, 4))
    return affinity.affine_transform(geom, [a, b, d, e, c, f])


def svg_path(geom, flip_h):
    """SVG path data (y down) for a polygon with holes, 0.01 mm precision, lightly simplified."""
    out = []
    for poly in getattr(geom, "geoms", [geom]):
        poly = poly.simplify(0.03, preserve_topology=True)
        for ring in [poly.exterior, *poly.interiors]:
            pts = np.asarray(ring.coords)[:-1]
            out.append("M" + "L".join(f"{x:.2f} {flip_h - y:.2f}" for x, y in pts) + "Z")
    return "".join(out)


# ── The sheets ────────────────────────────────────────────────────────────────────────────
def nest_rotation(polys):
    """Angle (degrees) that turns the nest's minimum-area bounding rectangle square with the
    sheet (long side vertical), and the nest's size once turned."""
    hull = np.asarray(unary_union(polys).convex_hull.exterior.coords)
    best = None
    for th in np.arange(-90.0, 90.0, 0.001):
        t = np.radians(th)
        p = hull @ np.array([[np.cos(t), -np.sin(t)], [np.sin(t), np.cos(t)]]).T
        w, h = np.ptp(p[:, 0]), np.ptp(p[:, 1])
        if h >= w and (best is None or w * h < best[1] * best[2]):
            best = (th, w, h)
    return best


def build_sheets(complete_path, packing_path):
    cdoc, cst, _ = load(complete_path)
    pdoc, pst, _ = load(packing_path)
    plates = {}
    for leaf in leaves(cst):
        name = next((n for p, n, _ in PARTS if leaf.part.startswith(p)), None)
        if name in ("outer_left", "outer_right", "center_plate"):
            # In the part's own frame: the nest's placements apply to that.
            plates[name] = profile_and_pockets(cst.GetShape_s(leaf.label))
    slots = [leaf.loc.Transformation() for leaf in leaves(pst)]
    assert len(slots) == 2, "Packing_Config should nest two plates"

    outline = plates["center_plate"][0]
    th, w, h = nest_rotation([placed_xy(outline, t) for t in slots])
    nest = unary_union([placed_xy(outline, t) for t in slots])
    c = nest.centroid
    turned = affinity.rotate(nest, th, origin=c)
    x0, y0, x1, y1 = turned.bounds
    dx, dy = SHEET_W / 2 - (x0 + x1) / 2, SHEET_H / 2 - (y0 + y1) / 2

    def on_sheet(geom, slot):
        return affinity.translate(affinity.rotate(placed_xy(geom, slot), th, origin=c), dx, dy)

    a, b = (on_sheet(outline, t) for t in slots)
    gap = a.distance(b)
    bx0, by0, bx1, by1 = unary_union([a, b]).bounds
    sheets = []
    for sid, material, thickness, note, names in (
        ("wood", "Wood", "½ in", "The left and right outer plates. One sheet per ax.",
         ("outer_left", "outer_right")),
        ("aluminum", "Aluminum", "0.090 in", "Two center plates: one sheet does a pair of axes.",
         ("center_plate", "center_plate")),
    ):
        parts = []
        for name, slot in zip(names, slots):
            prof, pockets = plates[name]
            parts.append({
                "label": {"outer_left": "Outer plate, left", "outer_right": "Outer plate, right",
                          "center_plate": "Center plate"}[name],
                "d": svg_path(on_sheet(prof, slot), SHEET_H),
                "pockets": [{"d": svg_path(on_sheet(g, slot), SHEET_H), "depth": round(float(dep), 1)}
                            for g, dep in pockets],
            })
        sheets.append({"id": sid, "material": material, "thickness": thickness, "note": note, "parts": parts})
    info = {
        "angle": round(float(th), 2), "gap": round(float(gap), 2),
        "margins": [round(float(m), 2) for m in (bx0, SHEET_W - bx1, by0, SHEET_H - by1)],
        "nest": [round(float(w), 2), round(float(h), 2)],
    }
    del cdoc, pdoc
    return sheets, info


def write_ts(path, sheets, info):
    body = (
        "// Generated by scripts/build-ice-ax.py from Ice_Axe_Complete.STEP and Packing_Config.STEP.\n"
        "// Do not edit by hand: re-run the script.\n\n"
        "/** A 12 x 24 in sheet, in millimetres (portrait; SVG y runs down). */\n"
        f"export const SHEET = {{ width: {SHEET_W:.1f}, height: {SHEET_H:.1f} }};\n\n"
        "export interface SheetPart {\n  label: string;\n  /** The through-cut: outline and holes (fill-rule evenodd). */\n"
        "  d: string;\n  /** Pockets that don't go through, with their depth in mm. */\n"
        "  pockets: { d: string; depth: number }[];\n}\n\n"
        "export interface Sheet {\n  id: string;\n  material: string;\n  thickness: string;\n  note: string;\n"
        "  parts: SheetPart[];\n}\n\n"
        "/** The nest: how far it is turned from Packing_Config, its size, the closest the two plates\n"
        " * come, and the margins to the sheet's left, right, top and bottom edges (all mm). */\n"
        f"export const NEST = {json.dumps(info)};\n\n"
        f"export const ICE_AX_SHEETS: Sheet[] = {json.dumps(sheets, ensure_ascii=False)};\n"
    )
    with open(path, "w") as fh:
        fh.write(body)


# ── The GLB ───────────────────────────────────────────────────────────────────────────────
def plate_uvs(pos, nrm, zlo, zhi):
    """Faces (normal along Z): flat, in GRAIN units, v along the ax. Edges: u along the edge,
    v = height through the plate (0 at its bottom face, 1 at its top)."""
    face = np.abs(nrm[:, 2]) > 0.5
    uv = np.empty((len(pos), 2))
    uv[face, 0] = pos[face, 0] / GRAIN
    uv[face, 1] = pos[face, 1] / GRAIN
    along = np.where(np.abs(nrm[:, 0]) > np.abs(nrm[:, 1]), pos[:, 1], pos[:, 0])
    uv[~face, 0] = along[~face] / GRAIN
    uv[~face, 1] = (pos[~face, 2] - zlo) / (zhi - zlo)
    return uv


def build_glb(complete_path, out):
    doc, st, _ = load(complete_path)
    glb = Glb()
    counts, summary, shared = {}, [], {}
    for leaf in leaves(st):
        name, look = next(((n, lk) for p, n, lk in PARTS if leaf.part.startswith(p)), (None, None))
        if name is None:
            raise SystemExit(f"unknown part {leaf.part!r}: add it to PARTS")
        counts[name] = counts.get(name, 0) + 1
        node = name if name not in ("screw", "nut") else f"{name}_{counts[name]}"
        shape = st.GetShape_s(leaf.label)
        place = leaf.loc.Transformation()
        col, metal, rough = LOOKS[look]
        if look in ("wood", "aluminum"):
            lo, hi = bbox(shape.Moved(leaf.loc))
            groups = tessellate(shape, lambda f: "x", place)  # one group; split by normal below
            pos, nrm, idx = groups["x"]
            uv = plate_uvs(pos, nrm, lo[2], hi[2])
            face_v = np.abs(nrm[:, 2]) > 0.5
            # A triangle is a face triangle when all three of its corners are.
            tri_face = face_v[idx].all(axis=1)
            prims = []
            for kind, mask in (("face", tri_face), ("edge", ~tri_face)):
                tris = idx[mask]
                used = np.unique(tris)
                remap = np.full(len(pos), -1)
                remap[used] = np.arange(len(used))
                mat = glb.material(f"{look}_{kind}", col, metal, rough)
                prims.append((pos[used], nrm[used], remap[tris].astype(np.uint32), mat, uv[used]))
            allp = pos
        elif name in ("screw", "nut"):
            # One mesh per part, in its own frame, shared by every copy: each node carries the
            # copy's rotation and position. Small parts, so a coarser tolerance.
            key = leaf.part
            if key not in shared:
                pos, nrm, idx = tessellate(shape, lambda f: "x", None, lin=0.05, ang=0.4)["x"]
                shared[key] = (glb.mesh(name, [(pos, nrm, idx, glb.material(look, col, metal, rough))]), len(pos), len(idx))
            mesh, nv, nt = shared[key]
            t = place.TranslationPart()
            glb.node(node, mesh, (t.X(), t.Y(), t.Z()), {"step_part": leaf.part}, gltf_rotation(place))
            summary.append((node + (" (shared)" if counts[name] > 1 else ""), nv, nt))
            continue
        else:
            groups = tessellate(shape, lambda f: "x", place)
            pos, nrm, idx = groups["x"]
            prims = [(pos, nrm, idx, glb.material(look, col, metal, rough))]
            allp = pos
        cmid = (allp.min(axis=0) + allp.max(axis=0)) / 2
        prims = [(p - cmid, *rest) for p, *rest in prims]
        glb.node(node, glb.mesh(node, prims), cmid, {"step_part": leaf.part})
        summary.append((node, len(allp), len(idx)))
    glb.write(out, "Ice_Axe_Complete")
    del doc
    return summary


def main():
    complete, packing, glb_out, ts_out = sys.argv[1:5]
    for node, v, t in build_glb(complete, glb_out):
        print(f"{node:16s} {v:7d} verts {t:7d} tris")
    sheets, info = build_sheets(complete, packing)
    write_ts(ts_out, sheets, info)
    print("nest:", info)
    for s in sheets:
        print(s["id"], [(p["label"], len(p["d"]), [q["depth"] for q in p["pockets"]]) for p in s["parts"]])


if __name__ == "__main__":
    main()
