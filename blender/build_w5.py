# Driftfall world 5: Tidebreak Atoll (beach, coral and tide pools).
# Props, four monsters and two bosses -> assets/models/w5.glb
#   cd /home/claude/wt/w5 && DRIFTFALL_DIR=/home/claude/wt/w5 python3 -c "import bpy; exec(open('blender/build_w5.py').read())"
#
# Conventions match build_worlds.py: Z-up, characters face -Y, vertex colours, DF_* materials,
# multi-part monsters split at their joints (object origin = pivot) for procedural animation.
# Every top-level object is named W5_Xxx.

import os
_DIR = os.environ.get("DRIFTFALL_DIR", "/Users/halilcelik/Documents/Driftfall")
exec(open(os.path.join(_DIR, "blender", "lib_build.py")).read(), globals())

import random

class Acc2(Acc):
    """Acc that remembers which faces are smooth-shaded (tubes, balls) and which stay faceted."""
    def __init__(self):
        Acc.__init__(self)
        self.sm = []
    def add(self, verts, faces, cols, mi=0, M=None, off=None, sm=False):
        Acc.add(self, verts, faces, cols, mi, M, off)
        self.sm.extend([bool(sm)] * len(faces))
        return self

def make_obj2(name, acc, mats, coll, parent=None, pivot=(0, 0, 0), parent_pivot=(0, 0, 0)):
    ob = make_obj(name, acc, mats, coll, smooth=False, parent=parent, pivot=pivot, parent_pivot=parent_pivot)
    ob.data.polygons.foreach_set("use_smooth", acc.sm)
    ob.data.update()
    return ob

def part(coll, name, builder, pivot, parent, parent_pivot, mats, smooth=True):
    acc = Acc2()
    builder(acc)
    return make_obj2(name, acc, mats, coll, parent=parent, pivot=pivot, parent_pivot=parent_pivot)

def faceted(acc, profile, seg, cfn, mi=0, M=None, off=None, sx=1.0, sy=1.0, phase=0.0, sm=False):
    v, f, c = lathe(profile, seg=seg, cfn=cfn, sx=sx, sy=sy, phase=phase)
    acc.add(v, f, c, mi, M=M, off=off, sm=sm)

def ball(acc, r, center, col, mi=0, steps=6, seg=10, squash=1.0, sx=1.0, sy=1.0, M=None):
    v, f, c = lathe(sphere_profile(r, steps, squash=squash), seg=seg, cfn=lambda x, y, z: col, sx=sx, sy=sy)
    acc.add(v, f, c, mi, off=center, M=M, sm=True)

def gball(acc, r, center, cfn, mi=0, steps=6, seg=10, squash=1.0, sx=1.0, sy=1.0, M=None, sm=True):
    v, f, c = lathe(sphere_profile(r, steps, squash=squash), seg=seg, cfn=cfn, sx=sx, sy=sy)
    acc.add(v, f, c, mi, off=center, M=M, sm=sm)

def limb(acc, pts, radii, c0, c1, mi=0, seg=6, cap=True):
    v, f, c = tube(pts, radii, seg=seg, cfn=lambda t, p: mix(c0, c1, t), cap=cap)
    acc.add(v, f, c, mi, sm=True)

def spike(acc, base, direction, length, radius, c0, c1, mi=1, seg=5):
    v, f, c = crystal(length, radius, c0, c1, seg=seg)
    acc.add(v, f, c, mi, M=rot_to(direction), off=base)

def fib(n, rnd=None):
    out = []
    ga = math.pi * (3 - math.sqrt(5))
    for i in range(n):
        z = 1 - 2 * (i + 0.5) / n
        r = math.sqrt(max(0.0, 1 - z * z))
        a = ga * i
        out.append(Vector((math.cos(a) * r, math.sin(a) * r, z)))
    return out

def web(acc, origin, tips, cols, mi=0, flip=False):
    """a membrane fanning from origin over consecutive tips"""
    vv = [Vector(origin)] + [Vector(t) for t in tips]
    cc = [cols[0]] + list(cols[1:])
    faces = []
    for i in range(1, len(vv) - 1):
        faces.append([0, i + 1, i] if flip else [0, i, i + 1])
    acc.add(vv, faces, cc, mi)

# ---------------------------------------------------------------- palette
NAVY0, NAVY1, NAVY2 = hexc('#09131f'), hexc('#12304a'), hexc('#2a5d7c')
TEAL0, TEAL1 = hexc('#0f4a5a'), hexc('#2b9aa8')
AQ0, AQ1, AQ2 = hexc('#0b7f9c'), hexc('#3fe6ff'), hexc('#c4fcff')
COR0, COR1, COR2 = hexc('#9a2450'), hexc('#ff5f86'), hexc('#ffa27c')
ORG = hexc('#ff8c3c')
PRL, CRM = hexc('#d8b8f0'), hexc('#efdcc4')
SAND0, SAND1 = hexc('#7a6a4c'), hexc('#b8a47a')
RK0, RK1, RK2 = hexc('#2c3138'), hexc('#4a525c'), hexc('#6c7680')
ALG = hexc('#2a8a74')
VIO0, VIO1 = hexc('#3b1c5e'), hexc('#a258d8')
KEL0, KEL1 = hexc('#0f4a40'), hexc('#38d8a8')
EYE = hexc('#0e90ad')     # eyes glow a lot already: keep the base colour dark so they stay cyan, not white

clear_coll("EXP_w5")
C5 = new_coll("EXP_w5")
_x = [0.0]
def root5(name):
    _x[0] += 8.0
    return empty(name, C5, (_x[0], 260, 0))

# =====================================================================================
#  PROPS
# =====================================================================================
def sand_mound(a, radius, seed, mi=0, h=0.3):
    v, f, c = rock(seed, radius=radius, sub=1, rough=0.12, squash=(1.2, 1.2, h / radius * 0.8), flat_bottom=-0.25,
                   c_top=SAND1, c_side=SAND0, c_low=SAND0, moss=0.0)
    a.add(v, f, c, mi)

