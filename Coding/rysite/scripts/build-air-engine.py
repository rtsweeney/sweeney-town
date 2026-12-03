"""Build the air engine's 3D model, and the numbers its page animates it with, from its STEP.

    python3 -m venv .venv && .venv/bin/pip install cadquery-ocp numpy shapely
    unzip public/cad/air-engine/air-engine-step.zip -d /tmp/airengine
    .venv/bin/python scripts/build-air-engine.py /tmp/airengine/Total_Assembly.STEP \\
        public/cad/air-engine/air-engine.glb src/lib/airEngineGeometry.ts

Writes two things:
  * the GLB: one node per part (the copies of a part share one mesh, each node turned its own
    way), the aluminium with texture coordinates so the site can brush it, the push-to-connect
    fittings with their release collars as a material of their own, and the three runs of
    ¼ in tubing the CAD doesn't have: valve to power cylinder, twice, and the supply;
  * src/lib/airEngineGeometry.ts: what src/lib/airEngine.ts needs to move it: the crankshaft's
    axis, both cranks and rods, the valve's bore, spool and ports, the power cylinder, the
    phase-adjust discs (outlines and holes), the tubing's centre lines.

Two changes to the CAD, both in the GLB only (the STEP download is untouched):
  * The phase adjuster is set to 131°, the setting the engine ran best at. The CAD has the
    index discs bolted on and the crank pin in a hole that together make 161°, a hole
    outside the adjuster's 117-133° range. The index discs turn about the shaft and the pin
    moves to the hole that makes 131°.
  * The power piston sits 3.3 mm further along its threaded rod, which centres its 20 mm of
    travel in the 25 mm bore. Where the CAD has it, it would hit the rod-end cap.

The STEP is in millimetres with Y up and the crankshaft along Z, the cylinders toward +X.
The GLB keeps those axes (glTF is Y-up too).
"""
import json
import math
import os
import sys

import numpy as np
from shapely import set_precision
from shapely.geometry import LineString, Polygon
from shapely.ops import polygonize, unary_union
from OCP.BRepAdaptor import BRepAdaptor_Curve, BRepAdaptor_Surface
from OCP.BRepAlgoAPI import BRepAlgoAPI_Section
from OCP.GCPnts import GCPnts_QuasiUniformDeflection
from OCP.GeomAbs import GeomAbs_Cone, GeomAbs_Cylinder
from OCP.gp import gp_Ax1, gp_Dir, gp_Pln, gp_Pnt, gp_Trsf, gp_Vec
from OCP.TopAbs import TopAbs_EDGE
from OCP.BRep import BRep_Tool
from OCP.TopExp import TopExp_Explorer
from OCP.TopLoc import TopLoc_Location
from OCP.TopoDS import TopoDS

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from cadlib import Glb, bbox, gltf_rotation, leaves, load, tessellate  # noqa: E402
from cadlib import faces as faces_of  # noqa: E402
import cadlib  # noqa: E402

cadlib.CAD_TO_GLTF = cadlib.Y_UP  # the CAD is already Y-up

GRAIN = 160.0  # mm of part per repeat of the brushed-aluminium texture
# Tessellation tolerance (mm, radians) by STEP part: coarser for small parts and for ones that are
# mostly hidden (the threaded rod's modelled threads, the bearings inside the rod ends).
TOLERANCE = {
    "Power Threaded Rod": (0.8, 1.2), "0.125 Ball Bearing": (0.15, 0.8), "linear ball bearing": (0.08, 0.6),
    "10mm Ball Bearing": (0.06, 0.5), "BasePlate": (0.05, 0.3), "Timing Cylinder": (0.05, 0.3),
    "New Power Casing": (0.05, 0.3), "Fly Wheel 6 Bar": (0.05, 0.3),
}


def tolerance(part):
    return next((t for k, t in TOLERANCE.items() if part.startswith(k)), (0.04, 0.35))
TUBE_OD = 6.35  # ¼ in tubing

