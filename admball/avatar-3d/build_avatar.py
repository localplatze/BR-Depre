"""Build a Blender scene and GLB from avatarModel() JSON.

blender --background --factory-startup --python build_avatar.py -- model.json avatar.glb
"""
import json
import sys
from pathlib import Path

import bpy
from mathutils import Euler, Quaternion

sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.dont_write_bytecode = True
from avatar_meshes import PROFILES, boot, scalp, sculpt


def add_clips(pivots):
    """Joint rotations in WebGL space, authored at 30 fps."""
    basis = Quaternion((1, 0, 0), 1.57079632679)
    kick = {
        "chest": [(0, (0, 0, 0)), (5, (.12, .29, .08)), (9, (-.16, -.38, -.12)), (18, (0, 0, 0))],
        "armL": [(0, (0, 0, -.14)), (5, (.43, 0, -.30)), (9, (-.55, 0, -.43)), (18, (0, 0, -.14))],
        "armR": [(0, (0, 0, .14)), (5, (-.40, 0, .26)), (9, (.48, 0, .34)), (18, (0, 0, .14))],
        "forearmL": [(0, (-.12, 0, 0)), (4, (-.81, -.1, .08)), (9, (-.29, .17, -.02)), (18, (-.12, 0, 0))],
        "forearmR": [(0, (-.12, 0, 0)), (4, (-.47, .03, 0)), (11, (-.61, -.13, .14)), (18, (-.12, 0, 0))],
        "head": [(0, (0, 0, 0)), (4, (.12, -.13, -.02)), (9, (.18, .16, .06)), (18, (0, 0, 0))],
        "legL": [(0, (0, 0, 0)), (4, (-.43, 0, 0)), (7, (.12, 0, 0)), (9, (0, 0, 0)), (18, (0, 0, 0))],
        "legR": [(0, (0, 0, 0)), (5, (.58, 0, 0)), (9, (-.32, 0, 0)), (12, (-1.02, 0, 0)), (18, (0, 0, 0))],
        "shinR": [(0, (0, 0, 0)), (5, (1.18, 0, 0)), (9, (.08, 0, 0)), (12, (.25, 0, 0)), (18, (0, 0, 0))],
    }
    dive = {
        "chest": [(0, (.24, 0, 0)), (3, (.32, .12, -.15)), (11, (0, -.27, .30)), (18, (.28, 0, .25))],
        "armL": [(0, (-.48, 0, -.34)), (3, (-.27, 0, -.27)), (11, (-.52, 0, -.83)), (18, (-.58, 0, -.7))],
        "armR": [(0, (-.48, 0, .34)), (3, (-.38, 0, .44)), (11, (-.75, 0, 1.82)), (18, (-.58, 0, 1.13))],
        "forearmL": [(0, (-.54, 0, 0)), (3, (-.73, .10, -.10)), (11, (-.48, -.18, -.14)), (18, (-.96, 0, 0))],
        "forearmR": [(0, (-.54, 0, 0)), (3, (-.87, -.08, .13)), (11, (-.11, -.18, .05)), (18, (-.87, .10, .08))],
        "head": [(0, (-.17, 0, 0)), (3, (-.19, .16, .13)), (11, (-.20, .38, -.18)), (18, (-.09, .21, -.09))],
        "legL": [(0, (-.31, 0, -.12)), (3, (-.52, 0, -.12)), (11, (.17, 0, -.12)), (18, (-.27, 0, -.3))],
        "legR": [(0, (-.31, 0, .12)), (3, (-.40, 0, .22)), (11, (.02, 0, .16)), (18, (-.55, 0, .24))],
        "shinL": [(0, (.56, 0, 0)), (3, (.78, 0, 0)), (11, (.09, 0, 0)), (18, (.51, 0, 0))],
        "shinR": [(0, (.56, 0, 0)), (3, (.72, 0, 0)), (11, (.37, 0, 0)), (18, (.80, 0, 0))],
    }
    mirrored = {
        name[:-1] + {"L": "R", "R": "L"}[name[-1]] if name.endswith(("L", "R")) else name:
        [(frame, (x, -y, -z)) for frame, (x, y, z) in keys]
        for name, keys in dive.items()
    }
    for clip, joints in (("Kick", kick), ("DiveRight", dive), ("DiveLeft", mirrored)):
        for name, keys in joints.items():
            joint = pivots[name]
            joint.rotation_mode = "QUATERNION"
            for frame, rotation in keys:
                joint.rotation_quaternion = basis @ Euler(rotation, "XYZ").to_quaternion() @ basis.inverted()
                joint.keyframe_insert(data_path="rotation_quaternion", frame=frame)
            animation = joint.animation_data
            action = animation.action
            track = animation.nla_tracks.new()
            track.name = clip
            track.strips.new(clip, 0, action)
            animation.action = None
    bpy.context.scene.render.fps = 30
    bpy.context.scene.frame_set(0)


