# Driftfall world 9 pack: Gravewind Hollow (haunted graveyard): props, monsters and bosses.
# Run inside Blender (does not touch the rest of the scene):
#   cd <project> && DRIFTFALL_DIR=<project> python3 -c "import bpy; exec(open('blender/build_w9.py').read())"
# Writes assets/models/w9.glb. Conventions as build_worlds.py: Z-up, characters face -Y, origin at the
# feet, vertex colours only, DF_* materials, multi-part monsters split at their joints (origin = pivot).
# Every top-level object starts with W9_ and does not end in a digit.

import os
_DIR = os.environ.get("DRIFTFALL_DIR", "/Users/halilcelik/Documents/Driftfall")
exec(open(os.path.join(_DIR, "blender", "lib_build.py")).read(), globals())

import random

def part(coll, name, builder, pivot, parent, parent_pivot, mats, smooth=True):
    acc = Acc()
    builder(acc)
    return make_obj(name, acc, mats, coll, smooth=smooth, parent=parent, pivot=pivot, parent_pivot=parent_pivot)

def faceted(acc, profile, seg, cfn, mi=0, M=None, off=None, sx=1.0, sy=1.0, phase=0.0):
    seg = min(seg, 8)
    v, f, c = lathe(profile, seg=seg, cfn=cfn, sx=sx, sy=sy, phase=phase)
    acc.add(v, f, c, mi, M=M, off=off)

def ball(acc, r, center, col, mi=0, steps=6, seg=10, squash=1.0, sx=1.0, sy=1.0):
    steps = min(steps, 5); seg = min(seg, 8)
    v, f, c = lathe(sphere_profile(r, steps, squash=squash), seg=seg, cfn=lambda x, y, z: col, sx=sx, sy=sy)
    acc.add(v, f, c, mi, off=center)

def limb(acc, pts, radii, c0, c1, mi=0, seg=6):
    seg = 5 if seg >= 6 else seg
    if max(radii) < 0.075: seg = min(seg, 4)
    v, f, c = tube(pts, radii, seg=seg, cfn=lambda t, p: mix(c0, c1, t), cap=max(radii) >= 0.06)
    acc.add(v, f, c, mi)

def spike(acc, base, direction, length, r, c0, c1, mi=0, seg=5):
    seg = 4 if seg >= 4 else 3
    L = length
    v, f, c = lathe([(r * 0.95, 0.0), (r * 0.55, 0.5 * L), (0.0, L)], seg=seg, cfn=lambda x, y, z: mix(mul(c0, 0.6), c1, (z / L) ** 1.3), cap_bottom=False)
    acc.add(v, f, c, mi, M=rot_to(direction), off=base)

def chunk(acc, center, radius, sq, seed, cols, mi=0, sub=1, rough=0.22):
    v, f, c = rock(seed, radius=radius, sub=sub, rough=rough, squash=sq, flat_bottom=-1.5, c_top=cols[2], c_side=cols[1], c_low=cols[0], moss=0.0)
    acc.add(v, f, c, mi, off=center)

def prism(acc, pts, y0, y1, col, mi=0, col2=None):
    """extrude an (x, z) polygon between y0 (front) and y1 (back); faces auto-oriented outward"""
    n = len(pts)
    verts = [(x, y0, z) for x, z in pts] + [(x, y1, z) for x, z in pts]
    faces = [list(range(n)), list(range(2 * n - 1, n - 1, -1))]
    for i in range(n):
        j = (i + 1) % n
        faces.append([i, j, n + j, n + i])
    cen = Vector((sum(p[0] for p in verts) / len(verts), (y0 + y1) / 2, sum(p[2] for p in verts) / len(verts)))
    out = []
    for f in faces:
        P = [Vector(verts[i]) for i in f]
        nrm = (P[1] - P[0]).cross(P[2] - P[0])
        mid = sum(P, Vector()) / len(P)
        out.append(f if nrm.dot(mid - cen) > 0 else f[::-1])
    cols = []
    for (x, y, z) in verts:
        cols.append(col(x, y, z) if callable(col) else col)
    acc.add(verts, out, cols, mi)

def wing_mem(acc, root, tips, c0, c1, mi=0, notch=0.28):
    """a bat-wing membrane fanning from root through the tips, with scalloped edges"""
    R = Vector(root)
    pts = [R]
    for i, t in enumerate(tips):
        pts.append(Vector(t))
        if i < len(tips) - 1:
            m = (Vector(t) + Vector(tips[i + 1])) / 2
            pts.append(m.lerp(R, notch))
    L = max((p - R).length for p in pts)
    cols = [mix(c0, c1, (p - R).length / L) for p in pts]
    faces = [[0, i, i + 1] for i in range(1, len(pts) - 1)]
    acc.add(pts, faces, cols, mi)

def tapered_tail(acc, pts, r0, c0, c1, mi=0, seg=5):
    n = len(pts)
    limb(acc, pts, [r0 * (1 - i / (n - 1)) + 0.004 for i in range(n)], c0, c1, mi, seg=seg)

# ------------------------------------------------------------------ palette
BN0, BN1, BN2 = hexc('#5c556e'), hexc('#a79fba'), hexc('#e6e0f2')           # bone
DK0, DK1, DK2, DK3 = hexc('#0d0b15'), hexc('#1a1726'), hexc('#2b2742'), hexc('#413c5e')
ST0, ST1, ST2 = hexc('#2c2a3a'), hexc('#4a4863'), hexc('#7d7b9c')           # grave stone
IR0, IR1 = hexc('#16151d'), hexc('#34333f')                                  # iron
WD0, WD1 = hexc('#171220'), hexc('#3a2f43')                                  # dead wood
GH0, GH1, GH2 = hexc('#12a68e'), hexc('#5ff5d4'), hexc('#d8fff4')           # ghost fire (cyan green)
VI0, VI1, VI2 = hexc('#4b25a8'), hexc('#9d7bff'), hexc('#e4d8ff')           # soul violet
CL0, CL1 = hexc('#2a2350'), hexc('#6a62a8')                                  # robe cloth
GHOST0, GHOST1 = hexc('#4f4c88'), hexc('#c4ece8')                            # ghost sheet

clear_coll("EXP_w9")
C9 = new_coll("EXP_w9")
_x = [0.0]
def root9(name):
    _x[0] += 7.0
    return empty(name, C9, (_x[0], 260, 0))
def solo(name, build, mats, smooth=False):
    r = root9(name)
    a = Acc()
    build(a)
    make_obj(name + "_Mesh", a, mats, C9, smooth=smooth, parent=r)
    return r

