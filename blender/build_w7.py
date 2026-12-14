# Driftfall world 7, Rotbloom Mire: props, monsters and bosses.
# Headless:  cd <project> && DRIFTFALL_DIR=<project> python3 -c "import bpy; exec(open('blender/build_w7.py').read())"
# Writes assets/models/w7.glb. Conventions as build_worlds.py: Z-up, characters face -Y, origin at
# the feet, vertex colours only, DF_* material names, monsters split into child meshes at their joints.

import os
_DIR = os.environ.get("DRIFTFALL_DIR", "/home/claude/wt/w7")
exec(open(os.path.join(_DIR, "blender", "lib_build.py")).read(), globals())

import random

def part(coll, name, builder, pivot, parent, parent_pivot, mats, smooth=True):
    acc = Acc()
    builder(acc)
    return make_obj(name, acc, mats, coll, smooth=smooth, parent=parent, pivot=pivot, parent_pivot=parent_pivot)

def faceted(acc, profile, seg, cfn, mi=0, M=None, off=None, sx=1.0, sy=1.0, phase=0.0, cap_bottom=True, cap_top=True):
    v, f, c = lathe(profile, seg=seg, cfn=cfn, sx=sx, sy=sy, phase=phase, cap_bottom=cap_bottom, cap_top=cap_top)
    acc.add(v, f, c, mi, M=M, off=off)

def ball(acc, r, center, col, mi=0, steps=6, seg=10, squash=1.0, sx=1.0, sy=1.0, M=None):
    v, f, c = lathe(sphere_profile(r, steps, squash=squash), seg=seg, cfn=lambda x, y, z: col, sx=sx, sy=sy)
    if M is not None:
        v = [M @ Vector(p) for p in v]
    acc.add(v, f, c, mi, off=center)

def limb(acc, pts, radii, c0, c1, mi=0, seg=6):
    v, f, c = tube(pts, radii, seg=seg, cfn=lambda t, p: mix(c0, c1, t))
    acc.add(v, f, c, mi)

def leaf(acc, base, d, up, L, W, c0, c1, mi=0, n=5, droop=0.3, fold=0.25, cmid=None, tipw=0.0, curl=0.0):
    """A leaf / petal / moss strand: a 3-wide strip from base along d, drooping away from up."""
    base = Vector(base); d = Vector(d).normalized(); up = Vector(up).normalized()
    s = d.cross(up)
    if s.length < 1e-4:
        s = Vector((1, 0, 0))
    s.normalize()
    nrm = s.cross(d).normalized()
    verts, faces, cols = [], [], []
    for i in range(n + 1):
        t = i / n
        w = W * max(tipw, math.sin(math.pi * min(t, 0.999) * 0.92 + 0.12) ** 0.8) if t < 1 else W * tipw
        c = base + d * L * t - nrm * droop * L * t * t + s * curl * L * t * t
        for k in (-1, 0, 1):
            p = c + s * (k * w) + nrm * (fold * w if k == 0 else 0.0)
            verts.append(p)
            col = mix(c0, c1, t)
            if k == 0 and cmid is not None:
                col = mix(cmid, c1, t * 0.3)
            cols.append(col)
    for i in range(n):
        for j in range(2):
            a = i * 3 + j
            faces.append([a, a + 1, a + 4, a + 3])
    acc.add(verts, faces, cols, mi)

def disc(acc, center, rx, ry, col, mi=0, seg=12, down=False, M=None):
    c = Vector(center)
    verts = [Vector((0, 0, 0))]
    for j in range(seg):
        a = 2 * math.pi * j / seg
        verts.append(Vector((rx * math.cos(a), ry * math.sin(a), 0)))
    if M is not None:
        verts = [M @ v for v in verts]
    faces = []
    for j in range(seg):
        j1 = (j + 1) % seg
        faces.append([0, 1 + j1, 1 + j] if down else [0, 1 + j, 1 + j1])
    acc.add([v + c for v in verts], faces, [col] * len(verts), mi)

def bowl(acc, center, rx, ry, rz, cfn, mi=0, seg=10, up=True, M=None):
    """Half an ellipsoid: up=True is a dome (top half), up=False a bowl (bottom half)."""
    prof = [(1.0, 0.0), (0.92, 0.38), (0.71, 0.71), (0.38, 0.92), (0.0, 1.0)]
    if not up:
        prof = [(0.0, -1.0), (0.38, -0.92), (0.71, -0.71), (0.92, -0.38), (1.0, 0.0)]
    v, f, c = lathe(prof, seg=seg, cfn=cfn, sx=rx, sy=ry, cap_bottom=False, cap_top=False)
    S = Matrix.Diagonal((1.0, 1.0, rz))
    v = [S @ Vector(p) for p in v]
    if M is not None:
        v = [M @ p for p in v]
    acc.add(v, f, c, mi, off=center)

def cone(acc, base, direction, L, R, c0, c1, mi=0, seg=4):
    v, f, c = crystal(L, R, c0, c1, seg=seg)
    acc.add(v, f, c, mi, M=rot_to(direction), off=base)

# ---------------------------------------------------------------- palette (sRGB hex -> linear)
MUD0, MUD1, MUD2 = hexc('#141209'), hexc('#2a2516'), hexc('#4a4228')
OLV0, OLV1, OLV2 = hexc('#182010'), hexc('#2b3a17'), hexc('#4d6024')
ROT0, ROT1, ROT2 = hexc('#1b0f22'), hexc('#331a42'), hexc('#5e2c78')
PET0, PET1, PET2 = hexc('#2e0f40'), hexc('#7a2c9a'), hexc('#c46ae0')
TOX, TOX2, TOXD = hexc('#8cff3c'), hexc('#d8ff8c'), hexc('#3c9a12')
VIO, VIO2 = hexc('#b65cff'), hexc('#e8b8ff')
BONE0, BONE1 = hexc('#7e7860'), hexc('#ece6c8')
BARK0, BARK1, BARK2 = hexc('#16110b'), hexc('#2e2317'), hexc('#4c3c27')
MOSS0, MOSS1, MOSS2 = hexc('#1c3010'), hexc('#35531b'), hexc('#62902c')
POL = hexc('#ffd24a')
IRON0, IRON1, IRON2 = hexc('#121216'), hexc('#2c2c34'), hexc('#4a4a54')
SKIN0, SKIN1 = hexc('#3a4432'), hexc('#6c7a58')
CLO0, CLO1 = hexc('#16121c'), hexc('#3a2e46')

clear_coll("EXP_w7")
C7 = new_coll("EXP_w7")
_x = [0.0]
def root7(name):
    _x[0] += 6.0
    return empty(name, C7, (_x[0], 300, 0))

def blotch(seed, k=2.2):
    def f(x, y, z):
        return noise.noise(Vector((x * k + seed, y * k - seed, z * k + seed * 0.5)))
    return f

# =====================================================================================
#  PROPS
# =====================================================================================

# ---------------------------------------------------------------- giant rot flower (tall)
r = root7("W7_RotFlower")
a = Acc()   # stone-ish (stalk)  mi 0 plant, 1 leaf, 2 glow
stalk = [(0, 0, 0), (0.08, 0.05, 1.0), (0.05, 0.0, 2.0), (-0.12, -0.1, 2.9), (-0.45, -0.25, 3.5), (-0.85, -0.35, 3.62)]
limb(a, stalk, [0.24, 0.18, 0.15, 0.13, 0.11, 0.09], MOSS0, OLV2, 0, seg=7)
# root flare
for k in range(5):
    ang = k * math.tau / 5 + 0.4
    d = Vector((math.cos(ang), math.sin(ang), 0))
    limb(a, [d * 0.08 + Vector((0, 0, 0.5)), d * 0.45 + Vector((0, 0, 0.12)), d * 0.75 + Vector((0, 0, -0.05))], [0.12, 0.08, 0.02], OLV0, OLV1, 0, seg=5)
# leaves at the base and along the stalk
for k in range(6):
    ang = k * math.tau / 6 + 0.2
    d = (math.cos(ang), math.sin(ang), 0.55)
    leaf(a, (math.cos(ang) * 0.15, math.sin(ang) * 0.15, 0.25), d, (0, 0, 1), 1.25, 0.32, MOSS0, MOSS2, 1, droop=0.45, fold=0.3, cmid=TOXD)
