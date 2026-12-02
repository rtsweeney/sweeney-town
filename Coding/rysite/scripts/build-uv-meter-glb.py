"""Build public/cad/uv-index-meter/uv-index-meter.glb from the enclosure's STEP assembly.

    python3 -m venv .venv && .venv/bin/pip install cadquery-ocp numpy
    unzip public/cad/uv-index-meter/uv-index-meter-step.zip -d /tmp/uvm
    .venv/bin/python scripts/build-uv-meter-glb.py /tmp/uvm/00_enclosure_assembly_all_parts.step \
        public/cad/uv-index-meter/uv-index-meter.glb

What it does:
  * tessellates every part of the assembly (OpenCASCADE), one GLB node per part, named
    as in the STEP, so src/lib/uvMeterCad.ts can give each its appearance and explode;
  * adds the twelve M2.5 x 5 socket head cap screws (ISO 4762), which aren't in the STEP,
    seated where the holes say they go (see SCREWS);
  * converts CAD Z-up millimetres to glTF Y-up metres: (x, y, z) -> (x, z, -y) / 1000.
Each node's translation is its part's bounding-box centre, so a renderer can depth-sort the
translucent parts; the one screw mesh is shared by all twelve screw nodes.

Optional 3rd and 4th arguments: linear (mm) and angular (rad) tessellation tolerance.
"""
import json
import math
import struct
import sys

import numpy as np
from OCP.Bnd import Bnd_Box
from OCP.BRep import BRep_Tool
from OCP.BRepAlgoAPI import BRepAlgoAPI_Cut, BRepAlgoAPI_Fuse
from OCP.BRepBndLib import BRepBndLib
from OCP.BRepBuilderAPI import BRepBuilderAPI_MakeFace, BRepBuilderAPI_MakePolygon
from OCP.BRepLib import BRepLib_ToolTriangulatedShape
from OCP.BRepMesh import BRepMesh_IncrementalMesh
from OCP.BRepPrimAPI import BRepPrimAPI_MakeCone, BRepPrimAPI_MakePrism, BRepPrimAPI_MakeRevol
from OCP.gp import gp_Ax1, gp_Ax2, gp_Dir, gp_Pnt, gp_Vec
from OCP.IFSelect import IFSelect_RetDone
from OCP.OCP.collections import Sequence_TDF_Label as TDF_LabelSequence
from OCP.STEPCAFControl import STEPCAFControl_Reader
from OCP.TCollection import TCollection_ExtendedString
from OCP.TDataStd import TDataStd_Name
from OCP.TDF import TDF_Label
from OCP.TDocStd import TDocStd_Document
from OCP.TopAbs import TopAbs_FACE, TopAbs_REVERSED
from OCP.TopExp import TopExp_Explorer
from OCP.TopLoc import TopLoc_Location
from OCP.TopoDS import TopoDS
from OCP.XCAFDoc import XCAFDoc_DocumentTool

STEP_IN, GLB_OUT = sys.argv[1], sys.argv[2]
LIN = float(sys.argv[3]) if len(sys.argv) > 3 else 0.02
ANG = float(sys.argv[4]) if len(sys.argv) > 4 else 0.25


# ── Reading the assembly ──────────────────────────────────────────────────────────────────
def load(path):
    doc = TDocStd_Document(TCollection_ExtendedString("doc"))
    r = STEPCAFControl_Reader()
    r.SetNameMode(True)
    r.SetColorMode(True)
    assert r.ReadFile(path) == IFSelect_RetDone
    r.Transfer(doc)
    st = XCAFDoc_DocumentTool.ShapeTool_s(doc.Main())
    return doc, st


def name_of(label):
    attr = TDataStd_Name()
    if label.FindAttribute(TDataStd_Name.GetID_s(), attr):
        return attr.Get().ToExtString()
    return "?"


