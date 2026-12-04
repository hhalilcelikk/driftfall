# Driftfall asset builder
# Builds every game model procedurally in Blender and exports .glb files for three.js.
# Run inside Blender:  exec(open("<project>/blender/build_assets.py").read())
#
# Conventions
#   - Blender is Z-up; the glTF exporter converts to three.js Y-up.
#   - Characters face -Y in Blender (= +Z in three.js).
#   - Everything is vertex coloured (attribute "Color"); materials are named DF_* and
#     the game swaps them for its own shaders by name.
#   - Multi-part characters are split at joints (pivot = object origin) so the game can
#     animate them procedurally.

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

# ---------------------------------------------------------------- scene reset
for ob in list(bpy.data.objects):
    bpy.data.objects.remove(ob, do_unlink=True)
for coll in list(bpy.data.collections):
    bpy.data.collections.remove(coll)
for me in list(bpy.data.meshes):
    bpy.data.meshes.remove(me)
for m in list(bpy.data.materials):
    if m.name.startswith("DF_"):
        bpy.data.materials.remove(m)

scene = bpy.context.scene

def new_coll(name):
    c = bpy.data.collections.new(name)
    scene.collection.children.link(c)
    return c

# ---------------------------------------------------------------- materials
MATS = {}

def mat(name, emission=0.0, metallic=0.0, rough=0.85, double=False):
    if name in MATS:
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

# ---------------------------------------------------------------- floating island generator
def island_R(th, seed):
    r = 1.0 + 0.10 * math.sin(2 * th + 0.7 + seed) + 0.07 * math.sin(3 * th + 2.2 + seed * 1.7) + 0.045 * math.sin(5 * th + 4.1 + seed * 0.3)
    r += 0.06 * noise.noise(Vector((math.cos(th) * 1.4 + seed * 3.1, math.sin(th) * 1.4, seed * 0.37)))
    return r


def gen_island(name, coll, rx, ry, seed, N=160, top_rings=None, lip=0.32, cliff_h=4.9, under_h=19.0, U=14,
               jag=0.035, lump=0.18, loc=(0, 0, 0), dress=1.0, top_cols=None):
    root = empty(name, coll, loc)
    ths = [2 * math.pi * j / N for j in range(N)]
    Rs = [island_R(t, seed) for t in ths]
    if top_rings is None:
        top_rings = [i / 18 * 0.9 for i in range(1, 19)] + [0.93, 0.96, 0.985, 1.0]
    g_dark, g_mid, g_rim, lipc = top_cols or (hexc('#1b3529'), hexc('#25493a'), hexc('#3b6c4b'), hexc('#5c6878'))

    def top_col(x, y, t):
        n = fbm(Vector((x * 0.09 + seed, y * 0.09, seed * 2.0)), 3)
        c = mix(g_dark, g_mid, 0.5 + n)
        c = mix(c, g_rim, sstep(0.86, 0.95, t))
        c = mix(c, lipc, sstep(0.965, 1.0, t))
        return c

    top = Acc()
    verts, cols, faces = [(0.0, 0.0, 0.0)], [top_col(0, 0, 0)], []
    rings = []
    for t in top_rings:
        z = 0.0 if t <= 0.9 else -lip * ((t - 0.9) / 0.1) ** 2
        ring = []
        for j, th in enumerate(ths):
            x = rx * Rs[j] * t * math.cos(th)
            y = ry * Rs[j] * t * math.sin(th)
            ring.append(len(verts))
            verts.append((x, y, z))
            cols.append(top_col(x, y, t))
        rings.append(ring)
    for j in range(N):
        faces.append([0, rings[0][j], rings[0][(j + 1) % N]])
    for k in range(len(rings) - 1):
        A, B = rings[k], rings[k + 1]
        for j in range(N):
            j1 = (j + 1) % N
            faces.append([A[j], B[j], B[j1], A[j1]])
    top.add(verts, faces, cols)
    make_obj(name + "_Top", top, [M_TOP], coll, smooth=True, parent=root)

    # cliff + underside, one flat-shaded rock shell
    base_prof = [(1.000, -0.32, 0.0), (1.012, -0.70, 0.6), (1.004, -1.25, 1.0), (0.982, -1.55, 1.0), (0.988, -2.20, 1.0),
                 (0.962, -2.55, 1.0), (0.968, -3.20, 1.0), (0.938, -3.60, 1.0), (0.935, -4.30, 1.0), (0.885, -4.90, 0.8)]
    # map the reference cliff (-0.32 .. -4.9) onto (-lip .. -cliff_h)
    prof = [(s, -lip - (cliff_h - lip) * ((-z - 0.32) / (4.9 - 0.32)), a) for (s, z, a) in base_prof]
    for i in range(1, U + 1):
        u = i / U
        s = 0.885 * (1 - u) ** 1.25
        z = -cliff_h - under_h * u ** 0.85
        prof.append((s, z, 2.0 + u))
    rock_acc = Acc()
    verts, cols, faces, rings = [], [], [], []
    c_lip = hexc('#6b7787')
    c_a, c_b = hexc('#4b5668'), hexc('#3a4354')
    c_moss = hexc('#2f4f3d')
    c_deep = hexc('#211c30')
    c_vein = hexc('#2f8078')
    for k, (s, z, kind) in enumerate(prof):
        ring = []
        u = max(0.0, (kind - 2.0)) if kind >= 2.0 else 0.0
        cx = 0.12 * rx * u
        cy = -0.08 * ry * u
        for j, th in enumerate(ths):
            ct, st = math.cos(th), math.sin(th)
            if kind < 2.0:
                jf = 1.0 + jag * kind * fbm(Vector((ct * 5.0 + seed, st * 5.0, k * 0.9)), 2) * 2.0
            else:
                jf = 1.0 + lump * fbm(Vector((ct * 2.2 + seed, st * 2.2, u * 3.0 + seed)), 3) * 1.6
            x = cx + rx * Rs[j] * s * jf * ct
            y = cy + ry * Rs[j] * s * jf * st
            n = noise.noise(Vector((ct * 4 + seed, st * 4, z * 0.35)))
            if kind < 2.0:
                band = c_a if k % 2 == 0 else c_b
                c = mix(band, c_lip, 0.7) if k <= 1 else band
                c = mix(c, c_moss, sstep(0.25, 0.7, n) * (0.8 if k < 4 else 0.25))
                c = mul(c, 0.88 + 0.22 * (n * 0.5 + 0.5))
            else:
                c = mix(c_b, c_deep, sstep(0.0, 0.7, u))
                v = fbm(Vector((ct * 3 + seed, st * 3, z * 0.25)), 3)
                c = mix(c, c_vein, sstep(0.28, 0.45, v) * 0.55)
                c = mul(c, 0.85 + 0.25 * (n * 0.5 + 0.5))
            ring.append(len(verts))
            verts.append((x, y, z))
            cols.append(c)
        rings.append(ring)
    for k in range(len(rings) - 1):
        A, B = rings[k], rings[k + 1]
        for j in range(N):
            j1 = (j + 1) % N
            faces.append([B[j], B[j1], A[j1], A[j]])
    tip = len(verts)
    verts.append((0.12 * rx, -0.08 * ry, -cliff_h - under_h - 1.6))
    cols.append(c_deep)
    L = rings[-1]
    for j in range(N):
        faces.append([tip, L[(j + 1) % N], L[j]])
    rock_acc.add(verts, faces, cols)
    make_obj(name + "_Rock", rock_acc, [M_STONE], coll, smooth=False, parent=root)

    rnd = random.Random(seed * 1000 + 7)
    if dress > 0:
        # outcrop boulders on the cliff
        out = Acc()
        for i in range(int(10 * dress)):
            th = rnd.uniform(0, 2 * math.pi)
            r = island_R(th, seed)
            z = rnd.uniform(-0.8, -cliff_h * 0.85)
            s = 0.96 + rnd.uniform(0.0, 0.05)
            p = Vector((rx * r * s * math.cos(th), ry * r * s * math.sin(th), z))
            v, f, c = rock(seed + i * 0.37, radius=rnd.uniform(0.7, 1.5) * (rx / 21) ** 0.5, sub=1, moss=0.45)
            out.add(v, f, c, 0, M=Matrix.Rotation(rnd.uniform(0, 6.28), 3, 'Z'), off=p)
        make_obj(name + "_Outcrops", out, [M_STONE], coll, smooth=False, parent=root)
        # crystals growing out of the underside
        cry = Acc()
        for i in range(int(8 * dress)):
            th = rnd.uniform(0, 2 * math.pi)
            u = rnd.uniform(0.05, 0.55)
            s = 0.885 * (1 - u) ** 1.25 * 0.97
            z = -cliff_h - under_h * u ** 0.85
            r = island_R(th, seed)
            cx, cy = 0.12 * rx * u, -0.08 * ry * u
            p = Vector((cx + rx * r * s * math.cos(th), cy + ry * r * s * math.sin(th), z))
            d = Vector((math.cos(th), math.sin(th), -0.9))
            teal = rnd.random() < 0.45
            crystal_cluster(cry, p, d, seed * 31 + i, count=rnd.randint(4, 7),
                            length=(1.4 * dress ** 0.5, 3.8 * dress ** 0.5), radius=(0.22, 0.5),
                            c_base=hexc('#1d8a86' if teal else '#5a35a8'), c_tip=hexc('#8ffff0' if teal else '#d9a6ff'))
        make_obj(name + "_Crystals", cry, [M_CRYSTAL], coll, smooth=False, parent=root)
        # hanging roots
        roots = Acc()
        for i in range(int(16 * dress)):
            th = rnd.uniform(0, 2 * math.pi)
            r = island_R(th, seed) * 0.86
            p0 = Vector((rx * r * math.cos(th), ry * r * math.sin(th), -cliff_h * rnd.uniform(0.55, 1.0)))
            L = rnd.uniform(2.5, 8.0) * dress ** 0.5
            pts, rad = [], []
            for k in range(8):
                t = k / 7
                sway = Vector((math.sin(t * 3.0 + i) * 0.35, math.cos(t * 2.3 + i) * 0.35, 0)) * t
                pts.append(p0 + Vector((math.cos(th), math.sin(th), 0)) * (0.4 * t) + sway + Vector((0, 0, -L * t)))
                rad.append(0.16 * (1 - t) ** 1.2 + 0.025)
            v, f, c = tube(pts, rad, seg=5, cfn=lambda t, p: mix(hexc('#2b2232'), hexc('#2f6a63'), t ** 2))
            roots.add(v, f, c)
        make_obj(name + "_Roots", roots, [M_PLANT], coll, smooth=True, parent=root)

    outline = []
    for i in range(128):
        th = 2 * math.pi * i / 128
        r = island_R(th, seed) * 0.915
        outline.append((rx * r * math.cos(th), ry * r * math.sin(th)))
    return root, outline