# =====================================================================================
#  PROPS
# =====================================================================================
# --- dead gnarled tree with a hollow that glows
def b_tree(a):
    rnd = random.Random(21)
    trunk = [(0, 0, 0), (0.12, 0.05, 0.9), (-0.12, 0.1, 1.9), (0.14, 0.0, 2.9), (0.0, -0.1, 3.7)]
    limb(a, trunk, [0.46, 0.34, 0.26, 0.18, 0.04], WD0, WD1, 0, seg=7)
    # roots flaring into the ground
    for k in range(3):
        ang = k * math.tau / 3 + 0.3
        d = Vector((math.cos(ang), math.sin(ang), 0))
        limb(a, [d * 0.2 + Vector((0, 0, 0.5)), d * 0.6 + Vector((0, 0, 0.12)), d * 1.05 + Vector((0, 0, -0.05))], [0.2, 0.12, 0.03], WD1, WD0, 0, seg=5)
    for k in range(6):
        t = 0.3 + k * 0.12
        base = Vector(trunk[1]).lerp(Vector(trunk[4]), t)
        ang = rnd.uniform(0, math.tau) + k * 1.9
        L = rnd.uniform(0.9, 1.7) * (1.25 - t * 0.5)
        tip = base + Vector((math.cos(ang) * L, math.sin(ang) * L, rnd.uniform(0.2, 0.9)))
        mid = base.lerp(tip, 0.5) + Vector((0, 0, rnd.uniform(0.0, 0.3)))
        limb(a, [base, mid, tip], [0.13, 0.07, 0.012], WD0, WD1, 0, seg=5)
    # the hollow: a dark mouth with two glowing eyes
    ball(a, 0.2, (0.02, -0.34, 1.7), DK0, 0, steps=4, seg=6, squash=1.4)
    for sx in (-1, 1):
        ball(a, 0.055, (sx * 0.12 + 0.02, -0.5, 2.15), GH1, 1, steps=4, seg=6, squash=0.7)
    ball(a, 0.04, (0.02, -0.5, 1.55), GH1, 1, steps=3, seg=5, squash=2.0)
    v, f, c = rock(1.3, radius=0.8, sub=1, squash=(1.3, 1.3, 0.35), flat_bottom=-0.2, c_top=ST1, c_side=ST0, c_low=DK1, moss=0.0)
    a.add(v, f, c, 0, off=(0, 0, 0))
solo("W9_DeadTree", b_tree, [M_STONE, M_EMBER])

# --- weeping angel statue on a plinth
def b_angel(a):
    def cf(x, y, z): return mix(ST0, ST1, sstep(0.0, 1.0, z))
    faceted(a, [(0.62, 0.0), (0.62, 0.35), (0.5, 0.42), (0.5, 0.7), (0.58, 0.78), (0.0, 0.78)], 4, cf, 0, phase=math.pi / 4)
    # robe
    faceted(a, [(0.42, 0.78), (0.4, 1.4), (0.3, 2.2), (0.3, 2.55), (0.0, 2.6)], 6, lambda x, y, z: mix(ST1, ST2, sstep(0.8, 2.5, z)), 0)
    # bowed head and hands over the face
    ball(a, 0.22, (0, -0.1, 2.85), ST2, 0, steps=5, seg=8)
    for sx in (-1, 1):
        limb(a, [(sx * 0.32, -0.02, 2.45), (sx * 0.28, -0.3, 2.55), (sx * 0.1, -0.3, 2.78)], [0.09, 0.07, 0.06], ST1, ST2, 0, seg=5)
        # folded wings, feathers as blades
        for k in range(4):
            spike(a, (sx * (0.2 + k * 0.08), 0.2, 2.5 - k * 0.14), (sx * (0.55 + k * 0.1), 0.8 + k * 0.06, 0.8 - k * 0.35), 1.5 - k * 0.12, 0.13, ST0, ST2, 0, seg=4)
    # a pale soul-light cupped in the hands
    ball(a, 0.09, (0, -0.4, 2.62), GH1, 1, steps=4, seg=6)
solo("W9_Angel", b_angel, [M_STONE, M_EMBER])

# --- crypt / mausoleum with a glowing door
def b_crypt(a):
    def cf(x, y, z): return mix(ST0, ST1, sstep(0.0, 1.8, z) * 0.9 + 0.1 * noise.noise(Vector((x, y, z)) * 3))
    box(a, 0, 0, 0.9, 1.25, 0.95, 0.9, ST1, 0)
    for i, (hx, hy, z0, z1) in enumerate(((1.45, 1.15, 1.8, 2.0), (1.2, 0.95, 2.0, 2.3), (0.8, 0.65, 2.3, 2.6))):
        box(a, 0, 0, (z0 + z1) / 2, hx, hy, (z1 - z0) / 2, mix(ST1, ST2, i / 3), 0)
    # pediment spike and a skull over the door
    spike(a, (0, 0, 2.55), (0, 0, 1), 0.7, 0.2, ST1, BN1, 0, seg=4)
    ball(a, 0.17, (0, -0.98, 1.62), BN2, 0, steps=4, seg=7)
    # the door: a dark arch with a ghost-lit inside
    prism(a, [(-0.45, 0.0), (0.45, 0.0), (0.45, 1.05), (0.28, 1.35), (0.0, 1.45), (-0.28, 1.35), (-0.45, 1.05)], -0.97, -0.9, DK0, 0)
    prism(a, [(-0.33, 0.0), (0.33, 0.0), (0.33, 0.98), (0.0, 1.28), (-0.33, 0.98)], -0.995, -0.97, lambda x, y, z: mix(GH0, GH1, sstep(0.0, 1.2, z)), 1)
    for sx in (-1, 1):
        box(a, sx * 0.62, -1.0, 0.6, 0.12, 0.12, 0.6, ST2, 0)
        box(a, sx * 0.62, -1.0, 1.25, 0.16, 0.16, 0.06, ST2, 0)
    box(a, 0, -1.3, 0.08, 0.9, 0.28, 0.08, ST1, 0)
    box(a, 0, -1.15, 0.2, 0.75, 0.2, 0.06, ST2, 0)
solo("W9_Crypt", b_crypt, [M_STONE, M_EMBER])

# --- tombstones
def tomb(a, x, y, w, h, t, rot, kind, col0, col1):
    M = Matrix.Rotation(rot, 3, 'Z')
    cx = Vector((x, y, 0))
    def cf(px, py, pz): return mix(col0, col1, sstep(0.0, h, pz))
    if kind == 0:     # arched
        pts = [(-w / 2, 0), (w / 2, 0), (w / 2, h), (w * 0.33, h + w * 0.14), (0, h + w * 0.2), (-w * 0.33, h + w * 0.14), (-w / 2, h)]
    elif kind == 1:   # chamfered block
        pts = [(-w / 2, 0), (w / 2, 0), (w / 2, h * 0.8), (w * 0.2, h), (-w * 0.2, h), (-w / 2, h * 0.8)]
    else:             # pointed obelisk
        pts = [(-w / 2, 0), (w / 2, 0), (w * 0.32, h * 0.85), (0, h * 1.1), (-w * 0.32, h * 0.85)]
    acc = Acc()
    prism(acc, pts, -t / 2, t / 2, cf, 0)
    a.add(acc.v, acc.f, acc.c, 0, M=M, off=cx)
    # base slab
    box(a, x, y, 0.06, w * 0.62, t * 0.9, 0.07, mix(col0, col1, 0.3), 0, M=None)
def cross(a, x, y, h, col):
    box(a, x, y, h / 2, 0.07, 0.06, h / 2, col, 0)
    box(a, x, y, h * 0.7, 0.28, 0.06, 0.07, col, 0)

