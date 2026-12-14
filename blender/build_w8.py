# Driftfall world 8, Brass Foundry: props, monsters and bosses.
# Run inside Blender (headless):
#   cd /home/claude/wt/w8 && DRIFTFALL_DIR=/home/claude/wt/w8 python3 -c "import bpy; exec(open('blender/build_w8.py').read())"
# Writes assets/models/w8.glb. Z-up, characters face -Y, vertex colours, DF_* materials,
# multi-part monsters split at their joints (object origin = pivot).

import os
_DIR = os.environ.get("DRIFTFALL_DIR", "/home/claude/wt/w8")
exec(open(os.path.join(_DIR, "blender", "lib_build.py")).read(), globals())

import random

IRON, GOLD, EMB, EYE = 0, 1, 2, 3
MT = [M_ARMOR, M_GOLD, M_EMBER, M_EYE]

# ---------------------------------------------------------------- palette
I0, I1, I2, I3 = hexc('#14110e'), hexc('#26221f'), hexc('#3f3934'), hexc('#625a50')   # iron / soot
B0, B1, B2 = hexc('#4a3010'), hexc('#b07a22'), hexc('#ffd472')                        # brass
C0, C1, C2 = hexc('#4a1f10'), hexc('#a8512a'), hexc('#e8935a')                        # copper
F0, F1, F2 = hexc('#ff3d05'), hexc('#ff8418'), hexc('#ffb84a')                        # forge glow
SW = hexc('#e6dfd3')                                                                  # steam white

clear_coll("EXP_w8")
C8 = new_coll("EXP_w8")
_x = [0.0]
def root8(name):
    _x[0] += 8.0
    return empty(name, C8, (_x[0], 300, 0))

def part(name, builder, pivot, parent, parent_pivot, smooth=False):
    acc = Acc()
    builder(acc)
    return make_obj(name, acc, MT, C8, smooth=smooth, parent=parent, pivot=pivot, parent_pivot=parent_pivot)

def mesh_of(name, builder, parent, smooth=False):
    acc = Acc()
    builder(acc)
    return make_obj(name, acc, MT, C8, smooth=smooth, parent=parent)

# ---------------------------------------------------------------- helpers
RX90 = Matrix.Rotation(math.pi / 2, 3, 'X')      # +z -> -y (front)
RY90 = Matrix.Rotation(math.pi / 2, 3, 'Y')      # +z -> +x
def RZ(a): return Matrix.Rotation(a, 3, 'Z')

def cyl(acc, r, z0, z1, ca, cb=None, seg=8, off=(0, 0, 0), mi=0, M=None, r1=None, phase=0.0, sx=1.0, sy=1.0, bottom=False):
    cb = cb or ca
    r1 = r if r1 is None else r1
    v, f, c = lathe([(r, z0), (r1, z1)], seg=seg, cfn=lambda x, y, z: mix(ca, cb, (z - z0) / max(1e-6, z1 - z0)), phase=phase, sx=sx, sy=sy, cap_bottom=bottom)
    acc.add(v, f, c, mi, M=M, off=off)

def ball(acc, r, center, col, mi=0, steps=6, seg=8, squash=1.0, sx=1.0, sy=1.0):
    v, f, c = lathe(sphere_profile(r, steps, squash=squash), seg=seg, cfn=lambda x, y, z: col, sx=sx, sy=sy)
    acc.add(v, f, c, mi, off=center)

def dome(acc, r, center, ca, cb, mi=0, seg=8, steps=5, squash=1.0, sx=1.0, sy=1.0):
    v, f, c = lathe(sphere_profile(r, steps, squash=squash), seg=seg, cfn=lambda x, y, z: mix(ca, cb, sstep(-r * squash, r * squash, z)), sx=sx, sy=sy)
    acc.add(v, f, c, mi, off=center)

def glow(acc, r, center, col, mi=EMB, steps=4, seg=6, squash=1.0):
    ball(acc, r, center, col, mi, steps=steps, seg=seg, squash=squash)

def gear(acc, R, thick, teeth, c_body, c_tip, mi=0, M=None, off=(0, 0, 0), hole=0.0, depth=0.24):
    """toothed disc around the z axis; hole > 0 makes it a ring."""
    rin = R * (1 - depth)
    pts = []
    st = 2 * math.pi / teeth
    for i in range(teeth):
        for fr, rr in ((0.0, rin), (0.22, R), (0.55, R)):
            pts.append((i * st + fr * st, rr))
    N = len(pts)
    h = thick / 2
    v, c, fcs = [], [], []
    def colr(rr): return mix(c_body, c_tip, sstep(rin, R, rr))
    for z in (h, -h):
        for (a, rr) in pts:
            v.append((math.cos(a) * rr, math.sin(a) * rr, z)); c.append(mul(colr(rr), 1.0 if z > 0 else 0.7))
    if hole > 0:
        for z in (h, -h):
            for (a, rr) in pts:
                v.append((math.cos(a) * hole, math.sin(a) * hole, z)); c.append(mul(c_body, 0.55))
        for i in range(N):
            j = (i + 1) % N
            fcs.append([i, j, 2 * N + j, 2 * N + i])                   # top
            fcs.append([3 * N + i, 3 * N + j, N + j, N + i])           # bottom
            fcs.append([N + i, N + j, j, i])                           # outer wall
            fcs.append([3 * N + i, 2 * N + i, 2 * N + j, 3 * N + j])   # inner wall
    else:
        v.append((0, 0, h)); c.append(mul(c_body, 0.8)); v.append((0, 0, -h)); c.append(mul(c_body, 0.6))
        for i in range(N):
            j = (i + 1) % N
            fcs.append([2 * N, i, j])
            fcs.append([2 * N + 1, N + j, N + i])
            fcs.append([N + i, N + j, j, i])
    acc.add(v, fcs, c, mi, M=M, off=off)

