# A plain car, made with Blender's own commands in the usual ways, and with all that is easily overlooked there and that the game puts right by itself:
# names with .001 or capitals, nothing applied or everything, linked and mirrored copies, planes that face the wrong way, glass with Transmission or a
# thickness, pictures whose Alpha is connected, an armature, lamps that are made of light alone.
# tests/unit/blenderCar.test.ts and tests/e2e/cockpit.mjs try the result, car.glb. To make that again:
#   blender --background --python tests/blender/car.py
import math
import os
import bpy

R = math.radians
bpy.ops.wm.read_factory_settings(use_empty=True)


def material(name, color, transmission=0.0):
    m = bpy.data.materials.new(name)  # if there is one of that name, Blender adds .001
    m.use_nodes = True
    shader = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    shader.inputs['Base Color'].default_value = (*color, 1)
    shader.inputs['Transmission Weight'].default_value = transmission
    return m


def picture(m, pixel):
    """Gives a material an Image Texture of 32 x 32 pixels, with both of its outputs connected. `pixel` tells the color of a place from -1, -1 to 1, 1."""
    image = bpy.data.images.new(m.name, 32, 32, alpha=True)
    image.pixels = [v for j in range(32) for i in range(32) for v in pixel(i / 15.5 - 1, j / 15.5 - 1)]
    image.pack()
    texture = m.node_tree.nodes.new('ShaderNodeTexImage')
    texture.image = image
    shader = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    m.node_tree.links.new(texture.outputs['Color'], shader.inputs['Base Color'])
    m.node_tree.links.new(texture.outputs['Alpha'], shader.inputs['Alpha'])
    return m


def shining(name, color, kind):
    """A material whose Surface is another shader than Principled BSDF: Emission, or Background, which arrives without any shade."""
    m = material(name, color)
    nodes = m.node_tree.nodes
    shader = nodes.new(kind)
    shader.inputs['Color'].default_value = (*color, 1)
    nodes.remove(next(n for n in nodes if n.type == 'BSDF_PRINCIPLED'))
    m.node_tree.links.new(shader.outputs[0], next(n for n in nodes if n.type == 'OUTPUT_MATERIAL').inputs['Surface'])
    return m


def made(name, m):
    o = bpy.context.active_object
    o.name = name
    o.data.materials.append(m)
    return o


def select(*objects):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objects:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objects[-1]


def rotate(o, axis, degrees, own=False):
    select(o)
    bpy.ops.transform.rotate(value=R(degrees), orient_axis=axis, orient_type='LOCAL' if own else 'GLOBAL')


def box(name, x, y, z, m):
    """Add Cube, moved and stretched to reach from x[0] to x[1] and so on. Its scale stays as it is."""
    bpy.ops.mesh.primitive_cube_add(size=1, location=[(a + b) / 2 for a, b in (x, y, z)])
    bpy.ops.transform.resize(value=[b - a for a, b in (x, y, z)])
    return made(name, m)


def upright(name, place, size, m, lean=0.0):
    """Add Plane, R X 90, S. Its front looks ahead, away from the driver."""
    bpy.ops.mesh.primitive_plane_add(size=1, location=place)
    bpy.ops.transform.rotate(value=R(90), orient_axis='X')
    bpy.ops.transform.resize(value=(size[0], 1, size[1]))
    o = made(name, m)
    rotate(o, 'X', lean)
    return o


def linked(o, name, x):
    """Alt+D."""
    select(o)
    bpy.ops.object.duplicate(linked=True)
    copy = bpy.context.active_object
    copy.name = name
    copy.location.x = x
    return copy


def hang(parent, *children):
    """Ctrl+P, Object."""
    select(*children, parent)
    bpy.ops.object.parent_set(type='OBJECT')


paint = material('Paint', (0.05, 0.16, 0.35))
livery = picture(material('Livery', (1, 1, 1)), lambda x, y: (0.6, 0.6, 0.55, 1) if abs(x) < 0.3 else (0.05, 0.16, 0.35, 1))  # nothing of it is see-through
sticker = picture(material('Sticker', (1, 1, 1)), lambda x, y: (0.9, 0.5, 0.05, 1) if math.hypot(x, y) < 0.9 else (0, 0, 0, 0))
glass = material('Window glass', (1, 1, 1), transmission=1.0)
plastic = material('Black plastic', (0.045, 0.045, 0.045))
cloth = material('Cloth', (0.12, 0.10, 0.08))

# ---- one half of the body and of the mirrors on the doors. A Mirror modifier makes the other half
body = box('body', (0, 0.925), (-2.365, 2.535), (0.2, 0.3), paint)
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
sides = [box('Side', (0.86, 0.925), (-1, 1), (0.3, 0.95), paint), box('Hood', (0, 0.9), (-2.3, -0.8), (0.75, 0.9), livery), box('Trunk', (0, 0.9), (1.45, 2.45), (0.75, 0.95), paint),
         box('Roof', (0, 0.74), (-0.1, 1.05), (1.42, 1.46), paint), box('Brake lamp', (0.6, 0.85), (2.45, 2.46), (0.8, 0.9), shining('Brakelight', (0.8, 0.01, 0.01), 'ShaderNodeEmission')),
         box('Reversing lamp', (0.3, 0.5), (2.45, 2.46), (0.8, 0.9), shining('Reverselight', (0.5, 0.5, 0.5), 'ShaderNodeBackground'))]
