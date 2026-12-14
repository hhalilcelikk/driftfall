# Driftfall world pack 10: VOIDHEART (shattered void rock) - props, four monsters and two bosses.
# Run inside Blender (headless is fine):
#   cd <project> && DRIFTFALL_DIR=<project> python3 -c "import bpy; exec(open('blender/build_w10.py').read())"
# Writes assets/models/w10.glb. Z-up, characters face -Y, vertex colours, DF_* materials,
# multi-part monsters split at their joints (object origin = pivot) for procedural animation.

import os
_DIR = os.environ.get("DRIFTFALL_DIR", "/Users/halilcelik/Documents/Driftfall")
exec(open(os.path.join(_DIR, "blender", "lib_build.py")).read(), globals())

import random

def part(coll, name, builder, pivot, parent, parent_pivot, mats, smooth=True):
    acc = Acc()
    builder(acc)
    return make_obj(name, acc, mats, coll, smooth=smooth, parent=parent, pivot=pivot, parent_pivot=parent_pivot)

def faceted(acc, profile, seg, cfn, mi=0, M=None, off=None, sx=1.0, sy=1.0, phase=0.0, cap_bottom=True, cap_top=True):
    v, f, c = lathe(profile, seg=seg, cfn=cfn, sx=sx, sy=sy, phase=phase, cap_bottom=cap_bottom, cap_top=cap_top)
    acc.add(v, f, c, mi, M=M, off=off)

def ball(acc, r, center, col, mi=0, steps=6, seg=10, squash=1.0, sx=1.0, sy=1.0):
    v, f, c = lathe(sphere_profile(r, steps, squash=squash), seg=seg, cfn=lambda x, y, z: col, sx=sx, sy=sy)
    acc.add(v, f, c, mi, off=center)

def limb(acc, pts, radii, c0, c1, mi=0, seg=6):
    v, f, c = tube(pts, radii, seg=seg, cfn=lambda t, p: mix(c0, c1, t))
    acc.add(v, f, c, mi)

def shard(acc, base, direction, L, R, c0, c1, mi=1, seg=3):
    v, f, c = crystal(L, R, c0, c1, seg=seg)
    acc.add(v, f, c, mi, M=rot_to(direction), off=base)

def disc(acc, R, cfn, mi, sx=1.0, sy=1.0, M=None, off=None, rings=(0.0, 0.2, 0.45, 0.7, 0.9, 1.0)):
    """flat glowing disc in the XY plane, both faces (double sided)"""
    prof = [(R * k, 0.0) for k in rings]
    v, f, c = lathe(prof, seg=12, cfn=cfn, sx=sx, sy=sy, cap_bottom=False, cap_top=False)
    acc.add(v, f, c, mi, M=M, off=off)
    v, f, c = lathe(list(reversed(prof)), seg=12, cfn=cfn, sx=sx, sy=sy, cap_bottom=False, cap_top=False)
    acc.add(v, f, c, mi, M=M, off=off)

# ---------------------------------------------------------------- palette: black glass, magenta and violet fire
OB0, OB1, OB2, OB3 = hexc('#06030a'), hexc('#140b20'), hexc('#2b1a42'), hexc('#4a3170')
MG0, MG1 = hexc('#7a0f66'), hexc('#ff8fe9')
VI0, VI1 = hexc('#3a1a8a'), hexc('#b890ff')
PINK, HOT, WH = hexc('#ff3dc8'), hexc('#ff7ae6'), hexc('#fff2fc')

clear_coll("EXP_w10")
C = new_coll("EXP_w10")
_x = [0.0]
def root(name):
    _x[0] += 8.0
    return empty(name, C, (_x[0], 300, 0))

# =====================================================================================
#  PROPS
# =====================================================================================
# tall obsidian monolith with glowing runes
r = root("W10_Monolith")
a = Acc()
MONO = [(0.0, 1.0), (1.6, 0.93), (3.4, 0.74), (4.25, 0.52), (4.7, 0.0)]
def mono_r(z):
    for (z0, r0), (z1, r1) in zip(MONO, MONO[1:]):
        if z0 <= z <= z1:
            return r0 + (r1 - r0) * (z - z0) / (z1 - z0)
    return 0.3
rnd = random.Random(11)
faceted(a, [(0.0, -0.2), (1.0, -0.2), (1.0, 0.0), (0.93, 1.6), (0.74, 3.4), (0.52, 4.25), (0.0, 4.7)], 4,
        lambda x, y, z: mix(OB0, OB2, sstep(0.0, 4.4, z) * 0.9 + 0.1 * rnd.random()), 0, phase=math.pi / 4, sx=1.0, sy=0.66)
