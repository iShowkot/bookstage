"""Composed shot 4: a table in a café.

The writer's book lies on a round wooden bistro table beside a latte in a
china cup on a linen napkin, a croissant on a side plate behind; the café
itself (a Poly Haven panorama) soft all round; daylight from a window at the
left. Poly Haven scans (CC0) where they can be fetched, stand-ins otherwise.
Usage: python cafe.py -- <shot> [scale] [layers]
  shot   close | above | variants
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
SHOT = args[0] if args else "close"
SCALE = int(args[1]) if len(args) > 1 else 100
LAYERS = len(args) > 2 and args[2] == "layers"
OUT = os.path.join(HERE, "out")
ART = os.path.join(HERE, "art")
rng = random.Random(11)

# The sample paperback, in metres: 140 x 216 mm, 280 pages.
BW, BH, BT = 0.1403, 0.216, 0.01838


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


def scanned_material(name, maps, tint=(1, 1, 1), scale=1.0, moss=0.0, rough=0.85, colour=None):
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
    if diff and colour:
        # Only the weave from the scan; the colour is chosen.
        bw = n.new("ShaderNodeRGBToBW")
        k(diff.outputs["Color"], bw.inputs[0])
        rng_ = n.new("ShaderNodeMapRange")
        rng_.inputs["From Min"].default_value = 0.0
        rng_.inputs["From Max"].default_value = 0.6
        rng_.inputs["To Min"].default_value = 0.55
        rng_.inputs["To Max"].default_value = 1.0
        k(bw.outputs[0], rng_.inputs["Value"])
        mul = n.new("ShaderNodeMix")
        mul.data_type = "RGBA"
        mul.blend_type = "MULTIPLY"
        mul.inputs["Factor"].default_value = 1
        mul.inputs["A"].default_value = (*colour, 1)
        k(rng_.outputs["Result"], mul.inputs["B"])
        base = mul.outputs["Result"]
    elif diff:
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





def box(name, size, loc, mat=None, bevel=0.02):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc)
    ob = bpy.context.object
    ob.name = name
    ob.scale = size
    bpy.ops.object.transform_apply(scale=True)
    if bevel:
        b = ob.modifiers.new("soft", "BEVEL")
        b.width = bevel
        b.segments = 4
    if mat:
        ob.data.materials.append(mat)
    return ob


def plain(name, colour, rough=0.8):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*colour, 1)
    b.inputs["Roughness"].default_value = rough
    return m




# ---------- the café table ----------
# Metres. The table top is at z = 0.
TABLE_R = 0.4


WOOD = first_texture(["wood_table_001", "dark_wood", "fine_grained_wood", "brown_planks_03"])
FLOOR = first_texture(["wood_floor_deck", "herringbone_parquet", "laminate_floor_02", "brown_planks_03"])
LINEN = first_texture(["rough_linen", "stretch_poplin", "cotton_jersey"])
table_mat = scanned_material("table", WOOD, scale=1.4, rough=0.42, colour=(0.42, 0.27, 0.16))
floor_mat = scanned_material("floor", FLOOR, scale=0.8, rough=0.6, colour=(0.33, 0.22, 0.14))
napkin_mat = scanned_material("napkin", LINEN, scale=5.0, rough=0.9, colour=(0.8, 0.76, 0.68))
iron = plain("iron", (0.03, 0.03, 0.03), 0.45)
iron.node_tree.nodes["Principled BSDF"].inputs["Metallic"].default_value = 0.8

# A round wooden bistro table on an iron stem, on a wooden floor.
bpy.ops.mesh.primitive_cylinder_add(radius=TABLE_R, depth=0.035, vertices=128, location=(0, 0, -0.0175))
top = bpy.context.object
top.name = "table"
b = top.modifiers.new("soft", "BEVEL")
b.width = 0.006
b.segments = 4
top.data.materials.append(table_mat)
bpy.ops.object.shade_smooth()
bpy.ops.mesh.primitive_cylinder_add(radius=0.03, depth=0.7, location=(0, 0, -0.39))
bpy.context.object.data.materials.append(iron)
floor = box("floor", (8, 8, 0.05), (0, 0, -0.77), floor_mat, 0)

# A folded linen napkin under the cup's saucer, a little askew.
napkin = box("napkin", (0.17, 0.17, 0.004), (0.0, 0.0, 0.002), napkin_mat, 0.002)
sub = napkin.modifiers.new("soft", "SUBSURF")
sub.levels = sub.render_levels = 2


def import_model(asset):
    """Import a Poly Haven model, keeping its parts where they were; [] if missing."""
    try:
        path = assets.model(asset, "2k")
    except Exception as e:  # noqa: BLE001
        log(asset, "MISSING:", str(e)[:80])
        return []
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    new = [o for o in bpy.data.objects if o not in before]
    meshes = []
    for o in new:
        if o.type == "MESH":
            m = o.matrix_world.copy()
            o.parent = None
            o.matrix_world = m
            meshes.append(o)
    for o in new:
        if o.type != "MESH":
            bpy.data.objects.remove(o)
    log(asset, "parts:", ", ".join(o.name for o in meshes))
    return meshes


def bounds(objs):
    pts = [o.matrix_world @ Vector(c) for o in objs for c in o.bound_box]
    lo = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
    hi = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
    return lo, hi


def place(objs, x, y, z, yaw=0.0):
    """Move a group so its footprint centre is at (x, y) and its base at z."""
    from mathutils import Matrix

    lo, hi = bounds(objs)
    pivot = Vector(((lo.x + hi.x) / 2, (lo.y + hi.y) / 2, lo.z))
    m = Matrix.Translation(Vector((x, y, z))) @ Matrix.Rotation(yaw, 4, "Z") @ Matrix.Translation(-pivot)
    for o in objs:
        o.matrix_world = m @ o.matrix_world


def lathe(name, profile, mat, segments=64):
    """A turned object (cup, saucer) from (radius, height) points."""
    bm = bmesh.new()
    rings = []
    for r, z in profile:
        rings.append([bm.verts.new((r * math.cos(a), r * math.sin(a), z)) for a in (i * math.tau / segments for i in range(segments))])
    for a, b2 in zip(rings, rings[1:]):
        for i in range(segments):
            j = (i + 1) % segments
            bm.faces.new((a[i], a[j], b2[j], b2[i]))
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    col.objects.link(ob)
    me.materials.append(mat)
    for p in me.polygons:
        p.use_smooth = True
    return ob


def surface_below(objs, x, y, default):
    """The height of whatever lies under (x, y), looking down from above."""
    bpy.context.view_layer.update()
    hit, where, *_ = scene.ray_cast(bpy.context.evaluated_depsgraph_get(), Vector((x, y, 1.0)), Vector((0, 0, -1)))
    return where.z if hit else default


porcelain = plain("porcelain", (0.9, 0.88, 0.84), 0.12)
BOOK_AT = Vector((-0.07, -0.06))
BOOK_YAW = math.radians(-11)

# A latte in a china cup on its saucer, on the napkin, to the right.
CUP_AT = Vector((0.12, 0.1))
place([napkin], CUP_AT.x, CUP_AT.y, 0.0, math.radians(20))
tea = import_model("tea_set_01")
cup = [o for o in tea if "cup_small_01" in o.name] or [o for o in tea if "cup" in o.name.lower()][:1]
saucer = [o for o in tea if "saucer_circular_03" in o.name] or [o for o in tea if "saucer" in o.name.lower()][:1]
side_plate = [o for o in tea if "plate_large_circular_03" in o.name][:1]
for o in tea:
    if o not in cup + saucer + side_plate:
        bpy.data.objects.remove(o)
if not cup:
    cup = [lathe("cup", [(0.0, 0.0), (0.028, 0.0), (0.032, 0.006), (0.043, 0.05), (0.046, 0.062), (0.043, 0.062), (0.04, 0.052), (0.03, 0.012), (0.0, 0.01)], porcelain)]
if not saucer:
    saucer = [lathe("saucer", [(0.0, 0.0), (0.05, 0.0), (0.07, 0.008), (0.075, 0.014), (0.072, 0.015), (0.06, 0.009), (0.0, 0.007)], porcelain)]
bpy.context.view_layer.update()
place(saucer, CUP_AT.x, CUP_AT.y, bounds([napkin])[1].z)
s_lo, s_hi = bounds(saucer)
sx, sy = (s_lo.x + s_hi.x) / 2, (s_lo.y + s_hi.y) / 2
well = surface_below(saucer, sx, sy, s_lo.z + 0.004)
place(cup, sx, sy, well + 0.0005, math.radians(130))

# The coffee: a latte, the foam lighter towards the middle.
bpy.context.view_layer.update()
wv = [o.matrix_world @ v.co for o in cup for v in o.data.vertices]
rim_top = max(p.z for p in wv)
rim = [p for p in wv if p.z > rim_top - 0.003]
cx = sum(p.x for p in rim) / len(rim)
cy = sum(p.y for p in rim) / len(rim)
dists = sorted(math.hypot(p.x - cx, p.y - cy) for p in rim)
radius = dists[len(dists) // 4] * 0.93
depth = rim_top - min(p.z for p in wv)
bpy.ops.mesh.primitive_cylinder_add(radius=radius, depth=0.002, vertices=96, location=(cx, cy, rim_top - depth * 0.14))
coffee = bpy.context.object
latte = bpy.data.materials.new("latte")
latte.use_nodes = True
ln = latte.node_tree
lb = ln.nodes["Principled BSDF"]
lb.inputs["Roughness"].default_value = 0.25
tc = ln.nodes.new("ShaderNodeTexCoord")
grad = ln.nodes.new("ShaderNodeTexGradient")
grad.gradient_type = "SPHERICAL"
mp = ln.nodes.new("ShaderNodeMapping")
mp.inputs["Scale"].default_value = (1 / radius, 1 / radius, 1)
ln.links.new(tc.outputs["Object"], mp.inputs[0])
ln.links.new(mp.outputs[0], grad.inputs[0])
wob = ln.nodes.new("ShaderNodeTexNoise")
wob.inputs["Scale"].default_value = 3
ln.links.new(mp.outputs[0], wob.inputs[0])
mixf = ln.nodes.new("ShaderNodeMath")
mixf.operation = "MULTIPLY_ADD"
mixf.inputs[2].default_value = -0.15
ln.links.new(wob.outputs["Fac"], mixf.inputs[1])
ln.links.new(grad.outputs["Fac"], mixf.inputs[0])
cr = ln.nodes.new("ShaderNodeValToRGB")
cr.color_ramp.elements[0].color = (0.2, 0.09, 0.035, 1)
cr.color_ramp.elements[0].position = 0.12
cr.color_ramp.elements[1].color = (0.86, 0.74, 0.58, 1)
cr.color_ramp.elements[1].position = 0.3
ln.links.new(mixf.outputs[0], cr.inputs[0])
ln.links.new(cr.outputs[0], lb.inputs["Base Color"])
coffee.data.materials.append(latte)

# A croissant on a side plate, behind the book.
PLATE_AT = Vector((-0.12, 0.22))
if side_plate:
    lo, hi = bounds(side_plate)
    k = 0.19 / max(hi.x - lo.x, 0.01)
    for o in side_plate:
        o.scale = [s * k for s in o.scale]
    bpy.context.view_layer.update()
    place(side_plate, PLATE_AT.x, PLATE_AT.y, 0.0)
else:
    side_plate = [lathe("side plate", [(0.0, 0.0), (0.07, 0.0), (0.095, 0.01), (0.092, 0.012), (0.0, 0.006)], porcelain)]
    place(side_plate, PLATE_AT.x, PLATE_AT.y, 0.0)
croissant = import_model("croissant")
if croissant:
    lo, hi = bounds(croissant)
    k = 0.14 / max(hi.x - lo.x, hi.y - lo.y, 0.01)
    for o in croissant:
        o.scale = [s * k for s in o.scale]
    bpy.context.view_layer.update()
    place(croissant, PLATE_AT.x + 0.005, PLATE_AT.y, surface_below(side_plate, PLATE_AT.x, PLATE_AT.y, 0.008), math.radians(-30))

DUVET_TOP = 0.0  # where the book rests, and where falling things settle

# ---------- books ----------
paper = image_material("paper", os.path.join(ART, "edge.png"), 0.9)
hero = make_book("book", BW, BH, BT, [
    image_material("front", os.path.join(ART, "front.png")),
    image_material("back", os.path.join(ART, "back.png")),
    image_material("spine", os.path.join(ART, "spine.png")),
    paper,
])
# Lying face up on the table, turned a little towards the coffee.
hero.rotation_euler = Euler((0, 0, BOOK_YAW), "XYZ")
hero.location = (BOOK_AT.x, BOOK_AT.y, BT / 2 + 0.0005)
bpy.context.view_layer.update()

# ---------- light ----------
world = bpy.data.worlds.new("world")
scene.world = world
world.use_nodes = True
wn = world.node_tree
bg = wn.nodes["Background"]
# The café itself, all round: lamps, shelves and chairs, soft behind the table.
SKY_TURN = 200
SKY, sky_path = first_hdri(["comfy_cafe", "cafe_in_paris", "anniversary_lounge", "rooitou_park"])
if sky_path:
    env = wn.nodes.new("ShaderNodeTexEnvironment")
    env.image = bpy.data.images.load(sky_path)
    mapping = wn.nodes.new("ShaderNodeMapping")
    coord = wn.nodes.new("ShaderNodeTexCoord")
    mapping.inputs["Rotation"].default_value = (0, 0, math.radians(SKY_TURN))
    wn.links.new(coord.outputs["Generated"], mapping.inputs[0])
    wn.links.new(mapping.outputs[0], env.inputs[0])
    wn.links.new(env.outputs[0], bg.inputs[0])
    bg.inputs[1].default_value = 1.0
else:
    bg.inputs[0].default_value = (0.35, 0.27, 0.2, 1)

# Daylight from a big window at the left: the key light on the table.
sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
sun.data.energy = 2.2
sun.data.color = (1, 0.93, 0.84)
sun.data.angle = math.radians(6)
sun.rotation_euler = (math.radians(50), 0, math.radians(-70))
col.objects.link(sun)
fill = bpy.data.objects.new("window", bpy.data.lights.new("window", "AREA"))
fill.data.energy = 90
fill.data.size = 1.4
fill.data.color = (0.98, 0.96, 0.92)
fill.location = Vector((-1.4, -0.2, 0.8))
fill.rotation_euler = (Vector((0, 0, 0.05)) - fill.location).to_track_quat("-Z", "Y").to_euler()
col.objects.link(fill)

# ---------- camera ----------
cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
col.objects.link(cam)
scene.camera = cam
centre = hero.matrix_world.translation.copy()
VIEWS = {
    # where the camera sits, what it looks at, lens (mm), aperture
    # Seated at the table: the book, the coffee beside it, the café soft behind.
    "close": (centre + Vector((0.04, -0.42, 0.3)), centre + Vector((0.03, 0.05, 0.0)), 50, 4.0),
    "above": (centre + Vector((0.05, 0.05, 0.62)), centre + Vector((0.05, 0.05, 0.0)), 50, 8.0),
}
pos, look, lens, fstop = VIEWS.get(SHOT, VIEWS["close"])
cam.location = pos
up = "Y"
cam.rotation_euler = (look - pos).to_track_quat("-Z", up).to_euler()
if SHOT == "above":
    cam.rotation_euler = Euler((0, 0, 0), "XYZ")
cam.data.lens = lens
cam.data.sensor_width = 36
cam.data.dof.use_dof = True
cam.data.dof.focus_distance = (centre - pos).length
cam.data.dof.aperture_fstop = fstop
from bpy_extras.object_utils import world_to_camera_view  # noqa: E402

scene.render.resolution_x, scene.render.resolution_y = 1440, 1800
bpy.context.view_layer.update()
for label, objs in (("book", [hero]), ("cup", cup)):
    pts = [world_to_camera_view(scene, cam, o.matrix_world @ Vector(c)) for o in objs for c in o.bound_box]
    log("frame", label, "x", round(min(p.x for p in pts), 2), round(max(p.x for p in pts), 2), "y", round(min(p.y for p in pts), 2), round(max(p.y for p in pts), 2))
if os.environ.get("FRAMING"):
    sys.exit(0)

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
scene.view_settings.exposure = 0.6
os.makedirs(OUT, exist_ok=True)
scene.cycles.transparent_max_bounces = 24
EXPOSURE = scene.view_settings.exposure
SAMPLES = scene.cycles.samples
NAME = f"cafe-{SHOT}"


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
# Composition study: the same table seen several ways, small, to choose from.
VARIANTS = [
    # name, camera, looks at (both from the book's centre), lens, aperture
    # Seated, the café soft behind; the book is the subject in each.
    ("A seated, centred", (0.0, -0.44, 0.3), (-0.02, 0.04, 0.0), 50, 3.2),
    ("B seated, coffee beside", (0.08, -0.5, 0.34), (0.04, 0.07, 0.0), 60, 3.5),
    ("C low, café behind", (0.02, -0.46, 0.12), (0.0, 0.1, 0.03), 50, 2.8),
    ("D tight portrait", (0.0, -0.6, 0.42), (-0.02, 0.02, 0.0), 85, 4.0),
    ("E flat lay centred", (0.04, 0.05, 0.6), (0.04, 0.05, 0.0), 50, 8.0),
    ("F three-quarter high", (0.22, -0.34, 0.42), (0.02, 0.04, 0.0), 50, 5.0),
]
if SHOT == "variants":
    scene.cycles.samples = 64
    for i, (label, at, aim, mm, fs) in enumerate(VARIANTS):
        p, l = centre + Vector(at), centre + Vector(aim)
        cam.location = p
        cam.rotation_euler = Euler((0, 0, 0), "XYZ") if at[2] > 0.55 and abs(at[1] - aim[1]) < 0.01 else (l - p).to_track_quat("-Z", "Y").to_euler()
        cam.data.lens = mm
        cam.data.dof.focus_distance = (centre - p).length
        cam.data.dof.aperture_fstop = fs
        bpy.context.view_layer.update()
        pts = [world_to_camera_view(scene, cam, hero.matrix_world @ Vector(c)) for c in hero.bound_box]
        log("variant", label, "book x", round(min(q.x for q in pts), 2), round(max(q.x for q in pts), 2), "y", round(min(q.y for q in pts), 2), round(max(q.y for q in pts), 2))
        scene.render.filepath = os.path.join(OUT, f"cafe-var-{i}.jpg")
        scene.render.image_settings.file_format = "JPEG"
        bpy.ops.render.render(write_still=True)
    sys.exit(0)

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
    # Lying, the two share a centre and an underside.
    slab.location = book.matrix_world.translation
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
            "book": {"matrix": rows(book.matrix_world), "size": [BW, BH, BT], "pose": "lying"},
            "slab": {"matrix": rows(slab.matrix_world), "size": [SW, SH, BT]},
            "sun": {"direction": list(sun_dir), "colour": list(sun.data.color), "energy": sun.data.energy},
            "sky": {"asset": SKY, "turn": SKY_TURN, "strength": bg.inputs[1].default_value, "sun": sky_sun},
            "film": {"size": FILM, "low": FILM_LOW, "stops": FILM_STOPS},
            "dof": {"focus": cam.data.dof.focus_distance, "fstop": cam.data.dof.aperture_fstop, "lens": cam.data.lens, "sensor": cam.data.sensor_width},
            # Anything falling settles on the table.
            "grass": {"top": DUVET_TOP + 0.01},
        },
        open(os.path.join(OUT, f"{NAME}.json"), "w"),
        indent=1,
    )
    log("layers written")


