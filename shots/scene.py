"""Composed shot 1: a book in field grass with blossom petals.

Builds the scene from Poly Haven scans (CC0) and renders it with Cycles.
Usage: python scene.py -- <shot> [scale]
  shot   flat | standing | close
  scale  render size as a percentage (default 100)
Where the scans are missing (no network) crude stand-ins are used, so the
composition can still be checked.
"""
import math
import os
import random
import sys

import bpy
import bmesh
import numpy as np
from mathutils import Euler, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import assets  # noqa: E402
import sky as skylight  # noqa: E402

args = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
SHOT = args[0] if args else "flat"
SCALE = int(args[1]) if len(args) > 1 else 100
LAYERS = len(args) > 2 and args[2] == "layers"
# PASSES=shade renders only the shading map, to redo it without the rest.
ONLY_SHADE = os.environ.get("PASSES") == "shade"
# TURN=<degrees>: the camera walks this far round the book (standing view),
# for the views the browser turns between. Grass is planted all round.
TURN = os.environ.get("TURN")
TURN = int(TURN) if TURN not in (None, "") else None
OUT = os.path.join(HERE, "out")
ART = os.path.join(HERE, "art")
rng = random.Random(7)
nrng = np.random.default_rng(7)

# The sample paperback, in metres: 140 x 216 mm, 280 pages.
BW, BH, BT = 0.1403, 0.216, 0.01838

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
col = scene.collection


def log(*a):
    print("SHOT", *a, flush=True)


# ---------- book ----------

def image_material(name, path, rough=0.62):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes["Principled BSDF"]
    tex = m.node_tree.nodes.new("ShaderNodeTexImage")
    tex.image = bpy.data.images.load(path)
    m.node_tree.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = rough
    return m


def make_book():
    """A box with the cover art on front, back and spine and paper on the rest.
    Local axes: x across the cover (spine at -x), y up the cover, z out of the front."""
    mats = [
        image_material("front", os.path.join(ART, "front.png")),
        image_material("back", os.path.join(ART, "back.png")),
        image_material("spine", os.path.join(ART, "spine.png")),
        image_material("paper", os.path.join(ART, "edge.png"), 0.9),
    ]
    w, h, t = BW / 2, BH / 2, BT / 2
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new()

    def quad(pts, mat):
        f = bm.faces.new([bm.verts.new(p) for p in pts])
        f.material_index = mat
        for loop, c in zip(f.loops, [(0, 0), (1, 0), (1, 1), (0, 1)]):
            loop[uv].uv = c

    quad([(-w, -h, t), (w, -h, t), (w, h, t), (-w, h, t)], 0)  # front
    quad([(w, -h, -t), (-w, -h, -t), (-w, h, -t), (w, h, -t)], 1)  # back
    quad([(-w, -h, -t), (-w, -h, t), (-w, h, t), (-w, h, -t)], 2)  # spine
    quad([(w, -h, t), (w, -h, -t), (w, h, -t), (w, h, t)], 3)  # fore edge
    quad([(-w, h, t), (w, h, t), (w, h, -t), (-w, h, -t)], 3)  # head
    quad([(-w, -h, -t), (w, -h, -t), (w, -h, t), (-w, -h, t)], 3)  # tail
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
    mesh = bpy.data.meshes.new("book")
    bm.to_mesh(mesh)
    bm.free()
    for m in mats:
        mesh.materials.append(m)
    ob = bpy.data.objects.new("book", mesh)
    col.objects.link(ob)
    bev = ob.modifiers.new("soft edge", "BEVEL")
    bev.width = 0.0006
    bev.segments = 2
    return ob


book = make_book()
if SHOT == "standing":
    # Upright in the grass, leaning back a little, turned a quarter to the camera.
    book.rotation_euler = Euler((math.radians(90 - 9), 0, math.radians(24)), "XYZ")
    book.location = (0, 0, BH / 2 * math.cos(math.radians(9)) + 0.004)
else:
    # Lying in the grass, resting on the turf with one corner slightly up.
    book.rotation_euler = Euler((math.radians(5), math.radians(-3), math.radians(18)), "XYZ")
    book.location = (0, 0, 0.03)
bpy.context.view_layer.update()