def b_tombs(a):
    tomb(a, -0.55, 0.15, 0.8, 1.0, 0.24, 0.25, 0, ST0, ST2)
    tomb(a, 0.5, -0.1, 0.7, 0.8, 0.22, -0.3, 1, ST0, ST1)
    tomb(a, 0.0, 0.7, 0.6, 1.2, 0.2, 0.05, 2, ST1, ST2)
    cross(a, 0.7, 0.55, 1.0, ST2)
    v, f, c = rock(3.1, radius=0.45, sub=1, squash=(1.5, 1.2, 0.35), flat_bottom=-0.2, c_top=hexc('#2f3446'), c_side=ST0, c_low=DK1, moss=0.45)
    a.add(v, f, c, 0, off=(0, 0.2, 0))
solo("W9_Tombs", b_tombs, [M_STONE])

def b_tombstone(a):
    tomb(a, 0, 0, 0.9, 1.15, 0.26, 0.1, 0, ST0, ST2)
    v, f, c = rock(4.2, radius=0.4, sub=1, squash=(1.3, 1.0, 0.3), flat_bottom=-0.2, c_top=hexc('#2f3446'), c_side=ST0, c_low=DK1, moss=0.4)
    a.add(v, f, c, 0, off=(0.1, 0.45, 0))
    ball(a, 0.05, (0, -0.15, 0.6), GH1, 1, steps=3, seg=5, squash=1.6)    # a faint soul-glow carved in the stone
solo("W9_Tombstone", b_tombstone, [M_STONE, M_EMBER])

# --- bone pile: a skull rock with ribs and long bones
def skull_prop(a, c, s, rot=0.0):
    M = Matrix.Rotation(rot, 3, 'Z')
    ball(a, 0.26 * s, (c[0], c[1], c[2] + 0.26 * s), BN1, 0, steps=5, seg=8, squash=0.9)
    box(a, c[0], c[1] - 0.2 * s, c[2] + 0.12 * s, 0.14 * s, 0.14 * s, 0.1 * s, BN0, 0)
    for sx in (-1, 1):
        ball(a, 0.07 * s, (c[0] + sx * 0.12 * s, c[1] - 0.22 * s, c[2] + 0.3 * s), DK0, 0, steps=3, seg=6)
        ball(a, 0.035 * s, (c[0] + sx * 0.12 * s, c[1] - 0.27 * s, c[2] + 0.3 * s), GH1, 1, steps=3, seg=5)
def b_bonepile(a):
    v, f, c = rock(6.6, radius=0.9, sub=1, rough=0.45, squash=(1.2, 1.0, 0.75), flat_bottom=-0.3, c_top=hexc('#7a7490'), c_side=hexc('#4b475c'), c_low=DK1, moss=0.4)
    a.add(v, f, c, 0)
    rnd = random.Random(8)
    for k in range(3):
        ang = rnd.uniform(0, math.tau); r = rnd.uniform(0.3, 0.85)
        p = Vector((math.cos(ang) * r, math.sin(ang) * r, rnd.uniform(0.35, 0.65)))
        d = Vector((rnd.uniform(-1, 1), rnd.uniform(-1, 1), rnd.uniform(0.1, 0.8))).normalized()
        limb(a, [p, p + d * 0.55, p + d * 1.0], [0.06, 0.045, 0.06], BN1, BN2, 0, seg=5)
    for k in range(2):   # ribs arching out of the pile
        ang = k * 0.45 - 0.6
        limb(a, [(-0.2 + k * 0.18, 0.4, 0.5), (-0.25 + k * 0.18, 0.15, 1.05 + 0.06 * k), (-0.2 + k * 0.18, -0.3, 0.9)], [0.04, 0.035, 0.015], BN1, BN2, 0, seg=4)
    skull_prop(a, (0.1, -0.55, 0.28), 1.1)
solo("W9_BonePile", b_bonepile, [M_STONE, M_EMBER])

def b_graverock(a):
    v, f, c = rock(9.2, radius=1.0, sub=1, rough=0.45, squash=(1.15, 1.0, 0.8), flat_bottom=-0.3, c_top=hexc('#363b52'), c_side=ST1, c_low=DK1, moss=0.5)
    a.add(v, f, c, 0)
    spike(a, (0.35, -0.2, 0.55), (0.15, -0.1, 1), 0.7, 0.1, GH0, GH1, 1, seg=5)
    spike(a, (0.5, -0.05, 0.5), (0.5, 0.2, 1), 0.4, 0.07, GH0, GH1, 1, seg=5)
solo("W9_GraveRock", b_graverock, [M_STONE, M_CRYSTAL])

# --- iron fence section (low edge piece)
def b_fence(a):
    for k in range(5):
        x = -1.2 + k * 0.6
        h = 1.0 + (0.08 if k % 2 else 0)
        box(a, x, 0, h / 2, 0.035, 0.035, h / 2, IR1, 0)
        spike(a, (x, 0, h), (0, 0, 1), 0.2, 0.05, IR1, hexc('#6c6a80'), 0, seg=3)
    for z in (0.3, 0.78):
        box(a, 0, 0, z, 1.25, 0.03, 0.03, IR0, 0)
    for sx in (-1, 1):
        box(a, sx * 1.3, 0, 0.62, 0.09, 0.09, 0.62, ST1, 0)
        ball(a, 0.1, (sx * 1.3, 0, 1.3), ST2, 0, steps=3, seg=6)
solo("W9_Fence", b_fence, [M_IRON])

# --- candles with ghost flames
def b_candles(a):
    rnd = random.Random(14)
    for k, (x, y, h) in enumerate(((0, 0, 0.5), (0.22, 0.1, 0.32), (-0.2, 0.12, 0.38), (0.05, -0.22, 0.24))):
        faceted(a, [(0.07, 0.0), (0.06, h), (0.0, h + 0.01)], 4, lambda px, py, pz: mix(hexc('#8d879f'), BN2, sstep(0, h, pz)), 0, off=(x, y, 0))
        spike(a, (x, y, h), (0, 0, 1), 0.17, 0.045, GH0, GH2, 1, seg=4)
    faceted(a, [(0.34, 0.0), (0.28, 0.06), (0.0, 0.08)], 6, lambda x, y, z: mix(BN0, BN1, 0.4), 0)
solo("W9_Candles", b_candles, [M_STONE, M_EMBER])

# --- lamp post with a ghost lantern
def b_lamppost(a):
    limb(a, [(0, 0, 0), (0, 0, 1.2), (0, 0, 2.3)], [0.09, 0.06, 0.045], IR0, IR1, 0, seg=6)
    faceted(a, [(0.2, 0.0), (0.12, 0.15), (0.0, 0.2)], 6, lambda x, y, z: IR1, 0)
    limb(a, [(0, 0, 2.2), (0.0, -0.2, 2.5), (0.0, -0.55, 2.52)], [0.04, 0.035, 0.03], IR0, IR1, 0, seg=5)
    # the lantern cage
    faceted(a, [(0.0, 2.15), (0.17, 2.25), (0.17, 2.62), (0.0, 2.7)], 6, lambda x, y, z: IR1, 0, off=(0, -0.55, 0), phase=0.3)
    ball(a, 0.12, (0, -0.55, 2.42), GH1, 1, steps=4, seg=7)
    spike(a, (0, -0.55, 2.7), (0, 0, 1), 0.18, 0.04, IR1, IR1, 0, seg=4)