for (h, ang) in ((1.3, 0.8), (1.9, 3.6), (2.5, 2.2)):
    d = (math.cos(ang), math.sin(ang), 0.6)
    leaf(a, (0.06, 0.02, h), d, (0, 0, 1), 0.85, 0.22, MOSS0, MOSS2, 1, droop=0.5, fold=0.3, cmid=TOXD)
# the drooping bell: hangs from the stalk's end, opening down and forward
B0 = Vector((-0.95, -0.4, 3.5))
BELL = rot_to((-0.35, -0.3, -1.0))
def bell_cf(x, y, z):
    t = (z + 0.15) / 1.25
    return mix(PET0, PET1, sstep(0.0, 1.0, t))
faceted(a, [(0.0, -0.15), (0.32, -0.05), (0.48, 0.3), (0.55, 0.7), (0.72, 1.0), (0.86, 1.1)], 8, bell_cf, 1, M=BELL, off=B0, cap_bottom=True, cap_top=False)
# glowing veins down the bell (thin strips) and a glowing rim
for k in range(8):
    ang = k * math.tau / 8
    pts = []
    for (rr, zz) in ((0.34, -0.02), (0.5, 0.32), (0.57, 0.7), (0.74, 1.0), (0.87, 1.1)):
        pts.append(B0 + BELL @ Vector((math.cos(ang) * rr * 1.02, math.sin(ang) * rr * 1.02, zz)))
    limb(a, pts, [0.018, 0.022, 0.024, 0.02, 0.012], TOXD, TOX, 2, seg=4)
# the dangling glowing stamen inside the bell
tip = B0 + BELL @ Vector((0, 0, 1.25))
limb(a, [B0 + BELL @ Vector((0, 0, 0.1)), B0 + BELL @ Vector((0.05, 0, 0.8)), tip], [0.05, 0.035, 0.03], OLV1, TOX, 2, seg=5)
ball(a, 0.16, tuple(tip), TOX2, 2, steps=5, seg=8)
# two closed buds
for (p, d) in (((0.05, 0.05, 2.15), (0.6, 0.3, 0.5)), ((0.0, 0.0, 1.55), (-0.5, 0.4, 0.4))):
    P = Vector(p); D = Vector(d)
    limb(a, [P, P + D * 0.6, P + D * 0.9 + Vector((0, 0, -0.1))], [0.05, 0.04, 0.035], MOSS0, OLV2, 0, seg=5)
    ball(a, 0.14, tuple(P + D * 0.95 + Vector((0, 0, -0.18))), PET1, 1, steps=5, seg=7, squash=1.4)
make_obj("W7_RotFlower_Mesh", a, [M_PLANT, M_LEAF, M_GLOW], C7, parent=r)

# ---------------------------------------------------------------- twisted swamp tree with hanging moss (tall)
r = root7("W7_SwampTree")
a = Acc()   # 0 bark (stone), 1 moss (leaf), 2 glow
trunk = [(0, 0, 0.6), (0.15, 0.05, 1.4), (-0.05, 0.12, 2.2), (0.2, 0.0, 3.0), (0.05, -0.1, 3.6)]
limb(a, trunk, [0.32, 0.26, 0.22, 0.17, 0.1], BARK1, BARK2, 0, seg=7)
# arching mangrove roots
for k in range(6):
    ang = k * math.tau / 6 + 0.25
    d = Vector((math.cos(ang), math.sin(ang), 0))
    limb(a, [Vector((0, 0, 0.95)) + d * 0.12, d * 0.55 + Vector((0, 0, 0.75)), d * 0.95 + Vector((0, 0, 0.3)), d * 1.1 + Vector((0, 0, -0.08))], [0.13, 0.1, 0.07, 0.05], BARK1, BARK0, 0, seg=5)
# branches and their moss
rnd = random.Random(17)
branches = [((0.1, 0.1, 2.5), (1.2, 0.2, 0.55)), ((0.05, 0.05, 2.9), (-1.0, 0.5, 0.5)), ((0.15, 0.0, 3.2), (0.3, -1.1, 0.4)), ((0.0, 0.1, 2.1), (-0.5, -0.9, 0.35))]
for (b, d) in branches:
    B = Vector(b); D = Vector(d)
    mid = B + D * 0.55 + Vector((0, 0, 0.25))
    end = B + D
    limb(a, [B, mid, end], [0.11, 0.07, 0.02], BARK1, BARK2, 0, seg=5)
    # moss strands hanging down from the branch
    for k in range(4):
        t = 0.3 + k * 0.2
        p = B.lerp(mid, t * 1.6) if t < 0.6 else mid.lerp(end, (t - 0.5) * 2)
        L = rnd.uniform(0.8, 1.6)
        leaf(a, p, (rnd.uniform(-0.15, 0.15), rnd.uniform(-0.15, 0.15), -1), (D.x, D.y, 0.0), L, rnd.uniform(0.07, 0.12), MOSS1, hexc('#8ab840'), 1, n=4, droop=0.05, fold=0.0, tipw=0.3)
# moss cap on the crown
v, f, c = rock(4.4, radius=0.55, sub=1, rough=0.35, squash=(1.3, 1.2, 0.5), flat_bottom=-0.6, c_top=MOSS2, c_side=MOSS1, c_low=MOSS0, moss=0.0)
a.add(v, f, c, 1, off=(0.05, -0.05, 3.55))
# shelf fungi glowing violet on the trunk
for (h, ang, s) in ((1.2, 2.6, 0.18), (1.45, 3.0, 0.14), (2.35, 0.5, 0.16), (1.9, 4.6, 0.12)):
    p = Vector((math.cos(ang) * 0.26, math.sin(ang) * 0.26, h))
    ball(a, s, tuple(p + Vector((math.cos(ang) * s * 0.6, math.sin(ang) * s * 0.6, 0))), VIO, 2, steps=3, seg=8, squash=0.35)
# a few glowing pods hanging from the branches
for (b, d) in branches[:3]:
    p = Vector(b) + Vector(d) * 0.75
    limb(a, [p, p + Vector((0, 0, -0.35))], [0.015, 0.01], MOSS0, MOSS1, 0, seg=4)
    ball(a, 0.08, tuple(p + Vector((0, 0, -0.42))), TOX, 2, steps=4, seg=6, squash=1.3)
make_obj("W7_SwampTree_Mesh", a, [M_STONE, M_LEAF, M_GLOW], C7, parent=r)

# ---------------------------------------------------------------- bloated toadstool cluster (short / shroom)
r = root7("W7_Toadstools")
a = Acc()   # 0 plant (stems), 1 chitin (caps), 2 glow
for (x, y, h, cr, seed) in ((0.0, 0.0, 1.9, 0.85, 1), (0.75, 0.35, 1.2, 0.55, 2), (-0.55, 0.5, 0.85, 0.45, 3), (0.35, -0.6, 0.6, 0.32, 4)):
    sr = cr * 0.32
    def scf(x_, y_, z_, h=h):
        return mix(hexc('#8a8868'), hexc('#c8c4a0'), sstep(0, h, z_))
    # bloated stem
    faceted(a, [(sr * 1.5, 0.0), (sr * 1.7, h * 0.12), (sr * 1.25, h * 0.45), (sr * 1.0, h * 0.85), (0.0, h * 0.9)], 8, scf, 0, off=(x, y, 0))
    # gills glowing faintly under the cap
    disc(a, (x, y, h * 0.84), cr * 0.92, cr * 0.92, hexc('#5a8a30'), 2, seg=10, down=True)
    # the domed cap
    bcf = blotch(seed, 3.0)
    def ccf(x_, y_, z_, bcf=bcf):
        return mix(ROT1, PET1, sstep(-0.2, 0.5, bcf(x_, y_, z_)) * 0.7)
    faceted(a, [(cr, h * 0.84), (cr * 1.02, h * 0.9), (cr * 0.85, h * 1.04), (cr * 0.5, h * 1.13), (0.0, h * 1.16)], 10, ccf, 1, off=(x, y, 0), cap_bottom=False)
    # glowing spots on the cap
    rs = random.Random(seed * 13)
    for k in range(5 if cr > 0.5 else 3):
        ang = rs.uniform(0, math.tau)
        el = rs.uniform(0.35, 0.95)
        rr = cr * math.cos(el * 1.2) * 0.95
        zz = h * 0.9 + (h * 1.16 - h * 0.9) * math.sin(el * 1.3)
        ball(a, cr * rs.uniform(0.09, 0.14), (x + math.cos(ang) * rr, y + math.sin(ang) * rr, zz), TOX, 2, steps=3, seg=6, squash=0.4)