# The book's outline on the ground, for keeping grass out from under it.
corners = [book.matrix_world @ Vector(c) for c in book.bound_box]
low = sorted(corners, key=lambda v: v.z)[:4] if SHOT == "standing" else corners
foot_c = sum((Vector((v.x, v.y, 0)) for v in low), Vector()) / len(low)
yaw = book.rotation_euler.z
ax = Vector((math.cos(yaw), math.sin(yaw), 0))
ay = Vector((-math.sin(yaw), math.cos(yaw), 0))
half = (BW / 2, BT / 2 + 0.004) if SHOT == "standing" else (BW / 2, BH / 2)


def footprint_distance(p):
    """Signed distance in metres from the book's outline (negative inside)."""
    d = np.stack([np.abs((p - np.array(foot_c[:2])) @ np.array(a[:2])) - h for a, h in ((ax, half[0]), (ay, half[1]))], axis=1)
    outside = np.linalg.norm(np.maximum(d, 0), axis=1)
    inside = np.minimum(d.max(axis=1), 0)
    return outside + inside


# ---------- scanned plants ----------

def load_parts(asset, keep=None, res="2k"):
    """Import a scan and return its mesh parts, moved into a hidden collection."""
    c = bpy.data.collections.new(asset)
    try:
        path = assets.model(asset, res)
        before = set(bpy.data.objects)
        bpy.ops.import_scene.gltf(filepath=path)
        new = [o for o in bpy.data.objects if o not in before]
        for o in new:
            for uc in list(o.users_collection):
                uc.objects.unlink(o)
            if o.type == "MESH" and (keep is None or any(k in o.name for k in keep)):
                o.parent = None
                o.location = (0, 0, 0)
                c.objects.link(o)
            else:
                bpy.data.objects.remove(o)
        log(asset, "loaded", len(c.objects), "parts")
    except Exception as e:  # noqa: BLE001
        log(asset, "MISSING, using stand-in:", str(e)[:80])
    if not c.objects:
        c.objects.link(stand_in(asset))
    return c


def stand_in(name):
    """A crude tuft of blades, only so the layout can be checked offline."""
    bm = bmesh.new()
    r = random.Random(name)
    tall = 0.09 if "bermuda" in name else 0.2
    for _ in range(9):
        a = r.uniform(0, 6.28)
        lean = r.uniform(0.01, 0.04)
        base = Vector((r.uniform(-0.01, 0.01), r.uniform(-0.01, 0.01), 0))
        tip = base + Vector((math.cos(a) * lean, math.sin(a) * lean, tall * r.uniform(0.6, 1)))
        side = Vector((-math.sin(a), math.cos(a), 0)) * 0.002
        bm.faces.new([bm.verts.new(base - side), bm.verts.new(base + side), bm.verts.new(tip)])
    mesh = bpy.data.meshes.new(name + "_standin")
    bm.to_mesh(mesh)
    bm.free()
    m = bpy.data.materials.new(name + "_green")
    m.diffuse_color = (0.12, 0.3, 0.05, 1)
    m.use_nodes = True
    m.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.12, 0.3, 0.05, 1)
    mesh.materials.append(m)
    return bpy.data.objects.new(name + "_standin", mesh)


def scatter(name, points, source, scale=(0.8, 1.25), tilt=0.12):
    """Put one random part of `source` on every point, turned and sized at random."""
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata([tuple(p) for p in points], [], [])
    ob = bpy.data.objects.new(name, mesh)
    col.objects.link(ob)
    tree = bpy.data.node_groups.new(name, "GeometryNodeTree")
    tree.interface.new_socket("Geometry", in_out="INPUT", socket_type="NodeSocketGeometry")
    tree.interface.new_socket("Geometry", in_out="OUTPUT", socket_type="NodeSocketGeometry")
    n = tree.nodes
    gin, gout = n.new("NodeGroupInput"), n.new("NodeGroupOutput")
    inst = n.new("GeometryNodeInstanceOnPoints")
    info = n.new("GeometryNodeCollectionInfo")
    info.inputs["Collection"].default_value = source
    info.inputs["Separate Children"].default_value = True
    info.inputs["Reset Children"].default_value = True
    inst.inputs["Pick Instance"].default_value = True
    pick = n.new("FunctionNodeRandomValue")
    pick.data_type = "INT"
    pick.inputs[0].default_value = 0
    pick.inputs[1].default_value = max(0, len(source.objects) - 1)
    rot = n.new("FunctionNodeRandomValue")
    rot.data_type = "FLOAT_VECTOR"
    rot.inputs[0].default_value = (-tilt, -tilt, 0)
    rot.inputs[1].default_value = (tilt, tilt, math.tau)
    size = n.new("FunctionNodeRandomValue")
    size.data_type = "FLOAT"
    size.inputs[0].default_value = scale[0]
    size.inputs[1].default_value = scale[1]
    k = tree.links.new
    k(gin.outputs[0], inst.inputs["Points"])
    k(info.outputs[0], inst.inputs["Instance"])
    k(pick.outputs[0], inst.inputs["Instance Index"])
    k(rot.outputs[0], inst.inputs["Rotation"])
    k(size.outputs[0], inst.inputs["Scale"])
    k(inst.outputs[0], gout.inputs[0])
    ob.modifiers.new("scatter", "NODES").node_group = tree
    log(name, len(points), "placed")
    return ob


