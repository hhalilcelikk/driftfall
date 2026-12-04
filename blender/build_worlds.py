# Driftfall world packs: the props, monsters and bosses of each world after the first.
# Run inside Blender (does not touch the rest of the scene):
#   exec(open("<project>/blender/build_worlds.py").read())
# Writes assets/models/w2.glb (Amethyst Hollow) and assets/models/w3.glb (Cinder Shelf).
#
# Conventions match build_assets.py: Z-up, characters face -Y, vertex colours, DF_* materials,
# multi-part monsters split at their joints (object origin = pivot) for procedural animation.

import os
_DIR = os.environ.get("DRIFTFALL_DIR", "/Users/halilcelik/Documents/Driftfall")
exec(open(os.path.join(_DIR, "blender", "lib_build.py")).read(), globals())

import random

def part(coll, name, builder, pivot, parent, parent_pivot, mats, smooth=True):
    acc = Acc()
    builder(acc)
    return make_obj(name, acc, mats, coll, smooth=smooth, parent=parent, pivot=pivot, parent_pivot=parent_pivot)

def faceted(acc, profile, seg, cfn, mi=0, M=None, off=None, sx=1.0, sy=1.0, phase=0.0):
    v, f, c = lathe(profile, seg=seg, cfn=cfn, sx=sx, sy=sy, phase=phase)
    acc.add(v, f, c, mi, M=M, off=off)

def ball(acc, r, center, col, mi=0, steps=6, seg=10, squash=1.0, sx=1.0, sy=1.0):
    v, f, c = lathe(sphere_profile(r, steps, squash=squash), seg=seg, cfn=lambda x, y, z: col, sx=sx, sy=sy)
    acc.add(v, f, c, mi, off=center)

def limb(acc, pts, radii, c0, c1, mi=0, seg=6):
    v, f, c = tube(pts, radii, seg=seg, cfn=lambda t, p: mix(c0, c1, t))
    acc.add(v, f, c, mi)

# enemies glow magenta (the environment keeps violet and teal); world 3 enemies burn orange
PINK, HOTP = hexc('#ff3d8b'), hexc('#ff63c8')
MAG0, MAG1 = hexc('#8a1a62'), hexc('#ffb3e6')          # corrupted crystal
VIO0, VIO1 = hexc('#4b2d96'), hexc('#d9a6ff')          # environment crystal
DK0, DK1, DK2 = hexc('#1e1a2a'), hexc('#2e2840'), hexc('#4a4262')
LAVA0, LAVA1, LAVA2 = hexc('#ff5a10'), hexc('#ff9a2a'), hexc('#ffe08a')
OBS0, OBS1, OBS2 = hexc('#100c10'), hexc('#1e171c'), hexc('#3a2e34')
ASH0, ASH1 = hexc('#2a2424'), hexc('#4a4240')

# =====================================================================================
#  WORLD 2: AMETHYST HOLLOW
# =====================================================================================
clear_coll("EXP_w2")
C2 = new_coll("EXP_w2")
_x = [0.0]
def root2(name):
    _x[0] += 7.0
    return empty(name, C2, (_x[0], 200, 0))

# ---------------------------------------------------------------- props
r = root2("Geode")
a = Acc()
v, f, c = rock(7.7, radius=1.0, sub=2, rough=0.3, squash=(1.2, 1.0, 0.75), flat_bottom=-0.3,
               c_top=DK2, c_side=DK1, c_low=DK0, moss=0.0)
# split it open: push the front half's top down so the crystal heart shows
v = [Vector((p.x, p.y, p.z * (0.55 if p.y < -0.1 and p.z > 0.1 else 1.0))) for p in v]
a.add(v, f, c, 0)
crystal_cluster(a, (0, -0.3, 0.25), (0, -0.6, 1), 71, count=8, length=(0.7, 1.4), radius=(0.12, 0.22), c_base=VIO0, c_tip=VIO1, spread=0.7, mi=1)
make_obj("Geode_Mesh", a, [M_STONE, M_CRYSTAL], C2, parent=r)

r = root2("CrystalSpire")
a = Acc()
v, f, c = rock(8.3, radius=0.8, sub=1, squash=(1.2, 1.2, 0.5), flat_bottom=-0.2, c_top=DK2, c_side=DK1, c_low=DK0, moss=0.0)
a.add(v, f, c, 0)
v, f, c = crystal(4.2, 0.48, VIO0, VIO1, seg=6)
a.add(v, f, c, 1, M=Matrix.Rotation(0.08, 3, 'X'), off=(0, 0, 0.1))
crystal_cluster(a, (0.1, 0.1, 0.1), (0.2, 0.1, 1), 83, count=6, length=(1.0, 2.2), radius=(0.14, 0.26), c_base=VIO0, c_tip=VIO1, spread=0.8, mi=1)
make_obj("CrystalSpire_Mesh", a, [M_STONE, M_CRYSTAL], C2, parent=r)

# ---------------------------------------------------------------- Crystal Crawler: six-legged gem bug
cr = root2("Crawler")
CRB = (0, 0, 0.42)
def b_crawler(a):
    def cf(x, y, z):
        return mix(DK0, DK2, sstep(0.25, 0.55, z))
    faceted(a, [(0.0, 0.26), (0.3, 0.3), (0.36, 0.42), (0.3, 0.54), (0.0, 0.6)], 6, cf, 0, sx=1.0, sy=1.35)
    # head
    faceted(a, [(0.0, 0.3), (0.17, 0.34), (0.19, 0.42), (0.12, 0.5), (0.0, 0.52)], 6, lambda x, y, z: DK1, 0, off=(0, -0.5, 0.02))
    for sx in (-1, 1):
        for k in (0, 1):
            ball(a, 0.045 - k * 0.012, (sx * (0.06 + k * 0.07), -0.66 + k * 0.03, 0.47 - k * 0.02), PINK, 2, steps=4, seg=6)
        limb(a, [(sx * 0.07, -0.62, 0.36), (sx * 0.13, -0.78, 0.33), (sx * 0.05, -0.9, 0.3)], [0.035, 0.028, 0.006], DK2, MAG1, 0, seg=5)
    crystal_cluster(a, (0, 0.05, 0.52), (0, 0.35, 1), 31, count=5, length=(0.35, 0.65), radius=(0.06, 0.1), c_base=MAG0, c_tip=MAG1, spread=0.6, mi=1)
