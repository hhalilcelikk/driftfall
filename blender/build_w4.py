# Driftfall world 4 pack: Frostveil Peaks (snow, ice and pines).
# Props, four monsters and two bosses. Run headless:
#   cd <copy> && DRIFTFALL_DIR=<copy> python3 -c "import bpy; exec(open('blender/build_w4.py').read())"
# Writes assets/models/w4.glb.
#
# Conventions match build_worlds.py: Z-up, characters face -Y, origin at the feet, vertex colours,
# DF_* materials, multi-part monsters split at their joints (object origin = pivot).
# Every root is named W4_* (no trailing digits: the loader strips them).

import os
_DIR = os.environ.get("DRIFTFALL_DIR", "/home/claude/wt/w4")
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

def spike(acc, base, direction, length, radius, c0, c1, mi=0, seg=5, spin=0.0):
    """a crystal shard from base along direction"""
    v, f, c = crystal(length, radius, c0, c1, seg=seg)
    acc.add(v, f, c, mi, M=rot_to(direction) @ Matrix.Rotation(spin, 3, 'Z'), off=base)

def cone(acc, base, direction, length, radius, c0, c1, mi=0, seg=4, spin=0.0):
    """a plain cone (fur tuft, horn, ear)"""
    v, f, c = lathe([(radius, 0.0), (radius * 0.55, length * 0.5), (0.0, length)], seg=seg,
                    cfn=lambda x, y, z: mix(c0, c1, z / max(length, 1e-6)), cap_top=False)
    acc.add(v, f, c, mi, M=rot_to(direction) @ Matrix.Rotation(spin, 3, 'Z'), off=base)

def chunk(acc, center, radius, sq, seed, cols, mi=0, rough=0.2, snow=None, sub=1):
    """a faceted block (rock helper); cols = (low, side, top); snow = height of the snow line (-1..1)"""
    lo, side, top = cols
    v, f, c = rock(seed, radius=radius, sub=sub, rough=rough, squash=sq, flat_bottom=-1.5,
                   c_top=top, c_side=side, c_low=lo, moss=(snow if snow is not None else 0.0))
    if snow is None:
        c = [mix(lo, side, 0.5 + 0.5 * (p.z / max(radius, 1e-6))) for p in v]
    acc.add(v, f, c, mi, off=center)

ROT_X90 = Matrix.Rotation(math.pi / 2, 3, 'X')     # lathe axis (local z) -> -Y (forward), local y -> +Z

# ---------------------------------------------------------------- palette
# enemies: dark fur and black ice, glowing icy cyan
F0, F1, F2, FT = hexc('#0c111a'), hexc('#18202f'), hexc('#27344b'), hexc('#a9bfd6')
K0, K1, K2 = hexc('#0a111e'), hexc('#142238'), hexc('#223a5e')
EI0, EI1 = hexc('#1286c8'), hexc('#c8f8ff')            # enemy ice (glows)
EYE, CORE = hexc('#8ff6ff'), hexc('#eafdff')
# environment: snow, pale ice, dark pines, blue stone
VI0, VI1 = hexc('#2f5f8c'), hexc('#d4efff')            # environment ice
S0, S1, S2 = hexc('#7f93aa'), hexc('#cdd9e6'), hexc('#eef4f9')
R0, R1, R2 = hexc('#1f2531'), hexc('#343f50'), hexc('#4f5d72')
P0, P1, P2 = hexc('#0a1d20'), hexc('#123232'), hexc('#1f4a46')
B0, B1 = hexc('#22191c'), hexc('#3b2d31')
BONE = hexc('#d6dde6')

clear_coll("EXP_w4")
C4 = new_coll("EXP_w4")
_x = [0.0]
def root4(name):
    _x[0] += 7.0
    return empty(name, C4, (_x[0], 260, 0))

# =====================================================================================
#  PROPS
# =====================================================================================

# ---------------------------------------------------------------- snowy pine (tall)
r = root4("W4_Pine")
a = Acc()
limb(a, [(0, 0, -0.1), (0.02, 0.0, 1.2), (0.0, 0.02, 3.9)], [0.2, 0.15, 0.05], B0, B1, 0, seg=6)
rnd = random.Random(11)
tiers = ((0.55, 1.35, 1.25), (1.35, 1.1, 1.15), (2.1, 0.86, 1.0), (2.8, 0.6, 0.9), (3.4, 0.36, 0.75))
for k, (z0, R, h) in enumerate(tiers):
    n = 9
    verts, faces, cols = [], [], []
    ph = rnd.uniform(0, 1)
    # a jagged skirt of branch tips (alternating long / short), rising to the tip
    for j in range(n * 2):
        ang = math.tau * j / (n * 2) + ph
        rr = R * (1.0 if j % 2 == 0 else 0.62)
        zz = z0 - (0.16 if j % 2 == 0 else 0.0) * R
        verts.append((math.cos(ang) * rr, math.sin(ang) * rr, zz))
        cols.append(P1 if j % 2 == 0 else P0)
    mid0 = len(verts)
    for j in range(n * 2):
        ang = math.tau * j / (n * 2) + ph + 0.1
        rr = R * 0.5
        verts.append((math.cos(ang) * rr, math.sin(ang) * rr, z0 + h * 0.42))
        # snow lies on the upper half of each tier
        cols.append(mix(S1, S2, rnd.random()) if rnd.random() < 0.75 else P2)
    tip = len(verts)
    verts.append((0, 0, z0 + h))
    cols.append(S2)
    under = len(verts)
    verts.append((0, 0, z0 + 0.05))
    cols.append(P0)
    for j in range(n * 2):
        j1 = (j + 1) % (n * 2)
        faces.append([j, j1, mid0 + j1, mid0 + j])
        faces.append([mid0 + j, mid0 + j1, tip])
        faces.append([j1, j, under])
    a.add(verts, faces, cols, 1)