def wheel(acc, R, thick, teeth, hole, spokes, c_body, c_tip, c_spoke, mi=0, M=None, off=(0, 0, 0), hub=None, hub_r=0.2, hub_len=None, mi_hub=EMB):
    """a spoked gear (axis z): ring + spokes + optional glowing hub."""
    gear(acc, R, thick, teeth, c_body, c_tip, mi, M=M, off=off, hole=hole)
    tmp = Acc()
    for k in range(spokes):
        ang = 2 * math.pi * k / spokes + 0.2
        rm = hole * 0.5
        box(tmp, math.cos(ang) * rm, math.sin(ang) * rm, 0, hole * 0.55, thick * 0.32, thick * 0.38, c_spoke, 0, M=RZ(ang))
    acc.add(tmp.v, tmp.f, tmp.c, mi, M=M, off=off)
    if hub is not None:
        t2 = Acc()
        hl = hub_len or thick * 1.5
        cyl(t2, hub_r, -hl / 2, hl / 2, hub[0], hub[1], seg=8, bottom=True)
        acc.add(t2.v, t2.f, t2.c, mi_hub, M=M, off=off)
    else:
        t2 = Acc()
        cyl(t2, hole * 0.42, -thick * 0.5, thick * 0.5, c_spoke, c_spoke, seg=8, bottom=True)
        acc.add(t2.v, t2.f, t2.c, mi, M=M, off=off)

def pipe(acc, pts, r, c0, c1, mi=0, seg=6):
    v, f, c = tube(pts, [r] * len(pts), seg=seg, cfn=lambda t, p: mix(c0, c1, t))
    acc.add(v, f, c, mi)

def seams(acc, rnd, n, rad, center, sq=(1, 1, 1), zmin=-0.2, col=F1, size=(0.06, 0.12)):
    """glowing slag seams: flattened embers on a rock's surface"""
    for k in range(n):
        d = Vector((rnd.uniform(-1, 1), rnd.uniform(-1, 1), rnd.uniform(zmin, 1))).normalized()
        p = Vector(center) + Vector((d.x * rad * sq[0], d.y * rad * sq[1], d.z * rad * sq[2]))
        ball(acc, rnd.uniform(*size), tuple(p), col, EMB, steps=3, seg=5, squash=0.4)

# =====================================================================================
#  PROPS
# =====================================================================================
# ---- Gear tower (tall)
r = root8("W8_GearTower")
def b(a):
    box(a, 0, 0, 0.3, 0.7, 0.7, 0.3, I1)
    cyl(a, 0.5, 0.55, 3.7, I1, I2, seg=8, phase=0.2)
    for z in (0.75, 1.7, 2.7, 3.45):
        cyl(a, 0.58, z, z + 0.14, B1, B2, seg=8, mi=GOLD, phase=0.2)
    cyl(a, 0.58, 3.7, 4.0, B1, B2, seg=8, mi=GOLD, r1=0.3)
    cyl(a, 0.12, 4.0, 4.55, I2, I3, seg=5)
    glow(a, 0.17, (0, 0, 4.6), F2)
    wheel(a, 0.82, 0.2, 8, 0.5, 4, I2, B1, B1, GOLD, M=RX90, off=(0, -0.62, 2.15), hub=(F1, F2), hub_r=0.2)
    gear(a, 0.5, 0.16, 7, I2, B2, GOLD, M=RX90, off=(-0.62, -0.84, 3.2))
    cyl(a, 0.12, -0.12, 0.12, F1, F2, seg=6, off=(-0.62, -0.84, 3.2), M=RX90, mi=EMB)
mesh_of("W8_GearTower_Mesh", b, r)

# ---- Pipe stack (tall)
r = root8("W8_PipeStack")
def b(a):
    box(a, 0, 0, 0.12, 1.05, 0.8, 0.12, I1)
    cols = ((-0.62, 0.05, 3.7, 0.36), (0.62, -0.1, 2.6, 0.3), (0.55, 0.5, 3.1, 0.24))
    for (x, y, h, rr) in cols:
        cyl(a, rr, 0.24, h, C1, C2, seg=7, off=(x, y, 0))
        for z in (0.5, h - 0.15):
            cyl(a, rr + 0.07, z, z + 0.11, B1, B2, seg=7, off=(x, y, 0), mi=GOLD)
        cyl(a, rr * 1.12, h, h + 0.1, B1, B2, seg=7, off=(x, y, 0), mi=GOLD)
        cyl(a, rr * 0.62, h + 0.1, h + 0.15, F1, F2, seg=5, off=(x, y, 0), mi=EMB)
    cyl(a, 0.15, -0.5, 0.5, C1, C2, seg=6, off=(0, 0.03, 1.4), M=RY90)
    cyl(a, 0.07, 1.4, 2.1, I2, I3, seg=5, off=(0, 0.03, 0))
    gear(a, 0.3, 0.07, 6, I2, B1, GOLD, off=(0, 0.03, 2.15))
    pipe(a, [(0.62, 0.0, 1.9), (0.62, 0.35, 1.9), (0.55, 0.5, 1.7)], 0.1, C1, C2)
mesh_of("W8_PipeStack_Mesh", b, r)