# ── Parts ─────────────────────────────────────────────────────────────────────────────────
# STEP part-name prefix -> (node name, look). Copies get numbered along a sort key (below).
NAMES = [
    ("Flywheel Shaft Mount", "shaft_mount", "aluminum"),
    ("Actual Power Cylinder Bracket", "power_bracket", "aluminum"),
    ("BasePlate", "base_plate", "aluminum"),
    ("10mm Ball Bearing", "bearing", "steel"),
    ("New Power Casing", "power_casing", "aluminum"),
    ("New Power Piston", "power_piston", "steel"),
    ("Power Pin Mount", "piston_clevis", "aluminum"),
    ("Power Threaded Rod", "threaded_rod", "steel"),
    ("Power Connecting Rod", "power_rod", "aluminum"),
    (".125 Inch Pin", "wrist_pin", "steel"),
    ("0.125 Ball Bearing", "rod_bearing", "steel"),
    ("Power Flywheel Index", "index_disc", "aluminum"),
    ("Power Flywheel outer keyed", "keyed_disc", "aluminum"),
    ("Flywheel Shaft Middle", "shaft_middle", "steel"),
    ("Flywheel Shaft Output", "shaft_output", "steel"),
    ("Flywheel Shaft Short", "shaft_short", "steel"),
    ("Timing Cylinder Bracket far", "valve_bracket_far", "aluminum"),
    ("Timing Cylinder Bracket", "valve_bracket", "aluminum"),
    ("Timing Cylinder Piston", "spool", "aluminum"),
    ("Timing Cylinder", "valve_body", "aluminum"),
    ("Timing Linkage Connecting Rod", "valve_rod", "aluminum"),
    ("Fly Wheel 6 Bar", "flywheel", "aluminum"),
    ("Timing Piston Attachment", "spool_rod", "steel"),
    ("linear ball bearing", "linear_bearing", "steel"),
    ("Timing Linkage pin", "link_pin", "steel"),
    ("Power 1.8th in NPT fitting", "fitting", "nickel"),
    ("Timing Linkage Crank to Thread", "valve_crank", "aluminum"),
    ("Part2", "valve_crank_pin", "steel"),
    ("Part4", "power_crank_pin", "steel"),
]
LOOKS = {  # fallback materials for anyone opening the GLB elsewhere: colour, metallic, roughness
    "aluminum": ("#c9ced3", 1.0, 0.42), "steel": ("#b4b8bd", 1.0, 0.3), "nickel": ("#d5d7da", 1.0, 0.25),
    "collar": ("#2457c5", 0.0, 0.45), "tubing": ("#f4c20d", 0.0, 0.35),
}


def node_names(ls, st):
    """Name every leaf: copies are told apart by where they sit."""
    found = []
    for i, lf in enumerate(ls):
        hit = next(((n, look) for p, n, look in NAMES if lf.part.startswith(p)), None)
        if hit is None:
            raise SystemExit(f"unknown part {lf.part!r}: add it to NAMES")
        lo, hi = bbox(st.GetShape_s(lf.label).Moved(lf.loc))
        found.append((i, hit[0], hit[1], (lo + hi) / 2))
    names = {}
    groups = {}
    for i, base, look, c in found:
        groups.setdefault(base, []).append((i, look, c))
    for base, items in groups.items():
        if len(items) == 1:
            i, look, _ = items[0]
            names[i] = (base, look)
        elif base == "fitting":
            # Valve: A and B on top (lower x first), the inlet underneath. Power cylinder: A, B.
            for i, look, c in items:
                if c[2] > 175:  # the valve's plane
                    n = "fitting_inlet" if c[1] < 238 else ("fitting_a" if c[0] < 152 else "fitting_b")
                else:
                    n = "fitting_power_a" if c[0] < 152 else "fitting_power_b"
                names[i] = (n, look)
        elif base in ("power_bracket",):
            for i, look, c in items:
                names[i] = ("power_bracket_rod" if c[0] < 150 else "power_bracket_cap", look)
        elif base == "rod_bearing":
            for i, look, c in items:
                names[i] = ("crank_bearing" if c[0] < 40 else "wrist_bearing", look)
        else:  # along the shaft, front (low z) first
            for k, (i, look, c) in enumerate(sorted(items, key=lambda t: t[2][2]), start=1):
                names[i] = (f"{base}_{k}", look)
    assert len(set(n for n, _ in names.values())) == len(ls), "node names must be unique"
    return names


# ── Measuring the CAD ─────────────────────────────────────────────────────────────────────
def cylinders(shape):
    """[(diameter, axis point, axis direction, (lo, hi) bbox of the face)] of a placed shape."""
    out = []
    for f in faces_of(shape):
        s = BRepAdaptor_Surface(f)
        if s.GetType() != GeomAbs_Cylinder:
            continue
        c = s.Cylinder()
        a = c.Axis()
        p, d = a.Location(), a.Direction()
        out.append((round(c.Radius() * 2, 3), np.array([p.X(), p.Y(), p.Z()]),
                    np.array([d.X(), d.Y(), d.Z()]), bbox(f)))
    return out


def axis_xy(shape, dia, tol=0.02):
    """Centre (x, y) of the Z-axis cylinders of a diameter (holes or pins), deduplicated."""
    pts = []
    for d, p, v, _ in cylinders(shape):
        if abs(d - dia) < tol and abs(abs(v[2]) - 1) < 1e-6:
            q = (round(p[0], 3), round(p[1], 3))
            if q not in pts:
                pts.append(q)
    return [np.array(q) for q in pts]


def x_extent(shape, dia, tol=0.02):
    """The x range covered by the X-axis cylindrical faces of a diameter."""
    lo, hi = math.inf, -math.inf
    for d, _, v, (a, b) in cylinders(shape):
        if abs(d - dia) < tol and abs(abs(v[0]) - 1) < 1e-6:
            lo, hi = min(lo, a[0]), max(hi, b[0])
    return lo, hi


def polar(pts, centre):
    return [(math.degrees(math.atan2(p[1] - centre[1], p[0] - centre[0])) % 360, float(np.hypot(*(p - centre))))
            for p in pts]