glyphs = [(0.9, 0.5), (1.6, 0.35), (2.3, 0.55), (3.0, 0.4), (3.7, 0.25)]
for side in (-1, 1):
    for gi, (gz, gw) in enumerate(glyphs):
        rr = mono_r(gz) * 0.7071
        fy = rr * 0.66 + 0.015
        # a column of rune strokes: stem, a cross bar and a diamond
        box(a, 0, side * fy, gz, 0.04, 0.02, 0.2, HOT, 1)
        box(a, (gi % 2 - 0.5) * 0.1, side * fy, gz + 0.1, gw * 0.3, 0.02, 0.035, PINK, 1)
        box(a, 0, side * fy, gz - 0.13, 0.07, 0.02, 0.07, WH, 1, M=Matrix.Rotation(0.785, 3, 'Y'))
    for gi, (gz, gw) in enumerate(glyphs[:5]):
        rr = mono_r(gz) * 0.7071
        fx = rr + 0.015
        box(a, side * fx, 0, gz, 0.02, 0.04, 0.16, HOT, 1)
        box(a, side * fx, 0, gz + 0.08, 0.02, gw * 0.14, 0.03, PINK, 1)
shard(a, (0.55, 0.3, -0.05), (0.5, 0.2, 1), 1.1, 0.14, VI0, VI1, 1)
shard(a, (-0.6, -0.25, -0.05), (-0.5, -0.1, 1), 0.8, 0.12, MG0, MG1, 1)
shard(a, (0.15, -0.55, -0.05), (0.1, -0.6, 1), 0.6, 0.1, VI0, MG1, 1)
make_obj("W10_Monolith_Mesh", a, [M_STONE, M_GLOW], C, parent=r)

# floating shard cluster: a black crystal with hovering pieces
r = root("W10_ShardCluster")
a = Acc()
v, f, c = rock(21.3, radius=0.8, sub=1, squash=(1.0, 1.0, 0.5), flat_bottom=-0.25, c_top=OB3, c_side=OB2, c_low=OB0, moss=0.0)
a.add(v, f, c, 0)
shard(a, (0, 0, 0.0), (0.05, 0.03, 1), 3.2, 0.42, VI0, HOT, 1, seg=5)
shard(a, (0.38, 0.1, 0.05), (0.7, 0.15, 1), 2.0, 0.24, VI0, MG1, 1)
shard(a, (-0.35, -0.12, 0.05), (-0.65, -0.2, 1), 1.7, 0.22, MG0, MG1, 1)
shard(a, (0.05, 0.4, 0.05), (0.1, 0.8, 1), 1.4, 0.2, VI0, VI1, 1)
rnd = random.Random(5)
for k in range(7):
    ang = k * 2.4
    rad = 0.65 + 0.25 * rnd.random()
    z = 1.7 + k * 0.42
    s = rnd.uniform(0.16, 0.26)
    faceted(a, [(0.0, -2.0 * s), (s, 0.0), (0.0, 2.0 * s)], 4, lambda x, y, zz: mix(MG0, HOT, sstep(-0.5, 0.5, zz)), 1,
            M=Matrix.Rotation(rnd.uniform(0, 3), 3, 'X') @ Matrix.Rotation(rnd.uniform(0, 3), 3, 'Y'), off=(math.cos(ang) * rad, math.sin(ang) * rad, z))
make_obj("W10_ShardCluster_Mesh", a, [M_STONE, M_CRYSTAL], C, parent=r)

# shattered slab: two broken halves with a glowing seam
r = root("W10_Slab")
a = Acc()
v, f, c = rock(31.1, radius=1.0, sub=1, rough=0.2, squash=(0.8, 1.0, 0.62), flat_bottom=-0.35, c_top=OB3, c_side=OB2, c_low=OB0, moss=0.0)
a.add(v, f, c, 0, off=(-0.72, 0.0, 0.0), M=Matrix.Rotation(0.12, 3, 'Z'))
v, f, c = rock(32.7, radius=0.95, sub=1, rough=0.2, squash=(0.8, 0.95, 0.5), flat_bottom=-0.35, c_top=OB3, c_side=OB2, c_low=OB0, moss=0.0)
a.add(v, f, c, 0, off=(0.78, 0.05, -0.05), M=Matrix.Rotation(-0.2, 3, 'Z'))
box(a, 0.02, 0.0, 0.18, 0.06, 0.85, 0.05, HOT, 1)
shard(a, (0.05, 0.1, 0.1), (0.1, 0.2, 1), 1.2, 0.16, VI0, MG1, 1)
shard(a, (0.0, -0.3, 0.1), (-0.3, -0.3, 1), 0.7, 0.12, MG0, HOT, 1)
shard(a, (0.1, 0.5, 0.1), (0.35, 0.4, 1), 0.6, 0.1, VI0, VI1, 1)
make_obj("W10_Slab_Mesh", a, [M_STONE, M_CRYSTAL], C, parent=r)