# ---- Boiler tank (shroom / big landmark)
r = root8("W8_BoilerTank")
def b(a):
    cyl(a, 1.1, 0.0, 0.3, I1, I2, seg=8)
    cyl(a, 1.0, 0.3, 2.7, C1, C2, seg=8, phase=0.15)
    for z in (0.5, 1.5, 2.5):
        cyl(a, 1.07, z, z + 0.13, I2, I3, seg=8, phase=0.15)
    dome(a, 1.0, (0, 0, 2.7), C1, C2, seg=8, steps=4, squash=0.5)
    cyl(a, 0.25, 3.15, 3.75, I2, I3, seg=6)
    cyl(a, 0.34, 3.75, 3.9, B1, B2, seg=6, mi=GOLD)
    cyl(a, 0.2, 3.9, 3.94, F1, F2, seg=6, mi=EMB)
    # gauge
    cyl(a, 0.3, -0.05, 0.1, B1, B2, seg=8, off=(0, -1.0, 1.6), M=RX90, mi=GOLD)
    cyl(a, 0.2, 0.08, 0.16, F1, F2, seg=8, off=(0, -1.02, 1.6), M=RX90, mi=EMB)
    pipe(a, [(0.9, -0.3, 2.3), (1.25, -0.2, 2.3), (1.3, 0.0, 1.2), (1.1, 0.2, 0.3)], 0.12, I2, I3)
    glow(a, 0.1, (0.0, -1.0, 0.8), F1, squash=0.6)
mesh_of("W8_BoilerTank_Mesh", b, r)

# ---- Furnace (crystal: a glowing prop)
r = root8("W8_Furnace")
def b(a):
    box(a, 0, 0, 0.9, 0.8, 0.7, 0.9, I1)
    box(a, 0, 0, 1.85, 0.9, 0.8, 0.07, I3)
    cyl(a, 0.26, 1.9, 2.7, I2, I3, seg=6, off=(0.3, 0.2, 0))
    cyl(a, 0.34, 2.7, 2.82, B1, B2, seg=6, off=(0.3, 0.2, 0), mi=GOLD)
    cyl(a, 0.2, 2.82, 2.86, F1, F2, seg=6, off=(0.3, 0.2, 0), mi=EMB)
    box(a, 0, -0.69, 0.85, 0.5, 0.06, 0.45, F1, EMB)
    box(a, 0, -0.71, 0.85, 0.34, 0.04, 0.3, F2, EMB)
    for k in range(5):
        box(a, -0.4 + k * 0.2, -0.74, 0.85, 0.03, 0.04, 0.5, I0)
    box(a, 0, -0.72, 1.45, 0.62, 0.06, 0.06, B1, GOLD)
    box(a, 0, -0.72, 0.3, 0.62, 0.06, 0.06, B1, GOLD)
    for sx in (-1, 1):
        box(a, sx * 0.66, -0.4, 0.12, 0.2, 0.2, 0.12, I0)
mesh_of("W8_Furnace_Mesh", b, r)

# ---- Crate (block)
r = root8("W8_Crate")
def b(a):
    box(a, 0, 0, 0.55, 0.72, 0.72, 0.55, I1)
    for x in (-0.5, 0.5):
        box(a, x, 0, 0.55, 0.09, 0.76, 0.58, B1, GOLD)
    box(a, 0, 0, 1.12, 0.76, 0.76, 0.07, I2)
    box(a, 0, -0.74, 0.6, 0.32, 0.02, 0.2, I3)
    box(a, 0, -0.76, 0.6, 0.2, 0.02, 0.08, F1, EMB)
    # a bolted-on little gear
    wheel(a, 0.26, 0.06, 8, 0.16, 3, I2, B1, B1, GOLD, M=RX90, off=(0.35, -0.76, 0.85))
mesh_of("W8_Crate_Mesh", b, r)

# ---- Anvil (short)
r = root8("W8_Anvil")
def b(a):
    cyl(a, 0.62, 0.0, 0.3, I1, I2, seg=6)
    cyl(a, 0.38, 0.3, 0.7, I1, I2, seg=6, r1=0.3)
    box(a, 0, 0, 0.88, 0.62, 0.3, 0.17, I2)
    box(a, 0, 0, 1.03, 0.66, 0.32, 0.03, I3)
    v, f, c = lathe([(0.3, 0), (0.02, 0.8)], seg=6, cfn=lambda x, y, z: mix(I2, I3, z / 0.8))
    a.add(v, f, c, 0, M=RY90.inverted(), off=(0.6, 0, 0.9))
    box(a, 0.15, 0.0, 1.07, 0.28, 0.12, 0.02, F1, EMB)
    box(a, 0.15, 0.0, 1.08, 0.16, 0.06, 0.01, F2, EMB)
    box(a, -0.64, 0, 0.9, 0.12, 0.2, 0.1, B1, GOLD)
mesh_of("W8_Anvil_Mesh", b, r)

# ---- Slag rocks
def slag(name, seed, rad, sq, fl, nseam, sub=2):
    rr = root8(name)
    def bb(a):
        v, f, c = rock(seed, radius=rad, sub=sub, rough=0.3, squash=sq, flat_bottom=fl, c_top=I2, c_side=I1, c_low=I0, moss=0.15)
        a.add(v, f, c, 0)
        seams(a, random.Random(int(seed * 10)), nseam, rad * 0.78, (0, 0, 0.05), sq=sq, zmin=-0.1)
        # a half-melted cog and a bolt in the slag
    mesh_of(name + "_Mesh", bb, rr)
slag("W8_Slag", 3.7, 1.0, (1.1, 1.0, 1.0), -0.35, 8, sub=1)
slag("W8_SlagFlat", 5.2, 1.05, (1.25, 1.1, 0.62), -0.25, 5, sub=1)