def parts(st):
    """Yield (name, located shape) for every leaf part in the assembly."""
    free = TDF_LabelSequence()
    st.GetFreeShapes(free)
    out = []

    def walk(label):
        if st.IsAssembly_s(label):
            comps = TDF_LabelSequence()
            st.GetComponents_s(label, comps)
            for i in range(1, comps.Length() + 1):
                c = comps.Value(i)
                ref = TDF_Label()
                st.GetReferredShape_s(c, ref)
                shape = st.GetShape_s(c)  # located instance
                out.append((name_of(ref), shape))
        else:
            out.append((name_of(label), st.GetShape_s(label)))

    for i in range(1, free.Length() + 1):
        walk(free.Value(i))
    return out


def bbox(shape):
    b = Bnd_Box()
    BRepBndLib.Add_s(shape, b)
    a, c = b.CornerMin(), b.CornerMax()
    return a.X(), a.Y(), a.Z(), c.X(), c.Y(), c.Z()


# ── The screw: ISO 4762 M2.5 x 5, bearing face at z=0, head below, shank up +Z ─────────────
D, P, L = 2.5, 0.45, 5.0          # nominal dia, pitch, length under head
DK, K, S, T = 4.5, 2.5, 2.0, 1.3  # head dia, head height, hex A/F, socket depth
R_MAJ, R_MIN = D / 2, D / 2 - 0.25


def screw_shape():
    pts = [(0.0, -K), (DK / 2 - 0.2, -K), (DK / 2, -K + 0.2), (DK / 2, -0.1), (DK / 2 - 0.1, 0.0),
           (R_MAJ + 0.1, 0.0), (R_MAJ, 0.1)]
    # Thread: revolved ISO-ish V profile (crest P/8, root P/4, ~60 deg flanks) - rings, not a helix,
    # which is indistinguishable at this size and keeps the mesh light.
    crest, root = P / 8, P / 4
    flank = (P - crest - root) / 2
    z = 0.35
    while z + P <= L - 0.3:
        pts += [(R_MAJ, z), (R_MAJ, z + crest), (R_MIN, z + crest + flank), (R_MIN, z + crest + flank + root),
                (R_MAJ, z + P)]
        z += P
    pts += [(R_MAJ, L - 0.3), (R_MIN, L), (0.0, L)]
    poly = BRepBuilderAPI_MakePolygon()
    for r, zz in pts:
        poly.Add(gp_Pnt(r, 0, zz))
    poly.Close()
    face = BRepBuilderAPI_MakeFace(poly.Wire()).Face()
    body = BRepPrimAPI_MakeRevol(face, gp_Ax1(gp_Pnt(0, 0, 0), gp_Dir(0, 0, 1)), 2 * math.pi).Shape()

    # Hex socket from the head's outer face (z = -K) up T, with a 118 deg drill-point cone.
    e = S / math.sqrt(3)  # circumradius
    hexw = BRepBuilderAPI_MakePolygon()
    for i in range(6):
        a = math.radians(30 + 60 * i)
        hexw.Add(gp_Pnt(e * math.cos(a), e * math.sin(a), -K - 0.01))
    hexw.Close()
    prism = BRepPrimAPI_MakePrism(BRepBuilderAPI_MakeFace(hexw.Wire()).Face(), gp_Vec(0, 0, T + 0.01)).Shape()
    cone_h = e / math.tan(math.radians(59))
    cone = BRepPrimAPI_MakeCone(gp_Ax2(gp_Pnt(0, 0, -K + T), gp_Dir(0, 0, 1)), e, 0.0, cone_h).Shape()
    tool = BRepAlgoAPI_Fuse(prism, cone).Shape()
    return BRepAlgoAPI_Cut(body, tool).Shape()