make_obj("W7_Toadstools_Mesh", a, [M_PLANT, M_CHITIN, M_GLOW], C7, parent=r)

# ---------------------------------------------------------------- mossy stump / root knot (block)
r = root7("W7_Stump")
a = Acc()   # 0 bark, 1 moss (stone mat, moss colours), 2 glow
def stump_cf(x, y, z):
    n = noise.noise(Vector((x * 4.0, y * 4.0, z * 1.5)))
    return mix(BARK0, BARK2, sstep(-0.3, 0.6, n) * 0.8 + sstep(0.0, 1.2, z) * 0.2)
faceted(a, [(0.95, 0.0), (0.85, 0.25), (0.7, 0.6), (0.68, 1.0), (0.66, 1.18)], 9, stump_cf, 0, cap_top=False)
# the broken jagged top: a ring of splinters
rnd = random.Random(23)
for k in range(9):
    ang = k * math.tau / 9 + rnd.uniform(-0.1, 0.1)
    p = Vector((math.cos(ang) * 0.6, math.sin(ang) * 0.6, 1.1))
    cone(a, p, (math.cos(ang) * 0.15, math.sin(ang) * 0.15, 1), rnd.uniform(0.2, 0.55), 0.13, BARK1, BARK2, 0, seg=4)
# hollow, rotten inside with a glowing pool of rot
disc(a, (0, 0, 0.98), 0.62, 0.62, hexc('#4a7a1e'), 2, seg=9)
# moss drape over one side of the rim
v, f, c = rock(7.1, radius=0.5, sub=1, rough=0.3, squash=(1.3, 0.8, 0.35), flat_bottom=-0.5, c_top=MOSS2, c_side=MOSS1, c_low=MOSS0, moss=0.0)
a.add(v, f, c, 1, off=(0.35, 0.3, 1.1))
# roots
for k in range(6):
    ang = k * math.tau / 6 + 0.5
    d = Vector((math.cos(ang), math.sin(ang), 0))
    limb(a, [d * 0.7 + Vector((0, 0, 0.35)), d * 1.05 + Vector((0, 0, 0.12)), d * 1.3 + Vector((0, 0, -0.04))], [0.14, 0.09, 0.03], BARK1, BARK0, 0, seg=5)
# fungus cluster glowing on the side
for k in range(5):
    ang = -1.2 + k * 0.18
    p = Vector((math.cos(ang) * 0.82, math.sin(ang) * 0.82, 0.3 + k * 0.08))
    limb(a, [p, p + Vector((math.cos(ang) * 0.08, math.sin(ang) * 0.08, 0.14))], [0.02, 0.015], hexc('#9a9878'), hexc('#c8c4a0'), 0, seg=4)
    ball(a, 0.07, tuple(p + Vector((math.cos(ang) * 0.1, math.sin(ang) * 0.1, 0.17))), VIO, 2, steps=3, seg=6, squash=0.45)
make_obj("W7_Stump_Mesh", a, [M_STONE, M_STONE, M_GLOW], C7, parent=r)

# ---------------------------------------------------------------- swamp rock (rock)
r = root7("W7_BogRock")
a = Acc()
v, f, c = rock(5.3, radius=1.0, sub=2, rough=0.3, squash=(1.15, 1.0, 0.62), flat_bottom=-0.45,
               c_top=MOSS1, c_side=hexc('#3a3a2c'), c_low=hexc('#1c1c14'), moss=0.35)
a.add(v, f, c, 0)
# slime drips and a couple of toxic glints in the cracks
for (ang, h) in ((0.5, 0.2), (2.2, 0.1), (4.0, 0.25)):
    p = Vector((math.cos(ang) * 1.02, math.sin(ang) * 0.9, h))
    limb(a, [p + Vector((0, 0, 0.25)), p, p + Vector((math.cos(ang) * 0.05, math.sin(ang) * 0.05, -0.3))], [0.035, 0.04, 0.02], TOXD, TOX, 1, seg=4)
for (ang, s) in ((1.2, 0.09), (3.3, 0.07), (5.2, 0.08)):
    p = Vector((math.cos(ang) * 0.75, math.sin(ang) * 0.7, 0.42))
    limb(a, [p, p + Vector((0, 0, 0.12))], [0.02, 0.016], hexc('#9a9878'), hexc('#c8c4a0'), 0, seg=4)
    ball(a, s, tuple(p + Vector((0, 0, 0.15))), PET1, 0, steps=3, seg=6, squash=0.5)
make_obj("W7_BogRock_Mesh", a, [M_STONE, M_GLOW], C7, parent=r)

# ---------------------------------------------------------------- reeds and cattails (edge)
r = root7("W7_Reeds")
a = Acc()   # 0 leaf, 1 plant, 2 glow
rnd = random.Random(31)
for k in range(11):
    ang = rnd.uniform(0, math.tau)
    p = (math.cos(ang) * rnd.uniform(0, 0.25), math.sin(ang) * rnd.uniform(0, 0.25), 0)
    d = (math.cos(ang) * 0.25, math.sin(ang) * 0.25, 1)
    leaf(a, p, d, (math.cos(ang), math.sin(ang), 0), rnd.uniform(0.8, 1.35), 0.05, MOSS0, hexc('#7a9a3a'), 0, n=4, droop=rnd.uniform(0.1, 0.35), fold=0.0, tipw=0.0)
for k in range(4):
    ang = rnd.uniform(0, math.tau)
    b = Vector((math.cos(ang) * 0.12, math.sin(ang) * 0.12, 0))
    top = b + Vector((math.cos(ang) * 0.15, math.sin(ang) * 0.15, rnd.uniform(1.0, 1.45)))
    limb(a, [b, top], [0.018, 0.012], MOSS0, OLV2, 1, seg=4)
    glow = k % 2 == 0
    faceted(a, [(0.0, 0.0), (0.045, 0.02), (0.05, 0.2), (0.04, 0.26), (0.0, 0.3)], 6, (lambda x, y, z, g=glow: TOX if g else BARK2), 2 if glow else 1, off=tuple(top - Vector((0, 0, 0.34))))
make_obj("W7_Reeds_Mesh", a, [M_LEAF, M_PLANT, M_GLOW], C7, parent=r)

# ---------------------------------------------------------------- glowing fungi (low edge)
r = root7("W7_Fungi")
a = Acc()   # 0 plant, 1 glow
rnd = random.Random(41)
for k in range(6):
    ang = rnd.uniform(0, math.tau); rr = rnd.uniform(0.0, 0.35)
    p = Vector((math.cos(ang) * rr, math.sin(ang) * rr, 0))
    h = rnd.uniform(0.18, 0.5)
    tipp = p + Vector((rnd.uniform(-0.06, 0.06), rnd.uniform(-0.06, 0.06), h))
    limb(a, [p, tipp], [0.03, 0.02], hexc('#8a8868'), hexc('#c8c4a0'), 0, seg=4)
    col = TOX if k % 3 else VIO
    faceted(a, [(0.0, -0.02), (0.11, 0.0), (0.1, 0.04), (0.05, 0.075), (0.0, 0.085)], 7, (lambda x, y, z, col=col: col), 1, off=tuple(tipp))
# a few dark leaves around
for k in range(4):
    ang = k * math.tau / 4 + 0.4
    leaf(a, (0, 0, 0.02), (math.cos(ang), math.sin(ang), 0.5), (0, 0, 1), 0.42, 0.11, MOSS0, MOSS1, 0, n=3, droop=0.4, fold=0.2)