# void-cracked rock
r = root("W10_VoidRock")
a = Acc()
v, f, c = rock(41.9, radius=1.0, sub=2, rough=0.3, squash=(1.0, 1.0, 0.72), flat_bottom=-0.35, c_top=OB3, c_side=OB2, c_low=OB0, moss=0.0)
a.add(v, f, c, 0)
shard(a, (0.15, 0.1, 0.35), (0.2, 0.3, 1), 0.7, 0.12, MG0, HOT, 1)
shard(a, (-0.3, -0.1, 0.3), (-0.5, -0.2, 1), 0.45, 0.09, VI0, VI1, 1)
box(a, 0.0, -0.3, 0.46, 0.35, 0.03, 0.02, PINK, 1, M=Matrix.Rotation(0.5, 3, 'Z'))
make_obj("W10_VoidRock_Mesh", a, [M_STONE, M_CRYSTAL], C, parent=r)

# small star crystals (edge dressing)
r = root("W10_StarShard")
a = Acc()
v, f, c = rock(51.2, radius=0.35, sub=1, squash=(1.0, 1.0, 0.5), flat_bottom=-0.2, c_top=OB3, c_side=OB2, c_low=OB0, moss=0.0)
a.add(v, f, c, 0)
crystal_cluster(a, (0, 0, 0.05), (0.1, 0.1, 1), 52, count=4, length=(0.7, 1.1), radius=(0.1, 0.16), c_base=MG0, c_tip=MG1, spread=0.7, mi=1)
make_obj("W10_StarShard_Mesh", a, [M_STONE, M_CRYSTAL], C, parent=r)

# low star bloom (near-camera edge)
r = root("W10_StarBloom")
a = Acc()
for k in range(6):
    ang = k * math.tau / 6 + 0.3
    shard(a, (0, 0, 0.04), (math.cos(ang), math.sin(ang), 0.45), 0.5 + 0.1 * (k % 2), 0.05, MG0, HOT, 1)
ball(a, 0.08, (0, 0, 0.12), WH, 1, steps=3, seg=6)
make_obj("W10_StarBloom_Mesh", a, [M_STONE, M_CRYSTAL], C, parent=r)

# hanging void crystals under the island
r = root("W10_VoidCrystal")
a = Acc()
crystal_cluster(a, (0, 0, 0), (0, 0, 1), 61, count=5, length=(1.3, 1.9), radius=(0.2, 0.3), c_base=VI0, c_tip=HOT, spread=0.5, mi=0)
make_obj("W10_VoidCrystal_Mesh", a, [M_CRYSTAL], C, parent=r)

# =====================================================================================
#  VOID EYE: a black eyeball with a burning slit iris, caged in drifting shards
# =====================================================================================
ey = root("W10_Eye")
EYC = (0, 0, 1.4)
def b_eye(a):
    ball(a, 0.55, EYC, OB2, 0, steps=6, seg=10)
    # brow shards, angry
    for sx in (-1, 1):
        shard(a, (sx * 0.2, -0.42, 1.8), (sx * 0.9, -0.3, 0.55), 0.55, 0.07, OB2, VI1, 1)
        shard(a, (sx * 0.22, -0.38, 0.98), (sx * 0.8, -0.2, -0.5), 0.4, 0.05, OB2, MG1, 1)
    # iris disc facing -Y: magenta ring, white-hot slit
    Mx = Matrix.Rotation(math.pi / 2, 3, 'X')
    faceted(a, [(0.0, 0.0), (0.4, 0.02), (0.0, 0.1)], 10, lambda x, y, z: mix(HOT, PINK, sstep(0.0, 0.4, math.hypot(x, z - 1.4) if False else abs(x) + abs(z))), 2, M=Mx, off=(0, -0.52, 1.4))
    faceted(a, [(0.0, 0.0), (0.22, 0.01), (0.0, 0.14)], 4, lambda x, y, z: WH, 2, M=Mx, off=(0, -0.55, 1.4), sx=0.3, sy=1.0, phase=math.pi / 4)