solo("W9_LampPost", b_lamppost, [M_IRON, M_EMBER])

def b_gatepost(a):
    def cf(x, y, z): return mix(ST0, ST1, sstep(0.0, 1.9, z))
    faceted(a, [(0.62, 0.0), (0.62, 0.3), (0.45, 0.36), (0.42, 1.8), (0.55, 1.88), (0.55, 2.0), (0.0, 2.05)], 4, cf, 0, phase=math.pi / 4)
    spike(a, (0, 0, 2.0), (0, 0, 1), 0.55, 0.28, ST1, BN1, 0, seg=4)
    prism(a, [(-0.1, 1.1), (0.1, 1.1), (0.1, 1.5), (-0.1, 1.5)], -0.43, -0.4, GH1, 1)
    for k in range(3):
        box(a, 0, -0.43, 0.6 + k * 0.1, 0.22, 0.02, 0.02, ST2, 0)
solo("W9_Gatepost", b_gatepost, [M_STONE, M_EMBER])

# --- loose bones for island dressing
def b_bones(a):
    limb(a, [(-0.4, 0.1, 0.06), (0, 0.0, 0.09), (0.4, -0.1, 0.06)], [0.05, 0.035, 0.05], BN1, BN2, 0, seg=5)
    limb(a, [(-0.25, -0.3, 0.05), (0.0, -0.22, 0.07), (0.3, -0.4, 0.05)], [0.04, 0.03, 0.04], BN1, BN2, 0, seg=5)
    for k in range(2):
        limb(a, [(0.2 + k * 0.16, 0.3, 0.04), (0.24 + k * 0.16, 0.45, 0.2), (0.2 + k * 0.16, 0.6, 0.04)], [0.03, 0.025, 0.03], BN0, BN1, 0, seg=3)
    skull_prop(a, (-0.3, 0.35, 0.0), 0.6, 0.5)
solo("W9_Bones", b_bones, [M_STONE, M_EMBER])

# --- things that hang under the island
def b_soulspire(a):
    rnd = random.Random(55)
    spike(a, (0, 0, 0), (0, 0, 1), 1.9, 0.2, IR0, hexc('#6c6a80'), 0, seg=5)
    for k in range(3):
        d = (rnd.uniform(-0.6, 0.6), rnd.uniform(-0.6, 0.6), 1)
        spike(a, (rnd.uniform(-0.1, 0.1), rnd.uniform(-0.1, 0.1), 0.05), d, rnd.uniform(0.9, 1.4), 0.12, IR0, IR1, 0, seg=5)
    # ghost-lit cage with a soul in it
    faceted(a, [(0.0, 0.5), (0.3, 0.7), (0.3, 1.1), (0.0, 1.3)], 6, lambda x, y, z: IR1, 0, phase=0.3)
    ball(a, 0.19, (0, 0, 0.9), GH1, 1, steps=4, seg=7)
solo("W9_SoulSpire", b_soulspire, [M_IRON, M_EMBER])

def b_tusk(a):
    limb(a, [(0, 0, 0), (0.18, 0, 0.6), (0.1, 0.06, 1.25), (-0.12, 0.1, 1.75)], [0.22, 0.16, 0.09, 0.012], BN0, BN2, 0, seg=6)
    limb(a, [(0.1, 0.1, 0.1), (0.4, 0.15, 0.6), (0.55, 0.1, 1.0)], [0.1, 0.07, 0.01], BN0, BN1, 0, seg=5)
    ball(a, 0.1, (0.0, -0.18, 0.5), VI1, 1, steps=3, seg=6, squash=0.6)
solo("W9_Tusk", b_tusk, [M_CHITIN, M_CRYSTAL])

# =====================================================================================
#  MONSTERS
# =====================================================================================
# --- Ghost: a hooded wraith in a ragged sheet, glowing tails instead of legs
gh = root9("W9_Ghost")
def b_ghostbody(a):
    def cf(x, y, z): return mix(GHOST1, GHOST0, sstep(0.3, 1.15, z))
    faceted(a, [(0.0, 0.2), (0.34, 0.3), (0.31, 0.5), (0.25, 0.82), (0.27, 1.05), (0.2, 1.22), (0.0, 1.3)], 8, cf, 0)
    # ragged hem: glowing tails
    for k in range(4):
        ang = k * math.tau / 4 + 0.2
        x, y = math.cos(ang) * 0.24, math.sin(ang) * 0.24
        tapered_tail(a, [(x, y, 0.4), (x * 1.3, y * 1.3 - 0.0, 0.2), (x * 1.0 + 0.05, y * 1.0 + 0.1, 0.02)], 0.1, mix(GHOST1, GH1, 0.4), GH1, 1, seg=4)
    # a chest wisp
    ball(a, 0.09, (0, -0.2, 0.9), GH1, 1, steps=4, seg=7)
part(C9, "Body", b_ghostbody, (0, 0, 0.8), gh, (0, 0, 0), [M_CLOTH, M_GLOW], smooth=False)
def b_ghosthead(a):
    faceted(a, [(0.0, 1.22), (0.25, 1.3), (0.29, 1.5), (0.2, 1.7), (0.0, 1.9)], 8, lambda x, y, z: mix(GHOST0, GHOST1, sstep(1.2, 1.9, z)), 0)
    ball(a, 0.19, (0, -0.12, 1.5), DK0, 0, steps=5, seg=8, squash=1.2)
    for sx in (-1, 1):
        ball(a, 0.05, (sx * 0.085, -0.27, 1.55), GH2, 2, steps=4, seg=6, squash=1.5)
    ball(a, 0.035, (0, -0.28, 1.4), GH1, 1, steps=3, seg=6, squash=1.6)
part(C9, "Head", b_ghosthead, (0, 0, 1.3), gh, (0, 0, 0), [M_CLOTH, M_GLOW, M_EYE], smooth=False)
for nm, sx in (("ArmL", 1), ("ArmR", -1)):
    sh = (0.27 * sx, 0, 1.12)
    def b(a, sx=sx):
        limb(a, [(0.27 * sx, 0, 1.12), (0.42 * sx, -0.12, 0.85), (0.46 * sx, -0.3, 0.62)], [0.08, 0.06, 0.04], GHOST0, GHOST1, 0, seg=5)
        for k in range(3):
            spike(a, (0.46 * sx, -0.3, 0.62), (sx * (0.1 - k * 0.12), -0.45, -0.7), 0.28, 0.03, GH0, GH2, 1, seg=4)
    part(C9, nm, b, sh, gh, (0, 0, 0), [M_CLOTH, M_GLOW], smooth=False)