make_obj("PineMesh", a, [M_STONE, M_PLANT], C4, parent=r)

# ---------------------------------------------------------------- ice spire (tall / crystal)
r = root4("W4_IceSpire")
a = Acc()
chunk(a, (0, 0, 0.0), 0.9, (1.25, 1.15, 0.5), 3.3, (R0, R1, S2), 0, rough=0.28, snow=0.35, sub=2)
spike(a, (0.05, 0.0, 0.1), (0.08, 0.05, 1.0), 3.4, 0.42, VI0, VI1, 1, seg=6)
crystal_cluster(a, (0.25, 0.15, 0.15), (0.35, 0.2, 1.0), 41, count=5, length=(1.0, 2.1), radius=(0.15, 0.26), c_base=VI0, c_tip=VI1, spread=0.75, mi=1)
crystal_cluster(a, (-0.35, -0.2, 0.1), (-0.5, -0.2, 0.8), 42, count=4, length=(0.6, 1.2), radius=(0.1, 0.18), c_base=VI0, c_tip=VI1, spread=0.6, mi=1)
make_obj("SpireMesh", a, [M_STONE, M_CRYSTAL], C4, parent=r)

# ---------------------------------------------------------------- snow-capped boulder (rock)
r = root4("W4_Boulder")
a = Acc()
chunk(a, (0, 0, 0.05), 1.0, (1.2, 1.0, 0.72), 5.5, (R0, R1, S2), 0, rough=0.3, snow=0.25, sub=2)
make_obj("BoulderMesh", a, [M_STONE], C4, parent=r)

r = root4("W4_Stone")
a = Acc()
chunk(a, (0, 0, 0.0), 0.8, (1.1, 0.9, 0.8), 6.9, (R0, R2, S1), 0, rough=0.34, snow=0.45, sub=2)
make_obj("StoneMesh", a, [M_STONE], C4, parent=r)

# ---------------------------------------------------------------- frozen ruin (block / short)
r = root4("W4_Ruin")
a = Acc()
def ruin_col(top):
    return lambda: None
rnd = random.Random(5)
def sbox(acc, cx, cy, cz, sx, sy, sz, rotz=0.0, tilt=0.0):
    M = Matrix.Rotation(rotz, 3, 'Z') @ Matrix.Rotation(tilt, 3, 'Y')
    vs = [(dx * sx, dy * sy, dz * sz) for dz in (-1, 1) for dy in (-1, 1) for dx in (-1, 1)]
    vs = [tuple(M @ Vector(p) + Vector((cx, cy, cz))) for p in vs]
    fs = [[0, 2, 3, 1], [4, 5, 7, 6], [0, 1, 5, 4], [2, 6, 7, 3], [0, 4, 6, 2], [1, 3, 7, 5]]
    cs = [R1 if p[2] < cz else R2 for p in vs]
    acc.add(vs, fs, cs, 0)
    # a snow cap on the top face
    top = [(dx * sx * 1.04, dy * sy * 1.04, sz + 0.02) for dy in (-1, 1) for dx in (-1, 1)] + [(0, 0, sz + 0.14)]
    top = [tuple(M @ Vector(p) + Vector((cx, cy, cz))) for p in top]
    acc.add(top, [[0, 1, 4], [1, 3, 4], [3, 2, 4], [2, 0, 4]], [S1, S2, S1, S2, S2], 0)
sbox(a, 0.0, 0.0, 0.42, 1.15, 0.7, 0.42, rotz=0.05)
sbox(a, -0.25, 0.05, 1.12, 0.75, 0.55, 0.28, rotz=-0.12, tilt=0.04)
sbox(a, 0.72, -0.1, 1.05, 0.32, 0.32, 0.22, rotz=0.4, tilt=-0.15)
# icicles along the front edges
for k in range(6):
    x = -1.05 + k * 0.4 + rnd.uniform(-0.05, 0.05)
    L = rnd.uniform(0.25, 0.6)
    spike(a, (x, -0.72, 0.8), (0, 0, -1), L, 0.05, VI0, VI1, 1, seg=4)
for k in range(3):
    x = -0.9 + k * 0.5
    spike(a, (x, -0.58, 1.38), (0, 0, -1), rnd.uniform(0.2, 0.42), 0.045, VI0, VI1, 1, seg=4)
crystal_cluster(a, (0.9, 0.45, 0.2), (0.5, 0.4, 1.0), 51, count=4, length=(0.5, 1.0), radius=(0.08, 0.15), c_base=VI0, c_tip=VI1, mi=1)
make_obj("RuinMesh", a, [M_STONE, M_CRYSTAL], C4, parent=r, smooth=False)

# ---------------------------------------------------------------- frozen obelisk (portal stones, short)
r = root4("W4_Obelisk")
a = Acc()
faceted(a, [(0.55, 0.0), (0.5, 0.25), (0.42, 1.5), (0.36, 1.85), (0.0, 2.15)], 4,
        lambda x, y, z: S2 if z > 1.75 else mix(R0, R2, sstep(0.0, 1.6, z)), 0, phase=math.pi / 4)
# a glowing rune band and frost crystals hugging the base
faceted(a, [(0.47, 1.08), (0.47, 1.2)], 4, lambda x, y, z: EYE, 2, phase=math.pi / 4)
crystal_cluster(a, (0.3, 0.3, 0.0), (0.5, 0.5, 1.0), 61, count=4, length=(0.5, 0.9), radius=(0.08, 0.14), c_base=VI0, c_tip=VI1, mi=1)
crystal_cluster(a, (-0.35, -0.25, 0.0), (-0.6, -0.4, 1.0), 62, count=3, length=(0.4, 0.8), radius=(0.08, 0.12), c_base=VI0, c_tip=VI1, mi=1)
make_obj("ObeliskMesh", a, [M_STONE, M_CRYSTAL, M_GLOW], C4, parent=r, smooth=False)