part(C, "Eye", b_eye, EYC, ey, (0, 0, 0), [M_CHITIN, M_CRYSTAL, M_EYE], smooth=False)
def b_cage(a):
    R = 0.98
    for k in range(6):
        ph = k * math.tau / 6
        pts = []
        for i in range(7):
            t = i / 6
            phi = math.pi * (0.06 + 0.88 * t)
            pts.append((R * math.sin(phi) * math.cos(ph), R * math.sin(phi) * math.sin(ph), EYC[2] - R * math.cos(phi)))
        limb(a, pts, [0.03, 0.06, 0.08, 0.09, 0.08, 0.06, 0.03], OB2, VI1 if k % 2 else MG0, 0, seg=4)
        shard(a, (R * math.cos(ph), R * math.sin(ph), EYC[2]), (math.cos(ph), math.sin(ph), 0.25), 0.4, 0.06, VI0, HOT, 1)
    for k in range(3):
        ph = k * math.tau / 3 + 0.4
        shard(a, (math.cos(ph) * 0.1, math.sin(ph) * 0.1, 0.5), (math.cos(ph) * 0.35, math.sin(ph) * 0.35, -1), 0.55, 0.07, VI0, MG1, 1)
part(C, "Cage", b_cage, EYC, ey, (0, 0, 0), [M_CHITIN, M_CRYSTAL], smooth=False)

# =====================================================================================
#  SHADOW STALKER: a long-armed shadow with burning slits
# =====================================================================================
st = root("W10_Stalker")
STB = (0, 0.02, 0.9)
def b_stbody(a):
    faceted(a, [(0.0, 0.55), (0.2, 0.62), (0.3, 0.95), (0.27, 1.2), (0.13, 1.33), (0.0, 1.35)], 6,
            lambda x, y, z: mix(OB0, OB2, sstep(0.55, 1.3, z)), 0, sy=0.72)
    ball(a, 0.1, (0, -0.19, 1.02), WH, 2, steps=4, seg=8)
    for sx in (-1, 1):
        shard(a, (sx * 0.28, 0.0, 1.22), (sx * 0.8, 0.0, 1), 0.5, 0.07, OB2, HOT, 1)
    for k in range(3):
        shard(a, (0, 0.2, 0.95 + k * 0.12), (0, 1, 0.5 + k * 0.3), 0.4 - k * 0.05, 0.06, OB2, MG1, 1)
part(C, "Body", b_stbody, STB, st, (0, 0, 0), [M_CHITIN, M_CRYSTAL, M_EYE], smooth=False)
STH = (0, -0.1, 1.42)
def b_sthead(a):
    faceted(a, [(0.0, 1.34), (0.15, 1.38), (0.19, 1.52), (0.12, 1.66), (0.0, 1.72)], 6, lambda x, y, z: mix(OB1, OB2, sstep(1.34, 1.7, z)), 0, off=(0, -0.1, 0), sy=1.1)
    for sx in (-1, 1):
        limb(a, [(sx * 0.04, -0.3, 1.53), (sx * 0.12, -0.28, 1.57)], [0.03, 0.012], PINK, WH, 2, seg=4)
        shard(a, (sx * 0.08, -0.06, 1.66), (sx * 0.4, 0.8, 0.7), 0.4, 0.045, OB2, MG1, 1)
part(C, "Head", b_sthead, STH, st, (0, 0, 0), [M_CHITIN, M_CRYSTAL, M_EYE], smooth=False)
for nm, sx in (("ArmL", 1), ("ArmR", -1)):
    sh = (sx * 0.3, 0.0, 1.15)
    def b(a, sx=sx):
        limb(a, [(sx * 0.3, 0.0, 1.15), (sx * 0.42, -0.1, 0.72), (sx * 0.4, -0.22, 0.3)], [0.08, 0.06, 0.035], OB1, OB3, 0, seg=5)
        for k in (-1, 0, 1):
            shard(a, (sx * 0.4 + k * 0.05, -0.24, 0.3), (k * 0.2, -0.45, -1), 0.55, 0.035, MG0, HOT, 1)
    part(C, nm, b, sh, st, (0, 0, 0), [M_CHITIN, M_CRYSTAL], smooth=False)
for nm, sx in (("LegL", 1), ("LegR", -1)):
    hp = (sx * 0.13, 0.0, 0.62)
    def b(a, sx=sx):
        limb(a, [(sx * 0.13, 0.0, 0.62), (sx * 0.17, 0.06, 0.32), (sx * 0.12, -0.06, 0.02)], [0.085, 0.06, 0.025], OB1, OB2, 0, seg=5)
    part(C, nm, b, hp, st, (0, 0, 0), [M_CHITIN], smooth=False)