# ---- Scrap heap (small)
r = root8("W8_Scrap")
def b(a):
    v, f, c = rock(8.1, radius=0.7, sub=1, rough=0.25, squash=(1.0, 1.0, 0.45), flat_bottom=-0.2, c_top=I1, c_side=I1, c_low=I0, moss=0.0)
    a.add(v, f, c, 0)
    gear(a, 0.48, 0.12, 8, I2, B1, GOLD, M=Matrix.Rotation(0.5, 3, 'X') @ Matrix.Rotation(-0.3, 3, 'Y'), off=(-0.1, -0.15, 0.4), hole=0.26)
    box(a, 0.3, -0.3, 0.3, 0.38, 0.22, 0.04, I3, 0, M=RZ(0.6) @ Matrix.Rotation(0.3, 3, 'X'))
    pipe(a, [(-0.45, 0.35, 0.3), (-0.1, 0.5, 0.45), (0.3, 0.45, 0.35)], 0.09, C1, C2)
    glow(a, 0.07, (0.05, -0.38, 0.5), F1, squash=0.5)
mesh_of("W8_Scrap_Mesh", b, r)

# ---- Vent (low edge, with a puff of steam)
r = root8("W8_Vent")
def b(a):
    cyl(a, 0.5, 0.0, 0.12, I1, I2, seg=8)
    cyl(a, 0.4, 0.12, 0.2, I2, I3, seg=8)
    for k in range(4):
        box(a, -0.22 + k * 0.145, 0, 0.215, 0.04, 0.34, 0.012, F1, EMB)
    cyl(a, 0.16, 0.12, 0.5, C1, C2, seg=6, off=(0.28, 0.2, 0))
    cyl(a, 0.22, 0.5, 0.58, B1, B2, seg=6, off=(0.28, 0.2, 0), mi=GOLD)
    for k, (dx, dy, dz, rr) in enumerate(((0.28, 0.2, 0.78, 0.2), (0.34, 0.22, 1.1, 0.27))):
        dome(a, rr, (dx, dy, dz), SW, mul(SW, 0.8), 0, seg=6, steps=3, squash=0.8)
mesh_of("W8_Vent_Mesh", b, r)

# ---- Half-buried cog (low edge)
r = root8("W8_Cog")
def b(a):
    M = Matrix.Rotation(0.38, 3, 'X') @ Matrix.Rotation(0.2, 3, 'Y')
    wheel(a, 0.72, 0.2, 8, 0.42, 4, I2, B1, B1, GOLD, M=M, off=(0, 0, 0.3), hub=(F1, F2), hub_r=0.12, hub_len=0.26)
mesh_of("W8_Cog_Mesh", b, r)

# ---- Bolts (edge / inner)
r = root8("W8_Bolts")
def b(a):
    rnd = random.Random(17)
    for k, (x, y, s) in enumerate(((0, 0, 1.0), (0.45, 0.25, 0.7), (-0.4, 0.3, 0.8), (0.1, -0.5, 0.55))):
        h = 0.34 * s
        cyl(a, 0.3 * s, 0, 0.07 * s, B0, B1, seg=8, off=(x, y, 0), mi=GOLD)
        cyl(a, 0.22 * s, 0.07 * s, h, B1, B2, seg=6, off=(x, y, 0), mi=GOLD, phase=rnd.uniform(0, 1))
mesh_of("W8_Bolts_Mesh", b, r)

# ---- Pipe stub (rim silhouette)
r = root8("W8_PipeStub")
def b(a):
    cyl(a, 0.4, 0, 0.14, I1, I2, seg=8)
    pipe(a, [(0, 0, 0.1), (0, 0, 0.8), (0.0, -0.15, 1.2), (-0.4, -0.35, 1.45)], 0.2, C1, C2, seg=7)
    cyl(a, 0.28, 0, 0.1, B1, B2, seg=7, off=(0, 0, 0.5), mi=GOLD)
    cyl(a, 0.3, 0, 0.1, B1, B2, seg=7, off=(0, 0, 0.95), mi=GOLD)
    glow(a, 0.17, (-0.43, -0.37, 1.45), F1)
mesh_of("W8_PipeStub_Mesh", b, r)

# ---- Gate post (portal stone)
r = root8("W8_GatePost")
def b(a):
    box(a, 0, 0, 0.18, 0.62, 0.62, 0.18, I1)
    cyl(a, 0.38, 0.36, 1.75, I1, I2, seg=8)
    for z in (0.55, 1.5):
        cyl(a, 0.46, z, z + 0.12, B1, B2, seg=8, mi=GOLD)
    cyl(a, 0.46, 1.75, 2.0, B1, B2, seg=8, mi=GOLD, r1=0.2)
    glow(a, 0.14, (0, 0, 2.1), F2)
    box(a, 0, -0.38, 1.0, 0.07, 0.03, 0.34, F1, EMB)
mesh_of("W8_GatePost_Mesh", b, r)

# ---- Hanging gear and pipe (hang under the island: base at z=0, grows +z)
r = root8("W8_HangGear")
def b(a):
    rnd = random.Random(4)
    for k in range(5):
        box(a, 0, 0, 0.1 + k * 0.17, 0.06 if k % 2 else 0.04, 0.04 if k % 2 else 0.06, 0.1, I3 if k % 2 else I2)
    wheel(a, 0.7, 0.18, 7, 0.4, 4, I2, B1, B1, GOLD, M=RX90, off=(0, 0, 1.55), hub=(F1, F2), hub_r=0.15, hub_len=0.3)
mesh_of("W8_HangGear_Mesh", b, r)

r = root8("W8_HangPipe")
def b(a):
    cyl(a, 0.3, 0.0, 1.5, C1, C2, seg=7, r1=0.22)
    for z in (0.3, 0.9, 1.35):
        cyl(a, 0.34 - z * 0.05, z, z + 0.1, B1, B2, seg=7, mi=GOLD)
    cyl(a, 0.22, 1.5, 1.62, F1, F2, seg=7, mi=EMB)
    glow(a, 0.13, (0, 0, 1.72), F2)
