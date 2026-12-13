"""Composed shot 2: books on old stone garden steps, autumn leaves.

The writer's book stands on a lower step; two plain cloth-bound books lie on
the steps above it, out of focus. Built from Poly Haven scans and textures
(CC0) where they can be fetched, plain stand-ins otherwise, and rendered with
Cycles.
Usage: python steps.py -- <shot> [scale] [layers]
  shot   standing | wide
  scale  render size as a percentage (default 100)
For now this renders the finished picture only, for the look to be approved.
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
SHOT = args[0] if args else "standing"
SCALE = int(args[1]) if len(args) > 1 else 100
LAYERS = len(args) > 2 and args[2] == "layers"
OUT = os.path.join(HERE, "out")
ART = os.path.join(HERE, "art")
rng = random.Random(11)

# The sample paperback, in metres: 140 x 216 mm, 280 pages.
BW, BH, BT = 0.1403, 0.216, 0.01838

# The steps: rise and run of each, how wide, how many.
RISE, RUN, WIDE, COUNT = 0.15, 0.36, 1.9, 6

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
col = scene.collection


def log(*a):
    print("SHOT", *a, flush=True)


def first_texture(names, res="2k"):
    """The first of these Poly Haven textures that can be fetched."""
    for n in names:
        try:
            maps = assets.texture(n, res)
            if maps:
                log("texture", n, sorted(maps))
                return maps
        except Exception as e:  # noqa: BLE001
            log("texture", n, "missing:", str(e)[:60])
    return {}


def first_hdri(names):
    for n in names:
        try:
            path = assets.hdri(n, "4k")
            log("hdri", n)
            return n, path
        except Exception as e:  # noqa: BLE001
            log("hdri", n, "missing:", str(e)[:60])
    return None, None


# ---------- materials ----------

MOSS_BUMP = []


def scanned_material(name, maps, tint=(1, 1, 1), scale=1.0, moss=0.0, rough=0.85):
    """A scanned surface, box-projected so blocks of any shape take it, with
    optional moss gathering in hollows and on the tops."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    n, k = nt.nodes, nt.links.new
    bsdf = n["Principled BSDF"]
    coord = n.new("ShaderNodeTexCoord")
    mapping = n.new("ShaderNodeMapping")
    mapping.inputs["Scale"].default_value = (scale, scale, scale)
    k(coord.outputs["Object"], mapping.inputs[0])

    def image(key, non_color=False):
        path = next((p for name_, p in maps.items() if key in name_.lower()), None)
        if not path:
            return None
        t = n.new("ShaderNodeTexImage")
        t.image = bpy.data.images.load(path)
        t.projection = "BOX"
        t.projection_blend = 0.25
        if non_color:
            t.image.colorspace_settings.name = "Non-Color"
        k(mapping.outputs[0], t.inputs[0])
        return t

    diff = image("diff") or image("col")
    base = None
    if diff:
        mul = n.new("ShaderNodeMix")
        mul.data_type = "RGBA"
        mul.blend_type = "MULTIPLY"
        mul.inputs["Factor"].default_value = 1
        mul.inputs["B"].default_value = (*tint, 1)
        k(diff.outputs["Color"], mul.inputs["A"])
        base = mul.outputs["Result"]
    else:
        noise = n.new("ShaderNodeTexNoise")
        noise.inputs["Scale"].default_value = 18
        ramp = n.new("ShaderNodeValToRGB")
        ramp.color_ramp.elements[0].color = (0.16, 0.15, 0.13, 1)
        ramp.color_ramp.elements[1].color = (0.36, 0.34, 0.3, 1)
        k(noise.outputs[0], ramp.inputs[0])
        base = ramp.outputs[0]
    if moss > 0:
        # Moss where light does not reach (ambient occlusion) and on top faces.
        ao = n.new("ShaderNodeAmbientOcclusion")
        ao.inputs["Distance"].default_value = 0.14
        geo = n.new("ShaderNodeNewGeometry")
        sep = n.new("ShaderNodeSeparateXYZ")
        k(geo.outputs["Normal"], sep.inputs[0])
        noise = n.new("ShaderNodeTexNoise")
        noise.inputs["Scale"].default_value = 7
        noise.inputs["Detail"].default_value = 8
        k(mapping.outputs[0], noise.inputs[0])
        inv = n.new("ShaderNodeMath")
        inv.operation = "SUBTRACT"
        inv.inputs[0].default_value = 1
        k(ao.outputs["AO"], inv.inputs[1])
        top = n.new("ShaderNodeMath")
        top.operation = "MULTIPLY"
        top.inputs[1].default_value = 0.22
        k(sep.outputs["Z"], top.inputs[0])
        add = n.new("ShaderNodeMath")
        add.operation = "ADD"
        k(inv.outputs[0], add.inputs[0])
        k(top.outputs[0], add.inputs[1])
        patchy = n.new("ShaderNodeMath")
        patchy.operation = "MULTIPLY"
        k(add.outputs[0], patchy.inputs[0])
        k(noise.outputs["Fac"], patchy.inputs[1])
        ramp = n.new("ShaderNodeMapRange")
        ramp.inputs["From Min"].default_value = 0.2
        ramp.inputs["From Max"].default_value = 0.34
        ramp.inputs["To Max"].default_value = moss
        k(patchy.outputs[0], ramp.inputs["Value"])
        mossy = n.new("ShaderNodeMix")
        mossy.data_type = "RGBA"
        mossy.inputs["B"].default_value = (0.11, 0.19, 0.035, 1)
        # Moss is soft: a little fuzz in its normal comes from the noise below.
        fuzz = n.new("ShaderNodeTexNoise")
        fuzz.inputs["Scale"].default_value = 900
        fz = n.new("ShaderNodeMath")
        fz.operation = "MULTIPLY"
        k(fuzz.outputs["Fac"], fz.inputs[0])
        k(ramp.outputs["Result"], fz.inputs[1])
        self_bump = n.new("ShaderNodeBump")
        self_bump.inputs["Strength"].default_value = 0.6
        self_bump.inputs["Distance"].default_value = 0.002
        k(fz.outputs[0], self_bump.inputs["Height"])
        MOSS_BUMP.append(self_bump)
        k(ramp.outputs["Result"], mossy.inputs["Factor"])
        k(base, mossy.inputs["A"])
        base = mossy.outputs["Result"]
    k(base, bsdf.inputs["Base Color"])
    r = image("rough", True)
    if r:
        k(r.outputs["Color"], bsdf.inputs["Roughness"])
    else:
        bsdf.inputs["Roughness"].default_value = rough
    nrm = image("nor_gl", True) or image("normal", True)
    if nrm:
        nm = n.new("ShaderNodeNormalMap")
        nm.inputs["Strength"].default_value = 1.2
        k(nrm.outputs["Color"], nm.inputs["Color"])
        k(nm.outputs["Normal"], bsdf.inputs["Normal"])
    if moss > 0 and MOSS_BUMP:
        mb = MOSS_BUMP.pop()
        if nrm:
            k(nm.outputs["Normal"], mb.inputs["Normal"])
        k(mb.outputs["Normal"], bsdf.inputs["Normal"])
    return m