# --- Skeleton Archer
ar = root9("W9_Archer")
def b_archbody(a):
    # pelvis and spine, ribcage with a glow inside, cloth rags and a quiver
    ball(a, 0.14, (0, 0, 0.78), BN1, 0, steps=4, seg=7, sx=1.5)
    limb(a, [(0, 0.02, 0.78), (0, 0.04, 1.02), (0, 0, 1.25)], [0.04, 0.04, 0.045], BN0, BN1, 0, seg=5)
    ball(a, 0.2, (0, 0, 1.12), BN1, 0, steps=5, seg=8, squash=1.0, sx=1.1, sy=0.8)
    for k in range(4):
        z = 0.95 + k * 0.1
        limb(a, [(-0.17, 0.02, z), (0, -0.2, z + 0.02), (0.17, 0.02, z)], [0.022, 0.03, 0.022], BN1, BN2, 0, seg=4)
    ball(a, 0.07, (0, -0.02, 1.12), GH1, 1, steps=4, seg=6)
    faceted(a, [(0.0, 0.42), (0.3, 0.46), (0.19, 0.84), (0.0, 0.86)], 8, lambda x, y, z: mix(CL0, CL1, sstep(0.4, 0.85, z)), 2, sy=0.9)
    # tattered shoulder cape
    faceted(a, [(0.0, 1.0), (0.36, 1.25), (0.3, 1.34), (0.0, 1.38)], 8, lambda x, y, z: mix(CL0, CL1, 0.5), 2, sy=0.9)
    faceted(a, [(0.07, 0.7), (0.06, 1.25), (0.0, 1.27)], 5, lambda x, y, z: hexc('#3b2b24'), 0, off=(0.1, 0.24, 0.0), M=Matrix.Rotation(0.35, 3, 'X'))
part(C9, "Body", b_archbody, (0, 0, 1.0), ar, (0, 0, 0), [M_CHITIN, M_EMBER, M_CLOTH], smooth=False)
def b_archhead(a):
    ball(a, 0.18, (0, 0, 1.55), BN1, 0, steps=5, seg=8, squash=0.95)
    box(a, 0, -0.14, 1.46, 0.1, 0.07, 0.07, BN0, 0)
    for sx in (-1, 1):
        ball(a, 0.055, (sx * 0.075, -0.15, 1.58), DK0, 0, steps=3, seg=6)
        ball(a, 0.03, (sx * 0.075, -0.19, 1.58), GH1, 1, steps=3, seg=5)
    box(a, 0, -0.2, 1.41, 0.06, 0.01, 0.025, BN2, 0)
    faceted(a, [(0.0, 1.5), (0.22, 1.56), (0.2, 1.72), (0.0, 1.82)], 7, lambda x, y, z: mix(CL0, CL1, sstep(1.5, 1.8, z)), 2, off=(0, 0.06, 0))
part(C9, "Head", b_archhead, (0, 0, 1.45), ar, (0, 0, 0), [M_CHITIN, M_EYE, M_CLOTH], smooth=False)
# left arm holds the bow (built along the rest-pose y axis: raising the arm lifts the bow upright)
def b_archarmL(a):
    limb(a, [(0.24, 0, 1.28), (0.3, -0.02, 1.0), (0.32, 0.0, 0.74)], [0.035, 0.03, 0.03], BN0, BN1, 0, seg=5)
    ball(a, 0.045, (0.24, 0, 1.28), BN1, 0, steps=3, seg=6)
    bowpts = [(0.32, -0.72, 0.98), (0.32, -0.4, 0.78), (0.32, 0.0, 0.72), (0.32, 0.4, 0.78), (0.32, 0.72, 0.98)]
    limb(a, bowpts, [0.012, 0.03, 0.036, 0.03, 0.012], hexc('#4a3a55'), hexc('#8a6a98'), 0, seg=4)
    limb(a, [bowpts[0], (0.32, 0.0, 0.99), bowpts[4]], [0.007, 0.007, 0.007], GH1, GH1, 1, seg=3)
part(C9, "ArmL", b_archarmL, (0.24, 0, 1.28), ar, (0, 0, 0), [M_CHITIN, M_EMBER], smooth=False)
def b_archarmR(a):
    limb(a, [(-0.24, 0, 1.28), (-0.29, -0.04, 1.0), (-0.28, -0.1, 0.78)], [0.035, 0.03, 0.028], BN0, BN1, 0, seg=5)
    ball(a, 0.045, (-0.24, 0, 1.28), BN1, 0, steps=3, seg=6)
    for k in range(3):
        limb(a, [(-0.28, -0.1, 0.78), (-0.3 - k * 0.01, -0.15, 0.72 - k * 0.02)], [0.012, 0.006], BN1, BN2, 0, seg=3)
part(C9, "ArmR", b_archarmR, (-0.24, 0, 1.28), ar, (0, 0, 0), [M_CHITIN], smooth=False)
for nm, sx in (("LegL", 1), ("LegR", -1)):
    hp = (0.11 * sx, 0, 0.78)
    def b(a, sx=sx):
        limb(a, [(0.11 * sx, 0, 0.78), (0.13 * sx, -0.05, 0.42), (0.11 * sx, 0.0, 0.07)], [0.04, 0.032, 0.026], BN0, BN1, 0, seg=5)
        ball(a, 0.045, (0.13 * sx, -0.05, 0.42), BN2, 0, steps=3, seg=6)
        box(a, 0.11 * sx, -0.07, 0.03, 0.05, 0.1, 0.03, BN0, 0)
    part(C9, nm, b, hp, ar, (0, 0, 0), [M_CHITIN], smooth=False)

# --- Bat: a small fanged night-flyer
bt = root9("W9_Bat")
def b_batbody(a):
    ball(a, 0.26, (0, 0.04, 1.6), DK2, 0, steps=5, seg=8, squash=0.85, sx=0.95)
    ball(a, 0.19, (0, -0.2, 1.66), DK3, 0, steps=5, seg=8)
    for sx in (-1, 1):
        spike(a, (sx * 0.1, -0.2, 1.78), (sx * 0.25, 0.0, 1), 0.28, 0.07, DK2, VI0, 0, seg=4)
        ball(a, 0.04, (sx * 0.075, -0.36, 1.7), GH1, 2, steps=3, seg=6)
        spike(a, (sx * 0.05, -0.34, 1.6), (0, -0.2, -1), 0.1, 0.018, BN1, BN2, 0, seg=3)
        limb(a, [(sx * 0.1, 0.0, 1.45), (sx * 0.12, -0.08, 1.3)], [0.025, 0.008], DK3, BN1, 0, seg=3)
    ball(a, 0.07, (0, -0.07, 1.62), VI1, 1, steps=3, seg=6, squash=0.9)    # a glowing mark on the chest
    spike(a, (0, 0.28, 1.55), (0, 1, -0.2), 0.2, 0.04, DK2, DK3, 0, seg=4)
part(C9, "Body", b_batbody, (0, 0, 1.6), bt, (0, 0, 0), [M_CHITIN, M_EYE, M_CRYSTAL][:3], smooth=False)
for nm, sx in (("WingL", 1), ("WingR", -1)):
    sh = (0.22 * sx, 0, 1.68)
    def b(a, sx=sx):
        base = Vector((0.22 * sx, 0, 1.68))
        tips = [(1.15 * sx, -0.3, 1.95), (1.3 * sx, 0.1, 1.55), (0.95 * sx, 0.45, 1.25)]
        for t in tips:
            limb(a, [base, Vector(t) * 0.5 + base * 0.5 + Vector((0, 0, 0.06)), Vector(t)], [0.035, 0.02, 0.006], DK3, BN1, 0, seg=4)
        wing_mem(a, base, tips, hexc('#2c2155'), hexc('#6c4fc4'), 1 if False else 2)
    part(C9, nm, b, sh, bt, (0, 0, 0), [M_CHITIN, M_EYE, M_CLOTH], smooth=False)