# Where each screw's head bears (CAD mm). Measured from the STEP by casting lines beside each hole:
#   A  close the case: up through the bottom shell's 1.4 mm floor (underside z -8.4) into the lid
#   B  the lid's four bosses around the screen (faces at z -1.0), through a 1.6 mm PCB
#   C  the quartz cradle's 0.8 mm flange (underside z -5.8) up into the lid
PCB = 1.6  # the e-ink FeatherWing (not in the CAD) is clamped between screw head and boss
SCREWS = (
    [("A", x, y, -8.4) for x, y in [(-24.5, -54.0), (20.1, -54.0), (-12.7, 21.4), (8.3, 21.4)]]
    + [("B", x, y, -1.0 - PCB) for x, y in [(25.4, 17.65), (25.4, -17.65), (-30.4, 17.65), (-30.4, -17.65)]]
    + [("C", x, y, -5.8) for x, y in [(-25.25, -45.25), (-4.75, -45.25), (-4.75, -24.75), (-25.25, -24.75)]]
)


# ── Tessellation ──────────────────────────────────────────────────────────────────────────
def tessellate(shape):
    BRepMesh_IncrementalMesh(shape, LIN, False, ANG, True)
    pos, nrm, idx = [], [], []
    base = 0
    exp = TopExp_Explorer(shape, TopAbs_FACE)
    while exp.More():
        f = TopoDS.Face(exp.Current())
        loc = TopLoc_Location()
        tri = BRep_Tool.Triangulation_s(f, loc)
        if tri is None:
            exp.Next()
            continue
        if not tri.HasNormals():
            BRepLib_ToolTriangulatedShape.ComputeNormals_s(f, tri)
        trsf = loc.Transformation()
        rev = f.Orientation() == TopAbs_REVERSED
        n = tri.NbNodes()
        for i in range(1, n + 1):
            p = tri.Node(i).Transformed(trsf)
            d = tri.Normal(i)
            v = gp_Vec(d.X(), d.Y(), d.Z()).Transformed(trsf)
            if rev:
                v.Reverse()
            pos.append((p.X(), p.Y(), p.Z()))
            nrm.append((v.X(), v.Y(), v.Z()))
        for i in range(1, tri.NbTriangles() + 1):
            a, b, c = tri.Triangle(i).Get()
            if rev:
                b, c = c, b
            idx.append((base + a - 1, base + b - 1, base + c - 1))
        base += n
        exp.Next()
    pos = np.asarray(pos, dtype=np.float64)
    nrm = np.asarray(nrm, dtype=np.float64)
    nrm /= np.maximum(np.linalg.norm(nrm, axis=1, keepdims=True), 1e-12)
    return pos, nrm, np.asarray(idx, dtype=np.uint32)


def to_gltf(v):
    """CAD Z-up (x, y, z) -> glTF Y-up (x, z, -y). Scale handled separately."""
    return np.stack([v[:, 0], v[:, 2], -v[:, 1]], axis=1)


# ── Materials (defaults for anyone opening the GLB elsewhere; the site restyles by name) ──
MATERIALS = [
    {"name": "red_resin", "alphaMode": "BLEND", "doubleSided": True,
     "pbrMetallicRoughness": {"baseColorFactor": [0.78, 0.04, 0.07, 0.6], "metallicFactor": 0.0,
                              "roughnessFactor": 0.22}},
    {"name": "clear_50a", "alphaMode": "BLEND", "doubleSided": True,
     "pbrMetallicRoughness": {"baseColorFactor": [0.92, 0.95, 0.97, 0.35], "metallicFactor": 0.0,
                              "roughnessFactor": 0.35}},
    {"name": "stainless", "pbrMetallicRoughness": {"baseColorFactor": [0.78, 0.78, 0.8, 1.0],
                                                   "metallicFactor": 1.0, "roughnessFactor": 0.3}},
]
MAT = {m["name"]: i for i, m in enumerate(MATERIALS)}


def material_for(name):
    return MAT["clear_50a"] if "50A" in name else MAT["red_resin"]


