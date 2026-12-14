# Driftfall world 6 pack: Sunscorch Dunes (desert ruins).
# Run inside Blender (does not touch the rest of the scene):
#   cd <project> && DRIFTFALL_DIR=<project> python3 -c "import bpy; exec(open('blender/build_w6.py').read())"
# Writes assets/models/w6.glb: sandstone props, scorpion, sandworm, mummy, dust devil, the Sphinx and the Sand Wyrm.
#
# Conventions match build_worlds.py: Z-up, characters face -Y, vertex colours, DF_* materials,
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

def blk(acc, cx, cy, cz, hx, hy, hz, c_lo, c_hi, mi=0, rot=None, seed=0.0, taper=1.0):
    """A sandstone block with half-extents hx, hy, hz, optionally turned by rot (radians about Z) and tilted."""
    k = 1.4142
    prof = [(k, -hz), (k * taper, hz)]
    def cf(x, y, z):
        n = noise.noise(Vector((x * 2.1 + seed, y * 2.1, z * 2.1)))
        return mul(mix(c_lo, c_hi, sstep(-hz, hz, z) * 0.8 + 0.2 * n), 0.9 + 0.2 * n)
    v, f, c = lathe(prof, seg=4, cfn=cf, phase=math.pi / 4, sx=hx, sy=hy)
    M = None
    if rot is not None:
        M = Matrix.Rotation(rot[0], 3, 'Z') @ Matrix.Rotation(rot[1], 3, 'X') @ Matrix.Rotation(rot[2], 3, 'Y')
    acc.add(v, f, c, mi, M=M, off=(cx, cy, cz))

# ---------------------------------------------------------------- palette
SS0, SS1, SS2 = hexc('#4a2c1a'), hexc('#a26a38'), hexc('#e2b070')       # sandstone: shadow, mid, lit
RS0, RS1 = hexc('#2c1a12'), hexc('#6a4026')                                # dark carved stone (guardians)
BN0, BN1 = hexc('#b4a078'), hexc('#f2e8cc')                                # bone
AM0, AM1, AM2 = hexc('#ff7208'), hexc('#ffb42a'), hexc('#fff1a0')        # amber glow
DK0, DK1, DK2 = hexc('#150b07'), hexc('#2f1c10'), hexc('#573820')         # dark chitin / hide
GD0, GD1 = hexc('#a87414'), hexc('#ffd04a')                                # gold
CA0, CA1 = hexc('#2f4e2c'), hexc('#7ea052')                                # cactus
WD0, WD1 = hexc('#4a3a2a'), hexc('#a48a62')                                # dry wood
BW0, BW1 = hexc('#473827'), hexc('#8d7857')                                # mummy wrappings
RU0, RU1 = hexc('#5a2812'), hexc('#a8582c')                                # sand wyrm rust hide

clear_coll("EXP_w6")
C6 = new_coll("EXP_w6")
_x = [0.0]
def root6(name):
    _x[0] += 8.0
    return empty(name, C6, (_x[0], 200, 0))

def sscol(z0, z1, seed=0.0, lo=SS0, hi=SS2):
    def f(x, y, z):
        n = noise.noise(Vector((x * 2.3 + seed, y * 2.3, z * 1.7)))
        return mul(mix(lo, hi, sstep(z0, z1, z) * 0.85 + 0.2 * n), 0.9 + 0.2 * n)
    return f

# =====================================================================================
#  PROPS
# =====================================================================================
# ---- broken sandstone column (tall)
r = root6("W6_Column")
a = Acc()
faceted(a, [(0.98, 0.0), (0.98, 0.42)], 4, sscol(0, 0.42, 1.0, SS0, SS1), 0, phase=math.pi / 4)
def colshaft(x, y, z):
    ang = math.atan2(y, x)
    flute = 0.86 + 0.14 * math.cos(ang * 5)
    c = mix(SS0, SS2, sstep(0.4, 3.0, z) * 0.8 + 0.08 * noise.noise(Vector((x * 3, y * 3, z * 1.5))))
    if z > 3.25:
        c = mix(c, SS2, 0.6)
    return mul(c, flute)
v, f, c = lathe([(0.64, 0.42), (0.58, 0.62), (0.5, 0.82), (0.47, 1.8), (0.45, 3.0), (0.47, 3.5)], seg=10, cfn=colshaft)
v = [Vector((p[0], p[1], (3.0 + 0.5 * (0.5 + 0.5 * math.sin(math.atan2(p[1], p[0]) * 2 + 0.9)) + 0.12 * math.sin(math.atan2(p[1], p[0]) * 5)) if p[2] > 3.0 else p[2])) for p in v]
a.add(v, f, c, 0)
# a ring of carved glow dashes round the shaft
for k in range(5):
    ang = k * math.tau / 5
    box(a, math.cos(ang) * 0.5, math.sin(ang) * 0.5, 2.1, 0.05, 0.05, 0.09, AM1, 1, M=Matrix.Rotation(ang, 3, 'Z'))
make_obj("Column_Mesh", a, [M_STONE, M_GLOW], C6, parent=r)

