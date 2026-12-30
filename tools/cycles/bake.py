"""Portable Cycles diffuse-light bake for the AlltagJS prop hall."""
import argparse
import gzip
import json
from pathlib import Path
import sys

import numpy as np

HERE = Path(__file__).resolve().parent
LIMITS = {"floor": 1150000, "shell": 1660000, "props": 1510000, "probes": 8000}


def encode(part, meta, rgb):
    """Sqrt-encoded linear light, lower row first. No display transform."""
    if not np.isfinite(rgb).all() or np.max(rgb) < 0.015:
        raise ValueError(f"{part}: empty or invalid light")
    shape = meta["sizes"][part]
    header = dict(version=1, stamp=meta["stamp"], part=part, size=shape)
    if part == "props":
        header["ranges"] = meta["ranges"]
    elif part == "probes":
        header["sites"] = meta["sites"]
        header["size"] = [6, len(meta["sites"])]
    w, h = header["size"]
    if rgb.shape != (h, w, 3):
        raise ValueError(f"{part}: incorrect colour buffer size")
    # Keep full precision whenever it fits. Rounding the noisiest low bits
    # before compression is especially useful on the flat plaster and wood.
    values = np.sqrt(np.clip(rgb, 0, 3.0) / 3.0)
    for bits in (8, 7, 6, 5, 4):
        levels = (1 << bits) - 1
        data = np.rint(np.rint(values * levels) * (255 / levels)).astype(np.uint8)
        delta = data.copy()
        delta[:, 1:] -= data[:, :-1]
        info = json.dumps(dict(header, bits=bits), separators=(",", ":")).encode("ascii")
        payload = gzip.compress(info + b"\n" + delta.tobytes(), compresslevel=7, mtime=0)
        if len(payload) <= LIMITS[part]:
            print(f"{part}: {w}x{h}, {bits} bits per channel, {len(payload)} bytes", flush=True)
            return payload
    raise ValueError(f"{part}: excessive lighting noise for transfer budget")


