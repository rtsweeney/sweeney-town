"""Shared STEP -> GLB plumbing for the site's CAD pages (see build-uv-meter-glb.py and
build-ice-ax.py): read a STEP assembly with names and colours (OpenCASCADE's XCAF), walk its
parts with their placements, tessellate them, and write a binary glTF.

CAD is in millimetres, glTF in metres and Y-up: Z-up CAD maps (x, y, z) -> (x, z, -y) / 1000
(the default; see CAD_TO_GLTF).
"""
import json
import struct
from dataclasses import dataclass

import numpy as np
from OCP.Bnd import Bnd_Box
from OCP.BRep import BRep_Tool
from OCP.BRepBndLib import BRepBndLib
from OCP.BRepLib import BRepLib_ToolTriangulatedShape
from OCP.BRepMesh import BRepMesh_IncrementalMesh
from OCP.gp import gp_Trsf, gp_Vec
from OCP.IFSelect import IFSelect_RetDone
from OCP.OCP.collections import Sequence_TDF_Label
from OCP.Quantity import Quantity_Color, Quantity_TOC_sRGB
from OCP.STEPCAFControl import STEPCAFControl_Reader
from OCP.TCollection import TCollection_ExtendedString
from OCP.TDataStd import TDataStd_Name
from OCP.TDF import TDF_Label
from OCP.TDocStd import TDocStd_Document
from OCP.TopAbs import TopAbs_FACE, TopAbs_REVERSED
from OCP.TopExp import TopExp_Explorer
from OCP.TopLoc import TopLoc_Location
from OCP.TopoDS import TopoDS
from OCP.XCAFDoc import XCAFDoc_ColorGen, XCAFDoc_ColorSurf, XCAFDoc_DocumentTool

LIN, ANG = 0.02, 0.25  # tessellation tolerance: mm, radians
MM = 0.001  # glTF is in metres


# ── Reading an assembly ───────────────────────────────────────────────────────────────────
def load(path):
    doc = TDocStd_Document(TCollection_ExtendedString("doc"))
    r = STEPCAFControl_Reader()
    r.SetNameMode(True)
    r.SetColorMode(True)
    assert r.ReadFile(path) == IFSelect_RetDone, path
    r.Transfer(doc)
    return doc, XCAFDoc_DocumentTool.ShapeTool_s(doc.Main()), XCAFDoc_DocumentTool.ColorTool_s(doc.Main())


def name_of(label):
    attr = TDataStd_Name()
    if label.FindAttribute(TDataStd_Name.GetID_s(), attr):
        return attr.Get().ToExtString()
    return "?"


def label_color(label):
    c = Quantity_Color()
    for t in (XCAFDoc_ColorSurf, XCAFDoc_ColorGen):
        if XCAFDoc_ColorTool_GetColor(label, t, c):
            r, g, b = c.Values(Quantity_TOC_sRGB)
            return "#%02x%02x%02x" % (round(r * 255), round(g * 255), round(b * 255))
    return None


def XCAFDoc_ColorTool_GetColor(label, kind, color):
    from OCP.XCAFDoc import XCAFDoc_ColorTool
    return XCAFDoc_ColorTool.GetColor_s(label, kind, color)


@dataclass
class Leaf:
    part: str          # the part's (product's) name
    label: TDF_Label   # the part's label: its shape, unplaced, and its face colours
    loc: TopLoc_Location  # placement in the assembly, composed through sub-assemblies
    color: str | None  # instance or part colour, for faces that carry none of their own


def leaves(st):
    out = []

    def walk(label, loc, inherited):
        if st.IsAssembly_s(label):
            comps = Sequence_TDF_Label()
            st.GetComponents_s(label, comps)
            for i in range(1, comps.Length() + 1):
                comp = comps.Value(i)
                ref = TDF_Label()
                st.GetReferredShape_s(comp, ref)
                walk(ref, loc.Multiplied(st.GetLocation_s(comp)), label_color(comp) or inherited)
        else:
            out.append(Leaf(name_of(label), label, loc, label_color(label) or inherited))

    free = Sequence_TDF_Label()
    st.GetFreeShapes(free)
    for i in range(1, free.Length() + 1):
        walk(free.Value(i), TopLoc_Location(), None)
    return out