# ---------------------------------------------------------------- small ice shards (edge bits)
r = root4("W4_Shards")
a = Acc()
ball(a, 0.42, (0, 0, -0.12), S1, 0, steps=4, seg=8, squash=0.45)
crystal_cluster(a, (0, 0, 0.0), (0.1, 0.0, 1.0), 71, count=5, length=(0.45, 0.95), radius=(0.07, 0.13), c_base=VI0, c_tip=VI1, spread=0.8, mi=1)
make_obj("ShardsMesh", a, [M_STONE, M_CRYSTAL], C4, parent=r, smooth=False)

# ---------------------------------------------------------------- snow tuft with frosted grass (low edge)
r = root4("W4_Tuft")
a = Acc()
ball(a, 0.55, (0, 0, -0.18), S1, 0, steps=4, seg=9, squash=0.5, sx=1.2)
rnd = random.Random(8)
verts, faces, cols = [], [], []
for k in range(14):
    ang = rnd.uniform(0, math.tau)
    rr = rnd.uniform(0.05, 0.5)
    bx, by = math.cos(ang) * rr, math.sin(ang) * rr
    h = rnd.uniform(0.35, 0.7)
    lean = rnd.uniform(0, math.tau)
    w = 0.05
    tx, ty = bx + math.cos(lean) * 0.15, by + math.sin(lean) * 0.15
    i0 = len(verts)
    verts += [(bx - w * math.sin(ang), by + w * math.cos(ang), 0.02), (bx + w * math.sin(ang), by - w * math.cos(ang), 0.02), (tx, ty, h)]
    cols += [P1, P1, FT]
    faces.append([i0, i0 + 1, i0 + 2])
a.add(verts, faces, cols, 1)
make_obj("TuftMesh", a, [M_STONE, M_LEAF], C4, parent=r, smooth=False)

# ---------------------------------------------------------------- icicles to hang under the island
r = root4("W4_Icicles")
a = Acc()
chunk(a, (0, 0, -0.2), 0.6, (1.2, 1.2, 0.6), 9.1, (R0, R1, R2), 0, rough=0.3, sub=1)
crystal_cluster(a, (0, 0, 0.0), (0.0, 0.0, 1.0), 81, count=9, length=(1.2, 2.6), radius=(0.09, 0.2), c_base=VI0, c_tip=VI1, spread=0.45, mi=1)
make_obj("IciclesMesh", a, [M_STONE, M_CRYSTAL], C4, parent=r, smooth=False)

# ---------------------------------------------------------------- snowball (avalanche, yeti throw)
r = root4("W4_Snowball")
a = Acc()
v, f, c = rock(12.4, radius=1.0, sub=2, rough=0.14, squash=(1.0, 1.0, 1.0), flat_bottom=-2.0, c_top=S2, c_side=S1, c_low=S0, moss=0.0)
a.add(v, f, c, 0)
rnd = random.Random(14)
for k in range(5):
    d = Vector((rnd.uniform(-1, 1), rnd.uniform(-1, 1), rnd.uniform(-1, 1))).normalized()
    chunk(a, tuple(d * 0.92), 0.22, (1.0, 1.0, 0.8), 20 + k, (R0, R1, R1), 0, rough=0.2)
for k in range(4):
    d = Vector((rnd.uniform(-1, 1), rnd.uniform(-1, 1), rnd.uniform(-1, 1))).normalized()
    spike(a, tuple(d * 0.8), tuple(d), 0.45, 0.09, EI0, EI1, 1, seg=4)
make_obj("SnowballMesh", a, [M_STONE, M_CRYSTAL], C4, parent=r, smooth=False)

# ---------------------------------------------------------------- ice spike (spike lines, icicle rain)
r = root4("W4_Spike")
a = Acc()
spike(a, (0, 0, -0.25), (0, 0, 1), 1.45, 0.3, EI0, EI1, 0, seg=5)
spike(a, (0.18, 0.05, -0.2), (0.5, 0.15, 1), 0.8, 0.16, EI0, EI1, 0, seg=4)
spike(a, (-0.14, -0.12, -0.2), (-0.45, -0.35, 1), 0.65, 0.14, EI0, EI1, 0, seg=4)
make_obj("SpikeMesh", a, [M_CRYSTAL], C4, parent=r, smooth=False)

# =====================================================================================
#  FROST WOLF: a lean dark wolf with icy hackles
# =====================================================================================
wf = root4("W4_Wolf")
WB = (0, 0.05, 0.62)
def b_wolf(a):
    def cf(x, y, z):
        c = mix(F0, F2, sstep(-0.18, 0.22, y))
        return mix(c, FT, sstep(0.2, 0.3, y) * 0.55)
    faceted(a, [(0.0, -0.62), (0.16, -0.58), (0.25, -0.4), (0.27, -0.12), (0.3, 0.16), (0.33, 0.36), (0.27, 0.55), (0.0, 0.63)], 10, cf, 0, M=ROT_X90, off=(0, 0.05, 0.62), sx=0.8)
    # neck
    limb(a, [(0, -0.38, 0.7), (0, -0.52, 0.82)], [0.2, 0.15], F1, F2, 0, seg=8)
    # icy hackles along the spine and a ruff at the neck
    for k, (yy, L) in enumerate(((-0.42, 0.42), (-0.28, 0.5), (-0.12, 0.44), (0.04, 0.36), (0.2, 0.26))):
        spike(a, (0, yy, 0.86), (0, 0.55, 1.0), L, 0.055, EI0, EI1, 1, seg=4, spin=k)
    for sx in (-1, 1):
        spike(a, (sx * 0.17, -0.45, 0.78), (sx * 0.9, 0.5, 0.6), 0.3, 0.045, EI0, EI1, 1, seg=4)
        spike(a, (sx * 0.2, -0.3, 0.72), (sx * 0.9, 0.7, 0.3), 0.26, 0.04, EI0, EI1, 1, seg=4)