def field(n, x, y, keep):
    """n random points in the rectangle x by y that pass `keep`."""
    p = np.column_stack([nrng.uniform(*x, n), nrng.uniform(*y, n)])
    p = p[keep(p)]
    return np.column_stack([p, np.zeros(len(p))])


turf = load_parts("grass_medium_01", keep=["large", "mid", "small"])
fine = load_parts("grass_medium_01", keep=["tiny"])
stalks = load_parts("grass_bermuda_01", keep=["seedling", "single", "medium"])
weeds = load_parts("dandelion_01", keep=["_c_", "_d_", "_e_"])
blooms = load_parts("celandine_01")

# The scanned clumps are knee-high meadow grass. Scaled down they make a
# lawn a few centimetres deep, which a book can lie in and still be seen.
LAWN = (0.36, 0.5)
gap = 0.05  # clumps this close to the book would push blades through it
near = field(4600, (-1.3, 1.3), (-1.3, 1.6), lambda p: footprint_distance(p) > gap)
far = field(9000, (-5, 5), (1.6, 10.0), lambda p: np.ones(len(p), bool))
front = field(700, (-1.6, 1.6), (-2.6, -1.3), lambda p: np.ones(len(p), bool))
around = []
if TURN is not None:
    # Everywhere the turning camera can look that the fixed views never see.
    inside = lambda p: (np.abs(p[:, 0]) < 1.3) & (p[:, 1] > -1.3) & (p[:, 1] < 1.6)
    seen = lambda p: ((np.abs(p[:, 0]) < 5) & (p[:, 1] >= 1.6)) | ((np.abs(p[:, 0]) < 1.6) & (p[:, 1] > -2.6) & (p[:, 1] < -1.3))
    around = [field(30000, (-9, 9), (-8, 10), lambda p: ~inside(p) & ~seen(p))]
scatter("lawn", np.vstack([near, far, front, *around]), turf, LAWN, 0.05)
# Small tufts fill right up to the book's edge and lean over it.
ring = field(40000, (-0.4, 0.4), (-0.4, 0.4), lambda p: (footprint_distance(p) > 0.004) & (footprint_distance(p) < gap + 0.03))
scatter("edge", ring[:900], fine, (0.5, 0.8), 0.18)
scatter("fill", field(9000, (-1.3, 1.3), (-1.3, 1.6), lambda p: footprint_distance(p) > gap), fine, (0.5, 0.9), 0.1)
# A few seed stalks and wild flowers, kept clear of the book so it stays readable.
scatter("stalks", field(160, (-2.5, 2.5), (-1.0, 5), lambda p: footprint_distance(p) > 0.14), stalks, (0.6, 0.9), 0.08)
scatter("weeds", field(60, (-2, 2), (-0.9, 4), lambda p: footprint_distance(p) > 0.16), weeds, (0.45, 0.7), 0.05)
scatter("blooms", field(50, (-2, 2), (-0.9, 4), lambda p: footprint_distance(p) > 0.2), blooms, (0.4, 0.65), 0.05)