# ---------------- branching coral tree (tall)
def coral_branch(a, base, dirv, length, rad, depth, rnd, c0, c1, tipcol):
    d = Vector(dirv).normalized()
    side = Vector((rnd.uniform(-1, 1), rnd.uniform(-1, 1), 0)) * length * 0.18
    mid = Vector(base) + d * length * 0.5 + side
    tip = Vector(base) + d * length
    limb(a, [Vector(base), mid, tip], [rad, rad * 0.82, rad * 0.62], c0, c1, 0, seg=5)
    if depth == 0:
        ball(a, rad * 1.7, tip, tipcol, 1, steps=3, seg=6)
        return
    n = 2 if depth > 1 else 3
    for i in range(n):
        ang = (i / n) * math.tau + rnd.uniform(-0.5, 0.5)
        lat = Vector((math.cos(ang), math.sin(ang), 0)) * rnd.uniform(0.55, 0.85)
        nd = (d + lat + Vector((0, 0, 0.55))).normalized()
        coral_branch(a, tip - d * length * 0.08, nd, length * rnd.uniform(0.68, 0.8), rad * 0.68, depth - 1, rnd, c1, mix(c1, COR2, 0.5), tipcol)

r = root5("W5_CoralTree")
a = Acc2()
sand_mound(a, 0.9, 3.1, 0)
rnd = random.Random(11)
for k in range(3):
    ang = k * math.tau / 3 + 0.4
    d = (math.cos(ang) * 0.3, math.sin(ang) * 0.3, 1.0)
    coral_branch(a, (math.cos(ang) * 0.15, math.sin(ang) * 0.15, 0.1), d, 1.5, 0.24, 2, rnd, COR0, COR1, AQ1)
make_obj2("CoralTree_Mesh", a, [M_CHITIN, M_GLOW, M_STONE], C5, parent=r)

# ---------------- brain coral (short / block)
r = root5("W5_BrainCoral")
a = Acc2()
sand_mound(a, 1.05, 4.4, 1, 0.2)
prof = [(1.02, 0.0), (1.08, 0.12), (1.0, 0.36), (0.8, 0.6), (0.5, 0.78), (0.0, 0.86)]
def brain_cf(x, y, z):
    g = abs(math.sin(fbm(Vector((x, y, z)) * 2.6 + Vector((5.1, 2.2, 0.3)), 3) * 11.0))
    base = mix(COR0, ORG, sstep(0.0, 0.85, z) * 0.6)
    return mix(mul(base, 0.55), mix(COR1, COR2, 0.5), sstep(0.25, 0.85, g))
v, f, c = lathe(prof, seg=22, cfn=brain_cf, sx=1.12, sy=0.95)
# grooves: push the valleys in a little
v = [Vector((p[0], p[1], p[2])) for p in v]
for i, p in enumerate(v):
    g = abs(math.sin(fbm(Vector(p) * 2.6 + Vector((5.1, 2.2, 0.3)), 3) * 11.0))
    k = 1.0 - 0.05 * (1.0 - g)
    v[i] = Vector((p.x * k, p.y * k, p.z * (0.97 + 0.03 * g) + 0.02))
a.add(v, f, c, 0, off=(0, 0, 0.1), sm=True)
for k in range(5):
    ang = rnd.uniform(0, math.tau)
    ball(a, 0.07, (math.cos(ang) * 0.5, math.sin(ang) * 0.5, 0.78 - 0.2 * rnd.random()), AQ1, 2, steps=3, seg=5, squash=0.6)
make_obj2("BrainCoral_Mesh", a, [M_STONE, M_CHITIN, M_GLOW], C5, parent=r)

# ---------------- giant spiral shell (block)
def spiral_shell(a, scale=1.0, seed=1, glow=True, cm=0, mg=1):
    N = 22
    pts, rad, cols = [], [], []
    for i in range(N + 1):
        t = i / N
        ang = t * math.tau * 2.1
        R = (0.06 + 0.62 * t ** 1.05) * scale
        pts.append(Vector((math.cos(ang) * R, math.sin(ang) * R, ((1 - t) * 0.95 + 0.12 + 0.2 * t) * scale)))
        rad.append((0.07 + 0.44 * t ** 1.1) * scale)
    def cf(t, p):
        band = 0.5 + 0.5 * math.sin(t * 40)
        col = mix(CRM, hexc('#ffb6c8'), sstep(0.25, 1.0, t))
        return mix(mul(col, 0.7), col, band)
    v, f, c = tube(pts, rad, seg=7, cfn=cf, cap=False)
    # tilt the whole thing onto its side so the mouth faces out
    M = Matrix.Rotation(math.radians(62), 3, 'X') @ Matrix.Rotation(seed, 3, 'Z')
    acc_v = [M @ Vector(p) for p in v]
    a.add(acc_v, f, c, cm, sm=True)
    # shoulder knobs along the last whorl
    for i in range(7, N, 2):
        p = M @ pts[i]
        n = (M @ Vector((pts[i].x, pts[i].y, 0))).normalized()
        spike(a, p + n * rad[i] * 0.8, (n.x, n.y, n.z + 0.4), 0.22 * scale, 0.07 * scale, COR1, COR2, cm, seg=4)
    if glow:
        p = M @ pts[N]
        ball(a, rad[N] * 0.7, p, COR1, mg, steps=4, seg=7)

r = root5("W5_Shell")
a = Acc2()
sand_mound(a, 1.0, 5.2, 2, 0.2)
spiral_shell(a, 1.35, 0.6, True, 0, 1)
make_obj2("Shell_Mesh", a, [M_CHITIN, M_GLOW, M_STONE], C5, parent=r)

