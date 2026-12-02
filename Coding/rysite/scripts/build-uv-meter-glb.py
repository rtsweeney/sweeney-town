"""Build public/cad/uv-index-meter/uv-index-meter.glb from the meter's two STEP files.

    python3 -m venv .venv && .venv/bin/pip install cadquery-ocp numpy
    unzip public/cad/uv-index-meter/uv-index-meter-step.zip -d /tmp/uvm
    .venv/bin/python scripts/build-uv-meter-glb.py \\
        /tmp/uvm/00_enclosure_assembly_all_parts.step Final_Look.step \\
        public/cad/uv-index-meter/uv-index-meter.glb

Final_Look.step is the internals assembly exported from Onshape; it isn't kept in this
(public) repo.

The enclosure (UV_meter_enclosure_v6) and the internals (Onshape's "Final Look") share one
coordinate frame, but Final Look was laid out for an earlier enclosure. What this does:
  * tessellates every enclosure part (OpenCASCADE): one GLB node each, named as in the STEP,
    so src/lib/uvMeterCad.ts can give each its appearance and explode;
  * fits the internals into v6 by rigid moves only (see layout_for): the Feather and
    FeatherWing stay put, the sensor stack drops onto v6's cradle, the button stands in the
    lid's hole, the LiPo lies on the floor under the Feather;
  * tessellates every internal part in its Onshape colours, face by face: one node per part
    instance, named int_<part>, with one material per colour (metal, PCB, matte... by colour);
  * gives the button the look of the real one (stainless, blue terminal base, black O-ring);
  * adds eight McMaster 92000A103 screws (copied from the internals) in v6's other M2.5 holes;
  * converts CAD Z-up millimetres to glTF Y-up metres: (x, y, z) -> (x, z, -y) / 1000.
Each node's translation is its part's bounding-box centre, so a renderer can depth-sort the
translucent parts; the eight added screws share one mesh.

Optional 4th and 5th arguments: linear (mm) and angular (rad) tessellation tolerance.
"""
import os
import sys

import numpy as np
from OCP.BRepAdaptor import BRepAdaptor_Surface
from OCP.GeomAbs import GeomAbs_Cylinder, GeomAbs_Torus
from OCP.gp import gp_Ax1, gp_Dir, gp_Pnt, gp_Trsf, gp_Vec
from OCP.TopLoc import TopLoc_Location

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import cadlib  # noqa: E402
from cadlib import Glb, Leaf, bbox, centred, face_color, faces, leaves, load, tessellate  # noqa: E402

# What each internal colour is made of: metallic, roughness. Colours are Onshape's.
KIND_OF_COLOR = {
    "#ffc10e": "gold", "#facb43": "gold",            # pads, pins, heat-set inserts
    "#b6c2cc": "steel", "#c0c0c0": "steel",          # USB-C shell, RF can, screws
    "#cfdbe5": "foil",                               # the LiPo's pouch
    "#0b3767": "pcb", "#c80000": "pcb",              # Adafruit blue, SparkFun red
    "#282828": "black", "#1e1e1e": "black", "#4d4d4d": "black",
    "#e6e0cf": "plastic", "#ff0000": "plastic",      # JST connector, battery lead
    "#e6e6e6": "matte", "#cccccc": "matte",          # e-paper, foam pads
}
PBR = {  # kind: (metallic, roughness)
    "steel": (1.0, 0.28), "gold": (1.0, 0.32), "foil": (0.7, 0.42), "pcb": (0.0, 0.42),
    "black": (0.0, 0.55), "plastic": (0.0, 0.5), "matte": (0.0, 0.85), "rubber": (0.0, 0.75),
}

# The FeatherWing's e-paper active area (50 x 25 mm, flat, facing +Z) is this colour in Onshape.
EPAPER = "#cccccc"

# The button, as the real one (EJ16-211A): stainless head, body and nut; blue terminal base;
# a black O-ring under the bezel. Its Onshape model is one plain colour.
STAINLESS, BUTTON_BLUE, RUBBER = "#c9ccd2", "#2d64c8", "#1c1c1e"


def button_face(face, placed: gp_Trsf):
    """Material for a face of the button, by where it is along its axis (+X in Final Look)."""
    lo, hi = bbox(face.Moved(TopLoc_Location(placed)))
    radial = max(hi[1] - lo[1], hi[2] - lo[2]) / 2
    s = BRepAdaptor_Surface(face)
    if hi[0] <= 20.5 + 1e-3 and radial <= 6.01:
        return ("plastic", BUTTON_BLUE)          # the terminal base and its divider
    if s.GetType() == GeomAbs_Torus and radial > 9.2:
        return ("rubber", RUBBER)                # the O-ring under the bezel
    return ("steel", STAINLESS)


# Internal parts: STEP part-name prefix -> node name. Several instances get _1, _2...
INTERNAL_NAMES = [
    ("Feather ESP32 V2", "feather_esp32_v2"),
    ("FeatherWing Display", "eink_featherwing"),
    ("SparkFun AS7331", "as7331_uv_sensor"),
    ("PKCELL LP785060", "lipo_battery"),
    ("Quartz JGS 2", "quartz_window"),
    ("16mm Button", "button_16mm"),
    ("M2.5 Insert", "heat_set_insert"),
    ("92000A103", "sensor_screw"),
    ("Part ", "battery_pad"),
]