# =====================================================================================
#  STAR WRAITH: a tattered robe around a burning star
# =====================================================================================
wr = root("W10_Wraith")
WRB = (0, 0, 1.0)
def b_wrbody(a):
    rnd = random.Random(3)
    faceted(a, [(0.14, 0.45), (0.44, 0.8), (0.5, 1.2), (0.36, 1.65), (0.2, 1.9), (0.0, 2.0)], 6,
            lambda x, y, z: mix(OB0, OB2, sstep(0.45, 1.9, z)), 0, sy=0.85)
    # torn hem
    for k in range(5):
        ang = k * math.tau / 5 + 0.2
        shard(a, (math.cos(ang) * 0.34, math.sin(ang) * 0.3, 0.85), (math.cos(ang) * 0.12, math.sin(ang) * 0.1, -1), 0.6 + 0.35 * rnd.random(), 0.1, OB2, VI0, 0)
    # hood and the void face
    ball(a, 0.3, (0, -0.04, 2.0), OB1, 0, steps=5, seg=8)
    shard(a, (0, 0.18, 2.12), (0, 1, 0.6), 0.55, 0.12, OB2, VI1, 1)
    ball(a, 0.2, (0, -0.2, 1.98), OB0, 0, steps=4, seg=8, squash=1.1)
    for sx in (-1, 1):
        limb(a, [(sx * 0.07, -0.36, 2.0), (sx * 0.15, -0.34, 2.04)], [0.032, 0.014], WH, PINK, 2, seg=4)
        shard(a, (sx * 0.34, 0.0, 1.78), (sx * 0.9, 0.1, 0.7), 0.5, 0.08, OB2, HOT, 1)
part(C, "Body", b_wrbody, WRB, wr, (0, 0, 0), [M_CLOTH, M_CRYSTAL, M_EYE], smooth=False)
STR = (0, -0.58, 1.5)
def b_star(a):
    for k in range(4):
        ang = k * math.pi / 2
        shard(a, STR, (math.cos(ang), 0, math.sin(ang)), 0.5, 0.06, MG0, WH, 1)
        shard(a, STR, (-math.cos(ang), 0, -math.sin(ang)), 0.5, 0.06, MG0, WH, 1)
    for k in range(4):
        ang = k * math.pi / 2 + math.pi / 4
        shard(a, STR, (math.cos(ang), 0, math.sin(ang)), 0.3, 0.05, VI0, HOT, 1)
        shard(a, STR, (-math.cos(ang), 0, -math.sin(ang)), 0.3, 0.05, VI0, HOT, 1)
    ball(a, 0.13, STR, WH, 2, steps=4, seg=8)
part(C, "Star", b_star, STR, wr, (0, 0, 0), [M_CRYSTAL, M_EYE], smooth=False)
for nm, sx in (("ArmL", 1), ("ArmR", -1)):
    sh = (sx * 0.3, -0.05, 1.65)
    def b(a, sx=sx):
        limb(a, [(sx * 0.3, -0.05, 1.65), (sx * 0.5, -0.3, 1.5), (sx * 0.52, -0.6, 1.5)], [0.09, 0.07, 0.03], OB1, OB3, 0, seg=5)
        for k in (-1, 0, 1):
            shard(a, (sx * 0.52, -0.6, 1.5), (sx * 0.15 * k, -1, 0.05 * k), 0.3, 0.025, MG0, HOT, 1)
    part(C, nm, b, sh, wr, (0, 0, 0), [M_CLOTH, M_CRYSTAL], smooth=False)

# =====================================================================================
#  RIFT SPAWNER: a standing tear in the world, ringed with black teeth
# =====================================================================================
rf = root("W10_Rift")
RFC = (0, 0, 1.7)
RA, RC = 0.8, 1.4
def b_rfbody(a):
    rnd = random.Random(9)
    # broken rock footing
    v, f, c = rock(71.3, radius=1.15, sub=1, rough=0.25, squash=(1.0, 1.0, 0.4), flat_bottom=-0.2, c_top=OB3, c_side=OB2, c_low=OB0, moss=0.0)
    a.add(v, f, c, 0)
    # teeth of the tear around an ellipse in the XZ plane
    n = 11
    for k in range(n):
        t = k * math.tau / n + 0.15
        px, pz = RA * math.cos(t), RFC[2] + RC * math.sin(t)
        if pz < 0.5:
            continue
        d = (math.cos(t) * 1.0, rnd.uniform(-0.2, 0.2), math.sin(t) * 1.1)
        shard(a, (px, 0.0, pz), d, rnd.uniform(0.55, 1.0), rnd.uniform(0.1, 0.16), OB2, MG1 if k % 2 else VI1, 1)
    for sx in (-1, 1):
        shard(a, (sx * 0.9, 0.1, 0.1), (sx * 0.9, 0.2, 1), 0.9, 0.12, VI0, MG1, 1)