# ---------- soil under the grass ----------
bpy.ops.mesh.primitive_plane_add(size=40, location=(0, 4, 0))
soil = bpy.context.object
sm = bpy.data.materials.new("soil")
sm.use_nodes = True
sb = sm.node_tree.nodes["Principled BSDF"]
noise = sm.node_tree.nodes.new("ShaderNodeTexNoise")
noise.inputs["Scale"].default_value = 60
ramp = sm.node_tree.nodes.new("ShaderNodeValToRGB")
ramp.color_ramp.elements[0].color = (0.035, 0.05, 0.012, 1)
ramp.color_ramp.elements[1].color = (0.09, 0.13, 0.03, 1)
sm.node_tree.links.new(noise.outputs[0], ramp.inputs[0])
sm.node_tree.links.new(ramp.outputs[0], sb.inputs["Base Color"])
sb.inputs["Roughness"].default_value = 1
soil.data.materials.append(sm)

# ---------- blossom petals ----------

def petal_mesh():
    bm = bmesh.new()
    bmesh.ops.create_grid(bm, x_segments=6, y_segments=8, size=0.5)
    for v in bm.verts:
        x, y = v.co.x * 2, v.co.y * 2  # -1..1
        width = math.sqrt(max(0.0, 1 - y * y)) * (0.75 + 0.2 * y)
        v.co.x = x * width * 0.0048
        v.co.y = y * 0.007
        v.co.z = (x * x) * 0.0014 + (y * y) * 0.0008  # a shallow cup
    mesh = bpy.data.meshes.new("petal")
    bm.to_mesh(mesh)
    bm.free()
    for p in mesh.polygons:
        p.use_smooth = True
    m = bpy.data.materials.new("petal")
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    info = m.node_tree.nodes.new("ShaderNodeObjectInfo")
    ramp = m.node_tree.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].color = (0.86, 0.36, 0.5, 1)
    ramp.color_ramp.elements[1].color = (0.98, 0.72, 0.78, 1)
    m.node_tree.links.new(info.outputs["Random"], ramp.inputs[0])
    m.node_tree.links.new(ramp.outputs[0], b.inputs["Base Color"])
    b.inputs["Roughness"].default_value = 0.6
    for key in ("Transmission Weight", "Subsurface Weight"):
        if key in b.inputs:
            b.inputs[key].default_value = 0.25
    mesh.materials.append(m)
    return mesh


PETAL = petal_mesh()


def petal(loc, rot):
    o = bpy.data.objects.new("petal", PETAL)
    o.location = loc
    o.rotation_euler = rot
    s = rng.uniform(0.8, 1.25)
    o.scale = (s, s, s)
    col.objects.link(o)


# Caught on the grass tips.
for _ in range(330):
    r = abs(rng.gauss(0, 0.55))
    a = rng.uniform(0, math.tau)
    p = np.array([[foot_c.x + math.cos(a) * r, foot_c.y + math.sin(a) * r * 1.3]])
    if footprint_distance(p)[0] < 0.015:
        continue
    petal((p[0][0], p[0][1], rng.uniform(0.03, 0.065)), (rng.uniform(-0.9, 0.9), rng.uniform(-0.9, 0.9), rng.uniform(0, math.tau)))
# Resting on the book.
if SHOT != "standing":
    for u, v in [(-0.28, 0.36), (0.33, -0.4), (0.36, 0.12), (-0.38, -0.2), (0.1, 0.44)]:
        local = Vector((u * BW, v * BH, BT / 2 + 0.0012))
        w = book.matrix_world @ local
        petal(w, (book.rotation_euler.x + rng.uniform(-0.1, 0.1), book.rotation_euler.y + rng.uniform(-0.1, 0.1), rng.uniform(0, math.tau)))
# In the air, drifting down between the lens and the book and beyond it.
# Left out of the layers the browser uses: it draws its own airborne petals,
# frozen in a still and falling in a video, and baked ones would hang in the air.
for _ in range(0 if LAYERS else (22 if SHOT == "standing" else 8)):
    petal((rng.uniform(-0.5, 0.5), rng.uniform(-0.9, 0.9), rng.uniform(0.1, 0.55)), (rng.uniform(0, 6.3), rng.uniform(0, 6.3), rng.uniform(0, 6.3)))

# ---------- light ----------
world = bpy.data.worlds.new("world")
scene.world = world
world.use_nodes = True
wn = world.node_tree
bg = wn.nodes["Background"]
try:
    env = wn.nodes.new("ShaderNodeTexEnvironment")
    env.image = bpy.data.images.load(assets.hdri("rooitou_park", "4k"))
    mapping = wn.nodes.new("ShaderNodeMapping")
    coord = wn.nodes.new("ShaderNodeTexCoord")
    mapping.inputs["Rotation"].default_value = (0, 0, math.radians(200))
    wn.links.new(coord.outputs["Generated"], mapping.inputs[0])
    wn.links.new(mapping.outputs[0], env.inputs[0])
    wn.links.new(env.outputs[0], bg.inputs[0])
    bg.inputs[1].default_value = 1.3
    log("hdri loaded")