# ---------------- fan coral (short)
r = root5("W5_FanCoral")
a = Acc2()
sand_mound(a, 0.6, 6.6, 2, 0.15)
limb(a, [(0, 0, 0.05), (0, 0.02, 0.3), (0, 0, 0.55)], [0.12, 0.1, 0.08], VIO0, VIO1, 0, seg=5)
tips, tcols = [], []
ribs = 11
for i in range(ribs):
    t = i / (ribs - 1)
    ang = math.radians(-72 + 144 * t)
    L = 1.35 + 0.18 * math.sin(i * 1.7)
    tip = (math.sin(ang) * L, 0.0, 0.5 + math.cos(ang) * L)
    mid = (math.sin(ang) * L * 0.55, 0.04 * math.sin(i), 0.5 + math.cos(ang) * L * 0.55)
    limb(a, [(0, 0, 0.5), mid, tip], [0.045, 0.035, 0.02], VIO1, COR1, 0, seg=4)
    ball(a, 0.06, tip, AQ1, 1, steps=3, seg=5)
    tips.append(tip)
    tcols.append(mix(COR0, VIO1, 0.5 + 0.5 * math.sin(i * 0.9)))
    mm = (tip[0] * 0.7, 0.0, 0.5 + (tip[2] - 0.5) * 0.7)
web(a, (0, 0, 0.5), tips, [VIO0] + tcols, 3)
web(a, (0, 0, 0.5), tips, [VIO0] + tcols, 3, flip=True)
make_obj2("FanCoral_Mesh", a, [M_CHITIN, M_GLOW, M_STONE, M_CLOTH], C5, parent=r)

# ---------------- barnacle rock
r = root5("W5_BarnacleRock")
a = Acc2()
v, f, c = rock(3.7, radius=0.95, sub=2, rough=0.3, squash=(1.2, 1.0, 0.85), flat_bottom=-0.35, c_top=ALG, c_side=RK1, c_low=RK0, moss=0.5)
a.add(v, f, c, 0)
rnd = random.Random(21)
for k in range(16):
    d = Vector((rnd.uniform(-1, 1), rnd.uniform(-1, 1), rnd.uniform(0.0, 1))).normalized()
    p = Vector((d.x * 1.0, d.y * 0.85, d.z * 0.75)) * 0.92
    s = rnd.uniform(0.7, 1.4)
    faceted(a, [(0.1 * s, 0.0), (0.085 * s, 0.07 * s), (0.04 * s, 0.13 * s), (0.0, 0.13 * s)], 6, lambda x, y, z: mix(CRM, hexc('#ffffff'), 0.2), 0, M=rot_to(d), off=p)
for k in range(4):
    d = Vector((rnd.uniform(-1, 1), rnd.uniform(-1, 1), 1.0)).normalized()
    ball(a, 0.07, (d.x * 0.6, d.y * 0.5, 0.45 + 0.2 * d.z), AQ1, 1, steps=3, seg=5, squash=0.5)
make_obj2("BarnacleRock_Mesh", a, [M_STONE, M_GLOW], C5, parent=r)

# ---------------- kelp tuft (edge, tall)
r = root5("W5_Kelp")
a = Acc2()
rnd = random.Random(31)
for k in range(6):
    ang = rnd.uniform(0, math.tau)
    bx, by = math.cos(ang) * rnd.uniform(0.0, 0.3), math.sin(ang) * rnd.uniform(0.0, 0.3)
    H = rnd.uniform(1.0, 1.9)
    wob = rnd.uniform(0.1, 0.25)
    ph = rnd.uniform(0, 6)
    pts = [(bx + wob * math.sin(ph + z * 3.2) * z * 0.5, by + wob * math.cos(ph + z * 2.4) * z * 0.5, z) for z in [0.0, H * 0.25, H * 0.5, H * 0.75, H]]
    limb(a, pts, [0.06, 0.05, 0.04, 0.03, 0.012], KEL0, KEL1, 0, seg=4)
    for z in (0.5, 0.8):
        i = 2 if z < 0.7 else 3
        ball(a, 0.06, (pts[i][0] + 0.08, pts[i][1], pts[i][2]), AQ1, 1, steps=3, seg=5)
make_obj2("Kelp_Mesh", a, [M_PLANT, M_GLOW], C5, parent=r)

# ---------------- sea anemone (edge, low)
r = root5("W5_Anemone")
a = Acc2()
faceted(a, [(0.34, 0.0), (0.36, 0.08), (0.28, 0.18), (0.0, 0.2)], 9, lambda x, y, z: mix(COR0, COR1, sstep(0, 0.2, z)), 0)
rnd = random.Random(41)
for k in range(16):
    ang = k * math.tau / 16 + rnd.uniform(-0.1, 0.1)
    rr = rnd.uniform(0.08, 0.28)
    p0 = (math.cos(ang) * rr, math.sin(ang) * rr, 0.16)
    L = rnd.uniform(0.38, 0.6)
    p1 = (p0[0] * 1.5, p0[1] * 1.5, 0.16 + L * 0.55)
    p2 = (p0[0] * 2.1 + rnd.uniform(-0.05, 0.05), p0[1] * 2.1, 0.16 + L)
    limb(a, [p0, p1, p2], [0.045, 0.035, 0.018], COR1, COR2, 0, seg=4)
    ball(a, 0.045, p2, AQ1, 1, steps=3, seg=5)
make_obj2("Anemone_Mesh", a, [M_CHITIN, M_GLOW], C5, parent=r)

# ---------------- starfish (edge, flat)
r = root5("W5_Starfish")
a = Acc2()
verts, faces, cols = [(0, 0, 0.16)], [], [ORG]
for k in range(5):
    ang = k * math.tau / 5
    verts.append((math.cos(ang) * 0.62, math.sin(ang) * 0.62, 0.03))
    cols.append(COR1)
    ang2 = ang + math.pi / 5
    verts.append((math.cos(ang2) * 0.24, math.sin(ang2) * 0.24, 0.09))
    cols.append(mix(ORG, COR2, 0.5))
for k in range(5):
    t, i1, i2 = 1 + k * 2, 2 + k * 2, 1 + ((k + 1) % 5) * 2
    faces.append([0, i1, t][::-1] if False else [0, t, i1])
    faces.append([0, i1, i2])