part(C, "Body", b_rfbody, (0, 0, 0.0), rf, (0, 0, 0), [M_STONE, M_CRYSTAL], smooth=False)
def b_rfcore(a):
    Mx = Matrix.Rotation(math.pi / 2, 3, 'X')
    def cf(x, y, z):
        rr = math.hypot(x / (RA / RC), y) / RC
        if rr < 0.3: return mix(WH, HOT, sstep(0.0, 0.3, rr))
        if rr < 0.65: return mix(HOT, MG0, sstep(0.3, 0.65, rr))
        return mix(MG0, VI0, sstep(0.65, 1.0, rr))
    disc(a, RC * 0.95, cf, 1, sx=RA / RC, sy=1.0, M=Mx, off=RFC)
part(C, "Core", b_rfcore, RFC, rf, (0, 0, 0), [M_CRYSTAL, M_EYE], smooth=False)
def b_rfshards(a):
    rnd = random.Random(14)
    for k in range(6):
        ang = k * math.tau / 6
        z = RFC[2] - 0.6 + 0.25 * k
        faceted(a, [(0.0, -0.3), (0.12, 0.0), (0.0, 0.3)], 4, lambda x, y, zz: mix(MG0, HOT, sstep(-0.3, 0.3, zz)), 1,
                M=Matrix.Rotation(rnd.uniform(0, 3), 3, 'X'), off=(math.cos(ang) * 1.3, math.sin(ang) * 1.3, z))
part(C, "Shards", b_rfshards, RFC, rf, (0, 0, 0), [M_STONE, M_CRYSTAL], smooth=False)

# =====================================================================================
#  THE VOID HERALD (boss, island 5): a floating crystalline herald with shard wings
# =====================================================================================
hd = root("W10_Herald")
HDB = (0, 0, 2.2)
def b_hdbody(a):
    faceted(a, [(0.0, 0.95), (0.3, 1.3), (0.62, 2.0), (0.78, 2.7), (0.55, 3.1), (0.0, 3.2)], 6,
            lambda x, y, z: mix(OB0, OB3, sstep(0.95, 3.1, z) ** 1.3), 0, sy=0.8)
    # robe splits
    for k in range(5):
        ang = k * math.tau / 5 + 0.5
        shard(a, (math.cos(ang) * 0.36, math.sin(ang) * 0.3, 1.5), (math.cos(ang) * 0.25, math.sin(ang) * 0.2, -1), 0.9, 0.11, OB2, MG1 if k % 2 else VI1, 1)
    # chest gem in a collar of black thorns
    ball(a, 0.27, (0, -0.58, 2.35), WH, 2, steps=4, seg=8)
    for k in range(6):
        ang = k * math.tau / 6
        shard(a, (math.cos(ang) * 0.4, -0.55, 2.35 + math.sin(ang) * 0.4), (math.cos(ang), -0.3, math.sin(ang)), 0.3, 0.05, OB2, HOT, 1)
    # hood, void face and burning slits
    ball(a, 0.38, (0, -0.06, 3.5), OB1, 0, steps=5, seg=8)
    ball(a, 0.26, (0, -0.28, 3.48), OB0, 0, steps=4, seg=8)
    for sx in (-1, 1):
        limb(a, [(sx * 0.1, -0.5, 3.52), (sx * 0.22, -0.46, 3.58)], [0.045, 0.02], WH, PINK, 2, seg=4)
        shard(a, (sx * 0.85, 0.0, 3.0), (sx * 0.8, 0.0, 1), 1.0, 0.15, OB2, HOT, 1)
        shard(a, (sx * 0.2, 0.1, 3.8), (sx * 0.5, 0.2, 1), 0.7, 0.07, OB2, MG1, 1)
    shard(a, (0, 0.1, 3.82), (0, 0.15, 1), 0.9, 0.09, OB2, HOT, 1)
part(C, "Body", b_hdbody, HDB, hd, (0, 0, 0), [M_CHITIN, M_CRYSTAL, M_EYE], smooth=False)
for nm, sx in (("WingL", 1), ("WingR", -1)):
    sh = (sx * 0.5, 0.3, 2.8)
    def b(a, sx=sx):
        lens = [2.5, 2.2, 1.8, 1.4]
        for i, L in enumerate(lens):
            ang = math.radians(75 - i * 20)
            d = (sx * math.cos(ang) * 0.9, 0.55, math.sin(ang))
            shard(a, (sx * 0.5, 0.3, 2.8), d, L, 0.22 - i * 0.02, OB2, HOT if i % 2 == 0 else VI1, 1)
            shard(a, (sx * 0.5 + d[0] * 0.5, 0.3 + d[1] * 0.5, 2.8 + d[2] * 0.5), (d[0] * 0.8, d[1] + 0.3, d[2] * 0.3), L * 0.4, 0.11, OB1, MG1, 1)
    part(C, nm, b, sh, hd, (0, 0, 0), [M_CRYSTAL], smooth=False)