# --- Gargoyle: a crouching winged stone beast with a glowing heart
ga = root9("W9_Gargoyle")
G3 = (ST0, ST1, ST2)
def b_garbody(a):
    chunk(a, (0, 0, 1.65), 0.78, (1.15, 0.95, 0.95), 91.3, G3, 0)
    chunk(a, (0, 0.18, 1.0), 0.6, (1.0, 0.95, 0.8), 91.9, G3, 0)
    ball(a, 0.2, (0, -0.68, 1.75), GH1, 1, steps=5, seg=8, squash=0.85)   # glowing chest crack
    for k in range(5):
        ang = -0.9 + k * 0.45
        spike(a, (0.0, 0.62 + 0.1 * k, 2.05 - k * 0.22), (0, 0.5, 1), 0.45 - k * 0.04, 0.1, ST0, ST2, 0, seg=4)
    # a barbed tail
    limb(a, [(0, 0.4, 0.95), (0, 0.95, 0.75), (0.15, 1.45, 0.55), (0.3, 1.75, 0.8)], [0.2, 0.15, 0.09, 0.03], ST0, ST1, 0, seg=6)
    spike(a, (0.3, 1.75, 0.8), (0.2, 0.4, 1), 0.4, 0.1, ST1, GH1, 1, seg=4)
    for k in range(3):
        ang = k * math.tau / 3
        ball(a, 0.04, (math.cos(ang) * 0.55, -0.45 + math.sin(ang) * 0.15, 1.55 + math.sin(ang * 2) * 0.35), GH1, 1, steps=3, seg=5, squash=0.5)
part(C9, "Body", b_garbody, (0, 0, 1.4), ga, (0, 0, 0), [M_STONE, M_EMBER], smooth=False)
def b_garhead(a):
    chunk(a, (0, -0.25, 2.35), 0.4, (1.15, 1.0, 0.85), 92.1, G3, 0, sub=1)
    chunk(a, (0, -0.58, 2.2), 0.22, (1.1, 1.0, 0.7), 92.4, G3, 0)
    for sx in (-1, 1):
        ball(a, 0.07, (sx * 0.17, -0.52, 2.45), GH2, 2, steps=4, seg=6, squash=0.8)
        spike(a, (sx * 0.2, -0.15, 2.6), (sx * 0.55, 0.35, 1), 0.75, 0.1, ST0, ST2, 0, seg=5)
        spike(a, (sx * 0.1, -0.74, 2.12), (sx * 0.1, -0.2, -1), 0.17, 0.03, BN1, BN2, 0, seg=3)
part(C9, "Head", b_garhead, (0, -0.1, 2.15), ga, (0, 0, 0), [M_STONE, M_EMBER, M_EYE], smooth=False)
for nm, sx in (("ArmL", 1), ("ArmR", -1)):
    sh = (0.85 * sx, 0, 2.05)
    def b(a, sx=sx):
        chunk(a, (0.95 * sx, 0, 1.9), 0.38, (0.9, 0.9, 1.1), 93.1 + sx, G3, 0, sub=0)
        chunk(a, (1.0 * sx, -0.08, 1.35), 0.34, (0.85, 0.85, 1.2), 93.6 + sx, G3, 0, sub=0)
        chunk(a, (1.02 * sx, -0.18, 0.85), 0.42, (1.0, 1.0, 0.9), 94.0 + sx, G3, 0, sub=0)
        for k in range(2):
            spike(a, (1.02 * sx + (k - 0.5) * 0.24, -0.3, 0.6), (0, -0.3, -1), 0.3, 0.06, ST1, BN2, 0, seg=4)
        ball(a, 0.05, (1.02 * sx, -0.55, 0.9), GH1, 1, steps=3, seg=5)
    part(C9, nm, b, sh, ga, (0, 0, 0), [M_STONE, M_EMBER], smooth=False)
for nm, sx in (("LegL", 1), ("LegR", -1)):
    hp = (0.5 * sx, 0.05, 1.0)
    def b(a, sx=sx):
        chunk(a, (0.52 * sx, 0.05, 0.62), 0.42, (0.9, 0.9, 1.15), 95.1 + sx, G3, 0, sub=0)
        chunk(a, (0.54 * sx, -0.2, 0.18), 0.36, (1.0, 1.3, 0.55), 95.6 + sx, G3, 0, sub=0)
        for k in range(2):
            spike(a, (0.54 * sx + (k - 0.5) * 0.22, -0.52, 0.12), (0, -1, -0.1), 0.26, 0.05, ST1, BN2, 0, seg=4)
    part(C9, nm, b, hp, ga, (0, 0, 0), [M_STONE], smooth=False)
for nm, sx in (("WingL", 1), ("WingR", -1)):
    sh = (0.4 * sx, 0.45, 2.2)
    def b(a, sx=sx):
        base = Vector((0.4 * sx, 0.45, 2.2))
        tips = [(1.9 * sx, 0.75, 3.55), (2.55 * sx, 0.8, 2.55), (2.3 * sx, 0.85, 1.55), (1.5 * sx, 0.8, 0.95)]
        for t in tips:
            mid = base.lerp(Vector(t), 0.5) + Vector((0, 0, 0.18))
            limb(a, [base, mid, Vector(t)], [0.09, 0.06, 0.012], ST0, ST2, 0, seg=4)
        wing_mem(a, base, tips, hexc('#232037'), hexc('#4f4c70'), 0, notch=0.3)
    part(C9, nm, b, sh, ga, (0, 0, 0), [M_STONE], smooth=False)

# --- THE LICH (boss, island 5): a floating robed skeleton mage with a soul staff
li = root9("W9_Lich")
def b_libody(a):
    def cf(x, y, z): return mix(CL0, CL1, sstep(0.6, 2.5, z) * 0.7)
    faceted(a, [(0.0, 0.55), (0.9, 0.62), (0.78, 1.1), (0.55, 1.8), (0.62, 2.35), (0.42, 2.62), (0.0, 2.66)], 10, cf, 2)
    # open robe front: ribcage and a soul-fire core
    for k in range(4):
        z = 1.6 + k * 0.2
        w = 0.34 - 0.03 * abs(k - 1.5)
        limb(a, [(-w, 0.05, z), (0, -0.4, z + 0.03), (w, 0.05, z)], [0.03, 0.04, 0.03], BN1, BN2, 0, seg=4)
    limb(a, [(0, -0.05, 1.4), (0, -0.05, 2.45)], [0.05, 0.05], BN0, BN1, 0, seg=5)
    ball(a, 0.19, (0, -0.15, 1.95), VI1, 1, steps=5, seg=8)
    # hem tatters
    for k in range(7):
        ang = k * math.tau / 7
        x, y = math.cos(ang) * 0.78, math.sin(ang) * 0.78
        tapered_tail(a, [(x, y, 0.68), (x * 1.08, y * 1.08, 0.38), (x * 0.95, y * 0.95, 0.12)], 0.12, CL1, VI1, 2 if k % 3 else 1, seg=4)
    # spiked pauldrons
    for sx in (-1, 1):
        chunk(a, (sx * 0.72, 0.0, 2.55), 0.26, (1.2, 1.0, 0.7), 71.0 + sx, (DK1, DK2, DK3), 0)
        for k in range(3):
            spike(a, (sx * (0.7 + k * 0.1), -0.05 + k * 0.05, 2.7), (sx * 0.7, 0, 1), 0.5 - k * 0.1, 0.07, DK2, BN2, 0, seg=4)