# ---- obelisk with glowing glyphs (tall)
r = root6("W6_Obelisk")
a = Acc()
faceted(a, [(1.1, 0.0), (1.1, 0.34)], 4, sscol(0, 0.4, 2.0, SS0, SS1), 0, phase=math.pi / 4)
faceted(a, [(0.82, 0.34), (0.5, 4.3)], 4, sscol(0.3, 4.3, 3.0, SS0, SS2), 0, phase=math.pi / 4)
faceted(a, [(0.5, 4.3), (0.0, 4.95)], 4, lambda x, y, z: mix(GD0, GD1, sstep(4.3, 4.95, z)), 2, phase=math.pi / 4)
rad = lambda z: 0.82 - 0.32 * (z - 0.34) / 3.96
rows = [(1.0, 2), (1.6, 2), (2.2, 3), (2.8, 2), (3.4, 2), (3.9, 1)]
for zc, nn in rows:
    fd = 0.7071 * rad(zc) + 0.012
    for k in range(nn):
        off = (k - (nn - 1) / 2) * 0.17
        hh = 0.075 + 0.03 * ((k + int(zc * 10)) % 2)
        box(a, fd, off, zc, 0.012, 0.05, hh, AM1, 1)
        box(a, -fd, off, zc, 0.012, 0.05, hh, AM1, 1)
        box(a, off, fd, zc, 0.05, 0.012, hh, AM1, 1)
        box(a, off, -fd, zc, 0.05, 0.012, hh, AM1, 1)
make_obj("Obelisk_Mesh", a, [M_STONE, M_GLOW, M_GOLD], C6, parent=r)

# ---- ruined temple wall (block)
r = root6("W6_Wall")
a = Acc()
blk(a, 0.0, 0.0, 0.42, 1.3, 0.46, 0.42, SS0, SS1, 0, seed=1.1)
blk(a, -0.35, 0.02, 1.2, 0.95, 0.42, 0.36, SS0, SS2, 0, seed=2.2)
blk(a, -0.7, 0.0, 1.9, 0.5, 0.38, 0.34, SS1, SS2, 0, rot=(0.12, 0.0, 0.05), seed=3.3, taper=0.82)
blk(a, 1.0, 0.05, 1.15, 0.28, 0.4, 0.3, SS0, SS1, 0, seed=4.4, taper=0.8)
for k in range(5):
    box(a, -0.75 + k * 0.32, -0.45, 1.25, 0.08, 0.012, 0.1 + 0.04 * (k % 2), AM1, 1)
box(a, -1.0, -0.47, 0.5, 0.012, 0.012, 0.012, AM1, 1)
make_obj("Wall_Mesh", a, [M_STONE, M_GLOW], C6, parent=r)

# ---- stacked sandstone blocks (short)
r = root6("W6_Blocks")
a = Acc()
blk(a, 0.0, 0.0, 0.36, 0.7, 0.66, 0.36, SS0, SS1, 0, rot=(0.0, 0.0, 0.0), seed=5.1)
blk(a, 0.12, 0.0, 1.0, 0.55, 0.58, 0.3, SS1, SS2, 0, rot=(0.35, 0.04, 0.0), seed=5.7)
blk(a, -0.45, 0.62, 0.22, 0.34, 0.3, 0.22, SS0, SS1, 0, rot=(-0.4, 0.0, 0.1), seed=6.1)
for k in range(3):
    box(a, -0.15 + k * 0.25, -0.69, 0.4, 0.07, 0.012, 0.11, AM1, 1)
make_obj("Blocks_Mesh", a, [M_STONE, M_GLOW], C6, parent=r)

# ---- wind-worn rocks (two variants)
for nm, seed, rad_, sq in (("W6_RockA", 11.3, 1.0, (1.1, 1.0, 0.62)), ("W6_RockB", 12.7, 0.9, (1.0, 1.25, 0.7))):
    r = root6(nm)
    a = Acc()
    v, f, c = rock(seed, radius=rad_, sub=2, rough=0.3, squash=sq, flat_bottom=-0.35, c_top=SS2, c_side=SS1, c_low=SS0, moss=0.5)
    a.add(v, f, c, 0)
    make_obj(nm + "_Mesh", a, [M_STONE], C6, smooth=False, parent=r)

# ---- saguaro cactus (small)
r = root6("W6_Cactus")
a = Acc()
cc = lambda t, p: mix(CA0, CA1, 0.3 + 0.6 * t + 0.1 * math.sin(math.atan2(p.y, p.x) * 4))
v, f, c = tube([(0, 0, 0), (0, 0, 0.9), (0, 0, 1.75), (0, 0, 2.05)], [0.27, 0.25, 0.2, 0.0], seg=6, cfn=cc)
a.add(v, f, c, 0)
for sx, z0, z1 in ((1, 0.7, 1.35), (-1, 0.95, 1.6)):
    v, f, c = tube([(0.12 * sx, 0, z0), (0.52 * sx, 0, z0 + 0.1), (0.62 * sx, 0, z0 + 0.45), (0.62 * sx, 0, z1 + 0.2)], [0.15, 0.14, 0.13, 0.0], seg=6, cfn=cc)
    a.add(v, f, c, 0)
ball(a, 0.07, (0, 0, 2.1), hexc('#ff6a8a'), 0, steps=3, seg=5)
make_obj("Cactus_Mesh", a, [M_PLANT], C6, smooth=False, parent=r)

# ---- dry thorn shrub (low edge)
r = root6("W6_Shrub")
a = Acc()
rnd = random.Random(21)
for k in range(6):
    ang = rnd.uniform(0, math.tau)
    L = rnd.uniform(0.5, 0.85)
    d = Vector((math.cos(ang), math.sin(ang), 0)) * L
    pts = [(0, 0, 0.02), (d.x * 0.5, d.y * 0.5, 0.35 + rnd.uniform(0, 0.15)), (d.x, d.y, 0.3 + rnd.uniform(0.1, 0.3))]
    limb(a, pts, [0.035, 0.026, 0.006], WD0, WD1, 0, seg=4)
    ball(a, 0.07, (d.x, d.y, pts[2][2]), mix(hexc('#6a7a3a'), hexc('#b8a050'), rnd.random()), 0, steps=3, seg=5, squash=0.7)