def rot_z(deg, centre):
    """A rotation about the crankshaft's axis (parallel to Z through `centre`)."""
    t = gp_Trsf()
    t.SetRotation(gp_Ax1(gp_Pnt(float(centre[0]), float(centre[1]), 0), gp_Dir(0, 0, 1)), math.radians(deg))
    return t


def move(dx, dy=0.0, dz=0.0):
    t = gp_Trsf()
    t.SetTranslation(gp_Vec(float(dx), float(dy), float(dz)))
    return t


def planar(rot_deg, pivot, to):
    """Rigid motion in the XY plane: turn `rot_deg` about `pivot`, then carry pivot to `to`."""
    t = move(to[0] - pivot[0], to[1] - pivot[1])
    return t.Multiplied(rot_z(rot_deg, pivot))


def ang(v):
    return math.degrees(math.atan2(v[1], v[0]))


def measure(ls, st, names):
    by = {names[i][0]: st.GetShape_s(lf.label).Moved(lf.loc) for i, lf in enumerate(ls)}
    m = {}
    # The shaft's axis: the keyed discs' bores.
    c = axis_xy(by["keyed_disc_1"], 10.0)[0]
    m["shaft"] = c
    assert np.allclose(c, [-18.11, 238.24], atol=0.02), c

    # Valve crank and its slotted rod.
    rod = by["valve_rod"]
    hole = axis_xy(rod, 6.35)[0]
    slot = sorted(axis_xy(rod, 4.763, tol=0.01), key=lambda p: p[0])  # the slot's two end arcs
    m["valve_pin"] = hole
    m["valve_crank"] = float(np.hypot(*(hole - c)))
    m["slot"] = slot
    m["b_short"] = float(np.hypot(*(slot[0] - hole)))
    m["b_long"] = float(np.hypot(*(slot[1] - hole)))
    link = axis_xy(by["link_pin"], 4.763, tol=0.01) or axis_xy(by["link_pin"], 4.76, tol=0.02)
    m["link_pin"] = link[0]
    assert abs(m["valve_crank"] - 12.7) < 0.02 and abs(m["b_short"] - 76.2) < 0.05 and abs(m["b_long"] - 89.408) < 0.05

    # Valve: bore, spool lands and groove, ports.
    body = by["valve_body"]
    bore = [d for d in cylinders(body) if abs(d[0] - 19.84) < 0.02][0]
    m["valve_axis"] = bore[1][1:]  # (y, z) of the bore's axis
    m["valve_bore"] = (19.84, *x_extent(body, 19.84))
    m["valve_od"] = 31.75
    spool = by["spool"]
    m["spool_ends"] = x_extent(spool, 19.84)
    m["groove"] = (12.7, *x_extent(spool, 12.7))
    m["spool_rod_dia"] = 9.525
    # The exhausts: plain 1/4 in holes on the underside, either side of the inlet. (There's a
    # third plain hole on top, over the inlet, that nothing in the CAD connects to.)
    holes = []
    for d, p, v, (lo, hi) in cylinders(body):
        if abs(d - 6.35) < 0.02 and abs(v[0]) < 1e-6:
            out = np.array([0, (lo[1] + hi[1]) / 2 - bore[1][1], (lo[2] + hi[2]) / 2 - bore[1][2]])
            v = v / np.linalg.norm(v)
            if np.dot(out, v) < 0:
                v = -v
            if not any(abs(h[0] - p[0]) < 0.01 for h in holes):  # each hole is two half-cylinders
                holes.append((round(float(p[0]), 3), v))
    m["exhausts"] = sorted((h for h in holes if h[1][1] < 0), key=lambda h: h[0])
    m["top_hole"] = [h for h in holes if h[1][1] > 0]
    assert len(m["exhausts"]) == 2 and len(m["top_hole"]) == 1, holes

    # Power: crank pin, rod, wrist pin, cylinder.
    prod = by["power_rod"]
    ends = sorted(axis_xy(prod, 9.525, tol=0.01) or axis_xy(prod, 9.53, tol=0.02), key=lambda p: p[0])
    m["power_pin"], m["wrist"] = ends
    m["power_crank"] = float(np.hypot(*(ends[0] - c)))
    m["power_rod_len"] = float(np.hypot(*(ends[1] - ends[0])))
    casing = by["power_casing"]
    m["power_bore"] = 40.0
    m["power_axis"] = [d for d in cylinders(casing) if abs(d[0] - 40.0) < 0.02][0][1][1:]
    head = x_extent(by["power_piston"], 40.0)
    m["head"] = head
    m["piston_rod_dia"] = 16.0
    m["rod_cap"] = x_extent(casing, 16.0)  # the rod-end cap, with the rod's hole through it
    lo40, hi40 = x_extent(casing, 40.0)
    m["power_bore_x"] = (m["rod_cap"][1], hi40)
    assert abs(m["power_crank"] - 10.0) < 0.02, m["power_crank"]
    assert abs(m["power_bore_x"][0] - 134.33) < 0.02 and abs(m["power_bore_x"][1] - 159.33) < 0.02

    # The phase adjuster's holes, about the shaft, as the CAD has them.
    idx_shape, key_shape = by["index_disc_2"], by["keyed_disc_2"]
    m["pin_holes"] = sorted(polar(axis_xy(idx_shape, 3.175, tol=0.01), c))  # 1/8 in, r 10
    m["index_bolt_holes"] = sorted(polar(axis_xy(idx_shape, 4.763, tol=0.01) + axis_xy(idx_shape, 4.762, tol=0.01), c))
    m["key_bolt_holes"] = sorted(polar(axis_xy(key_shape, 4.763, tol=0.01) + axis_xy(key_shape, 4.762, tol=0.01), c))
    m["index_z"] = float(np.mean([a[2] for a in bbox(idx_shape)]))
    m["key_z"] = float(np.mean([a[2] for a in bbox(key_shape)]))
    m["crank_pin_now"] = polar(axis_xy(by["power_crank_pin"], 3.175, tol=0.01), c)[0]
    m["by"] = by
    return m