part(C2, "Body", b_crawler, CRB, cr, (0, 0, 0), [M_CHITIN, M_CRYSTAL, M_EYE])
for i, (nm, sx, yy) in enumerate((("Leg1L", 1, -0.25), ("Leg2L", 1, 0.0), ("Leg3L", 1, 0.25), ("Leg1R", -1, -0.25), ("Leg2R", -1, 0.0), ("Leg3R", -1, 0.25))):
    hip = (0.26 * sx, yy, 0.42)
    def b(a, sx=sx, yy=yy):
        spread = yy * 0.6
        limb(a, [(0.26 * sx, yy, 0.42), (0.55 * sx, yy + spread, 0.66), (0.78 * sx, yy + spread * 1.6, 0.0)], [0.045, 0.035, 0.012], DK1, MAG0)
    part(C2, nm, b, hip, cr, (0, 0, 0), [M_CHITIN])

# ---------------------------------------------------------------- Geode Bat: a flying rock with crystal wings
gb = root2("GeodeBat")
GBB = (0, 0, 1.6)
def b_gbat(a):
    v, f, c = rock(4.1, radius=0.42, sub=2, rough=0.28, squash=(1.0, 1.05, 0.9), flat_bottom=-2.0, c_top=DK2, c_side=DK1, c_low=DK0, moss=0.0)
    a.add(v, f, c, 0, off=(0, 0, 1.6))
    # the split mouth full of crystal teeth
    crystal_cluster(a, (0, -0.28, 1.5), (0, -1, -0.3), 41, count=6, length=(0.22, 0.4), radius=(0.04, 0.07), c_base=MAG0, c_tip=MAG1, spread=0.9, mi=1)
    for sx in (-1, 1):
        ball(a, 0.06, (sx * 0.15, -0.36, 1.74), PINK, 2, steps=4, seg=6)
    crystal_cluster(a, (0, 0.2, 1.9), (0, 0.5, 1), 42, count=3, length=(0.3, 0.5), radius=(0.05, 0.08), c_base=MAG0, c_tip=MAG1, spread=0.5, mi=1)
part(C2, "Body", b_gbat, GBB, gb, (0, 0, 0), [M_STONE, M_CRYSTAL, M_EYE], smooth=False)
for nm, sx in (("WingL", 1), ("WingR", -1)):
    sh = (0.32 * sx, 0, 1.7)
    def b(a, sx=sx):
        # crystal finger bones fanning out, with a membrane between them
        tips = [(1.25 * sx, -0.15, 2.05), (1.4 * sx, 0.2, 1.65), (1.05 * sx, 0.42, 1.3)]
        base = Vector((0.32 * sx, 0, 1.7))
        for t in tips:
            v, f, c = crystal(Vector(t).__sub__(base).length, 0.045, MAG0, MAG1, seg=4)
            a.add(v, f, c, 1, M=rot_to(Vector(t) - base), off=base)
        verts = [base, Vector(tips[0]), Vector(tips[1]), Vector(tips[2])]
        mid = [(0.75 * sx, 0.05, 1.86), (0.8 * sx, 0.3, 1.5)]
        vv = [verts[0], verts[1], Vector(mid[0]), verts[2], Vector(mid[1]), verts[3]]
        faces = [[0, 1, 2], [0, 2, 3], [0, 3, 4], [0, 4, 5]] if sx > 0 else [[0, 2, 1], [0, 3, 2], [0, 4, 3], [0, 5, 4]]
        a.add(vv, faces, [mix(hexc('#3a1a5a'), hexc('#8a3ab8'), i / 5) for i in range(6)], 0)
    part(C2, nm, b, sh, gb, (0, 0, 0), [M_CLOTH, M_CRYSTAL], smooth=False)

# ---------------------------------------------------------------- Shard Golem: crystal-studded rock thrower
sg = root2("ShardGolem")
SGB = (0, 0, 1.0)
def sg_chunk(a, center, radius, sq, seed, mi=0):
    v, f, c = rock(seed, radius=radius, sub=1, rough=0.22, squash=sq, flat_bottom=-1.5, c_top=DK2, c_side=DK1, c_low=DK0, moss=0.0)
    a.add(v, f, c, mi, off=center)
def b_sgbody(a):
    sg_chunk(a, (0, 0, 1.45), 0.75, (1.15, 0.85, 0.95), 2.3)
    sg_chunk(a, (0, 0.05, 0.9), 0.5, (1.0, 0.8, 0.7), 2.9)
    v, f, c = lathe([(0.0, -0.25), (0.2, 0.0), (0.0, 0.25)], seg=6, cfn=lambda x, y, z: HOTP)
    a.add(v, f, c, 1, M=Matrix.Rotation(math.pi / 2, 3, 'X'), off=(0, -0.62, 1.5))
    crystal_cluster(a, (0.5, 0.2, 1.9), (0.4, 0.2, 1.0), 51, count=5, length=(0.5, 1.0), radius=(0.09, 0.15), c_base=MAG0, c_tip=MAG1, mi=2)
    crystal_cluster(a, (-0.45, 0.25, 1.85), (-0.4, 0.3, 1.0), 52, count=4, length=(0.4, 0.8), radius=(0.08, 0.14), c_base=MAG0, c_tip=MAG1, mi=2)
    crystal_cluster(a, (0.0, 0.45, 1.6), (0.0, 1.0, 0.6), 53, count=3, length=(0.4, 0.7), radius=(0.08, 0.12), c_base=MAG0, c_tip=MAG1, mi=2)