for nm, sx in (("ArmL", 1), ("ArmR", -1)):
    sh = (sx * 0.75, -0.05, 2.75)
    def b(a, sx=sx):
        limb(a, [(sx * 0.75, -0.05, 2.75), (sx * 0.95, -0.35, 2.35), (sx * 0.8, -0.75, 2.1)], [0.14, 0.11, 0.05], OB1, OB3, 0, seg=5)
        for k in (-1, 0, 1):
            shard(a, (sx * 0.8, -0.75, 2.1), (sx * 0.2 * k, -1, 0.1 * k), 0.5, 0.045, MG0, HOT, 1)
    part(C, nm, b, sh, hd, (0, 0, 0), [M_CHITIN, M_CRYSTAL], smooth=False)
HDH = (0, 0.4, 3.5)
def b_hdhalo(a):
    n = 10
    for k in range(n):
        ang = k * math.tau / n
        shard(a, (math.cos(ang) * 1.0, 0.4, 3.5 + math.sin(ang) * 1.0), (math.cos(ang), 0, math.sin(ang)), 0.5 if k % 2 else 0.8, 0.08, VI0, HOT, 1)
part(C, "Halo", b_hdhalo, HDH, hd, (0, 0, 0), [M_CRYSTAL], smooth=False)

# =====================================================================================
#  THE DEVOURER (final boss, island 10): a colossal void maw on tentacles
# =====================================================================================
dv = root("W10_Devourer")
DVB = (0, 0, 2.3)
MN = Vector((0, -0.85, 0.55)).normalized()          # mouth normal: forward and up, toward the camera
MC = (0, -1.05, 2.55)                               # mouth centre
def mouth_pt(ang, rad):
    # a point on the mouth ring: in the plane perpendicular to MN
    u = Vector((1, 0, 0))
    w = MN.cross(u).normalized()
    return Vector(MC) + u * (math.cos(ang) * rad) + w * (math.sin(ang) * rad * 0.9)
def b_dvbody(a):
    rnd = random.Random(1)
    faceted(a, [(0.0, 0.7), (0.9, 0.9), (1.45, 1.7), (1.55, 2.6), (1.3, 3.5), (0.7, 4.1), (0.0, 4.3)], 10,
            lambda x, y, z: mix(OB0, OB3, sstep(0.7, 4.2, z) * 0.9 + 0.1 * rnd.random()), 0, sy=0.95)
    # the throat: a glowing void inside a ring of black gum
    def cf(x, y, z):
        rr = math.hypot(x, y) / 1.15
        if rr < 0.35: return mix(WH, HOT, sstep(0.0, 0.35, rr))
        if rr < 0.75: return mix(HOT, MG0, sstep(0.35, 0.75, rr))
        return mix(MG0, VI0, sstep(0.75, 1.0, rr))
    disc(a, 1.15, cf, 2, M=rot_to(MN), off=Vector(MC) + MN * 0.04)
    limb(a, [tuple(mouth_pt(k * math.tau / 12, 1.22)) for k in range(13)], [0.2] * 13, OB1, OB3, 0, seg=5)
    # upper teeth around the rim, curling inward
    for k in range(14):
        ang = k * math.tau / 14
        p = mouth_pt(ang, 1.2)
        radial = (p - Vector(MC)).normalized()
        d = MN * 0.75 - radial * 0.55
        shard(a, tuple(p), tuple(d), 0.65 + 0.25 * (k % 3), 0.15, OB3, VI1, 1)
    # a crown of horns and a brow of eyes
    for k in range(6):
        ang = k * math.tau / 6 + 0.2
        shard(a, (math.cos(ang) * 0.7, 0.3 + math.sin(ang) * 0.5, 4.0), (math.cos(ang) * 0.5, 0.5 + math.sin(ang) * 0.3, 1), 1.0 + 0.4 * (k % 2), 0.17, OB2, HOT, 1)
    for ex, ez in ((-0.95, 3.45), (-0.5, 3.75), (0.0, 3.85), (0.5, 3.75), (0.95, 3.45)):
        ball(a, 0.16, (ex, -0.95 - 0.0 * ex, ez), HOT, 2, steps=4, seg=8)
        ball(a, 0.07, (ex, -1.09, ez), WH, 2, steps=3, seg=6)
