"""Render one contact sheet of the scanned assets and print their sizes.

A look at the raw material before composing with it: what each file holds,
how big each piece is in metres.
"""
import math
import os
import sys

import bpy
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import assets  # noqa: E402

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "out")
NAMES = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
x = 0.0
for name in NAMES:
    try:
        path = assets.model(name, "1k")
    except Exception as e:  # noqa: BLE001
        print(f"SURVEY {name}: FAILED {e}")
        continue
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    new = [o for o in bpy.data.objects if o not in before and o.type == "MESH"]
    bpy.context.view_layer.update()
    lo = Vector((1e9, 1e9, 1e9))
    hi = Vector((-1e9, -1e9, -1e9))
    for o in new:
        for c in o.bound_box:
            w = o.matrix_world @ Vector(c)
            lo = Vector(map(min, lo, w))
            hi = Vector(map(max, hi, w))
        d = o.dimensions
        print(f"SURVEY {name}: part {o.name} size {d.x:.3f} x {d.y:.3f} x {d.z:.3f} m, {len(o.data.polygons)} faces, at {tuple(round(v, 2) for v in o.matrix_world.translation)}")
    size = hi - lo
    print(f"SURVEY {name}: whole {size.x:.2f} x {size.y:.2f} x {size.z:.2f} m, {len(new)} parts")
    # Line the assets up left to right, each scaled to about a metre for the sheet.
    k = 1.0 / max(size.x, size.y, size.z, 1e-6)
    roots = [o for o in bpy.data.objects if o not in before and o.parent is None]
    for o in roots:
        o.scale = [s * k for s in o.scale]
        o.location = (o.location - Vector((lo.x + size.x / 2, lo.y + size.y / 2, lo.z))) * k + Vector((x, 0, 0))
    x += 1.25

n = max(1, len(NAMES))
bpy.ops.mesh.primitive_plane_add(size=200, location=(0, 0, 0))
ground = bpy.context.object
mat = bpy.data.materials.new("g")
mat.diffuse_color = (0.5, 0.5, 0.5, 1)
ground.data.materials.append(mat)

world = bpy.data.worlds.new("w")
scene.world = world
world.use_nodes = True
world.node_tree.nodes["Background"].inputs[0].default_value = (1, 1, 1, 1)
sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
sun.data.energy = 3
sun.rotation_euler = (math.radians(50), 0, math.radians(30))
scene.collection.objects.link(sun)

cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
scene.collection.objects.link(cam)
scene.camera = cam
cam.data.type = "ORTHO"
width = 1.25 * n
cam.data.ortho_scale = width + 0.3
cam.location = ((n - 1) * 1.25 / 2, -6, 3.2)
cam.rotation_euler = (math.radians(65), 0, 0)

scene.render.engine = "CYCLES"
scene.cycles.samples = 24
scene.cycles.use_denoising = True
scene.render.resolution_x = min(4000, 400 * n)
scene.render.resolution_y = 520
scene.render.image_settings.file_format = "JPEG"
os.makedirs(OUT, exist_ok=True)
scene.render.filepath = os.path.join(OUT, "survey.jpg")
bpy.ops.render.render(write_still=True)
print("SURVEY done")