# ================================================================= MAIN ISLAND
C_ISLAND = new_coll("EXP_island")
island_root, outline = gen_island("Island", C_ISLAND, 21.0, 17.0, seed=1.3)
with open(os.path.join(PROJECT, "assets", "island_outline.json"), "w") as fh:
    # three.js coords: x = bx, z = -by
    json.dump({"outline": [[round(x, 3), round(-y, 3)] for (x, y) in outline]}, fh)

# ================================================================= ISLETS
C_ISLETS = new_coll("EXP_islets")
gen_island("Islet_A", C_ISLETS, 5.2, 4.4, seed=4.7, N=56, top_rings=[0.3, 0.6, 0.9, 0.95, 1.0], cliff_h=2.0, under_h=7.5, U=8, lump=0.22, loc=(60, 0, 0), dress=0.35)
gen_island("Islet_B", C_ISLETS, 3.2, 2.9, seed=8.1, N=40, top_rings=[0.45, 0.9, 0.95, 1.0], cliff_h=1.5, under_h=5.0, U=7, lump=0.25, loc=(75, 0, 0), dress=0.25)
gen_island("Islet_C", C_ISLETS, 7.5, 6.0, seed=2.2, N=64, top_rings=[0.25, 0.5, 0.75, 0.9, 0.95, 1.0], cliff_h=2.6, under_h=10.0, U=9, lump=0.2, loc=(95, 0, 0), dress=0.5)
# floating spire shard
sp = Acc()
v, f, c = rock(9.3, radius=1.0, sub=2, rough=0.22, flat_bottom=-2.0, squash=(1.6, 1.4, 5.0),
               c_top=hexc('#3c5d49'), c_side=hexc('#46506a'), c_low=hexc('#221d31'), moss=0.75)
sp.add(v, f, c)
crystal_cluster(sp, (0.3, 0.2, -3.5), (0.3, 0.2, -1), 77, count=5, length=(1.2, 2.6), radius=(0.18, 0.35), c_base=hexc('#5a35a8'), c_tip=hexc('#d9a6ff'), mi=1)
sp_root = empty("Spire", C_ISLETS, (115, 0, 0))
make_obj("Spire_Body", sp, [M_STONE, M_CRYSTAL], C_ISLETS, parent=sp_root)

# ================================================================= PROPS
C_PROPS = new_coll("EXP_props")
_px = [0.0]

def prop_root(name):
    _px[0] += 6.0
    return empty(name, C_PROPS, (_px[0], 40, 0))

# rocks
for i, (sd, sq) in enumerate([(1.1, (1.2, 1.0, 0.75)), (2.4, (1.0, 0.9, 1.1)), (3.9, (1.5, 1.1, 0.6)), (5.2, (0.9, 0.9, 0.9))]):
    r = prop_root("Rock_" + "ABCD"[i])
    a = Acc()
    v, f, c = rock(sd, radius=1.0, sub=2, squash=sq, flat_bottom=-0.35)
    a.add(v, f, c)
    make_obj("Rock_%s_Mesh" % "ABCD"[i], a, [M_STONE], C_PROPS, parent=r)

# crystal clusters (environment = violet / teal; magenta is reserved for enemies)
for name, cb, ct, sd in [("Crystal_Violet", '#5a35a8', '#e0b8ff', 11), ("Crystal_Teal", '#1d8a86', '#9dfff2', 12), ("Crystal_Violet_Big", '#4b2d96', '#d9a6ff', 13)]:
    r = prop_root(name)
    a = Acc()
    big = name.endswith("Big")
    v, f, c = rock(sd * 0.1, radius=0.55 if not big else 0.9, sub=1, squash=(1.2, 1.2, 0.5), flat_bottom=-0.2)
    a.add(v, f, c, 0)
    crystal_cluster(a, (0, 0, 0.1), (0, 0, 1), sd, count=7 if not big else 9,
                    length=(1.0, 2.1) if not big else (2.0, 3.8), radius=(0.14, 0.3) if not big else (0.25, 0.5),
                    c_base=hexc(cb), c_tip=hexc(ct), spread=0.6, mi=1)
    make_obj(name + "_Mesh", a, [M_STONE, M_CRYSTAL], C_PROPS, parent=r)

# glow mushrooms
def mushroom(acc, base, h, cap_r, rnd, cap_col='#1d4752', gill_col='#53f0e0', lean=(0, 0)):
    stem_col = hexc('#9fb3ad')
    pts = [Vector(base) + Vector((lean[0] * t * t, lean[1] * t * t, h * t)) for t in [0, 0.35, 0.7, 1.0]]
    rad = [cap_r * 0.28, cap_r * 0.22, cap_r * 0.2, cap_r * 0.22]
    v, f, c = tube(pts, rad, seg=7, cfn=lambda t, p: mix(mul(stem_col, 0.45), stem_col, t))
    acc.add(v, f, c, 0)
    top = pts[-1]
    cc = hexc(cap_col)
    prof = [(cap_r, 0.0), (cap_r * 0.95, cap_r * 0.18), (cap_r * 0.75, cap_r * 0.42), (cap_r * 0.42, cap_r * 0.6), (0.0, cap_r * 0.66)]
    v, f, c = lathe(prof, seg=12, cfn=lambda x, y, z: mix(mul(cc, 1.5), cc, z / (cap_r * 0.66)), cap_bottom=False, cap_top=False)
    acc.add(v, f, c, 0, off=top)
    gc = hexc(gill_col)
    prof = [(cap_r * 0.25, -0.02 * cap_r), (cap_r * 0.98, 0.0)]
    v, f, c = lathe(prof, seg=12, cfn=lambda x, y, z: gc, cap_bottom=True, cap_top=False)
    acc.add(v, f, c, 1, off=top)  # annulus already faces down
    for k in range(rnd.randint(3, 6)):
        a = rnd.uniform(0, 6.28)
        rr = rnd.uniform(0.25, 0.7) * cap_r
        zz = cap_r * 0.66 * (1 - (rr / cap_r) ** 2) * 0.95
        v, f, c = lathe(sphere_profile(cap_r * rnd.uniform(0.06, 0.1), 4), seg=6, cfn=lambda x, y, z: gc)
        acc.add(v, f, c, 1, off=top + Vector((math.cos(a) * rr, math.sin(a) * rr, zz)))

for name, sd, col, gill in [("Mushrooms_Teal", 21, '#1d4752', '#53f0e0'), ("Mushrooms_Violet", 22, '#2d2752', '#b98cff')]:
    r = prop_root(name)
    a = Acc()
    rnd = random.Random(sd)
    for k in range(rnd.randint(4, 6)):
        ang = rnd.uniform(0, 6.28)
        d = 0 if k == 0 else rnd.uniform(0.25, 0.7)
        h = (0.9 if k == 0 else rnd.uniform(0.3, 0.7))
        mushroom(a, (math.cos(ang) * d, math.sin(ang) * d, 0), h, h * 0.55, rnd, col, gill,
                 lean=(math.cos(ang) * d * 0.4, math.sin(ang) * d * 0.4))
    make_obj(name + "_Mesh", a, [M_PLANT, M_GLOW], C_PROPS, smooth=True, parent=r)

# lantern bulbs
r = prop_root("Bulbs")
a = Acc()
rnd = random.Random(31)
for k in range(5):
    ang = rnd.uniform(0, 6.28)
    h = rnd.uniform(0.6, 1.3)
    lean = Vector((math.cos(ang), math.sin(ang), 0)) * rnd.uniform(0.15, 0.45)
    pts = [Vector((0, 0, 0)) + lean * (t ** 2) + Vector((0, 0, h * t)) for t in [0, 0.3, 0.6, 0.85, 1.0]]
    pts[-1] = pts[-1] + lean * 0.25 - Vector((0, 0, 0.12))  # droop
    v, f, c = tube(pts, [0.035, 0.03, 0.025, 0.022, 0.02], seg=5, cfn=lambda t, p: mix(hexc('#1c3a2e'), hexc('#3f7f63'), t))
    a.add(v, f, c, 0)
    bc = hexc(rnd.choice(['#8affd0', '#7fe6ff', '#b4ff9a']))
    v, f, c = lathe(sphere_profile(rnd.uniform(0.09, 0.14), 6, squash=1.25), seg=8, cfn=lambda x, y, z: bc)
    a.add(v, f, c, 1, off=pts[-1] - Vector((0, 0, 0.1)))
for k in range(6):
    ang = k / 6 * 6.28 + rnd.uniform(-0.3, 0.3)
    L = rnd.uniform(0.35, 0.6)
    pts = [Vector((math.cos(ang) * L * t, math.sin(ang) * L * t, 0.25 * math.sin(t * 2.6))) for t in [0, 0.33, 0.66, 1.0]]
    v, f, c = tube(pts, [0.07, 0.08, 0.05, 0.01], seg=4, cfn=lambda t, p: mix(hexc('#183427'), hexc('#2f6a4c'), t))
    a.add(v, f, c, 0)
make_obj("Bulbs_Mesh", a, [M_PLANT, M_GLOW], C_PROPS, smooth=True, parent=r)

# fern bush (broad leaves)
def leaf_bush(name, sd, n, L0, L1, c0, c1):
    r = prop_root(name)
    a = Acc()
    rnd = random.Random(sd)
    for k in range(n):
        ang = k / n * 6.28 + rnd.uniform(-0.25, 0.25)
        L = rnd.uniform(L0, L1)
        lift = rnd.uniform(0.5, 1.0)
        w = L * rnd.uniform(0.16, 0.22)
        dirv = Vector((math.cos(ang), math.sin(ang), 0))
        side = Vector((-math.sin(ang), math.cos(ang), 0))
        verts, faces, cols = [], [], []
        S = 7
        for s in range(S + 1):
            t = s / S
            center = dirv * (L * t) + Vector((0, 0, lift * L * math.sin(t * 2.4) * 0.75))
            hw = w * math.sin(math.pi * min(1.0, t * 1.05)) ** 0.7
            for sgn in (-1, 1):
                p = center + side * hw * sgn + Vector((0, 0, -abs(sgn) * hw * 0.25))
                verts.append(p)
                cols.append(mix(hexc(c0), hexc(c1), t))
        for s in range(S):
            i0 = s * 2
            faces.append([i0, i0 + 1, i0 + 3, i0 + 2])
        a.add(verts, faces, cols)
    make_obj(name + "_Mesh", a, [M_LEAF], C_PROPS, smooth=True, parent=r)

leaf_bush("Fern", 41, 9, 0.8, 1.3, '#14301f', '#3f7d55')
leaf_bush("Fern_Teal", 42, 7, 0.7, 1.1, '#123029', '#2f8a78')