def face_color(st, part_label, face, fallback):
    sub = TDF_Label()
    if st.FindSubShape(part_label, face, sub):
        c = label_color(sub)
        if c:
            return c
    return fallback


def bbox(shape):
    b = Bnd_Box()
    BRepBndLib.Add_s(shape, b)
    a, c = b.CornerMin(), b.CornerMax()
    return np.array([a.X(), a.Y(), a.Z()]), np.array([c.X(), c.Y(), c.Z()])


# ── Tessellation ──────────────────────────────────────────────────────────────────────────
def faces(shape):
    exp = TopExp_Explorer(shape, TopAbs_FACE)
    while exp.More():
        yield TopoDS.Face(exp.Current())
        exp.Next()


def tessellate(shape, key_of=lambda f: None, trsf: gp_Trsf | None = None, lin=None, ang=None):
    """{key: (positions, normals, triangles)} with faces grouped by key_of(face).

    `trsf` places the result (the shape itself is meshed where it stands); `lin` (mm) and
    `ang` (rad) override the module's tessellation tolerance."""
    BRepMesh_IncrementalMesh(shape, lin or LIN, False, ang or ANG, True)
    groups: dict = {}
    for f in faces(shape):
        loc = TopLoc_Location()
        tri = BRep_Tool.Triangulation_s(f, loc)
        if tri is None:
            continue
        if not tri.HasNormals():
            BRepLib_ToolTriangulatedShape.ComputeNormals_s(f, tri)
        t = loc.Transformation()
        if trsf is not None:
            t = trsf.Multiplied(t)
        rev = f.Orientation() == TopAbs_REVERSED
        pos, nrm, idx = groups.setdefault(key_of(f), ([], [], []))
        base = len(pos)
        for i in range(1, tri.NbNodes() + 1):
            p = tri.Node(i).Transformed(t)
            d = tri.Normal(i)
            v = gp_Vec(d.X(), d.Y(), d.Z()).Transformed(t)
            if rev:
                v.Reverse()
            pos.append((p.X(), p.Y(), p.Z()))
            nrm.append((v.X(), v.Y(), v.Z()))
        for i in range(1, tri.NbTriangles() + 1):
            a, b, c = tri.Triangle(i).Get()
            if rev:
                b, c = c, b
            idx.append((base + a - 1, base + b - 1, base + c - 1))
    out = {}
    for k, (pos, nrm, idx) in groups.items():
        p = np.asarray(pos, dtype=np.float64)
        n = np.asarray(nrm, dtype=np.float64)
        n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)
        out[k] = (p, n, np.asarray(idx, dtype=np.uint32))
    return out


# CAD axes -> glTF axes (glTF is Y-up). Z-up CAD: (x, y, z) -> (x, z, -y). A model whose CAD
# is already Y-up (the Ice Ax stands along +Y) sets this to the identity before writing.
Z_UP = np.array([[1.0, 0, 0], [0, 0, 1.0], [0, -1.0, 0]])
Y_UP = np.eye(3)
CAD_TO_GLTF = Z_UP


def to_gltf(v):
    """CAD axes -> glTF axes (see CAD_TO_GLTF). Scale handled separately."""
    if CAD_TO_GLTF is Z_UP:
        return np.stack([v[:, 0], v[:, 2], -v[:, 1]], axis=1)
    return np.asarray(v) @ CAD_TO_GLTF.T


def gltf_rotation(trsf: gp_Trsf):
    """The rotation part of a CAD placement as a glTF quaternion (x, y, z, w), in glTF's axes."""
    r = np.array([[trsf.Value(i, j) for j in range(1, 4)] for i in range(1, 4)])
    c = CAD_TO_GLTF
    m = c @ r @ c.T
    w = np.sqrt(max(0.0, 1 + m[0, 0] + m[1, 1] + m[2, 2])) / 2
    x = np.copysign(np.sqrt(max(0.0, 1 + m[0, 0] - m[1, 1] - m[2, 2])) / 2, m[2, 1] - m[1, 2])
    y = np.copysign(np.sqrt(max(0.0, 1 - m[0, 0] + m[1, 1] - m[2, 2])) / 2, m[0, 2] - m[2, 0])
    z = np.copysign(np.sqrt(max(0.0, 1 - m[0, 0] - m[1, 1] + m[2, 2])) / 2, m[1, 0] - m[0, 1])
    return np.array([x, y, z, w]) / np.linalg.norm([x, y, z, w])