sgbody = part(C2, "Body", b_sgbody, SGB, sg, (0, 0, 0), [M_STONE, M_EYE, M_CRYSTAL], smooth=False)
SGH = (0, -0.1, 2.05)
def b_sghead(a):
    sg_chunk(a, (0, -0.2, 2.25), 0.32, (1.1, 1.0, 0.8), 3.7)
    for sx in (-1, 1):
        ball(a, 0.06, (sx * 0.12, -0.48, 2.28), PINK, 1, steps=4, seg=6)
    crystal_cluster(a, (0, -0.1, 2.45), (0, 0.2, 1), 54, count=3, length=(0.3, 0.55), radius=(0.06, 0.1), c_base=MAG0, c_tip=MAG1, mi=2)
part(C2, "Head", b_sghead, SGH, sgbody, SGB, [M_STONE, M_EYE, M_CRYSTAL], smooth=False)
for nm, sx in (("ArmL", 1), ("ArmR", -1)):
    sh = (0.82 * sx, 0.0, 1.75)
    def b(a, sx=sx):
        sg_chunk(a, (0.95 * sx, 0.0, 1.45), 0.32, (0.8, 0.8, 1.2), 4.1 + sx)
        sg_chunk(a, (1.0 * sx, -0.1, 0.95), 0.28, (0.8, 0.8, 1.1), 4.6 + sx)
        # a fist of crystal
        crystal_cluster(a, (1.0 * sx, -0.15, 0.6), (0.2 * sx, -0.2, -1), 55 + sx, count=6, length=(0.35, 0.6), radius=(0.08, 0.14), c_base=MAG0, c_tip=MAG1, spread=0.9, mi=1)
    part(C2, nm, b, sh, sgbody, SGB, [M_STONE, M_CRYSTAL], smooth=False)
for nm, sx in (("LegL", 1), ("LegR", -1)):
    hp = (0.38 * sx, 0.05, 0.7)
    def b(a, sx=sx):
        sg_chunk(a, (0.38 * sx, 0.05, 0.45), 0.32, (0.9, 0.9, 1.1), 5.1 + sx)
        sg_chunk(a, (0.4 * sx, -0.05, 0.13), 0.28, (1.1, 1.3, 0.6), 5.6 + sx)
    part(C2, nm, b, hp, sg, (0, 0, 0), [M_STONE], smooth=False)

# ---------------------------------------------------------------- Prism Turret: a crystal obelisk with an aiming prism
pr = root2("Prism")
def b_prbase(a):
    v, f, c = rock(6.6, radius=0.6, sub=1, rough=0.25, squash=(1.2, 1.2, 0.55), flat_bottom=-0.2, c_top=DK2, c_side=DK1, c_low=DK0, moss=0.0)
    a.add(v, f, c, 0, off=(0, 0, 0.1))
    v, f, c = crystal(1.55, 0.26, MAG0, MAG1, seg=4)
    a.add(v, f, c, 1, off=(0, 0, 0.25))
    for k in range(4):
        ang = k * math.pi / 2 + math.pi / 4
        v, f, c = crystal(0.7, 0.1, MAG0, MAG1, seg=4)
        a.add(v, f, c, 1, M=rot_to((math.cos(ang) * 0.6, math.sin(ang) * 0.6, 1)), off=(math.cos(ang) * 0.32, math.sin(ang) * 0.32, 0.25))
part(C2, "Body", b_prbase, (0, 0, 0), pr, (0, 0, 0), [M_STONE, M_CRYSTAL], smooth=False)
PRH = (0, 0, 2.25)
def b_prhead(a):
    # the double pyramid prism, with a lens that faces the target (-Y)
    faceted(a, [(0.0, 1.95), (0.32, 2.25), (0.0, 2.6)], 4, lambda x, y, z: mix(MAG0, MAG1, sstep(1.95, 2.6, z)), 0, phase=math.pi / 4)
    ball(a, 0.1, (0, -0.24, 2.25), PINK, 1, steps=4, seg=8)
    for k in range(3):
        ang = k * 2 * math.pi / 3
        v, f, c = crystal(0.32, 0.05, MAG0, MAG1, seg=4)
        a.add(v, f, c, 0, M=rot_to((math.cos(ang), math.sin(ang), 0.2)), off=(math.cos(ang) * 0.42, math.sin(ang) * 0.42, 2.25))
part(C2, "Head", b_prhead, PRH, pr, (0, 0, 0), [M_CRYSTAL, M_EYE], smooth=False)