# brazier
r = prop_root("Brazier")
a = Acc()
iron = hexc('#2f3039')
prof = [(0.42, 0.0), (0.42, 0.1), (0.28, 0.16), (0.16, 0.24), (0.13, 0.55), (0.2, 0.62), (0.46, 0.72), (0.56, 0.9), (0.5, 0.93), (0.36, 0.8), (0.0, 0.78)]
v, f, c = lathe(prof, seg=10, cfn=lambda x, y, z: mul(iron, 0.7 + 0.5 * (z / 0.93)), cap_top=False)
a.add(v, f, c, 0)
rnd = random.Random(51)
for k in range(11):
    ang = rnd.uniform(0, 6.28)
    rr = rnd.uniform(0.0, 0.3)
    ec = hexc(rnd.choice(['#ff7a2e', '#ffb25c', '#ff4b1f', '#ff9440']))
    vs, fs = icosphere(1, rnd.uniform(0.08, 0.14))
    a.add(vs, fs, [ec] * len(vs), 1, off=(math.cos(ang) * rr, math.sin(ang) * rr, 0.82 + rnd.uniform(0, 0.08)))
make_obj("Brazier_Mesh", a, [M_IRON, M_EMBER], C_PROPS, parent=r)

# ruined pillars
def pillar(name, h, sd, broken=True):
    r = prop_root(name)
    a = Acc()
    rnd = random.Random(sd)
    st, mo = hexc('#5b6577'), hexc('#35563f')
    def cf(x, y, z):
        n = noise.noise(Vector((x * 2 + sd, y * 2, z * 0.8)))
        c = mul(st, 0.85 + 0.25 * (n * 0.5 + 0.5))
        return mix(c, mo, sstep(0.25, 0.65, n) * 0.7 + sstep(0.4, 0.0, z) * 0.35)
    v, f, c = lathe([(0.78, 0.0), (0.78, 0.22), (0.62, 0.3), (0.62, 0.42)], seg=8, cfn=cf, phase=math.pi / 8)
    a.add(v, f, c, 0)
    seg = 8
    prof = [(0.5, 0.42), (0.47, h * 0.5), (0.45, h)]
    v, f, c = lathe(prof, seg=seg, cfn=cf, phase=math.pi / 8, cap_top=False, cap_bottom=False)
    if broken:
        for k in range(seg):
            i = len(v) - seg + k
            p = Vector(v[i])
            p.z -= rnd.uniform(0.0, 0.7)
            v[i] = p
    a.add(v, f, c, 0)
    # jagged cap
    base = len(a.v)
    ring_pts = [a.v[base - seg + k] for k in range(seg)]
    cz = sum(p.z for p in ring_pts) / seg - 0.15
    verts = [Vector((0, 0, cz))] + ring_pts
    faces = [[0, 1 + k, 1 + (k + 1) % seg] for k in range(seg)]
    a.add(verts, faces, [cf(p.x, p.y, p.z) for p in verts], 0)
    # glowing rune band
    gz = h * 0.38
    v, f, c = lathe([(0.49, gz), (0.49, gz + 0.1)], seg=seg, phase=math.pi / 8, cfn=lambda x, y, z: hexc('#4ff0dc'), cap_bottom=False, cap_top=False)
    a.add(v, f, c, 1)
    make_obj(name + "_Mesh", a, [M_STONE, M_GLOW], C_PROPS, parent=r)

pillar("Pillar_Tall", 4.6, 61)
pillar("Pillar_Short", 2.2, 62)

# fallen block
r = prop_root("Block")
a = Acc()
v, f, c = rock(6.6, radius=1.0, sub=1, rough=0.08, squash=(1.3, 0.85, 0.65), flat_bottom=-0.5, moss=0.35,
               c_side=hexc('#5b6577'), c_low=hexc('#3a4252'))
a.add(v, f, c)
make_obj("Block_Mesh", a, [M_STONE], C_PROPS, parent=r)

# giant glow mushroom tree (landmark)
r = prop_root("GiantShroom")
a = Acc()
bark0, bark1 = hexc('#1f1d33'), hexc('#3b3a63')
pts = [Vector((0, 0, 0)), Vector((0.15, 0.05, 1.4)), Vector((0.5, 0.15, 2.9)), Vector((0.55, 0.2, 4.2)), Vector((0.35, 0.1, 5.3))]
v, f, c = tube(pts, [0.85, 0.6, 0.5, 0.48, 0.55], seg=10, cfn=lambda t, p: mix(bark0, bark1, t))
a.add(v, f, c, 0)
rnd = random.Random(71)
for k in range(5):
    ang = k / 5 * 6.28 + rnd.uniform(-0.3, 0.3)
    d = Vector((math.cos(ang), math.sin(ang), 0))
    rp = [d * 0.3 + Vector((0, 0, 0.9)), d * 1.0 + Vector((0, 0, 0.35)), d * 1.7 + Vector((0, 0, -0.05)), d * 2.2 + Vector((0, 0, -0.3))]
    v, f, c = tube(rp, [0.32, 0.22, 0.13, 0.05], seg=6, cfn=lambda t, p: mix(bark1, bark0, t))
    a.add(v, f, c, 0)
cap_top = pts[-1] + Vector((0, 0, -0.2))
capc, caprim = hexc('#272a4f'), hexc('#4a4d86')
R = 3.6
prof = [(R, 0.0), (R * 0.96, 0.35), (R * 0.82, 0.85), (R * 0.58, 1.3), (R * 0.3, 1.55), (0.0, 1.62)]
v, f, c = lathe(prof, seg=20, cfn=lambda x, y, z: mix(caprim, capc, sstep(0.0, 0.7, z)), cap_bottom=False, cap_top=False)
a.add(v, f, c, 0, off=cap_top)
gc = hexc('#2fc9b4')
v, f, c = lathe([(0.6, -0.15), (R * 0.99, 0.0)], seg=20, cfn=lambda x, y, z: gc, cap_bottom=True, cap_top=False)
a.add(v, f, c, 1, off=cap_top)
for k in range(16):
    ang = rnd.uniform(0, 6.28)
    rr = rnd.uniform(0.2, 0.85) * R
    t = rr / R
    zz = 1.62 * (1 - t ** 2) ** 0.9 * 0.97
    v, f, c = lathe(sphere_profile(rnd.uniform(0.14, 0.28), 5, squash=0.5), seg=8, cfn=lambda x, y, z: hexc('#6ff7e0'))
    a.add(v, f, c, 1, off=cap_top + Vector((math.cos(ang) * rr, math.sin(ang) * rr, zz)))
make_obj("GiantShroom_Mesh", a, [M_PLANT, M_GLOW], C_PROPS, smooth=True, parent=r)

# XP gem
r = prop_root("Gem")
a = Acc()
v, f, c = lathe([(0.0, -0.22), (0.16, 0.0), (0.0, 0.26)], seg=6, cfn=lambda x, y, z: hexc('#7ffcff'))
a.add(v, f, c)
make_obj("Gem_Mesh", a, [M_CRYSTAL], C_PROPS, parent=r)

# ice shard (frost nova)
r = prop_root("IceShard")
a = Acc()
v, f, c = crystal(1.6, 0.26, hexc('#3fa9d8'), hexc('#e8fdff'))
a.add(v, f, c)
make_obj("IceShard_Mesh", a, [M_CRYSTAL], C_PROPS, parent=r)

# meteor rock
r = prop_root("Meteor")
a = Acc()
v, f, c = rock(8.8, radius=1.0, sub=2, rough=0.35, squash=(1, 1, 1), flat_bottom=-2,
               c_top=hexc('#ff6a1f'), c_side=hexc('#3a2a26'), c_low=hexc('#1c1414'), moss=0.25)
a.add(v, f, c)
make_obj("Meteor_Mesh", a, [M_STONE], C_PROPS, parent=r)

# spectral orbit blade
r = prop_root("OrbitBlade")
a = Acc()
bl = []
L = 1.15
for t in [0.0, 0.15, 0.5, 0.85, 1.0]:
    w = 0.13 * (1 - t) ** 0.6 + 0.01
    bl.append((t, w))
verts, faces, cols = [], [], []
for (t, w) in bl:
    y = -L * t
    for sx, sz in ((-w, 0), (0, 0.035), (w, 0), (0, -0.035)):
        verts.append((sx, y, sz))
        cols.append(mix(hexc('#3fd3ff'), hexc('#f2feff'), 1 - abs(sx) / (w + 1e-6)))
for i in range(len(bl) - 1):
    for j in range(4):
        j1 = (j + 1) % 4
        faces.append([i * 4 + j, i * 4 + j1, (i + 1) * 4 + j1, (i + 1) * 4 + j])
a.add(verts, faces, cols, 0)
make_obj("OrbitBlade_Mesh", a, [M_BLADE], C_PROPS, smooth=True, parent=r)

# ================================================================= HEROES
# Four heroes share one rig layout so the game can animate them the same way:
#   Hero_<Class> > Hips > (LegL, LegR, Torso > (Head, ArmL, ArmR, Back))
#   the held item is always called "Weapon" (child of ArmR, or ArmL for the bow)
C_HERO = new_coll("EXP_hero")
IV, IV2 = hexc('#ece4d1'), hexc('#bdb3a0')
GOLD = hexc('#d9a84a')
CLOTH = hexc('#2b3246')
BOOT = hexc('#3a2e2a')
CAPE0, CAPE1 = hexc('#6d1424'), hexc('#c23446')
VISOR = hexc('#8ff6ff')
SKIN = hexc('#e3b58f')

HIP = (0, 0, 0.62)
TOR = (0, 0, 0.72)
HEAD = (0, 0, 1.15)
SHL = (0.3, 0, 1.02)
HAND_R = (-0.36, -0.02, 0.57)
HAND_L = (0.36, -0.02, 0.57)
BACK_P = (0, 0.15, 1.08)

def ivory(x, y, z, z0=0.0, z1=1.0):
    t = sstep(z0, z1, z)
    return mix(IV2, IV, t)

def hpart(name, builder, pivot, parent, parent_pivot, mats, smooth=True):
    acc = Acc()
    builder(acc)
    return make_obj(name, acc, mats, C_HERO, smooth=smooth, parent=parent, pivot=pivot, parent_pivot=parent_pivot)

def leg_builder(sx, cloth, boot, armor=None, slim=1.0):
    def b(a):
        x = 0.13 * sx * slim
        v, f, c = tube([(x, 0, 0.6), (x, -0.01, 0.38), (x, 0.0, 0.18)], [0.1 * slim, 0.085 * slim, 0.08 * slim], seg=8, cfn=lambda t, p: cloth)
        a.add(v, f, c, 0)
        v, f, c = lathe([(0.105, 0.0), (0.11, 0.08), (0.1, 0.24), (0.085, 0.3)], seg=10, cfn=lambda X, Y, Z: mix(mul(boot, 0.7), boot, Z / 0.3), sy=1.35, sx=slim)
        a.add(v, f, c, 0, off=(x, -0.04, 0))
        if armor is not None:
            v, f, c = lathe(sphere_profile(0.1, 6, z0=0.4, squash=0.7), seg=10, cfn=lambda X, Y, Z: armor)
            a.add(v, f, c, 1, off=(x, -0.02, 0))
    return b