def probe_average(values, tile):
    h, w, _ = values.shape
    patches = values.reshape(h // tile, tile, w // tile, tile, 3)
    margin = tile // 4
    return patches[:, margin:-margin, :, margin:-margin, :].mean(axis=(1, 3))


def vertex_atlas(values, index, vertices, width, height):
    # No UV distortion on fine wires or spokes. Average only corners sharing
    # the exact packed vertex index, never across a material or normal seam.
    result = np.zeros((height * width, 3), dtype=np.float32)
    count = np.bincount(index, minlength=vertices)
    for c in range(3):
        total = np.bincount(index, values[:, c], minlength=vertices)
        result[:vertices, c] = total / np.maximum(count, 1)
    return result.reshape(height, width, 3)


def receiver(bpy, obj, part, width, height):
    """Return a reader for a float image or the fixed props' corner colours."""
    mesh = obj.data
    if part == "props":
        colours = mesh.color_attributes
        attr = colours.new(name="Bounce", type="FLOAT_COLOR", domain="CORNER")
        colours.active_color_index = colours.find(attr.name)
        if colours.active_color.name != "Bounce":
            raise RuntimeError("Could not activate bounce layer")
        index = np.empty(len(mesh.loops), dtype=np.int32)
        mesh.loops.foreach_get("vertex_index", index)

        def read():
            pixels = np.empty(4 * len(index), dtype=np.float32)
            mesh.color_attributes["Bounce"].data.foreach_get("color", pixels)
            return vertex_atlas(pixels.reshape(-1, 4), index, len(mesh.vertices), width, height)
        return read, "VERTEX_COLORS"

    image = bpy.data.images.new("Bounce", width=width, height=height, alpha=True, float_buffer=True)
    image.colorspace_settings.name = "Non-Color"
    nodes = obj.active_material.node_tree.nodes
    node = nodes.new("ShaderNodeTexImage")
    node.image = image
    nodes.active = node

    def read():
        pixels = np.empty(4 * width * height, dtype=np.float32)
        image.pixels.foreach_get(pixels)
        return pixels.reshape(height, width, 4)[:, :, :3].copy()
    return read, "IMAGE_TEXTURES"


def diffuse(bpy, name):
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    tree = material.node_tree
    tree.nodes.clear()
    matte = tree.nodes.new("ShaderNodeBsdfDiffuse")
    if name != "probes":
        tint = tree.nodes.new("ShaderNodeAttribute")
        tint.attribute_name = "pigment"
        tree.links.new(tint.outputs["Vector"], matte.inputs["Color"])
    else:
        matte.inputs["Color"].default_value = (1, 1, 1, 1)
    output = tree.nodes.new("ShaderNodeOutputMaterial")
    tree.links.new(matte.outputs[0], output.inputs["Surface"])
    return material


def lighting(bpy, scene, light):
    from mathutils import Vector
    world = bpy.data.worlds.new("Sky outside the windows")
    world.use_nodes = True
    sky = next(node for node in world.node_tree.nodes if node.type == "BACKGROUND")
    sky.inputs["Color"].default_value = (*light["sky"], 1)
    sky.inputs["Strength"].default_value = 1.0
    scene.world = world
    data = bpy.data.lights.new("Late sun", type="SUN")
    data.color = light["color"]
    data.energy = light["energy"]
    data.angle = light["angularDiameter"]
    sun = bpy.data.objects.new("Late sun", data)
    scene.collection.objects.link(sun)
    x, y, z = light["direction"]
    sun.rotation_euler = Vector((-x, z, -y)).to_track_quat("-Z", "Y").to_euler()
    return sun


def run(part, samples):
    import bpy
    sys.path.insert(0, str(HERE))
    from cycles_renderer import Archive, BASIS, device, log, read_mesh

    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    device(scene, False)
    scene.cycles.samples = samples
    scene.cycles.use_adaptive_sampling = False
    scene.cycles.max_bounces = 5
    scene.cycles.diffuse_bounces = 4
    scene.cycles.sample_clamp_indirect = 8.0
    scene.render.use_persistent_data = True
    src = Archive(HERE)
    meta = src.scene["bake"]
    try:
        for record in src.scene["meshes"]:
            name = record["part"]
            if name == "probes" and part != name:
                continue
            mesh = read_mesh(src, src.scene["geometries"][record["geometry"]], name)
            obj = bpy.data.objects.new(name, mesh)
            scene.collection.objects.link(obj)
            # All positions already include their packed world transforms.
            obj.matrix_world = BASIS
            mesh.materials.append(diffuse(bpy, name))
            obj.select_set(name == part)
            if name == part:
                bpy.context.view_layer.objects.active = obj
        sun = lighting(bpy, scene, src.scene["light"])
    finally:
        src.close()

    target = bpy.context.view_layer.objects.active
    if target is None or target.name != part:
        raise RuntimeError(f"No receiver for {part}")
    read, mode = receiver(bpy, target, part, *meta["sizes"][part])
    scene.render.bake.target = mode
    scene.render.bake.use_clear = True
    scene.render.bake.margin = 1
    scene.render.bake.margin_type = "EXTEND"

    # Direct skylight through the openings, then indirect sky AND sunlight.
    # No direct sun, object albedo, film haze or view transform in these maps.
    total = None
    for component in ("DIRECT", "INDIRECT"):
        sun.hide_render = component == "DIRECT"
        bpy.context.view_layer.update()
        log(f"{part}: {component}, {samples} samples")
        result = bpy.ops.object.bake(type="DIFFUSE", pass_filter={component},
                                     target=mode, use_clear=True, margin=1, margin_type="EXTEND")
        if "FINISHED" not in result:
            raise RuntimeError(f"Bake failed: {result}")
        values = read()
        total = values if total is None else total + values

    if part == "probes":
        total = probe_average(total, meta["probeTile"])
    output = HERE / "output"
    output.mkdir(exist_ok=True)
    tmp = output / (part + ".tmp")
    tmp.write_bytes(encode(part, meta, total))
    tmp.replace(output / (part + ".bin"))
    log(f"Saved output/{part}.bin")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("part", choices=LIMITS)
    parser.add_argument("--samples", type=int, default=256)
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:])
    if args.samples < 1:
        parser.error("--samples must be positive")
    run(args.part, args.samples)
