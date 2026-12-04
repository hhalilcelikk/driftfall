# Shared helpers for the Driftfall Blender builders (colours, materials, geometry, export).
# exec(open(".../blender/lib_build.py").read(), globals()) at the top of a builder script.
# Unlike build_assets.py it does not wipe the scene.
import bpy, bmesh, math, random, os, json
from mathutils import Vector, Matrix, noise

PROJECT = os.environ.get("DRIFTFALL_DIR", "/Users/halilcelik/Documents/Driftfall")
MODELS = os.path.join(PROJECT, "assets", "models")
os.makedirs(MODELS, exist_ok=True)

# ---------------------------------------------------------------- colour helpers
def _s2l(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4

def hexc(h):
    h = h.lstrip('#')
    return tuple(_s2l(int(h[i:i + 2], 16) / 255.0) for i in (0, 2, 4))

def mix(a, b, t):
    t = max(0.0, min(1.0, t))
    return tuple(a[i] + (b[i] - a[i]) * t for i in range(3))

def mul(a, k):
    return tuple(x * k for x in a)

def sstep(e0, e1, x):
    t = max(0.0, min(1.0, (x - e0) / (e1 - e0)))
    return t * t * (3 - 2 * t)

def fbm(p, oct=3):
    s, a, f = 0.0, 0.5, 1.0
    for _ in range(oct):
        s += a * noise.noise(p * f)
        f *= 2.03
        a *= 0.5
    return s

scene = bpy.context.scene

def new_coll(name):
    c = bpy.data.collections.get(name)
    if c is None:
        c = bpy.data.collections.new(name)
        scene.collection.children.link(c)
    return c

def clear_coll(name):
    c = bpy.data.collections.get(name)
    if c is None:
        return
    for ob in list(c.all_objects):
        me = ob.data if ob.type == 'MESH' else None
        bpy.data.objects.remove(ob, do_unlink=True)
        if me is not None and me.users == 0:
            bpy.data.meshes.remove(me)
    bpy.data.collections.remove(c)

# ---------------------------------------------------------------- materials
# ---------------------------------------------------------------- materials
MATS = {}

def mat(name, emission=0.0, metallic=0.0, rough=0.85, double=False):
    if name in MATS:
        return MATS[name]
    if bpy.data.materials.get(name) is not None:
        MATS[name] = bpy.data.materials[name]
        return MATS[name]
    m = bpy.data.materials.new(name)
    try:
        m.use_nodes = True
    except Exception:
        pass
    nt = m.node_tree
    bsdf = None
    for n in nt.nodes:
        if n.type == 'BSDF_PRINCIPLED':
            bsdf = n
    if bsdf is None:
        bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
        out = [n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL']
        out = out[0] if out else nt.nodes.new("ShaderNodeOutputMaterial")
        nt.links.new(bsdf.outputs[0], out.inputs[0])
    vc = nt.nodes.new("ShaderNodeVertexColor")
    vc.layer_name = "Color"
    nt.links.new(vc.outputs["Color"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metallic
    if emission > 0:
        nt.links.new(vc.outputs["Color"], bsdf.inputs["Emission Color"])
        bsdf.inputs["Emission Strength"].default_value = emission
    m.use_backface_culling = not double
    MATS[name] = m
    return m

M_STONE = mat("DF_Stone")
M_TOP = mat("DF_Ground")
M_GLOW = mat("DF_Glow", emission=3.0)
M_CRYSTAL = mat("DF_Crystal", emission=2.0, rough=0.3)
M_PLANT = mat("DF_Plant")
M_LEAF = mat("DF_Leaf", double=True)
M_CLOTH = mat("DF_Cloth", double=True)
M_ARMOR = mat("DF_Armor", rough=0.5)
M_GOLD = mat("DF_Gold", metallic=0.8, rough=0.35)
M_IRON = mat("DF_Iron", metallic=0.6, rough=0.5)
M_BLADE = mat("DF_Blade", emission=6.0)
M_EMBER = mat("DF_Ember", emission=5.0)
M_CHITIN = mat("DF_Chitin", rough=0.45)
M_EYE = mat("DF_Eye", emission=8.0)

# ---------------------------------------------------------------- geometry accumulator
class Acc:
    def __init__(self):
        self.v, self.f, self.c, self.m = [], [], [], []

    def add(self, verts, faces, cols, mi=0, M=None, off=None):
        base = len(self.v)
        o = Vector(off) if off is not None else None
        for p in verts:
            q = Vector(p)
            if M is not None:
                q = M @ q
            if o is not None:
                q = q + o
            self.v.append(q)
        self.c.extend(cols)
        for f in faces:
            self.f.append([i + base for i in f])
            self.m.append(mi)
        return self


def make_obj(name, acc, mats, coll, smooth=False, parent=None, pivot=(0, 0, 0), parent_pivot=(0, 0, 0)):
    pv = Vector(pivot)
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(p - pv) for p in acc.v], [], acc.f)
    me.update()
    ca = me.color_attributes.new(name="Color", type='FLOAT_COLOR', domain='POINT')
    flat = []
    for c in acc.c:
        flat.extend((c[0], c[1], c[2], 1.0))
    ca.data.foreach_set("color", flat)
    try:
        me.color_attributes.active_color = ca
        me.color_attributes.render_color_index = me.color_attributes.active_color_index
    except Exception:
        pass
    for m in mats:
        me.materials.append(m)
    n = len(me.polygons)
    if len(mats) > 1 and n == len(acc.m):
        me.polygons.foreach_set("material_index", acc.m)
    me.polygons.foreach_set("use_smooth", [smooth] * n)
    me.update()
    ob = bpy.data.objects.new(name, me)
    coll.objects.link(ob)
    if parent is not None:
        ob.parent = parent
    ob.location = pv - Vector(parent_pivot)
    return ob


def empty(name, coll, loc=(0, 0, 0), parent=None):
    ob = bpy.data.objects.new(name, None)
    ob.empty_display_type = 'PLAIN_AXES'
    ob.empty_display_size = 0.5
    coll.objects.link(ob)
    if parent is not None:
        ob.parent = parent
    ob.location = loc
    return ob

# ---------------------------------------------------------------- primitives
def lathe(profile, seg=12, cfn=None, phase=0.0, cap_bottom=True, cap_top=True, sx=1.0, sy=1.0):
    """profile: list of (r, z) bottom -> top. r == 0 makes a pole."""
    verts, faces, cols = [], [], []
    rings = []
    for (r, z) in profile:
        if r <= 1e-6:
            rings.append([len(verts)])
            verts.append((0.0, 0.0, z))
            cols.append(cfn(0.0, 0.0, z) if cfn else (1, 1, 1))
        else:
            ring = []
            for j in range(seg):
                a = 2 * math.pi * j / seg + phase
                x, y = r * math.cos(a) * sx, r * math.sin(a) * sy
                ring.append(len(verts))
                verts.append((x, y, z))
                cols.append(cfn(x, y, z) if cfn else (1, 1, 1))
            rings.append(ring)
    for i in range(len(rings) - 1):
        A, B = rings[i], rings[i + 1]
        if len(A) == 1 and len(B) == 1:
            continue
        for j in range(seg):
            j1 = (j + 1) % seg
            if len(A) == 1:
                faces.append([A[0], B[j1], B[j]])
            elif len(B) == 1:
                faces.append([A[j], A[j1], B[0]])
            else:
                faces.append([A[j], A[j1], B[j1], B[j]])
    if cap_bottom and len(rings[0]) > 1:
        z = profile[0][1]
        c = len(verts)
        verts.append((0.0, 0.0, z))
        cols.append(cfn(0.0, 0.0, z) if cfn else (1, 1, 1))
        A = rings[0]
        for j in range(seg):
            faces.append([c, A[(j + 1) % seg], A[j]])
    if cap_top and len(rings[-1]) > 1:
        z = profile[-1][1]
        c = len(verts)
        verts.append((0.0, 0.0, z))
        cols.append(cfn(0.0, 0.0, z) if cfn else (1, 1, 1))
        A = rings[-1]
        for j in range(seg):
            faces.append([c, A[j], A[(j + 1) % seg]])
    return verts, faces, cols


def sphere_profile(r, steps=8, z0=0.0, squash=1.0):
    prof = [(0.0, z0 - r * squash)]
    for i in range(1, steps):
        ph = math.pi * i / steps
        prof.append((r * math.sin(ph), z0 - r * math.cos(ph) * squash))
    prof.append((0.0, z0 + r * squash))
    return prof


def tube(pts, radii, seg=6, cfn=None, cap=True):
    pts = [Vector(p) for p in pts]
    n = len(pts)
    T = []
    for i in range(n):
        if i == 0:
            t = pts[1] - pts[0]
        elif i == n - 1:
            t = pts[-1] - pts[-2]
        else:
            t = pts[i + 1] - pts[i - 1]
        T.append(t.normalized())
    up = Vector((0, 0, 1)) if abs(T[0].z) < 0.9 else Vector((1, 0, 0))
    Ns = [T[0].cross(up).normalized()]
    for i in range(1, n):
        b = T[i - 1].cross(T[i])
        if b.length < 1e-6:
            Ns.append(Ns[-1])
        else:
            ang = math.acos(max(-1.0, min(1.0, T[i - 1].dot(T[i]))))
            Ns.append((Matrix.Rotation(ang, 3, b.normalized()) @ Ns[-1]).normalized())
    verts, faces, cols = [], [], []
    for i in range(n):
        Nn = Ns[i]
        B = T[i].cross(Nn)
        for j in range(seg):
            a = 2 * math.pi * j / seg
            p = pts[i] + (Nn * math.cos(a) + B * math.sin(a)) * radii[i]
            verts.append(p)
            cols.append(cfn(i / (n - 1), p) if cfn else (1, 1, 1))
    for i in range(n - 1):
        for j in range(seg):
            j1 = (j + 1) % seg
            faces.append([i * seg + j, i * seg + j1, (i + 1) * seg + j1, (i + 1) * seg + j])
    if cap:
        c = len(verts)
        verts.append(pts[0])
        cols.append(cfn(0.0, pts[0]) if cfn else (1, 1, 1))
        for j in range(seg):
            faces.append([c, (j + 1) % seg, j])
        c2 = len(verts)
        verts.append(pts[-1])
        cols.append(cfn(1.0, pts[-1]) if cfn else (1, 1, 1))
        o = (n - 1) * seg
        for j in range(seg):
            faces.append([c2, o + j, o + (j + 1) % seg])
    return verts, faces, cols


def icosphere(sub=2, radius=1.0):
    bm = bmesh.new()
    try:
        bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=radius)
    except TypeError:
        bmesh.ops.create_icosphere(bm, subdivisions=sub, diameter=radius * 2)
    verts = [v.co.copy() for v in bm.verts]
    faces = [[v.index for v in f.verts] for f in bm.faces]
    bm.free()
    return verts, faces


def rock(seed, radius=1.0, sub=2, rough=0.32, flat_bottom=-0.55, squash=(1.0, 1.0, 0.8),
         c_top=hexc('#3e5c49'), c_side=hexc('#4f5a6b'), c_low=hexc('#2c3140'), moss=0.55):
    vs, fs = icosphere(sub, 1.0)
    off = Vector((seed * 7.13, seed * 3.31, seed * 1.77))
    out, cols = [], []
    for v in vs:
        n = v.normalized()
        d = 1.0 + rough * fbm(n * 1.25 + off, 3) * 1.6
        p = Vector((n.x * squash[0], n.y * squash[1], n.z * squash[2])) * d * radius
        if p.z < flat_bottom * radius:
            p.z = flat_bottom * radius + (p.z - flat_bottom * radius) * 0.25
        out.append(p)
        h = n.z
        col = mix(c_low, c_side, sstep(-0.6, 0.1, h))
        if moss > 0:
            col = mix(col, c_top, sstep(moss - 0.15, moss + 0.2, h + 0.15 * noise.noise(n * 3 + off)))
        col = mul(col, 0.9 + 0.2 * (noise.noise(n * 5 + off) * 0.5 + 0.5))
        cols.append(col)
    return out, fs, cols


def crystal(length, radius, c_base, c_tip, seg=6):
    prof = [(radius * 0.8, -0.15 * length), (radius, 0.12 * length), (radius * 0.94, 0.72 * length), (0.0, length)]
    def cf(x, y, z):
        t = (z + 0.15 * length) / (1.15 * length)
        return mix(mul(c_base, 0.35), c_tip, t ** 1.4) if t > 0.5 else mix(mul(c_base, 0.35), c_base, t / 0.5)
    return lathe(prof, seg=seg, cfn=cf, cap_top=False)


def rot_to(direction):
    """Matrix rotating +Z onto direction."""
    d = Vector(direction).normalized()
    z = Vector((0, 0, 1))
    if (d - z).length < 1e-6:
        return Matrix.Identity(3)
    if (d + z).length < 1e-6:
        return Matrix.Rotation(math.pi, 3, 'X')
    ax = z.cross(d).normalized()
    return Matrix.Rotation(math.acos(max(-1, min(1, z.dot(d)))), 3, ax)


def crystal_cluster(acc, base, up, seed, count=6, length=(0.8, 2.2), radius=(0.12, 0.28), c_base=None, c_tip=None, spread=0.55, mi=0):
    rnd = random.Random(seed)
    up = Vector(up).normalized()
    for i in range(count):
        L = rnd.uniform(*length) * (1.0 if i == 0 else rnd.uniform(0.45, 0.9))
        R = rnd.uniform(*radius) * (1.0 if i == 0 else 0.8)
        jitter = Vector((rnd.uniform(-1, 1), rnd.uniform(-1, 1), rnd.uniform(-1, 1)))
        d = (up + jitter * (0.0 if i == 0 else spread)).normalized()
        v, f, c = crystal(L, R, c_base, c_tip)
        M = rot_to(d) @ Matrix.Rotation(rnd.uniform(0, 6.28), 3, 'Z')
        o = Vector(base) + Vector((rnd.uniform(-1, 1), rnd.uniform(-1, 1), 0)) * R * (0 if i == 0 else 1.6)
        acc.add(v, f, c, mi, M=M, off=o)

def box(acc, cx, cy, cz, sx, sy, sz, col, mi=0, M=None):
    vs = [(cx + dx * sx, cy + dy * sy, cz + dz * sz) for dz in (-1, 1) for dy in (-1, 1) for dx in (-1, 1)]
    if M is not None:
        c = Vector((cx, cy, cz))
        vs = [tuple(M @ (Vector(p) - c) + c) for p in vs]
    fs = [[0, 2, 3, 1], [4, 5, 7, 6], [0, 1, 5, 4], [2, 6, 7, 3], [0, 4, 6, 2], [1, 3, 7, 5]]
    acc.add(vs, fs, [col] * 8, mi)

def deselect_all():
    for ob in bpy.data.objects:
        try:
            ob.select_set(False)
        except Exception:
            pass

def export(coll, filename):
    deselect_all()
    for ob in coll.all_objects:
        ob.select_set(True)
    path = os.path.join(MODELS, filename)
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_yup=True,
                              export_apply=True, export_vertex_color='ACTIVE', export_normals=True,
                              export_texcoords=False, export_animations=False, export_lights=False,
                              export_cameras=False, export_extras=False)
    deselect_all()
    return os.path.getsize(path)
