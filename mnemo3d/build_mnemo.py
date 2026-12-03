"""Mnémo 3D — model, rig, animation clips, GLB export. Fully procedural and reproducible.

  blender -b --factory-startup -P build_mnemo.py -- [--out DIR] [--render]

Writes DIR/mnemo.blend and DIR/mnemo.glb (Draco). With --render, also renders validation
previews (stills + one clip per animation) into DIR/previews/.

Conventions (Blender space: Z up, character faces -Y; glTF export turns it into Y up, facing +Z):
  bones  root > float > {body > core, look > head > {eye_*, eyeArc_*, mouth, feather}, hand_L, hand_R}
  `look` is never animated: the runtime adds pointer tracking there.
  Export: ONE mesh (MnemoBody) skinned to the bones, one material, UV = (zone, extra) — see merge_parts().
  The runtime toon shader colours each zone, waves the cape (extra = cape weight), draws the progress arc
  (extra = ring angle 0..1 clockwise from top) and lights core / ring / circuit / eyes from memoryProgress.
"""
import math
import sys
from pathlib import Path

import bmesh
import bpy
from mathutils import Matrix, Quaternion, Vector

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = Path(argv[argv.index('--out') + 1]) if '--out' in argv else Path(__file__).resolve().parent
RENDER = '--render' in argv
OUT.mkdir(parents=True, exist_ok=True)
FPS = 30

# ---------------------------------------------------------------- scene reset
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.fps = FPS
col = scene.collection


def srgb(h: str, a: float = 1.0):
    h = h.lstrip('#')
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    lin = [x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c]
    return (*lin, a)


def material(name, color, rough=0.7, metal=0.0, emit=None, strength=0.0, double=False):
    m = bpy.data.materials.new(name)
    try:
        m.use_nodes = True
    except Exception:
        pass
    b = m.node_tree.nodes.get('Principled BSDF')
    b.inputs['Base Color'].default_value = srgb(color)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    if emit:
        b.inputs['Emission Color'].default_value = srgb(emit)
        b.inputs['Emission Strength'].default_value = strength
    m.use_backface_culling = not double
    return m


MAT = {
    'cloak': material('M_Cloak', '#1f2a40', 0.85),
    'inner': material('M_Inner', '#0a0f1c', 0.95),
    'mask': material('M_Mask', '#dedfe3', 0.5),
    'gold': material('M_Gold', '#d9a63e', 0.35, 0.9, '#d9a63e', 0.35),
    'eyeDark': material('M_EyeDeep', '#0b3442', 0.3, 0, '#0d6f86', 1.2),
    'eye': material('M_Eye', '#5ff0ff', 0.2, 0, '#46e6ff', 4.0),
    'white': material('M_Glint', '#ffffff', 0.2, 0, '#ffffff', 3.0),
    'mouth': material('M_Mouth', '#2a1622', 0.6),
    'dark': material('M_Dark', '#151a26', 0.75),
    'core': material('M_Core', '#c9fbff', 0.2, 0, '#7ff3ff', 6.0),
    'ring': material('M_Ring', '#7fe7ff', 0.3, 0, '#46e6ff', 4.0),
    'track': material('M_RingTrack', '#1d4c5a', 0.5, 0, '#1fa7c4', 0.6),
    'orbit': material('M_Orbit', '#bff6ff', 0.3, 0, '#7fe7ff', 3.0),
    'circuit': material('M_Circuit', '#6fe9ff', 0.3, 0, '#46e6ff', 3.0),
    'feather': material('M_Feather', '#d9dbe2', 0.6, 0, None, 0, double=True),
    'filament': material('M_Filament', '#cffaff', 0.3, 0, '#7ff3ff', 5.0),
    'eyeArc': material('M_EyeArc', '#16bfe0', 0.3, 0, '#14b4dc', 2.0),   # closed / happy eyes, drawn on the white mask
}


def mesh_obj(name, bm, mats, smooth=True):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    for m in (mats if isinstance(mats, list) else [mats]):
        me.materials.append(m)
    if smooth:
        for p in me.polygons:
            p.use_smooth = True
    ob = bpy.data.objects.new(name, me)
    col.objects.link(ob)
    return ob


def ellipsoid(name, center, radii, mat, segs=20, rings=10, rot=None):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=segs, v_segments=rings, radius=1.0)
    M = Matrix.Translation(Vector(center)) @ (rot.to_matrix().to_4x4() if rot else Matrix()) @ Matrix.Diagonal((*radii, 1))
    bmesh.ops.transform(bm, matrix=M, verts=bm.verts)
    return mesh_obj(name, bm, mat)