def arm_builder(sx, shoulder, sleeve, glove, pauldron=True, flare=False, bracer=None):
    def b(a):
        x0 = 0.3 * sx
        if pauldron:
            v, f, c = lathe(sphere_profile(0.17, 8, z0=1.04, squash=0.8), seg=12, cfn=lambda X, Y, Z: mix(mul(shoulder, 0.8), shoulder, sstep(0.95, 1.15, Z)))
            a.add(v, f, c, 0, off=(x0 + 0.03 * sx, 0, 0))
        else:
            v, f, c = lathe(sphere_profile(0.11, 6, z0=1.0, squash=0.9), seg=10, cfn=lambda X, Y, Z: sleeve)
            a.add(v, f, c, 1, off=(x0 + 0.02 * sx, 0, 0))
        v, f, c = tube([(x0 + 0.02 * sx, 0, 0.98), (x0 + 0.05 * sx, 0, 0.8), (x0 + 0.06 * sx, -0.02, 0.66)], [0.075, 0.068, 0.07], seg=8, cfn=lambda t, p: sleeve)
        a.add(v, f, c, 1)
        if flare:
            v, f, c = lathe([(0.075, 0.84), (0.11, 0.74), (0.16, 0.6), (0.15, 0.58)], seg=12, cfn=lambda X, Y, Z: sleeve, cap_bottom=False, cap_top=False)
            a.add(v, f, c, 1, off=(x0 + 0.06 * sx, -0.02, 0))
        else:
            gc = bracer if bracer is not None else glove
            v, f, c = lathe([(0.075, 0.6), (0.095, 0.66), (0.09, 0.78), (0.07, 0.8)], seg=10, cfn=lambda X, Y, Z: gc)
            a.add(v, f, c, 2, off=(x0 + 0.06 * sx, -0.02, 0))
        v, f, c = lathe(sphere_profile(0.075, 6, z0=0.57), seg=8, cfn=lambda X, Y, Z: glove)
        a.add(v, f, c, 2, off=(x0 + 0.06 * sx, -0.02, 0))
    return b

def back_cloth(name, parent, col0, col1, hem, width0=0.22, width1=0.42, length=0.92, sway=0.22, narrow=False):
    def b(a):
        verts, faces, cols = [], [], []
        W, H = 6, 10
        for i in range(H + 1):
            t = i / H
            z = 1.1 - t * length
            half = (width0 + (width1 - width0) * t) if not narrow else width0 * (1 - 0.35 * t)
            for j in range(W + 1):
                s = j / W * 2 - 1
                x = s * half + (math.sin(t * 5.0) * 0.06 * t if narrow else 0)
                y = 0.15 + 0.08 * (1 - s * s) * (0 if narrow else 1) + sway * t ** 1.4 + 0.03 * math.sin(s * 3.0 + t * 4.0) * t
                verts.append((x, y, z))
                cc = mix(col0, col1, 0.3 + 0.7 * t)
                if i == H and hem is not None:
                    cc = hem
                cols.append(cc)
        for i in range(H):
            for j in range(W):
                a0 = i * (W + 1) + j
                b0 = (i + 1) * (W + 1) + j
                faces.append([a0, a0 + 1, b0 + 1, b0])
        a.add(verts, faces, cols, 0)
    return hpart(name, b, BACK_P, parent, TOR, [M_CLOTH])

# ---------------------------------------------------------------- Warrior (the Warden)
def build_warrior(x):
    root = empty("Hero_Warrior", C_HERO, (x, 80, 0))
    def b_hips(a):
        v, f, c = lathe(sphere_profile(0.24, 6, z0=0.62, squash=0.6), seg=12, cfn=lambda x, y, z: mul(CLOTH, 1.2), sy=0.85)
        a.add(v, f, c, 0)
        v, f, c = lathe([(0.25, 0.64), (0.26, 0.7), (0.24, 0.74)], seg=12, cfn=lambda x, y, z: GOLD, sy=0.86)
        a.add(v, f, c, 1)
        for sx in (-1, 1):
            verts = [(sx * 0.06, -0.19, 0.66), (sx * 0.2, -0.17, 0.66), (sx * 0.22, -0.2, 0.34), (sx * 0.08, -0.22, 0.32)]
            a.add(verts, [[0, 1, 2, 3] if sx > 0 else [3, 2, 1, 0]], [CAPE1, CAPE1, CAPE0, CAPE0], 2)
    hips = hpart("Hips", b_hips, HIP, root, (0, 0, 0), [M_CLOTH, M_GOLD, M_CLOTH])
    for sx, nm in ((1, "LegL"), (-1, "LegR")):
        hpart(nm, leg_builder(sx, CLOTH, BOOT, armor=IV), (0.13 * sx, 0, 0.58), hips, HIP, [M_CLOTH, M_ARMOR])
    def b_torso(a):
        prof = [(0.21, 0.7), (0.26, 0.84), (0.28, 0.98), (0.25, 1.08), (0.15, 1.15)]
        v, f, c = lathe(prof, seg=14, cfn=lambda x, y, z: ivory(x, y, z, 0.7, 1.1), sy=0.8)
        a.add(v, f, c, 0)
        v, f, c = lathe([(0.265, 0.95), (0.285, 0.99), (0.265, 1.03)], seg=14, cfn=lambda x, y, z: GOLD, sy=0.82, cap_bottom=False, cap_top=False)
        a.add(v, f, c, 1)
        v, f, c = lathe([(0.17, 1.07), (0.23, 1.11), (0.22, 1.18), (0.15, 1.2)], seg=14, cfn=lambda x, y, z: mix(CAPE0, CAPE1, (z - 1.07) / 0.13), sy=0.9)
        a.add(v, f, c, 2)
        v, f, c = lathe([(0.0, -0.05), (0.045, 0.0), (0.0, 0.05)], seg=6, cfn=lambda x, y, z: VISOR)
        a.add(v, f, c, 3, M=Matrix.Rotation(math.pi / 2, 3, 'X'), off=(0, -0.235, 0.88))
    torso = hpart("Torso", b_torso, TOR, hips, HIP, [M_ARMOR, M_GOLD, M_CLOTH, M_GLOW])
    def b_head(a):
        v, f, c = lathe(sphere_profile(0.31, 10, z0=1.43), seg=16, cfn=lambda x, y, z: ivory(x, y, z, 1.15, 1.7), sy=1.05)
        a.add(v, f, c, 0)
        verts, faces, cols = [], [], []
        S = 8
        for i in range(S + 1):
            ang = -math.pi / 2 + (i / S - 0.5) * 1.5
            for zz in (1.4, 1.45):
                r = 0.33 if zz < 1.42 else 0.332
                verts.append((math.cos(ang) * r * 1.02, math.sin(ang) * r * 1.08, zz))
                cols.append(VISOR)
        for i in range(S):
            faces.append([i * 2, i * 2 + 2, i * 2 + 3, i * 2 + 1])
        a.add(verts, faces, cols, 1)
        verts, faces, cols = [], [], []
        S = 9
        for i in range(S + 1):
            t = i / S
            ang = math.pi * (0.15 + 0.85 * t)
            y = -math.cos(ang) * 0.3
            zb = 1.43 + math.sin(ang) * 0.3
            h = 0.06 + 0.2 * math.sin(math.pi * t) ** 0.8 + 0.12 * t
            for sx in (-0.025, 0.025):
                verts.append((sx, y * 1.05, zb - 0.02))
                verts.append((sx * 0.4, y * 1.05 + 0.05 * t, zb + h))
            cc = mix(CAPE1, CAPE0, t)
            cols.extend([cc, cc, cc, cc])
        for i in range(S):
            b0, b1 = i * 4, (i + 1) * 4
            faces.append([b0 + 0, b1 + 0, b1 + 1, b0 + 1])
            faces.append([b0 + 3, b1 + 3, b1 + 2, b0 + 2])
            faces.append([b0 + 1, b1 + 1, b1 + 3, b0 + 3])
        a.add(verts, faces, cols, 2)
        for sx in (-1, 1):
            v, f, c = lathe([(0.0, 0.0), (0.06, 0.05), (0.0, 0.22)], seg=4, cfn=lambda x, y, z: GOLD)
            a.add(v, f, c, 3, M=Matrix.Rotation(sx * 0.9, 3, 'Y') @ Matrix.Rotation(0.4, 3, 'X'), off=(sx * 0.29, 0.02, 1.47))
    hpart("Head", b_head, HEAD, torso, TOR, [M_ARMOR, M_GLOW, M_CLOTH, M_GOLD])
    hpart("ArmL", arm_builder(1, IV, CLOTH, mul(BOOT, 1.3), bracer=IV), SHL, torso, TOR, [M_ARMOR, M_CLOTH, M_ARMOR])
    armR = hpart("ArmR", arm_builder(-1, IV, CLOTH, mul(BOOT, 1.3), bracer=IV), (-0.3, 0, 1.02), torso, TOR, [M_ARMOR, M_CLOTH, M_ARMOR])
    def b_sword(a):
        hx, hy, hz = HAND_R
        v, f, c = tube([(hx, hy + 0.12, hz), (hx, hy - 0.06, hz)], [0.03, 0.03], seg=6, cfn=lambda t, p: hexc('#2a2730'))
        a.add(v, f, c, 0)
        v, f, c = lathe(sphere_profile(0.045, 4), seg=6, cfn=lambda X, Y, Z: GOLD)
        a.add(v, f, c, 1, off=(hx, hy + 0.15, hz))
        v, f, c = tube([(hx - 0.17, hy - 0.08, hz), (hx, hy - 0.06, hz), (hx + 0.17, hy - 0.08, hz)], [0.025, 0.035, 0.025], seg=6, cfn=lambda t, p: GOLD)
        a.add(v, f, c, 1)
        L = 1.15
        verts, faces, cols = [], [], []
        stations = [(0.0, 0.07), (0.12, 0.075), (0.75, 0.06), (0.95, 0.035), (1.0, 0.0)]
        for (t, w) in stations:
            y = hy - 0.08 - L * t
            for (dx, dz) in ((-w, 0.0), (0.0, 0.018), (w, 0.0), (0.0, -0.018)):
                verts.append((hx + dx, y, hz + dz))
                cols.append(mix(hexc('#4fd8ff'), hexc('#f4feff'), 1.0 - abs(dx) / (w + 1e-6)))
        for i in range(len(stations) - 1):
            for j in range(4):
                j1 = (j + 1) % 4
                faces.append([i * 4 + j, i * 4 + j1, (i + 1) * 4 + j1, (i + 1) * 4 + j])
        a.add(verts, faces, cols, 2)
    hpart("Weapon", b_sword, HAND_R, armR, (-0.3, 0, 1.02), [M_IRON, M_GOLD, M_BLADE])
    back_cloth("Back", torso, CAPE0, CAPE1, GOLD)

