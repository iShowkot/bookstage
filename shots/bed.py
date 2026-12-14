"""Composed shot 3: a cosy morning in bed.

The writer's book lies on a rumpled linen duvet; a knitted throw across the
foot of the bed, tea in a china cup on a carved wooden plate, pillows and a
lit candle out of focus behind, morning sun through a window in long soft
stripes. Fabrics settle by cloth simulation. Poly Haven scans and textures
(CC0) where they can be fetched, plain stand-ins otherwise; Cycles.
Usage: python bed.py -- <shot> [scale] [layers]
  shot   close | above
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



# ---------- the bed ----------
# Metres. The mattress top is at z = 0; the bed runs along y, headboard at +y.
MATTRESS = (1.6, 2.0, 0.24)
HEAD_Y = 0.78  # where the pillows meet the headboard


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


LINEN = first_texture(["rough_linen", "stretch_poplin", "cotton_jersey", "waffle_pique_cotton"])
KNIT = first_texture(["knitted_fleece", "jersey_melange", "curly_teddy_natural", "polar_fleece"])
VELVET = first_texture(["velour_velvet", "scuba_suede", "ribbed_corduroy"])
WOOD = first_texture(["dark_wood", "wood_table_001", "fine_grained_wood", "brown_planks_03"])
PLASTER = first_texture(["beige_wall_001", "painted_plaster_wall", "plastered_wall_04", "white_plaster_02"])
linen_mat = scanned_material("linen", LINEN, scale=3.2, rough=0.9, colour=(0.86, 0.8, 0.7))
knit_mat = scanned_material("knit", KNIT, scale=2.4, rough=0.95, colour=(0.72, 0.62, 0.48))
velvet_mat = scanned_material("velvet", VELVET, scale=3.0, rough=0.8, colour=(0.33, 0.4, 0.31))
cream_mat = scanned_material("cream", LINEN, scale=4.0, rough=0.9, colour=(0.8, 0.74, 0.64))
wood_mat = scanned_material("wood", WOOD, tint=(0.75, 0.62, 0.5), scale=1.2, rough=0.55)
wall_mat = scanned_material("wall", PLASTER, tint=(0.95, 0.9, 0.82), scale=0.6, rough=0.95)

mattress = box("mattress", MATTRESS, (0, 0, -MATTRESS[2] / 2), linen_mat, 0.05)
headboard = box("headboard", (1.7, 0.08, 1.0), (0, HEAD_Y + 0.22, 0.3), velvet_mat, 0.03)
wall = box("wall", (6, 0.05, 3.5), (0, HEAD_Y + 0.4, 0.8), wall_mat, 0)
floor = box("floor", (6, 6, 0.05), (0, 0, -0.5), wood_mat, 0)
# A bedside table at the right, a little behind.
table = box("bedside", (0.45, 0.42, 0.5), (1.08, 0.45, -0.15), wood_mat, 0.01)


def cloth_sheet(name, size, grid, loc, rot=(0, 0, 0), mass=0.3, bend=0.4, frames=60, colliders=(), crumple=0.0, seed=0, grow=0.0):
    """A sheet of fabric dropped and left to settle; returns the settled mesh."""
    bpy.ops.mesh.primitive_grid_add(x_subdivisions=grid[0], y_subdivisions=grid[1], size=1, location=loc, rotation=rot)
    ob = bpy.context.object
    ob.name = name
    ob.scale = (size[0], size[1], 1)
    bpy.ops.object.transform_apply(scale=True, rotation=True)
    r = random.Random(seed)
    if crumple:
        # Loose fabric is never laid flat: a few soft ripples before it falls.
        waves = [(r.uniform(2, 7), r.uniform(0, math.tau), r.uniform(0, math.tau)) for _ in range(5)]
        for v in ob.data.vertices:
            v.co.z += crumple * sum(math.sin(f * (v.co.x * math.cos(a) + v.co.y * math.sin(a)) + p) for f, a, p in waves) / 5
    for c in colliders:
        if not any(m.type == "COLLISION" for m in c.modifiers):
            c.modifiers.new("collide", "COLLISION")
        c.collision.thickness_outer = 0.004
        c.collision.cloth_friction = 8
    mod = ob.modifiers.new("cloth", "CLOTH")
    s = mod.settings
    s.quality = 6
    s.mass = mass
    s.tension_stiffness = 12
    s.compression_stiffness = 12
    s.shear_stiffness = 8
    s.bending_stiffness = bend
    s.air_damping = 2
    # More fabric than room: it has to fold.
    s.shrink_min = -grow
    mod.collision_settings.distance_min = 0.004
    mod.collision_settings.collision_quality = 3
    mod.point_cache.frame_start = 1
    mod.point_cache.frame_end = frames
    if os.environ.get("FRAMING"):
        frames = 2  # framing check only
    for f in range(1, frames + 1):
        scene.frame_set(f)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.modifier_apply(modifier="cloth")
    scene.frame_set(1)
    return ob


# The duvet: a sheet larger than the mattress, falling over it and over a few
# soft lumps (where it is bunched up), so it settles in real folds.
lumps = []
# Soft mounds on the mattress: where the duvet is bunched up underneath.
for x, y, s in [(-0.5, -0.3, 0.13), (0.52, 0.22, 0.16), (-0.25, 0.45, 0.12), (0.58, -0.5, 0.12), (0.2, -0.62, 0.09), (-0.62, 0.15, 0.1)]:
    bpy.ops.mesh.primitive_uv_sphere_add(radius=s, location=(x, y, 0))
    l = bpy.context.object
    l.scale = (1.5, 1.0, 0.4)
    lumps.append(l)
duvet = cloth_sheet("duvet", (2.1, 2.1), (200, 200), (0, -0.05, 0.16), mass=0.4, bend=0.15, frames=80,
                    colliders=[mattress, *lumps], crumple=0.03, seed=3, grow=0.07)
for l in lumps:
    bpy.data.objects.remove(l)
duvet.data.materials.append(linen_mat)

def rumple(ob, mounds, creases, scale, seed, stretch=2.2):
    """Fabric that has been slept under: broad soft mounds and the sharper
    creases where it bunched, pushed out along each vertex's normal."""
    from mathutils import noise

    off = Vector((seed * 13.1, seed * 7.7, seed * 3.3))
    ob.data.update()
    for v in ob.data.vertices:
        p = ob.matrix_world @ v.co
        q = Vector((p.x * scale, p.y * scale, 0)) + off
        m = noise.noise(q * 0.9) * mounds
        # Creases: thin ridges where the noise crosses zero, stretched one way.
        c1 = 1 - abs(noise.noise(Vector((q.x * stretch, q.y, 1.7)) * 2.2))
        c2 = 1 - abs(noise.noise(Vector((q.x, q.y * stretch, 4.1)) * 2.6))
        c = (c1 ** 4) * 0.65 + (c2 ** 4) * 0.45
        v.co += v.normal * (m + c * creases)
    ob.data.update()