a.add(verts, faces, cols, 0)
for k in range(5):
    ang = k * math.tau / 5
    ball(a, 0.035, (math.cos(ang) * 0.3, math.sin(ang) * 0.3, 0.13), PRL, 1, steps=3, seg=5)
make_obj2("Starfish_Mesh", a, [M_CHITIN, M_GLOW], C5, parent=r)

# ---------------- small shell (edge)
r = root5("W5_ShellSm")
a = Acc2()
spiral_shell(a, 0.5, 1.9, False, 0, 1)
make_obj2("ShellSm_Mesh", a, [M_CHITIN, M_GLOW], C5, parent=r)

# ---------------- pearl coral (hangs under the islands; grows along +Z here, the game turns it downward)
r = root5("W5_PearlCoral")
a = Acc2()
rnd = random.Random(51)
limb(a, [(0, 0, -0.1), (0.05, 0, 0.7), (-0.05, 0.05, 1.4), (0, 0, 2.0)], [0.34, 0.24, 0.16, 0.08], COR0, COR1, 0, seg=6)
ball(a, 0.2, (0, 0, 2.1), PRL, 1, steps=4, seg=8)
for k in range(4):
    ang = k * math.tau / 4 + 0.5
    d = Vector((math.cos(ang) * 0.9, math.sin(ang) * 0.9, 1.0)).normalized()
    b0 = Vector((0.0, 0.0, 0.55 + 0.25 * k))
    tip = b0 + d * rnd.uniform(0.7, 1.0)
    limb(a, [b0, b0 + d * 0.4, tip], [0.12, 0.09, 0.05], COR1, COR2, 0, seg=5)
    ball(a, 0.13, tip, mix(PRL, AQ2, 0.5), 1, steps=4, seg=7)
make_obj2("PearlCoral_Mesh", a, [M_CHITIN, M_GLOW], C5, parent=r)

# =====================================================================================
#  MONSTERS
# =====================================================================================
# ---------------------------------------------------------------- Crab: armoured scuttler with big pincers
cb = root5("W5_Crab")
CBB = (0, 0, 0.42)
def b_crab(a):
    def cf(x, y, z):
        rim = sstep(0.55, 0.75, math.hypot(x / 1.15, y / 0.85))
        base = mix(NAVY1, NAVY2, sstep(0.3, 0.72, z))
        return mix(base, COR0, rim * 0.55)
    faceted(a, [(0.0, 0.22), (0.5, 0.26), (0.72, 0.4), (0.6, 0.6), (0.3, 0.72), (0.0, 0.76)], 9, cf, 0, sx=1.15, sy=0.85)
    # carapace ridge
    for k, y in enumerate((-0.15, 0.1, 0.32)):
        spike(a, (0, y, 0.7 - 0.05 * k), (0, 0.15, 1), 0.3 - 0.05 * k, 0.09, COR0, COR1, 1, seg=4)
    for sx in (-1, 1):
        spike(a, (sx * 0.7, 0.05, 0.5), (sx * 1, 0.1, 0.6), 0.28, 0.07, COR0, COR1, 1, seg=4)
        # eye stalks
        limb(a, [(sx * 0.2, -0.5, 0.6), (sx * 0.25, -0.58, 0.78), (sx * 0.27, -0.62, 0.95)], [0.05, 0.04, 0.035], NAVY2, NAVY2, 0, seg=5)
        ball(a, 0.095, (sx * 0.27, -0.64, 0.99), EYE, 2, steps=4, seg=7)
    # mouth bits
    for sx in (-1, 1):
        ball(a, 0.05, (sx * 0.1, -0.62, 0.36), COR1, 1, steps=3, seg=5)
part(C5, "Body", b_crab, CBB, cb, (0, 0, 0), [M_CHITIN, M_CRYSTAL, M_EYE], smooth=False)
for nm, sx in (("ClawL", 1), ("ClawR", -1)):
    sh = (0.7 * sx, -0.3, 0.5)
    def b(a, sx=sx):
        limb(a, [(0.7 * sx, -0.3, 0.5), (0.95 * sx, -0.5, 0.62), (1.0 * sx, -0.82, 0.58)], [0.11, 0.1, 0.09], NAVY2, NAVY1, 0, seg=5)
        ball(a, 0.12, (1.0 * sx, -0.84, 0.58), NAVY2, 0, steps=4, seg=7)
        # the pincer: two jaws, a gap between them
        def jaw(zo, col, M):
            gball(a, 0.2, (1.0 * sx, -1.12, 0.58 + zo), lambda x, y, z: mix(col, COR0, sstep(0.0, 0.2, -y)), 0, steps=4, seg=7, squash=0.75, sx=0.75, sy=1.65)
        jaw(0.1, NAVY1, None)
        jaw(-0.1, NAVY2, None)
        for zo in (0.12, -0.12):
            spike(a, (1.0 * sx, -1.42, 0.58 + zo), (0, -1, -zo * 2.2), 0.24, 0.055, COR1, AQ1, 1, seg=4)
    part(C5, nm, b, sh, cb, (0, 0, 0), [M_CHITIN, M_CRYSTAL], smooth=False)
for i, (nm, sx, yy) in enumerate((("Leg1L", 1, -0.22), ("Leg2L", 1, 0.04), ("Leg3L", 1, 0.3), ("Leg1R", -1, -0.22), ("Leg2R", -1, 0.04), ("Leg3R", -1, 0.3))):
    hip = (0.55 * sx, yy, 0.4)
    def b(a, sx=sx, yy=yy):
        sp = (yy) * 0.7
        limb(a, [(0.55 * sx, yy, 0.4), (0.95 * sx, yy + sp * 0.5, 0.64), (1.12 * sx, yy + sp, 0.0)], [0.06, 0.045, 0.014], NAVY2, COR1, 0, seg=5)
    part(C5, nm, b, hip, cb, (0, 0, 0), [M_CHITIN], smooth=False)

