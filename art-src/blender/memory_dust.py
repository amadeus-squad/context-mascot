"""Render Mnémo's "memory dust" burst and soft glow halo (transparent PNGs).

Run: blender -b --factory-startup -P art-src/blender/memory_dust.py -- <out_dir>
Output: <out_dir>/dust/####.png (24 frames, 256 px) and <out_dir>/halo.png (256 px).
Soft round dots = emission mixed with transparency by a facing falloff; each dot fades
with its particle age, colours drift between Mnémo's cyan and the gold of its cracks.
"""
import math
import sys
from pathlib import Path

import bpy

out = Path(sys.argv[sys.argv.index('--') + 1]).resolve()
(out / 'dust').mkdir(parents=True, exist_ok=True)

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = 'CYCLES'
scene.cycles.samples = 48
scene.cycles.use_denoising = False
scene.render.film_transparent = True
scene.render.resolution_x = scene.render.resolution_y = 256
scene.render.image_settings.file_format = 'PNG'
scene.render.image_settings.color_mode = 'RGBA'
scene.view_settings.view_transform = 'Standard'
scene.frame_start, scene.frame_end = 1, 24
scene.render.fps = 24

# camera
cam_data = bpy.data.cameras.new('cam')
cam_data.type = 'ORTHO'
cam_data.ortho_scale = 4.2
cam = bpy.data.objects.new('cam', cam_data)
cam.location = (0, -10, 0)
cam.rotation_euler = (math.radians(90), 0, 0)
scene.collection.objects.link(cam)
scene.camera = cam


def soft_dot_material(name: str, use_particle: bool, strength: float = 1.3, peak: float = 1.0, falloff: float = 2.2) -> bpy.types.Material:
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    o = nt.nodes.new('ShaderNodeOutputMaterial')
    mix = nt.nodes.new('ShaderNodeMixShader')
    tr = nt.nodes.new('ShaderNodeBsdfTransparent')
    em = nt.nodes.new('ShaderNodeEmission')
    em.inputs['Strength'].default_value = strength
    lw = nt.nodes.new('ShaderNodeLayerWeight')
    lw.inputs['Blend'].default_value = 0.5
    inv = nt.nodes.new('ShaderNodeMath'); inv.operation = 'SUBTRACT'; inv.inputs[0].default_value = 1.0
    nt.links.new(lw.outputs['Facing'], inv.inputs[1])
    powr = nt.nodes.new('ShaderNodeMath'); powr.operation = 'POWER'; powr.inputs[1].default_value = falloff
    nt.links.new(inv.outputs[0], powr.inputs[0])
    fac = powr.outputs[0]
    ramp = nt.nodes.new('ShaderNodeValToRGB')
    els = ramp.color_ramp.elements
    els[0].position, els[0].color = 0.0, (0.50, 0.91, 1.0, 1)   # cyan #7fe7ff
    els[1].position, els[1].color = 1.0, (1.0, 0.80, 0.42, 1)   # gold #ffcd6b
    mid = els.new(0.7); mid.color = (0.85, 0.97, 1.0, 1)
    if use_particle:
        pi = nt.nodes.new('ShaderNodeParticleInfo')
        nt.links.new(pi.outputs['Random'], ramp.inputs['Fac'])
        age = nt.nodes.new('ShaderNodeMath'); age.operation = 'DIVIDE'
        nt.links.new(pi.outputs['Age'], age.inputs[0]); nt.links.new(pi.outputs['Lifetime'], age.inputs[1])
        life = nt.nodes.new('ShaderNodeMath'); life.operation = 'SUBTRACT'; life.inputs[0].default_value = 1.0
        nt.links.new(age.outputs[0], life.inputs[1])
        clamp = nt.nodes.new('ShaderNodeClamp')
        nt.links.new(life.outputs[0], clamp.inputs['Value'])
        mul = nt.nodes.new('ShaderNodeMath'); mul.operation = 'MULTIPLY'
        nt.links.new(fac, mul.inputs[0]); nt.links.new(clamp.outputs[0], mul.inputs[1])
        fac = mul.outputs[0]
    else:
        ramp.inputs['Fac'].default_value = 0.15
    if peak < 1.0:
        pk = nt.nodes.new('ShaderNodeMath'); pk.operation = 'MULTIPLY'; pk.inputs[1].default_value = peak
        nt.links.new(fac, pk.inputs[0])
        fac = pk.outputs[0]
    nt.links.new(ramp.outputs['Color'], em.inputs['Color'])
    nt.links.new(fac, mix.inputs['Fac'])
    nt.links.new(tr.outputs[0], mix.inputs[1])
    nt.links.new(em.outputs[0], mix.inputs[2])
    nt.links.new(mix.outputs[0], o.inputs['Surface'])
    return mat


# instance object: a soft dot
bpy.ops.mesh.primitive_uv_sphere_add(segments=24, ring_count=12, radius=1.0, location=(0, 0, -50))
dot = bpy.context.active_object
dot.name = 'dot'
dot.data.materials.append(soft_dot_material('dust', True, strength=1.1, falloff=1.6))
bpy.ops.object.shade_smooth()

# emitter
bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2, radius=0.25, location=(0, 0, 0))
emitter = bpy.context.active_object
emitter.name = 'emitter'
ps_mod = emitter.modifiers.new('dust', 'PARTICLE_SYSTEM')
ps = ps_mod.particle_system.settings
ps.count = 140
ps.frame_start, ps.frame_end = 1, 5
ps.lifetime, ps.lifetime_random = 20, 0.4
ps.emit_from = 'FACE'
ps.normal_factor = 2.6
ps.factor_random = 1.2
ps.drag_factor = 0.35
ps.brownian_factor = 0.25
ps.effector_weights.gravity = -0.08  # a gentle upward drift
ps.render_type = 'OBJECT'
ps.instance_object = dot
ps.particle_size = 0.06
ps.size_random = 0.7
ps.use_rotations = False
emitter.show_instancer_for_render = False
ps_mod.particle_system.seed = 7

for f in range(scene.frame_start, scene.frame_end + 1):
    scene.frame_set(f)
    scene.render.filepath = str(out / 'dust' / f'{f:04d}.png')
    bpy.ops.render.render(write_still=True)

# halo: one large soft sphere, no particles
for ob in (emitter,):
    ob.hide_render = True
bpy.ops.mesh.primitive_uv_sphere_add(segments=48, ring_count=24, radius=1.75, location=(0, 0, 0))
halo = bpy.context.active_object
halo.data.materials.append(soft_dot_material('halo', False, strength=0.9, peak=0.55, falloff=3.5))
bpy.ops.object.shade_smooth()
scene.frame_set(1)
scene.render.filepath = str(out / 'halo.png')
bpy.ops.render.render(write_still=True)
print('MEMORY_DUST_DONE', out)