mesh_of("W8_HangPipe_Mesh", b, r)

# =====================================================================================
#  MONSTERS
# =====================================================================================
# ---------------------------------------------------------------- Drone: a hovering brass-and-iron eye
dr = root8("W8_Drone")
DRB = (0, 0, 1.4)
def b_drone(a):
    dome(a, 0.36, (0, 0, 1.4), I1, I2, IRON, seg=8, steps=6, squash=0.78)
    cyl(a, 0.4, 1.35, 1.46, B1, B2, seg=8, mi=GOLD)
    cyl(a, 0.07, 0, 0.35, I2, I3, seg=6, off=(0, -0.22, 1.18), M=RX90)
    glow(a, 0.07, (0, -0.6, 1.18), F1)
    for sx in (-1, 1):
        box(a, sx * 0.4, 0.0, 1.5, 0.28, 0.05, 0.04, I2, 0, M=RZ(sx * 0.15))
    cyl(a, 0.025, 1.68, 2.0, I3, I3, seg=4, off=(0.12, 0.1, 0))
    glow(a, 0.06, (0.12, 0.1, 2.02), F1)
    # tail fin
    box(a, 0, 0.42, 1.5, 0.03, 0.14, 0.2, I2, 0, M=Matrix.Rotation(-0.25, 3, 'X'))
db = part("Body", b_drone, DRB, dr, (0, 0, 0))
def b_eye(a):
    cyl(a, 0.2, 0, 0.07, B1, B2, seg=8, off=(0, -0.3, 1.43), M=RX90, mi=GOLD)
    glow(a, 0.15, (0, -0.4, 1.43), F1, mi=EYE, steps=5, seg=8)
    glow(a, 0.07, (0, -0.52, 1.43), F2, mi=EYE, steps=4, seg=6)
part("Eye", b_eye, (0, -0.4, 1.43), db, DRB)
for nm, sx in (("RotorL", 1), ("RotorR", -1)):
    pv = (sx * 0.66, 0.0, 1.62)
    def b(a, sx=sx):
        cyl(a, 0.06, 1.55, 1.7, I2, I3, seg=6, off=(sx * 0.66, 0, 0))
        for k in range(3):
            ang = k * 2 * math.pi / 3
            box(a, sx * 0.66 + math.cos(ang) * 0.27, math.sin(ang) * 0.27, 1.63, 0.27, 0.055, 0.012, B1 if k else F1, GOLD if k else EMB, M=RZ(ang))
    part(nm, b, pv, dr, (0, 0, 0))

# ---------------------------------------------------------------- Rolling Cog: a spoked saw-wheel
cg = root8("W8_RollCog")
CGB = (0, 0, 0.8)
def b_cog(a):
    wheel(a, 0.8, 0.46, 9, 0.5, 4, I1, B1, I3, IRON, M=RY90, off=(0, 0, 0.8), hub=(F0, F1), hub_r=0.2, hub_len=0.62)
    # glowing rim studs between the teeth faces
    # eye in the hub
    for sx in (-1, 1):
        cyl(a, 0.13, 0.0, 0.05, F2, F2, seg=6, off=(sx * 0.35, 0, 0.8), M=RY90, mi=EYE)
part("Body", b_cog, CGB, cg, (0, 0, 0))

# ---------------------------------------------------------------- Turret: rooted mortar on a base
tu = root8("W8_Turret")
def b_tbase(a):
    cyl(a, 0.8, 0.0, 0.3, I1, I2, seg=8, phase=0.2)
    cyl(a, 0.86, 0.26, 0.36, B1, B2, seg=8, mi=GOLD, phase=0.2)
    cyl(a, 0.52, 0.36, 0.95, I1, I3, seg=8, r1=0.46, phase=0.2)
    for k in range(4):
        ang = k * math.pi / 2 + 0.4
        box(a, math.cos(ang) * 0.55, math.sin(ang) * 0.55, 0.62, 0.05, 0.14, 0.18, F1, EMB, M=RZ(ang))
    for k in range(4):
        ang = k * math.pi / 2 + math.pi / 4
        box(a, math.cos(ang) * 0.82, math.sin(ang) * 0.82, 0.18, 0.12, 0.12, 0.2, I3, 0, M=RZ(ang))
tub = part("Body", b_tbase, (0, 0, 0.5), tu, (0, 0, 0))
TUH = (0, 0, 1.05)
def b_thead(a):
    cyl(a, 0.56, 0.95, 1.25, I2, I3, seg=8, phase=0.2)
    cyl(a, 0.6, 1.2, 1.3, B1, B2, seg=8, mi=GOLD, phase=0.2)
    dome(a, 0.5, (0, 0, 1.3), I2, I3, IRON, seg=8, steps=4, squash=0.55)
    glow(a, 0.13, (0, -0.52, 1.1), F1, mi=EYE, steps=4, seg=8)
    glow(a, 0.06, (0, -0.63, 1.1), F2, mi=EYE, steps=3, seg=6)
    for sx in (-1, 1):
        box(a, sx * 0.4, -0.1, 1.55, 0.05, 0.2, 0.2, B1, GOLD)
th = part("Head", b_thead, TUH, tu, (0, 0, 0))
TUBP = (0, 0.1, 1.5)
def b_barrel(a):
    cyl(a, 0.26, 1.5, 2.55, I1, I3, seg=8, r1=0.3)
    cyl(a, 0.36, 2.35, 2.55, B1, B2, seg=8, mi=GOLD)
    cyl(a, 0.3, 2.55, 2.62, F1, F2, seg=8, mi=EMB, r1=0.2)
    cyl(a, 0.32, 1.8, 1.9, B1, B2, seg=8, mi=GOLD)
    for sx in (-1, 1):
        cyl(a, 0.12, -0.12, 0.12, I3, I3, seg=6, off=(sx * 0.3, 0.1, 1.5), M=RY90)