except Exception as e:  # noqa: BLE001
    log("hdri MISSING, plain sky:", str(e)[:80])
    bg.inputs[0].default_value = (0.55, 0.7, 1, 1)
    bg.inputs[1].default_value = 1.0

# A low warm sun from behind and to the side, the light people wait for.
sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
sun.data.energy = 4.0
sun.data.color = (1, 0.86, 0.68)
sun.data.angle = math.radians(2.5)
sun.rotation_euler = (math.radians(48), 0, math.radians(-140))
col.objects.link(sun)

# ---------- camera ----------
cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
col.objects.link(cam)
scene.camera = cam
centre = book.matrix_world.translation.copy()
VIEWS = {
    # where the camera sits, what it looks at, lens (mm), aperture
    "flat": (Vector((0.05, -0.3, 0.56)), centre + Vector((0, 0.01, 0)), 50, 4.0),
    "close": (Vector((-0.26, -0.5, 0.26)), centre + Vector((0, 0.02, 0)), 70, 5.6),
    "standing": (Vector((0.14, -0.95, 0.3)), centre + Vector((0, 0, 0.0)), 85, 2.4),
}
pos, look, lens, fstop = VIEWS[SHOT]
if TURN is not None:
    from mathutils import Matrix
    pos = centre + Matrix.Rotation(math.radians(TURN), 3, "Z") @ (pos - centre)
cam.location = pos
cam.rotation_euler = (look - pos).to_track_quat("-Z", "Y").to_euler()
cam.data.lens = lens
cam.data.sensor_width = 36
cam.data.dof.use_dof = True
if TURN is not None:
    # Walking round, the camera keeps one distance for every angle, the
    # closest that holds the whole book in the picture from all of them, so
    # the book doesn't grow and shrink as the view turns.
    from bpy_extras.object_utils import world_to_camera_view
    from mathutils import Matrix

    scene.render.resolution_x, scene.render.resolution_y = 1440, 1800
    base_pos = VIEWS[SHOT][0]

    def fits(p):
        cam.location = p
        cam.rotation_euler = (look - p).to_track_quat("-Z", "Y").to_euler()
        bpy.context.view_layer.update()
        pts = [world_to_camera_view(scene, cam, book.matrix_world @ Vector(c)) for c in book.bound_box]
        return all(0.04 < q.x < 0.96 and 0.04 < q.y < 0.96 for q in pts)

    k = 1.0
    for a in range(-90, 91, 15):
        away = Matrix.Rotation(math.radians(a), 3, "Z") @ (base_pos - centre)
        while not fits(look + away * k) and k < 3:
            k *= 1.01
    pos = look + (pos - look) * k
    cam.location = pos
    cam.rotation_euler = (look - pos).to_track_quat("-Z", "Y").to_euler()
    log("turn", TURN, "distance", round((pos - look).length, 3))
cam.data.dof.focus_distance = (look - pos).length
cam.data.dof.aperture_fstop = fstop

# ---------- render ----------
scene.render.engine = "CYCLES"
scene.cycles.device = "CPU"
scene.cycles.samples = 128 if SCALE >= 100 else (96 if SCALE >= 50 else 48)
scene.cycles.use_adaptive_sampling = True
scene.cycles.adaptive_threshold = 0.02
scene.cycles.use_denoising = True
scene.cycles.transparent_max_bounces = 24
scene.render.resolution_x = 1440
scene.render.resolution_y = 1800
scene.render.resolution_percentage = SCALE
try:
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.look = "AgX - Medium High Contrast"
except Exception as e:  # noqa: BLE001
    log("look not set:", e)
EXPOSURE = 0.5 if SHOT == "flat" else 0.9  # the overhead view takes the sun full on the cover
scene.view_settings.exposure = EXPOSURE
os.makedirs(OUT, exist_ok=True)