def dedupe_angles(rows, tol=0.2):
    out = []
    for a, r in sorted(rows):
        if not out or abs(a - out[-1][0]) > tol:
            out.append((a, r))
    return out


# ── The phase adjuster ────────────────────────────────────────────────────────────────────
def vernier(m):
    """Every setting the adjuster can make, from the CAD's own holes.

    The index disc rides free on the shaft. It carries the crank pin in one of a ring of holes
    36° apart and is bolted to the keyed disc (keyed to the shaft, like the valve's crank)
    through two of a ring of holes 34° apart. Move the bolts along one hole and the disc turns
    34°; move the pin back one hole and it gains 36°: 2° net. The phase angle is the valve
    crank's angle when the power piston sits at a dead centre: 180° less the angle the power
    crank pin leads the valve crank pin by.
    """
    c = m["shaft"]
    valve_pin = ang(m["valve_pin"] - c) % 360
    pins = dedupe_angles(m["pin_holes"])
    bolts = dedupe_angles(m["index_bolt_holes"])
    keys = dedupe_angles(m["key_bolt_holes"])
    pin_a = [a for a, _ in pins]
    bolt_a = [a for a, _ in bolts]
    key_a = [a for a, _ in keys]
    assert len(pin_a) == 9 and len(bolt_a) == 10 and len(key_a) == 4, (pin_a, bolt_a, key_a)
    # Keyed-disc bolt pairs: holes 34° apart.
    pairs = []
    for i, a in enumerate(key_a):
        for b in key_a:
            if abs(((b - a) % 360) - 34) < 0.2:
                pairs.append((a, b))
    assert len(pairs) == 2, pairs
    settings = []
    for pi, (ka, kb) in enumerate(pairs):
        for j, oa in enumerate(bolt_a):
            ob = (oa + 34) % 360
            if not any(abs(((ob - x + 180) % 360) - 180) < 0.2 for x in bolt_a):
                continue  # the next hole along is the gap
            rho = (ka - oa) % 360  # turn the index disc so this pair of its holes meets the bolts
            for k, pa in enumerate(pin_a):
                pin = (pa + rho) % 360
                lead = (pin - valve_pin) % 360
                phase = (180 - lead) % 360
                if 116 < phase < 134:
                    settings.append({"pair": pi, "bolt": j, "pin": k, "rho": rho, "pin_angle": pin, "lead": lead,
                                     "phase": phase})
    cad_lead = (m["crank_pin_now"][0] - valve_pin) % 360
    # One pair of bolt holes reaches all nine settings with the nine pin holes; the other
    # reaches eight (its middle setting wants the pin hole the index disc leaves out).
    full_pair = max(range(len(pairs)), key=lambda p: sum(1 for s in settings if s["pair"] == p))
    return {"full_pair": full_pair, "valve_pin": valve_pin, "pins": pins, "bolts": bolts, "keys": keys, "pairs": pairs,
            "settings": settings, "cad_phase": (180 - cad_lead) % 360}


# ── Disc outlines, for the page's drawing of the adjuster ────────────────────────────────
def section(shape, z, defl=0.02):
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
    rings = sorted((Polygon(f.exterior) for f in polygonize(unary_union(lines))), key=lambda r: -r.area)
    out = None
    for r in rings:
        depth = sum(1 for q in rings if q is not r and q.area > r.area and q.contains(r.representative_point()))
        out = (r if out is None else out.union(r)) if depth % 2 == 0 else out.difference(r)
    return out


def disc_path(geom, c):
    """SVG path data about the shaft, as seen from the front of the engine (from -Z): the CAD's
    x runs right to left, and SVG's y runs down. A CAD rotation by +a is then SVG rotate(+a)."""
    out = []
    for poly in getattr(geom, "geoms", [geom]):
        poly = poly.simplify(0.02, preserve_topology=True)
        for ring in [poly.exterior, *poly.interiors]:
            pts = np.asarray(ring.coords)[:-1]
            out.append("M" + "L".join(f"{c[0] - x:.2f} {c[1] - y:.2f}" for x, y in pts) + "Z")
    return "".join(out)