part(C9, "Body", b_libody, (0, 0, 1.6), li, (0, 0, 0), [M_CHITIN, M_EMBER, M_CLOTH], smooth=False)
def b_lihead(a):
    ball(a, 0.3, (0, -0.02, 3.0), BN1, 0, steps=5, seg=9, squash=0.95)
    box(a, 0, -0.26, 2.84, 0.17, 0.12, 0.13, BN0, 0)
    for sx in (-1, 1):
        ball(a, 0.095, (sx * 0.125, -0.27, 3.04), DK0, 0, steps=4, seg=6)
        ball(a, 0.055, (sx * 0.125, -0.32, 3.04), VI2, 1, steps=3, seg=6, squash=1.4)
    box(a, 0, -0.37, 2.76, 0.1, 0.012, 0.035, BN2, 0)
    # hood behind and a floating crown of violet spikes
    faceted(a, [(0.0, 2.78), (0.4, 2.85), (0.44, 3.1), (0.28, 3.4), (0.0, 3.55)], 7, lambda x, y, z: mix(CL0, CL1, sstep(2.8, 3.5, z)), 2, off=(0, 0.14, 0))
    for k in range(5):
        ang = k * math.tau / 5
        spike(a, (math.cos(ang) * 0.34, math.sin(ang) * 0.32 - 0.02, 3.36), (math.cos(ang) * 0.2, math.sin(ang) * 0.2, 1), 0.42 + 0.12 * (k % 2), 0.06, VI0, VI2, 1, seg=4)
part(C9, "Head", b_lihead, (0, 0, 2.85), li, (0, 0, 0), [M_CHITIN, M_EMBER, M_EYE, M_CLOTH][:3] if False else [M_CHITIN, M_EMBER, M_CLOTH], smooth=False)
def b_liarmR(a):
    limb(a, [(0.65, 0, 2.45), (0.95, -0.15, 2.05), (0.9, -0.5, 1.75)], [0.1, 0.08, 0.06], CL0, CL1, 2, seg=6)
    ball(a, 0.07, (0.9, -0.5, 1.72), BN1, 0, steps=3, seg=6)
    limb(a, [(0.9, -0.5, 0.2), (0.9, -0.5, 2.4), (0.9, -0.5, 3.75)], [0.07, 0.06, 0.05], IR0, hexc('#5a4a6a'), 0, seg=6)
    for k in range(3):
        a1 = k * math.tau / 3
        limb(a, [(0.9, -0.5, 3.6), (0.9 + math.cos(a1) * 0.34, -0.5 + math.sin(a1) * 0.34, 3.85), (0.9 + math.cos(a1) * 0.1, -0.5 + math.sin(a1) * 0.1, 4.45)], [0.045, 0.035, 0.01], IR1, BN2, 0, seg=4)
part(C9, "ArmR", b_liarmR, (0.65, 0, 2.45), li, (0, 0, 0), [M_CHITIN, M_EMBER, M_CLOTH], smooth=False)
def b_liorb(a):
    ball(a, 0.26, (0.9, -0.5, 4.0), VI1, 1, steps=5, seg=8)
    ball(a, 0.14, (0.9, -0.5, 4.0), VI2, 1, steps=4, seg=7)
part(C9, "Orb", b_liorb, (0.9, -0.5, 4.0), li, (0, 0, 0), [M_CHITIN, M_EMBER], smooth=False)
def b_liarmL(a):
    limb(a, [(-0.65, 0, 2.45), (-0.95, -0.15, 2.05), (-0.95, -0.55, 1.8)], [0.1, 0.08, 0.06], CL0, CL1, 2, seg=6)
    ball(a, 0.08, (-0.95, -0.58, 1.78), BN1, 0, steps=3, seg=6)
    for k in range(4):
        spread = (k - 1.5) * 0.12
        limb(a, [(-0.95, -0.58, 1.78), (-0.95 + spread * 1.3, -0.85, 1.7), (-0.95 + spread * 1.9, -1.1, 1.58)], [0.025, 0.02, 0.006], BN1, BN2, 0, seg=3)
part(C9, "ArmL", b_liarmL, (-0.65, 0, 2.45), li, (0, 0, 0), [M_CHITIN, M_EMBER, M_CLOTH], smooth=False)

# --- THE BONE DRAGON (final boss, island 10): a skeletal wyvern wreathed in ghost fire
bd = root9("W9_BoneDragon")
def bone_seg(a, p0, p1, r0, r1, c0=BN0, c1=BN1, knob=True):
    limb(a, [p0, p1], [r0, r1], c0, c1, 0, seg=5)
    if knob:
        ball(a, r0 * 1.35, p0, c1, 0, steps=3, seg=6)
def b_bdbody(a):
    # spine along the back, ribcage with a ghost-fire heart
    spine = [(0, 1.05, 2.3), (0, 0.5, 2.55), (0, -0.2, 2.65), (0, -0.85, 2.5), (0, -1.3, 2.3)]
    limb(a, spine, [0.16, 0.18, 0.2, 0.17, 0.13], BN0, BN1, 0, seg=6)
    for i, p in enumerate(spine):
        spike(a, (p[0], p[1], p[2] + 0.12), (0, 0.4, 1), 0.55 - 0.05 * abs(i - 2), 0.09, BN0, BN2, 0, seg=4)
    for k in range(4):
        y = -0.8 + k * 0.6
        z0 = 2.55 - 0.05 * abs(k - 2)
        w = 0.78 - 0.06 * abs(k - 2.2)
        for sx in (-1, 1):
            limb(a, [(0, y, z0), (sx * w * 0.9, y - 0.05, z0 - 0.15), (sx * w * 0.8, y - 0.1, z0 - 0.75), (sx * w * 0.3, y - 0.15, z0 - 1.15)], [0.05, 0.045, 0.04, 0.012], BN1, BN2, 0, seg=3)
    ball(a, 0.45, (0, -0.1, 1.9), GH1, 1, steps=5, seg=9, squash=1.1)
    ball(a, 0.28, (0, -0.1, 1.9), GH2, 1, steps=4, seg=8)
    # pelvis
    chunk(a, (0, 0.95, 2.05), 0.45, (1.2, 0.9, 0.8), 81.2, (BN0, BN1, BN2), 0)
    chunk(a, (0, -1.15, 2.0), 0.4, (1.1, 0.9, 0.85), 81.7, (BN0, BN1, BN2), 0)