# ---------------------------------------------------------------- Crystal Matriarch (boss): a great crystal spider
mt = root2("Matriarch")
MTB = (0, 0.2, 1.1)
def b_mtbody(a):
    def cf(x, y, z):
        return mix(DK0, DK2, sstep(0.7, 1.4, z))
    # thorax and the swollen abdomen behind it
    faceted(a, [(0.0, 0.75), (0.55, 0.85), (0.62, 1.1), (0.5, 1.35), (0.0, 1.45)], 8, cf, 0, sx=1.0, sy=1.15)
    faceted(a, [(0.0, 0.7), (0.8, 0.85), (1.0, 1.2), (0.92, 1.6), (0.5, 1.95), (0.0, 2.0)], 8, cf, 0, sx=1.05, sy=1.25, off=(0, 1.35, 0.15))
    crystal_cluster(a, (0, 1.4, 2.0), (0, 0.3, 1), 61, count=9, length=(0.8, 1.7), radius=(0.13, 0.24), c_base=MAG0, c_tip=MAG1, spread=0.75, mi=1)
    crystal_cluster(a, (0.5, 1.7, 1.6), (0.8, 0.4, 0.7), 62, count=4, length=(0.5, 1.0), radius=(0.1, 0.18), c_base=MAG0, c_tip=MAG1, mi=1)
    crystal_cluster(a, (-0.5, 1.7, 1.6), (-0.8, 0.4, 0.7), 63, count=4, length=(0.5, 1.0), radius=(0.1, 0.18), c_base=MAG0, c_tip=MAG1, mi=1)
    v, f, c = lathe([(0.0, -0.3), (0.24, 0.0), (0.0, 0.3)], seg=6, cfn=lambda x, y, z: HOTP)
    a.add(v, f, c, 2, M=Matrix.Rotation(math.pi / 2, 3, 'X'), off=(0, 2.45, 1.25))
mtb = part(C2, "Body", b_mtbody, MTB, mt, (0, 0, 0), [M_CHITIN, M_CRYSTAL, M_EYE])
MTH = (0, -0.55, 1.15)
def b_mthead(a):
    faceted(a, [(0.0, 0.9), (0.34, 0.98), (0.38, 1.15), (0.26, 1.32), (0.0, 1.38)], 8, lambda x, y, z: DK1, 0, off=(0, -0.75, 0), sy=1.1)
    for i, (ex, ey, ez, er) in enumerate(((0.1, -1.08, 1.3, 0.07), (-0.1, -1.08, 1.3, 0.07), (0.22, -1.0, 1.26, 0.05), (-0.22, -1.0, 1.26, 0.05), (0.05, -1.12, 1.18, 0.04), (-0.05, -1.12, 1.18, 0.04))):
        ball(a, er, (ex, ey, ez), PINK, 2, steps=4, seg=6)
    for sx in (-1, 1):
        limb(a, [(sx * 0.14, -1.0, 1.0), (sx * 0.26, -1.3, 0.92), (sx * 0.1, -1.5, 0.78)], [0.08, 0.06, 0.01], DK2, MAG1, 0)
        v, f, c = crystal(0.5, 0.07, MAG0, MAG1, seg=4)
        a.add(v, f, c, 1, M=rot_to((sx * 0.4, -0.3, 1)), off=(sx * 0.2, -0.8, 1.32))
part(C2, "Head", b_mthead, MTH, mtb, MTB, [M_CHITIN, M_CRYSTAL, M_EYE])
LEGS8 = (("Leg1L", 1, -0.45), ("Leg2L", 1, -0.1), ("Leg3L", 1, 0.3), ("Leg4L", 1, 0.75), ("Leg1R", -1, -0.45), ("Leg2R", -1, -0.1), ("Leg3R", -1, 0.3), ("Leg4R", -1, 0.75))
for nm, sx, yy in LEGS8:
    hip = (0.5 * sx, yy, 1.05)
    def b(a, sx=sx, yy=yy):
        sp = (yy - 0.15) * 0.9
        pts = [(0.5 * sx, yy, 1.05), (1.25 * sx, yy + sp, 1.95), (2.05 * sx, yy + sp * 1.7, 0.9), (2.3 * sx, yy + sp * 2.0, 0.0)]
        limb(a, pts, [0.1, 0.08, 0.06, 0.015], DK1, MAG0)
        v, f, c = crystal(0.4, 0.06, MAG0, MAG1, seg=4)
        a.add(v, f, c, 0, M=rot_to((0.3 * sx, 0, 1)), off=(1.25 * sx, yy + sp, 1.95))
    part(C2, nm, b, hip, mtb, MTB, [M_CHITIN])

# ---------------------------------------------------------------- The Prism Heart (final boss): a floating crystal core
ph = root2("PrismHeart")
PHC = (0, 0, 3.2)
def b_phcore(a):
    def cf(x, y, z):
        return mix(MAG0, MAG1, sstep(1.6, 4.8, z))
    faceted(a, [(0.0, 1.5), (1.15, 3.0), (1.05, 3.5), (0.0, 5.0)], 6, cf, 0)
    ball(a, 0.34, (0, -0.98, 3.25), hexc('#fff0fa'), 1, steps=6, seg=10)
    ball(a, 0.5, (0, -0.9, 3.25), PINK, 1, steps=6, seg=10, squash=0.6)
part(C2, "Core", b_phcore, PHC, ph, (0, 0, 0), [M_CRYSTAL, M_EYE], smooth=False)
def b_phshards(a):
    rnd = random.Random(77)
    for k in range(6):
        ang = k * math.tau / 6
        d = (math.cos(ang), math.sin(ang), rnd.uniform(-0.25, 0.35))
        v, f, c = crystal(rnd.uniform(1.0, 1.5), rnd.uniform(0.14, 0.2), MAG0, MAG1, seg=5)
        a.add(v, f, c, 0, M=rot_to(d), off=(math.cos(ang) * 2.0, math.sin(ang) * 2.0, 3.2 + d[2]))
part(C2, "Shards", b_phshards, PHC, ph, (0, 0, 0), [M_CRYSTAL], smooth=False)
def b_phring(a):
    for k in range(14):
        ang = k * math.tau / 14
        v, f, c = crystal(0.36, 0.06, VIO0, VIO1, seg=4)
        a.add(v, f, c, 0, M=rot_to((math.cos(ang), math.sin(ang), 0.0)), off=(math.cos(ang) * 2.9, math.sin(ang) * 2.9, 3.2))
part(C2, "Ring", b_phring, PHC, ph, (0, 0, 0), [M_CRYSTAL], smooth=False)