# ---------------------------------------------------------------- Pufferfish: a spined balloon of a fish
pf = root5("W5_Puffer")
PFB = (0, 0, 1.0)
def b_puffer(a):
    def cf(x, y, z):
        belly = sstep(-0.1, -0.45, z)
        stripe = 0.5 + 0.5 * math.sin(y * 9 + x * 2)
        top = mix(NAVY1, TEAL1, stripe * 0.5)
        return mix(top, CRM, belly)
    gball(a, 0.66, (0, 0, 1.0), cf, 0, steps=8, seg=12, sx=1.0, sy=1.12, squash=0.95)
    # spines all over (leave the face and the tail root bare)
    for d in fib(30):
        if d.y < -0.55 and abs(d.x) < 0.5 and abs(d.z) < 0.5:
            continue
        if d.y > 0.78:
            continue
        pos = Vector((d.x * 0.62, d.y * 0.72, 1.0 + d.z * 0.62))
        L = 0.3 if d.z > -0.3 else 0.2
        spike(a, pos, d, L, 0.06, COR0, mix(COR1, AQ1, 0.4) if d.z > 0 else COR1, 1, seg=4)
    # face
    for sx in (-1, 1):
        ball(a, 0.16, (sx * 0.34, -0.55, 1.2), EYE, 2, steps=4, seg=8)
        ball(a, 0.095, (sx * 0.36, -0.69, 1.2), NAVY0, 0, steps=3, seg=6)
        ball(a, 0.075, (sx * 0.38, -0.5, 0.88), COR1, 1, steps=3, seg=6, squash=0.6)
    ball(a, 0.1, (0, -0.74, 0.92), NAVY0, 0, steps=4, seg=7, squash=0.8)
    ball(a, 0.045, (0, -0.8, 0.92), COR1, 1, steps=3, seg=6)
part(C5, "Body", b_puffer, PFB, pf, (0, 0, 0), [M_CHITIN, M_CRYSTAL, M_EYE], smooth=False)
def b_ptail(a):
    tips = [(0.0, 1.45, 1.55), (0.0, 1.62, 1.2), (0.0, 1.6, 1.0), (0.0, 1.62, 0.8), (0.0, 1.45, 0.45)]
    web(a, (0, 0.6, 1.0), tips, [COR0, COR1, COR2, COR1, COR2, COR1], 0)
    web(a, (0, 0.6, 1.0), tips, [COR0, COR1, COR2, COR1, COR2, COR1], 0, flip=True)
part(C5, "Tail", b_ptail, (0, 0.6, 1.0), pf, (0, 0, 0), [M_CLOTH], smooth=False)
for nm, sx in (("FinL", 1), ("FinR", -1)):
    def b(a, sx=sx):
        tips = [(sx * 1.0, -0.1, 1.45), (sx * 1.15, 0.12, 1.15), (sx * 1.0, 0.3, 0.85)]
        web(a, (sx * 0.55, 0.05, 1.0), tips, [AQ0, AQ1, AQ2, AQ1], 0, flip=sx < 0)
        web(a, (sx * 0.55, 0.05, 1.0), tips, [AQ0, AQ1, AQ2, AQ1], 0, flip=sx > 0)
    part(C5, nm, b, (sx * 0.55, 0.05, 1.0), pf, (0, 0, 0), [M_CLOTH], smooth=False)

# ---------------------------------------------------------------- Jellyfish: a glowing bell with trailing tentacles
jf = root5("W5_Jelly")
JFB = (0, 0, 1.5)
def b_jelly(a):
    def cf(x, y, z):
        t = sstep(-0.1, 0.55, z)
        rimk = sstep(0.55, 0.9, math.hypot(x, y))
        return mix(mix(VIO1, COR1, rimk), AQ1, t * 0.7)
    prof = [(0.0, 0.62), (0.3, 0.58), (0.52, 0.42), (0.66, 0.2), (0.7, 0.0), (0.62, -0.08), (0.52, -0.02), (0.0, 0.04)]
    faceted(a, prof, 10, cf, 0, off=(0, 0, 1.5))
    # frill: pointed lobes round the rim
    for k in range(10):
        ang = k * math.tau / 10 + 0.15
        spike(a, (math.cos(ang) * 0.64, math.sin(ang) * 0.64, 1.44), (math.cos(ang) * 0.35, math.sin(ang) * 0.35, -1), 0.2, 0.07, COR1, COR2, 1, seg=4)
    # the glowing core
    ball(a, 0.24, (0, 0, 1.55), mix(AQ1, PRL, 0.35), 2, steps=5, seg=8, squash=0.9)
    for k in range(5):
        ang = k * math.tau / 5 + 0.3
        ball(a, 0.07, (math.cos(ang) * 0.38, math.sin(ang) * 0.38, 1.82), COR2, 1, steps=3, seg=5)
part(C5, "Body", b_jelly, JFB, jf, (0, 0, 0), [M_CRYSTAL, M_GLOW, M_EYE], smooth=False)
def b_jtent(a):
    rnd = random.Random(61)
    for k in range(7):
        ang = k * math.tau / 7 + 0.2
        bx, by = math.cos(ang) * 0.5, math.sin(ang) * 0.5
        L = rnd.uniform(1.0, 1.25)
        pts = [(bx, by, 1.42)] + [(bx * (1 - 0.45 * t) + 0.12 * math.sin(t * 7 + k), by * (1 - 0.45 * t) + 0.12 * math.cos(t * 6 + k), 1.42 - L * t) for t in (0.25, 0.5, 0.75, 1.0)]
        limb(a, pts, [0.05, 0.04, 0.032, 0.024, 0.01], mix(COR1, VIO1, 0.4), AQ1, 0, seg=4)
    for k in range(4):
        ang = k * math.tau / 4 + 0.8
        bx, by = math.cos(ang) * 0.16, math.sin(ang) * 0.16
        pts = [(bx, by, 1.45), (bx * 1.5, by * 1.5, 1.1), (bx * 2.0 + 0.1, by * 2.0, 0.75), (bx * 1.5, by * 1.6 + 0.1, 0.45)]
        limb(a, pts, [0.1, 0.075, 0.05, 0.02], mix(PRL, AQ1, 0.4), AQ2, 0, seg=5)