STONE = first_texture(["rock_surface", "lichen_rock", "rock_face", "rock_boulder_dry", "mossy_rock", "rock_wall_08"])
GROUND = first_texture(["forest_leaves_02", "forest_leaves_04", "brown_mud_leaves_01", "forest_ground_04", "forest_floor"])
stone_mat = scanned_material("stone", STONE, tint=(0.95, 0.93, 0.88), scale=0.55, moss=0.95)
ground_mat = scanned_material("ground", GROUND, scale=0.7, rough=0.95)


# ---------- the steps ----------

def block(x, y, z, w, d, h, mat, wobble=0.012):
    """One stone block with softened edges and a slight tilt."""
    bpy.ops.mesh.primitive_cube_add(size=1, location=(x, y, z))
    ob = bpy.context.object
    ob.scale = (w, d, h)
    ob.rotation_euler = (rng.uniform(-wobble, wobble), rng.uniform(-wobble, wobble), rng.uniform(-wobble * 2, wobble * 2))
    bpy.ops.object.transform_apply(scale=True)
    bev = ob.modifiers.new("worn", "BEVEL")
    bev.width = rng.uniform(0.008, 0.016)
    bev.segments = 3
    ob.data.materials.append(mat)
    bpy.ops.object.shade_smooth()
    return ob