# ---------------------------------------------------------------- Mage
def build_mage(x):
    root = empty("Hero_Mage", C_HERO, (x, 80, 0))
    ROBE, ROBE2, TRIM, GLOW = hexc('#3d2c78'), hexc('#211744'), hexc('#d4a64a'), hexc('#6ff7e6')
    def b_hips(a):
        prof = [(0.5, 0.05), (0.47, 0.2), (0.37, 0.45), (0.28, 0.7), (0.25, 0.78)]
        v, f, c = lathe(prof, seg=16, cfn=lambda x, y, z: mix(ROBE2, ROBE, sstep(0.0, 0.75, z)), sy=0.92)
        a.add(v, f, c, 0)
        v, f, c = lathe([(0.505, 0.05), (0.49, 0.12)], seg=16, cfn=lambda x, y, z: TRIM, sy=0.92, cap_bottom=False, cap_top=False)
        a.add(v, f, c, 1)
        v, f, c = lathe([(0.28, 0.66), (0.29, 0.72), (0.27, 0.76)], seg=14, cfn=lambda x, y, z: TRIM, sy=0.92, cap_bottom=False, cap_top=False)
        a.add(v, f, c, 1)
    hips = hpart("Hips", b_hips, HIP, root, (0, 0, 0), [M_CLOTH, M_GOLD])
    for sx, nm in ((1, "LegL"), (-1, "LegR")):
        def b(a, sx=sx):
            v, f, c = lathe([(0.09, 0.0), (0.1, 0.07), (0.08, 0.16)], seg=8, cfn=lambda X, Y, Z: hexc('#2a2236'), sy=1.3)
            a.add(v, f, c, 0, off=(0.12 * sx, -0.08, 0))
        hpart(nm, b, (0.12 * sx, 0, 0.3), hips, HIP, [M_CLOTH])
    def b_torso(a):
        prof = [(0.22, 0.72), (0.25, 0.86), (0.26, 0.98), (0.22, 1.08), (0.14, 1.15)]
        v, f, c = lathe(prof, seg=14, cfn=lambda x, y, z: mix(ROBE2, ROBE, sstep(0.72, 1.1, z)), sy=0.82)
        a.add(v, f, c, 0)
        v, f, c = lathe([(0.2, 0.98), (0.37, 1.0), (0.35, 1.06), (0.18, 1.14)], seg=16, cfn=lambda x, y, z: mix(ROBE, ROBE2, 0.3), sy=0.9)
        a.add(v, f, c, 0)
        v, f, c = lathe([(0.375, 0.995), (0.38, 1.02)], seg=16, cfn=lambda x, y, z: TRIM, sy=0.9, cap_bottom=False, cap_top=False)
        a.add(v, f, c, 1)
        v, f, c = lathe([(0.0, -0.05), (0.045, 0.0), (0.0, 0.05)], seg=6, cfn=lambda x, y, z: GLOW)
        a.add(v, f, c, 2, M=Matrix.Rotation(math.pi / 2, 3, 'X'), off=(0, -0.22, 0.92))
    torso = hpart("Torso", b_torso, TOR, hips, HIP, [M_CLOTH, M_GOLD, M_GLOW])
    def b_head(a):
        v, f, c = lathe(sphere_profile(0.3, 10, z0=1.42), seg=16, cfn=lambda x, y, z: mix(ROBE2, ROBE, sstep(1.15, 1.65, z)), sy=1.08)
        a.add(v, f, c, 0, off=(0, 0.03, 0))
        # pointed hood tip, sweeping back
        v, f, c = tube([(0, 0.06, 1.62), (0, 0.18, 1.8), (0, 0.36, 1.9), (0, 0.5, 1.86)], [0.17, 0.11, 0.05, 0.006], seg=10, cfn=lambda t, p: mix(ROBE, ROBE2, t))
        a.add(v, f, c, 0)
        # dark face opening + glowing eyes
        v, f, c = lathe([(0.0, 0.0), (0.18, 0.0)], seg=16, cfn=lambda x, y, z: hexc('#07050c'), cap_bottom=False, cap_top=False, sy=0.82)
        a.add(v, f, c, 1, M=Matrix.Rotation(-math.pi / 2, 3, 'X'), off=(0, -0.302, 1.39))
        for sx in (-1, 1):
            v, f, c = lathe(sphere_profile(0.028, 4), seg=6, cfn=lambda x, y, z: GLOW)
            a.add(v, f, c, 2, off=(sx * 0.065, -0.312, 1.41))
        v, f, c = lathe([(0.305, 1.25), (0.31, 1.29)], seg=16, cfn=lambda x, y, z: TRIM, sy=1.08, cap_bottom=False, cap_top=False)
        a.add(v, f, c, 3, off=(0, 0.03, 0))
    hpart("Head", b_head, HEAD, torso, TOR, [M_CLOTH, M_CLOTH, M_GLOW, M_GOLD])
    hpart("ArmL", arm_builder(1, ROBE, ROBE, hexc('#d6c6b6'), pauldron=False, flare=True), SHL, torso, TOR, [M_CLOTH, M_CLOTH, M_ARMOR])
    armR = hpart("ArmR", arm_builder(-1, ROBE, ROBE, hexc('#d6c6b6'), pauldron=False, flare=True), (-0.3, 0, 1.02), torso, TOR, [M_CLOTH, M_CLOTH, M_ARMOR])
    def b_staff(a):
        hx, hy, hz = HAND_R
        v, f, c = tube([(hx, hy, 0.06), (hx, hy, 0.9), (hx, hy - 0.01, 1.68)], [0.026, 0.032, 0.03], seg=6, cfn=lambda t, p: mix(hexc('#2e2018'), hexc('#5a4030'), t))
        a.add(v, f, c, 0)
        cz = 1.86
        pts = []
        for i in range(13):
            ang = -math.pi / 2 - 1.15 + (i / 12) * (math.pi * 2 - 2.3)
            pts.append((hx, hy + math.cos(ang) * 0.16, cz + math.sin(ang) * 0.17))
        v, f, c = tube(pts, [0.02] * len(pts), seg=5, cfn=lambda t, p: GOLD)
        a.add(v, f, c, 1)
        v, f, c = lathe(sphere_profile(0.09, 8), seg=10, cfn=lambda x, y, z: GLOW)
        a.add(v, f, c, 2, off=(hx, hy, cz))
    hpart("Weapon", b_staff, HAND_R, armR, (-0.3, 0, 1.02), [M_PLANT, M_GOLD, M_GLOW])
    back_cloth("Back", torso, ROBE2, ROBE, TRIM, width0=0.24, width1=0.36, length=0.7, sway=0.15)

# ---------------------------------------------------------------- Archer (Ranger)
def build_archer(x):
    root = empty("Hero_Archer", C_HERO, (x, 80, 0))
    HOOD, HOOD2 = hexc('#2f6040'), hexc('#1c3a27')
    LEATHER, LEATHER2 = hexc('#7a5434'), hexc('#4e3320')
    PANTS, BOOTS = hexc('#3b3f33'), hexc('#3b2a1e')
    def b_hips(a):
        v, f, c = lathe(sphere_profile(0.23, 6, z0=0.62, squash=0.6), seg=12, cfn=lambda x, y, z: PANTS, sy=0.85)
        a.add(v, f, c, 0)
        v, f, c = lathe([(0.24, 0.63), (0.25, 0.69), (0.23, 0.72)], seg=12, cfn=lambda x, y, z: LEATHER2, sy=0.86)
        a.add(v, f, c, 0)
        for sx in (-1, 1):
            verts = [(sx * 0.04, -0.19, 0.67), (sx * 0.21, -0.16, 0.67), (sx * 0.24, -0.19, 0.38), (sx * 0.06, -0.22, 0.36)]
            a.add(verts, [[0, 1, 2, 3] if sx > 0 else [3, 2, 1, 0]], [HOOD, HOOD, HOOD2, HOOD2], 0)
    hips = hpart("Hips", b_hips, HIP, root, (0, 0, 0), [M_CLOTH])
    for sx, nm in ((1, "LegL"), (-1, "LegR")):
        hpart(nm, leg_builder(sx, PANTS, BOOTS, slim=0.95), (0.13 * sx, 0, 0.58), hips, HIP, [M_CLOTH, M_ARMOR])
    def b_torso(a):
        prof = [(0.2, 0.7), (0.24, 0.84), (0.255, 0.97), (0.22, 1.08), (0.14, 1.15)]
        v, f, c = lathe(prof, seg=14, cfn=lambda x, y, z: mix(LEATHER2, LEATHER, sstep(0.7, 1.05, z)), sy=0.8)
        a.add(v, f, c, 0)
        # diagonal strap
        v, f, c = tube([(0.2, -0.17, 1.06), (0.0, -0.2, 0.9), (-0.2, -0.16, 0.74)], [0.03, 0.032, 0.03], seg=5, cfn=lambda t, p: hexc('#2c1c12'))
        a.add(v, f, c, 0)
        # cloak collar over shoulders
        v, f, c = lathe([(0.19, 1.0), (0.33, 1.02), (0.3, 1.08), (0.16, 1.15)], seg=16, cfn=lambda x, y, z: HOOD, sy=0.9)
        a.add(v, f, c, 1)
        # quiver on the back with arrows
        qa, qb = Vector((0.12, 0.22, 0.72)), Vector((-0.08, 0.26, 1.2))
        v, f, c = tube([qa, (qa + qb) / 2, qb], [0.085, 0.09, 0.09], seg=8, cfn=lambda t, p: mix(LEATHER2, LEATHER, t))
        a.add(v, f, c, 0)
        d = (qb - qa).normalized()
        for k in range(4):
            o = Vector(((k - 1.5) * 0.04, (k % 2) * 0.03, 0))
            s0 = qb + o
            s1 = s0 + d * 0.22
            v, f, c = tube([s0, s1], [0.012, 0.012], seg=4, cfn=lambda t, p: hexc('#c8b08a'))
            a.add(v, f, c, 0)
            side = Vector((0.05, 0, 0))
            verts = [s1 - d * 0.1, s1, s1 + side * 0.6, s1 - d * 0.1 + side]
            a.add(verts, [[0, 1, 2, 3]], [hexc('#b02a3a')] * 4, 1)
    torso = hpart("Torso", b_torso, TOR, hips, HIP, [M_CLOTH, M_CLOTH])
    def b_head(a):
        v, f, c = lathe(sphere_profile(0.25, 8, z0=1.39), seg=14, cfn=lambda x, y, z: SKIN, sy=1.0)
        a.add(v, f, c, 0, off=(0, -0.03, 0))
        for sx in (-1, 1):
            v, f, c = lathe(sphere_profile(0.03, 4), seg=6, cfn=lambda x, y, z: hexc('#1a120c'))
            a.add(v, f, c, 0, off=(sx * 0.085, -0.265, 1.42))
        # hood shell behind/over the face
        hood = sphere_profile(0.31, 10, z0=1.44)
        v, f, c = lathe(hood, seg=16, cfn=lambda x, y, z: mix(HOOD2, HOOD, sstep(1.2, 1.7, z)), sy=1.05)
        # open the front of the hood: pull front verts back so the face shows
        v2 = []
        for p in v:
            q = Vector(p)
            q.y += 0.07
            if q.y < -0.12 and q.z < 1.62 and q.z > 1.18:
                q.y = -0.12 + (q.y + 0.12) * 0.15
            v2.append(q)
        a.add(v2, f, c, 1)
        v, f, c = tube([(0, 0.2, 1.6), (0, 0.36, 1.66), (0, 0.46, 1.6)], [0.13, 0.07, 0.008], seg=8, cfn=lambda t, p: HOOD2)
        a.add(v, f, c, 1)
    hpart("Head", b_head, HEAD, torso, TOR, [M_PLANT, M_CLOTH])
    armL = hpart("ArmL", arm_builder(1, HOOD, HOOD2, SKIN, pauldron=False, bracer=LEATHER), SHL, torso, TOR, [M_CLOTH, M_CLOTH, M_ARMOR])
    hpart("ArmR", arm_builder(-1, HOOD, HOOD2, SKIN, pauldron=False, bracer=LEATHER), (-0.3, 0, 1.02), torso, TOR, [M_CLOTH, M_CLOTH, M_ARMOR])
    def b_bow(a):
        hx, hy, hz = HAND_L
        pts = []
        for i in range(15):
            t = i / 14
            ang = (t - 0.5) * 2.2
            pts.append((hx + 0.02, hy - 0.08 - math.cos(ang) * 0.16 + 0.1, hz + math.sin(ang) * 0.74))
        rad = [0.018 + 0.016 * math.sin(math.pi * (i / 14)) for i in range(15)]
        v, f, c = tube(pts, rad, seg=6, cfn=lambda t, p: mix(hexc('#5a3a22'), hexc('#9a6a3e'), math.sin(math.pi * t)))
        a.add(v, f, c, 0)
        v, f, c = tube([pts[0], pts[-1]], [0.006, 0.006], seg=4, cfn=lambda t, p: hexc('#e8e0cc'))
        a.add(v, f, c, 1)
        v, f, c = tube([(hx + 0.02, hy - 0.06, hz - 0.08), (hx + 0.02, hy - 0.06, hz + 0.08)], [0.03, 0.03], seg=6, cfn=lambda t, p: hexc('#2c1c12'))
        a.add(v, f, c, 0)
    hpart("Weapon", b_bow, HAND_L, armL, SHL, [M_PLANT, M_CLOTH])
    back_cloth("Back", torso, HOOD2, HOOD, None, width0=0.22, width1=0.38, length=0.82, sway=0.2)