part(C5, "Tentacles", b_jtent, (0, 0, 1.45), jf, (0, 0, 0), [M_GLOW], smooth=False)

# ---------------------------------------------------------------- Siren: a fish-tailed singer with a finned crown
sr = root5("W5_Siren")
SRB = (0, 0, 1.2)
SKIN0, SKIN1 = hexc('#16485c'), hexc('#2f8aa0')
def b_siren(a):
    # coiled tail: S-curve from the hips to the ground and round behind
    pts = [(0, 0, 1.2), (0, 0.04, 0.95), (0, 0.22, 0.62), (0.2, 0.4, 0.34), (0.42, 0.34, 0.16), (0.56, 0.1, 0.1)]
    rad = [0.26, 0.28, 0.25, 0.19, 0.12, 0.06]
    def cf(t, p):
        band = 0.5 + 0.5 * math.sin(t * 34)
        return mix(mix(TEAL0, COR0, t), mix(TEAL1, COR1, t), band * 0.6)
    v, f, c = tube(pts, rad, seg=7, cfn=cf, cap=False)
    a.add(v, f, c, 0, sm=True)
    # torso
    def tf(x, y, z):
        return mix(SKIN0, SKIN1, sstep(1.2, 1.85, z) * 0.6 + 0.2 * (1 if y < 0 else 0))
    faceted(a, [(0.26, 1.15), (0.27, 1.3), (0.22, 1.55), (0.24, 1.74), (0.14, 1.88), (0.0, 1.9)], 8, tf, 0, sx=0.9, sy=0.8)
    # shell bodice
    for sx in (-1, 1):
        gball(a, 0.14, (sx * 0.12, -0.17, 1.64), lambda x, y, z: mix(COR1, COR2, sstep(-0.1, 0.14, z)), 1, steps=4, seg=7)
    # belt of glowing pearls
    for k in range(6):
        ang = k * math.tau / 6
        ball(a, 0.05, (math.cos(ang) * 0.25, math.sin(ang) * 0.22, 1.18), PRL, 2, steps=3, seg=5)
part(C5, "Body", b_siren, SRB, sr, (0, 0, 0), [M_CHITIN, M_CRYSTAL, M_GLOW], smooth=False)
SRH = (0, 0, 1.98)
def b_shead(a):
    gball(a, 0.22, (0, 0, 2.05), lambda x, y, z: mix(SKIN0, SKIN1, sstep(-0.2, 0.2, z) * 0.7), 0, steps=5, seg=9, sx=0.9, sy=1.0, squash=1.05)
    for sx in (-1, 1):
        ball(a, 0.055, (sx * 0.1, -0.19, 2.08), EYE, 2, steps=3, seg=6, sx=1.3, squash=0.7)
        # gill frills at the cheeks
        web(a, (sx * 0.19, -0.02, 2.05), [(sx * 0.42, -0.1, 2.12), (sx * 0.46, 0.04, 2.02), (sx * 0.4, 0.12, 1.94)], [SKIN1, COR1, COR2, COR1], 2, flip=sx < 0)
        web(a, (sx * 0.19, -0.02, 2.05), [(sx * 0.42, -0.1, 2.12), (sx * 0.46, 0.04, 2.02), (sx * 0.4, 0.12, 1.94)], [SKIN1, COR1, COR2, COR1], 2, flip=sx > 0)
    ball(a, 0.04, (0, -0.2, 1.97), COR1, 3, steps=3, seg=5)
    # fin crest over the brow, big and pink so she reads from far
    for k in range(7):
        t = (k - 3) / 3
        ang = t * 0.9
        L = 0.5 - 0.22 * abs(t)
        spike(a, (math.sin(ang) * 0.08, 0.02 + 0.0 * k, 2.2), (math.sin(ang) * 0.9, 0.3, 1.0), L, 0.07, COR0, mix(COR1, AQ1, 0.35 + 0.3 * abs(t)), 1, seg=4)
    rnd = random.Random(71)
    for k in range(5):
        ang = (k - 2) * 0.45
        pts = [(math.sin(ang) * 0.16, 0.14, 2.1), (math.sin(ang) * 0.3, 0.32, 1.98), (math.sin(ang) * 0.38, 0.45, 1.7), (math.sin(ang) * 0.3, 0.5, 1.4)]
        limb(a, pts, [0.05, 0.04, 0.03, 0.012], KEL0, COR1, 0, seg=4)
part(C5, "Head", b_shead, SRH, sr, (0, 0, 0), [M_CHITIN, M_CRYSTAL, M_EYE, M_GLOW], smooth=False)
for nm, sx in (("ArmL", 1), ("ArmR", -1)):
    sh = (0.3 * sx, 0.0, 1.76)
    def b(a, sx=sx):
        limb(a, [(0.3 * sx, 0, 1.76), (0.42 * sx, -0.02, 1.4), (0.44 * sx, -0.12, 1.08)], [0.075, 0.06, 0.05], SKIN1, SKIN0, 0, seg=5)
        # finned forearm and long fingers
        web(a, (0.42 * sx, -0.02, 1.45), [(0.62 * sx, 0.0, 1.5), (0.7 * sx, 0.0, 1.2), (0.5 * sx, -0.05, 1.0)], [COR1, COR2, COR1, COR0], 2, flip=sx < 0)
        web(a, (0.42 * sx, -0.02, 1.45), [(0.62 * sx, 0.0, 1.5), (0.7 * sx, 0.0, 1.2), (0.5 * sx, -0.05, 1.0)], [COR1, COR2, COR1, COR0], 2, flip=sx > 0)
        for k in range(3):
            spike(a, (0.44 * sx + (k - 1) * 0.05 * sx, -0.12, 1.08), (0.2 * sx * (k - 1), -0.2, -1), 0.26, 0.03, SKIN1, AQ1, 1, seg=3)
    part(C5, nm, b, sh, sr, (0, 0, 0), [M_CHITIN, M_CRYSTAL, M_CLOTH], smooth=False)