part(C4, "Body", b_wolf, WB, wf, (0, 0, 0), [M_STONE, M_CRYSTAL])
WH = (0, -0.55, 0.82)
def b_wolfhead(a):
    def cf(x, y, z):
        return mix(F1, F2, sstep(-0.05, 0.12, y))
    faceted(a, [(0.0, -0.02), (0.16, 0.02), (0.19, 0.12), (0.15, 0.25), (0.1, 0.36), (0.065, 0.45), (0.0, 0.48)], 8, cf, 0, M=ROT_X90, off=(0, -0.6, 0.86), sx=0.95, sy=0.85)
    # lower jaw
    faceted(a, [(0.0, 0.08), (0.09, 0.12), (0.07, 0.3), (0.0, 0.4)], 6, lambda x, y, z: F0, 0, M=ROT_X90, off=(0, -0.62, 0.76), sx=0.9, sy=0.6)
    ball(a, 0.045, (0, -1.08, 0.86), F0, 0, steps=3, seg=6)
    for sx in (-1, 1):
        # ears
        cone(a, (sx * 0.1, -0.66, 0.98), (sx * 0.3, 0.45, 1.0), 0.24, 0.07, F1, F2, 0, seg=4)
        # eyes: narrow and bright
        ball(a, 0.04, (sx * 0.1, -0.86, 0.94), EYE, 2, steps=3, seg=6, sx=1.5)
        # a frost brow ridge
        spike(a, (sx * 0.12, -0.78, 0.98), (sx * 0.4, 0.8, 0.5), 0.22, 0.035, EI0, EI1, 1, seg=4)
part(C4, "Head", b_wolfhead, WH, wf, (0, 0, 0), [M_STONE, M_CRYSTAL, M_EYE])
for nm, sx, yy, rear in (("LegFL", 1, -0.38, False), ("LegFR", -1, -0.38, False), ("LegBL", 1, 0.46, True), ("LegBR", -1, 0.46, True)):
    hip = (0.16 * sx, yy, 0.64)
    def b(a, sx=sx, yy=yy, rear=rear):
        if rear:
            pts = [(0.16 * sx, yy, 0.66), (0.2 * sx, yy - 0.08, 0.4), (0.18 * sx, yy + 0.08, 0.2), (0.17 * sx, yy + 0.02, 0.03)]
            rad = [0.13, 0.085, 0.055, 0.05]
        else:
            pts = [(0.16 * sx, yy, 0.64), (0.18 * sx, yy - 0.04, 0.34), (0.17 * sx, yy - 0.02, 0.04)]
            rad = [0.1, 0.065, 0.05]
        limb(a, pts, rad, F1, F0, 0, seg=6)
        ball(a, 0.07, (0.17 * sx, pts[-1][1] - 0.04, 0.04), FT, 0, steps=3, seg=6, squash=0.6)
    part(C4, nm, b, hip, wf, (0, 0, 0), [M_STONE])
WT = (0, 0.62, 0.74)
def b_wolftail(a):
    limb(a, [(0, 0.62, 0.74), (0, 0.84, 0.72), (0, 1.0, 0.58), (0, 1.08, 0.4)], [0.07, 0.13, 0.11, 0.025], F1, FT, 0, seg=6)
    spike(a, (0, 1.0, 0.56), (0, 0.6, -0.6), 0.3, 0.05, EI0, EI1, 1, seg=4)
part(C4, "Tail", b_wolftail, WT, wf, (0, 0, 0), [M_STONE, M_CRYSTAL])

# =====================================================================================
#  ICE SPRITE: a hooded wraith of black ice with a glowing heart and shard wings
# =====================================================================================
sp = root4("W4_Sprite")
SPB = (0, 0, 0.75)
def b_sprite(a):
    def cf(x, y, z):
        return mix(mix(EI0, K0, sstep(0.05, 0.4, z)), K2, sstep(0.7, 1.15, z))
    faceted(a, [(0.0, 0.0), (0.07, 0.2), (0.18, 0.5), (0.29, 0.8), (0.33, 0.98), (0.26, 1.12), (0.0, 1.18)], 6, cf, 0)
    # the heart: a bright gem in the chest, framed by two shards
    faceted(a, [(0.0, -0.15), (0.12, 0.0), (0.0, 0.15)], 4, lambda x, y, z: CORE, 2, M=ROT_X90, off=(0, -0.28, 0.9))
    for sx in (-1, 1):
        spike(a, (sx * 0.12, -0.26, 0.72), (sx * 0.25, -0.3, 1.0), 0.42, 0.05, EI0, EI1, 1, seg=4)
        # shoulder points
        spike(a, (sx * 0.26, 0.0, 1.0), (sx * 1.0, 0.1, 0.5), 0.3, 0.07, K1, EI1, 1, seg=4)