# =====================================================================================
#  WORLD 3: CINDER SHELF
# =====================================================================================
clear_coll("EXP_w3")
C3 = new_coll("EXP_w3")
_x[0] = 0.0
def root3(name):
    _x[0] += 7.0
    return empty(name, C3, (_x[0], 230, 0))

def lava_rock(seed, radius, sq, flat=-0.4):
    """basalt chunk with glowing seams: returns stone + ember parts"""
    v, f, c = rock(seed, radius=radius, sub=2, rough=0.26, squash=sq, flat_bottom=flat, c_top=ASH1, c_side=ASH0, c_low=OBS1, moss=0.0)
    return v, f, c

# ---------------------------------------------------------------- props
r = root3("Basalt")
a = Acc()
rnd = random.Random(5)
for k, (cx, cy, h, rr) in enumerate(((0, 0, 2.6, 0.42), (0.62, 0.15, 1.9, 0.38), (-0.5, 0.3, 2.1, 0.36), (0.15, 0.62, 1.4, 0.34), (-0.15, -0.55, 1.1, 0.33), (0.6, -0.45, 0.8, 0.3))):
    top = mix(hexc('#55504c'), hexc('#7a706a'), rnd.random())
    def cf(x, y, z, h=h, top=top):
        return top if z > h - 0.02 else mix(OBS1, hexc('#3e3836'), sstep(0, h, z))
    faceted(a, [(rr, 0.0), (rr, h), (0.0, h)], 6, cf, 0, off=(cx, cy, 0), phase=rnd.uniform(0, 1))
make_obj("Basalt_Mesh", a, [M_STONE], C3, parent=r)

r = root3("Obsidian")
a = Acc()
v, f, c = lava_rock(2.2, 0.6, (1.2, 1.1, 0.5), -0.3)
a.add(v, f, c, 0)
rnd = random.Random(9)
for k in range(6):
    d = (rnd.uniform(-0.6, 0.6), rnd.uniform(-0.6, 0.6), 1)
    v, f, c = crystal(rnd.uniform(0.9, 1.9), rnd.uniform(0.14, 0.26), hexc('#1a1220'), hexc('#5a3a6a'), seg=5)
    a.add(v, f, c, 1, M=rot_to(d), off=(rnd.uniform(-0.3, 0.3), rnd.uniform(-0.3, 0.3), 0.1))
make_obj("Obsidian_Mesh", a, [M_STONE, M_CHITIN], C3, parent=r)

r = root3("DeadTree")
a = Acc()
trunk = [(0, 0, 0.0), (0.05, 0.02, 0.9), (-0.05, 0.08, 1.8), (0.1, 0.0, 2.6), (0.05, -0.05, 3.1)]
limb(a, trunk, [0.32, 0.22, 0.16, 0.1, 0.03], OBS1, ASH0, 0, seg=7)
rnd = random.Random(13)
for k in range(5):
    t = 0.35 + k * 0.13
    base = Vector(trunk[1]).lerp(Vector(trunk[3]), t)
    ang = rnd.uniform(0, math.tau)
    L = rnd.uniform(0.6, 1.2)
    tip = base + Vector((math.cos(ang) * L, math.sin(ang) * L, rnd.uniform(0.2, 0.6)))
    mid = base.lerp(tip, 0.5) + Vector((0, 0, 0.15))
    limb(a, [base, mid, tip], [0.08, 0.05, 0.01], OBS1, ASH0, 0, seg=5)
# embers in the bark
for k in range(6):
    z = rnd.uniform(0.3, 2.2)
    ang = rnd.uniform(0, math.tau)
    ball(a, 0.06, (math.cos(ang) * 0.2, math.sin(ang) * 0.2, z), LAVA1, 1, steps=3, seg=5, squash=0.5)
v, f, c = rock(1.3, radius=0.6, sub=1, squash=(1.2, 1.2, 0.4), flat_bottom=-0.2, c_top=ASH1, c_side=ASH0, c_low=OBS1, moss=0.0)
a.add(v, f, c, 0)
make_obj("DeadTree_Mesh", a, [M_STONE, M_EMBER], C3, parent=r)

# ---------------------------------------------------------------- Magma Slug: a crawling crust of lava
sl = root3("Slug")
def b_slug(a):
    def cf(x, y, z):
        n = noise.noise(Vector((x * 3.1, y * 3.1, z * 3.1)))
        seam = sstep(0.12, 0.0, abs(n))
        return mix(mix(OBS1, ASH0, sstep(0.1, 0.5, z)), LAVA1, seam * 0.9)
    faceted(a, [(0.0, 0.0), (0.42, 0.04), (0.5, 0.18), (0.44, 0.34), (0.3, 0.46), (0.0, 0.5)], 12, cf, 0, sy=1.7)
    # glowing underside rim
    v, f, c = lathe([(0.46, 0.05), (0.5, 0.12)], seg=16, cfn=lambda x, y, z: LAVA0, cap_bottom=False, cap_top=False, sy=1.7)
    a.add(v, f, c, 0)
part(C3, "Body", b_slug, (0, 0, 0), sl, (0, 0, 0), [M_EMBER])
def b_slugeyes(a):
    for sx in (-1, 1):
        limb(a, [(sx * 0.12, -0.7, 0.32), (sx * 0.2, -0.85, 0.62), (sx * 0.24, -0.9, 0.78)], [0.06, 0.045, 0.03], OBS1, ASH0, 0, seg=5)
        ball(a, 0.07, (sx * 0.24, -0.92, 0.82), LAVA2, 1, steps=4, seg=6)
part(C3, "Eyes", b_slugeyes, (0, -0.7, 0.32), sl, (0, 0, 0), [M_STONE, M_EYE])