def b_stail(a):
    tips = [(0.4, 0.9, 0.55), (0.82, 0.78, 0.26), (0.9, 0.55, 0.1), (0.7, 0.28, 0.02)]
    web(a, (0.56, 0.1, 0.1), tips, [COR0, COR1, COR2, COR1, COR0], 0)
    web(a, (0.56, 0.1, 0.1), tips, [COR0, COR1, COR2, COR1, COR0], 0, flip=True)
part(C5, "Tail", b_stail, (0.56, 0.1, 0.1), sr, (0, 0, 0), [M_CLOTH], smooth=False)

# ---------------------------------------------------------------- THE CORAL LEVIATHAN (boss): serpent with a coral crown
lv = root5("W5_Leviathan")
def lev_seg(r, seed, last=False):
    def b(a):
        def cf(x, y, z):
            belly = sstep(0.1 * r, -0.7 * r, z)
            n = 0.5 + 0.5 * math.sin(y * 5 + z * 3 + seed)
            return mix(mix(NAVY1, TEAL1, n * 0.45), mix(CRM, COR2, 0.4), belly)
        gball(a, r, (0, 0, 0), cf, 0, steps=7, seg=11, sx=1.0, sy=1.2, squash=0.95)
        # glowing sea-spots down the flanks
        rnd = random.Random(int(seed * 10))
        for sx in (-1, 1):
            for k in range(3):
                zz = r * (0.15 - 0.25 * k)
                yy = (k - 1) * r * 0.7
                ball(a, r * 0.11, (sx * r * 0.96 * math.sqrt(max(0.1, 1 - (zz / r) ** 2 - (yy / (r * 1.2)) ** 2)), yy, zz), AQ1, 1, steps=3, seg=5, squash=0.5, sx=0.5)
        # a dorsal fin of coral spines
        for k in (-1, 0, 1):
            spike(a, (0, k * r * 0.55, r * 0.8), (0, k * 0.5, 1), r * (0.75 - 0.15 * abs(k)), r * 0.13, COR0, COR1, 2, seg=4)
        # barnacle / coral growth on the back
        for k in range(2):
            ang = rnd.uniform(-0.9, 0.9)
            spike(a, (math.sin(ang) * r * 0.85, rnd.uniform(-0.4, 0.4) * r, math.cos(ang) * r * 0.8), (math.sin(ang) * 0.8, 0, 0.9), r * 0.5, r * 0.1, COR1, COR2, 2, seg=4)
        if last:
            # tail flukes
            tips = [(r * 1.9, 1.7 * r, 0.3 * r), (r * 1.3, 2.6 * r, 0.1 * r), (0.0, 2.9 * r, 0.0), (-r * 1.3, 2.6 * r, 0.1 * r), (-r * 1.9, 1.7 * r, 0.3 * r)]
            web(a, (0, r * 0.9, 0.0), tips, [COR0, COR1, COR2, AQ1, COR2, COR1], 3)
            web(a, (0, r * 0.9, 0.0), tips, [COR0, COR1, COR2, AQ1, COR2, COR1], 3, flip=True)
    return b
for i in range(6):
    rr = 0.95 - i * 0.11
    part(C5, "Seg%d" % (i + 1), lev_seg(rr, 3.1 + i, last=(i == 5)), (0, 0, 0), lv, (0, 0, 0), [M_CHITIN, M_GLOW, M_CRYSTAL, M_CLOTH], smooth=False)
def b_lhead(a):
    def hf(x, y, z):
        belly = sstep(0.0, -0.6, z)
        return mix(mix(NAVY1, TEAL1, 0.35), mix(CRM, COR2, 0.3), belly)
    gball(a, 1.0, (0, 0, 0), hf, 0, steps=7, seg=11, sx=0.95, sy=1.35, squash=0.78)
    # lower jaw and the glowing mouth
    gball(a, 0.72, (0, -0.5, -0.55), lambda x, y, z: mix(NAVY1, CRM, sstep(0.0, -0.4, z)), 0, steps=5, seg=9, sx=0.9, sy=1.4, squash=0.5)
    ball(a, 0.5, (0, -0.95, -0.28), mix(COR1, AQ2, 0.5), 1, steps=5, seg=8, squash=0.5)
    for sx in (-1, 1):
        for k in range(4):
            spike(a, (sx * (0.22 + k * 0.12), -1.1 + k * 0.2, -0.1), (0, 0, -1), 0.3 - 0.03 * k, 0.05, PRL, PRL, 0, seg=4)
        # eyes, set on top and big
        ball(a, 0.18, (sx * 0.52, -0.78, 0.42), EYE, 1, steps=4, seg=8)
        ball(a, 0.28, (sx * 0.52, -0.7, 0.44), NAVY0, 0, steps=4, seg=8, squash=0.7)
        ball(a, 0.14, (sx * 0.54, -0.86, 0.48), EYE, 1, steps=4, seg=8)
        # cheek fins
        web(a, (sx * 0.9, 0.1, 0.1), [(sx * 1.9, -0.2, 0.7), (sx * 2.1, 0.3, 0.2), (sx * 1.8, 0.8, -0.3), (sx * 1.0, 0.8, -0.1)],
            [AQ0, AQ1, AQ2, AQ1, AQ0], 2, flip=sx < 0)
        web(a, (sx * 0.9, 0.1, 0.1), [(sx * 1.9, -0.2, 0.7), (sx * 2.1, 0.3, 0.2), (sx * 1.8, 0.8, -0.3), (sx * 1.0, 0.8, -0.1)],
            [AQ0, AQ1, AQ2, AQ1, AQ0], 2, flip=sx > 0)
        for k in range(3):
            spike(a, (sx * (1.0 + k * 0.4), 0.0 + 0.2 * k, 0.15 - 0.05 * k), (sx * 1.0, 0.1, 0.3 - 0.2 * k), 0.8, 0.045, AQ0, AQ1, 1, seg=4)
    # the coral crown: a big branching antler on the head, pink to orange with glowing tips
    rnd = random.Random(81)
    for k in range(5):
        ang = (k - 2) * 0.62
        d = (math.sin(ang) * 0.8, 0.1, 1.0)
        coral_branch(a, (math.sin(ang) * 0.5, 0.2 - abs(k - 2) * 0.08, 0.7), d, 0.9 if k != 2 else 1.25, 0.12 if k != 2 else 0.15, 2, rnd, COR0, COR1, AQ1)