part("Barrel", b_barrel, TUBP, th, TUH)

# ---------------------------------------------------------------- Steam Golem: a walking boiler
go = root8("W8_Golem")
GOB = (0, 0, 1.25)
def b_gobody(a):
    cyl(a, 0.78, 1.15, 2.55, C1, C2, seg=8, sx=1.2, sy=0.95, phase=0.15)
    for z in (1.35, 1.95, 2.45):
        cyl(a, 0.82, z, z + 0.12, I2, I3, seg=8, sx=1.2, sy=0.95, phase=0.15)
    dome(a, 0.75, (0, 0, 2.55), C1, C2, IRON, seg=8, steps=4, squash=0.35, sx=1.2, sy=0.95)
    # furnace grate chest
    box(a, 0, -0.75, 1.95, 0.4, 0.08, 0.38, I0)
    box(a, 0, -0.8, 1.95, 0.32, 0.04, 0.3, F1, EMB)
    box(a, 0, -0.82, 1.95, 0.2, 0.03, 0.18, F2, EMB)
    for k in range(4):
        box(a, -0.27 + k * 0.18, -0.85, 1.95, 0.03, 0.03, 0.33, I1)
    # waist plate and shoulder vents
    cyl(a, 0.62, 1.1, 1.3, I1, I2, seg=8)
    for sx in (-1, 1):
        cyl(a, 0.15, 2.5, 3.1, I2, I3, seg=6, off=(sx * 0.7, 0.12, 0))
        cyl(a, 0.22, 3.1, 3.2, B1, B2, seg=6, off=(sx * 0.7, 0.12, 0), mi=GOLD)
        cyl(a, 0.14, 3.2, 3.24, F1, F2, seg=6, off=(sx * 0.7, 0.12, 0), mi=EMB)
    cyl(a, 0.26, 1.5, 2.9, I2, I3, seg=7, off=(0, 0.78, 0), sx=1.0)
    cyl(a, 0.32, 2.9, 3.0, B1, B2, seg=7, off=(0, 0.78, 0), mi=GOLD)
    glow(a, 0.17, (0, 0.78, 3.05), F1)
gob = part("Body", b_gobody, GOB, go, (0, 0, 0))
GOH = (0, -0.1, 2.9)
def b_gohead(a):
    dome(a, 0.34, (0, -0.05, 3.0), I1, I3, IRON, seg=8, steps=4, squash=0.8)
    box(a, 0, -0.34, 3.02, 0.2, 0.03, 0.045, F2, EYE)
    box(a, 0, -0.3, 2.88, 0.26, 0.06, 0.05, B1, GOLD)
part("Head", b_gohead, GOH, go, (0, 0, 0))
for nm, sx in (("ArmL", 1), ("ArmR", -1)):
    sh = (sx * 1.0, 0.0, 2.4)
    def b(a, sx=sx):
        cyl(a, 0.24, 1.75, 2.45, I1, I3, seg=7, off=(sx * 1.0, 0, 0))
        dome(a, 0.3, (sx * 1.0, 0, 2.45), C1, C2, IRON, seg=7, steps=4, squash=0.8)
        cyl(a, 0.09, 1.7, 2.35, B1, B2, seg=5, off=(sx * 1.2, -0.12, 0), mi=GOLD)
        cyl(a, 0.3, 0.95, 1.75, C1, C2, seg=7, off=(sx * 1.0, 0, 0), r1=0.34)
        cyl(a, 0.36, 1.05, 1.15, B1, B2, seg=7, off=(sx * 1.0, 0, 0), mi=GOLD)
        box(a, sx * 1.0, 0, 0.82, 0.4, 0.4, 0.3, I1)
        box(a, sx * 1.0, -0.2, 0.82, 0.3, 0.12, 0.22, I3)
        glow(a, 0.06, (sx * 1.0, -0.46, 1.35), F1)
    part(nm, b, sh, go, (0, 0, 0))
for nm, sx in (("LegL", 1), ("LegR", -1)):
    hp = (sx * 0.48, 0.0, 1.2)
    def b(a, sx=sx):
        box(a, sx * 0.48, 0, 0.78, 0.28, 0.28, 0.42, I1)
        cyl(a, 0.07, 0.5, 1.2, B1, B2, seg=5, off=(sx * 0.48, -0.32, 0), mi=GOLD)
        box(a, sx * 0.48, -0.08, 0.14, 0.36, 0.5, 0.14, I2)
        box(a, sx * 0.48, -0.5, 0.12, 0.32, 0.06, 0.1, B1, GOLD)
    part(nm, b, hp, go, (0, 0, 0))