def blender_position(vector):
    x, y, z = vector
    return x, -z, y


def linear(channel):
    value = channel / 255
    return value / 12.92 if value <= 0.04045 else ((value + 0.055) / 1.055) ** 2.4


def mesh_template(shape):
    if shape == "ring":
        bpy.ops.mesh.primitive_torus_add(major_segments=24, minor_segments=8,
                                        major_radius=0.88, minor_radius=0.12)
        obj = bpy.context.object
        obj.rotation_euler.x = 1.57079632679
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=False)
    elif shape == "sphere":
        bpy.ops.mesh.primitive_uv_sphere_add(segments=20, ring_count=14)
        obj = bpy.context.object
    else:
        if shape == "boot":
            vertices, faces, uv_faces = boot()
        elif shape in ("scalp", "curls"):
            vertices, faces, uv_faces = scalp(shape == "curls")
        else:
            vertices, faces, uv_faces = sculpt(PROFILES[shape], shape, 48 if shape == "face" else 32)
        data = bpy.data.meshes.new(shape)
        data.from_pydata(vertices, [], faces)
        uvs = data.uv_layers.new(name="KitUV")
        for face, coords in zip(data.polygons, uv_faces):
            for index, uv in zip(face.loop_indices, coords):
                uvs.data[index].uv = uv
        data.update()
        obj = bpy.data.objects.new(shape, data)
        bpy.context.collection.objects.link(obj)
        bpy.context.view_layer.objects.active = obj
        subdiv = obj.modifiers.new("Smooth surface", "SUBSURF")
        subdiv.levels = 1 if shape in ("shirt", "face", "boot", "shorts", "sleeve", "pelvis", "scalp") else 0
        if subdiv.levels:
            bpy.ops.object.modifier_apply(modifier=subdiv.name)
        else:
            obj.modifiers.remove(subdiv)
    data = obj.data
    for polygon in data.polygons:
        polygon.use_smooth = True
    bpy.data.objects.remove(obj, do_unlink=True)
    return data


def main():
    source, output = map(Path, sys.argv[sys.argv.index("--") + 1:])
    model = json.loads(source.read_text(encoding="utf-8-sig"))
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete()

    materials = {}
    for name, color in model["colors"].items():
        material = bpy.data.materials.new(name)
        material.use_nodes = True
        shader = material.node_tree.nodes.get("Principled BSDF")
        rgba = (*[linear(int(color[index:index + 2], 16)) for index in (1, 3, 5)], 1)
        shader.inputs["Base Color"].default_value = rgba
        shader.inputs["Roughness"].default_value = 0.78
        material.diffuse_color = rgba
        materials[name] = material

    pivots = {}
    templates = {}
    for node in model["nodes"]:
        pivot = bpy.data.objects.new(node["name"], None)
        bpy.context.collection.objects.link(pivot)
        pivot.parent = pivots.get(node["parent"])
        pivot.location = blender_position(node["position"])
        pivot.rotation_euler.y = -node["rotation"]
        pivots[node["name"]] = pivot
        if not node["size"]:
            continue
        x, y, z = node["size"]
        shape, role = node["shape"], node["material"]
        if (shape, role) not in templates:
            data = mesh_template(shape)
            data.materials.append(materials[role])
            templates[shape, role] = data
        mesh = bpy.data.objects.new(node["name"] + "-mesh", templates[shape, role])
        bpy.context.collection.objects.link(mesh)
        mesh["avatarShape"] = shape
        mesh.parent = pivot
        mesh.location = (0, 0, 0)
        mesh.scale = (x, z, y)

    add_clips(pivots)
    bpy.ops.wm.save_as_mainfile(filepath=str(output.with_suffix(".blend").resolve()))
    bpy.ops.export_scene.gltf(filepath=str(output.resolve()), export_format="GLB",
                              export_animation_mode="NLA_TRACKS", export_extras=True)


if __name__ == "__main__":
    main()