# ---------------------------------------------------------------- Ninja (Shade)
def build_ninja(x):
    root = empty("Hero_Ninja", C_HERO, (x, 80, 0))
    DARK, DARK2 = hexc('#2a2a36'), hexc('#16161e')
    RED, RED2 = hexc('#d02e40'), hexc('#7e1726')
    WRAP = hexc('#4a4a58')
    STEEL = hexc('#b8c2d2')
    def b_hips(a):
        v, f, c = lathe(sphere_profile(0.21, 6, z0=0.62, squash=0.6), seg=12, cfn=lambda x, y, z: DARK, sy=0.85)
        a.add(v, f, c, 0)
        v, f, c = lathe([(0.22, 0.64), (0.23, 0.7), (0.21, 0.74)], seg=12, cfn=lambda x, y, z: RED, sy=0.86)
        a.add(v, f, c, 0)
        for k in (-1, 1):
            v, f, c = tube([(0.12 * k, -0.17, 0.66), (0.16 * k, -0.2, 0.52), (0.15 * k, -0.18, 0.4)], [0.035, 0.03, 0.01], seg=4, cfn=lambda t, p: mix(RED, RED2, t))
            a.add(v, f, c, 0)
    hips = hpart("Hips", b_hips, HIP, root, (0, 0, 0), [M_CLOTH])
    for sx, nm in ((1, "LegL"), (-1, "LegR")):
        hpart(nm, leg_builder(sx, DARK, WRAP, slim=0.88), (0.12 * sx, 0, 0.58), hips, HIP, [M_CLOTH, M_ARMOR])
    def b_torso(a):
        prof = [(0.19, 0.7), (0.22, 0.84), (0.235, 0.97), (0.2, 1.08), (0.13, 1.15)]
        v, f, c = lathe(prof, seg=14, cfn=lambda x, y, z: mix(DARK2, DARK, sstep(0.7, 1.1, z)), sy=0.8)
        a.add(v, f, c, 0)
        for k in (-1, 1):
            v, f, c = tube([(0.2 * k, -0.15, 1.05), (0.0, -0.19, 0.88), (-0.18 * k, -0.15, 0.74)], [0.022, 0.024, 0.022], seg=4, cfn=lambda t, p: WRAP)
            a.add(v, f, c, 0)
        v, f, c = lathe([(0.15, 1.08), (0.2, 1.11), (0.19, 1.17), (0.13, 1.19)], seg=14, cfn=lambda x, y, z: RED, sy=0.9)
        a.add(v, f, c, 0)
    torso = hpart("Torso", b_torso, TOR, hips, HIP, [M_CLOTH])
    def b_head(a):
        v, f, c = lathe(sphere_profile(0.27, 10, z0=1.41), seg=16, cfn=lambda x, y, z: mix(DARK2, DARK, sstep(1.2, 1.65, z)), sy=1.04)
        a.add(v, f, c, 0)
        # eye slit band (skin) with dark eyes
        verts, faces, cols = [], [], []
        S = 8
        for i in range(S + 1):
            ang = -math.pi / 2 + (i / S - 0.5) * 1.3
            for zz in (1.395, 1.455):
                verts.append((math.cos(ang) * 0.276, math.sin(ang) * 0.287, zz))
                cols.append(SKIN)
        for i in range(S):
            faces.append([i * 2, i * 2 + 2, i * 2 + 3, i * 2 + 1])
        a.add(verts, faces, cols, 1)
        for sx in (-1, 1):
            v, f, c = lathe(sphere_profile(0.022, 4), seg=6, cfn=lambda x, y, z: hexc('#0c0c12'))
            a.add(v, f, c, 1, off=(sx * 0.07, -0.29, 1.425))
        # red headband + trailing tails
        v, f, c = lathe([(0.272, 1.48), (0.278, 1.53)], seg=16, cfn=lambda x, y, z: RED, sy=1.05, cap_bottom=False, cap_top=False)
        a.add(v, f, c, 2)
        for k in (-1, 1):
            pts = [(0.03 * k, 0.27, 1.5), (0.1 * k, 0.42, 1.44), (0.13 * k, 0.6, 1.36), (0.16 * k, 0.76, 1.3)]
            v, f, c = tube(pts, [0.03, 0.026, 0.02, 0.008], seg=4, cfn=lambda t, p: mix(RED, RED2, t))
            a.add(v, f, c, 2)
    hpart("Head", b_head, HEAD, torso, TOR, [M_CLOTH, M_PLANT, M_CLOTH])
    hpart("ArmL", arm_builder(1, DARK, DARK, DARK2, pauldron=False, bracer=WRAP), SHL, torso, TOR, [M_CLOTH, M_CLOTH, M_ARMOR])
    armR = hpart("ArmR", arm_builder(-1, DARK, DARK, DARK2, pauldron=False, bracer=WRAP), (-0.3, 0, 1.02), torso, TOR, [M_CLOTH, M_CLOTH, M_ARMOR])
    def b_star(a):
        hx, hy, hz = HAND_R
        verts, cols = [], []
        for i in range(8):
            ang = i / 8 * math.tau
            r = 0.17 if i % 2 == 0 else 0.05
            verts.append((hx + math.cos(ang) * r, hy - 0.1 + math.sin(ang) * r, hz + 0.0))
            cols.append(STEEL)
        verts.append((hx, hy - 0.1, hz + 0.02)); cols.append(mul(STEEL, 0.6))
        verts.append((hx, hy - 0.1, hz - 0.02)); cols.append(mul(STEEL, 0.6))
        faces = [[8, i, (i + 1) % 8] for i in range(8)] + [[9, (i + 1) % 8, i] for i in range(8)]
        a.add(verts, faces, cols, 0)
    hpart("Weapon", b_star, HAND_R, armR, (-0.3, 0, 1.02), [M_IRON])
    back_cloth("Back", torso, RED2, RED, None, width0=0.09, length=1.05, sway=0.35, narrow=True)

build_warrior(0)
build_mage(4)
build_archer(8)
build_ninja(12)

# ================================================================= PROJECTILES + PICKUPS
C_PROJ = new_coll("EXP_proj")
_qx = [0.0]
def proj_root(name):
    _qx[0] += 3.0
    return empty(name, C_PROJ, (_qx[0], 160, 0))

# arrow (points -Y in Blender = forward in three.js)
r = proj_root("Arrow")
a = Acc()
v, f, c = tube([(0, 0.45, 0), (0, -0.38, 0)], [0.018, 0.018], seg=5, cfn=lambda t, p: hexc('#8a6a44'))
a.add(v, f, c, 0)
v, f, c = lathe([(0.045, 0.0), (0.0, 0.16)], seg=4, cfn=lambda x, y, z: hexc('#c8d0dc'))
a.add(v, f, c, 1, M=Matrix.Rotation(math.pi / 2, 3, 'X'), off=(0, -0.38, 0))
for k in range(3):
    ang = k / 3 * math.tau
    d = Vector((math.cos(ang), 0, math.sin(ang)))
    verts = [Vector((0, 0.44, 0)), Vector((0, 0.28, 0)), Vector((0, 0.3, 0)) + d * 0.07, Vector((0, 0.46, 0)) + d * 0.06]
    a.add(verts, [[0, 1, 2, 3]], [hexc('#d23a48'), hexc('#d23a48'), hexc('#f0e6d8'), hexc('#f0e6d8')], 2)
make_obj("Arrow_Mesh", a, [M_PLANT, M_IRON, M_CLOTH], C_PROJ, parent=r)

# shuriken (flat in the ground plane)
r = proj_root("Shuriken")
a = Acc()
verts, cols = [], []
for i in range(8):
    ang = i / 8 * math.tau
    rr = 0.3 if i % 2 == 0 else 0.085
    verts.append((math.cos(ang) * rr, math.sin(ang) * rr, 0.0))
    cols.append(hexc('#c9d3e2') if i % 2 == 0 else hexc('#7d8798'))
verts.append((0, 0, 0.035)); cols.append(hexc('#5a6372'))
verts.append((0, 0, -0.035)); cols.append(hexc('#5a6372'))
faces = [[8, i, (i + 1) % 8] for i in range(8)] + [[9, (i + 1) % 8, i] for i in range(8)]
a.add(verts, faces, cols, 0)
make_obj("Shuriken_Mesh", a, [M_IRON], C_PROJ, parent=r)

# kunai
r = proj_root("Kunai")
a = Acc()
verts, faces, cols = [], [], []
stations = [(0.0, 0.05), (0.08, 0.075), (0.3, 0.05), (0.42, 0.0)]
for (t, w) in stations:
    y = -t
    for (dx, dz) in ((-w, 0.0), (0.0, 0.015), (w, 0.0), (0.0, -0.015)):
        verts.append((dx, y, dz))
        cols.append(hexc('#d7dde8'))
