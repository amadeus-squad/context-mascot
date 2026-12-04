"""Validation renders for Mnémo 3D: turnaround stills + every clip as frames.
  blender -b mnemo.blend -P render_previews.py -- OUTDIR [--clips idle,talk] [--size 420]
Then previews/make_videos.sh assembles the frames (ffmpeg)."""
import math
import sys
from pathlib import Path

import bpy
from mathutils import Vector

argv = sys.argv[sys.argv.index('--') + 1:]
OUT = Path(argv[0])
size = int(argv[argv.index('--size') + 1]) if '--size' in argv else 420
only = argv[argv.index('--clips') + 1].split(',') if '--clips' in argv else None
OUT.mkdir(parents=True, exist_ok=True)

sc = bpy.context.scene
for eng in ('BLENDER_EEVEE', 'BLENDER_EEVEE_NEXT'):
    try:
        sc.render.engine = eng
        break
    except TypeError:
        continue
sc.render.resolution_x = size
sc.render.resolution_y = int(size * 1.25)
sc.render.film_transparent = False
sc.render.image_settings.file_format = 'PNG'
try:
    sc.eevee.taa_render_samples = 24
except AttributeError:
    pass
sc.view_settings.view_transform = 'AgX'
sc.view_settings.look = 'AgX - Medium High Contrast'

world = bpy.data.worlds.new('W')
sc.world = world
world.use_nodes = True
bg = world.node_tree.nodes['Background']
bg.inputs[0].default_value = (0.0045, 0.0075, 0.02, 1)
bg.inputs[1].default_value = 1.0


def light(name, kind, loc, energy, color=(1, 1, 1), size_=1.0):
    ld = bpy.data.lights.new(name, kind)
    ld.energy = energy
    ld.color = color
    if kind == 'AREA':
        ld.size = size_
    ob = bpy.data.objects.new(name, ld)
    sc.collection.objects.link(ob)
    ob.location = loc
    d = Vector((0, 0, 0.55)) - Vector(loc)
    ob.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
    return ob


light('Key', 'AREA', (-1.3, -1.7, 1.9), 130, (1.0, 0.96, 0.92), 1.2)
light('Fill', 'AREA', (1.6, -1.2, 0.7), 60, (0.75, 0.85, 1.0), 1.5)
light('Rim', 'AREA', (0.9, 1.4, 1.5), 170, (0.45, 0.85, 1.0), 1.0)

pivot = bpy.data.objects.new('Pivot', None)
sc.collection.objects.link(pivot)
pivot.location = (0, 0, 0.58)
cam_d = bpy.data.cameras.new('Cam')
cam_d.lens = 55
cam = bpy.data.objects.new('Cam', cam_d)
sc.collection.objects.link(cam)
cam.parent = pivot
cam.location = (0, -3.1, 0.12)
cam.rotation_euler = (math.radians(88), 0, 0)
sc.camera = cam

# bloom-ish glow through the compositor when available (EEVEE has no built-in bloom any more)
try:
    tree = bpy.data.node_groups.new('Glow', 'CompositorNodeTree')
    sc.compositing_node_group = tree
    rl = tree.nodes.new('CompositorNodeRLayers')
    gl = tree.nodes.new('CompositorNodeGlare')
    out = tree.nodes.new('NodeGroupOutput')
    tree.interface.new_socket('Image', in_out='OUTPUT', socket_type='NodeSocketColor')
    for k, v in (('Type', 'Bloom'), ('Quality', 'High'), ('Threshold', 1.0), ('Strength', 0.45), ('Size', 0.6)):
        if k in gl.inputs:
            gl.inputs[k].default_value = v
    tree.links.new(rl.outputs['Image'], gl.inputs['Image'])
    tree.links.new(gl.outputs['Image'], out.inputs[0])
    print('glow: on')
except Exception as e:  # noqa: BLE001
    print('glow: off', e)

arm = bpy.data.objects['Mnemo']
acts = {a.name: a for a in bpy.data.actions}

# turnaround stills on idle frame 0
arm.animation_data.action = acts['idle']
sc.frame_set(0)
for label, deg in (('front', 0), ('three-quarter', 35), ('side', 90), ('back', 180), ('three-quarter-left', -35)):
    pivot.rotation_euler = (0, 0, math.radians(deg))
    sc.render.filepath = str(OUT / 'stills' / f'{label}.png')
    bpy.ops.render.render(write_still=True)
pivot.rotation_euler = (0, 0, math.radians(18))

for name in ['idle', 'talk', 'think', 'point', 'celebrate', 'sleep', 'wake', 'appear', 'disappear']:
    if only and name not in only:
        continue
    act = acts[name]
    arm.animation_data.action = act
    a, b = (int(x) for x in act.frame_range)
    sc.frame_start, sc.frame_end = a, b - 1 if act.get('mnemo_loop') else b   # loops: skip the duplicate last frame
    sc.render.filepath = str(OUT / 'clips' / name / 'f_')
    bpy.ops.render.render(animation=True)
    print('rendered', name, sc.frame_start, sc.frame_end)