# =====================================================================================
#  BOSSES
# =====================================================================================
# ---------------------------------------------------------------- THE ENGINE: a walking furnace locomotive
en = root8("W8_Engine")
ENB = (0, 0, 2.2)
BOILER_C = (0, 0, 2.2)
def b_enbody(a):
    # boiler along y: z_cyl 1.5 is the front (-y)
    cyl(a, 1.2, -1.9, 1.5, I1, C1, seg=8, off=BOILER_C, M=RX90, phase=0.15)
    for zc in (-1.1, -0.1, 0.9):
        cyl(a, 1.28, zc, zc + 0.16, B1, B2, seg=8, off=BOILER_C, M=RX90, mi=GOLD, phase=0.15)
    cyl(a, 1.3, 1.45, 1.7, I2, I3, seg=8, off=BOILER_C, M=RX90, phase=0.15)
    # furnace mouth
    cyl(a, 0.78, 1.66, 1.74, F0, F1, seg=8, off=BOILER_C, M=RX90, mi=EMB, phase=0.15)
    cyl(a, 0.5, 1.72, 1.78, F1, F2, seg=8, off=BOILER_C, M=RX90, mi=EMB, phase=0.15)
    for k in range(5):
        box(a, -0.5 + k * 0.25, -1.8, 2.2, 0.045, 0.06, 0.8, I0)
    box(a, 0, -1.82, 1.5, 0.95, 0.08, 0.07, I1)
    # headlamps
    for sx in (-1, 1):
        glow(a, 0.2, (sx * 0.78, -1.5, 3.15), F2, mi=EYE, steps=4, seg=6)
        cyl(a, 0.27, 0, 0.08, B1, B2, seg=8, off=(sx * 0.78, -1.33, 3.15), M=RX90, mi=GOLD)
    # plough
    box(a, 0, -2.0, 0.85, 1.25, 0.2, 0.42, I2, 0, M=Matrix.Rotation(-0.35, 3, 'X'))
    box(a, 0, -2.1, 0.55, 1.1, 0.1, 0.1, B1, GOLD)
    # cab and rear
    box(a, 0, 1.45, 3.05, 0.95, 0.75, 0.62, I1)
    box(a, 0, 1.45, 3.7, 1.05, 0.85, 0.07, I3)
    box(a, 0, 0.68, 3.05, 0.35, 0.03, 0.3, F1, EYE)
    # side pipes
    for sx in (-1, 1):
        pipe(a, [(sx * 1.1, -0.9, 2.9), (sx * 1.5, -0.4, 2.8), (sx * 1.5, 0.6, 2.6), (sx * 1.15, 1.1, 2.9)], 0.13, C1, C2, seg=6)
enbody = part("Body", b_enbody, ENB, en, (0, 0, 0))
ENS = (0, -0.5, 3.3)
def b_enstack(a):
    cyl(a, 0.4, 3.2, 4.8, I1, I3, seg=8, r1=0.3, off=(0, -0.5, 0))
    cyl(a, 0.38, 3.2, 3.5, B1, B2, seg=8, off=(0, -0.5, 0), mi=GOLD)
    cyl(a, 0.52, 4.6, 4.88, B1, B2, seg=8, off=(0, -0.5, 0), mi=GOLD, r1=0.58)
    cyl(a, 0.4, 4.86, 4.92, F0, F1, seg=8, off=(0, -0.5, 0), mi=EMB)
part("Stack", b_enstack, ENS, en, (0, 0, 0))
for nm, sx in (("PistonL", 1), ("PistonR", -1)):
    pv = (sx * 1.65, -0.95, 3.2)
    def b(a, sx=sx):
        X, Y = sx * 1.65, -0.95
        cyl(a, 0.34, 2.2, 3.3, I1, I3, seg=8, off=(X, Y, 0))
        cyl(a, 0.4, 3.2, 3.4, B1, B2, seg=8, off=(X, Y, 0), mi=GOLD)
        cyl(a, 0.14, 1.0, 2.25, B1, B2, seg=6, off=(X, Y, 0), mi=GOLD)
        cyl(a, 0.5, 0.62, 1.0, I2, I3, seg=8, off=(X, Y, 0))
        cyl(a, 0.54, 0.62, 0.72, B1, B2, seg=8, off=(X, Y, 0), mi=GOLD)
        cyl(a, 0.36, 2.28, 2.36, F1, F2, seg=8, off=(X, Y, 0), mi=EMB)
    part(nm, b, pv, en, (0, 0, 0))
for nm, sx in (("LegL", 1), ("LegR", -1)):
    hp = (sx * 1.0, 0.5, 1.5)
    def b(a, sx=sx):
        X, Y = sx * 1.0, 0.5
        cyl(a, 0.42, 0.3, 1.5, I1, I2, seg=8, off=(X, Y, 0), r1=0.36)
        cyl(a, 0.46, 0.9, 1.0, B1, B2, seg=8, off=(X, Y, 0), mi=GOLD)
        box(a, X, Y - 0.15, 0.16, 0.6, 0.78, 0.16, I2)
        box(a, X, Y - 0.85, 0.12, 0.5, 0.08, 0.1, B1, GOLD)
    part(nm, b, hp, en, (0, 0, 0))
for nm, sx in (("GearL", 1), ("GearR", -1)):
    gp = (sx * 1.34, 1.0, 2.5)
    def b(a, sx=sx):
        wheel(a, 0.95, 0.22, 8, 0.6, 4, I2, B1, B1, GOLD, M=RY90, off=(sx * 1.4, 1.0, 2.5), hub=(F1, F2), hub_r=0.2, hub_len=0.4)
    part(nm, b, (sx * 1.4, 1.0, 2.5), en, (0, 0, 0))