# ---------------------------------------------------------------- Fire Imp: a horned floating devil with a flame tail
im = root3("Imp")
IMB = (0, 0, 1.05)
def b_imp(a):
    def cf(x, y, z):
        return mix(hexc('#3a0d0a'), hexc('#7a1a10'), sstep(0.8, 1.3, z))
    faceted(a, [(0.0, 0.7), (0.3, 0.85), (0.32, 1.05), (0.22, 1.25), (0.0, 1.3)], 10, cf, 0)
    ball(a, 0.14, (0, -0.24, 0.98), LAVA1, 2, steps=4, seg=8, squash=0.8)
    # flame body instead of legs
    v, f, c = lathe([(0.26, 0.85), (0.2, 0.55), (0.08, 0.25), (0.0, 0.05)], seg=8, cfn=lambda x, y, z: mix(LAVA2, LAVA0, sstep(0.1, 0.8, z)))
    a.add(v, f, c, 1)
part(C3, "Body", b_imp, IMB, im, (0, 0, 0), [M_CHITIN, M_EMBER, M_EYE])
IMH = (0, 0, 1.3)
def b_imphead(a):
    faceted(a, [(0.0, 1.28), (0.24, 1.36), (0.26, 1.52), (0.17, 1.66), (0.0, 1.7)], 10, lambda x, y, z: hexc('#4a120c'), 0)
    for sx in (-1, 1):
        ball(a, 0.05, (sx * 0.1, -0.22, 1.52), LAVA2, 2, steps=4, seg=6)
        limb(a, [(sx * 0.16, -0.02, 1.62), (sx * 0.3, 0.05, 1.82), (sx * 0.28, 0.18, 2.0)], [0.06, 0.04, 0.006], hexc('#2a0c08'), hexc('#d8c8b0'), 0, seg=5)
        limb(a, [(sx * 0.24, -0.02, 1.5), (sx * 0.42, 0.0, 1.56)], [0.04, 0.008], hexc('#4a120c'), hexc('#7a1a10'), 0, seg=4)
part(C3, "Head", b_imphead, IMH, im, (0, 0, 0), [M_CHITIN, M_EMBER, M_EYE])
for nm, sx in (("ArmL", 1), ("ArmR", -1)):
    sh = (0.3 * sx, 0, 1.18)
    def b(a, sx=sx):
        limb(a, [(0.3 * sx, 0, 1.18), (0.45 * sx, -0.1, 0.95), (0.44 * sx, -0.28, 0.82)], [0.07, 0.055, 0.05], hexc('#4a120c'), hexc('#2a0c08'), 0, seg=5)
        ball(a, 0.07, (0.44 * sx, -0.32, 0.8), LAVA1, 1, steps=4, seg=6)
    part(C3, nm, b, sh, im, (0, 0, 0), [M_CHITIN, M_EMBER])
def b_imptail(a):
    limb(a, [(0, 0.22, 0.95), (0, 0.5, 0.8), (0, 0.66, 1.0), (0, 0.7, 1.25)], [0.05, 0.04, 0.03, 0.01], hexc('#4a120c'), LAVA0, 0, seg=5)
    v, f, c = crystal(0.28, 0.08, LAVA0, LAVA2, seg=4)
    a.add(v, f, c, 1, off=(0, 0.7, 1.22))
part(C3, "Tail", b_imptail, (0, 0.22, 0.95), im, (0, 0, 0), [M_CHITIN, M_EMBER])

# ---------------------------------------------------------------- Cinder Bomb: a rolling boulder with a burning fuse
bm = root3("Bomb")
BMB = (0, 0, 0.55)
def b_bomb(a):
    v, f, c = rock(9.9, radius=0.52, sub=2, rough=0.18, squash=(1.0, 1.0, 1.0), flat_bottom=-2.0, c_top=ASH0, c_side=OBS1, c_low=OBS0, moss=0.0)
    a.add(v, f, c, 0, off=(0, 0, 0.55))
    rnd = random.Random(3)
    for k in range(10):
        d = Vector((rnd.uniform(-1, 1), rnd.uniform(-1, 1), rnd.uniform(-1, 1))).normalized()
        p = Vector((0, 0, 0.55)) + d * 0.5
        ball(a, rnd.uniform(0.06, 0.1), tuple(p), LAVA1, 1, steps=3, seg=5, squash=0.4)
part(C3, "Body", b_bomb, BMB, bm, (0, 0, 0), [M_STONE, M_EMBER], smooth=False)
def b_fuse(a):
    v, f, c = lathe([(0.12, 1.02), (0.09, 1.3), (0.0, 1.55)], seg=6, cfn=lambda x, y, z: mix(LAVA0, LAVA2, sstep(1.02, 1.5, z)))
    a.add(v, f, c, 0)
part(C3, "Fuse", b_fuse, (0, 0, 1.02), bm, (0, 0, 0), [M_EMBER])

# ---------------------------------------------------------------- Obsidian Brute: a hunched glass-and-magma beast
br = root3("Brute")
BRH = (0, 0.05, 0.9)
def b_brhips(a):
    v, f, c = rock(1.7, radius=0.4, sub=1, rough=0.2, squash=(1.1, 0.9, 0.7), flat_bottom=-2, c_top=OBS2, c_side=OBS1, c_low=OBS0, moss=0.0)
    a.add(v, f, c, 0, off=(0, 0.05, 0.92))
brh = part(C3, "Hips", b_brhips, BRH, br, (0, 0, 0), [M_CHITIN], smooth=False)
for nm, sx in (("LegL", 1), ("LegR", -1)):
    hp = (0.3 * sx, 0.05, 0.85)
    def b(a, sx=sx):
        limb(a, [(0.3 * sx, 0.05, 0.86), (0.38 * sx, -0.15, 0.5), (0.34 * sx, 0.12, 0.2), (0.34 * sx, -0.08, 0.05)], [0.2, 0.16, 0.12, 0.1], OBS2, OBS0, 0, seg=7)
    part(C3, nm, b, hp, brh, BRH, [M_CHITIN])