make_obj("W7_Fungi_Mesh", a, [M_PLANT, M_GLOW], C7, parent=r)

# ---------------------------------------------------------------- swamp sprout: drooping rosette with a glowing bud (low edge)
r = root7("W7_Sprout")
a = Acc()   # 0 leaf, 1 plant, 2 glow
for k in range(7):
    ang = k * math.tau / 7
    leaf(a, (0, 0, 0.06), (math.cos(ang), math.sin(ang), 0.75), (0, 0, 1), 0.62, 0.15, MOSS0, MOSS2, 0, droop=0.6, fold=0.25, cmid=TOXD)
limb(a, [(0, 0, 0), (0.04, 0.0, 0.35), (0.0, 0.04, 0.5)], [0.03, 0.025, 0.02], MOSS0, OLV2, 1, seg=4)
ball(a, 0.09, (0.0, 0.04, 0.56), VIO, 2, steps=4, seg=7, squash=1.3)
make_obj("W7_Sprout_Mesh", a, [M_LEAF, M_PLANT, M_GLOW], C7, parent=r)

# ---------------------------------------------------------------- spore pod cluster hung under the island (built pointing +Z)
r = root7("W7_SporePod")
a = Acc()   # 0 plant, 1 glow
limb(a, [(0, 0, 0), (0.05, 0.02, 0.45), (0.0, 0.05, 0.85)], [0.06, 0.045, 0.03], OLV0, OLV1, 0, seg=5)
for (p, s) in (((0.0, 0.05, 0.95), 0.17), ((0.13, -0.05, 0.75), 0.12), ((-0.12, 0.08, 0.68), 0.11), ((0.06, 0.14, 0.52), 0.08), ((-0.05, -0.1, 1.12), 0.09)):
    ball(a, s, p, TOX if s > 0.1 else TOX2, 1, steps=5, seg=8, squash=1.25)
make_obj("W7_SporePod_Mesh", a, [M_PLANT, M_GLOW], C7, parent=r)

# ---------------------------------------------------------------- mossy swamp stele beside the portal
r = root7("W7_Totem")
a = Acc()   # 0 stone, 1 leaf, 2 glow
v, f, c = rock(8.8, radius=0.62, sub=1, rough=0.15, squash=(0.85, 0.7, 1.9), flat_bottom=-0.95, c_top=MOSS1, c_side=hexc('#3c3c30'), c_low=hexc('#1c1c16'), moss=0.55)
a.add(v, f, c, 0, off=(0, 0, 1.12))
for (zz, w) in ((1.5, 0.12), (1.15, 0.09), (0.8, 0.1)):
    ball(a, w, (0, -0.46, zz), TOX, 2, steps=3, seg=6, squash=0.35, M=Matrix.Rotation(math.pi / 2, 3, 'X'))
for k in range(5):
    ang = -0.8 + k * 0.45
    leaf(a, (math.cos(ang) * 0.42, math.sin(ang) * 0.36, 2.05), (math.cos(ang) * 0.15, math.sin(ang) * 0.15, -1), (math.cos(ang), math.sin(ang), 0), 0.9, 0.09, MOSS1, hexc('#8ab840'), 1, n=4, droop=0.05, fold=0.0, tipw=0.3)
make_obj("W7_Totem_Mesh", a, [M_STONE, M_LEAF, M_GLOW], C7, parent=r)

# ---------------------------------------------------------------- erupting thorny root (the hazard spikes; one mesh)
r = root7("W7_Thorn")
a = Acc()
def thorn_cf(t, p):
    return mix(BARK1, TOX, sstep(0.72, 1.0, t))
v, f, c = tube([(0, 0, -0.1), (0.05, 0.02, 0.35), (-0.02, 0.06, 0.7), (-0.12, 0.0, 1.0), (-0.2, -0.05, 1.12)], [0.2, 0.15, 0.1, 0.05, 0.01], seg=6, cfn=thorn_cf)
a.add(v, f, c, 0)
for (h, ang) in ((0.25, 0.3), (0.45, 2.4), (0.62, 4.4), (0.8, 1.4)):
    rr = 0.2 - h * 0.15
    cone(a, (math.cos(ang) * rr * 0.8, math.sin(ang) * rr * 0.8, h), (math.cos(ang), math.sin(ang), 0.6), 0.16, 0.03, BARK1, BONE1, 0, seg=4)
make_obj("W7_Thorn_Mesh", a, [M_CRYSTAL], C7, parent=r)

# =====================================================================================
#  MONSTERS
# =====================================================================================

# ---------------------------------------------------------------- Spore Toad: a squat toad with glowing spore warts
td = root7("W7_Toad")
TDB = (0, 0, 0.28)
def toad_cf(x, y, z):
    n = noise.noise(Vector((x * 6.1, y * 6.1, z * 6.1)))
    back = mix(ROT1, hexc('#2c3418'), sstep(-0.05, 0.35, n))
    return mix(hexc('#565234'), back, sstep(0.14, 0.3, z))
def b_toad(a):
    faceted(a, [(0.0, 0.07), (0.3, 0.09), (0.43, 0.22), (0.41, 0.36), (0.3, 0.5), (0.0, 0.57)], 10, toad_cf, 0, sx=1.0, sy=1.12, off=(0, 0.1, 0))
    faceted(a, [(0.0, 0.1), (0.22, 0.12), (0.31, 0.24), (0.27, 0.37), (0.12, 0.45), (0.0, 0.47)], 10, toad_cf, 0, sx=1.25, sy=0.95, off=(0, -0.28, 0))
    # wide mouth line
    v, f, c = tube([(0.3, -0.38, 0.22), (0.15, -0.53, 0.205), (0.0, -0.57, 0.2), (-0.15, -0.53, 0.205), (-0.3, -0.38, 0.22)], [0.015] * 5, seg=4, cfn=lambda t, p: hexc('#120c10'))
    a.add(v, f, c, 0)
    for sx in (-1, 1):
        ball(a, 0.1, (sx * 0.17, -0.33, 0.44), ROT1, 0, steps=5, seg=8)
        ball(a, 0.075, (sx * 0.19, -0.37, 0.48), TOX2, 2, steps=5, seg=8)
    # spore warts on the back
    rnd = random.Random(7)
    for k in range(12):
        ph = rnd.uniform(0, math.tau)
        th = rnd.uniform(0.45, 1.25)
        dx, dy, dz = math.cos(ph) * math.cos(th), math.sin(ph) * math.cos(th), math.sin(th)
        p = (dx * 0.41, 0.12 + dy * 0.46, 0.3 + dz * 0.26)
        if p[1] < -0.12:
            continue
        ball(a, rnd.uniform(0.04, 0.075), p, TOX, 1, steps=3, seg=6, squash=0.6)
tdb = part(C7, "Body", b_toad, TDB, td, (0, 0, 0), [M_CHITIN, M_GLOW, M_EYE])
def b_sac(a):
    ball(a, 0.13, (0, -0.42, 0.16), mix(TOX2, VIO2, 0.35), 0, steps=5, seg=8, sy=1.1)
part(C7, "Sac", b_sac, (0, -0.4, 0.18), tdb, TDB, [M_GLOW])
for nm, sx in (("LegL", 1), ("LegR", -1)):
    hp = (0.28 * sx, 0.28, 0.24)
    def b(a, sx=sx):
        limb(a, [(0.28 * sx, 0.28, 0.24), (0.52 * sx, 0.04, 0.22), (0.47 * sx, 0.36, 0.08), (0.5 * sx, 0.1, 0.03)], [0.12, 0.09, 0.055, 0.035], hexc('#3a2c3c'), hexc('#4a4a2c'), 0, seg=6)
        ball(a, 0.08, (0.52 * sx, 0.04, 0.025), hexc('#3a3a24'), 0, steps=3, seg=7, squash=0.3, sx=1.2, sy=1.5)
    part(C7, nm, b, hp, td, (0, 0, 0), [M_CHITIN])