# ── Fitting the internals into the enclosure ──────────────────────────────────────────────
# Final Look places the internals for an earlier enclosure. Only the Feather and its
# FeatherWing are fixed relative to each other, and they already sit exactly on v6's display
# bosses, so they stay put. Everything else moves rigidly (no body is resized or reshaped):

def translation(dx, dy, dz):
    t = gp_Trsf()
    t.SetTranslation(gp_Vec(dx, dy, dz))
    return t


def rotation(axis, degrees, about=(0.0, 0.0, 0.0)):
    t = gp_Trsf()
    t.SetRotation(gp_Ax1(gp_Pnt(*about), gp_Dir(*axis)), np.radians(degrees))
    return t


def chain(*ts):
    """Compose transforms, applied first to last."""
    out = gp_Trsf()
    for t in ts:
        out = t.Multiplied(out)
    return out


# The sensor stack (AS7331, its four screws, the quartz) moves as one onto v6's cradle: the
# board's holes under the lid's four "C" bosses (its screws become the C screws), the board up
# against the cradle's ears (z -5.8), and the quartz resting on the cradle (z -3.6 to 1.4),
# pressing 0.6 mm into its lip gasket. The heat-set inserts go in those bosses, flush with their
# faces (z -5.0): 0.8 mm higher than the rest, since the cradle's ears now sit between board and boss.
SENSOR_SHIFT = translation(-1.5, 4.3, 1.2)
SENSOR_PARTS = ("int_as7331_uv_sensor", "int_quartz_window", "int_sensor_screw")
INSERT_SHIFT = translation(-1.5, 4.3, 2.0)

# The button stands up in v6's top hole at (17, -35): its axis turns from +X to +Z and its nut
# goes snug under the lid's collar (z -0.5), which squeezes the O-ring 0.29 mm in the counterbore.
BUTTON_NUT_FACE = (29.0, -37.64, -10.54)  # centre of the nut's panel-side face, in Final Look
BUTTON = chain(translation(*(-np.array(BUTTON_NUT_FACE))), rotation((0, 1, 0), -90),
               translation(17.0, -35.0, -0.5))

# The LiPo and its four foam pads, as one: flipped over and turned 90 degrees (63 mm across,
# 50 deep), so it lies on the floor under the Feather, clear of the Feather's lowest parts, the
# corner bosses, the USB plug and the button, with its leads pointing at the Feather's JST.
BATTERY_CENTRE = (-9.1, -36.1, -21.25)  # its body's centre, in Final Look
BATTERY_TARGET = (-2.25, -24.75)        # where that centre goes (x, y); z unchanged (on the floor)
BATTERY_PARTS = ("int_lipo_battery", "int_battery_pad")


def battery_layout(target=None):
    cx, cy = target or BATTERY_TARGET
    return chain(rotation((1, 0, 0), 180, BATTERY_CENTRE), rotation((0, 0, 1), 90, BATTERY_CENTRE),
                 translation(cx - BATTERY_CENTRE[0], cy - BATTERY_CENTRE[1], 0.0))


def layout_for(node, battery_target=None):
    """Where an internal node goes, after its Onshape placement; None = where Final Look has it."""
    if node.startswith(SENSOR_PARTS):
        return SENSOR_SHIFT
    if node.startswith("int_heat_set_insert"):
        return INSERT_SHIFT
    if node == "int_button_16mm":
        return BUTTON
    if node.startswith(BATTERY_PARTS):
        return battery_layout(battery_target)
    return None


# ── The enclosure's screws ────────────────────────────────────────────────────────────────
# Eight copies of the internals' McMaster 92000A103, where v6's holes say they go. (The other
# four M2.5 holes, "C", take the AS7331's own four screws: see SENSOR_SHIFT.) Each is where the
# head bears (CAD mm), measured from the STEPs by casting lines beside each hole:
#   A  close the case: up through the bottom shell's 1.4 mm floor (underside z -8.4) into the lid
#   B  hold the FeatherWing to the lid's bosses: under its 1.5 mm PCB (z -2.5 to -1.0)
SCREWS = (
    [("A", x, y, -8.4) for x, y in [(-24.5, -54.0), (20.1, -54.0), (-12.7, 21.4), (8.3, 21.4)]]
    + [("B", x, y, -2.5) for x, y in [(25.4, 17.65), (25.4, -17.65), (-30.4, 17.65), (-30.4, -17.65)]]
)


def screw_template(st, leaf: Leaf):
    """The McMaster 92000A103 from the internals, moved so its bearing face is at z = 0 on the Z axis
    (head below, shank up), ready to drop on any seat."""
    shape = st.GetShape_s(leaf.label).Moved(leaf.loc)
    lo, hi = bbox(shape)
    bearing = min(bbox(f)[0][2] for f in faces(shape)
                  if BRepAdaptor_Surface(f).GetType() == GeomAbs_Cylinder
                  and abs(BRepAdaptor_Surface(f).Cylinder().Radius() - 1.25) < 0.01)
    t = gp_Trsf()
    t.SetTranslation(gp_Vec(-(lo[0] + hi[0]) / 2, -(lo[1] + hi[1]) / 2, -bearing))
    return shape.Moved(TopLoc_Location(t))