part(C4, "Body", b_sprite, SPB, sp, (0, 0, 0), [M_CHITIN, M_CRYSTAL, M_EYE])
SPH = (0, 0, 1.15)
def b_spritehead(a):
    faceted(a, [(0.0, 1.12), (0.17, 1.24), (0.16, 1.4), (0.08, 1.5), (0.0, 1.52)], 5, lambda x, y, z: mix(K1, K2, sstep(1.15, 1.5, z)), 0, phase=math.pi / 2)
    for sx in (-1, 1):
        ball(a, 0.035, (sx * 0.07, -0.15, 1.33), EYE, 2, steps=3, seg=6, sx=1.8)
part(C4, "Head", b_spritehead, SPH, sp, (0, 0, 0), [M_CHITIN, M_CRYSTAL, M_EYE])
SPC = (0, 0, 1.55)
def b_spritecrown(a):
    for k in range(6):
        ang = k * math.tau / 6
        d = (math.cos(ang) * 0.55, math.sin(ang) * 0.55, 1.0)
        spike(a, (math.cos(ang) * 0.16, math.sin(ang) * 0.16, 1.5), d, 0.24 + 0.1 * (k % 2), 0.04, EI0, EI1, 0, seg=4)
part(C4, "Crown", b_spritecrown, SPC, sp, (0, 0, 0), [M_CRYSTAL])
for nm, sx in (("WingL", 1), ("WingR", -1)):
    sh = (0.2 * sx, 0.1, 1.0)
    def b(a, sx=sx):
        base = Vector((0.2 * sx, 0.1, 1.0))
        for tip, rr in (((0.95 * sx, 0.35, 1.5), 0.075), ((1.05 * sx, 0.45, 1.05), 0.07), ((0.75 * sx, 0.4, 0.6), 0.06)):
            d = Vector(tip) - base
            spike(a, tuple(base), tuple(d), d.length, rr, EI0, EI1, 0, seg=4)
    part(C4, nm, b, sh, sp, (0, 0, 0), [M_CRYSTAL], smooth=False)

# =====================================================================================
#  FROZEN GOLEM: blocks of black ice bound by glowing frost, with crystal fists
# =====================================================================================
gl = root4("W4_Golem")
GLB = (0, 0, 1.0)
KC = (K0, K1, K2)
def b_golem(a):
    chunk(a, (0, 0, 1.32), 0.62, (1.25, 0.85, 0.95), 2.7, (K0, K1, S1), 0, rough=0.2, snow=0.55)
    chunk(a, (0, 0.05, 0.88), 0.42, (1.0, 0.8, 0.7), 3.1, KC, 0)
    # the core: a bright gem set in the chest
    faceted(a, [(0.0, -0.2), (0.17, 0.0), (0.0, 0.2)], 5, lambda x, y, z: CORE, 2, M=ROT_X90, off=(0, -0.5, 1.38))
    # frost veins (glowing studs)
    rnd = random.Random(21)
    for k in range(10):
        d = Vector((rnd.uniform(-1, 1), rnd.uniform(-1, 0.3), rnd.uniform(-0.3, 1))).normalized()
        p = Vector((0, 0, 1.32)) + Vector((d.x * 0.76, d.y * 0.52, d.z * 0.58))
        ball(a, rnd.uniform(0.05, 0.08), tuple(p), EI1, 1, steps=3, seg=5, squash=0.35)
    crystal_cluster(a, (0.42, 0.18, 1.72), (0.5, 0.35, 1.0), 31, count=5, length=(0.5, 1.0), radius=(0.09, 0.15), c_base=EI0, c_tip=EI1, mi=1)
    crystal_cluster(a, (-0.4, 0.22, 1.7), (-0.5, 0.4, 1.0), 32, count=4, length=(0.45, 0.9), radius=(0.08, 0.14), c_base=EI0, c_tip=EI1, mi=1)
    crystal_cluster(a, (0.0, 0.48, 1.45), (0.0, 1.0, 0.5), 33, count=3, length=(0.4, 0.7), radius=(0.08, 0.12), c_base=EI0, c_tip=EI1, mi=1)
glb = part(C4, "Body", b_golem, GLB, gl, (0, 0, 0), [M_STONE, M_CRYSTAL, M_EYE], smooth=False)
GLH = (0, -0.1, 1.9)
def b_golemhead(a):
    chunk(a, (0, -0.18, 2.06), 0.27, (1.15, 1.0, 0.8), 3.9, (K0, K1, S1), 0, snow=0.6)
    ball(a, 0.045, (0, -0.43, 2.08), EYE, 2, steps=3, seg=6, sx=3.2)
    for k in (-1, 0, 1):
        spike(a, (k * 0.12, -0.1, 2.22), (k * 0.35, 0.3, 1), 0.26 - abs(k) * 0.06, 0.05, EI0, EI1, 1, seg=4)
part(C4, "Head", b_golemhead, GLH, glb, GLB, [M_STONE, M_CRYSTAL, M_EYE], smooth=False)
for nm, sx in (("ArmL", 1), ("ArmR", -1)):
    sh = (0.78 * sx, 0.0, 1.72)
    def b(a, sx=sx):
        chunk(a, (0.92 * sx, 0.0, 1.5), 0.29, (0.85, 0.85, 1.15), 4.1 + sx, (K0, K1, S1), 0, snow=0.6)
        chunk(a, (0.98 * sx, -0.08, 1.0), 0.33, (0.9, 0.9, 1.1), 4.6 + sx, KC, 0)
        # a fist of ice
        crystal_cluster(a, (0.98 * sx, -0.12, 0.72), (0.15 * sx, -0.1, -1), 35 + sx, count=4, length=(0.35, 0.6), radius=(0.1, 0.16), c_base=EI0, c_tip=EI1, spread=0.85, mi=1)
    part(C4, nm, b, sh, glb, GLB, [M_STONE, M_CRYSTAL], smooth=False)