treads = []  # (front edge y, top z) of each step
for i in range(COUNT):
    y0 = i * RUN
    top = (i + 1) * RISE
    # Two or three blocks across, each a little different.
    edges = sorted([-WIDE / 2, WIDE / 2] + [rng.uniform(-0.35, 0.35) + c for c in ([0] if i % 2 else [-0.3, 0.32])])
    for a, b in zip(edges, edges[1:]):
        gap = 0.006
        block((a + b) / 2, y0 + RUN / 2 + 0.02, top - RISE / 2 - 0.01, b - a - gap, RUN + 0.06, RISE + 0.02 + rng.uniform(-0.004, 0.004), stone_mat)
    treads.append((y0, top))

# Low walls of rough stone at both sides, and earth beyond.
for side in (-1, 1):
    for i in range(COUNT):
        block(side * (WIDE / 2 + 0.22), i * RUN + RUN / 2, (i + 1) * RISE / 2 + 0.06, 0.4, RUN + 0.04, (i + 1) * RISE + 0.14, stone_mat, 0.02)
bpy.ops.mesh.primitive_plane_add(size=60, location=(0, 0, 0))
ground = bpy.context.object
ground.data.materials.append(ground_mat)
# The top of the steps continues as a path into the trees.
bpy.ops.mesh.primitive_plane_add(size=1, location=(0, COUNT * RUN + 6, COUNT * RISE))
path_top = bpy.context.object
path_top.scale = (WIDE + 6, 12, 1)
path_top.data.materials.append(ground_mat)