def main():
    enclosure_in, internals_in, glb_out = sys.argv[1], sys.argv[2], sys.argv[3]
    if len(sys.argv) > 5:
        cadlib.LIN, cadlib.ANG = float(sys.argv[4]), float(sys.argv[5])
    glb = Glb()
    summary = []
    red = glb.material("red_resin", "#d0121f", 0.0, 0.2, alpha=0.6, double=True)
    clear = glb.material("clear_50a", "#eef6fb", 0.0, 0.35, alpha=0.35, double=True)
    steel = glb.material("stainless", STAINLESS, *PBR["steel"])

    # The enclosure: one plain node per part; the site styles them by name.
    # Keep each document referenced while its labels are in use: freeing it empties them.
    edoc, est, _ = load(enclosure_in)
    for leaf in leaves(est):
        shape = est.GetShape_s(leaf.label).Moved(leaf.loc)
        groups, c = centred(tessellate(shape))
        mat = clear if ("50A" in leaf.part or "usb_plug" in leaf.part) else red
        glb.node(leaf.part, glb.mesh(leaf.part, [(*g, mat) for g in groups.values()]), c)
        summary.append((leaf.part, sum(len(g[0]) for g in groups.values()), sum(len(g[2]) for g in groups.values())))

    # The internals, in their own colours, face by face.
    idoc, ist, _ = load(internals_in)
    counts: dict = {}
    names = []
    for leaf in leaves(ist):
        nice = next((n for p, n in INTERNAL_NAMES if leaf.part.startswith(p)), None)
        if nice is None:
            raise SystemExit(f"unknown internal part {leaf.part!r}: name it in INTERNAL_NAMES")
        counts[nice] = counts.get(nice, 0) + 1
        names.append((leaf, nice, counts[nice]))
    screw_leaf = None
    for leaf, nice, k in names:
        node = f"int_{nice}" + (f"_{k}" if counts[nice] > 1 else "")
        if nice == "sensor_screw" and screw_leaf is None:
            screw_leaf = leaf
        place = leaf.loc.Transformation()
        move = layout_for(node)
        if move is not None:
            place = move.Multiplied(place)
        shape = ist.GetShape_s(leaf.label)  # unplaced, so faces match their colour labels

        def key_of(f, leaf=leaf, nice=nice, onshape=leaf.loc.Transformation()):
            if nice == "button_16mm":
                return button_face(f, onshape)
            col = face_color(ist, leaf.label, f, leaf.color) or "#808080"
            if nice == "quartz_window":
                return ("glass", "#f4f9fb")
            return (KIND_OF_COLOR.get(col, "plastic"), col)

        groups, c = centred(tessellate(shape, key_of, place))
        prims = []
        for (kind, col), g in sorted(groups.items()):
            if kind == "glass":
                mat = glb.material("int_quartz", col, 0.0, 0.05, alpha=0.2, double=True)
            elif node == "int_eink_featherwing" and col == EPAPER:
                # The e-paper's active area: its own material, with texture coordinates
                # (u across, v up the panel) so the site can draw the firmware's screens on it.
                mat = glb.material("int_eink_screen", "#e9e7df", 0.0, 0.9)
                pos = g[0]
                lo, hi = pos.min(axis=0), pos.max(axis=0)
                uv = np.stack([(pos[:, 0] - lo[0]) / (hi[0] - lo[0]), (pos[:, 1] - lo[1]) / (hi[1] - lo[1])], axis=1)
                prims.append((*g, mat, uv))
                continue
            else:
                mat = glb.material(f"int_{kind}_{col[1:]}", col, *PBR[kind])
            prims.append((*g, mat))
        glb.node(node, glb.mesh(node, prims), c, {"step_part": leaf.part})
        summary.append((node, sum(len(g[0]) for g in groups.values()), sum(len(g[2]) for g in groups.values())))

    # The enclosure's eight screws: the internals' own McMaster screw, one shared mesh.
    groups = tessellate(screw_template(ist, screw_leaf))
    sm = glb.mesh("M2.5x5_pan_head_phillips_92000A103", [(*g, steel) for g in groups.values()])
    for k, (grp, x, y, zseat) in enumerate(SCREWS, 1):
        glb.node(f"screw_{grp}{(k - 1) % 4 + 1}_M2.5x5", sm, (x, y, zseat), {"group": grp})
    summary.append(("enclosure screw x8 (shared mesh)", sum(len(g[0]) for g in groups.values()),
                    sum(len(g[2]) for g in groups.values())))

    glb.write(glb_out, "UV_meter_v6")
    del edoc, idoc
    for n, v, t in summary:
        print(f"{n:44s} {v:8d} verts {t:8d} tris")


if __name__ == "__main__":
    main()