for nm, sx in (("LegL", 1), ("LegR", -1)):
    hp = (0.36 * sx, 0.05, 0.7)
    def b(a, sx=sx):
        chunk(a, (0.37 * sx, 0.05, 0.44), 0.3, (0.9, 0.9, 1.1), 5.1 + sx, KC, 0)
        chunk(a, (0.39 * sx, -0.05, 0.13), 0.27, (1.1, 1.3, 0.6), 5.6 + sx, KC, 0)
    part(C4, nm, b, hp, gl, (0, 0, 0), [M_STONE], smooth=False)

# =====================================================================================
#  YETI: a hunched, shaggy ape with ice on its back, horns of ice and a snow boulder to throw
# =====================================================================================
yt = root4("W4_Yeti")
def tufts(a, center, radius, z, n, length, seed, sq=(1.0, 1.0), down=1.0, c0=F1, c1=FT, rlen=(0.7, 1.15)):
    """a ring of shaggy fur tufts hanging from a body"""
    rnd = random.Random(seed)
    for k in range(n):
        ang = math.tau * k / n + rnd.uniform(-0.15, 0.15)
        ox, oy = math.cos(ang) * radius * sq[0], math.sin(ang) * radius * sq[1]
        d = Vector((math.cos(ang) * 0.45, math.sin(ang) * 0.45, -down))
        cone(a, (center[0] + ox, center[1] + oy, z), tuple(d), length * rnd.uniform(*rlen), 0.11, c0, c1, 0, seg=3, spin=rnd.uniform(0, 1))
YH = (0, 0.1, 0.95)
def b_yhips(a):
    faceted(a, [(0.0, 0.55), (0.5, 0.62), (0.58, 0.9), (0.5, 1.15), (0.0, 1.2)], 9, lambda x, y, z: mix(F0, F1, sstep(0.6, 1.1, z)), 0, sx=1.15, sy=0.9, off=(0, 0.1, 0))
    tufts(a, (0, 0.1), 0.52, 0.66, 7, 0.4, 1, sq=(1.15, 0.9))
yh = part(C4, "Hips", b_yhips, YH, yt, (0, 0, 0), [M_STONE])
for nm, sx in (("LegL", 1), ("LegR", -1)):
    hp = (0.42 * sx, 0.1, 0.9)
    def b(a, sx=sx):
        limb(a, [(0.42 * sx, 0.1, 0.9), (0.5 * sx, 0.0, 0.5), (0.47 * sx, 0.06, 0.14)], [0.3, 0.27, 0.22], F1, F0, 0, seg=8)
        ball(a, 0.3, (0.47 * sx, -0.1, 0.1), F0, 0, steps=4, seg=8, squash=0.45, sy=1.4)
        for k in range(3):
            cone(a, ((0.38 + k * 0.1) * sx, -0.48, 0.06), (0, -1, 0.15), 0.16, 0.05, BONE, EI1, 1, seg=4)
        tufts(a, (0.48 * sx, 0.04), 0.27, 0.45, 7, 0.3, 3 + sx)
    part(C4, nm, b, hp, yh, YH, [M_STONE, M_CRYSTAL])
YT = (0, 0.1, 1.1)
def b_ytorso(a):
    def cf(x, y, z):
        c = mix(F0, F2, sstep(0.0, 1.0, z))
        return mix(c, FT, sstep(1.05, 1.4, z) * 0.35)
    # a massive hunched chest: lathe up from the waist, tipped forward
    faceted(a, [(0.0, -0.05), (0.55, 0.05), (0.82, 0.4), (0.98, 0.82), (0.95, 1.12), (0.62, 1.38), (0.0, 1.45)], 10, cf, 0,
            M=Matrix.Rotation(0.38, 3, 'X'), off=(0, 0.12, 1.02), sx=1.12, sy=0.86)
    tufts(a, (0, 0.05), 0.75, 1.15, 9, 0.46, 7, sq=(1.12, 0.86))
    # glowing ice growing out of the back and shoulders
    crystal_cluster(a, (0.0, 0.62, 1.95), (0.0, 0.75, 1.0), 71, count=6, length=(0.6, 1.15), radius=(0.1, 0.17), c_base=EI0, c_tip=EI1, spread=0.55, mi=1)
    crystal_cluster(a, (0.55, 0.42, 2.12), (0.55, 0.4, 1.0), 72, count=4, length=(0.45, 0.85), radius=(0.09, 0.15), c_base=EI0, c_tip=EI1, spread=0.5, mi=1)
    crystal_cluster(a, (-0.55, 0.42, 2.12), (-0.55, 0.4, 1.0), 73, count=4, length=(0.45, 0.85), radius=(0.09, 0.15), c_base=EI0, c_tip=EI1, spread=0.5, mi=1)
yto = part(C4, "Torso", b_ytorso, YT, yh, YH, [M_STONE, M_CRYSTAL])
YHD = (0, -0.5, 2.12)
def b_yhead(a):
    def cf(x, y, z):
        return mix(F1, FT, sstep(2.2, 2.45, z) * 0.4)
    faceted(a, [(0.0, 1.92), (0.3, 1.98), (0.36, 2.15), (0.3, 2.34), (0.0, 2.44)], 8, cf, 0, sx=1.05, sy=0.95, off=(0, -0.72, 0))
    # the face: a dark muzzle with a glowing maw, bright eyes under a frosty brow
    faceted(a, [(0.0, 0.0), (0.2, 0.04), (0.2, 0.16), (0.0, 0.22)], 7, lambda x, y, z: F0, 0, M=ROT_X90, off=(0, -0.9, 2.08), sx=1.15, sy=0.75)
    ball(a, 0.12, (0, -1.06, 2.03), EI1, 2, steps=3, seg=6, sx=1.5, squash=0.5)
    for sx in (-1, 1):
        ball(a, 0.06, (sx * 0.14, -1.0, 2.24), EYE, 2, steps=3, seg=6, sx=1.3)
        # horns of ice sweeping up and back
        hb = Vector((sx * 0.3, -0.72, 2.3))
        pts = [hb, hb + Vector((sx * 0.22, 0.05, 0.18)), hb + Vector((sx * 0.3, 0.25, 0.42)), hb + Vector((sx * 0.22, 0.5, 0.58))]
        v, f, c = tube(pts, [0.1, 0.08, 0.055, 0.01], seg=5, cfn=lambda t, p: mix(EI0, EI1, t))
        a.add(v, f, c, 1)
    tufts(a, (0, -0.72), 0.3, 2.3, 8, 0.2, 9, down=-0.4, c0=F2, c1=FT)