for nm, sx in (("ArmL", 1), ("ArmR", -1)):
    sh = (0.2 * sx, -0.3, 0.22)
    def b(a, sx=sx):
        limb(a, [(0.2 * sx, -0.3, 0.22), (0.31 * sx, -0.4, 0.12), (0.29 * sx, -0.5, 0.03)], [0.065, 0.045, 0.03], hexc('#3a2c3c'), hexc('#4a4a2c'), 0, seg=5)
        ball(a, 0.055, (0.3 * sx, -0.53, 0.02), hexc('#3a3a24'), 0, steps=3, seg=6, squash=0.35, sx=1.3, sy=1.2)
    part(C7, nm, b, sh, td, (0, 0, 0), [M_CHITIN])

# ---------------------------------------------------------------- Snapping Plant: a flytrap head on a long stalk
sn = root7("W7_Snapper")
def b_snbody(a):
    faceted(a, [(0.0, 0.0), (0.3, 0.03), (0.42, 0.18), (0.37, 0.36), (0.2, 0.5), (0.0, 0.55)], 8, lambda x, y, z: mix(MUD1, OLV1, sstep(0.0, 0.55, z)), 0)
    for k in range(5):
        ang = k * math.tau / 5 + 0.3
        leaf(a, (math.cos(ang) * 0.25, math.sin(ang) * 0.25, 0.14), (math.cos(ang), math.sin(ang), 0.3), (0, 0, 1), 1.15, 0.3, MOSS0, MOSS2, 1, droop=0.25, fold=0.3, cmid=TOXD)
    for k in range(6):
        ang = k * math.tau / 6
        cone(a, (math.cos(ang) * 0.34, math.sin(ang) * 0.34, 0.3), (math.cos(ang), math.sin(ang), 0.7), 0.22, 0.04, BARK1, BONE1, 3, seg=4)
    for k in range(4):
        ang = k * math.tau / 4 + 1.0
        ball(a, 0.065, (math.cos(ang) * 0.38, math.sin(ang) * 0.38, 0.1), VIO, 2, steps=4, seg=6)
part(C7, "Body", b_snbody, (0, 0, 0), sn, (0, 0, 0), [M_PLANT, M_LEAF, M_GLOW, M_CHITIN])
SNS = (0, 0, 0.45)
def b_stalk(a):
    limb(a, [(0, 0, 0.45), (0, 0.07, 0.85), (0, 0.03, 1.25), (0, -0.08, 1.58), (0, -0.2, 1.8)], [0.12, 0.1, 0.09, 0.085, 0.08], OLV1, OLV2, 0, seg=7)
    for k in range(3):
        ang = k * math.tau / 3 + 0.5
        leaf(a, (math.cos(ang) * 0.06, 0.05 + math.sin(ang) * 0.06, 1.0), (math.cos(ang), math.sin(ang), 0.8), (0, 0, 1), 0.38, 0.12, MOSS0, MOSS2, 1, n=3, droop=0.5, fold=0.2)
stk = part(C7, "Stalk", b_stalk, SNS, sn, (0, 0, 0), [M_PLANT, M_LEAF])
SNH = (0, -0.2, 1.82)
LOB = (0, -0.58, 1.84)
def lobe_cf(x, y, z):
    return mix(ROT1, PET1, sstep(-0.1, 0.6, noise.noise(Vector((x * 5, y * 5, z * 5)))) * 0.6)
def b_snhead(a):
    ball(a, 0.17, (0, -0.22, 1.86), ROT1, 0, steps=5, seg=8)
    bowl(a, LOB, 0.36, 0.4, 0.2, lobe_cf, 0, seg=10, up=False)
    disc(a, (LOB[0], LOB[1], LOB[2] - 0.03), 0.33, 0.37, VIO, 1, seg=10)
    for j in range(11):
        ang = math.pi * (1.15 + 0.7 * j / 10)
        ang = -math.pi * 0.08 - j * (math.pi * 1.16 / 10)
        p = (LOB[0] + 0.36 * math.cos(ang), LOB[1] + 0.4 * math.sin(ang), LOB[2])
        cone(a, p, (-math.cos(ang) * 0.25, -math.sin(ang) * 0.25, 1), 0.13, 0.028, BONE0, BONE1, 2, seg=4)
snh = part(C7, "Head", b_snhead, SNH, stk, SNS, [M_CHITIN, M_GLOW, M_CHITIN])
SNJ = (0, -0.2, 1.88)
def b_snjaw(a):
    bowl(a, (LOB[0], LOB[1], LOB[2] + 0.02), 0.36, 0.4, 0.2, lobe_cf, 0, seg=10, up=True)
    disc(a, (LOB[0], LOB[1], LOB[2] + 0.04), 0.33, 0.37, VIO, 1, seg=10, down=True)
    for j in range(11):
        ang = -math.pi * 0.08 - j * (math.pi * 1.16 / 10)
        p = (LOB[0] + 0.36 * math.cos(ang), LOB[1] + 0.4 * math.sin(ang), LOB[2] + 0.02)
        cone(a, p, (-math.cos(ang) * 0.25, -math.sin(ang) * 0.25, -1), 0.13, 0.028, BONE0, BONE1, 2, seg=4)
    # toxic spots on top so the head reads from above
    for (dx, dy, s) in ((0.0, -0.08, 0.06), (0.15, 0.05, 0.05), (-0.15, 0.05, 0.05), (0.1, -0.22, 0.04), (-0.1, -0.22, 0.04)):
        ball(a, s, (LOB[0] + dx, LOB[1] + dy, LOB[2] + 0.2 - (dx * dx + dy * dy) * 0.9), TOX, 3, steps=3, seg=6, squash=0.4)
part(C7, "Jaw", b_snjaw, SNJ, snh, SNH, [M_CHITIN, M_GLOW, M_CHITIN, M_GLOW])

# ---------------------------------------------------------------- Bog Zombie: a hunched corpse of mud, moss and roots
zb = root7("W7_Zombie")
ZBH = (0, 0.05, 0.72)
def b_zhips(a):
    v, f, c = rock(3.1, radius=0.27, sub=1, rough=0.2, squash=(1.2, 0.9, 0.8), flat_bottom=-2, c_top=MUD2, c_side=MUD1, c_low=MUD0, moss=0.0)
    a.add(v, f, c, 0, off=(0, 0.05, 0.74))
    for k in range(7):
        ang = k * math.tau / 7 + 0.2
        leaf(a, (math.cos(ang) * 0.27, 0.05 + math.sin(ang) * 0.22, 0.72), (math.cos(ang) * 0.2, math.sin(ang) * 0.2, -1), (math.cos(ang), math.sin(ang), 0), 0.4, 0.07, MOSS1, MOSS0, 1, n=3, droop=0.05, fold=0.0, tipw=0.3)
zh = part(C7, "Hips", b_zhips, ZBH, zb, (0, 0, 0), [M_STONE, M_LEAF], smooth=False)
for nm, sx in (("LegL", 1), ("LegR", -1)):
    hp = (0.17 * sx, 0.05, 0.7)
    def b(a, sx=sx):
        limb(a, [(0.17 * sx, 0.05, 0.72), (0.22 * sx, -0.06, 0.42), (0.2 * sx, 0.06, 0.15), (0.21 * sx, -0.02, 0.05)], [0.12, 0.1, 0.085, 0.08], MUD2, MUD0, 0, seg=6)
        ball(a, 0.11, (0.21 * sx, -0.08, 0.05), MUD1, 0, steps=4, seg=7, squash=0.5, sy=1.4)
    part(C7, nm, b, hp, zh, ZBH, [M_STONE])