make_obj("Shrub_Mesh", a, [M_PLANT], C6, smooth=False, parent=r)

# ---- bones: ram skull and ribs half buried in the sand (low edge)
r = root6("W6_Bones")
a = Acc()
limb(a, [(-0.7, 0.0, 0.14), (0.0, 0.0, 0.2), (0.7, 0.0, 0.12)], [0.05, 0.05, 0.04], BN0, BN1, 0, seg=5)
for k in range(4):
    x = -0.5 + k * 0.32
    s = 1.0 - abs(k - 2) * 0.12
    pts = [(x, 0.02 * (-1) ** k, 0.2), (x, 0.24 * s, 0.52 * s), (x, 0.38 * s, 0.34 * s), (x, 0.3 * s, 0.06)]
    limb(a, pts, [0.04, 0.034, 0.028, 0.012], BN0, BN1, 0, seg=4)
ball(a, 0.22, (-0.95, -0.05, 0.2), BN1, 0, steps=4, seg=7, squash=0.8, sx=0.85, sy=1.2)
for sx in (-1, 1):
    limb(a, [(-0.95 + sx * 0.14, -0.05, 0.3), (-0.95 + sx * 0.34, 0.0, 0.34), (-0.95 + sx * 0.4, -0.18, 0.2)], [0.07, 0.05, 0.012], BN0, BN1, 0, seg=5)
    ball(a, 0.05, (-0.95 + sx * 0.1, -0.24, 0.27), DK0, 0, steps=3, seg=5)
make_obj("Bones_Mesh", a, [M_STONE], C6, smooth=False, parent=r)

# ---- broken sandstone shards (edge dressing)
r = root6("W6_Shard")
a = Acc()
blk(a, 0.0, 0.0, 0.4, 0.4, 0.2, 0.42, SS0, SS2, 0, rot=(0.3, 0.12, 0.2), seed=7.1, taper=0.55)
blk(a, 0.5, 0.15, 0.25, 0.28, 0.16, 0.28, SS0, SS1, 0, rot=(-0.5, -0.2, 0.1), seed=7.5, taper=0.6)
blk(a, -0.4, 0.3, 0.15, 0.22, 0.16, 0.16, SS0, SS1, 0, rot=(0.9, 0.0, 0.0), seed=8.2)
make_obj("Shard_Mesh", a, [M_STONE], C6, parent=r)

# ---- amber crystals (hang under the islands)
for nm, seed, cnt in (("W6_Amber", 61, 6), ("W6_AmberTwin", 62, 4)):
    r = root6(nm)
    a = Acc()
    crystal_cluster(a, (0, 0, 0), (0, 0, 1), seed, count=cnt, length=(1.3, 2.3), radius=(0.2, 0.34), c_base=AM0, c_tip=AM2, spread=0.6, mi=0)
    v, f, c = rock(seed * 0.17, radius=0.55, sub=1, rough=0.25, squash=(1.1, 1.0, 0.5), flat_bottom=-0.3, c_top=SS1, c_side=SS0, c_low=DK1, moss=0.0)
    a.add(v, f, c, 1, off=(0, 0, 0.05))
    make_obj(nm + "_Mesh", a, [M_CRYSTAL, M_STONE], C6, parent=r)

# =====================================================================================
#  MONSTERS
# =====================================================================================
# ---------------------------------------------------------------- Scorpion: armoured, raises its tail and stings down a lane
sc = root6("W6_Scorpion")
SCB = (0, 0, 0.42)
def b_scbody(a):
    def cf(x, y, z):
        return mul(mix(DK1, DK2, sstep(0.2, 0.56, z)), 0.9 + 0.2 * noise.noise(Vector((x * 4, y * 4, z * 4))))
    faceted(a, [(0.0, 0.16), (0.3, 0.2), (0.44, 0.34), (0.38, 0.5), (0.0, 0.57)], 8, cf, 0, sy=1.45)
    # head plate, mouth parts, eyes
    faceted(a, [(0.0, 0.2), (0.22, 0.26), (0.24, 0.4), (0.0, 0.46)], 6, lambda x, y, z: DK2, 0, off=(0, -0.62, 0.0), sy=0.8)
    for sx in (-1, 1):
        ball(a, 0.06, (sx * 0.12, -0.76, 0.46), AM2, 2, steps=4, seg=6)
        limb(a, [(sx * 0.07, -0.78, 0.26), (sx * 0.13, -0.9, 0.2)], [0.05, 0.01], BN0, BN1, 0, seg=4)
    # amber plates along the back
    for i, (yy, zz, s) in enumerate(((-0.25, 0.54, 1.0), (0.05, 0.58, 1.2), (0.35, 0.52, 0.9))):
        v, f, c = crystal(0.28 * s, 0.07 * s, AM0, AM2, seg=5)
        a.add(v, f, c, 1, M=rot_to((0, 0.15, 1)), off=(0, yy, zz - 0.04))
    # tail socket
    ball(a, 0.14, (0, 0.5, 0.4), DK2, 0, steps=4, seg=6)