part(C4, "Head", b_yhead, YHD, yto, YT, [M_STONE, M_CRYSTAL, M_EYE])
for nm, sx in (("ArmL", 1), ("ArmR", -1)):
    sh = (0.95 * sx, -0.05, 2.02)
    def b(a, sx=sx):
        limb(a, [(0.95 * sx, -0.05, 2.02), (1.18 * sx, -0.15, 1.35), (1.12 * sx, -0.32, 0.78)], [0.3, 0.26, 0.25], F1, F0, 0, seg=8)
        ball(a, 0.34, (1.12 * sx, -0.38, 0.55), F0, 0, steps=4, seg=8)
        for k in range(3):
            spike(a, ((1.0 + k * 0.12) * sx, -0.62, 0.62), (sx * 0.2, -1, 0.3), 0.28, 0.06, EI0, EI1, 1, seg=4)
        tufts(a, (1.15 * sx, -0.18), 0.27, 1.45, 5, 0.34, 11 + sx)
        tufts(a, (1.12 * sx, -0.3), 0.27, 0.95, 5, 0.3, 13 + sx)
    part(C4, nm, b, sh, yto, YT, [M_STONE, M_CRYSTAL])
YB = (0, -0.3, 3.3)
def b_yboulder(a):
    v, f, c = rock(12.4, radius=0.52, sub=1, rough=0.16, squash=(1.0, 1.0, 1.0), flat_bottom=-2.0, c_top=S2, c_side=S1, c_low=S0, moss=0.0)
    a.add(v, f, c, 0, off=YB)
    spike(a, (0.3, -0.5, 3.45), (0.6, -0.6, 0.6), 0.3, 0.07, EI0, EI1, 1, seg=4)
part(C4, "Boulder", b_yboulder, YB, yt, (0, 0, 0), [M_STONE, M_CRYSTAL], smooth=False)

# =====================================================================================
#  THE GLACIER TITAN (boss): a giant of black ice with glaciers on its shoulders
# =====================================================================================
tt = root4("W4_Titan")
TB = (0, 0, 1.55)
TSNOW = (K0, K1, S2)
def b_titan(a):
    chunk(a, (0, 0, 2.15), 1.02, (1.25, 0.82, 0.95), 41.3, TSNOW, 0, rough=0.24, snow=0.45, sub=1)
    chunk(a, (0, 0.05, 1.42), 0.68, (1.05, 0.8, 0.7), 41.9, KC, 0, sub=1)
    # the frozen heart
    faceted(a, [(0.0, -0.36), (0.3, 0.0), (0.0, 0.36)], 6, lambda x, y, z: CORE, 2, M=ROT_X90, off=(0, -0.78, 2.2))
    faceted(a, [(0.0, -0.5), (0.45, 0.0), (0.0, 0.5)], 6, lambda x, y, z: EI0, 1, M=ROT_X90, off=(0, -0.7, 2.2), sx=1.0, sy=1.0)
    rnd = random.Random(43)
    for k in range(9):
        d = Vector((rnd.uniform(-1, 1), rnd.uniform(-1, 0.4), rnd.uniform(-0.6, 1))).normalized()
        p = Vector((0, 0, 2.15)) + Vector((d.x * 1.24, d.y * 0.8, d.z * 0.92))
        ball(a, rnd.uniform(0.07, 0.12), tuple(p), EI1, 1, steps=3, seg=5, squash=0.35)
    # glaciers on the shoulders and back
    for sx in (-1, 1):
        crystal_cluster(a, (sx * 0.85, 0.15, 2.75), (sx * 0.5, 0.25, 1.0), 44 + sx, count=5, length=(0.9, 1.9), radius=(0.18, 0.3), c_base=EI0, c_tip=EI1, spread=0.6, mi=1)
    crystal_cluster(a, (0.0, 0.62, 2.5), (0.0, 1.0, 0.8), 47, count=4, length=(0.8, 1.5), radius=(0.16, 0.26), c_base=EI0, c_tip=EI1, spread=0.6, mi=1)
tb = part(C4, "Body", b_titan, TB, tt, (0, 0, 0), [M_STONE, M_CRYSTAL, M_EYE], smooth=False)
THD = (0, -0.15, 3.05)
def b_titanhead(a):
    chunk(a, (0, -0.32, 3.32), 0.46, (1.1, 1.05, 0.85), 48.5, TSNOW, 0, snow=0.5, sub=1)
    for sx in (-1, 1):
        ball(a, 0.085, (sx * 0.17, -0.74, 3.34), EYE, 2, steps=4, seg=6, sx=1.4)
    # a crown of glacier spikes
    for k in range(5):
        ang = math.pi * (0.15 + 0.7 * k / 4)
        d = (math.cos(ang) * 0.6, 0.35, 1.0)
        spike(a, (math.cos(ang) * 0.32, -0.25, 3.62), d, 0.55 + 0.25 * (k % 2 == 0), 0.09, EI0, EI1, 1, seg=5)