ZBT = (0, 0.02, 0.85)
def b_ztorso(a):
    v, f, c = rock(2.2, radius=0.36, sub=2, rough=0.22, squash=(1.2, 0.85, 1.0), flat_bottom=-2, c_top=hexc('#3c4a1e'), c_side=MUD1, c_low=MUD0, moss=0.3)
    a.add(v, f, c, 0, M=Matrix.Rotation(0.35, 3, 'X'), off=(0, -0.05, 1.12))
    # the rotten heart glowing through the ribs
    ball(a, 0.11, (0, -0.33, 1.08), TOX, 2, steps=5, seg=8)
    for k in range(4):
        z = 0.96 + k * 0.085
        pts = []
        for j in range(7):
            u = -1 + j / 3.0
            ang = u * 1.15
            pts.append((0.27 * math.sin(ang) * (1 - k * 0.06), -0.37 + 0.13 * (1 - math.cos(ang)) + k * 0.025, z + 0.02 * abs(u)))
        v, f, c = tube(pts, [0.024] * 7, seg=4, cfn=lambda t, p: mix(BONE0, BONE1, 0.5))
        a.add(v, f, c, 1)
    # moss hanging off the shoulders
    rnd = random.Random(5)
    for k in range(8):
        sx = 1 if k % 2 else -1
        p = (sx * rnd.uniform(0.18, 0.36), rnd.uniform(-0.15, 0.2), rnd.uniform(1.25, 1.36))
        leaf(a, p, (sx * 0.2, 0.1, -1), (sx, 0, 0), rnd.uniform(0.3, 0.55), 0.06, MOSS2, MOSS0, 3, n=3, droop=0.05, fold=0.0, tipw=0.3)
    # rot mushrooms on one shoulder
    for (p, s) in (((0.28, 0.05, 1.38), 0.08), ((0.36, -0.02, 1.33), 0.06), ((0.22, 0.14, 1.35), 0.05)):
        limb(a, [p, (p[0], p[1], p[2] + s * 1.2)], [0.02, 0.015], BONE0, BONE1, 1, seg=4)
        ball(a, s, (p[0], p[1], p[2] + s * 1.4), PET1, 4, steps=3, seg=7, squash=0.5)
zt = part(C7, "Torso", b_ztorso, ZBT, zh, ZBH, [M_STONE, M_CHITIN, M_GLOW, M_LEAF, M_CHITIN], smooth=False)
ZBHD = (0, -0.22, 1.36)
def b_zhead(a):
    v, f, c = rock(6.6, radius=0.17, sub=1, rough=0.18, squash=(0.95, 1.1, 0.95), flat_bottom=-2, c_top=hexc('#4a4a2a'), c_side=MUD2, c_low=MUD1, moss=0.0)
    a.add(v, f, c, 0, off=(0, -0.34, 1.46))
    for sx in (-1, 1):
        ball(a, 0.038, (sx * 0.07, -0.49, 1.49), TOX2, 1, steps=4, seg=6)
    v, f, c = rock(6.9, radius=0.1, sub=1, rough=0.15, squash=(1.0, 1.0, 0.6), flat_bottom=-2, c_top=MUD2, c_side=MUD1, c_low=MUD0, moss=0.0)
    a.add(v, f, c, 0, off=(0, -0.42, 1.33))
    for k in range(4):
        ang = k * math.tau / 4 + 0.3
        leaf(a, (math.cos(ang) * 0.05, -0.32 + math.sin(ang) * 0.05, 1.6), (math.cos(ang) * 0.4, math.sin(ang) * 0.4, 1), (math.cos(ang), math.sin(ang), 0), 0.28, 0.05, MOSS0, MOSS2, 2, n=3, droop=0.25, fold=0.0)
part(C7, "Head", b_zhead, ZBHD, zt, ZBT, [M_STONE, M_EYE, M_LEAF], smooth=False)
for nm, sx in (("ArmL", 1), ("ArmR", -1)):
    sh = (0.36 * sx, -0.06, 1.3)
    big = sx < 0
    def b(a, sx=sx, big=big):
        k = 1.25 if big else 1.0
        limb(a, [(0.36 * sx, -0.06, 1.3), (0.47 * sx, -0.2, 0.98), (0.44 * sx, -0.34, 0.68)], [0.09 * k, 0.075 * k, 0.06 * k], MUD2, MUD1, 0, seg=6)
        if big:
            v, f, c = rock(9.4, radius=0.15, sub=1, rough=0.25, squash=(1.0, 1.0, 1.2), flat_bottom=-2, c_top=MOSS1, c_side=MUD2, c_low=MUD0, moss=0.0)
            a.add(v, f, c, 0, off=(0.44 * sx, -0.38, 0.6))
        else:
            ball(a, 0.07, (0.44 * sx, -0.37, 0.64), MUD1, 0, steps=4, seg=6)
        for j in range(3):
            o = (j - 1) * 0.06
            cone(a, (0.44 * sx + o, -0.42, 0.58 if big else 0.6), (o * 2, -0.6, -1), 0.17 if big else 0.13, 0.025, BONE0, BONE1, 1, seg=4)
        leaf(a, (0.46 * sx, -0.18, 1.0), (0, 0.15, -1), (sx, 0, 0), 0.38, 0.06, MOSS2, MOSS0, 2, n=3, droop=0.05, fold=0.0, tipw=0.3)
    part(C7, nm, b, sh, zt, ZBT, [M_STONE, M_CHITIN, M_LEAF], smooth=False)

# ---------------------------------------------------------------- Swarm Flies: six bloated glowing flies on their own parts
fl = root7("W7_Flies")
FLIES = [(0.0, 0.0, 1.35, 1.0), (0.34, 0.18, 1.12, 0.85), (-0.32, 0.12, 1.55, 0.85), (0.2, -0.3, 1.72, 0.8), (-0.24, -0.26, 1.06, 0.8), (0.06, 0.36, 1.78, 0.75)]
for i, (x, y, z, s) in enumerate(FLIES):
    nm = "Fly" + "ABCDEF"[i]
    def b(a, P=Vector((x, y, z)), s=s * 1.15):
        ball(a, 0.09 * s, P + Vector((0, 0.1 * s, -0.01)), TOX, 1, steps=5, seg=8, sy=1.4)
        ball(a, 0.062 * s, P + Vector((0, -0.02 * s, 0.01)), ROT0, 0, steps=4, seg=7)
        ball(a, 0.048 * s, P + Vector((0, -0.095 * s, 0.0)), ROT0, 0, steps=4, seg=6)
        for sx in (-1, 1):
            ball(a, 0.03 * s, P + Vector((sx * 0.036 * s, -0.115 * s, 0.018 * s)), VIO, 2, steps=3, seg=6)
            leaf(a, P + Vector((sx * 0.025 * s, -0.01 * s, 0.05 * s)), (sx * 0.75, 0.55, 0.3), (0, 0, 1), 0.24 * s, 0.075 * s, hexc('#b8c8c0'), hexc('#6a8a7a'), 3, n=3, droop=0.0, fold=0.0)
            for j in range(2):
                limb(a, [P + Vector((sx * 0.03 * s, (j * 0.05 - 0.04) * s, -0.03 * s)), P + Vector((sx * 0.08 * s, (j * 0.07 - 0.05) * s, -0.11 * s))], [0.008, 0.005], ROT0, ROT1, 0, seg=3)
    part(C7, nm, b, (x, y, z), fl, (0, 0, 0), [M_CHITIN, M_GLOW, M_EYE, M_LEAF])

# =====================================================================================
#  BOSSES
# =====================================================================================