part(C5, "Head", b_lhead, (0, 0, 0), lv, (0, 0, 0), [M_CHITIN, M_GLOW, M_CLOTH], smooth=False)

# ---------------------------------------------------------------- THE KRAKEN (final boss): a giant octopus; the arms are parts
kr = root5("W5_Kraken")
KRB = (0, 0, 1.2)
KS0, KS1, KS2 = hexc('#141a46'), hexc('#2a2f80'), hexc('#5a3fa0')
def b_kbody(a):
    def mf(x, y, z):
        spot = fbm(Vector((x, y, z)) * 2.2, 2)
        return mix(mix(KS0, KS1, sstep(-0.9, 1.2, z)), KS2, sstep(0.15, 0.5, spot) * 0.4)
    # head-sac swept back and up, round body in front
    gball(a, 1.45, (0, 0, 1.5), mf, 0, steps=7, seg=12, sx=1.0, sy=1.0, squash=0.8)
    gball(a, 1.2, (0, 0.75, 2.65), mf, 0, steps=7, seg=12, sx=0.95, sy=1.0, squash=1.35)
    # glowing spots over the mantle
    rnd = random.Random(91)
    for d in fib(26):
        if d.z < 0.1:
            continue
        P = Vector((d.x * 1.2 * 0.95, 0.75 + d.y * 1.2, 2.65 + d.z * 1.2 * 1.35)) * 0.98
        P.y = 0.75 + d.y * 1.18
        ball(a, rnd.uniform(0.07, 0.13), (P.x, P.y, P.z), mix(COR1, COR2, rnd.random()), 1, steps=3, seg=5, squash=0.5)
    # bioluminescent bands
    for k in range(3):
        z = 1.7 + k * 0.45
        for j in range(9):
            ang = j * math.tau / 9 + k * 0.3
            ball(a, 0.07, (math.cos(ang) * 1.35, math.sin(ang) * 1.35, z - 0.6), AQ1, 1, steps=3, seg=5, squash=0.5)
    # coral-pink crown of spines on the top of the mantle
    for k in range(7):
        ang = k * math.tau / 7
        spike(a, (math.cos(ang) * 0.6, 0.75 + math.sin(ang) * 0.6, 3.5 - 0.1 * (k % 2)), (math.cos(ang) * 0.6, math.sin(ang) * 0.6, 1.0), 0.75 + 0.25 * (k % 2), 0.12, COR0, mix(COR1, AQ1, 0.3), 2, seg=5)
    # eyes
    for sx in (-1, 1):
        ball(a, 0.42, (sx * 0.78, -1.1, 2.1), NAVY0, 0, steps=5, seg=9, squash=0.85)
        ball(a, 0.3, (sx * 0.8, -1.38, 2.12), EYE, 3, steps=5, seg=9, squash=0.85)
        ball(a, 0.12, (sx * 0.8, -1.64, 2.12), NAVY0, 0, steps=3, seg=6)
        # heavy brow
        ball(a, 0.3, (sx * 0.78, -1.05, 2.5), KS0, 0, steps=4, seg=8, squash=0.5, sx=1.4)
    # beak
    spike(a, (0, -1.28, 1.2), (0, -0.8, -0.8), 0.5, 0.2, COR0, COR2, 2, seg=5)
    # collar around the arm roots
    faceted(a, [(1.3, 0.55), (1.85, 0.62), (2.0, 0.8), (1.5, 1.05), (0.0, 1.05)], 14, lambda x, y, z: mix(KS0, KS1, sstep(0.55, 1.0, z)), 0, off=(0, 0, 0))
part(C5, "Body", b_kbody, KRB, kr, (0, 0, 0), [M_CHITIN, M_GLOW, M_CRYSTAL, M_EYE], smooth=False)
for k in range(8):
    nm = "Arm%d" % (k + 1)
    def b(a, k=k):
        sgn = 1 if k % 2 == 0 else -1
        L = [(0, -1.2, 0.9), (0.0, -1.9, 0.62), (0.1 * sgn, -2.7, 0.36), (0.22 * sgn, -3.5, 0.3), (0.12 * sgn, -4.2, 0.4), (-0.15 * sgn, -4.7, 0.7)]
        rad = [0.5, 0.44, 0.34, 0.25, 0.15, 0.04]
        def cf(t, p):
            tip = sstep(0.7, 1.0, t)
            base = mix(KS1, KS0, t * 0.8)
            return mix(base, AQ1, tip)
        v, f, c = tube([Vector(p) for p in L], rad, seg=6, cfn=cf, cap=True)
        a.add(v, f, c, 0, sm=True)
        # suckers: pink glowing pads on the upper side
        for i in range(1, 5):
            p = Vector(L[i])
            ball(a, rad[i] * 0.34, (p.x, p.y, p.z + rad[i] * 0.88), COR1 if i % 2 else COR2, 1, steps=3, seg=6, squash=0.5)
            for s2 in (-1, 1):
                ball(a, rad[i] * 0.24, (p.x + s2 * rad[i] * 0.7, p.y, p.z + rad[i] * 0.55), COR2, 1, steps=3, seg=5, squash=0.5)
    part(C5, nm, b, KRB, kr, (0, 0, 0), [M_CHITIN, M_GLOW], smooth=False)

# =====================================================================================
#  EXPORT
# =====================================================================================
size = export(C5, "w5.glb")
faces = {o.name: sum(len(ch.data.polygons) for ch in o.children if ch.type == 'MESH') for o in C5.objects if o.parent is None}
print({"size": size, "roots": [o.name for o in C5.objects if o.parent is None], "faces": faces})