for i in range(len(stations) - 1):
    for j in range(4):
        j1 = (j + 1) % 4
        faces.append([i * 4 + j, i * 4 + j1, (i + 1) * 4 + j1, (i + 1) * 4 + j])
a.add(verts, faces, cols, 0)
v, f, c = tube([(0, 0.0, 0), (0, 0.2, 0)], [0.022, 0.02], seg=5, cfn=lambda t, p: hexc('#2a2a36'))
a.add(v, f, c, 1)
ring = [(math.cos(i / 10 * math.tau) * 0.045, 0.25 + math.sin(i / 10 * math.tau) * 0.045, 0) for i in range(11)]
v, f, c = tube(ring, [0.01] * 11, seg=4, cfn=lambda t, p: hexc('#9aa4b4'))
a.add(v, f, c, 0)
make_obj("Kunai_Mesh", a, [M_IRON, M_CLOTH], C_PROJ, parent=r)

# bomb
r = proj_root("Bomb")
a = Acc()
v, f, c = lathe(sphere_profile(0.22, 8, z0=0.0), seg=12, cfn=lambda x, y, z: mix(hexc('#1c1c24'), hexc('#3a3a46'), sstep(-0.2, 0.2, z)))
a.add(v, f, c, 0)
v, f, c = lathe([(0.225, -0.03), (0.23, 0.03)], seg=12, cfn=lambda x, y, z: hexc('#8a6a3a'), cap_bottom=False, cap_top=False)
a.add(v, f, c, 0)
v, f, c = tube([(0, 0, 0.2), (0.03, 0, 0.3), (0.07, 0.02, 0.36)], [0.02, 0.016, 0.014], seg=4, cfn=lambda t, p: hexc('#c8b08a'))
a.add(v, f, c, 0)
v, f, c = lathe(sphere_profile(0.035, 4), seg=6, cfn=lambda x, y, z: hexc('#ff9a3a'))
a.add(v, f, c, 1, off=(0.075, 0.02, 0.37))
make_obj("Bomb_Mesh", a, [M_IRON, M_EMBER], C_PROJ, parent=r)

# treasure chest (lid is a separate part so it can open)
chest = proj_root("Chest")
WOOD, WOOD2 = hexc('#4a3424'), hexc('#2a1c14')
a = Acc()
def box(acc, cx, cy, cz, sx, sy, sz, col, mi=0):
    vs = [(cx + dx * sx, cy + dy * sy, cz + dz * sz) for dz in (-1, 1) for dy in (-1, 1) for dx in (-1, 1)]
    fs = [[0, 2, 3, 1], [4, 5, 7, 6], [0, 1, 5, 4], [2, 6, 7, 3], [0, 4, 6, 2], [1, 3, 7, 5]]
    acc.add(vs, fs, [col] * 8, mi)
box(a, 0, 0, 0.22, 0.5, 0.34, 0.22, WOOD)
for sx in (-1, 1):
    box(a, sx * 0.47, 0, 0.22, 0.04, 0.36, 0.23, GOLD, 1)
box(a, 0, -0.345, 0.25, 0.08, 0.02, 0.09, GOLD, 1)
box(a, 0, 0, 0.445, 0.5, 0.34, 0.012, hexc('#6ff7e6'), 2)
make_obj("Chest_Body", a, [M_PLANT, M_GOLD, M_GLOW], C_PROJ, parent=chest, smooth=False)
lid = Acc()
prof_pts = []
for i in range(9):
    ang = math.pi * i / 8
    prof_pts.append((math.cos(ang) * 0.34, math.sin(ang) * 0.2))
verts, faces, cols = [], [], []
for side in (-0.5, 0.5):
    for (py, pz) in prof_pts:
        verts.append((side, py, 0.45 + pz))
        cols.append(mix(WOOD, hexc('#6a4a30'), pz / 0.2))
n = len(prof_pts)
for i in range(n - 1):
    faces.append([i, i + 1, n + i + 1, n + i])
faces.append(list(range(n))[::-1])
faces.append(list(range(n, 2 * n)))
lid.add(verts, faces, cols, 0)
for sx in (-1, 1):
    pts = [(sx * 0.47, py, 0.45 + pz) for (py, pz) in prof_pts]
    v, f, c = tube(pts, [0.035] * len(pts), seg=4, cfn=lambda t, p: GOLD)
    lid.add(v, f, c, 1)
make_obj("Lid", lid, [M_PLANT, M_GOLD], C_PROJ, parent=chest, pivot=(0, 0.34, 0.45), parent_pivot=(0, 0, 0), smooth=False)

# sunfruit (heal) and ember coin
r = proj_root("Fruit")
a = Acc()
v, f, c = lathe([(0.0, -0.16), (0.12, -0.12), (0.16, 0.0), (0.12, 0.12), (0.03, 0.17), (0.0, 0.17)], seg=10, cfn=lambda x, y, z: mix(hexc('#ff8a2a'), hexc('#ffd27a'), sstep(-0.16, 0.17, z)))
a.add(v, f, c, 0)
leaf = [Vector((0, 0, 0.17)), Vector((0.12, 0.02, 0.24)), Vector((0.2, 0.0, 0.2)), Vector((0.08, -0.02, 0.17))]
a.add(leaf, [[0, 1, 2, 3]], [hexc('#2f8a4a')] * 4, 1)
make_obj("Fruit_Mesh", a, [M_GLOW, M_LEAF], C_PROJ, parent=r)

r = proj_root("Coin")
a = Acc()
v, f, c = lathe([(0.0, -0.03), (0.13, -0.03), (0.13, 0.03), (0.0, 0.03)], seg=6, cfn=lambda x, y, z: hexc('#f0b84a'))
a.add(v, f, c, 0, M=Matrix.Rotation(math.pi / 2, 3, 'X'))
make_obj("Coin_Mesh", a, [M_GOLD], C_PROJ, parent=r, smooth=False)

# ================================================================= MONSTERS
C_MON = new_coll("EXP_monsters")
PL0, PL1, PL2 = hexc('#2a1d38'), hexc('#45305c'), hexc('#5e4a74')
PINK = hexc('#ff3d8b')
HOTP = hexc('#ff63c8')
VIOL0, VIOL1 = hexc('#5b2fb0'), hexc('#e1b4ff')

def mpart(name, builder, pivot, parent, parent_pivot, mats, smooth=True):
    acc = Acc()
    builder(acc)
    return make_obj(name, acc, mats, C_MON, smooth=smooth, parent=parent, pivot=pivot, parent_pivot=parent_pivot)

# --- Mite: small fast swarmer
mite = empty("Mite", C_MON, (0, 120, 0))
MB = (0, 0, 0.36)
def b_mite(a):
    def cf(x, y, z):
        return mix(PL2, PL0, sstep(0.2, 0.62, z))
    v, f, c = lathe(sphere_profile(0.34, 8, z0=0.4, squash=0.62), seg=14, cfn=cf, sx=0.95, sy=1.22)
    a.add(v, f, c, 0)
    v, f, c = lathe(sphere_profile(0.19, 7, z0=0.0, squash=0.85), seg=12, cfn=lambda x, y, z: mix(PL1, PL0, 0.5))
    a.add(v, f, c, 0, off=(0, -0.42, 0.37))
    for sx in (-1, 1):
        v, f, c = lathe(sphere_profile(0.055, 5), seg=8, cfn=lambda x, y, z: PINK)
        a.add(v, f, c, 2, off=(sx * 0.085, -0.56, 0.42))
        v, f, c = tube([(sx * 0.08, -0.55, 0.3), (sx * 0.12, -0.7, 0.28), (sx * 0.05, -0.8, 0.26)], [0.04, 0.03, 0.008], seg=5, cfn=lambda t, p: mix(PL1, hexc('#d7c3e6'), t))
        a.add(v, f, c, 0)
    for k in range(5):
        t = k / 4
        y = -0.2 + 0.5 * t
        z = 0.58 - 0.12 * (t - 0.4) ** 2
        v, f, c = lathe([(0.07, 0.0), (0.05, 0.12), (0.0, 0.26 - 0.06 * abs(t - 0.4))], seg=5,
                        cfn=lambda X, Y, Z: mix(PL0, HOTP, sstep(0.05, 0.24, Z)))
        a.add(v, f, c, 1, M=Matrix.Rotation(0.5 * (t - 0.3), 3, 'X'), off=(0, y, z - 0.04))
mpart("Body", b_mite, MB, mite, (0, 0, 0), [M_CHITIN, M_GLOW, M_EYE])
for nm, sx, sy in (("LegFL", 1, -1), ("LegFR", -1, -1), ("LegBL", 1, 1), ("LegBR", -1, 1)):
    hip = (0.2 * sx, 0.14 * sy, 0.34)
    def b(a, sx=sx, sy=sy, hip=hip):
        pts = [hip, (0.46 * sx, 0.22 * sy, 0.56), (0.62 * sx, 0.3 * sy, 0.0)]
        v, f, c = tube(pts, [0.05, 0.04, 0.012], seg=5, cfn=lambda t, p: mix(PL0, PL2, t))
        a.add(v, f, c, 0)
    mpart(nm, b, hip, mite, (0, 0, 0), [M_CHITIN])

# --- Ravager: hunched crystal-infested brute
rav = empty("Ravager", C_MON, (6, 120, 0))
RH = (0, 0.05, 0.86)
def b_rhips(a):
    v, f, c = lathe(sphere_profile(0.3, 6, z0=0.88, squash=0.7), seg=12, cfn=lambda x, y, z: PL0, sx=1.1)
    a.add(v, f, c, 0)
rhips = mpart("Hips", b_rhips, RH, rav, (0, 0, 0), [M_CHITIN])
for nm, sx in (("LegL", 1), ("LegR", -1)):
    hp = (0.24 * sx, 0.05, 0.82)
    def b(a, sx=sx):
        pts = [(0.24 * sx, 0.05, 0.84), (0.3 * sx, -0.18, 0.5), (0.27 * sx, 0.14, 0.2), (0.27 * sx, -0.08, 0.04)]
        v, f, c = tube(pts, [0.15, 0.12, 0.08, 0.07], seg=7, cfn=lambda t, p: mix(PL1, PL0, t))
        a.add(v, f, c, 0)
        for k in (-1, 0, 1):
            v, f, c = tube([(0.27 * sx + k * 0.06, -0.08, 0.05), (0.27 * sx + k * 0.08, -0.26, 0.02)], [0.04, 0.006], seg=4, cfn=lambda t, p: mix(PL2, hexc('#d7c3e6'), t))
            a.add(v, f, c, 0)
    mpart(nm, b, hp, rhips, RH, [M_CHITIN])