# ---------------------------------------------------------------- MOTHER BLOOM: a huge carnivorous flower on a root bulb
mb = root7("W7_MotherBloom")
def b_mbbody(a):
    def cf(x, y, z):
        n = noise.noise(Vector((x * 2.3, y * 2.3, z * 2.3)))
        c = mix(MUD1, OLV2, sstep(0.0, 1.4, z))
        return mix(c, ROT2, sstep(0.2, 0.45, n) * 0.65)
    faceted(a, [(0.0, 0.0), (0.95, 0.05), (1.12, 0.35), (1.05, 0.72), (0.8, 1.05), (0.52, 1.32), (0.42, 1.58), (0.0, 1.64)], 12, cf, 0)
    rnd = random.Random(3)
    for k in range(8):
        ang = k * math.tau / 8 + 0.2
        d = Vector((math.cos(ang), math.sin(ang), 0)); s = Vector((-d.y, d.x, 0))
        w = rnd.uniform(-0.25, 0.25)
        pts = [d * 0.75 + Vector((0, 0, 0.4)), d * 1.4 + s * w + Vector((0, 0, 0.3)), d * 2.0 - s * w + Vector((0, 0, 0.1)), d * 2.45 + Vector((0, 0, 0.0))]
        limb(a, pts, [0.22, 0.16, 0.1, 0.02], MUD1, OLV1, 0, seg=6)
        for t in (0.35, 0.65):
            p = Vector(pts[1]).lerp(Vector(pts[2]), t)
            cone(a, p, (d.x * 0.3 + s.x * 0.8 * (1 if t < 0.5 else -1), d.y * 0.3 + s.y * 0.8 * (1 if t < 0.5 else -1), 0.6), 0.28, 0.05, BARK1, BONE1, 3, seg=4)
    for k in range(7):
        ang = k * math.tau / 7 + 0.45
        leaf(a, (math.cos(ang) * 0.85, math.sin(ang) * 0.85, 0.35), (math.cos(ang), math.sin(ang), 0.45), (0, 0, 1), 1.7, 0.5, MOSS0, MOSS2, 1, droop=0.4, fold=0.3, cmid=TOXD)
    for k in range(12):
        ph = rnd.uniform(0, math.tau); z = rnd.uniform(0.25, 1.15)
        rr = 1.12 - abs(z - 0.5) * 0.45
        ball(a, rnd.uniform(0.06, 0.12), (math.cos(ph) * rr, math.sin(ph) * rr, z), TOX, 2, steps=3, seg=6, squash=0.55)
mbb = part(C7, "Body", b_mbbody, (0, 0, 0), mb, (0, 0, 0), [M_PLANT, M_LEAF, M_GLOW, M_CHITIN])
MBH = Vector((0, 0, 1.6))
TILT = Matrix.Rotation(0.55, 3, 'X')
def tp(p):
    return MBH + TILT @ Vector(p)
def b_mbhead(a):
    def cf(x, y, z):
        return mix(OLV1, ROT1, sstep(1.5, 2.2, z))
    v, f, c = lathe([(0.0, -0.12), (0.42, -0.05), (0.7, 0.22), (0.82, 0.42)], seg=12, cfn=lambda x, y, z: mix(OLV1, ROT1, sstep(-0.1, 0.4, z)), cap_bottom=True, cap_top=False)
    a.add(v, f, c, 0, M=TILT, off=MBH)
    # the throat: a glowing disc ringed with teeth, a hot core and stamens
    disc(a, tp((0, 0, 0.36)), 0.74, 0.74, TOXD, 1, seg=12, M=TILT)
    disc(a, tp((0, 0, 0.38)), 0.42, 0.42, TOX, 2, seg=10, M=TILT)
    ball(a, 0.2, tuple(tp((0, 0, 0.36))), TOX2, 2, steps=5, seg=8, squash=0.7, M=TILT)
    for j in range(14):
        ang = j * math.tau / 14
        p = tp((math.cos(ang) * 0.62, math.sin(ang) * 0.62, 0.38))
        d = TILT @ Vector((-math.cos(ang) * 0.5, -math.sin(ang) * 0.5, 1))
        cone(a, p, d, 0.2, 0.04, BONE0, BONE1, 3, seg=4)
    for j in range(6):
        ang = j * math.tau / 6 + 0.25
        b0 = tp((math.cos(ang) * 0.12, math.sin(ang) * 0.12, 0.4))
        b1 = tp((math.cos(ang) * 0.3, math.sin(ang) * 0.3, 0.85))
        b2 = tp((math.cos(ang) * 0.42, math.sin(ang) * 0.42, 1.02))
        limb(a, [b0, b1, b2], [0.035, 0.025, 0.02], OLV2, VIO2, 0, seg=4)
        ball(a, 0.07, tuple(b2), VIO, 2, steps=4, seg=6)
mbh = part(C7, "Head", b_mbhead, tuple(MBH), mbb, (0, 0, 0), [M_PLANT, M_GLOW, M_EYE, M_CHITIN])
PETAL_ANG = [k * math.tau / 6 + math.pi / 6 for k in range(6)]
for k, ang in enumerate(PETAL_ANG):
    base_l = Vector((math.cos(ang) * 0.78, math.sin(ang) * 0.78, 0.4))
    pv = tp(base_l)
    def b(a, ang=ang, base_l=base_l):
        d = TILT @ Vector((math.cos(ang), math.sin(ang), 0.55))
        up = TILT @ Vector((0, 0, 1))
        acc = Acc()
        leaf(acc, Vector((0, 0, 0)), d, up, 1.55, 0.62, PET0, PET2, 0, n=6, droop=0.42, fold=-0.25, tipw=0.08)
        a.add([v + tp(base_l) for v in acc.v], acc.f, acc.c, 0)
        # a glowing vein down the middle and two spots near the tip
        acc2 = Acc()
        leaf(acc2, Vector((0, 0, 0)) + up * 0.02, d, up, 1.4, 0.06, TOXD, TOX, 1, n=6, droop=0.42, fold=0.0)
        a.add([v + tp(base_l) for v in acc2.v], acc2.f, acc2.c, 1)
    part(C7, "Petal" + "ABCDEF"[k], b, tuple(pv), mbh, tuple(MBH), [M_LEAF, M_GLOW])
for nm, sx in (("VineL", 1), ("VineR", -1)):
    vb = (0.85 * sx, -0.2, 0.95)
    def b(a, sx=sx):
        pts = [(0.85 * sx, -0.2, 0.95), (1.35 * sx, -0.45, 1.5), (1.45 * sx, -0.95, 2.05), (1.15 * sx, -1.35, 2.25), (0.9 * sx, -1.5, 2.0)]
        limb(a, pts, [0.15, 0.13, 0.1, 0.08, 0.05], OLV1, OLV2, 0, seg=6)
        for t in (0.2, 0.45, 0.7):
            i = int(t * 4); p = Vector(pts[i]).lerp(Vector(pts[i + 1]), t * 4 - i)
            cone(a, p, (sx * 0.6, 0.3, 0.6), 0.22, 0.04, BARK1, BONE1, 1, seg=4)
            cone(a, p, (-sx * 0.3, 0.6, -0.5), 0.18, 0.035, BARK1, BONE1, 1, seg=4)
        ball(a, 0.16, pts[-1], TOX, 2, steps=5, seg=8, squash=1.2)
    part(C7, nm, b, vb, mbb, (0, 0, 0), [M_PLANT, M_CHITIN, M_GLOW])

# ---------------------------------------------------------------- THE BOG HAG: a witch riding a cauldron on stilt legs
bh = root7("W7_BogHag")
BHB = (0, 0.05, 1.62)
def b_bhbody(a):
    def icf(x, y, z):
        n = noise.noise(Vector((x * 3, y * 3, z * 3)))
        return mix(IRON0, IRON2, sstep(1.2, 2.5, z) * 0.6 + sstep(0.2, 0.6, n) * 0.25)
    faceted(a, [(0.0, 1.15), (0.5, 1.18), (0.86, 1.42), (1.0, 1.78), (0.94, 2.12), (0.8, 2.3), (0.86, 2.38), (0.8, 2.42)], 12, icf, 0, cap_top=False)
    # bubbling brew
    disc(a, (0, 0, 2.3), 0.79, 0.79, TOX, 1, seg=12)
    rnd = random.Random(9)
    for k in range(7):
        ang = rnd.uniform(0, math.tau); rr = rnd.uniform(0.1, 0.6)
        ball(a, rnd.uniform(0.06, 0.13), (math.cos(ang) * rr, math.sin(ang) * rr, 2.31), TOX2, 1, steps=3, seg=6, squash=0.6)
    # drips down the sides
    for ang in (0.4, 1.9, 2.9, 4.4, 5.5):
        p0 = Vector((math.cos(ang) * 0.86, math.sin(ang) * 0.86, 2.38))
        limb(a, [p0, p0 + Vector((math.cos(ang) * 0.12, math.sin(ang) * 0.12, -0.25)), p0 + Vector((math.cos(ang) * 0.14, math.sin(ang) * 0.14, -0.45 - (ang % 1) * 0.3))], [0.05, 0.04, 0.025], TOX, TOXD, 1, seg=4)
    # bones in the brew
    limb(a, [(0.3, 0.2, 2.1), (0.55, 0.35, 2.7)], [0.05, 0.045], BONE0, BONE1, 2, seg=5)
    ball(a, 0.07, (0.57, 0.37, 2.74), BONE1, 2, steps=3, seg=6)
    # the hag's hunched cloak rising from the back of the pot
    def ccf(x, y, z):
        n = noise.noise(Vector((x * 4, y * 4, z * 2)))
        return mix(CLO0, CLO1, sstep(-0.3, 0.5, n) * 0.8)
    faceted(a, [(0.5, 2.15), (0.56, 2.55), (0.46, 2.85), (0.3, 3.0), (0.0, 3.06)], 9, ccf, 2, M=Matrix.Rotation(0.32, 3, 'X'), off=(0, 0.35, 0), sx=1.15)
    for k in range(9):
        ang = math.pi * 0.1 + k * math.pi * 0.8 / 8
        p = (math.cos(ang) * 0.6, 0.28 + math.sin(ang) * 0.42, 2.45)
        leaf(a, p, (math.cos(ang) * 0.3, math.sin(ang) * 0.3, -1), (math.cos(ang), math.sin(ang), 0), rnd.uniform(0.35, 0.6), 0.1, CLO1, CLO0, 3, n=3, droop=0.05, fold=0.0, tipw=0.35)
    # charms on a string across the chest
    for k in range(4):
        x = (k - 1.5) * 0.18
        ball(a, 0.055, (x, -0.12 - abs(x) * 0.2, 2.68 - abs(x) * 0.25), VIO, 4, steps=4, seg=6)
    # hip joints on the pot's sides
    for sx in (-1, 1):
        ball(a, 0.2, (sx * 0.92, 0.1, 1.62), BARK1, 5, steps=4, seg=7)