# ── GLB writer ────────────────────────────────────────────────────────────────────────────
class Glb:
    def __init__(self):
        self.bin = bytearray()
        self.views, self.accessors, self.meshes, self.nodes = [], [], [], []

    def _view(self, data: bytes, target):
        while len(self.bin) % 4:
            self.bin.append(0)
        self.views.append({"buffer": 0, "byteOffset": len(self.bin), "byteLength": len(data), "target": target})
        self.bin += data
        return len(self.views) - 1

    def _acc(self, arr, ctype, typ, target, minmax=False):
        view = self._view(arr.tobytes(), target)
        a = {"bufferView": view, "componentType": ctype, "count": int(arr.shape[0]), "type": typ}
        if minmax:
            a["min"] = arr.min(axis=0).tolist()
            a["max"] = arr.max(axis=0).tolist()
        self.accessors.append(a)
        return len(self.accessors) - 1

    def mesh(self, name, pos, nrm, idx, material):
        p = self._acc(pos.astype(np.float32), 5126, "VEC3", 34962, True)
        n = self._acc(nrm.astype(np.float32), 5126, "VEC3", 34962)
        if pos.shape[0] < 65536:
            i = self._acc(idx.astype(np.uint16).reshape(-1), 5123, "SCALAR", 34963)
        else:
            i = self._acc(idx.astype(np.uint32).reshape(-1), 5125, "SCALAR", 34963)
        self.meshes.append({"name": name, "primitives": [
            {"attributes": {"POSITION": p, "NORMAL": n}, "indices": i, "material": material}]})
        return len(self.meshes) - 1

    def node(self, name, mesh, translation, extras=None):
        nd = {"name": name, "mesh": mesh, "translation": [float(t) for t in translation]}
        if extras:
            nd["extras"] = extras
        self.nodes.append(nd)
        return len(self.nodes) - 1

    def write(self, path, root_name):
        root = {"name": root_name, "children": list(range(len(self.nodes)))}
        self.nodes.append(root)
        gltf = {
            "asset": {"version": "2.0", "generator": "sweeney.town STEP->GLB (OpenCASCADE)"},
            "scene": 0, "scenes": [{"name": root_name, "nodes": [len(self.nodes) - 1]}],
            "nodes": self.nodes, "meshes": self.meshes, "materials": MATERIALS,
            "accessors": self.accessors, "bufferViews": self.views,
            "buffers": [{"byteLength": len(self.bin)}],
        }
        js = json.dumps(gltf, separators=(",", ":")).encode()
        js += b" " * ((4 - len(js) % 4) % 4)
        while len(self.bin) % 4:
            self.bin.append(0)
        total = 12 + 8 + len(js) + 8 + len(self.bin)
        with open(path, "wb") as fh:
            fh.write(struct.pack("<III", 0x46546C67, 2, total))
            fh.write(struct.pack("<II", len(js), 0x4E4F534A) + js)
            fh.write(struct.pack("<II", len(self.bin), 0x004E4942) + bytes(self.bin))


def main():
    _, st = load(STEP_IN)
    glb = Glb()
    s = 0.001  # mm -> m
    summary = []
    for name, shape in parts(st):
        x0, y0, z0, x1, y1, z1 = bbox(shape)
        c = np.array([(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2])
        pos, nrm, idx = tessellate(shape)
        m = glb.mesh(name, to_gltf(pos - c) * s, to_gltf(nrm), idx, material_for(name))
        glb.node(name, m, to_gltf(c[None])[0] * s)
        summary.append((name, len(pos), len(idx)))

    sp, sn, si = tessellate(screw_shape())
    sm = glb.mesh("M2.5x5_socket_head_cap_screw", to_gltf(sp) * s, to_gltf(sn), si, MAT["stainless"])
    for k, (grp, x, y, zseat) in enumerate(SCREWS, 1):
        glb.node(f"screw_{grp}{(k - 1) % 4 + 1}_M2.5x5", sm, to_gltf(np.array([[x, y, zseat]]))[0] * s,
                 {"group": grp})
    summary.append(("screw x12 (shared mesh)", len(sp), len(si)))

    glb.write(GLB_OUT, "UV_meter_enclosure_v6")
    for n, v, t in summary:
        print(f"{n:44s} {v:8d} verts {t:8d} tris")


if __name__ == "__main__":
    main()