part(C, "Body", b_dvbody, DVB, dv, (0, 0, 0), [M_CHITIN, M_CRYSTAL, M_EYE], smooth=False)
DVJ = (0, -1.0, 1.85)
def b_dvjaw(a):
    pts = [tuple(mouth_pt(math.pi + k * math.pi / 8 - math.pi / 2 + math.pi / 2, 1.3)) for k in range(0)]
    # lower jaw: a crescent of black gum with upturned teeth
    arc = []
    for k in range(9):
        ang = math.pi * 1.1 + k * (math.pi * 0.8) / 8
        arc.append(tuple(mouth_pt(ang, 1.32)))
    limb(a, arc, [0.12, 0.2, 0.28, 0.32, 0.34, 0.32, 0.28, 0.2, 0.12], OB1, OB3, 0, seg=5)
    for k in range(9):
        ang = math.pi * 1.1 + k * (math.pi * 0.8) / 8
        p = mouth_pt(ang, 1.28)
        radial = (p - Vector(MC)).normalized()
        shard(a, tuple(p), tuple(MN * 0.7 - radial * 0.6), 0.7 + 0.2 * (k % 2), 0.14, OB3, VI1, 1)
part(C, "Jaw", b_dvjaw, DVJ, dv, (0, 0, 0), [M_CHITIN, M_CRYSTAL], smooth=False)
for i, nm in enumerate(("ArmA", "ArmB", "ArmC", "ArmD", "ArmE", "ArmF")):
    th = math.radians(30 + i * 60)
    cs, sn = math.cos(th), math.sin(th)
    hip = (1.0 * cs, 1.0 * sn * 0.9, 1.3)
    def b(a, cs=cs, sn=sn, hip=hip):
        pts = [hip, (1.7 * cs, 1.7 * sn, 0.95), (2.35 * cs, 2.35 * sn, 0.4), (2.9 * cs, 2.9 * sn, 0.12), (3.2 * cs, 3.2 * sn, 0.65), (3.1 * cs, 3.1 * sn, 1.1)]
        limb(a, pts, [0.42, 0.36, 0.28, 0.2, 0.11, 0.03], OB1, OB3, 0, seg=5)
        for t, rr in ((1.7, 0.1), (2.35, 0.1), (2.9, 0.08)):
            z = 0.95 if t == 1.7 else 0.4 if t == 2.35 else 0.12
            ball(a, rr, (t * cs * 0.98, t * sn * 0.98, z + 0.08), HOT, 2, steps=3, seg=6)
        shard(a, pts[-1], (cs * 0.5, sn * 0.5, 1), 0.45, 0.05, MG0, HOT, 1)
    part(C, nm, b, hip, dv, (0, 0, 0), [M_CHITIN, M_CRYSTAL, M_EYE], smooth=False)
DVH = (0, 0, 4.8)
def b_dvhalo(a):
    n = 10
    for k in range(n):
        ang = k * math.tau / n
        shard(a, (math.cos(ang) * 2.5, math.sin(ang) * 2.5, 4.8), (math.cos(ang) * 0.3, math.sin(ang) * 0.3, 1), 1.1 if k % 2 else 0.8, 0.13, VI0, HOT, 1)
part(C, "Halo", b_dvhalo, DVH, dv, (0, 0, 0), [M_CRYSTAL], smooth=False)

# =====================================================================================
#  EXPORT
# =====================================================================================
size = export(C, "w10.glb")
tot = 0
for ob in C.objects:
    if ob.type == 'MESH':
        tot += len(ob.data.polygons)
print({"size": size, "faces": tot, "roots": [o.name for o in C.objects if o.parent is None]})
for rt in [o for o in C.objects if o.parent is None]:
    mn = Vector((1e9,) * 3); mx = Vector((-1e9,) * 3)
    for ch in rt.children_recursive:
        if ch.type != 'MESH': continue
        for corner in ch.bound_box:
            p = ch.matrix_world @ Vector(corner) - rt.matrix_world.translation
            mn = Vector((min(mn.x, p.x), min(mn.y, p.y), min(mn.z, p.z))); mx = Vector((max(mx.x, p.x), max(mx.y, p.y), max(mx.z, p.z)))
    fc = sum(len(ch.data.polygons) for ch in rt.children_recursive if ch.type == 'MESH')
    print(rt.name, "size %.2f x %.2f x %.2f" % (mx.x - mn.x, mx.y - mn.y, mx.z - mn.z), "faces", fc)