# ── Tubing ────────────────────────────────────────────────────────────────────────────────
def fitting_axis(shape):
    """A push-to-connect fitting's axis: a point on it (the collar's centre) and the direction
    from its thread toward its tube end. (A cylinder's own axis point can be anywhere along the
    axis, so the faces' centres decide which way is out.)"""
    cyl = cylinders(shape)
    collar = [r for r in cyl if abs(r[0] - 8.91) < 0.02][0]
    thread = [r for r in cyl if abs(r[0] - 6.44) < 0.02][0]
    d = collar[2] / np.linalg.norm(collar[2])
    mid = lambda r: (r[3][0] + r[3][1]) / 2  # noqa: E731
    if np.dot(mid(collar) - mid(thread), d) < 0:
        d = -d
    # The collar's face centre, moved onto the axis.
    p = collar[1] + np.dot(mid(collar) - collar[1], d) * d
    return d, p


def fitting_end(shape):
    """A push-to-connect fitting's tube end: its centre, and the direction the tube leaves in."""
    d, p0 = fitting_axis(shape)
    # The far end of the fitting along d (from its mesh: a tilted fitting's bounding box
    # overstates its reach).
    pos = tessellate(shape, lambda f: "x", None, lin=0.05, ang=0.4)["x"][0]
    reach = float(np.max((pos - p0) @ d))
    return p0 + reach * d, d


def bezier(p0, p1, p2, p3, n):
    t = np.linspace(0, 1, n)[:, None]
    return ((1 - t) ** 3) * p0 + 3 * ((1 - t) ** 2) * t * p1 + 3 * (1 - t) * (t ** 2) * p2 + (t ** 3) * p3


def chain(*segs):
    out = [segs[0]]
    for s in segs[1:]:
        out.append(s[1:])
    return np.vstack(out)


def resample(pts, step):
    """Evenly spaced points along a polyline."""
    seg = np.linalg.norm(np.diff(pts, axis=0), axis=1)
    s = np.concatenate([[0], np.cumsum(seg)])
    n = max(2, int(math.ceil(s[-1] / step)) + 1)
    t = np.linspace(0, s[-1], n)
    return np.stack([np.interp(t, s, pts[:, k]) for k in range(3)], axis=1)


def sweep(path, radius, sides=18):
    """A tube along a polyline (parallel-transported frames), open at both ends... and capped
    with a ring so the cut end reads as tubing, not a solid rod."""
    n = len(path)
    tan = np.gradient(path, axis=0)
    tan /= np.linalg.norm(tan, axis=1, keepdims=True)
    ref = np.array([1.0, 0, 0]) if abs(tan[0][0]) < 0.9 else np.array([0, 1.0, 0])
    nrm = np.cross(tan[0], ref)
    nrm /= np.linalg.norm(nrm)
    frames = []
    for i in range(n):
        if i:
            nrm = nrm - np.dot(nrm, tan[i]) * tan[i]
            nrm /= np.linalg.norm(nrm)
        frames.append((nrm, np.cross(tan[i], nrm)))
    a = np.linspace(0, 2 * math.pi, sides, endpoint=False)
    pos, nor = [], []
    for i in range(n):
        u, v = frames[i]
        ring = np.cos(a)[:, None] * u + np.sin(a)[:, None] * v
        pos.append(path[i] + radius * ring)
        nor.append(ring)
    pos = np.vstack(pos)
    nor = np.vstack(nor)
    idx = []
    for i in range(n - 1):
        for k in range(sides):
            a0, a1 = i * sides + k, i * sides + (k + 1) % sides
            b0, b1 = a0 + sides, a1 + sides
            idx += [(a0, b0, a1), (a1, b0, b1)]
    # Cut ends: a thin annulus (the wall) facing out along the tube.
    wall = 0.8
    for end, sgn in ((0, -1), (n - 1, 1)):
        u, v = frames[end]
        ring = np.cos(a)[:, None] * u + np.sin(a)[:, None] * v
        base = len(pos)
        pos = np.vstack([pos, path[end] + radius * ring, path[end] + (radius - wall) * ring])
        nor = np.vstack([nor, np.repeat([sgn * tan[end]], 2 * sides, axis=0)])
        for k in range(sides):
            o0, o1 = base + k, base + (k + 1) % sides
            i0, i1 = o0 + sides, o1 + sides
            idx += [(o0, o1, i0), (o1, i1, i0)] if sgn > 0 else [(o0, i0, o1), (o1, i0, i1)]
    return pos, nor, np.asarray(idx, dtype=np.uint32)