bhb = part(C7, "Body", b_bhbody, BHB, bh, (0, 0, 0), [M_IRON, M_GLOW, M_CLOTH, M_CLOTH, M_EYE, M_STONE])
BHH = (0, 0.12, 2.95)
def b_bhhead(a):
    ball(a, 0.21, (0, -0.02, 3.1), SKIN0, 0, steps=5, seg=8, squash=1.1)
    cone(a, (0, -0.2, 3.1), (0, -1, -0.45), 0.34, 0.06, SKIN0, SKIN1, 0, seg=5)
    ball(a, 0.07, (0, -0.16, 2.92), SKIN0, 0, steps=3, seg=6)
    for sx in (-1, 1):
        ball(a, 0.042, (sx * 0.085, -0.19, 3.17), TOX2, 1, steps=4, seg=6)
    rnd = random.Random(21)
    for k in range(9):
        ang = math.pi * 0.15 + k * math.pi * 0.7 / 8
        p = (math.cos(ang) * 0.17, math.sin(ang) * 0.14 + 0.02, 3.25)
        leaf(a, p, (math.cos(ang) * 0.35, math.sin(ang) * 0.35, -1), (math.cos(ang), math.sin(ang), 0), rnd.uniform(0.5, 0.85), 0.07, hexc('#2a3a1c'), hexc('#58702c'), 2, n=4, droop=0.06, fold=0.0, tipw=0.3)
    # the crooked witch hat
    faceted(a, [(0.0, 3.26), (0.66, 3.28), (0.7, 3.3), (0.0, 3.32)], 12, lambda x, y, z: CLO0, 3, M=Matrix.Rotation(-0.12, 3, 'X'), off=(0, 0.0, -0.32))
    v, f, c = tube([(0, 0.02, 3.28), (0, 0.06, 3.6), (0, 0.16, 3.88), (0, 0.4, 4.08), (0, 0.66, 4.02)], [0.3, 0.22, 0.13, 0.06, 0.012], seg=8, cfn=lambda t, p: mix(CLO0, CLO1, t * 0.6))
    a.add(v, f, c, 3)
    band = [(math.cos(k * math.tau / 12) * 0.3, 0.02 + math.sin(k * math.tau / 12) * 0.3, 3.34) for k in range(13)]
    v, f, c = tube(band, [0.035] * 13, seg=4, cfn=lambda t, p: TOX, cap=False)
    a.add(v, f, c, 1)
part(C7, "Head", b_bhhead, BHH, bhb, BHB, [M_CHITIN, M_EYE, M_LEAF, M_CLOTH])
for nm, sx in (("ArmL", 1), ("ArmR", -1)):
    sh = (0.42 * sx, 0.12, 2.78)
    def b(a, sx=sx):
        limb(a, [(0.42 * sx, 0.12, 2.78), (0.78 * sx, -0.2, 2.5), (0.86 * sx, -0.66, 2.58)], [0.1, 0.075, 0.055], CLO1, SKIN0, 0, seg=6)
        for j in range(4):
            o = (j - 1.5) * 0.045
            cone(a, (0.86 * sx + o, -0.7, 2.58), (o * 3, -1, 0.15 - j * 0.1), 0.22, 0.02, SKIN0, BONE1, 1, seg=4)
        if sx > 0:
            # a hex orb floating over the palm
            ball(a, 0.13, (0.88, -0.78, 2.82), VIO, 2, steps=5, seg=8)
        else:
            # the long ladle she flings brew with
            limb(a, [(-0.88, -0.45, 3.2), (-0.86, -0.7, 2.58), (-0.8, -1.05, 1.85)], [0.04, 0.04, 0.035], BARK1, BARK2, 3, seg=5)
            bowl(a, (-0.8, -1.12, 1.78), 0.2, 0.2, 0.14, lambda x, y, z: BONE0, 1, seg=8, up=False)
            disc(a, (-0.8, -1.12, 1.76), 0.18, 0.18, TOX, 2, seg=8)
    part(C7, nm, b, sh, bhb, BHB, [M_CLOTH, M_CHITIN, M_EYE, M_STONE])
for nm, sx in (("LegL", 1), ("LegR", -1)):
    hp = (0.92 * sx, 0.1, 1.62)
    def b(a, sx=sx):
        hip = Vector((0.92 * sx, 0.1, 1.62)); knee = Vector((1.15 * sx, -0.4, 0.98)); ankle = Vector((1.0 * sx, 0.3, 0.34)); foot = Vector((1.0 * sx, 0.0, 0.06))
        limb(a, [hip, (hip + knee) / 2 + Vector((0.08 * sx, 0, 0.05)), knee], [0.15, 0.11, 0.12], BARK2, BARK1, 0, seg=6)
        limb(a, [knee, (knee + ankle) / 2 + Vector((0.05 * sx, 0, 0)), ankle], [0.11, 0.07, 0.08], BARK1, BARK0, 0, seg=6)
        limb(a, [ankle, foot], [0.08, 0.07], BARK0, BARK1, 0, seg=5)
        ball(a, 0.14, tuple(knee), BARK2, 0, steps=4, seg=7)
        for (dx, dy) in ((0.22, -0.5), (-0.1, -0.55), (0.06, 0.4)):
            tipp = foot + Vector((dx * sx, dy, -0.04))
            limb(a, [foot, tipp], [0.06, 0.035], BARK1, BARK0, 0, seg=4)
            cone(a, tipp, (dx * sx, dy, -0.15), 0.16, 0.035, BONE0, BONE1, 1, seg=4)
        for t in (0.3, 0.55, 0.8):
            p = knee.lerp(ankle, t)
            ball(a, 0.045, tuple(p + Vector((0, -0.07, 0))), TOX, 2, steps=3, seg=6, squash=0.6)
    part(C7, nm, b, hp, bh, (0, 0, 0), [M_STONE, M_CHITIN, M_GLOW])

# =====================================================================================
#  EXPORT
# =====================================================================================
nf = sum(len(o.data.polygons) for o in C7.all_objects if o.type == 'MESH')
size = export(C7, "w7.glb")
roots = [o.name for o in C7.objects if o.parent is None]
faces = {}
for rt in roots:
    ob = bpy.data.objects[rt]
    n = 0
    for ch in ob.children_recursive:
        if ch.type == 'MESH':
            n += len(ch.data.polygons)
    faces[rt] = n
print({"size": size, "faces": nf, "roots": roots, "per_root": faces})