side_window = upright('Side window', (0.89, 0.2, 1.18), (1.4, 0.45), glass)
rotate(side_window, 'Z', 90)
door_mirror = upright('Door mirror', (0.97, -0.42, 1.04), (0.17, 0.115), material('mirror', (0.5, 0.5, 0.5)))
for o in (body, *sides, door_mirror, side_window):
    select(o)
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    if o is side_window:
        o.modifiers.new('Solidify', 'SOLIDIFY').thickness = 0.005
    o.modifiers.new('Mirror', 'MIRROR')
windshield = upright('Windshield', (0, -0.42, 1.18), (1.5, 0.5), glass, lean=45)
rear_window = upright('Rear window', (0, 1.25, 1.18), (1.5, 0.5), glass, lean=-45)
bpy.ops.mesh.primitive_plane_add(size=0.4, location=(0.4, -1.5, 0.902))
hang(body, *sides, door_mirror, windshield, rear_window, side_window, made('Number', sticker))

# ---- the trunk is bound to an armature, as if it could be opened
bpy.ops.object.armature_add(location=(0, 1.45, 0.75))
rig, trunk = bpy.context.active_object, bpy.data.objects['Trunk']
trunk.vertex_groups.new(name=rig.data.bones[0].name).add(list(range(len(trunk.data.vertices))), 1, 'REPLACE')
trunk.modifiers.new('Armature', 'ARMATURE').object = rig

# ---- wheels: one of them, and three linked copies
bpy.ops.mesh.primitive_cylinder_add(radius=0.334, depth=0.215, vertices=24, location=(0.795, -1.415, 0.334))
bpy.ops.transform.rotate(value=R(90), orient_axis='Y')
front = made('Wheel FL', material('Tire', (0.02, 0.02, 0.02)))
linked(front, 'wheel_fr.001', -0.795)
for name, x in (('wheel_rl', 0.8), ('wheel_rr', -0.8)):
    linked(front, name, x).location.y = 1.415

# ---- the cabin. Its materials have names of their own, and there is no plain one for the view from further away
cabin = bpy.data.objects.new('Cabin', None)
bpy.context.scene.collection.objects.link(cabin)
seat = box('Seat', (0.13, 0.61), (-0.18, 0.36), (0.3, 0.52), cloth)
inside = [box('Dashboard', (-0.82, 0.82), (-0.8, -0.66), (0.62, 0.95), plastic), seat, linked(seat, 'Seat.001', -0.37)]
bpy.ops.mesh.primitive_torus_add(major_radius=0.17, minor_radius=0.015, major_segments=36, minor_segments=8, location=(0.37, -0.385, 0.922))
wheel = made('steering_wheel', plastic)
rotate(wheel, 'X', 90 + 21)  # its own Z axis is the one that it turns about
inside += [wheel, box('Mirror housing', (-0.12, 0.12), (-0.41, -0.38), (1.235, 1.305), plastic),
           upright('Mirror glass', (0, -0.37, 1.27), (0.22, 0.056), bpy.data.materials['mirror'])]

# ---- the dashboard, leaning by 15 degrees
LEAN = 15
face = material('gauge', (0.02, 0.02, 0.02))
red = material('gauge', (0.9, 0.05, 0.02))
for name, x, z, r, start in (('speed', 0.26, 0.94, 0.052, 126), ('revs', 0.48, 0.94, 0.052, 126), ('fuel', 0.34, 0.875, 0.02, 45), ('coolant', 0.40, 0.875, 0.02, 45)):
    inside.append(upright('Dial', (x, -0.64, z), (2 * r, 2 * r), face, LEAN))
    needle = upright(f'needle_{name}', (x, -0.635, z), (0.005, r), red)
    for v in needle.data.vertices:
        v.co.y += 0.35  # in edit mode: more of it above the axle than below
    rotate(needle, 'X', LEAN)
    rotate(needle, 'Z', -start, own=True)  # to the beginning of its scale
    if name in ('fuel', 'coolant'):
        select(needle)
        bpy.ops.object.make_single_user(object=False, obdata=True)
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    inside.append(needle)
inside.append(upright('Display', (0.37, -0.638, 0.945), (0.09, 0.062), material('Black glass', (0, 0, 0)), LEAN))
screen = box('Navigation', (-0.118, 0.118), (-0.61, -0.6), (0.88, 1.015), material('Screen', (0, 0, 0)))
rotate(screen, 'X', LEAN)
hang(cabin, *inside, screen)

bpy.ops.export_scene.gltf(filepath=os.path.join(os.path.dirname(os.path.abspath(__file__)), 'car.glb'), export_format='GLB', export_apply=True)