def tube(name, pts, radius, mat, res=4):
    cu = bpy.data.curves.new(name + '_c', 'CURVE')
    cu.dimensions = '3D'
    cu.bevel_depth = radius
    cu.bevel_resolution = 1
    cu.use_fill_caps = True
    sp = cu.splines.new('POLY')
    sp.points.add(len(pts) - 1)
    for p, c in zip(sp.points, pts):
        p.co = (*c, 1)
    tmp = bpy.data.objects.new(name + '_tmp', cu)
    col.objects.link(tmp)
    bpy.context.view_layer.update()
    me = bpy.data.meshes.new_from_object(tmp.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    bpy.data.objects.remove(tmp)
    bpy.data.curves.remove(cu)
    me.name = name
    me.materials.clear()
    me.materials.append(mat)
    for p in me.polygons:
        p.use_smooth = True
    ob = bpy.data.objects.new(name, me)
    col.objects.link(ob)
    return ob


# ---------------------------------------------------------------- body (bell cloak)
PROFILE = [(0.10, 0.31), (0.13, 0.305), (0.20, 0.28), (0.28, 0.245), (0.36, 0.21), (0.44, 0.175), (0.50, 0.155), (0.56, 0.14)]


def cloak_r(z):
    for (z0, r0), (z1, r1) in zip(PROFILE, PROFILE[1:]):
        if z0 <= z <= z1:
            return r0 + (r1 - r0) * (z - z0) / (z1 - z0)
    return PROFILE[0][1] if z < PROFILE[0][0] else PROFILE[-1][1]


def make_cloak():
    segs = 28
    bm = bmesh.new()
    rings = []
    for k, (z, r) in enumerate(PROFILE):
        ring = []
        for i in range(segs):
            a = 2 * math.pi * i / segs
            rr = r * (1 + (0.035 * math.sin(5 * a + 0.4) if k == 0 else 0))   # soft scallops at the hem
            zz = z + (0.012 * math.cos(5 * a + 0.4) if k == 0 else 0)
            ring.append(bm.verts.new((rr * math.sin(a), -rr * math.cos(a), zz)))
        rings.append(ring)
    for r0, r1 in zip(rings, rings[1:]):
        for i in range(segs):
            bm.faces.new((r0[i], r0[(i + 1) % segs], r1[(i + 1) % segs], r1[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    ob = mesh_obj('Cloak', bm, [MAT['cloak'], MAT['inner']])
    so = ob.modifiers.new('thick', 'SOLIDIFY')
    so.thickness = 0.014
    so.offset = -1
    so.material_offset = 1
    return ob


def make_capelet():
    segs = 28
    prof = [(0.40, 0.232), (0.43, 0.236), (0.49, 0.215), (0.55, 0.185), (0.6, 0.16)]
    bm = bmesh.new()
    rings = []
    for k, (z, r) in enumerate(prof):
        ring = []
        for i in range(segs):
            a = 2 * math.pi * i / segs
            rr = r * (1 + (0.04 * math.sin(4 * a + 1.2) if k == 0 else 0))
            zz = z + (0.01 * math.cos(4 * a + 1.2) if k == 0 else 0)
            ring.append(bm.verts.new((rr * 1.05 * math.sin(a), -rr * math.cos(a), zz)))
        rings.append(ring)
    for r0, r1 in zip(rings, rings[1:]):
        for i in range(segs):
            bm.faces.new((r0[i], r0[(i + 1) % segs], r1[(i + 1) % segs], r1[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    ob = mesh_obj('Capelet', bm, [MAT['cloak'], MAT['inner']])
    so = ob.modifiers.new('thick', 'SOLIDIFY')
    so.thickness = 0.012
    so.offset = -1
    so.material_offset = 1
    return ob


def make_circuit():
    """Stepped circuit line hugging the front of the cloak near the hem."""
    knots = [(-112, 0.165), (-72, 0.165), (-66, 0.205), (-24, 0.205), (-18, 0.165), (18, 0.165),
             (25, 0.215), (62, 0.215), (68, 0.165), (112, 0.165)]
    pts = []
    for (a0, z0), (a1, z1) in zip(knots, knots[1:]):
        n = max(2, int(abs(a1 - a0) / 4))
        for s in range(n):
            t = s / n
            a = math.radians(a0 + (a1 - a0) * t)
            z = z0 + (z1 - z0) * t
            r = cloak_r(z) + 0.004
            pts.append((r * math.sin(a), -r * math.cos(a), z))
    a = math.radians(knots[-1][0])
    r = cloak_r(knots[-1][1]) + 0.004
    pts.append((r * math.sin(a), -r * math.cos(a), knots[-1][1]))
    return tube('Circuit', pts, 0.0042, MAT['circuit'])


CORE = Vector((0.0, -(cloak_r(0.33) + 0.006), 0.33))
CORE_TILT = math.atan(0.42)   # follows the bell slope


def make_ring(name, R, r, mat, N=64, M=6):
    """Torus in the XZ plane facing -Y. UV.u = angle fraction, clockwise from 12 o'clock (front view)."""
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new('UVMap')
    grid = []
    for i in range(N + 1):
        a = 2 * math.pi * i / N
        rad = Vector((math.sin(a), 0, math.cos(a)))
        row = []
        for j in range(M):
            b = 2 * math.pi * j / M
            row.append(bm.verts.new(rad * R + (rad * math.cos(b) + Vector((0, 1, 0)) * math.sin(b)) * r))
        grid.append(row)
    for i in range(N):
        for j in range(M):
            f = bm.faces.new((grid[i][j], grid[i + 1][j], grid[i + 1][(j + 1) % M], grid[i][(j + 1) % M]))
            for lp, (ii, jj) in zip(f.loops, ((i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1))):
                lp[uv].uv = (ii / N, jj / M)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0)   # keeps seam (UVs differ per loop)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    M4 = Matrix.Translation(CORE) @ Matrix.Rotation(-CORE_TILT, 4, 'X')
    bmesh.ops.transform(bm, matrix=M4, verts=bm.verts)
    return mesh_obj(name, bm, mat)


def make_core():
    tilt = Quaternion((1, 0, 0), -CORE_TILT)
    orb = ellipsoid('CoreOrb', CORE + Vector((0, -0.004, 0)), (0.026, 0.02, 0.026), MAT['core'], 16, 8, tilt)
    track = make_ring('RingTrack', 0.052, 0.0045, MAT['track'], 48, 5)
    prog = make_ring('RingProgress', 0.052, 0.0062, MAT['ring'], 64, 6)
    prog.location.y -= 0.002
    # little orbit ellipse around the orb (as on the sheet)
    pts = []
    for i in range(41):
        a = 2 * math.pi * i / 40
        p = Vector((0.042 * math.cos(a), 0.0, 0.013 * math.sin(a)))
        p.rotate(Quaternion((0, 1, 0), math.radians(-18)))
        p.rotate(tilt)
        pts.append(tuple(CORE + Vector((0, -0.006, 0)) + p))
    orbit = tube('Orbit', pts, 0.0022, MAT['orbit'])
    return [orb, track, prog, orbit]


# ---------------------------------------------------------------- head
HEAD_C = Vector((0, 0.01, 0.745))
MASK_C = Vector((0, -0.075, 0.715))
MASK_R = (0.195, 0.16, 0.205)


def mask_front(x, z):
    a, b, c = MASK_R
    q = 1 - (x / a) ** 2 - ((z - MASK_C.z) / c) ** 2
    return MASK_C.y - b * math.sqrt(max(q, 0.0))


def mask_normal(x, z):
    a, b, c = MASK_R
    y = mask_front(x, z)
    return Vector((x / a ** 2, (y - MASK_C.y) / b ** 2, (z - MASK_C.z) / c ** 2)).normalized()


def make_hood():
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=40, v_segments=20, radius=0.275)
    for v in bm.verts:
        v.co.z *= 1.03
        if v.co.z > 0.16 and v.co.y > -0.05:        # soft peak towards the back
            k = (v.co.z - 0.16) / 0.13
            v.co.y += 0.03 * k
            v.co.z += 0.02 * k
        v.co += HEAD_C
    kill = [f for f in bm.faces
            if (c := f.calc_center_median()).y < -0.02 and (c.x / 0.205) ** 2 + ((c.z - 0.705) / 0.215) ** 2 < 1]
    bmesh.ops.delete(bm, geom=kill, context='FACES')
    OX, OZ, OC = 0.212, 0.222, 0.705
    for v in [v for v in bm.verts if v.is_boundary]:
        k = math.hypot(v.co.x / OX, (v.co.z - OC) / OZ)
        x, z = v.co.x / k, OC + (v.co.z - OC) / k
        dz = (z - HEAD_C.z) / 1.03
        v.co = Vector((x, HEAD_C.y - math.sqrt(max(0.275 ** 2 - x * x - dz * dz, 1e-6)), z))
    ob = mesh_obj('Hood', bm, [MAT['cloak'], MAT['inner']])
    so = ob.modifiers.new('thick', 'SOLIDIFY')
    so.thickness = 0.022
    so.offset = -1
    so.material_offset = 1
    so.material_offset_rim = 0
    return ob


def make_mask():
    return ellipsoid('Mask', MASK_C, MASK_R, MAT['mask'], 32, 16)


def make_cracks():
    paths = [
        [(0.02, 0.915), (0.045, 0.875), (0.025, 0.835), (0.055, 0.80), (0.035, 0.765)],
        [(0.045, 0.875), (0.09, 0.86), (0.125, 0.885)],
        [(0.055, 0.80), (0.10, 0.785), (0.14, 0.805), (0.165, 0.77)],
        [(-0.172, 0.665), (-0.13, 0.64), (-0.105, 0.605)],
    ]
    obs = []
    for k, p2 in enumerate(paths):
        pts = []
        for (x0, z0), (x1, z1) in zip(p2, p2[1:]):
            for s in range(4):
                t = s / 4
                x, z = x0 + (x1 - x0) * t, z0 + (z1 - z0) * t
                pts.append((x, mask_front(x, z) - 0.0015, z))
        x, z = p2[-1]
        pts.append((x, mask_front(x, z) - 0.0015, z))
        obs.append(tube(f'Crack{k}', pts, 0.0032, MAT['gold']))
    return obs


EYE_X, EYE_Z = 0.088, 0.69


def eye_frame(side):
    x = EYE_X * side
    s = Vector((x, mask_front(x, EYE_Z), EYE_Z))
    n = mask_normal(x, EYE_Z)
    q = (-n).to_track_quat('Y', 'Z')   # local +Y points into the mask, local Z up
    return s, n, q


def make_eye(side):
    s, n, q = eye_frame(side)
    tag = 'L' if side < 0 else 'R'
    outer = ellipsoid(f'Eye{tag}', s + n * -0.006, (0.054, 0.018, 0.064), MAT['eyeDark'], 20, 10, q)
    iris = ellipsoid(f'Iris{tag}', s + n * 0.006 + Vector((0, 0, -0.004)), (0.037, 0.01, 0.045), MAT['eye'], 16, 8, q)
    glint = ellipsoid(f'Glint{tag}', s + n * 0.014 + q @ Vector((-0.014, 0, 0.02)), (0.011, 0.005, 0.012), MAT['white'], 10, 6, q)
    pts = []
    for i in range(13):
        a = math.radians(25 + 130 * i / 12)
        pts.append(tuple(s + n * 0.006 + q @ Vector((0.04 * math.cos(a), 0, 0.036 * math.sin(a) - 0.015))))
    arc = tube(f'EyeArc{tag}', pts, 0.0062, MAT['eyeArc'])
    return [outer, iris, glint], [arc], s


def make_mouth():
    z = 0.585
    s = Vector((0, mask_front(0, z), z))
    n = mask_normal(0, z)
    q = (-n).to_track_quat('Y', 'Z')
    bm = bmesh.new()
    ring = []
    for i in range(13):
        a = math.pi + math.pi * i / 12          # lower half ellipse (D shape, flat top)
        ring.append(Vector((0.03 * math.cos(a), 0, 0.026 * math.sin(a))))
    front = [bm.verts.new(s + n * 0.004 + q @ p) for p in ring]
    back = [bm.verts.new(s - n * 0.006 + q @ p) for p in ring]
    bm.faces.new(front)
    bm.faces.new(list(reversed(back)))
    for i in range(len(ring)):
        j = (i + 1) % len(ring)
        bm.faces.new((front[i], back[i], back[j], front[j]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return mesh_obj('Mouth', bm, MAT['mouth'], smooth=False), s


FEATHER_BASE = Vector((0.0, 0.03, 0.99))


def feather_p(t):
    return Vector((0.24 * t ** 1.8, 0.03 + 0.02 * t, 0.99 + 0.21 * (1 - (1 - t) ** 1.7)))


def make_feather():
    bm = bmesh.new()
    rows = []
    N = 16
    for i in range(N + 1):
        t = 0.14 + 0.86 * i / N
        p = feather_p(t)
        d = (feather_p(min(t + 0.01, 1)) - feather_p(max(t - 0.01, 0))).normalized()
        perp = Vector((-d.z, 0, d.x))
        w = 0.052 * math.sin(math.pi * (t - 0.1) / 0.92) ** 0.75 * (1 - 0.25 * t)
        w = max(w, 0.002)
        rows.append((bm.verts.new(p + perp * w), bm.verts.new(p + Vector((0, -0.008, 0))),
                     bm.verts.new(p - perp * w * 0.78)))
    for a, b in zip(rows, rows[1:]):
        bm.faces.new((a[0], b[0], b[1], a[1]))
        bm.faces.new((a[1], b[1], b[2], a[2]))
    vane = mesh_obj('FeatherVane', bm, MAT['feather'])
    quill = tube('FeatherQuill', [tuple(feather_p(i / 20)) for i in range(21)], 0.0035, MAT['feather'])
    tip = feather_p(1.0)
    fil_pts = [tip, tip + Vector((0.035, 0, 0.006)), tip + Vector((0.07, 0, 0.004)),
               tip + Vector((0.1, 0, -0.008)), tip + Vector((0.118, 0, -0.022))]
    fil = tube('Filament', [tuple(p) for p in fil_pts], 0.0016, MAT['filament'])
    drop = ellipsoid('FilamentDrop', fil_pts[-1] + Vector((0.003, 0, -0.006)), (0.011, 0.011, 0.013), MAT['filament'], 12, 6)
    return [vane, quill, fil, drop]


# ---------------------------------------------------------------- hands, legs
HAND = {'L': Vector((-0.315, -0.03, 0.255)), 'R': Vector((0.315, -0.03, 0.255))}


def make_hand(tag):
    side = -1 if tag == 'L' else 1
    h = HAND[tag]
    mitt = ellipsoid(f'Mitt{tag}', h, (0.032, 0.026, 0.038), MAT['dark'], 14, 8)
    thumb = ellipsoid(f'Thumb{tag}', h + Vector((-side * 0.026, -0.012, 0.008)), (0.012, 0.011, 0.018), MAT['dark'], 10, 6,
                      Quaternion((0, 1, 0), side * 0.6))
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=False, segments=12, radius1=0.052, radius2=0.032, depth=0.08)
    M = Matrix.Translation(h + Vector((-side * 0.012, 0.0, 0.072))) @ Matrix.Rotation(side * 0.55, 4, 'Y')
    bmesh.ops.transform(bm, matrix=M, verts=bm.verts)
    cuff = mesh_obj(f'Cuff{tag}', bm, [MAT['cloak'], MAT['inner']])
    so = cuff.modifiers.new('thick', 'SOLIDIFY')
    so.thickness = 0.008
    so.material_offset = 1
    return [mitt, thumb, cuff]


def make_legs():
    return [ellipsoid(f'Leg{t}', (s * 0.07, 0.0, 0.07), (0.034, 0.034, 0.062), MAT['dark'], 12, 8) for t, s in (('L', -1), ('R', 1))]


# ---------------------------------------------------------------- armature
arm_data = bpy.data.armatures.new('MnemoRig')
arm = bpy.data.objects.new('Mnemo', arm_data)
col.objects.link(arm)
bpy.context.view_layer.objects.active = arm
arm.select_set(True)

eyeL_s = eye_frame(-1)[0]
eyeR_s = eye_frame(1)[0]
mouth_z = 0.585
BONES = [  # name, head, parent
    ('root', (0, 0, 0), None),
    ('float', (0, 0, 0.10), 'root'),
    ('body', (0, 0, 0.10), 'float'),
    ('core', tuple(CORE), 'body'),
    ('look', (0, 0, 0.50), 'float'),
    ('head', (0, 0, 0.50), 'look'),
    ('eye_L', tuple(eyeL_s), 'head'),
    ('eye_R', tuple(eyeR_s), 'head'),
    ('eyeArc_L', tuple(eyeL_s), 'head'),
    ('eyeArc_R', tuple(eyeR_s), 'head'),
    ('mouth', (0, mask_front(0, mouth_z), mouth_z), 'head'),
    ('feather', tuple(FEATHER_BASE), 'head'),
    ('hand_L', tuple(HAND['L']), 'float'),
    ('hand_R', tuple(HAND['R']), 'float'),
]
bpy.ops.object.mode_set(mode='EDIT')
for name, head, parent in BONES:
    eb = arm_data.edit_bones.new(name)
    eb.head = head
    eb.tail = (head[0], head[1], head[2] + 0.06)
    eb.roll = 0
    if parent:
        eb.parent = arm_data.edit_bones[parent]
        eb.use_connect = False
bpy.ops.object.mode_set(mode='OBJECT')
for pb in arm.pose.bones:
    pb.rotation_mode = 'XYZ'
arm_data.display_type = 'STICK'
bpy.context.view_layer.update()


def bind(obs, bone):
    for ob in obs:
        ob.parent = arm
        ob.parent_type = 'BONE'
        ob.parent_bone = bone
        bpy.context.view_layer.update()
        ob.matrix_world = Matrix()   # geometry is authored in world space


bind([make_cloak(), make_capelet(), make_circuit()], 'body')
bind(make_core(), 'core')
bind(make_legs(), 'float')
bind([make_hood(), make_mask(), *make_cracks()], 'head')
for side, tag in ((-1, 'L'), (1, 'R')):
    eyes, arcs, _ = make_eye(side)
    bind(eyes, f'eye_{tag}')
    bind(arcs, f'eyeArc_{tag}')
mouth_ob, _ = make_mouth()
bind([mouth_ob], 'mouth')
bind(make_feather(), 'feather')
bind(make_hand('L'), 'hand_L')
bind(make_hand('R'), 'hand_R')

# ---------------------------------------------------------------- animation clips
# Local bone axes (bones point +Z, roll 0): X = world X, Y = world up, Z = world -Y (forward).
#   loc[1] = up, loc[2] = towards the viewer;  rot[0] = nod (+ = chin down), rot[1] = turn (+ = to viewer's right),
#   rot[2] = roll around the forward axis.  scale[1] = height.
NAMES = [b[0] for b in BONES]
HIDDEN = (0.001, 0.001, 0.001)


def base():
    p = {n: {'loc': [0.0, 0.0, 0.0], 'rot': [0.0, 0.0, 0.0], 'scl': [1.0, 1.0, 1.0]} for n in NAMES}
    for n in ('eyeArc_L', 'eyeArc_R', 'mouth'):
        p[n]['scl'] = list(HIDDEN)
    return p


TAU = 2 * math.pi
sin, cos = math.sin, math.cos


def smooth(x):
    x = min(max(x, 0.0), 1.0)
    return x * x * (3 - 2 * x)


def blink(f, at, half=3.5):
    return 1 - 0.92 * max(0.0, 1 - abs(f - at) / half)


def idle(f, T=120):
    p = base()
    ph = TAU * f / T
    p['float']['loc'][1] = 0.018 * sin(ph)
    br = sin(2 * ph)
    p['body']['scl'] = [1 + 0.012 * br, 1 - 0.006 * br, 1 + 0.012 * br]
    p['head']['rot'] = [0.025 * sin(2 * ph + 0.5), 0.04 * sin(ph + 1.3), 0.035 * sin(ph + 0.6)]
    p['head']['loc'][1] = 0.004 * sin(2 * ph - 0.6)
    for tag, off in (('L', 1.0), ('R', 2.2)):
        p[f'hand_{tag}']['loc'] = [0.0, 0.014 * sin(ph + off), 0.004 * sin(2 * ph + off)]
        p[f'hand_{tag}']['rot'][2] = 0.08 * sin(ph + off) * (1 if tag == 'L' else -1)
    p['feather']['rot'][2] = -0.07 * sin(ph + 0.9)
    p['feather']['rot'][0] = 0.03 * sin(2 * ph + 0.2)
    p['core']['scl'] = [1 + 0.05 * sin(2 * ph)] * 3
    b = blink(f, 74)
    for t in ('L', 'R'):
        p[f'eye_{t}']['scl'][1] = b
    return p


def talk(f, T=60):
    p = idle(f * 2, 120)
    ph = TAU * f / T
    p['head']['rot'][0] += 0.05 * sin(2 * ph)
    p['head']['rot'][2] += 0.04 * sin(ph)
    o = abs(sin(3 * ph + 0.6 * sin(2 * ph)))
    p['mouth']['scl'] = [0.75 + 0.25 * o, 0.25 + 0.85 * o, 1.0]
    p['hand_R']['loc'] = [-0.02 + 0.01 * sin(2 * ph), 0.05 + 0.02 * sin(2 * ph), 0.03]
    p['hand_R']['rot'][2] = -0.2 - 0.15 * sin(2 * ph)
    p['core']['scl'] = [1.03 + 0.06 * o] * 3
    for t in ('L', 'R'):
        p[f'eye_{t}']['scl'] = [1.0, 0.94 + 0.06 * (1 - o), 1.0]
    return p


def think(f, T=90):
    p = idle(f * 120 / 90 * 0.75, 120)
    ph = TAU * f / T
    p['head']['rot'] = [-0.07 + 0.01 * sin(ph), 0.12, 0.17 + 0.02 * sin(ph)]
    p['hand_L']['loc'] = [0.235, 0.205 + 0.006 * sin(2 * ph), 0.2]
    p['hand_L']['rot'] = [0.0, 0.0, -0.5]
    p['hand_R']['loc'] = [-0.02, -0.01 + 0.01 * sin(ph), 0.02]
    for t in ('L', 'R'):
        p[f'eye_{t}']['loc'] = [0.006, 0.008, 0.0]
        p[f'eye_{t}']['scl'][1] = blink(f, 60)
    p['mouth']['scl'] = [0.35, 0.28, 1.0]
    p['core']['scl'] = [1 + 0.03 * sin(ph)] * 3
    return p


def point(f, T=60):
    p = idle(f * 2, 120)
    ph = TAU * f / T
    p['hand_R']['loc'] = [0.13 + 0.01 * sin(2 * ph), 0.1 + 0.008 * sin(2 * ph), 0.06]
    p['hand_R']['rot'] = [0.0, 0.0, 0.55]
    p['head']['rot'] = [0.0, 0.3 + 0.02 * sin(ph), -0.06]
    p['float']['rot'] = [0.0, 0.12, -0.05]
    for t in ('L', 'R'):
        p[f'eye_{t}']['loc'] = [0.01, 0.0, 0.0]
    p['mouth']['scl'] = [0.5, 0.25, 1.0]
    return p


def celebrate(f, T=40):
    p = base()
    ph = TAU * f / T
    hop = abs(sin(ph))
    p['float']['loc'][1] = 0.065 * hop
    squash = (1 - hop) ** 6
    p['body']['scl'] = [1 + 0.05 * squash, 1 - 0.07 * squash, 1 + 0.05 * squash]
    p['head']['loc'][1] = -0.012 * squash
    p['head']['rot'] = [-0.08, 0.0, 0.06 * sin(ph)]
    for tag, s in (('L', -1), ('R', 1)):
        p[f'hand_{tag}']['loc'] = [s * 0.09, 0.3 + 0.035 * hop, 0.03]
        p[f'hand_{tag}']['rot'][2] = s * (0.5 + 0.25 * sin(2 * ph))
    for t in ('L', 'R'):
        p[f'eye_{t}']['scl'] = list(HIDDEN)
        p[f'eyeArc_{t}']['scl'] = [1.0, 1.0, 1.0]
    p['mouth']['scl'] = [1.25, 1.05, 1.0]
    p['core']['scl'] = [1.18 + 0.08 * hop] * 3
    p['feather']['rot'][2] = -0.18 * sin(2 * ph)
    return p


def sleep(f, T=150):
    p = base()
    ph = TAU * f / T
    p['float']['loc'][1] = -0.02 + 0.008 * sin(ph)
    br = sin(ph)
    p['body']['scl'] = [1 + 0.016 * br, 1 - 0.008 * br, 1 + 0.016 * br]
    p['head']['rot'] = [0.17 + 0.025 * sin(ph - 0.5), 0.0, -0.1]
    p['head']['loc'][1] = -0.012
    for tag in ('L', 'R'):
        p[f'hand_{tag}']['loc'] = [0.0, -0.035 + 0.006 * sin(ph + 1), 0.0]
        p[f'eye_{tag}']['scl'] = list(HIDDEN)
        p[f'eyeArc_{tag}']['scl'] = [1.1, 1.1, 1.1]
        p[f'eyeArc_{tag}']['rot'][2] = math.pi
    p['feather']['rot'] = [0.12, 0.0, -0.38 + 0.03 * sin(ph)]
    p['core']['scl'] = [0.82 + 0.04 * sin(ph)] * 3
    return p


def mix(a, b, t):
    out = base()
    for n in NAMES:
        for k in ('loc', 'rot', 'scl'):
            out[n][k] = [x + (y - x) * t for x, y in zip(a[n][k], b[n][k])]
    return out


def wake(f, T=45):
    t = smooth(f / T)
    p = mix(sleep(0), idle(0), t)  # starts exactly on the sleep pose
    bump = sin(math.pi * min(f / 30, 1))            # stretch around frame 15
    p['body']['scl'][1] += 0.05 * bump
    p['float']['loc'][1] += 0.03 * bump
    for tag, s in (('L', -1), ('R', 1)):
        p[f'hand_{tag}']['loc'][1] += 0.08 * bump
        p[f'hand_{tag}']['loc'][0] += s * 0.03 * bump
    # eyes: arcs fade out first, then the eyes open with one blink
    e = smooth((f - 10) / 10)
    for tag in ('L', 'R'):
        p[f'eyeArc_{tag}']['scl'] = [max(1.1 * (1 - e), 0.001)] * 3
        p[f'eye_{tag}']['scl'] = [max(e, 0.001), max(e * blink(f, 34), 0.001), max(e, 0.001)]
    return p


def appear(f, T=36):
    p = idle(0)
    s = smooth(f / 24) * 1.08 if f <= 24 else 1.08 - 0.08 * smooth((f - 24) / 12)
    p['root']['scl'] = [max(s, 0.001)] * 3
    p['root']['loc'][1] = -0.12 * (1 - smooth(f / 26))
    p['root']['rot'][1] = -1.4 * (1 - smooth(f / 30))
    b = blink(f, 31, 3)
    for t in ('L', 'R'):
        p[f'eye_{t}']['scl'][1] = b
    return p


def disappear(f, T=30):
    p = idle(0)
    s = 1 + 0.06 * sin(math.pi * min(f / 8, 1)) if f < 8 else 1 - smooth((f - 8) / 22)
    p['root']['scl'] = [max(s, 0.001)] * 3
    p['root']['loc'][1] = 0.1 * smooth(f / T)
    p['root']['rot'][1] = 1.4 * smooth((f - 6) / 24)
    for t in ('L', 'R'):
        p[f'eye_{t}']['scl'][1] = max(1 - 0.9 * smooth(f / 8), 0.08)
    return p


CLIPS = [  # name, function, frames (last frame == first for loops), loop
    ('idle', idle, 120, True),
    ('talk', talk, 60, True),
    ('think', think, 90, True),
    ('point', point, 60, True),
    ('celebrate', celebrate, 40, True),
    ('sleep', sleep, 150, True),
    ('wake', wake, 45, False),
    ('appear', appear, 36, False),
    ('disappear', disappear, 30, False),
]

arm.animation_data_create()
actions = []
for name, fn, frames, loop in CLIPS:
    act = bpy.data.actions.new(name)
    act.use_fake_user = True
    arm.animation_data.action = act
    for f in range(frames + 1):
        pose = fn(f)
        for n in NAMES:
            pb = arm.pose.bones[n]
            pb.location = pose[n]['loc']
            pb.rotation_euler = pose[n]['rot']
            pb.scale = pose[n]['scl']
            for prop in ('location', 'rotation_euler', 'scale'):
                pb.keyframe_insert(prop, frame=f, group=n)
    try:
        fcurves = act.fcurves
    except AttributeError:   # layered actions (4.4+)
        fcurves = [fc for layer in act.layers for strip in layer.strips for bag in strip.channelbags for fc in bag.fcurves]
    for fc in fcurves:
        for kp in fc.keyframe_points:
            kp.interpolation = 'LINEAR'
    act['mnemo_loop'] = loop
    act.frame_range = (0, frames)
    actions.append(act)
    # one muted NLA track per clip, so the exporter can also use NLA mode
    tr = arm.animation_data.nla_tracks.new()
    tr.name = name
    tr.strips.new(name, 0, act)
    tr.mute = True
arm.animation_data.action = None
for pb in arm.pose.bones:
    pb.location = (0, 0, 0)
    pb.rotation_euler = (0, 0, 0)
    pb.scale = (1, 1, 1)
arm['mnemo'] = 'Mnémo 3D — clips: ' + ', '.join(c[0] for c in CLIPS)

bpy.ops.wm.save_as_mainfile(filepath=str(OUT / 'mnemo.blend'))

# ---------------------------------------------------------------- one skinned mesh (one draw call)
# Every rigid part becomes vertices of a single mesh skinned 100 % to its bone. One material; what each
# vertex is made of goes in its only UV layer, read by the runtime toon shader (Mnemo3D.tsx):
#   u = zone (KINDS order), v = cape weight 0..1 for the cloth that waves, or the ring angle for M_Ring.
KINDS = ['M_Cloak', 'M_Inner', 'M_Mask', 'M_Gold', 'M_EyeDeep', 'M_Eye', 'M_Glint', 'M_Mouth', 'M_Dark',
         'M_Core', 'M_Ring', 'M_RingTrack', 'M_Orbit', 'M_Circuit', 'M_Feather', 'M_Filament', 'M_EyeArc']
ON_CLOAK = {'Cloak', 'Circuit'}          # parts glued to the bell: same wave as the cloth under them


def cape_weight(name, z):
    if name in ON_CLOAK:
        return min(max((0.30 - z) / 0.20, 0.0), 1.0) ** 1.5
    if name == 'Capelet':
        return min(max((0.47 - z) / 0.07, 0.0), 1.0) * 0.35
    return 0.0


def merge_parts():
    bpy.context.view_layer.update()
    deps = bpy.context.evaluated_depsgraph_get()
    pieces = []
    for ob in [o for o in bpy.data.objects if o.parent == arm and o.type == 'MESH']:
        me = bpy.data.meshes.new_from_object(ob.evaluated_get(deps))   # modifiers (solidify) applied
        me.transform(ob.matrix_world)
        ring_uv = me.uv_layers.get('UVMap')
        ring_u = [d.uv[0] for d in ring_uv.data] if ring_uv else None
        kinds = [KINDS.index(me.materials[pl.material_index].name) for pl in me.polygons]
        while me.uv_layers:
            me.uv_layers.remove(me.uv_layers[0])
        uv = me.uv_layers.new(name='Kind')
        for pl, k in zip(me.polygons, kinds):
            for li in pl.loop_indices:
                z = me.vertices[me.loops[li].vertex_index].co.z
                extra = ring_u[li] if (KINDS[k] == 'M_Ring' and ring_u) else cape_weight(ob.name, z)
                uv.data[li].uv = (k, extra)
        me.materials.clear()
        part = bpy.data.objects.new(ob.name + '_part', me)
        col.objects.link(part)
        vg = part.vertex_groups.new(name=ob.parent_bone)
        vg.add(range(len(me.vertices)), 1.0, 'REPLACE')
        pieces.append(part)
        ob.hide_set(True)
        ob.hide_render = True
    bpy.ops.object.select_all(action='DESELECT')
    for pc in pieces:
        pc.select_set(True)
    bpy.context.view_layer.objects.active = pieces[0]
    bpy.ops.object.join()
    body = bpy.context.view_layer.objects.active
    body.name = body.data.name = 'MnemoBody'
    one = bpy.data.materials.new('M_Mnemo')   # replaced by the toon shader at runtime
    body.data.materials.append(one)
    body.parent = arm
    mod = body.modifiers.new('rig', 'ARMATURE')
    mod.object = arm
    return body


arm.animation_data.action = None
body = merge_parts()

# ---------------------------------------------------------------- export
for ob in bpy.data.objects:
    ob.select_set(ob == arm or ob == body)
bpy.context.view_layer.objects.active = arm
arm.animation_data.action = actions[0]
glb = OUT / 'mnemo.glb'
bpy.ops.export_scene.gltf(
    filepath=str(glb), export_format='GLB', use_selection=True, export_apply=True,
    export_animations=True, export_animation_mode='ACTIONS', export_force_sampling=True,
    export_optimize_animation_size=False, export_anim_slide_to_zero=True,
    export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=10,
    export_draco_position_quantization=14, export_draco_normal_quantization=10,
    export_draco_texcoord_quantization=12,
    export_cameras=False, export_lights=False, export_extras=True, export_yup=True,
    export_skins=True, export_def_bones=False, export_texcoords=True, export_normals=True,
)
arm.animation_data.action = None
print(f'GLB {glb} {glb.stat().st_size / 1024:.0f} KB')