# ---------------------------------------------------------------- THE CLOCKWORK TITAN: a giant clockwork knight
ti = root8("W8_Titan")
TIB = (0, 0, 2.6)
def b_tibody(a):
    cyl(a, 0.9, 2.5, 3.95, B0, B1, seg=8, sx=1.3, sy=0.85, phase=0.15, r1=0.98)
    cyl(a, 1.0, 3.7, 3.95, B1, B2, seg=8, sx=1.3, sy=0.85, phase=0.15, mi=GOLD)
    cyl(a, 0.62, 1.9, 2.55, I1, I2, seg=8)
    for z in (2.0, 2.3):
        cyl(a, 0.66, z, z + 0.1, B1, B2, seg=8, mi=GOLD)
    box(a, 0, 0, 1.85, 0.95, 0.5, 0.15, I2)
    # clock face on the chest
    cyl(a, 0.62, 0.0, 0.1, F0, F1, seg=10, off=(0, -0.66, 3.2), M=RX90, mi=EMB)
    cyl(a, 0.54, 0.08, 0.16, B1, B2, seg=10, off=(0, -0.66, 3.2), M=RX90, mi=GOLD)
    for k in range(0, 12, 3):
        ang = k * math.pi / 6
        big = 1.5
        box(a, math.sin(ang) * 0.44, -0.84, 3.2 + math.cos(ang) * 0.44, 0.025 * big, 0.02, 0.06 * big, I0, 0, M=Matrix.Rotation(-ang, 3, 'Y'))
    glow(a, 0.07, (0, -0.86, 3.2), F2, mi=EYE, steps=3, seg=6)
    # pauldrons
    for sx in (-1, 1):
        dome(a, 0.6, (sx * 1.18, 0, 3.78), B0, B2, GOLD, seg=8, steps=5, squash=0.7)
        gear(a, 0.4, 0.1, 7, I2, B1, GOLD, off=(sx * 1.18, 0, 4.25))
        cyl(a, 0.1, 4.2, 4.34, F1, F2, seg=5, off=(sx * 1.18, 0, 0), mi=EMB)
tib = part("Body", b_tibody, TIB, ti, (0, 0, 0))
TIG = (0, 0.85, 3.3)
def b_tigear(a):
    wheel(a, 1.25, 0.22, 9, 0.8, 5, I2, B1, B1, GOLD, M=RX90, off=(0, 0.85, 3.3), hub=(F1, F2), hub_r=0.28, hub_len=0.42)
    cyl(a, 0.2, 0, 0.5, I2, I3, seg=6, off=(0, 0.62, 3.3), M=RX90)
part("Gear", b_tigear, TIG, tib, TIB)
# the clock hands on the chest
def b_hand(L, w, col, y):
    def b(a):
        box(a, 0, y, 3.2 + L / 2, w, 0.025, L / 2, col, EMB)
        glow(a, w * 1.4, (0, y, 3.2), F2, mi=EYE, steps=3, seg=6)
    return b
part("HandA", b_hand(0.42, 0.035, F1, -0.88), (0, -0.88, 3.2), tib, TIB)
part("HandB", b_hand(0.28, 0.045, F2, -0.9), (0, -0.9, 3.2), tib, TIB)
TIH = (0, -0.05, 4.4)
def b_tihead(a):
    dome(a, 0.46, (0, -0.05, 4.65), B0, B1, GOLD, seg=8, steps=6, squash=1.0)
    cyl(a, 0.46, 4.3, 4.7, I1, I2, seg=8, off=(0, -0.05, 0), r1=0.42)
    box(a, 0, -0.5, 4.62, 0.34, 0.04, 0.06, F2, EYE)
    box(a, 0, -0.48, 4.5, 0.18, 0.04, 0.03, F1, EYE)
    cyl(a, 0.46, 0.0, 0.1, B1, B2, seg=8, off=(0, -0.05, 4.3), mi=GOLD)
    # plume of brass spikes
    for k in range(5):
        v, f, c = crystal(0.7 - abs(k - 2) * 0.1, 0.075, B0, B2, seg=4)
        a.add(v, f, c, GOLD, M=rot_to((0, 0.55 + 0.12 * k - 0.15, 1)) @ Matrix.Identity(3), off=(-0.3 + k * 0.15, 0.1 + abs(k - 2) * 0.05, 5.05))
part("Head", b_tihead, TIH, ti, (0, 0, 0))
for nm, sx in (("ArmL", 1), ("ArmR", -1)):
    sh = (sx * 1.45, 0.0, 3.6)
    def b(a, sx=sx):
        X = sx * 1.45
        cyl(a, 0.32, 2.75, 3.6, I1, I3, seg=8, off=(X, 0, 0))
        dome(a, 0.4, (X, 0, 2.75), B0, B1, GOLD, seg=8, steps=4)
        cyl(a, 0.4, 1.75, 2.75, B0, B1, seg=8, off=(X, 0, 0), mi=GOLD, r1=0.46)
        cyl(a, 0.5, 1.7, 1.85, B1, B2, seg=8, off=(X, 0, 0), mi=GOLD)
        box(a, X, 0, 1.2, 0.5, 0.5, 0.35, I1)
        box(a, X, -0.25, 1.2, 0.42, 0.14, 0.28, I3)
        box(a, X, 0, 0.92, 0.45, 0.45, 0.06, B1, GOLD)
        glow(a, 0.09, (X, -0.5, 2.2), F1)
    part(nm, b, sh, ti, (0, 0, 0))
for nm, sx in (("LegL", 1), ("LegR", -1)):
    hp = (sx * 0.62, 0.0, 2.2)
    def b(a, sx=sx):
        X = sx * 0.62
        cyl(a, 0.34, 1.2, 2.2, I1, I2, seg=8, off=(X, 0, 0), r1=0.38)
        dome(a, 0.4, (X, -0.05, 1.2), B0, B1, GOLD, seg=8, steps=4)
        cyl(a, 0.34, 0.3, 1.2, B0, B1, seg=8, off=(X, 0, 0), mi=GOLD, r1=0.3)
        box(a, X, -0.12, 0.17, 0.5, 0.68, 0.17, I2)
        box(a, X, -0.78, 0.14, 0.42, 0.08, 0.12, B1, GOLD)
        glow(a, 0.07, (X, -0.36, 0.95), F1)
    part(nm, b, hp, ti, (0, 0, 0))

# =====================================================================================
#  EXPORT
# =====================================================================================
size = export(C8, "w8.glb")
tris = sum(len(o.data.polygons) for o in C8.all_objects if o.type == 'MESH')
print({"size": size, "faces": tris, "roots": [o.name for o in C8.objects if o.parent is None]})