def tubing(m, ends):
    """Centre lines of the tubing: each valve port loops up and over to the power cylinder's
    port on the same side (as in the build), and the supply leaves the inlet underneath,
    turns up behind the valve, and rises toward the shop-air drop."""
    def loop(a, b, rise_a, rise_b):
        (pa, da), (pb, db) = ends[a], ends[b]
        return bezier(pa, pa + rise_a * da, pb + rise_b * db, pb, 160)

    runs = {
        "tube_a": loop("fitting_a", "fitting_power_a", 46, 62),
        "tube_b": loop("fitting_b", "fitting_power_b", 46, 62),
    }
    p, d = ends["fitting_inlet"]
    back = np.array([0, 0, 1.0])
    up = np.array([0, 1.0, 0])
    low = p + 14 * d  # carry on down-and-back out of the fitting
    turn = np.array([p[0], low[1] - 4, low[2] + 18])
    rise = np.array([p[0], low[1] + 30, low[2] + 26])
    top = np.array([p[0], 316.0, low[2] + 26])
    runs["tube_supply"] = chain(
        bezier(p, p + 8 * d, low - 6 * d, low, 30),
        bezier(low, low + 8 * d, turn - 8 * back, turn, 40),
        bezier(turn, turn + 9 * back, rise - 12 * up, rise, 40),
        bezier(rise, rise + 20 * up, top - 20 * up, top, 30),
    )
    return {k: resample(v, 1.5) for k, v in runs.items()}


# ── UVs and finishes ──────────────────────────────────────────────────────────────────────
def box_uvs(pos, nrm):
    """Brushed aluminium, mapped flat on whichever plane a vertex's normal faces most; the
    brushing (u) runs along X wherever it can, so it reads as one direction across the part."""
    ax = np.argmax(np.abs(nrm), axis=1)
    uv = np.empty((len(pos), 2))
    on_x, on_y, on_z = ax == 0, ax == 1, ax == 2
    uv[on_x] = pos[on_x][:, [2, 1]]
    uv[on_y] = pos[on_y][:, [0, 2]]
    uv[on_z] = pos[on_z][:, [0, 1]]
    return uv / GRAIN


def collar_faces(shape):
    """Sort a push-to-connect fitting's faces (in the part's own frame) into its release collar
    (the blue ring at the tube end: within 2.5 mm of the end, inside the body's 9.9 mm) and
    the body. Returns a key_of for tessellate(), which reads each face's mesh as it goes."""
    d, p0 = fitting_axis(shape)
    end = float(np.max((tessellate(shape, lambda f: "x", None, lin=0.04, ang=0.35)["x"][0] - p0) @ d))

    def key_of(face):
        loc = TopLoc_Location()
        tri = BRep_Tool.Triangulation_s(face, loc)
        t = loc.Transformation()
        pts = []
        for i in range(1, tri.NbNodes() + 1):
            q = tri.Node(i).Transformed(t)
            pts.append((q.X(), q.Y(), q.Z()))
        q = np.asarray(pts) - p0
        axial = q @ d
        radial = np.linalg.norm(q - np.outer(axial, d), axis=1)
        return "collar" if axial.min() > end - 2.5 and radial.max() < 4.88 else "body"

    return key_of