part(C6, "Body", b_scbody, SCB, sc, (0, 0, 0), [M_CHITIN, M_CRYSTAL, M_EYE])
TLB = (0, 0.46, 0.4)
def b_sctail(a):
    pts = [(0, 0.55, 0.45), (0, 0.85, 0.6), (0, 1.02, 0.98), (0, 0.9, 1.36), (0, 0.55, 1.5)]
    rr = [0.15, 0.14, 0.125, 0.11, 0.095]
    for i, (p, r0) in enumerate(zip(pts, rr)):
        ball(a, r0, p, mix(DK1, DK2, 0.3 + 0.2 * (i % 2)), 0, steps=4, seg=6)
        if i < len(pts) - 1:
            q = pts[i + 1]
            limb(a, [p, ((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2), q], [r0 * 0.9, r0 * 0.85, rr[i + 1] * 0.9], DK2, DK1, 0, seg=6)
    # stinger: glowing bulb and a bone barb aimed forward and down
    ball(a, 0.15, (0, 0.38, 1.46), AM1, 1, steps=4, seg=7)
    v, f, c = crystal(0.42, 0.07, BN0, BN1, seg=4)
    a.add(v, f, c, 0, M=rot_to((0, -0.7, -0.75)), off=(0, 0.34, 1.44))
part(C6, "Tail", b_sctail, TLB, sc, (0, 0, 0), [M_CHITIN, M_EMBER])
for nm, sx in (("ClawL", 1), ("ClawR", -1)):
    sh = (0.32 * sx, -0.42, 0.42)
    def b(a, sx=sx):
        limb(a, [(0.3 * sx, -0.42, 0.42), (0.62 * sx, -0.7, 0.45), (0.66 * sx, -0.98, 0.4)], [0.1, 0.09, 0.09], DK1, DK2, 0, seg=6)
        ball(a, 0.17, (0.66 * sx, -1.05, 0.4), DK2, 0, steps=4, seg=7, squash=0.8, sx=1.0, sy=1.15)
        for k, ox in enumerate((-0.12, 0.12)):
            v, f, c = crystal(0.42, 0.095, DK2, BN1, seg=5)
            a.add(v, f, c, 0, M=rot_to((-ox * 0.5 * sx + ox * 0.8, -1, 0)), off=(0.66 * sx + ox * 0.6, -1.12, 0.4))
    part(C6, nm, b, sh, sc, (0, 0, 0), [M_CHITIN])
for nm, sx, yy in (("Leg1L", 1, -0.25), ("Leg2L", 1, 0.0), ("Leg3L", 1, 0.25), ("Leg1R", -1, -0.25), ("Leg2R", -1, 0.0), ("Leg3R", -1, 0.25)):
    hip = (0.3 * sx, yy, 0.36)
    def b(a, sx=sx, yy=yy):
        spread = yy * 0.7
        limb(a, [(0.3 * sx, yy, 0.36), (0.62 * sx, yy + spread, 0.58), (0.86 * sx, yy + spread * 1.5, 0.0)], [0.055, 0.045, 0.012], DK1, DK2, 0, seg=5)
    part(C6, nm, b, hip, sc, (0, 0, 0), [M_CHITIN])

# ---------------------------------------------------------------- Sandworm: a ribbed worm with a toothed, glowing maw
wm = root6("W6_Worm")
def b_wmbody(a):
    v, f, c = rock(31.7, radius=1.0, sub=1, rough=0.12, squash=(1.0, 1.0, 0.3), flat_bottom=-0.4, c_top=SS2, c_side=SS1, c_low=SS0, moss=0.7)
    a.add(v, f, c, 0, off=(0, 0, 0.02))
    prof = [(0.0, 0.0)]
    z = 0.05
    for i in range(9):
        r1 = 0.66 - 0.012 * i
        prof.append((r1, z)); prof.append((r1 * 0.86, z + 0.09)); z += 0.18
    prof.append((0.46, z))
    def cf(x, y, zz):
        band = 0.5 + 0.5 * math.sin(zz * 17.5)
        return mul(mix(RU0, RU1, band * 0.65 + 0.2 * sstep(0, 1.6, zz)), 0.9 + 0.2 * noise.noise(Vector((x * 3, y * 3, zz * 3))))
    faceted(a, prof, 8, cf, 0, off=(0, 0.0, 0.0))
    # a spine of amber plates down the back (the side facing away from the maw)
    for i in range(6):
        v, f, c = crystal(0.26 + 0.02 * i, 0.07, AM0, AM2, seg=4)
        a.add(v, f, c, 1, M=rot_to((0, 0.9, 0.5)), off=(0, 0.5 - 0.02 * i, 0.2 + i * 0.27))
part(C6, "Body", b_wmbody, (0, 0, 0), wm, (0, 0, 0), [M_CHITIN, M_CRYSTAL])
WHP = (0, 0, 1.75)
def b_wmhead(a):
    def cf(x, y, z):
        return mul(mix(RU0, RU1, 0.45 + 0.5 * sstep(1.4, 2.2, z)), 0.9 + 0.2 * noise.noise(Vector((x * 3, y * 3, z * 3))))
    faceted(a, sphere_profile(0.66, 6, squash=0.85), 9, cf, 0, off=(0, 0.05, 1.8), sy=1.1)
    # the maw: a glowing throat ringed with bone teeth, facing forward and a little down
    v, f, c = lathe([(0.0, 0.0), (0.36, 0.0)], seg=10, cfn=lambda x, y, z: mix(AM2, AM1, sstep(0.0, 0.36, math.hypot(x, y))), cap_bottom=False, cap_top=False)
    a.add(v, f, c, 1, M=Matrix.Rotation(-math.pi / 2 - 0.25, 3, 'X'), off=(0, -0.55, 1.74))
    for k in range(10):
        ang = k * math.tau / 10
        cy, cz = math.cos(ang), math.sin(ang)
        base = (cy * 0.4, -0.55 - cz * 0.1, 1.74 + cz * 0.4)
        v, f, c = crystal(0.32, 0.055, BN0, BN1, seg=4)
        a.add(v, f, c, 0, M=rot_to((-cy * 0.35, -1, -cz * 0.35)), off=base)
    for sx in (-1, 1):
        ball(a, 0.07, (sx * 0.4, -0.35, 2.1), AM2, 2, steps=4, seg=6)
    for i in range(4):
        v, f, c = crystal(0.34 - 0.04 * i, 0.07, DK2, BN1, seg=4)
        a.add(v, f, c, 0, M=rot_to((0, 0.85, 0.5)), off=(0, 0.45 + 0.1 * i, 2.1 - 0.12 * i))
part(C6, "Head", b_wmhead, WHP, wm, (0, 0, 0), [M_CHITIN, M_EMBER, M_EYE], smooth=False)

# ---------------------------------------------------------------- Mummy: wrapped, shambling, lashes with bandages
mu = root6("W6_Mummy")
def wcol(x, y, z):
    band = 0.5 + 0.5 * math.sin(z * 34 + math.atan2(y, x) * 2.0)
    band = 1.0 if band > 0.5 else 0.0
    n = noise.noise(Vector((x * 5, y * 5, z * 5)))
    return mul(mix(BW0, BW1, band * 0.8 + 0.2 * n), 0.85 + 0.25 * (0.5 + 0.5 * n))
MUB = (0, 0, 0.95)
def b_mubody(a):
    prof = [(0.0, 0.66), (0.3, 0.72)]
    zz = 0.78
    for i in range(7):
        rr = 0.36 + 0.06 * math.sin(i / 6.0 * math.pi)
        prof.append((rr, zz)); prof.append((rr * 0.9, zz + 0.05)); zz += 0.1
    prof.append((0.3, zz)); prof.append((0.0, zz + 0.04))
    faceted(a, prof, 8, wcol, 0, sx=1.0, sy=0.8)
    # a cracked-open chest: the cursed ember inside
    box(a, 0.0, -0.31, 1.12, 0.035, 0.02, 0.13, AM1, 1)
    box(a, 0.0, -0.31, 1.12, 0.1, 0.02, 0.03, AM1, 1)
    box(a, -0.1, -0.3, 0.95, 0.03, 0.02, 0.05, AM0, 1)
    # shoulder pads of wound cloth
    for sx in (-1, 1):
        ball(a, 0.2, (sx * 0.4, 0.0, 1.38), mix(BW0, BW1, 0.5), 0, steps=4, seg=7, squash=0.8)
part(C6, "Body", b_mubody, MUB, mu, (0, 0, 0), [M_CLOTH, M_EMBER], smooth=False)
MUH = (0, 0, 1.5)
def b_muhead(a):
    faceted(a, sphere_profile(0.27, 5, squash=1.1), 9, wcol, 0, off=(0, -0.03, 1.74))
    for sx in (-1, 1):
        ball(a, 0.065, (sx * 0.11, -0.25, 1.77), AM2, 1, steps=4, seg=6, squash=0.7)
    faceted(a, [(0.285, -0.035), (0.29, 0.035)], 9, lambda x, y, z: mix(GD0, GD1, 0.6 + 0.4 * z * 10), 2, off=(0, -0.03, 1.86))
    # a trailing knot of bandage
    limb(a, [(0.0, 0.2, 1.7), (0.0, 0.42, 1.6), (0.0, 0.55, 1.42)], [0.05, 0.04, 0.02], BW1, BW0, 0, seg=4)
part(C6, "Head", b_muhead, MUH, mu, (0, 0, 0), [M_CLOTH, M_EYE, M_GOLD], smooth=False)
for nm, sx in (("ArmL", 1), ("ArmR", -1)):
    sh = (0.42 * sx, 0.0, 1.36)
    def b(a, sx=sx):
        ap = [(0.42 * sx, 0, 1.36), (0.45 * sx, -0.1, 1.32), (0.48 * sx, -0.2, 1.28), (0.5 * sx, -0.3, 1.24), (0.5 * sx, -0.4, 1.22), (0.5 * sx, -0.5, 1.21), (0.5 * sx, -0.66, 1.2)]
        v, f, c = tube(ap, [0.14, 0.115, 0.135, 0.11, 0.125, 0.095, 0.1], seg=6, cfn=lambda t, p: wcol(p.x, p.y, p.z))
        a.add(v, f, c, 0)
        ball(a, 0.12, (0.5 * sx, -0.74, 1.18), BW1, 0, steps=3, seg=6)
        # hanging loose bandage
        limb(a, [(0.5 * sx, -0.5, 1.2), (0.55 * sx, -0.46, 0.95), (0.55 * sx, -0.4, 0.62)], [0.07, 0.06, 0.02], BW1, BW0, 0, seg=4)
    part(C6, nm, b, sh, mu, (0, 0, 0), [M_CLOTH], smooth=False)
for nm, sx in (("LegL", 1), ("LegR", -1)):
    hp = (0.17 * sx, 0.0, 0.78)
    def b(a, sx=sx):
        lp = [(0.17 * sx, 0, 0.8), (0.175 * sx, -0.01, 0.68), (0.18 * sx, -0.02, 0.56), (0.19 * sx, -0.04, 0.44), (0.195 * sx, -0.02, 0.32), (0.2 * sx, 0.0, 0.2), (0.2 * sx, 0.0, 0.1)]
        v, f, c = tube(lp, [0.16, 0.13, 0.15, 0.125, 0.14, 0.115, 0.12], seg=6, cfn=lambda t, p: wcol(p.x, p.y, p.z))
        a.add(v, f, c, 0)
        blk(a, 0.2 * sx, -0.1, 0.06, 0.12, 0.2, 0.06, BW0, BW1, 0, seed=sx)
    part(C6, nm, b, hp, mu, (0, 0, 0), [M_CLOTH], smooth=False)
def b_muwrap(a):
    v, f, c = tube([(0.0, 0.3, 1.15), (0.0, 0.5, 0.8), (0.04, 0.56, 0.45), (0.0, 0.5, 0.15)], [0.12, 0.1, 0.08, 0.01], seg=4, cfn=lambda t, p: mix(BW1, BW0, t))
    a.add(v, f, c, 0)
part(C6, "Wrap", b_muwrap, (0, 0.3, 1.15), mu, (0, 0, 0), [M_CLOTH], smooth=False)

# ---------------------------------------------------------------- Dust Devil: a spinning funnel with debris rings and glowing eyes
dv = root6("W6_Devil")
def b_dvbody(a):
    zs = [0.0, 0.32, 0.66, 1.02, 1.4, 1.8, 2.2]
    rs = [0.05, 0.2, 0.38, 0.58, 0.8, 1.02, 1.2]
    for i in range(len(zs) - 1):
        def cf(x, y, z, i=i):
            ang = math.atan2(y, x)
            return mul(mix(DK1, RU1, 0.25 + 0.35 * i / 6.0 + 0.2 * math.sin(ang * 3 + i)), 0.9 + 0.2 * noise.noise(Vector((x * 3, y * 3, z * 3))))
        v, f, c = lathe([(rs[i] * 0.93, zs[i]), (rs[i + 1] * 0.9, zs[i + 1])], seg=9, cfn=lambda x, y, z, cf=cf: cf(x, y, z), cap_bottom=False, cap_top=False, phase=i * 0.35)
        a.add(v, f, c, 0)
        # glowing lip between the layers
        v, f, c = lathe([(rs[i + 1] * 0.9, zs[i + 1] - 0.03), (rs[i + 1] * 1.04, zs[i + 1] + 0.01)], seg=9, cfn=lambda x, y, z: mix(AM1, AM0, 0.4), cap_bottom=False, cap_top=False, phase=(i + 1) * 0.35)
        a.add(v, f, c, 1)
    v, f, c = lathe([(0.0, 2.2), (1.15, 2.2)], seg=9, cfn=lambda x, y, z: DK1, cap_bottom=False, cap_top=False)
    a.add(v, f, c, 0)
part(C6, "Body", b_dvbody, (0, 0, 0), dv, (0, 0, 0), [M_CHITIN, M_EMBER], smooth=False)
def b_dvface(a):
    for sx in (-1, 1):
        ball(a, 0.12, (sx * 0.32, -0.93, 1.62), AM2, 0, steps=4, seg=7, squash=0.8)
    ball(a, 0.14, (0.0, -0.9, 1.22), AM1, 0, steps=4, seg=7, squash=0.5, sx=2.0)
part(C6, "Face", b_dvface, (0, 0, 1.5), dv, (0, 0, 0), [M_EYE], smooth=False)
def ring_bits(seed, rad_, zr, n, col_a, col_b):
    def b(a):
        rnd = random.Random(seed)
        for k in range(n):
            ang = k * math.tau / n + rnd.uniform(-0.2, 0.2)
            z = zr + rnd.uniform(-0.18, 0.18)
            p = (math.cos(ang) * rad_, math.sin(ang) * rad_, z)
            if k % 3 == 0:
                v, f, c = rock(seed + k, radius=0.11, sub=1, rough=0.3, squash=(1.2, 0.8, 0.8), flat_bottom=-2, c_top=BN1, c_side=BN0, c_low=SS0, moss=0.5)
                a.add(v, f, c, 0, off=p)
            else:
                ball(a, 0.07, p, mix(col_a, col_b, rnd.random()), 1, steps=3, seg=5, squash=0.6)
    return b
part(C6, "Ring", ring_bits(41, 1.35, 1.35, 8, AM0, AM1), (0, 0, 1.35), dv, (0, 0, 0), [M_STONE, M_EMBER], smooth=False)
part(C6, "Ring2", ring_bits(77, 0.95, 0.6, 6, AM0, AM1), (0, 0, 0.6), dv, (0, 0, 0), [M_STONE, M_EMBER], smooth=False)

# ---------------------------------------------------------------- THE SPHINX (boss, island 5): a guardian of black sandstone with a blazing sun-crown
sp = root6("W6_Sphinx")
SPB = (0, 0.1, 1.5)
def b_spbody(a):
    def cf(x, y, z):
        n = noise.noise(Vector((x * 2.2, y * 2.2, z * 2.2)))
        return mul(mix(RS0, RS1, sstep(0.5, 2.3, z) * 0.8 + 0.25 * n), 0.9 + 0.2 * n)
    faceted(a, sphere_profile(0.85, 7, squash=0.9), 10, cf, 0, off=(0, 0.3, 1.5), sx=1.0, sy=1.85)
    faceted(a, sphere_profile(0.8, 6, squash=0.95), 9, cf, 0, off=(0, -0.65, 1.7))
    for sx in (-1, 1):
        faceted(a, sphere_profile(0.62, 6), 9, cf, 0, off=(sx * 0.62, 1.15, 1.45))
    # gold collar round the chest, carved inlays along the flanks
    faceted(a, [(0.8, 0.0), (0.92, 0.04), (0.92, 0.22), (0.78, 0.28)], 12, lambda x, y, z: mix(GD0, GD1, 0.5 + 0.5 * math.sin(math.atan2(y, x) * 6)), 2, off=(0, -0.95, 1.85), M=Matrix.Rotation(1.0, 3, 'X'))
    for sx in (-1, 1):
        for k in range(5):
            box(a, sx * 0.84, 0.0 + k * 0.34, 1.55 + 0.1 * (k % 2), 0.02, 0.12, 0.05 + 0.03 * (k % 2), AM1, 1)
    # stone wings folded on the back, edged with amber glyphs
    for sx in (-1, 1):
        blk(a, sx * 0.55, 0.45, 2.45, 0.1, 0.8, 0.58, RS0, RS1, 0, rot=(0.0, 0.0, sx * 0.3), seed=9.0 + sx, taper=0.7)
        for k in range(4):
            box(a, sx * (0.66 + 0.04 * k), 0.15 + k * 0.28, 2.55 + 0.06 * k, 0.015, 0.07, 0.1, AM1, 1)
part(C6, "Body", b_spbody, SPB, sp, (0, 0, 0), [M_STONE, M_GLOW, M_GOLD], smooth=False)
SPH = (0, -1.25, 2.4)
def b_sphead(a):
    def stripes(x, y, z):
        return mix(GD0, GD1, 0.45 + 0.55 * math.sin((z + y) * 26) ** 2)
    faceted(a, sphere_profile(0.46, 6, squash=1.05), 9, lambda x, y, z: mix(RS1, SS1, 0.55), 0, off=(0, -1.55, 2.78))
    faceted(a, sphere_profile(0.68, 6, squash=0.82), 10, stripes, 2, off=(0, -1.38, 3.02))
    for sx in (-1, 1):
        blk(a, sx * 0.6, -1.32, 2.48, 0.13, 0.36, 0.6, GD0, GD1, 2, rot=(0.0, 0.0, 0.0), seed=3 + sx, taper=0.9)
        ball(a, 0.085, (sx * 0.19, -1.97, 2.86), AM2, 4, steps=4, seg=7, squash=0.7)
    blk(a, 0.0, -1.97, 2.72, 0.06, 0.07, 0.12, RS1, SS1, 0)
    blk(a, 0.0, -1.85, 2.32, 0.1, 0.1, 0.34, GD0, GD1, 2, rot=(0.0, 0.25, 0.0))
    # the blazing sun-crown: an amber ring with rays behind the head, and a cobra of gold on the brow
    v, f, c = lathe([(0.66, -0.05), (1.02, -0.05), (1.02, 0.05), (0.66, 0.05)], seg=16, cfn=lambda x, y, z: mix(AM1, AM2, 0.5 + 0.5 * math.sin(math.atan2(y, x) * 8)))
    a.add(v, f, c, 1, M=Matrix.Rotation(math.pi / 2, 3, 'X'), off=(0, -1.12, 3.5))
    for k in range(10):
        ang = k * math.tau / 10 + 0.13
        d = Vector((math.cos(ang), 0.0, math.sin(ang)))
        v, f, c = crystal(0.5 if k % 2 else 0.38, 0.075, AM0, AM2, seg=4)
        a.add(v, f, c, 3, M=rot_to(d), off=Vector((0, -1.12, 3.5)) + d * 1.0)
    v, f, c = crystal(0.5, 0.075, GD0, GD1, seg=5)
    a.add(v, f, c, 2, M=rot_to((0, -0.5, 1)), off=(0, -1.98, 3.15))
part(C6, "Head", b_sphead, SPH, sp, (0, 0, 0), [M_STONE, M_GLOW, M_GOLD, M_CRYSTAL, M_EYE], smooth=False)
for nm, sx, yy in (("LegFL", 1, -0.75), ("LegFR", -1, -0.75), ("LegBL", 1, 1.2), ("LegBR", -1, 1.2)):
    sh = (0.58 * sx, yy, 1.5)
    def b(a, sx=sx, yy=yy):
        front = yy < 0
        pts = [(0.58 * sx, yy, 1.55), (0.58 * sx, yy - (0.1 if front else -0.35), 0.85), (0.58 * sx, yy - (0.2 if front else -0.05), 0.2)]
        limb(a, pts, [0.34, 0.26, 0.23], RS1, RS0, 0, seg=7)
        faceted(a, sphere_profile(0.3, 4, squash=0.55), 8, lambda x, y, z: mix(RS0, RS1, 0.6), 0, off=(0.58 * sx, pts[2][1] - 0.12, 0.14), sy=1.4)
        for k in (-1, 1):
            v, f, c = crystal(0.24, 0.05, BN0, BN1, seg=4)
            a.add(v, f, c, 0, M=rot_to((k * 0.2, -1, -0.15)), off=(0.58 * sx + k * 0.13, pts[2][1] - 0.4, 0.12))
    part(C6, nm, b, sh, sp, (0, 0, 0), [M_STONE], smooth=False)
def b_sptail(a):
    limb(a, [(0, 1.7, 1.5), (0, 2.3, 1.35), (0, 2.75, 1.75), (0, 2.65, 2.3)], [0.17, 0.15, 0.12, 0.09], RS1, RS0, 0, seg=6)
    ball(a, 0.22, (0, 2.62, 2.45), AM1, 1, steps=4, seg=7)
    for k in range(5):
        ang = k * math.tau / 5
        v, f, c = crystal(0.3, 0.06, AM0, AM2, seg=4)
        a.add(v, f, c, 2, M=rot_to((math.cos(ang), math.sin(ang) * 0.4, 0.8)), off=(0, 2.62, 2.5))
part(C6, "Tail", b_sptail, (0, 1.7, 1.5), sp, (0, 0, 0), [M_STONE, M_EMBER, M_CRYSTAL], smooth=False)

# ---------------------------------------------------------------- THE SAND WYRM (final boss): a head and six armoured segments the game threads along a curve
wy = root6("W6_Wyrm")
def seg_builder(r, seed):
    def b(a):
        def cf(x, y, z):
            ring = 0.5 + 0.5 * math.sin(z / r * 6.5)
            return mul(mix(RU0, RU1, 0.25 + 0.55 * ring), 0.9 + 0.2 * noise.noise(Vector((x * 2.5, y * 2.5, z * 2.5))))
        prof = [(0.0, -r * 0.95), (r * 0.62, -r * 0.78), (r * 0.98, -r * 0.35), (r * 0.9, 0.0), (r * 1.0, r * 0.32), (r * 0.7, r * 0.8), (0.0, r * 0.98)]
        faceted(a, prof, 8, cf, 0, sy=1.12)
        # bone plates and amber spines across the back
        rnd = random.Random(int(seed * 10))
        for k in range(3):
            ang = rnd.uniform(-0.9, 0.9)
            d = Vector((math.sin(ang) * 0.9, rnd.uniform(-0.3, 0.3), 1.0)).normalized()
            v, f, c = crystal(r * rnd.uniform(0.5, 0.8), r * 0.12, BN0, BN1, seg=4)
            a.add(v, f, c, 0, M=rot_to(d), off=d * r * 0.8)
        for k in range(3):
            d = Vector((rnd.uniform(-1, 1), rnd.uniform(-1, 1), rnd.uniform(0.0, 0.6))).normalized()
            ball(a, r * 0.17, tuple(d * r * 0.95), AM1, 1, steps=3, seg=5, squash=0.45)
    return b
for i in range(6):
    r_ = 1.0 - i * 0.11
    part(C6, "Seg%d" % (i + 1), seg_builder(r_, 51.3 + i), (0, 0, 0), wy, (0, 0, 0), [M_CHITIN, M_EMBER], smooth=False)
def b_wyhead(a):
    def cf(x, y, z):
        return mul(mix(RU0, RU1, 0.3 + 0.5 * sstep(-0.6, 0.9, z)), 0.9 + 0.2 * noise.noise(Vector((x * 2.5, y * 2.5, z * 2.5))))
    faceted(a, sphere_profile(1.05, 6, squash=0.85), 9, cf, 0, sy=1.35)
    # round, toothed maw facing forward: glowing throat, three rings of bone teeth
    v, f, c = lathe([(0.0, 0.0), (0.46, 0.0), (0.74, 0.0)], seg=14, cfn=lambda x, y, z: mix(AM2, AM0, sstep(0.0, 0.74, math.hypot(x, y))), cap_bottom=False, cap_top=False)
    a.add(v, f, c, 1, M=Matrix.Rotation(-math.pi / 2 - 0.2, 3, 'X'), off=(0, -1.22, -0.05))
    for ring_i, (rr, nn, L) in enumerate(((0.78, 10, 0.5), (0.54, 7, 0.38))):
        for k in range(nn):
            ang = k * math.tau / nn + ring_i * 0.3
            cy, cz = math.cos(ang), math.sin(ang)
            v, f, c = crystal(L, 0.09 - 0.02 * ring_i, BN0, BN1, seg=4)
            a.add(v, f, c, 0, M=rot_to((-cy * 0.3, -1, -cz * 0.3)), off=(cy * rr, -1.2 - 0.06 * cz - ring_i * 0.04, -0.05 + cz * rr))
    for sx in (-1, 1):
        ball(a, 0.15, (sx * 0.78, -0.62, 0.55), AM2, 2, steps=4, seg=8)
        limb(a, [(sx * 0.7, 0.1, 0.62), (sx * 1.2, 0.6, 0.95), (sx * 1.35, 1.2, 0.8)], [0.2, 0.14, 0.02], RU0, BN1, 0, seg=6)
    for i in range(4):
        v, f, c = crystal(0.7 - 0.08 * i, 0.12, BN0, BN1, seg=4)
        a.add(v, f, c, 0, M=rot_to((0, 0.7, 1)), off=(0, 0.1 + 0.28 * i, 0.9 - 0.04 * i))
part(C6, "Head", b_wyhead, (0, 0, 0), wy, (0, 0, 0), [M_CHITIN, M_EMBER, M_EYE], smooth=False)

# =====================================================================================
#  EXPORT
# =====================================================================================
size = export(C6, "w6.glb")
tris = {o.name: len(o.data.polygons) for o in C6.objects if o.type == 'MESH'}
print({"w6.glb": size, "roots": [o.name for o in C6.objects if o.parent is None], "faces": sum(tris.values())})