part(C9, "Body", b_bdbody, (0, 0, 2.2), bd, (0, 0, 0), [M_CHITIN, M_EMBER], smooth=False)
def b_bdtail(a):
    pts = [(0, 1.1, 2.05), (0, 1.9, 1.85), (0, 2.8, 1.45), (0, 3.6, 1.35), (0, 4.3, 1.6)]
    limb(a, pts, [0.26, 0.2, 0.14, 0.09, 0.03], BN0, BN1, 0, seg=6)
    for i, p in enumerate(pts[:-1]):
        spike(a, (p[0], p[1], p[2] + 0.1), (0, 0.3, 1), 0.42 - 0.07 * i, 0.07, BN0, BN2, 0, seg=4)
    spike(a, (0, 4.2, 1.55), (0, 1, 0.3), 0.85, 0.2, BN1, GH1, 1, seg=4)
part(C9, "Tail", b_bdtail, (0, 1.1, 2.05), bd, (0, 0, 0), [M_CHITIN, M_EMBER], smooth=False)
def b_bdhead(a):
    neck = [(0, -1.2, 2.3), (0, -1.65, 2.85), (0, -1.95, 3.3), (0, -2.15, 3.55)]
    limb(a, neck, [0.2, 0.17, 0.15, 0.14], BN0, BN1, 0, seg=6)
    # skull: braincase, long snout, horns swept back, glowing sockets
    ball(a, 0.34, (0, -2.3, 3.7), BN1, 0, steps=5, seg=9, sy=1.2)
    limb(a, [(0, -2.4, 3.65), (0, -2.85, 3.58), (0, -3.3, 3.45)], [0.24, 0.19, 0.12], BN1, BN0, 0, seg=6)
    box(a, 0, -3.15, 3.35, 0.09, 0.18, 0.02, BN2, 0)
    for sx in (-1, 1):
        ball(a, 0.1, (sx * 0.2, -2.52, 3.8), DK0, 0, steps=4, seg=6)
        ball(a, 0.062, (sx * 0.2, -2.58, 3.8), GH2, 1, steps=4, seg=6)
        spike(a, (sx * 0.2, -2.25, 3.9), (sx * 0.6, 1.0, 0.6), 1.0, 0.1, BN0, BN2, 0, seg=5)
        spike(a, (sx * 0.15, -2.3, 3.5), (sx * 1.0, 0.5, -0.1), 0.5, 0.07, BN0, BN2, 0, seg=4)
    for k in range(3):
        spike(a, (-0.1 + k * 0.1, -3.2 + k * 0.05, 3.4), (0, -0.1, -1), 0.14, 0.025, BN2, BN2, 0, seg=3)
    # ghost fire licking from the nose and brow
    for sx in (-1, 1):
        spike(a, (sx * 0.1, -3.3, 3.55), (sx * 0.2, -0.7, 0.6), 0.4, 0.06, GH0, GH2, 1, seg=4)
part(C9, "Head", b_bdhead, (0, -1.4, 2.7), bd, (0, 0, 0), [M_CHITIN, M_EMBER], smooth=False)
def b_bdjaw(a):
    limb(a, [(0, -2.4, 3.5), (0, -2.9, 3.35), (0, -3.3, 3.28)], [0.13, 0.09, 0.04], BN0, BN1, 0, seg=5)
    for k in range(3):
        spike(a, (-0.06 + k * 0.06, -3.0 + k * 0.08, 3.4), (0, 0, 1), 0.13, 0.025, BN2, BN2, 0, seg=3)
part(C9, "Jaw", b_bdjaw, (0, -2.4, 3.5), bd, (0, 0, 0), [M_CHITIN], smooth=False)
for nm, sx in (("WingL", 1), ("WingR", -1)):
    sh = (0.55 * sx, 0.0, 2.9)
    def b(a, sx=sx):
        base = Vector((0.55 * sx, 0.0, 2.9))
        elbow = Vector((1.9 * sx, 0.1, 4.3))
        limb(a, [base, base.lerp(elbow, 0.5) + Vector((0, 0, 0.2)), elbow], [0.14, 0.11, 0.09], BN0, BN1, 0, seg=5)
        ball(a, 0.14, elbow, BN2, 0, steps=3, seg=6)
        tips = [(3.9 * sx, -0.7, 4.7), (4.5 * sx, 0.15, 3.3), (3.2 * sx, 0.8, 2.1)]
        for t in tips:
            limb(a, [elbow, elbow.lerp(Vector(t), 0.5) + Vector((0, 0, 0.12)), Vector(t)], [0.07, 0.05, 0.008], BN0, BN2, 0, seg=4)
        wing_mem(a, base + Vector((0, 0.1, -0.1)), [tuple(elbow)] + tips, hexc('#1e1a3a'), hexc('#4a8f98'), 2, notch=0.32)
        spike(a, tuple(elbow), (sx * 0.2, -0.5, 1), 0.5, 0.06, GH0, GH2, 1, seg=4)
    part(C9, nm, b, sh, bd, (0, 0, 0), [M_CHITIN, M_EMBER, M_CLOTH], smooth=False)
for nm, sx in (("ArmL", 1), ("ArmR", -1)):
    sh = (0.65 * sx, -0.85, 2.2)
    def b(a, sx=sx):
        bone_seg(a, (0.65 * sx, -0.85, 2.2), (0.75 * sx, -1.2, 1.55), 0.09, 0.07)
        bone_seg(a, (0.75 * sx, -1.2, 1.55), (0.72 * sx, -1.5, 0.85), 0.07, 0.05)
        for k in range(2):
            spike(a, (0.72 * sx + (k - 0.5) * 0.12, -1.5, 0.85), (0, -0.4, -1), 0.28, 0.04, BN1, BN2, 0, seg=3)
    part(C9, nm, b, sh, bd, (0, 0, 0), [M_CHITIN], smooth=False)
for nm, sx in (("LegL", 1), ("LegR", -1)):
    hp = (0.7 * sx, 0.85, 2.05)
    def b(a, sx=sx):
        bone_seg(a, (0.7 * sx, 0.85, 2.05), (0.85 * sx, 0.55, 1.1), 0.17, 0.12)
        bone_seg(a, (0.85 * sx, 0.55, 1.1), (0.8 * sx, 0.95, 0.45), 0.12, 0.08)
        bone_seg(a, (0.8 * sx, 0.95, 0.45), (0.8 * sx, 0.5, 0.06), 0.08, 0.06)
        for k in range(2):
            spike(a, (0.8 * sx + (k - 0.5) * 0.2, 0.5, 0.06), (0, -1, -0.1), 0.45, 0.07, BN1, BN2, 0, seg=3)
    part(C9, nm, b, hp, bd, (0, 0, 0), [M_CHITIN], smooth=False)

# =====================================================================================
#  EXPORT
# =====================================================================================
size = export(C9, "w9.glb")
print({"size": size, "roots": [o.name for o in C9.objects if o.parent is None],
       "faces": {o.name: sum(len(c.data.polygons) for c in o.children_recursive if c.type == 'MESH') for o in C9.objects if o.parent is None}})