# ── The GLB ───────────────────────────────────────────────────────────────────────────────
def build(step, glb_out, ts_out):
    doc, st, _ = load(step)
    ls = leaves(st)
    names = node_names(ls, st)
    m = measure(ls, st, names)
    c = m["shaft"]
    v = vernier(m)

    # ── The pose the GLB is drawn in ──
    pair = v["full_pair"]
    best = min((s for s in v["settings"] if s["pair"] == pair), key=lambda s: abs(s["phase"] - 131))
    rho = best["rho"]  # index discs: turned from where the CAD has them
    pin_turn = (best["pin_angle"] - m["crank_pin_now"][0] + 180) % 360 - 180
    pin_turn %= 360
    theta_p = math.radians(best["pin_angle"])
    r, L = m["power_crank"], m["power_rod_len"]
    e = m["power_axis"][0] - c[1]  # the cylinder's axis sits this far above the shaft's
    pin_new = c + r * np.array([math.cos(theta_p), math.sin(theta_p)])
    wrist_new = np.array([pin_new[0] + math.sqrt(L * L - (e - (pin_new[1] - c[1])) ** 2), m["power_axis"][0]])
    dx_wrist = wrist_new[0] - m["wrist"][0]
    # Centre the piston's travel in the bore: its head's rod side, at mid-stroke, sits half the
    # spare length (bore less head less stroke) from the rod-end cap.
    x_max = c[0] + math.sqrt((L + r) ** 2 - e * e)
    x_min = c[0] + math.sqrt((L - r) ** 2 - e * e)
    head_len = m["head"][1] - m["head"][0]
    bore0, bore1 = m["power_bore_x"]
    offset_now = m["head"][0] - m["wrist"][0]  # head's rod-side face, from the wrist pin
    offset_new = (bore0 + bore1 - head_len) / 2 - (x_max + x_min) / 2
    piston_shift = offset_new - offset_now
    rod_turn = ang(wrist_new - pin_new) - ang(m["wrist"] - m["power_pin"])

    moves = {
        "index_disc": rot_z(rho, c),
        "power_crank_pin": rot_z(pin_turn, c),
        "power_rod": planar(rod_turn, m["power_pin"], pin_new),
        "crank_bearing": move(*(pin_new - m["power_pin"])),
        "wrist_bearing": move(dx_wrist),
        "wrist_pin": move(dx_wrist),
        "piston_clevis": move(dx_wrist),
        "threaded_rod": move(dx_wrist),
        "power_piston": move(dx_wrist + piston_shift),
    }

    copies = {}
    for lf in ls:
        copies[lf.part] = copies.get(lf.part, 0) + 1
    glb = Glb()
    shared_meshes = {}
    summary = []
    ends = {}
    rest = {}
    for i, lf in enumerate(ls):
        node, look = names[i]
        shape = st.GetShape_s(lf.label)
        place = lf.loc.Transformation()
        mv = next((t for k, t in moves.items() if node.startswith(k)), None)
        if mv is not None:
            place = mv.Multiplied(place)
        col, metal, rough = LOOKS[look]
        if node.startswith("fitting"):
            ends[node] = fitting_end(shape.Moved(TopLoc_Location(place)))
        if copies[lf.part] > 1:
            key = lf.part
            if key not in shared_meshes:
                if node.startswith("fitting"):
                    groups = tessellate(shape, collar_faces(shape), None, lin=0.04, ang=0.35)
                    prims = [(p, n, ix, glb.material(k if k == "collar" else look,
                                                     *(LOOKS["collar"] if k == "collar" else LOOKS[look])))
                             for k, (p, n, ix) in sorted(groups.items())]
                else:
                    lin, an = tolerance(lf.part)
                    p, n, ix = tessellate(shape, lambda f: "x", None, lin=lin, ang=an)["x"]
                    uv = [box_uvs(p, n)] if look == "aluminum" else []
                    prims = [(p, n, ix, glb.material(look, col, metal, rough), *uv)]
                nv = sum(len(pp[0]) for pp in prims)
                nt = sum(len(pp[2]) for pp in prims)
                shared_meshes[key] = (glb.mesh(node.rstrip("_0123456789") or node, prims), nv, nt)
            mesh, nv, nt = shared_meshes[key]
            t = place.TranslationPart()
            glb.node(node, mesh, (t.X(), t.Y(), t.Z()), {"step_part": lf.part}, gltf_rotation(place))
            summary.append((node + " (shared)", nv, nt))
            rest[node] = [t.X(), t.Y(), t.Z()]
            continue
        lin, an = tolerance(lf.part)
        p, n, ix = tessellate(shape, lambda f: "x", place, lin=lin, ang=an)["x"]
        cmid = (p.min(axis=0) + p.max(axis=0)) / 2
        uv = [box_uvs(p, n)] if look == "aluminum" else []
        prims = [(p - cmid, n, ix, glb.material(look, col, metal, rough), *uv)]
        glb.node(node, glb.mesh(node, prims), cmid, {"step_part": lf.part})
        summary.append((node, len(p), len(ix)))
        rest[node] = cmid.tolist()

    runs = tubing(m, ends)
    for name, path in runs.items():
        p, n, ix = sweep(path, TUBE_OD / 2)
        cmid = (p.min(axis=0) + p.max(axis=0)) / 2
        glb.node(name, glb.mesh(name, [(p - cmid, n, ix, glb.material("tubing", *LOOKS["tubing"]))]), cmid,
                 {"note": "1/4 in tubing, not in the CAD"})
        summary.append((name, len(p), len(ix)))
    glb.write(glb_out, "Air_Engine")

    # ── Outlines of the adjuster's discs, unturned, about the shaft ──
    idx_geom = section(m["by"]["index_disc_2"], m["index_z"])
    key_geom = section(m["by"]["keyed_disc_2"], m["key_z"])

    write_ts(ts_out, m, v, best, runs, ends, idx_geom, key_geom, {
        "pin_new": pin_new, "wrist_new": wrist_new, "piston_shift": piston_shift, "rho": rho,
        "x_max": x_max, "x_min": x_min, "e": e, "head_len": head_len, "offset_new": offset_new,
    })
    del doc
    return summary, m, v, best, piston_shift


def r2(x, k=3):
    return round(float(x), k)


def pt(p, k=3):
    return [r2(a, k) for a in p]