rumple(duvet, 0.03, 0.016, 2.2, 3)

# Where the book rests, its weight presses the duvet flat.
BOOK_AT = Vector((-0.06, -0.12))
BOOK_YAW = math.radians(-9)


def under_book(x, y, grow=0.0):
    p = Vector((x, y)) - BOOK_AT
    c, s = math.cos(-BOOK_YAW), math.sin(-BOOK_YAW)
    u, v = p.x * c - p.y * s, p.x * s + p.y * c
    du = max(0.0, abs(u) - (0.16 / 2 + grow))
    dv = max(0.0, abs(v) - (0.235 / 2 + grow))
    return math.hypot(du, dv)


inside = [v for v in duvet.data.vertices if under_book(v.co.x, v.co.y) == 0]
rest = sorted(v.co.z for v in inside)[len(inside) // 3] if inside else 0.02
for v in duvet.data.vertices:
    d = under_book(v.co.x, v.co.y)
    k = 1 - min(1.0, d / 0.06)  # flat under the book, easing out over 6 cm
    k = k * k * (3 - 2 * k)
    v.co.z += (rest - v.co.z) * k
duvet.data.update()
sol = duvet.modifiers.new("thick", "SOLIDIFY")
sol.thickness = 0.02
sol.offset = -1
sub = duvet.modifiers.new("smooth", "SUBSURF")
sub.levels = sub.render_levels = 1
bpy.ops.object.select_all(action="DESELECT")
duvet.select_set(True)
bpy.context.view_layer.objects.active = duvet
bpy.ops.object.shade_smooth()
DUVET_TOP = rest + 0.001

# A knitted throw across the foot of the bed, coming in from the lower left.
throw = cloth_sheet("throw", (0.9, 0.65), (90, 66), (-0.5, -0.05, rest + 0.14), rot=(0, 0, math.radians(62)),
                    mass=0.6, bend=0.8, frames=60, colliders=[duvet], crumple=0.04, seed=8, grow=0.1)
rumple(throw, 0.02, 0.03, 3.0, 8, stretch=3.0)
# A knitted edge rolls under a little rather than ending in a cut.
bm = bmesh.new()
bm.from_mesh(throw.data)
bm.verts.ensure_lookup_table()
ring = {v.index: 0 for v in bm.verts if v.is_boundary}
front = list(ring)
for d in range(1, 4):
    nxt = []
    for i in front:
        for e in bm.verts[i].link_edges:
            o = e.other_vert(bm.verts[i]).index
            if o not in ring:
                ring[o] = d
                nxt.append(o)
    front = nxt
bm.normal_update()
for i, d in ring.items():
    v = bm.verts[i]
    v.co -= v.normal * 0.006 * (1 - d / 4)
bm.to_mesh(throw.data)
bm.free()
throw.data.materials.append(knit_mat)
t_sol = throw.modifiers.new("thick", "SOLIDIFY")
t_sol.thickness = 0.007
t_sub = throw.modifiers.new("smooth", "SUBSURF")
t_sub.levels = t_sub.render_levels = 1
bpy.ops.object.select_all(action="DESELECT")
throw.select_set(True)
bpy.context.view_layer.objects.active = throw
bpy.ops.object.shade_smooth()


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
    lo, hi = bounds(objs)
    pivot = Vector(((lo.x + hi.x) / 2, (lo.y + hi.y) / 2, lo.z))
    from mathutils import Matrix

    m = Matrix.Translation(Vector((x, y, z))) @ Matrix.Rotation(yaw, 4, "Z") @ Matrix.Translation(-pivot)
    for o in objs:
        o.matrix_world = m @ o.matrix_world


def lathe(name, profile, mat, segments=64):
    """A turned object (cup, saucer) from (radius, height) points."""
    bm = bmesh.new()
    rings = []
    for r, z in profile:
        ring = [bm.verts.new((r * math.cos(a), r * math.sin(a), z)) for a in (i * math.tau / segments for i in range(segments))]
        rings.append(ring)
    for a, b in zip(rings, rings[1:]):
        for i in range(segments):
            j = (i + 1) % segments
            bm.faces.new((a[i], a[j], b[j], b[i]))
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    col.objects.link(ob)
    me.materials.append(mat)
    for p in me.polygons:
        p.use_smooth = True
    return ob


porcelain = plain("porcelain", (0.9, 0.88, 0.84), 0.12)

# Tea on a carved wooden plate, to the right of the book.
TRAY_AT = Vector((0.15, 0.1))
plate = import_model("carved_wooden_plate")
if not plate:
    plate = [lathe("plate", [(0.0, 0.0), (0.12, 0.0), (0.14, 0.012), (0.135, 0.016), (0.11, 0.006), (0.0, 0.006)], wood_mat)]
plate_lo, plate_hi = bounds(plate)
k = 0.3 / max(plate_hi.x - plate_lo.x, plate_hi.y - plate_lo.y)  # about 30 cm across
for o in plate:
    o.scale = [s * k for s in o.scale]
bpy.context.view_layer.update()
place(plate, TRAY_AT.x, TRAY_AT.y, DUVET_TOP + 0.004, math.radians(15))
plate_top = bounds(plate)[1].z

tea = import_model("tea_set_01")
cup = [o for o in tea if "cup" in o.name.lower()][:1]
saucer = [o for o in tea if "saucer" in o.name.lower() or "plate" in o.name.lower()][:1]
for o in tea:
    if o not in cup + saucer:
        bpy.data.objects.remove(o)
if not cup:
    cup = [lathe("cup", [(0.0, 0.0), (0.028, 0.0), (0.032, 0.006), (0.043, 0.05), (0.046, 0.062), (0.043, 0.062), (0.04, 0.052), (0.03, 0.012), (0.0, 0.01)], porcelain)]
if not saucer:
    saucer = [lathe("saucer", [(0.0, 0.0), (0.05, 0.0), (0.07, 0.008), (0.075, 0.014), (0.072, 0.015), (0.06, 0.009), (0.0, 0.007)], porcelain)]
bpy.context.view_layer.update()
place(saucer, TRAY_AT.x + 0.01, TRAY_AT.y + 0.02, plate_top - 0.012)
# The cup's foot sits in the saucer's well: find that surface by looking down at it.
bpy.context.view_layer.update()
s_lo, s_hi = bounds(saucer)
sx, sy = (s_lo.x + s_hi.x) / 2, (s_lo.y + s_hi.y) / 2
hit, where, *_ = scene.ray_cast(bpy.context.evaluated_depsgraph_get(), Vector((sx, sy, s_hi.z + 0.2)), Vector((0, 0, -1)))
well = where.z if hit else s_lo.z + 0.004
log("saucer well", round(well - s_lo.z, 4), "rim", round(s_hi.z - s_lo.z, 4))
place(cup, sx, sy, well + 0.0005, math.radians(40))
c_lo, c_hi = bounds(cup)
# Tea, a little below the rim: amber, clear enough to catch the light.
tea_mat = bpy.data.materials.new("tea")
tea_mat.use_nodes = True
tb = tea_mat.node_tree.nodes["Principled BSDF"]
tb.inputs["Base Color"].default_value = (0.09, 0.025, 0.006, 1)
tb.inputs["Roughness"].default_value = 0.02
# The tea fills the bowl a little below the rim: measure the rim itself
# (the highest ring of the cup's vertices), not the cup with its handle.
bpy.context.view_layer.update()
wv = [o.matrix_world @ v.co for o in cup for v in o.data.vertices]
top = max(p.z for p in wv)
rim = [p for p in wv if p.z > top - 0.003]
cx = sum(p.x for p in rim) / len(rim)
cy = sum(p.y for p in rim) / len(rim)
dists = sorted(math.hypot(p.x - cx, p.y - cy) for p in rim)
radius = dists[len(dists) // 4] * 0.93  # the inner side of the rim
depth = top - min(p.z for p in wv)
bpy.ops.mesh.primitive_cylinder_add(radius=radius, depth=0.002, vertices=64, location=(cx, cy, top - depth * 0.2))
liquid = bpy.context.object
liquid.data.materials.append(tea_mat)
log('cup rim', round(dists[len(dists) // 4], 4), 'depth', round(depth, 4), 'tea radius', round(radius, 4))

# Pillows against the headboard, out of focus behind everything.
pillows = import_model("throw_pillows_01")
if pillows:
    lo, hi = bounds(pillows)
    k = 1.2 / max(hi.x - lo.x, 0.01)
    for o in pillows:
        o.scale = [s * k for s in o.scale]
    bpy.context.view_layer.update()
    place(pillows, -0.05, HEAD_Y - 0.12, DUVET_TOP - 0.01)
    # Quiet fabrics, so the eye stays on the book.
    for o, m in zip(pillows, [velvet_mat, cream_mat]):
        o.data.materials.clear()
        o.data.materials.append(m)
else:
    for x in (-0.38, 0.38):
        p = box("pillow", (0.62, 0.18, 0.42), (x, HEAD_Y - 0.08, 0.2), linen_mat, 0.08)
        p.rotation_euler.x = math.radians(-18)

# On the bedside table: a plant and a lit candle, glowing out of focus.
plant = import_model("potted_plant_02") or import_model("potted_plant_01")
if plant:
    lo, hi = bounds(plant)
    k = 0.45 / max(hi.z - lo.z, 0.01)
    for o in plant:
        o.scale = [s * k for s in o.scale]
    bpy.context.view_layer.update()
    place(plant, 1.18, 0.55, 0.1)
stick = import_model("wooden_candlestick")
flame_at = Vector((0.95, 0.35, 0.3))
if stick:
    lo, hi = bounds(stick)
    k = 0.2 / max(hi.z - lo.z, 0.01)
    for o in stick:
        o.scale = [s * k for s in o.scale]
    bpy.context.view_layer.update()
    place(stick, 0.95, 0.35, 0.1)
    flame_at = Vector((0.95, 0.35, bounds(stick)[1].z + 0.04))
wax = plain("wax", (0.92, 0.88, 0.78), 0.4)
bpy.ops.mesh.primitive_cylinder_add(radius=0.012, depth=0.07, location=flame_at - Vector((0, 0, 0.035)))
bpy.context.object.data.materials.append(wax)
glow = bpy.data.materials.new("flame")
glow.use_nodes = True
gn = glow.node_tree.nodes
em = gn.new("ShaderNodeEmission")
em.inputs["Color"].default_value = (1.0, 0.55, 0.18, 1)
em.inputs["Strength"].default_value = 40
glow.node_tree.links.new(em.outputs[0], gn["Material Output"].inputs["Surface"])
bpy.ops.mesh.primitive_uv_sphere_add(radius=0.007, location=flame_at + Vector((0, 0, 0.012)))
flame = bpy.context.object
flame.scale = (1, 1, 2.2)
flame.data.materials.append(glow)
candle_light = bpy.data.objects.new("candle", bpy.data.lights.new("candle", "POINT"))
candle_light.data.energy = 6
candle_light.data.color = (1, 0.6, 0.25)
candle_light.data.shadow_soft_size = 0.01
candle_light.location = flame_at + Vector((0, 0, 0.012))
col.objects.link(candle_light)

# ---------- books ----------
paper = image_material("paper", os.path.join(ART, "edge.png"), 0.9)
hero = make_book("book", BW, BH, BT, [
    image_material("front", os.path.join(ART, "front.png")),
    image_material("back", os.path.join(ART, "back.png")),
    image_material("spine", os.path.join(ART, "spine.png")),
    paper,
])
# Lying face up on the duvet; the cover's top towards the pillows.
hero.rotation_euler = Euler((0, 0, BOOK_YAW), "XYZ")
hero.location = (BOOK_AT.x, BOOK_AT.y, DUVET_TOP + BT / 2 + 0.001)
bpy.context.view_layer.update()

# ---------- light ----------
world = bpy.data.worlds.new("world")
scene.world = world
world.use_nodes = True
wn = world.node_tree
bg = wn.nodes["Background"]
SKY_TURN = 0
SKY, sky_path = first_hdri(["comfy_cafe", "anniversary_lounge", "brown_photostudio_02", "cabin", "rooitou_park"])
if sky_path:
    env = wn.nodes.new("ShaderNodeTexEnvironment")
    env.image = bpy.data.images.load(sky_path)
    wn.links.new(env.outputs[0], bg.inputs[0])
    bg.inputs[1].default_value = 0.12
else:
    bg.inputs[0].default_value = (0.5, 0.45, 0.4, 1)

# Morning sun through a window at the left: low, warm, and broken by the
# window's bars into long soft stripes across the bed.
sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
sun.data.energy = 9
sun.data.color = (1, 0.84, 0.64)
sun.data.angle = math.radians(1.2)
sun.rotation_euler = (math.radians(58), 0, math.radians(-62))
col.objects.link(sun)
to_sun = sun.matrix_world.to_quaternion() @ Vector((0, 0, 1))
frame_mat = plain("window frame", (0.2, 0.2, 0.2))
win_c = Vector((0.05, -0.05, DUVET_TOP)) + to_sun * 1.3
from mathutils import Matrix  # noqa: E402

basis = to_sun.to_track_quat("Z", "Y").to_matrix()
# Each bar is placed between the sun and the spot on the bed its shadow
# should cross: over the throw at the left, and between book and tea.
bars = []
for gx, gy in [(-0.34, -0.06), (0.17, -0.2)]:
    p = Vector((gx, gy, DUVET_TOP)) + to_sun * 0.9
    bar = box("window bar", (0.07, 1.8, 0.04), p, frame_mat, 0)
    bar.rotation_euler = basis.to_euler()
    bar.visible_camera = False
    bars.append(bar)
# A soft fill from the window, so the shade side is not black.
fill = bpy.data.objects.new("window glow", bpy.data.lights.new("window glow", "AREA"))
fill.data.energy = 14
fill.data.size = 1.6
fill.data.color = (1, 0.93, 0.84)
fill.location = Vector((-1.6, -0.3, 0.9))
fill.rotation_euler = (Vector((0, 0, 0.05)) - fill.location).to_track_quat("-Z", "Y").to_euler()
col.objects.link(fill)

# ---------- camera ----------
cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
col.objects.link(cam)
scene.camera = cam
centre = hero.matrix_world.translation.copy()
VIEWS = {
    # where the camera sits, what it looks at, lens (mm), aperture
    # Sitting on the bed: the book, the tea beside it, pillows soft behind.
    "close": (centre + Vector((0.08, -0.6, 0.5)), centre + Vector((0.07, 0.07, 0.0)), 50, 4.5),
    # Straight down: the flat lay, book and tea and the throw's edge.
    # Chosen from the composition study (E): straight down, the book centred,
    # the throw's diagonal leading in, the carved plate as a quiet frame.
    "above": (centre + Vector((0.03, 0.04, 0.6)), centre + Vector((0.03, 0.04, 0.0)), 50, 8.0),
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
NAME = f"bed-{SHOT}"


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
# Composition study: the same bed seen several ways, small, to choose from.
VARIANTS = [
    # name, camera, looks at (both from the book's centre), lens, aperture
    ("A hero centred", (0.03, -0.34, 0.3), (0.02, 0.03, 0.0), 50, 4.0),
    ("B diagonal thirds", (0.1, -0.44, 0.36), (0.09, 0.1, 0.0), 60, 4.0),
    ("C low and close", (0.04, -0.4, 0.15), (0.03, 0.06, 0.02), 50, 4.0),
    ("D portrait tight", (0.02, -0.56, 0.46), (0.01, 0.02, 0.0), 85, 4.5),
    ("E flat lay centred", (0.03, 0.04, 0.6), (0.03, 0.04, 0.0), 50, 8.0),
    ("F flat lay thirds", (0.09, 0.08, 0.72), (0.09, 0.08, 0.0), 50, 8.0),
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
        scene.render.filepath = os.path.join(OUT, f"bed-var-{i}.jpg")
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
            # Anything falling settles on the duvet.
            "grass": {"top": DUVET_TOP + 0.01},
        },
        open(os.path.join(OUT, f"{NAME}.json"), "w"),
        indent=1,
    )
    log("layers written")