BRT = (0, 0.05, 1.0)
def b_brtorso(a):
    v, f, c = rock(2.6, radius=0.72, sub=2, rough=0.2, squash=(1.2, 0.95, 0.85), flat_bottom=-2, c_top=OBS2, c_side=OBS1, c_low=OBS0, moss=0.0)
    a.add(v, f, c, 0, M=Matrix.Rotation(0.4, 3, 'X'), off=(0, -0.1, 1.5))
    # magma cracks and a glowing chest
    rnd = random.Random(21)
    for k in range(12):
        d = Vector((rnd.uniform(-1, 1), rnd.uniform(-1, 0.4), rnd.uniform(-0.2, 1))).normalized()
        p = Vector((0, -0.1, 1.5)) + Vector((d.x * 0.82, d.y * 0.66, d.z * 0.6))
        ball(a, rnd.uniform(0.06, 0.11), tuple(p), LAVA1, 1, steps=3, seg=5, squash=0.35)
    ball(a, 0.2, (0, -0.72, 1.45), LAVA2, 1, steps=5, seg=8, squash=0.7)
    for k in range(4):
        v, f, c = crystal(0.7 - k * 0.1, 0.13, OBS1, hexc('#5a3a6a'), seg=5)
        a.add(v, f, c, 0, M=rot_to((0, 0.6, 1)), off=(0.3 - k * 0.2, 0.3, 2.0 - k * 0.05))
brt = part(C3, "Torso", b_brtorso, BRT, brh, BRH, [M_CHITIN, M_EMBER], smooth=False)
BRHD = (0, -0.55, 1.75)
def b_brhead(a):
    v, f, c = rock(3.3, radius=0.3, sub=1, rough=0.18, squash=(1.1, 1.3, 0.85), flat_bottom=-2, c_top=OBS2, c_side=OBS1, c_low=OBS0, moss=0.0)
    a.add(v, f, c, 0, off=(0, -0.78, 1.72))
    for sx in (-1, 1):
        ball(a, 0.06, (sx * 0.13, -1.04, 1.78), LAVA2, 1, steps=4, seg=6)
        limb(a, [(sx * 0.2, -0.7, 1.9), (sx * 0.45, -0.75, 2.15), (sx * 0.5, -0.95, 2.4)], [0.09, 0.06, 0.008], OBS1, hexc('#8a7a74'), 0, seg=5)
part(C3, "Head", b_brhead, BRHD, brt, BRT, [M_CHITIN, M_EMBER], smooth=False)
for nm, sx in (("ArmL", 1), ("ArmR", -1)):
    sh = (0.72 * sx, -0.1, 1.75)
    def b(a, sx=sx):
        limb(a, [(0.72 * sx, -0.1, 1.75), (0.9 * sx, -0.25, 1.25), (0.88 * sx, -0.45, 0.8)], [0.2, 0.17, 0.15], OBS2, OBS1, 0, seg=7)
        v, f, c = rock(4.4 + sx, radius=0.3, sub=1, rough=0.2, squash=(1.0, 1.1, 0.9), flat_bottom=-2, c_top=OBS2, c_side=OBS1, c_low=OBS0, moss=0.0)
        a.add(v, f, c, 0, off=(0.88 * sx, -0.5, 0.62))
        for k in range(3):
            ball(a, 0.06, (0.88 * sx + (k - 1) * 0.12, -0.78, 0.66), LAVA1, 1, steps=3, seg=5, squash=0.5)
    part(C3, nm, b, sh, brt, BRT, [M_CHITIN, M_EMBER], smooth=False)

# ---------------------------------------------------------------- The Molten Wyrm (boss): head + segments the game threads along a curve
wy = root3("Wyrm")
def seg_builder(r, seed):
    def b(a):
        v, f, c = rock(seed, radius=r, sub=2, rough=0.16, squash=(1.0, 1.15, 0.95), flat_bottom=-2, c_top=OBS2, c_side=OBS1, c_low=OBS0, moss=0.0)
        a.add(v, f, c, 0)
        rnd = random.Random(int(seed * 10))
        for k in range(7):
            d = Vector((rnd.uniform(-1, 1), rnd.uniform(-1, 1), rnd.uniform(-0.3, 1))).normalized()
            ball(a, r * rnd.uniform(0.13, 0.2), tuple(d * r * 0.92), LAVA1, 1, steps=3, seg=5, squash=0.35)
        # dorsal spines
        for k in (-1, 0, 1):
            v, f, c = crystal(r * 0.7, r * 0.14, OBS1, hexc('#6a4a5a'), seg=4)
            a.add(v, f, c, 0, M=rot_to((0, k * 0.4, 1)), off=(0, k * r * 0.35, r * 0.8))
    return b
for i in range(6):
    r = 0.95 - i * 0.11
    part(C3, "Seg%d" % (i + 1), seg_builder(r, 11.1 + i), (0, 0, 0), wy, (0, 0, 0), [M_CHITIN, M_EMBER], smooth=False)