def write_ts(path, m, v, best, runs, ends, idx_geom, key_geom, pose):
    c = m["shaft"]
    vy, vz = m["valve_axis"]
    bore_d, bore0, bore1 = m["valve_bore"]

    def outward(d):
        # Unit vector from the bore's axis out through a port, for a hole whose axis is d.
        return pt(d / np.linalg.norm(d), 4)

    (xa, da), (xb, db) = m["exhausts"]
    ports = {
        "A": {"x": r2(ends["fitting_a"][0][0]), "dir": outward(ends["fitting_a"][1])},
        "P": {"x": r2(ends["fitting_inlet"][0][0]), "dir": outward(ends["fitting_inlet"][1])},
        "B": {"x": r2(ends["fitting_b"][0][0]), "dir": outward(ends["fitting_b"][1])},
        "exhaustA": {"x": r2(xa), "dir": outward(da)},
        "exhaustB": {"x": r2(xb), "dir": outward(db)},
    }
    data = {
        "shaft": pt(c),
        "valveCrank": {
            "radius": r2(m["valve_crank"]), "bShort": r2(m["b_short"]), "bLong": r2(m["b_long"]),
            "pinRest": pt(m["valve_pin"]), "slotRest": [pt(s) for s in m["slot"]],
            "linkPinRest": pt(m["link_pin"]), "z": r2(vz),
        },
        "valve": {
            "axis": [r2(vy), r2(vz)], "bore": r2(bore_d), "od": m["valve_od"], "x": [r2(bore0), r2(bore1)],
            "spoolEnds": pt(m["spool_ends"]), "groove": {"d": m["groove"][0], "x": pt(m["groove"][1:])},
            "spoolRod": m["spool_rod_dia"], "portDia": 6.35,
            "ports": ports,
        },
        "powerCrank": {
            "radius": r2(m["power_crank"]), "rodLength": r2(m["power_rod_len"]), "z": 139.37,
            "pinRest": pt(pose["pin_new"]), "wristRest": pt(pose["wrist_new"]),
            "axisY": r2(m["power_axis"][0]), "offset": r2(pose["e"]),
        },
        "powerCylinder": {
            "bore": m["power_bore"], "x": pt(m["power_bore_x"]), "rod": m["piston_rod_dia"], "z": r2(m["power_axis"][1]),
            "head": r2(pose["head_len"]), "headFromWrist": r2(pose["offset_new"]),
            "pistonShift": r2(pose["piston_shift"], 2),
            "ports": {"A": r2(ends["fitting_power_a"][0][0]), "B": r2(ends["fitting_power_b"][0][0])},
            "top": r2(bbox(m["by"]["power_casing"])[1][1]),
        },
        "fittings": {k: {"end": pt(p), "dir": pt(d, 4)} for k, (p, d) in sorted(ends.items())},
        "tubes": {k: [pt(q, 2) for q in p[:: max(1, len(p) // 90)]] + [pt(p[-1], 2)] for k, p in runs.items()},
        "vernier": {
            "valvePin": r2(v["valve_pin"], 2),
            "pinHoles": [{"angle": r2(a, 2), "r": r2(rr, 2)} for a, rr in v["pins"]],
            "boltHoles": [{"angle": r2(a, 2), "r": r2(rr, 2)} for a, rr in v["bolts"]],
            "keyHoles": [{"angle": r2(a, 2), "r": r2(rr, 2)} for a, rr in v["keys"]],
            "pairs": [[r2(a, 2), r2(b, 2)] for a, b in v["pairs"]],
            "settings": [{"phase": r2(s["phase"], 2), "pair": s["pair"], "bolt": s["bolt"], "pin": s["pin"],
                          "rho": r2(s["rho"], 2), "pinAngle": r2(s["pin_angle"], 2), "lead": r2(s["lead"], 2)}
                         for s in sorted(v["settings"], key=lambda s: (s["pair"], s["phase"]))],
            "cadPhase": r2(v["cad_phase"], 2), "rest": {"rho": r2(pose["rho"], 2), "phase": r2(best["phase"], 2)},
            "indexDisc": disc_path(idx_geom, c), "keyedDisc": disc_path(key_geom, c),
        },
    }
    body = (
        "// Generated by scripts/build-air-engine.py from the engine's STEP (Total_Assembly.STEP).\n"
        "// Do not edit by hand: re-run the script. Millimetres and degrees, in the CAD's axes:\n"
        "// Y up, the crankshaft along Z (the front of the engine, where the power cylinder is, toward\n"
        "// -Z), the cylinders toward +X. Angles about the shaft run counterclockwise seen from +Z,\n"
        "// from +X: the way the engine turns. Disc outlines are SVG path data about the shaft as\n"
        "// seen from the front (from -Z), so a turn by +a about the shaft is SVG rotate(+a).\n\n"
        f"export const AIR_ENGINE = {json.dumps(data, ensure_ascii=False)} as const;\n"
    )
    with open(path, "w") as fh:
        fh.write(body)


def main():
    step, glb_out, ts_out = sys.argv[1:4]
    summary, m, v, best, shift = build(step, glb_out, ts_out)
    tv = tt = 0
    for node, nv, nt in summary:
        print(f"{node:26s} {nv:7d} verts {nt:7d} tris")
        tv += nv
        tt += nt
    print(f"{'total':26s} {tv:7d} verts {tt:7d} tris  ->  {os.path.getsize(glb_out) / 1e6:.2f} MB")
    print("valve pin", round(v["valve_pin"], 2), "CAD phase", round(v["cad_phase"], 2))
    for s in sorted(v["settings"], key=lambda s: (s["pair"], s["phase"])):
        print("  pair", s["pair"], "bolt", s["bolt"], "pin", s["pin"], "phase %.2f rho %.2f pin %.2f" % (s["phase"], s["rho"], s["pin_angle"]))
    print("GLB set to", round(best["phase"], 2), "piston shift", round(shift, 3))


if __name__ == "__main__":
    main()