part(C4, "Head", b_titanhead, THD, tb, TB, [M_STONE, M_CRYSTAL, M_EYE], smooth=False)
for nm, sx in (("ArmL", 1), ("ArmR", -1)):
    sh = (1.25 * sx, 0.0, 2.7)
    def b(a, sx=sx):
        chunk(a, (1.42 * sx, 0.0, 2.3), 0.46, (0.85, 0.85, 1.15), 50.1 + sx, TSNOW, 0, snow=0.55)
        chunk(a, (1.52 * sx, -0.12, 1.6), 0.48, (0.9, 0.9, 1.1), 50.6 + sx, KC, 0)
        # a fist of glacier ice
        crystal_cluster(a, (1.52 * sx, -0.2, 1.15), (0.2 * sx, -0.15, -1), 52 + sx, count=5, length=(0.55, 0.95), radius=(0.15, 0.24), c_base=EI0, c_tip=EI1, spread=0.9, mi=1)
    part(C4, nm, b, sh, tb, TB, [M_STONE, M_CRYSTAL], smooth=False)
for nm, sx in (("LegL", 1), ("LegR", -1)):
    hp = (0.58 * sx, 0.05, 1.12)
    def b(a, sx=sx):
        chunk(a, (0.6 * sx, 0.05, 0.72), 0.46, (0.9, 0.9, 1.2), 54.1 + sx, KC, 0)
        chunk(a, (0.62 * sx, -0.1, 0.2), 0.4, (1.1, 1.3, 0.6), 54.6 + sx, (K0, K1, S1), 0, snow=0.6)
    part(C4, nm, b, hp, tt, (0, 0, 0), [M_STONE], smooth=False)

# =====================================================================================
#  THE FROST WYRM (final boss): head + segments the game threads along its path
# =====================================================================================
wy = root4("W4_Wyrm")
def wseg(r, seed, last=False):
    def b(a):
        v, f, c = rock(seed, radius=r, sub=1, rough=0.14, squash=(1.0, 1.15, 0.92), flat_bottom=-2, c_top=S1, c_side=K1, c_low=K0, moss=0.55)
        a.add(v, f, c, 0)
        # a dorsal fin of glowing ice and frost scales on the flanks
        for k in (-1, 0, 1):
            spike(a, (0, k * r * 0.38, r * 0.78), (0, 0.45 + k * 0.25, 1), r * (0.95 - abs(k) * 0.3), r * 0.13, EI0, EI1, 1, seg=4)
        for sx in (-1, 1):
            spike(a, (sx * r * 0.8, 0.1 * r, 0.1 * r), (sx, 0.6, 0.2), r * 0.45, r * 0.1, EI0, EI1, 1, seg=4)
        if last:
            spike(a, (0, r * 0.8, 0.0), (0, 1, 0.15), r * 2.2, r * 0.3, EI0, EI1, 1, seg=5)
    return b
for i in range(6):
    rr = 0.95 - i * 0.1
    part(C4, "Seg%d" % (i + 1), wseg(rr, 61.1 + i, last=(i == 5)), (0, 0, 0), wy, (0, 0, 0), [M_STONE, M_CRYSTAL], smooth=True)
def b_wyhead(a):
    v, f, c = rock(66.1, radius=1.0, sub=1, rough=0.14, squash=(0.92, 1.45, 0.72), flat_bottom=-2, c_top=S1, c_side=K1, c_low=K0, moss=0.5)
    a.add(v, f, c, 0)
    # lower jaw hanging open over a glowing maw
    v, f, c = rock(66.7, radius=0.72, sub=1, rough=0.12, squash=(0.85, 1.35, 0.45), flat_bottom=-2, c_top=K1, c_side=K1, c_low=K0, moss=0.0)
    a.add(v, f, c, 0, off=(0, -0.5, -0.55))
    ball(a, 0.5, (0, -0.95, -0.25), CORE, 2, steps=5, seg=8, squash=0.45)
    for sx in (-1, 1):
        ball(a, 0.13, (sx * 0.42, -1.02, 0.26), EYE, 2, steps=4, seg=8, sx=1.3)
        # swept horns of ice
        spike(a, (sx * 0.45, 0.25, 0.5), (sx * 0.55, 1.0, 0.55), 1.5, 0.17, EI0, EI1, 1, seg=5)
        spike(a, (sx * 0.62, -0.1, 0.25), (sx * 1.0, 0.7, 0.2), 0.8, 0.11, EI0, EI1, 1, seg=4)
        for k in range(3):
            spike(a, (sx * (0.22 + k * 0.16), -1.15 + k * 0.2, -0.08), (0, 0, -1), 0.3, 0.06, BONE, CORE, 1, seg=4)
    # a crest down the skull
    for k in range(4):
        spike(a, (0, -0.4 + k * 0.38, 0.66 - k * 0.04), (0, 0.6, 1), 0.55 - k * 0.08, 0.09, EI0, EI1, 1, seg=4)
part(C4, "Head", b_wyhead, (0, 0, 0), wy, (0, 0, 0), [M_STONE, M_CRYSTAL, M_EYE], smooth=False)

# =====================================================================================
#  EXPORT
# =====================================================================================
size = export(C4, "w4.glb")
roots = [o.name for o in C4.objects if o.parent is None]
faces = {}
for o in C4.objects:
    if o.parent is None:
        continue
    top = o
    while top.parent is not None:
        top = top.parent
    if o.type == 'MESH':
        faces[top.name] = faces.get(top.name, 0) + len(o.data.polygons)
print({"size": size, "roots": roots, "faces": faces})