def render(name, fmt="JPEG", alpha=False, samples=None):
    img = scene.render.image_settings
    img.file_format = fmt
    img.color_mode = "RGBA" if alpha else "RGB"
    if fmt == "OPEN_EXR":
        img.color_depth = "16"
    else:
        img.quality = 92
    scene.cycles.samples = samples or SAMPLES
    scene.render.filepath = os.path.join(OUT, name)
    bpy.ops.render.render(write_still=True)
    log("rendered", name)


SAMPLES = scene.cycles.samples
NAME = f"grass-{SHOT}"
if TURN is not None:
    # The standing view's angles came first and keep their short names.
    NAME = ("grass" if SHOT == "standing" else NAME) + f"-turn-{'m' if TURN < 0 else 'p'}{abs(TURN)}"

# 1. The finished photograph, with the sample book in it. This is the
#    picture that was approved, and the target the browser has to match.
if not ONLY_SHADE:
    render(f"{NAME}.jpg")

if LAYERS:
    import json

    # A stand-in the size of the largest book we expect. The writer's book
    # may be any trim size up to this, resting in the same place.
    SW, SH = 0.16, 0.235
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    for v in bm.verts:
        v.co.x *= SW
        v.co.y *= SH
        v.co.z *= BT
    slab_mesh = bpy.data.meshes.new("slab")
    bm.to_mesh(slab_mesh)
    bm.free()
    white = bpy.data.materials.new("white")
    white.use_nodes = True
    wb = white.node_tree.nodes["Principled BSDF"]
    wb.inputs["Base Color"].default_value = (0.8, 0.8, 0.8, 1)
    wb.inputs["Roughness"].default_value = 1
    for key in ("Specular IOR Level",):
        if key in wb.inputs:
            wb.inputs[key].default_value = 0
    slab_mesh.materials.append(white)
    slab = bpy.data.objects.new("slab", slab_mesh)
    col.objects.link(slab)
    slab.rotation_euler = book.rotation_euler
    # Lying down the two share a centre. Standing, they share a bottom edge.
    lift = Vector((0, (SH - BH) / 2, 0)) if SHOT == "standing" else Vector()
    slab.location = book.matrix_world @ lift
    bpy.context.view_layer.update()
    for flag in ("visible_shadow", "visible_diffuse", "visible_glossy", "visible_transmission"):
        setattr(slab, flag, False)

    if not ONLY_SHADE:
        # The film response (view transform, look and exposure) as a lookup cube,
        # so the browser can develop its book exactly as this picture was developed.
        # Input is scene light on a log scale: 0.18 * 2^(low + t * stops).
        FILM, FILM_LOW, FILM_STOPS = 32, -10.0, 16.0
        g = np.linspace(0, 1, FILM, dtype=np.float32)
        lin = 0.18 * 2.0 ** (FILM_LOW + g * FILM_STOPS)
        lin[0] = 0.0
        cube = np.ones((FILM, FILM * FILM, 4), dtype=np.float32)  # rows: green; columns: red within blue slices
        cube[..., 0] = np.tile(lin, FILM)[None, :]
        cube[..., 1] = lin[:, None]
        cube[..., 2] = np.repeat(lin, FILM)[None, :]
        film = bpy.data.images.new("film", FILM * FILM, FILM, alpha=False, float_buffer=True)
        film.pixels.foreach_set(cube.ravel())
        scene.render.image_settings.file_format = "PNG"
        scene.render.image_settings.color_mode = "RGB"
        scene.render.image_settings.color_depth = "8"
        film.save_render(os.path.join(OUT, f"{NAME}-film.png"), scene=scene)

        # A small copy of the sky that lights the scene, for the browser's book,
        # with the sun taken out of it and described separately.
        sky_sun = None
        try:
            small = bpy.data.images.load(assets.hdri("rooitou_park", "4k")).copy()
            small.scale(256, 128)
            px = np.empty(256 * 128 * 4, dtype=np.float32)
            small.pixels.foreach_get(px)
            px = px.reshape(128, 256, 4)
            direction, energy = skylight.split_sun(px, 200)
            if direction:
                sky_sun = {"direction": direction, "irradiance": [e * bg.inputs[1].default_value for e in energy]}
            small.pixels.foreach_set(px.ravel())
            small.filepath_raw = os.path.join(OUT, f"{NAME}-sky.hdr")
            small.file_format = "HDR"
            small.save()
        except Exception as e:  # noqa: BLE001
            log("sky not written:", str(e)[:80])

        # 2. The place without the book, but still wearing the book's shadow.
        book.visible_camera = False
        slab.hide_render = True
        render(f"{NAME}-plate.jpg")

        # 3. Everything that can come in front of a book: the same picture with a
        #    book-shaped hole cut through it, soft where blades and blur cross it.
        slab.hide_render = False
        slab.is_holdout = True
        render(f"{NAME}-front.webp", "WEBP", alpha=True)

    # 4. How the place shades a book lying there: blade and petal shadows,
    #    and the shade of the grass around it. Rendered on the sample book
    #    itself, painted plain, with and without the surroundings; the ratio
    #    is the shading. (The larger stand-in would put the book's sides in
    #    the wrong place on screen.)
    slab.hide_render = True
    book.hide_render = False
    book.visible_camera = True
    # Only the book is painted plain. (Overriding the whole layer would turn
    # the grass white too and flood the book with bounced light.)
    printed = list(book.data.materials)
    for i in range(len(printed)):
        book.data.materials[i] = white
    others = [o for o in col.objects if o not in (slab, cam, sun, book)]
    for o in others:
        o.visible_camera = False
    scene.view_settings.view_transform = "Standard"
    scene.view_settings.look = "None"
    render(f"{NAME}-lit.exr", "OPEN_EXR")
    for o in others:
        o.hide_render = True
    render(f"{NAME}-bare.exr", "OPEN_EXR", samples=24)
    for i, m in enumerate(printed):
        book.data.materials[i] = m

    def pixels(name):
        im = bpy.data.images.load(os.path.join(OUT, name))
        w, h = im.size
        a = np.empty(w * h * 4, dtype=np.float32)
        im.pixels.foreach_get(a)
        return a.reshape(h, w, 4), im

    lit, _ = pixels(f"{NAME}-lit.exr")
    bare, im = pixels(f"{NAME}-bare.exr")
    ratio = np.ones_like(lit)
    on = bare[..., :3].max(axis=2) > 1e-3
    ratio[on, :3] = np.clip(lit[on, :3] / np.maximum(bare[on, :3], 1e-3), 0, 1.6)
    # Stored halved so that values above 1 (light bounced in from the grass) survive 8 bits.
    ratio[..., :3] = np.clip(ratio[..., :3] * 0.5, 0, 1) ** (1 / 2.2)
    out = bpy.data.images.new("shade", im.size[0], im.size[1], alpha=False)
    out.colorspace_settings.name = "Non-Color"
    out.pixels.foreach_set(ratio.ravel())
    out.filepath_raw = os.path.join(OUT, f"{NAME}-shade.png")
    out.file_format = "PNG"
    out.save()
    for f in (f"{NAME}-lit.exr", f"{NAME}-bare.exr"):
        os.remove(os.path.join(OUT, f))

    if not ONLY_SHADE:
        # 5. What the browser needs to stand its own book in exactly the same place.
        def rows(m):
            return [list(r) for r in m]

        sun_dir = sun.matrix_world.to_quaternion() @ Vector((0, 0, 1))
        json.dump(
            {
                "size": [scene.render.resolution_x, scene.render.resolution_y],
                "camera": {"matrix": rows(cam.matrix_world), "fovY": math.degrees(2 * math.atan(cam.data.sensor_width / 2 / cam.data.lens * min(1, scene.render.resolution_y / scene.render.resolution_x)))},
                "book": {"matrix": rows(book.matrix_world), "size": [BW, BH, BT], "pose": "standing" if SHOT == "standing" else "lying"},
                "slab": {"matrix": rows(slab.matrix_world), "size": [SW, SH, BT]},
                "sun": {"direction": list(sun_dir), "colour": list(sun.data.color), "energy": sun.data.energy},
                "sky": {"asset": "rooitou_park", "turn": 200, "strength": bg.inputs[1].default_value, "sun": sky_sun},
                "film": {"size": FILM, "low": FILM_LOW, "stops": FILM_STOPS},
                # For the browser's own petals: the lens, and where the grass tops out.
                "dof": {"focus": cam.data.dof.focus_distance, "fstop": cam.data.dof.aperture_fstop, "lens": cam.data.lens, "sensor": cam.data.sensor_width},
                "grass": {"top": 0.09},
            },
            open(os.path.join(OUT, f"{NAME}.json"), "w"),
            indent=1,
        )
        log("layers written")