def tread_z(y):
    i = max(0, min(COUNT - 1, int(y // RUN)))
    return treads[i][1]


# ---------- books ----------

def image_material(name, path, rough=0.62):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes["Principled BSDF"]
    tex = m.node_tree.nodes.new("ShaderNodeTexImage")
    tex.image = bpy.data.images.load(path)
    m.node_tree.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = rough
    return m


def cloth(name, colour):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*colour, 1)
    b.inputs["Roughness"].default_value = 0.8
    if "Sheen Weight" in b.inputs:
        b.inputs["Sheen Weight"].default_value = 0.5
    nt = m.node_tree
    weave = nt.nodes.new("ShaderNodeTexWave")
    weave.inputs["Scale"].default_value = 900
    weave.inputs["Distortion"].default_value = 2
    weave2 = nt.nodes.new("ShaderNodeTexWave")
    weave2.bands_direction = "Y"
    weave2.inputs["Scale"].default_value = 900
    mix = nt.nodes.new("ShaderNodeMath")
    k = nt.links.new
    k(weave.outputs["Fac"], mix.inputs[0])
    k(weave2.outputs["Fac"], mix.inputs[1])
    grime = nt.nodes.new("ShaderNodeTexNoise")
    grime.inputs["Scale"].default_value = 60
    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.25
    bump.inputs["Distance"].default_value = 0.0004
    k(mix.outputs[0], bump.inputs["Height"])
    k(bump.outputs["Normal"], b.inputs["Normal"])
    worn = nt.nodes.new("ShaderNodeMix")
    worn.data_type = "RGBA"
    worn.inputs["A"].default_value = (*colour, 1)
    worn.inputs["B"].default_value = (*(c * 1.6 + 0.03 for c in colour), 1)
    fac = nt.nodes.new("ShaderNodeMapRange")
    fac.inputs["From Min"].default_value = 0.55
    fac.inputs["To Max"].default_value = 0.6
    k(grime.outputs["Fac"], fac.inputs["Value"])
    k(fac.outputs["Result"], worn.inputs["Factor"])
    k(worn.outputs["Result"], b.inputs["Base Color"])
    return m


def make_book(name, w, h, t, mats):
    """A box: mats = [front, back, spine, paper]. Local x across (spine at -x),
    y up the cover, z out of the front."""
    w, h, t = w / 2, h / 2, t / 2
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new()

    def quad(pts, mat):
        f = bm.faces.new([bm.verts.new(p) for p in pts])
        f.material_index = mat
        for loop, c in zip(f.loops, [(0, 0), (1, 0), (1, 1), (0, 1)]):
            loop[uv].uv = c

    quad([(-w, -h, t), (w, -h, t), (w, h, t), (-w, h, t)], 0)
    quad([(w, -h, -t), (-w, -h, -t), (-w, h, -t), (w, h, -t)], 1)
    quad([(-w, -h, -t), (-w, -h, t), (-w, h, t), (-w, h, -t)], 2)
    quad([(w, -h, t), (w, -h, -t), (w, h, -t), (w, h, t)], 3)
    quad([(-w, h, t), (w, h, t), (w, h, -t), (-w, h, -t)], 3)
    quad([(-w, -h, -t), (w, -h, -t), (w, -h, t), (-w, -h, t)], 3)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    for m in mats:
        mesh.materials.append(m)
    ob = bpy.data.objects.new(name, mesh)
    col.objects.link(ob)
    bev = ob.modifiers.new("soft edge", "BEVEL")
    bev.width = 0.0008
    bev.segments = 2
    return ob


paper = image_material("paper", os.path.join(ART, "edge.png"), 0.9)
hero = make_book("book", BW, BH, BT, [
    image_material("front", os.path.join(ART, "front.png")),
    image_material("back", os.path.join(ART, "back.png")),
    image_material("spine", os.path.join(ART, "spine.png")),
    paper,
])
# On the second step, standing, leaning back against the riser of the third,
# turned a little to the camera.
HERO_STEP = 1
lean = math.radians(12)
hero_y = treads[HERO_STEP + 1][0] - 0.03 - BH / 2 * math.sin(lean)
hero.rotation_euler = Euler((math.radians(90) - lean, 0, math.radians(-14)), "XYZ")
hero.location = (-0.12, hero_y, treads[HERO_STEP][1] + BH / 2 * math.cos(lean) + BT / 2 * math.sin(lean) + 0.002)

# Two plain cloth-bound books on the step above, one lying across the other.
red = cloth("cloth red", (0.17, 0.035, 0.03))
olive = cloth("cloth olive", (0.07, 0.085, 0.045))
b1 = make_book("cloth1", 0.15, 0.225, 0.032, [red, red, red, paper])
b1.rotation_euler = Euler((0, 0, math.radians(97)), "XYZ")
b1.location = (-0.36, treads[HERO_STEP + 1][0] + RUN * 0.55, treads[HERO_STEP + 1][1] + 0.016)
b2 = make_book("cloth2", 0.135, 0.205, 0.024, [olive, olive, olive, paper])
b2.rotation_euler = Euler((0, 0, math.radians(71)), "XYZ")
b2.location = (-0.34, treads[HERO_STEP + 1][0] + RUN * 0.52, treads[HERO_STEP + 1][1] + 0.032 + 0.012)
bpy.context.view_layer.update()

keep_clear = [(hero.location.x, hero.location.y, 0.12), (b1.location.x, b1.location.y, 0.15)]


def clear(x, y):
    return all((x - cx) ** 2 + (y - cy) ** 2 > r * r for cx, cy, r in keep_clear)


# ---------- fallen leaves ----------

def leaf_mesh():
    bm = bmesh.new()
    bmesh.ops.create_grid(bm, x_segments=10, y_segments=24, size=0.5)
    for v in bm.verts:
        x, y = v.co.x * 2, v.co.y * 2  # -1..1, y from stem to tip
        t = (y + 1) / 2  # 0 at the stem, 1 at the tip
        # Widest a third of the way up, drawn to a point, with a toothed edge.
        w = (math.sin(math.pi * t ** 0.8) ** 0.9) * (1 - t) ** 0.35 if 0 < t < 1 else 0
        w *= 1 + 0.07 * math.sin(t * 46) * (abs(x) > 0.85)
        v.co.x = x * w * 0.022
        v.co.y = y * 0.034
        # Folded along the midrib and curled at the tip.
        v.co.z = abs(x) * w * 0.006 + t ** 2.5 * 0.012
    # A short stem.
    me = bpy.data.meshes.new("leaf")
    bm.to_mesh(me)
    bm.free()
    m = bpy.data.materials.new("leaf")
    m.use_nodes = True
    nt = m.node_tree
    info = nt.nodes.new("ShaderNodeObjectInfo")
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    els = ramp.color_ramp.elements
    els[0].color = (0.2, 0.05, 0.02, 1)
    els[1].color = (0.45, 0.3, 0.05, 1)
    mid = els.new(0.35)
    mid.color = (0.42, 0.1, 0.025, 1)
    late = els.new(0.7)
    late.color = (0.2, 0.12, 0.04, 1)
    nt.links.new(info.outputs["Random"], ramp.inputs[0])
    b = nt.nodes["Principled BSDF"]
    tc = nt.nodes.new("ShaderNodeTexCoord")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(tc.outputs["Object"], sep.inputs[0])
    rib = nt.nodes.new("ShaderNodeMath")
    rib.operation = "ABSOLUTE"
    nt.links.new(sep.outputs["X"], rib.inputs[0])
    ribm = nt.nodes.new("ShaderNodeMapRange")
    ribm.inputs["From Max"].default_value = 0.0012
    ribm.inputs["To Min"].default_value = 0.55
    nt.links.new(rib.outputs[0], ribm.inputs["Value"])
    spots = nt.nodes.new("ShaderNodeTexNoise")
    spots.inputs["Scale"].default_value = 260
    spots.inputs["Detail"].default_value = 6
    nt.links.new(tc.outputs["Object"], spots.inputs[0])
    sm = nt.nodes.new("ShaderNodeMapRange")
    sm.inputs["From Min"].default_value = 0.55
    sm.inputs["From Max"].default_value = 0.75
    sm.inputs["To Min"].default_value = 1
    sm.inputs["To Max"].default_value = 0.35
    nt.links.new(spots.outputs["Fac"], sm.inputs["Value"])
    m1 = nt.nodes.new("ShaderNodeMath")
    m1.operation = "MULTIPLY"
    nt.links.new(ribm.outputs["Result"], m1.inputs[0])
    nt.links.new(sm.outputs["Result"], m1.inputs[1])
    tint = nt.nodes.new("ShaderNodeMix")
    tint.data_type = "RGBA"
    tint.blend_type = "MULTIPLY"
    tint.inputs["Factor"].default_value = 1
    nt.links.new(ramp.outputs[0], tint.inputs["A"])
    nt.links.new(m1.outputs[0], tint.inputs["B"])
    nt.links.new(tint.outputs["Result"], b.inputs["Base Color"])
    b.inputs["Roughness"].default_value = 0.7
    if "Subsurface Weight" in b.inputs:
        b.inputs["Subsurface Weight"].default_value = 0.15
    if "Transmission Weight" in b.inputs:
        b.inputs["Transmission Weight"].default_value = 0.1
    me.materials.append(m)
    return me


LEAF = leaf_mesh()


def leaf(x, y, z, flat=True):
    o = bpy.data.objects.new("leaf", LEAF)
    o.location = (x, y, z)
    tilt = 0.25 if flat else 1.2
    o.rotation_euler = (rng.uniform(-tilt, tilt), rng.uniform(-tilt, tilt), rng.uniform(0, math.tau))
    s = rng.uniform(0.6, 1.25)
    o.data = LEAF
    o.rotation_euler.x += rng.uniform(-0.15, 0.15) if flat else 0
    o.scale = (s, s, s)
    col.objects.link(o)


# On the treads, gathered towards the walls and the back of each step.
for (y0, top) in treads:
    for _ in range(70):
        edge = rng.random() < 0.6
        x = rng.choice([-1, 1]) * rng.uniform(WIDE * 0.32, WIDE * 0.5) if edge else rng.uniform(-WIDE / 2, WIDE / 2)
        y = y0 + RUN * (rng.betavariate(2.2, 1.2))
        if clear(x, y):
            leaf(x, y, top + rng.uniform(0.002, 0.012))
# One resting on the cloth books, one against the foot of the hero book.
leaf(b1.location.x - 0.04, b1.location.y + 0.03, b1.location.z + 0.045)
leaf(hero.location.x + 0.11, hero.location.y - 0.06, treads[HERO_STEP][1] + 0.006)
for dx, dy in ((-0.16, -0.1), (0.24, -0.14), (0.05, -0.2), (0.33, -0.04)):
    leaf(hero.location.x + dx, hero.location.y + dy, treads[HERO_STEP][1] + 0.005)
# On the ground and the path beyond.
for _ in range(900):
    x, y = rng.uniform(-4, 4), rng.uniform(-2.5, 12)
    if -WIDE / 2 - 0.45 < x < WIDE / 2 + 0.45 and 0 < y < COUNT * RUN:
        continue
    z = COUNT * RISE if y > COUNT * RUN else 0
    leaf(x, y, z + 0.004)

# ---------- light ----------
world = bpy.data.worlds.new("world")
scene.world = world
world.use_nodes = True
wn = world.node_tree
bg = wn.nodes["Background"]
SKY_TURN = 140
SKY, sky_path = first_hdri(["autumn_forest_04", "autumn_park", "forest_slope", "kloofendal_48d_partly_cloudy_puresky", "rooitou_park"])
if sky_path:
    env = wn.nodes.new("ShaderNodeTexEnvironment")
    env.image = bpy.data.images.load(sky_path)
    mapping = wn.nodes.new("ShaderNodeMapping")
    coord = wn.nodes.new("ShaderNodeTexCoord")
    mapping.inputs["Rotation"].default_value = (0, 0, math.radians(SKY_TURN))
    wn.links.new(coord.outputs["Generated"], mapping.inputs[0])
    wn.links.new(mapping.outputs[0], env.inputs[0])
    wn.links.new(env.outputs[0], bg.inputs[0])
    bg.inputs[1].default_value = 1.1
else:
    bg.inputs[0].default_value = (0.5, 0.6, 0.75, 1)

# Late afternoon: a low warm sun from the left, behind the camera's shoulder.
sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
sun.data.energy = 3.6
sun.data.color = (1, 0.82, 0.6)
sun.data.angle = math.radians(1.5)
sun.rotation_euler = (math.radians(62), 0, math.radians(-118))
col.objects.link(sun)

# ---------- camera ----------
cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
col.objects.link(cam)
scene.camera = cam
centre = hero.matrix_world.translation.copy()
VIEWS = {
    # where the camera sits, what it looks at, lens (mm), aperture
    # The book fills about half the height, centred; the steps fall away soft.
    "standing": (centre + Vector((0.14, -0.8, 0.13)), centre + Vector((-0.012, 0, 0.004)), 70, 2.0),
    "wide": (Vector((0.55, -1.6, 0.95)), centre + Vector((0.08, 0.35, 0.02)), 40, 4.0),
}
pos, look, lens, fstop = VIEWS[SHOT]
cam.location = pos
cam.rotation_euler = (look - pos).to_track_quat("-Z", "Y").to_euler()
cam.data.lens = lens
cam.data.sensor_width = 36
cam.data.dof.use_dof = True
cam.data.dof.focus_distance = (centre - pos).length
cam.data.dof.aperture_fstop = fstop

# ---------- render ----------
scene.render.engine = "CYCLES"
scene.cycles.device = "CPU"
scene.cycles.samples = 128 if SCALE >= 100 else (96 if SCALE >= 50 else 48)
scene.cycles.use_adaptive_sampling = True
scene.cycles.adaptive_threshold = 0.02
scene.cycles.use_denoising = True
scene.render.resolution_x = 1440
scene.render.resolution_y = 1800
scene.render.resolution_percentage = SCALE
try:
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.look = "AgX - Medium High Contrast"
except Exception as e:  # noqa: BLE001
    log("look not set:", e)
scene.view_settings.exposure = 0.7
os.makedirs(OUT, exist_ok=True)
scene.cycles.transparent_max_bounces = 24
EXPOSURE = scene.view_settings.exposure
SAMPLES = scene.cycles.samples
NAME = f"steps-{SHOT}"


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


# 1. The finished photograph, with the sample book in it.
render(f"{NAME}.jpg")

if LAYERS:
    import json

    book = hero
    # The largest book we expect, standing where the sample book stands.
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
    if "Specular IOR Level" in wb.inputs:
        wb.inputs["Specular IOR Level"].default_value = 0
    slab_mesh.materials.append(white)
    slab = bpy.data.objects.new("slab", slab_mesh)
    col.objects.link(slab)
    slab.rotation_euler = book.rotation_euler
    # Standing, the two share a bottom edge.
    slab.location = book.matrix_world @ Vector((0, (SH - BH) / 2, 0))
    bpy.context.view_layer.update()
    for flag in ("visible_shadow", "visible_diffuse", "visible_glossy", "visible_transmission"):
        setattr(slab, flag, False)

    # The film response as a lookup cube (see scene.py).
    FILM, FILM_LOW, FILM_STOPS = 32, -10.0, 16.0
    g = np.linspace(0, 1, FILM, dtype=np.float32)
    lin = 0.18 * 2.0 ** (FILM_LOW + g * FILM_STOPS)
    lin[0] = 0.0
    cube = np.ones((FILM, FILM * FILM, 4), dtype=np.float32)
    cube[..., 0] = np.tile(lin, FILM)[None, :]
    cube[..., 1] = lin[:, None]
    cube[..., 2] = np.repeat(lin, FILM)[None, :]
    film = bpy.data.images.new("film", FILM * FILM, FILM, alpha=False, float_buffer=True)
    film.pixels.foreach_set(cube.ravel())
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGB"
    scene.render.image_settings.color_depth = "8"
    film.save_render(os.path.join(OUT, f"{NAME}-film.png"), scene=scene)

    # A small copy of the sky, with its sun described separately.
    sky_sun = None
    try:
        small = bpy.data.images.load(sky_path).copy()
        small.scale(256, 128)
        px = np.empty(256 * 128 * 4, dtype=np.float32)
        small.pixels.foreach_get(px)
        px = px.reshape(128, 256, 4)
        direction, energy = skylight.split_sun(px, SKY_TURN)
        if direction:
            sky_sun = {"direction": direction, "irradiance": [e * bg.inputs[1].default_value for e in energy]}
        small.pixels.foreach_set(px.ravel())
        small.filepath_raw = os.path.join(OUT, f"{NAME}-sky.hdr")
        small.file_format = "HDR"
        small.save()
    except Exception as e:  # noqa: BLE001
        log("sky not written:", str(e)[:80])

    # 2. The place without the book, still wearing its shadow.
    book.visible_camera = False
    slab.hide_render = True
    render(f"{NAME}-plate.jpg")

    # 3. Everything that can come in front of a book, with a book-shaped hole.
    slab.hide_render = False
    slab.is_holdout = True
    render(f"{NAME}-front.webp", "WEBP", alpha=True)

    # 4. How the place shades the book: the plain book lit with and without
    #    its surroundings; the ratio is the shading.
    slab.hide_render = True
    book.visible_camera = True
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
    ratio[..., :3] = np.clip(ratio[..., :3] * 0.5, 0, 1) ** (1 / 2.2)
    out = bpy.data.images.new("shade", im.size[0], im.size[1], alpha=False)
    out.colorspace_settings.name = "Non-Color"
    out.pixels.foreach_set(ratio.ravel())
    out.filepath_raw = os.path.join(OUT, f"{NAME}-shade.png")
    out.file_format = "PNG"
    out.save()
    for f in (f"{NAME}-lit.exr", f"{NAME}-bare.exr"):
        os.remove(os.path.join(OUT, f))

    # 5. Where the browser stands its own book.
    def rows(m):
        return [list(r) for r in m]

    sun_dir = sun.matrix_world.to_quaternion() @ Vector((0, 0, 1))
    json.dump(
        {
            "size": [scene.render.resolution_x, scene.render.resolution_y],
            "camera": {"matrix": rows(cam.matrix_world), "fovY": math.degrees(2 * math.atan(cam.data.sensor_width / 2 / cam.data.lens * min(1, scene.render.resolution_y / scene.render.resolution_x)))},
            "book": {"matrix": rows(book.matrix_world), "size": [BW, BH, BT], "pose": "standing"},
            "slab": {"matrix": rows(slab.matrix_world), "size": [SW, SH, BT]},
            "sun": {"direction": list(sun_dir), "colour": list(sun.data.color), "energy": sun.data.energy},
            "sky": {"asset": SKY, "turn": SKY_TURN, "strength": bg.inputs[1].default_value, "sun": sky_sun},
            "film": {"size": FILM, "low": FILM_LOW, "stops": FILM_STOPS},
            "dof": {"focus": cam.data.dof.focus_distance, "fstop": cam.data.dof.aperture_fstop, "lens": cam.data.lens, "sensor": cam.data.sensor_width},
            # Falling leaves settle on the step the book stands on.
            "grass": {"top": treads[HERO_STEP][1] + 0.01},
        },
        open(os.path.join(OUT, f"{NAME}.json"), "w"),
        indent=1,
    )
    log("layers written")