RT = (0, 0.05, 0.95)
def b_rtorso(a):
    def cf(x, y, z):
        return mix(PL0, PL1, sstep(1.0, 1.7, z))
    v, f, c = lathe(sphere_profile(0.52, 10, z0=0.0, squash=0.82), seg=16, cfn=lambda x, y, z: cf(x, y, z + 1.35), sx=1.12)
    a.add(v, f, c, 0, M=Matrix.Rotation(0.45, 3, 'X'), off=(0, -0.12, 1.32))
    # back plates
    for k in range(4):
        v, f, c = lathe(sphere_profile(0.22 - k * 0.03, 6, squash=0.35), seg=10, cfn=lambda x, y, z: PL2)
        a.add(v, f, c, 0, M=Matrix.Rotation(-0.8 + k * 0.25, 3, 'X'), off=(0, 0.18 + k * 0.05, 1.68 - k * 0.2))
    crystal_cluster(a, (0.18, 0.15, 1.65), (0.4, 0.5, 1.0), 91, count=4, length=(0.7, 1.2), radius=(0.09, 0.16), c_base=VIOL0, c_tip=VIOL1, mi=1)
    crystal_cluster(a, (-0.22, 0.1, 1.55), (-0.5, 0.4, 0.9), 92, count=3, length=(0.5, 0.9), radius=(0.08, 0.14), c_base=VIOL0, c_tip=VIOL1, mi=1)
rtor = mpart("Torso", b_rtorso, RT, rhips, RH, [M_CHITIN, M_CRYSTAL])
RHD = (0, -0.5, 1.5)
def b_rhead(a):
    v, f, c = lathe(sphere_profile(0.2, 7, squash=0.8), seg=12, cfn=lambda x, y, z: PL1, sy=1.35)
    a.add(v, f, c, 0, off=(0, -0.66, 1.48))
    for sx in (-1, 1):
        verts = [(sx * 0.07, -0.88, 1.52), (sx * 0.16, -0.8, 1.55), (sx * 0.15, -0.79, 1.5), (sx * 0.06, -0.87, 1.48)]
        a.add(verts, [[0, 1, 2, 3] if sx < 0 else [3, 2, 1, 0]], [PINK] * 4, 1)
        v, f, c = tube([(sx * 0.12, -0.62, 1.6), (sx * 0.28, -0.5, 1.82), (sx * 0.3, -0.3, 1.95)], [0.06, 0.04, 0.006], seg=5,
                       cfn=lambda t, p: mix(PL1, HOTP, t ** 2))
        a.add(v, f, c, 0)
    v, f, c = tube([(0, -0.72, 1.38), (0, -0.88, 1.33), (0, -0.95, 1.36)], [0.09, 0.07, 0.03], seg=6, cfn=lambda t, p: PL0)
    a.add(v, f, c, 0)
mpart("Head", b_rhead, RHD, rtor, RT, [M_CHITIN, M_EYE])
for nm, sx in (("ArmL", 1), ("ArmR", -1)):
    sh = (0.55 * sx, -0.15, 1.5)
    def b(a, sx=sx):
        pts = [(0.55 * sx, -0.15, 1.5), (0.72 * sx, -0.25, 1.05), (0.7 * sx, -0.5, 0.62), (0.66 * sx, -0.62, 0.36)]
        v, f, c = tube(pts, [0.16, 0.12, 0.1, 0.12], seg=7, cfn=lambda t, p: mix(PL1, PL0, t))
        a.add(v, f, c, 0)
        for k in (-1, 0, 1):
            base = Vector((0.66 * sx + k * 0.07, -0.62, 0.34))
            v, f, c = tube([base, base + Vector((k * 0.05, -0.2, -0.12)), base + Vector((k * 0.06, -0.3, -0.3))], [0.045, 0.03, 0.004], seg=4,
                           cfn=lambda t, p: mix(hexc('#cdb9df'), HOTP, t ** 3))
            a.add(v, f, c, 0)
    mpart(nm, b, sh, rtor, RT, [M_CHITIN])

# --- Colossus: slow stone golem with a magenta core
col_root = empty("Colossus", C_MON, (14, 120, 0))
ST0, ST1 = hexc('#2b2836'), hexc('#5a5470')
def stone_chunk(a, center, radius, sq, seed, mi=0, M=None):
    v, f, c = rock(seed, radius=radius, sub=1, rough=0.22, squash=sq, flat_bottom=-1.5,
                   c_top=hexc('#3f5a4a'), c_side=ST1, c_low=ST0, moss=0.7)
    a.add(v, f, c, mi, M=M, off=center)
CB = (0, 0, 1.25)
def b_cbody(a):
    stone_chunk(a, (0, 0, 1.75), 1.0, (1.15, 0.85, 0.95), 3.3)
    stone_chunk(a, (0, 0.1, 1.05), 0.7, (1.0, 0.8, 0.7), 3.9)
    stone_chunk(a, (0.75, 0.05, 2.35), 0.5, (1.0, 1.0, 0.8), 4.4)
    stone_chunk(a, (-0.75, 0.05, 2.35), 0.5, (1.0, 1.0, 0.8), 4.9)
    v, f, c = lathe([(0.0, -0.32), (0.26, 0.0), (0.0, 0.32)], seg=6, cfn=lambda x, y, z: HOTP)
    a.add(v, f, c, 1, M=Matrix.Rotation(math.pi / 2, 3, 'X'), off=(0, -0.83, 1.8))
    crystal_cluster(a, (0.65, 0.25, 2.65), (0.3, 0.2, 1.0), 95, count=4, length=(0.6, 1.1), radius=(0.1, 0.18), c_base=VIOL0, c_tip=VIOL1, mi=2)
    crystal_cluster(a, (-0.6, 0.3, 2.6), (-0.3, 0.3, 1.0), 96, count=3, length=(0.5, 0.9), radius=(0.1, 0.16), c_base=VIOL0, c_tip=VIOL1, mi=2)
cbody = mpart("Body", b_cbody, CB, col_root, (0, 0, 0), [M_STONE, M_EYE, M_CRYSTAL], smooth=False)
CHD = (0, -0.1, 2.6)
def b_chead(a):
    stone_chunk(a, (0, -0.25, 2.85), 0.4, (1.1, 1.0, 0.85), 5.5)
    for sx in (-1, 1):
        v, f, c = lathe(sphere_profile(0.07, 4, squash=0.5), seg=6, cfn=lambda x, y, z: PINK)
        a.add(v, f, c, 1, off=(sx * 0.15, -0.6, 2.88))
mpart("Head", b_chead, CHD, cbody, CB, [M_STONE, M_EYE], smooth=False)
for nm, sx in (("ArmL", 1), ("ArmR", -1)):
    sh = (1.05 * sx, 0.0, 2.2)
    def b(a, sx=sx):
        stone_chunk(a, (1.2 * sx, 0.0, 1.85), 0.42, (0.8, 0.8, 1.2), 6.1 + sx)
        stone_chunk(a, (1.3 * sx, -0.15, 1.2), 0.38, (0.8, 0.8, 1.1), 6.6 + sx)
        stone_chunk(a, (1.3 * sx, -0.3, 0.6), 0.55, (1.0, 1.0, 0.9), 7.2 + sx)
    mpart(nm, b, sh, cbody, CB, [M_STONE], smooth=False)
for nm, sx in (("LegL", 1), ("LegR", -1)):
    hp = (0.5 * sx, 0.05, 0.85)
    def b(a, sx=sx):
        stone_chunk(a, (0.5 * sx, 0.05, 0.55), 0.42, (0.9, 0.9, 1.1), 8.1 + sx)
        stone_chunk(a, (0.52 * sx, -0.05, 0.16), 0.36, (1.1, 1.3, 0.6), 8.6 + sx)
    mpart(nm, b, hp, col_root, (0, 0, 0), [M_STONE], smooth=False)


# --- Wisp: floating jelly that spits slow orbs
wisp = empty("Wisp", C_MON, (20, 120, 0))
JEL0, JEL1 = hexc('#2a1a44'), hexc('#5b3a8a')
def b_wisp(a):
    prof = [(0.6, 1.3), (0.6, 1.36), (0.52, 1.55), (0.36, 1.72), (0.16, 1.82), (0.0, 1.85)]
    v, f, c = lathe(prof, seg=16, cfn=lambda x, y, z: mix(JEL0, JEL1, sstep(1.3, 1.8, z)), cap_bottom=False)
    a.add(v, f, c, 0)
    v, f, c = lathe([(0.0, 1.38), (0.5, 1.33)], seg=16, cfn=lambda x, y, z: hexc('#c04aa8'), cap_bottom=False, cap_top=False)
    a.add(v, f, c, 1)
    rnd = random.Random(5)
    for k in range(9):
        ang = rnd.uniform(0, 6.28)
        rr = rnd.uniform(0.15, 0.48)
        zz = 1.36 + (1 - (rr / 0.6) ** 2) * 0.45
        v, f, c = lathe(sphere_profile(rnd.uniform(0.03, 0.06), 4, squash=0.6), seg=6, cfn=lambda x, y, z: hexc('#ff7ad0'))
        a.add(v, f, c, 1, off=(math.cos(ang) * rr, math.sin(ang) * rr, zz))
    v, f, c = lathe(sphere_profile(0.16, 6, z0=1.3), seg=10, cfn=lambda x, y, z: PINK)
    a.add(v, f, c, 2)
mpart("Body", b_wisp, (0, 0, 1.45), wisp, (0, 0, 0), [M_CHITIN, M_GLOW, M_EYE])
def b_tent(a):
    rnd = random.Random(9)
    for k in range(8):
        ang = k / 8 * math.tau + rnd.uniform(-0.2, 0.2)
        L = rnd.uniform(0.9, 1.25)
        pts = []
        for i in range(7):
            t = i / 6
            pts.append((math.cos(ang) * (0.42 - 0.15 * t) + math.sin(t * 4 + k) * 0.06, math.sin(ang) * (0.42 - 0.15 * t) + math.cos(t * 3 + k) * 0.06, 1.32 - L * t))
        v, f, c = tube(pts, [0.05 - 0.04 * (i / 6) for i in range(7)], seg=5, cfn=lambda t, p: mix(JEL1, hexc('#ff6ac8'), t ** 2))
        a.add(v, f, c, 0)
mpart("Tentacles", b_tent, (0, 0, 1.32), wisp, (0, 0, 0), [M_GLOW])

# ================================================================= EXPORT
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
    return os.path.getsize(path)

sizes = {}
for coll, fn in ((C_ISLAND, "island.glb"), (C_ISLETS, "islets.glb"), (C_PROPS, "props.glb"), (C_HERO, "hero.glb"), (C_MON, "monsters.glb"), (C_PROJ, "proj.glb")):
    sizes[fn] = export(coll, fn)

deselect_all()
blend_path = os.path.join(PROJECT, "blender", "driftfall_assets.blend")
bpy.ops.wm.save_as_mainfile(filepath=blend_path, copy=True)
result = {"sizes": sizes, "objects": len(bpy.data.objects), "blend": blend_path}