def b_wyhead(a):
    v, f, c = rock(19.1, radius=1.0, sub=2, rough=0.16, squash=(0.95, 1.45, 0.8), flat_bottom=-2, c_top=OBS2, c_side=OBS1, c_low=OBS0, moss=0.0)
    a.add(v, f, c, 0)
    # lower jaw, glowing maw
    v, f, c = rock(19.7, radius=0.72, sub=1, rough=0.12, squash=(0.9, 1.4, 0.5), flat_bottom=-2, c_top=OBS1, c_side=OBS1, c_low=OBS0, moss=0.0)
    a.add(v, f, c, 0, off=(0, -0.45, -0.55))
    ball(a, 0.55, (0, -0.9, -0.25), LAVA2, 1, steps=5, seg=8, squash=0.5)
    for sx in (-1, 1):
        ball(a, 0.14, (sx * 0.42, -1.0, 0.28), LAVA2, 2, steps=4, seg=8)
        limb(a, [(sx * 0.45, 0.2, 0.55), (sx * 0.9, 0.7, 1.05), (sx * 1.0, 1.3, 1.25)], [0.18, 0.12, 0.02], OBS1, hexc('#8a7a74'), 0, seg=6)
        for k in range(3):
            v, f, c = crystal(0.3, 0.06, hexc('#e8d8c8'), hexc('#ffffff'), seg=4)
            a.add(v, f, c, 0, M=rot_to((0, 0, -1)), off=(sx * (0.22 + k * 0.16), -1.15 + k * 0.18, -0.05))
part(C3, "Head", b_wyhead, (0, 0, 0), wy, (0, 0, 0), [M_CHITIN, M_EMBER, M_EYE], smooth=False)

# ---------------------------------------------------------------- The Ashen King (final boss): a crowned fire giant
ak = root3("AshKing")
AKB = (0, 0, 1.3)
def ak_chunk(a, center, radius, sq, seed, mi=0):
    v, f, c = rock(seed, radius=radius, sub=1, rough=0.2, squash=sq, flat_bottom=-1.5, c_top=OBS2, c_side=OBS1, c_low=OBS0, moss=0.0)
    a.add(v, f, c, mi, off=center)
def b_akbody(a):
    ak_chunk(a, (0, 0, 1.8), 1.0, (1.15, 0.85, 1.0), 23.3)
    ak_chunk(a, (0, 0.1, 1.05), 0.7, (1.0, 0.8, 0.7), 23.9)
    # molten heart
    ball(a, 0.42, (0, -0.72, 1.85), LAVA2, 1, steps=6, seg=10, squash=0.85)
    rnd = random.Random(31)
    for k in range(16):
        d = Vector((rnd.uniform(-1, 1), rnd.uniform(-1, 1), rnd.uniform(-0.6, 1))).normalized()
        p = Vector((0, 0, 1.8)) + Vector((d.x * 1.1, d.y * 0.82, d.z * 0.95))
        ball(a, rnd.uniform(0.07, 0.13), tuple(p), LAVA1, 1, steps=3, seg=5, squash=0.35)
    # shoulder spikes
    for sx in (-1, 1):
        for k in range(3):
            v, f, c = crystal(0.9 - k * 0.15, 0.16, OBS1, hexc('#6a4a5a'), seg=5)
            a.add(v, f, c, 0, M=rot_to((sx * 0.5, 0.2, 1)), off=(sx * (0.7 + k * 0.15), 0.1 + k * 0.12, 2.4 - k * 0.1))
akb = part(C3, "Body", b_akbody, AKB, ak, (0, 0, 0), [M_CHITIN, M_EMBER], smooth=False)
AKH = (0, -0.1, 2.75)
def b_akhead(a):
    ak_chunk(a, (0, -0.25, 3.0), 0.42, (1.1, 1.0, 0.9), 25.5)
    for sx in (-1, 1):
        ball(a, 0.08, (sx * 0.16, -0.62, 3.04), LAVA2, 1, steps=4, seg=6)
    # crown of flame
    for k in range(7):
        ang = k * math.tau / 7
        v, f, c = lathe([(0.1, 0.0), (0.07, 0.25), (0.0, 0.55 + 0.15 * (k % 2))], seg=5, cfn=lambda x, y, z: mix(LAVA0, LAVA2, sstep(0.0, 0.6, z)))
        a.add(v, f, c, 1, off=(math.cos(ang) * 0.32, math.sin(ang) * 0.3 - 0.2, 3.32))
part(C3, "Head", b_akhead, AKH, akb, AKB, [M_CHITIN, M_EMBER], smooth=False)
for nm, sx in (("ArmL", 1), ("ArmR", -1)):
    sh = (1.1 * sx, 0.0, 2.3)
    def b(a, sx=sx):
        ak_chunk(a, (1.25 * sx, 0.0, 1.95), 0.44, (0.8, 0.8, 1.2), 26.1 + sx)
        ak_chunk(a, (1.35 * sx, -0.15, 1.3), 0.4, (0.8, 0.8, 1.1), 26.6 + sx)
        ak_chunk(a, (1.35 * sx, -0.3, 0.68), 0.55, (1.0, 1.0, 0.9), 27.2 + sx)
        for k in range(4):
            ball(a, 0.08, (1.35 * sx + (k - 1.5) * 0.18, -0.72, 0.72), LAVA1, 1, steps=3, seg=5, squash=0.5)
    part(C3, nm, b, sh, akb, AKB, [M_CHITIN, M_EMBER], smooth=False)
for nm, sx in (("LegL", 1), ("LegR", -1)):
    hp = (0.52 * sx, 0.05, 0.88)
    def b(a, sx=sx):
        ak_chunk(a, (0.52 * sx, 0.05, 0.58), 0.44, (0.9, 0.9, 1.1), 28.1 + sx)
        ak_chunk(a, (0.54 * sx, -0.05, 0.17), 0.38, (1.1, 1.3, 0.6), 28.6 + sx)
    part(C3, nm, b, hp, ak, (0, 0, 0), [M_CHITIN], smooth=False)

# =====================================================================================
#  EXPORT
# =====================================================================================
sizes = {"w2.glb": export(C2, "w2.glb"), "w3.glb": export(C3, "w3.glb")}
result = {"sizes": sizes, "w2": [o.name for o in C2.objects if o.parent is None], "w3": [o.name for o in C3.objects if o.parent is None]}
print(result)