# ── Materials ─────────────────────────────────────────────────────────────────────────────
def linear(hex_):
    """sRGB hex -> glTF's linear baseColorFactor."""
    c = np.array([int(hex_[i:i + 2], 16) / 255 for i in (1, 3, 5)])
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4).round(4).tolist()


# ── GLB writer ────────────────────────────────────────────────────────────────────────────
class Glb:
    def __init__(self):
        self.bin = bytearray()
        self.views, self.accessors, self.meshes, self.nodes, self.materials = [], [], [], [], []
        self._mat = {}

    def material(self, name, color, metallic, roughness, alpha=1.0, double=False):
        if name not in self._mat:
            m = {"name": name, "pbrMetallicRoughness": {
                "baseColorFactor": linear(color) + [alpha], "metallicFactor": metallic,
                "roughnessFactor": roughness}}
            if alpha < 1:
                m["alphaMode"] = "BLEND"
            if double:
                m["doubleSided"] = True
            self._mat[name] = len(self.materials)
            self.materials.append(m)
        return self._mat[name]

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

    def mesh(self, name, prims):
        """prims: [(positions_mm, normals, triangles, material[, uvs])], positions relative to the
        node; uvs (N x 2), when given, become TEXCOORD_0."""
        out = []
        for pos, nrm, idx, mat, *uv in prims:
            p = self._acc((to_gltf(pos) * MM).astype(np.float32), 5126, "VEC3", 34962, True)
            n = self._acc(to_gltf(nrm).astype(np.float32), 5126, "VEC3", 34962)
            small = pos.shape[0] < 65536
            i = self._acc(idx.astype(np.uint16 if small else np.uint32).reshape(-1),
                          5123 if small else 5125, "SCALAR", 34963)
            attrs = {"POSITION": p, "NORMAL": n}
            if uv:
                attrs["TEXCOORD_0"] = self._acc(np.asarray(uv[0], dtype=np.float32), 5126, "VEC2", 34962)
            out.append({"attributes": attrs, "indices": i, "material": mat})
        self.meshes.append({"name": name, "primitives": out})
        return len(self.meshes) - 1

    def node(self, name, mesh, centre_mm, extras=None, rotation=None):
        """`centre_mm`: where the node's origin goes (CAD mm); `rotation`: a glTF quaternion."""
        nd = {"name": name, "mesh": mesh,
              "translation": [float(t) for t in to_gltf(np.asarray(centre_mm)[None])[0] * MM]}
        if rotation is not None:
            nd["rotation"] = [float(q) for q in rotation]
        if extras:
            nd["extras"] = extras
        self.nodes.append(nd)

    def write(self, path, root_name):
        self.nodes.append({"name": root_name, "children": list(range(len(self.nodes)))})
        gltf = {
            "asset": {"version": "2.0", "generator": "sweeney.town STEP->GLB (OpenCASCADE)"},
            "scene": 0, "scenes": [{"name": root_name, "nodes": [len(self.nodes) - 1]}],
            "nodes": self.nodes, "meshes": self.meshes, "materials": self.materials,
            "accessors": self.accessors, "bufferViews": self.views,
            "buffers": [{"byteLength": len(self.bin)}],
        }
        js = json.dumps(gltf, separators=(",", ":")).encode()
        js += b" " * ((4 - len(js) % 4) % 4)
        while len(self.bin) % 4:
            self.bin.append(0)
        with open(path, "wb") as fh:
            fh.write(struct.pack("<III", 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(self.bin)))
            fh.write(struct.pack("<II", len(js), 0x4E4F534A) + js)
            fh.write(struct.pack("<II", len(self.bin), 0x004E4942) + bytes(self.bin))


def centred(groups):
    """Shift grouped geometry so its bounding-box centre is the origin; return (groups, centre)."""
    allp = np.vstack([g[0] for g in groups.values()])
    c = (allp.min(axis=0) + allp.max(axis=0)) / 2
    return {k: (p - c, n, i) for k, (p, n, i) in groups.items()}, c
