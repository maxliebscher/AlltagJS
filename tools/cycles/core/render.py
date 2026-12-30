"""Portable Three.js to Cycles loader. Use the script shipped with the scene."""
import argparse
from array import array
import json
import math
import os
from pathlib import Path
from shutil import copyfile
import struct
import sys
import time
import zlib

START = time.perf_counter()
# Allow the argument parser, archive and frame planner to be tested with
# standard Python. The standalone loader still needs Blender to render.
if __name__ == "__main__" or "bpy" in sys.modules:
    import bpy
    from mathutils import Matrix, Vector
    BASIS = Matrix.Rotation(math.pi / 2, 4, 'X')  # east/up/south to east/north/up


def log(msg):
    print(f"[cycles {time.perf_counter()-START:.1f}s] {msg}", flush=True)


def options(argv=None):
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("directory", type=Path)
    p.add_argument("png", type=Path, metavar="OUTPUT", help="Picture file or, with --range, a frame directory")
    p.add_argument("--range", nargs=2, type=int, dest="frames", metavar=("FIRST", "LAST"),
                   help="Inclusive, zero-based interval in the exported film")
    p.add_argument("--size", help="WIDTHxHEIGHT, defaults to the exported framing")
    p.add_argument("--samples", type=int)
    p.add_argument("--quick", action="store_true", help="960 pixels wide at 48 samples")
    p.add_argument("--cpu", action="store_true", help="Explicit CPU-only test, no device discovery")
    opts = p.parse_args(sys.argv[sys.argv.index("--") + 1:] if argv is None else argv)
    if opts.samples is not None and opts.samples < 1:
        p.error("Expected a positive sample count")
    if opts.frames is not None:
        if opts.frames[0] < 0 or opts.frames[1] < opts.frames[0]:
            p.error("Use --range FIRST LAST with 0 <= FIRST <= LAST")
        if opts.size or opts.quick:
            p.error("The film has a fixed gate. Use --samples to change sampling.")
    if opts.size:
        try:
            w, h = map(int, opts.size.lower().split("x"))
            if not (1 <= w <= 16384 and 1 <= h <= 16384):
                raise ValueError()
            opts.size = w, h
        except ValueError:
            p.error("Use --size 2560x1440")
    opts.directory = opts.directory.resolve()
    opts.png = opts.png.resolve()
    return opts


class Archive:
    """Decompress one array at a time, retaining only an open file handle."""
    def __init__(self, path):
        self.directory = path
        self.scene = json.loads((path / "scene.json").read_text(encoding="utf-8"))
        if self.scene.get("format") != "three-cycles-1":
            raise ValueError("Unsupported scene format")
        self.handle = None
        self.current = None
        self.images = {}

    def local(self, name):
        p = (self.directory / name).resolve()
        if p.parent != self.directory:
            raise ValueError("Expected a file in the scene directory")
        return p

    def close(self):
        if self.handle:
            self.handle.close()
            self.current = self.handle = None

    def read(self, record):
        out = array({"f32": "f", "u32": "i"}[record["type"]])
        for number, offset, length, size, crc in record["blocks"]:
            if not (0 < length <= 9*1024**2 and 0 < size <= 8*1024**2):
                raise ValueError("Invalid buffer size")
            if number != self.current:
                self.close()
                self.handle = self.local(self.scene["buffers"][number]["file"]).open("rb")
                self.current = number
            self.handle.seek(offset)
            decoder = zlib.decompressobj()
            raw = decoder.decompress(self.handle.read(length), size+1)
            if not decoder.eof or len(raw) != size or zlib.crc32(raw) != crc:
                raise ValueError(f"Damaged geometry block {number} at {offset}")
            out.frombytes(raw)
        if len(out) != record["width"] * record["count"]:
            raise ValueError("Incomplete mesh attribute")
        if sys.byteorder != "little":
            out.byteswap()
        return out

    def image(self, texture, data=False):
        key = (texture["file"], data)
        if key not in self.images:
            path = self.local(texture["file"])
            if zlib.crc32(path.read_bytes()) != texture["crc32"]:
                raise ValueError(f"Damaged texture {path.name}")
            image = bpy.data.images.load(str(path), check_existing=False)
            image.colorspace_settings.name = "Non-Color" if data else "sRGB"
            image.alpha_mode = "CHANNEL_PACKED"
            self.images[key] = image
        return self.images[key]


def col_matrix(values):
    return Matrix([values[i:i+4] for i in range(0, 16, 4)]).transposed()


def device(scene, cpu, backends=("OPTIX", "CUDA", "HIP", "ONEAPI", "METAL")):
    if cpu:
        # Keep the CPU smoke test entirely outside device discovery.
        scene.cycles.device = 'CPU'
        scene.render.threads_mode = 'FIXED'
        scene.render.threads = 4
        log("CPU only")
        return "CPU"
    pref = bpy.context.preferences.addons["cycles"].preferences
    for backend in backends:
        try:
            pref.compute_device_type = backend
            if hasattr(pref, "get_devices_for_type"):
                candidates = pref.get_devices_for_type(backend)
            else:
                pref.refresh_devices()
                candidates = pref.devices
            selected = [d for d in candidates if d.type == backend]
            if not selected:
                continue
            for d in pref.devices:
                d.use = d.type == backend
            scene.cycles.device = 'GPU'
            log(backend + " " + ", ".join(d.name for d in selected))
            return backend
        except (TypeError, ValueError, RuntimeError) as err:
            log(f"{backend} unavailable ({err})")
    raise RuntimeError("No device for " + " or ".join(backends) + ". For a CPU test pass --cpu explicitly.")


def configure(scene, args, data):
    scene.render.engine = 'CYCLES'
    backend = device(scene, args.cpu)
    cy = scene.cycles
    indoor = "interior" in data["light"]
    samples = 1024 if indoor else 512
    sequence = args.frames is not None
    if sequence:
        samples = 40
    cy.samples = args.samples or (48 if args.quick else samples)
    cy.seed = 1380
    cy.use_adaptive_sampling = True
    cy.adaptive_threshold = .045 if args.quick else .018 if sequence else .004 if indoor else .009
    cy.adaptive_min_samples = min(cy.samples, 8 if args.quick else 12 if sequence else 512 if indoor else 32)
    cy.use_denoising = True
    cy.denoiser = 'OPENIMAGEDENOISE'
    cy.denoising_input_passes = 'RGB_ALBEDO_NORMAL'
    cy.denoising_prefilter = 'ACCURATE'
    cy.denoising_use_gpu = sequence and backend in {'OPTIX', 'CUDA'}
    cy.max_bounces = 8 if sequence else 12
    cy.diffuse_bounces = 4 if sequence else 8
    cy.glossy_bounces = 3 if sequence else 5
    cy.transmission_bounces = 10
    cy.transparent_max_bounces = 48
    if indoor:
        cy.volume_bounces = 1 if sequence else 2
        cy.use_light_tree = True
    cy.caustics_reflective = cy.caustics_refractive = False
    cy.blur_glossy = .5
    cy.sample_clamp_indirect = 8
    view = scene.view_layers[0]
    view.cycles.denoising_store_passes = not sequence
    view.use_pass_z = not sequence
    r = scene.render
    r.resolution_percentage = 100
    r.pixel_aspect_x = r.pixel_aspect_y = 1
    r.use_persistent_data = sequence
    r.use_file_extension = False
    r.film_transparent = False
    r.compositor_device = 'CPU'
    scene.view_settings.view_transform = 'AgX'
    scene.view_settings.look = 'AgX - Medium High Contrast'
    scene.view_settings.exposure = data["grade"]["exposure"]
    scene.view_settings.use_white_balance = True
    scene.view_settings.white_balance_temperature = data["grade"]["kelvin"]
    scene.display_settings.display_device = 'sRGB'
    return backend


def camera(scene, lens):
    obj = scene.camera
    if obj is None:
        obj = bpy.data.objects.new("Camera", bpy.data.cameras.new("Still"))
        scene.collection.objects.link(obj)
        scene.camera = obj
    cam = obj.data
    obj.matrix_world = BASIS @ col_matrix(lens["matrix"])
    portrait = scene.render.resolution_y > scene.render.resolution_x
    angle = math.radians(lens["portraitFovY" if portrait else "fovY"])
    cam.sensor_fit = 'VERTICAL'
    cam.sensor_height = lens.get("sensorHeight", 24)
    cam.lens = .5 * cam.sensor_height / math.tan(angle/2)
    cam.clip_start, cam.clip_end = lens["near"], lens["far"]
    cam.dof.use_dof = lens["aperture"] > 0
    cam.dof.focus_distance = lens["focus"]
    if cam.dof.use_dof:
        cam.dof.aperture_fstop = cam.lens / (2 * 1000 * lens["aperture"])
    # Check Blender's actual gate, including its sensor-fit and aspect rules.
    y = math.tan(angle/2)
    x = y * scene.render.resolution_x / scene.render.resolution_y
    for corner in cam.view_frame(scene=scene):
        if abs(abs(corner.x / corner.z)-x) > 2e-6 or abs(abs(corner.y / corner.z)-y) > 2e-6:
            raise ValueError("Blender changed the exported field of view")
    log(f"Vertical FOV {math.degrees(angle):.6f} deg, {cam.lens:.2f} mm, focus {cam.dof.focus_distance:.3f} m")


class Graph:
    def __init__(self, tree):
        self.tree = tree
        tree.nodes.clear()

    def node(self, kind, **settings):
        n = self.tree.nodes.new(kind)
        for key, value in settings.items():
            setattr(n, key, value)
        return n

    def put(self, socket, value):
        if isinstance(value, bpy.types.NodeSocket):
            self.tree.links.new(value, socket)
        else:
            if socket.type == 'RGBA' and len(value) == 3:
                value = (*value, 1)
            socket.default_value = value

    def op(self, kind, *args):
        n = self.node('ShaderNodeMath', operation=kind)
        for i, value in enumerate(args):
            self.put(n.inputs[i], value)
        return n.outputs[0]

    def vec(self, kind, a, b=None):
        n = self.node('ShaderNodeVectorMath', operation=kind)
        self.put(n.inputs[0], a)
        if b is not None:
            self.put(n.inputs[3 if kind == 'SCALE' else 1], b)
        return n.outputs['Value' if kind in {'DOT_PRODUCT', 'DISTANCE'} else 'Vector']

    def product(self, a, *factors):
        for factor in factors:
            a = self.op("MULTIPLY", a, factor)
        return a

    def xyz(self, x, y, z):
        node = self.node("ShaderNodeCombineXYZ")
        for i, v in enumerate([x, y, z]):
            self.put(node.inputs[i], v)
        return node.outputs[0]

    def split(self, value):
        n = self.node('ShaderNodeSeparateXYZ')
        self.put(n.inputs[0], value)
        return tuple(n.outputs)

    def mix(self, factor, a, b):
        n = self.node('ShaderNodeMix', data_type='RGBA', clamp_factor=True)
        for i, x in [(0, factor), (6, a), (7, b)]:
            self.put(n.inputs[i], x)
        return n.outputs[2]

    def noise(self, coord, scale, detail=4, rough=.62):
        n = self.node("ShaderNodeTexNoise", noise_dimensions='3D')
        for k, v in (("Vector", coord), ("Scale", scale), ("Detail", detail), ("Roughness", rough)):
            self.put(n.inputs[k], v)
        return n.outputs["Fac"]

    def ramp(self, x, a, b, low=0., high=1.):
        n = self.node('ShaderNodeMapRange', clamp=True)
        for i, v in enumerate([x, a, b, low, high]):
            self.put(n.inputs[i], v)
        return n.outputs[0]


def daylight(scene, settings):
    incoming = (BASIS.to_3x3() @ Vector(settings["direction"])).normalized()
    sun = bpy.data.lights.new("Sun", 'SUN')
    sun.angle = settings["angularDiameter"]
    sun.energy = settings["energy"]
    sun.color = settings["color"]
    obj = bpy.data.objects.new("Sun", sun)
    scene.collection.objects.link(obj)
    obj.rotation_mode = 'QUATERNION'
    obj.rotation_quaternion = incoming.to_track_quat('Z', 'Y')
    world = bpy.data.worlds.new("Atmosphere")
    scene.world = world
    if world.node_tree is None:
        world.use_nodes = True
    g = Graph(world.node_tree)
    matched = settings.get("skyHaze", False)
    if matched:
        # A single radiance function for both world misses and surface hits.
        env = g
        tree = bpy.data.node_groups.new("Directional sky", "ShaderNodeTree")
        tree.interface.new_socket(name="Ray", in_out='INPUT', socket_type='NodeSocketVector')
        tree.interface.new_socket(name="Radiance", in_out='OUTPUT', socket_type='NodeSocketColor')
        world["skyHaze"] = tree.name
        g = Graph(tree)
    sky = g.node("ShaderNodeTexSky")
    models = sky.bl_rna.properties['sky_type'].enum_items.keys()
    for model in ('MULTIPLE_SCATTERING', 'NISHITA', 'SINGLE_SCATTERING'):
        if model in models:
            sky.sky_type = model
            break
    else:
        raise RuntimeError(f"No physical sky in this Blender build ({models})")
    sky.sun_disc = False  # the finite angular source above supplies the sun
    sky.sun_elevation = math.asin(incoming.z)
    sky.sun_rotation = math.atan2(incoming.x, incoming.y) % math.tau
    sky.altitude = settings['altitude']
    sky.air_density = 1.0
    for attr in ('aerosol_density', 'dust_density'):
        if hasattr(sky, attr):
            setattr(sky, attr, settings["turbidity"] / 2.95)
            break
    else:
        log(f"Sky has {sky.bl_rna.properties.keys()}")
    sky.ozone_density = .95
    # Warp the cloud masses before adding a broken edge. A thin bright
    # rim and cooler, optically thicker interior share one environment
    # for camera, illumination, water and window reflections.
    if matched:
        direction = g.node("NodeGroupInput").outputs["Ray"]
        x,y,elevation = g.split(direction)
        # Continue the near-horizon sky below the tangent plane. Retain
        # azimuth and avoid sampling the black underside of the sky model.
        tangent = g.vec("NORMALIZE", g.xyz(x,y,0.))
        lift = g.vec("ADD", tangent, (0.,0.,.055))
        ray = g.vec("NORMALIZE", lift)
        fade = g.ramp(elevation,.055,.15)
        delta = g.vec("SUBTRACT", direction, ray)
        g.put(sky.inputs["Vector"], g.vec("NORMALIZE", g.vec("ADD",ray,g.vec("SCALE",delta,fade))))
    else:
        direction = g.node("ShaderNodeTexCoord").outputs["Generated"]
    bank = g.vec("MULTIPLY", direction, (1.26, 1.26, 3.72))
    warp = g.node("ShaderNodeTexNoise", noise_dimensions='3D')
    g.put(warp.inputs["Vector"], bank)
    warp.inputs["Scale"].default_value = 4.7
    warp.inputs["Detail"].default_value = 5
    turbulent = g.vec("ADD", bank, g.vec("SCALE", warp.outputs["Color"], .32))
    coarse = g.noise(turbulent, 4.5, 6, .57)
    detail = g.noise(turbulent, 19, 5, .61)
    body = g.op("MULTIPLY_ADD", detail, .31, coarse)
    cutoff = .79 - settings["clouds"]*.257
    cover = g.ramp(body, cutoff-.043, cutoff+.073, 0, .94) if settings["clouds"] > 0 else 0.
    # The thinner sun-facing edges catch light. Take a short step through
    # the same density in the direction of the sun to shade the far sides.
    step = (incoming.x*.055, incoming.y*.055, incoming.z*.16)
    toward = g.noise(g.vec("ADD", turbulent, step), 4.5, 6, .57)
    light = g.ramp(g.op("SUBTRACT", coarse, toward), -.105, .105)
    rim = g.mix(light, (.73,.79,.87), (1.33,1.22,1.07))
    shade = g.ramp(body, cutoff+.023, cutoff+.192, 1.55, .50)
    pigment = g.vec("SCALE", g.vec("MULTIPLY", tuple(settings["cloudColor"]), rim), shade)
    clear = g.vec("SCALE", sky.outputs[0], settings["clear"])
    if matched:
        # Low cloud extinction cannot paint a dark silhouette on the air.
        cover = g.product(cover, g.ramp(elevation,.095,.32))
        pigment = g.mix(g.ramp(elevation,.21,.38), g.vec("MAXIMUM",clear,pigment),pigment)
        color = g.vec("SCALE",g.mix(cover,clear,pigment),settings["skyStrength"])
        g.put(g.node("NodeGroupOutput").inputs["Radiance"],color)
        g = env
        group = g.node("ShaderNodeGroup", node_tree=tree)
        g.put(group.inputs[0],g.node("ShaderNodeTexCoord").outputs["Generated"])
        color = group.outputs[0]
    else:
        color = g.mix(cover, clear, pigment)
        # A finite terrain can end below the horizon. Fade out the cloud
        # layer where the physical sky ends, into a distant ground return.
        # Only environment misses see this boundary.
        elevation = g.split(direction)[2]
        far = g.vec("SCALE", tuple(settings["cloudColor"]), g.ramp(elevation,-.12,.004,.052,.63))
        color = g.mix(g.ramp(elevation,.002,.025), far, color)
    background = g.node("ShaderNodeBackground")
    g.put(background.inputs["Color"], color)
    background.inputs["Strength"].default_value = 1. if matched else settings["skyStrength"]
    g.put(g.node("ShaderNodeOutputWorld").inputs["Surface"], background.outputs[0])
    log(f"{sky.sky_type} sky, solar elevation {math.degrees(sky.sun_elevation):.2f} degrees")


class SurfaceGraph(Graph):
    def __init__(self, tree):
        self.tree = tree


def sky_haze(scene, material, grade):
    """Beer-Lambert extinction along primary rays, before pixel filtering."""
    key = scene.world and scene.world.get("skyHaze")
    if not key or not grade["haze"]:
        return
    g = SurfaceGraph(material.node_tree)
    surface = next(n for n in g.tree.nodes if n.type == 'OUTPUT_MATERIAL').inputs["Surface"]
    path = g.node("ShaderNodeLightPath")
    distance = g.op("MAXIMUM",0.,g.op("SUBTRACT",path.outputs["Ray Length"],grade["hazeStart"]))
    transmission = g.op("EXPONENT",g.product(distance,-grade["haze"]))
    # Optional finite closure before a known edge of the terrain.
    if "hazeEnd" in grade:
        span = grade["hazeEnd"] - grade["hazeStart"]
        if span <= 0:
            raise ValueError("hazeEnd must exceed hazeStart")
        tail = g.ramp(distance,.55*span,span,1.,0.)
        smooth = g.product(tail,tail,g.op("MULTIPLY_ADD",tail,-2.,3.))
        transmission = g.product(transmission,smooth)
    weight = g.product(path.outputs["Is Camera Ray"],g.op("SUBTRACT",1.,transmission))
    # Incoming points back to the camera. The world uses the outgoing ray.
    sky = g.node("ShaderNodeGroup",node_tree=bpy.data.node_groups[key])
    g.put(sky.inputs[0],g.vec("SCALE",g.node("ShaderNodeNewGeometry").outputs["Incoming"],-1.))
    air = g.node("ShaderNodeEmission")
    g.put(air.inputs["Color"],sky.outputs[0])
    material.cycles.emission_sampling = 'NONE'
    mix = g.node("ShaderNodeMixShader")
    g.put(mix.inputs[0],weight)
    g.put(mix.inputs[1],surface.links[0].from_socket)
    g.put(mix.inputs[2],air.outputs[0])
    g.put(surface,mix.outputs[0])


def interior(scene, settings):
    """Finite, homogeneous dust. Only rays reaching the sun through the
    actual window openings illuminate the shafts."""
    scene.compositing_node_group = None
    lo, hi = settings["min"], settings["max"]
    # Keep the boundary away from the floor and the glass itself.
    corners = [BASIS @ Vector([hi[k] - .015 if i & (1 << k) else lo[k] + .015
                              for k in range(3)]) for i in range(8)]
    faces = [(0, 2, 3, 1), (4, 5, 7, 6), (0, 1, 5, 4),
             (2, 6, 7, 3), (0, 4, 6, 2), (1, 3, 7, 5)]
    mesh = bpy.data.meshes.new("Room air")
    mesh.from_pydata(corners, [], faces)
    mesh.update()
    mat = bpy.data.materials.new("Dust in daylight")
    if mat.node_tree is None:
        mat.use_nodes = True
    g = Graph(mat.node_tree)
    scatter = g.node("ShaderNodeVolumeScatter")
    g.put(scatter.inputs["Color"], (.92, .94, .98))
    g.put(scatter.inputs["Density"], settings["scatter"])
    g.put(scatter.inputs["Anisotropy"], settings["anisotropy"])
    g.put(g.node("ShaderNodeOutputMaterial").inputs["Volume"], scatter.outputs[0])
    mesh.materials.append(mat)
    scene.collection.objects.link(bpy.data.objects.new("Hall air", mesh))

    # The sources sit beyond the roof glass and the open loading gate.
    # Rafters, mullions and props cast real shadows into the hall.
    for skylight in settings.get("openings", []):
        area = bpy.data.lights.new("Sky through opening", 'AREA')
        area.shape = 'RECTANGLE'
        area.size, area.size_y = skylight["size"]
        area.color, area.energy = settings["skyColor"], skylight["watts"]
        obj = bpy.data.objects.new(area.name, area)
        aim = Vector((0, 0, -1)).rotation_difference(Vector(skylight["normal"]))
        obj.matrix_world = (BASIS @ Matrix.Translation(Vector(skylight["position"])) @
                            aim.to_matrix().to_4x4())
        scene.collection.objects.link(obj)

    practicals = [(p, "Desk lamp", 2.45, .015) for p in settings.get("bulbs", [])]
    if "lantern" in settings:
        practicals.append((settings["lantern"], "Brass lantern", .49, .012))
    for xyz, name, power, radius in practicals:
        lamp = bpy.data.lights.new(name, 'POINT')
        lamp.color = (1., .57, .265)
        lamp.energy, lamp.shadow_soft_size = power, radius
        obj = bpy.data.objects.new(lamp.name, lamp)
        obj.location = BASIS @ Vector(xyz)
        scene.collection.objects.link(obj)


def air(scene, grade):
    if scene.world and scene.world.get("skyHaze"):
        scene.compositing_node_group = None
        return
    # A thin, camera-only Beer-Lambert term in linear light. A surface
    # nearby retains its original contrast. The environment is already sky.
    tree = bpy.data.node_groups.new("Atmospheric perspective", "CompositorNodeTree")
    tree.interface.new_socket(name="Image", in_out='OUTPUT', socket_type='NodeSocketColor')
    scene.compositing_node_group = tree
    g = Graph(tree)
    layers = g.node("CompositorNodeRLayers")
    z = layers.outputs["Depth"]
    distance = g.op('MAXIMUM', 0., g.op('SUBTRACT', z, grade['hazeStart']))
    transmission = g.op('EXPONENT', g.op('MULTIPLY', distance, -grade['haze']))
    amount = g.op('MULTIPLY', g.op('SUBTRACT', 1., transmission), g.op('LESS_THAN', z, scene.camera.data.clip_end))
    color = tuple(grade['air'])
    result = g.mix(amount, layers.outputs["Image"], color)
    g.put(g.node("NodeGroupOutput").inputs["Image"], result)


def attribute(mesh, name, kind, member, values):
    a = mesh.attributes.new(name=name, type=kind, domain='POINT')
    a.data.foreach_set(member, values)


def read_mesh(src, record, name):
    """Populate RNA in bulk, without per-triangle Blender calls or NumPy."""
    mesh = bpy.data.meshes.new(name)
    mesh.vertices.add(record["position"]["count"])
    mesh.vertices.foreach_set('co', src.read(record["position"]))
    indices = src.read(record["index"])
    mesh.loops.add(len(indices))
    mesh.polygons.add(len(indices)//3)
    mesh.loops.foreach_set('vertex_index', indices)
    mesh.polygons.foreach_set('loop_start', array('i', range(0, len(indices), 3)))
    mesh.update(calc_edges=True)
    if "uv" in record:
        uv = src.read(record["uv"])
        corners = array('f', [0]) * (len(indices)*2)
        for k in (0, 1):
            corners[k::2] = array('f', map(uv[k::2].__getitem__, indices))
        layer = mesh.uv_layers.new(name="Metres", do_init=False)
        layer.uv.foreach_set("vector", corners)
        del corners, uv
    del indices
    # Keep authored split vertices. Reading the normal as a shader attribute
    # avoids building millions of Python tuples for custom split normals.
    if not record.get("flat"):
        attribute(mesh, "surface_n", 'FLOAT_VECTOR', "vector", src.read(record["normal"]))
    if "color" in record:
        rgb = src.read(record["color"])
        if record["color"]["width"] == 4:
            attribute(mesh, "mask", 'FLOAT', "value", rgb[3::4])
            del rgb[3::4]
        attribute(mesh, "pigment", 'FLOAT_VECTOR', "vector", rgb)
    if "masonry" in record:
        attribute(mesh, "masonry", 'FLOAT_VECTOR', "vector", src.read(record["masonry"]))
    if "wear" in record:
        w = src.read(record["wear"])
        stride = record["wear"]["width"]
        attribute(mesh, "foot", 'FLOAT', "value", w[::stride])
        attribute(mesh, "crown", 'FLOAT', "value", w[1::stride])
    return mesh


def placements():
    # Keep the full affine matrices, including sheared and mirrored roofs.
    # This shared node group never realizes the individual tile instances.
    tree = bpy.data.node_groups.new("Placed meshes", "GeometryNodeTree")
    tree.interface.new_socket(name="Geometry", in_out='INPUT', socket_type='NodeSocketGeometry')
    template = tree.interface.new_socket(name="Source", in_out='INPUT', socket_type='NodeSocketObject')
    tree.interface.new_socket(name="Instances", in_out='OUTPUT', socket_type='NodeSocketGeometry')
    g = Graph(tree)
    source = g.node('NodeGroupInput')
    obj = g.node('GeometryNodeObjectInfo', transform_space='ORIGINAL')
    g.put(obj.inputs["Object"], source.outputs["Source"])
    inst = g.node('GeometryNodeInstanceOnPoints')
    g.put(inst.inputs["Points"], source.outputs["Geometry"])
    g.put(inst.inputs["Instance"], obj.outputs["Geometry"])
    matrix = g.node("GeometryNodeInputNamedAttribute", data_type='FLOAT4X4')
    matrix.inputs["Name"].default_value = "pose"
    pose = g.node('GeometryNodeSetInstanceTransform')
    g.put(pose.inputs[0], inst.outputs[0])
    g.put(pose.inputs["Transform"], matrix.outputs["Attribute"])
    g.put(g.node("NodeGroupOutput").inputs["Instances"], pose.outputs[0])
    return tree, template.identifier


def scatter(src, name, instances, template, placement):
    data = bpy.data.meshes.new(name + " positions")
    count = instances["matrix"]["count"]
    data.vertices.add(count)
    matrices = src.read(instances["matrix"])
    points = array('f', [0.]) * (count * 3)
    for k in range(3):
        points[k::3] = matrices[12+k::16]
    data.vertices.foreach_set("co", points)
    attribute(data, "pose", 'FLOAT4X4', "value", matrices)
    if "color" in instances:
        attribute(data, "tint", 'FLOAT_VECTOR', "vector", src.read(instances["color"]))
    if "state" in instances:
        state = src.read(instances["state"])
        attribute(data, "damp", 'FLOAT', "value", state[0::2])
        attribute(data, "wear", 'FLOAT', "value", state[1::2])
    data.update()
    obj = bpy.data.objects.new(name, data)
    mod = obj.modifiers.new("Placement", 'NODES')
    mod.node_group = placement[0]
    getattr(mod.properties.inputs, placement[1]).value = template
    return obj, col_matrix(matrices[:16])


def verify_placements(probes):
    """CPU smoke test of Blender's matrix storage and the evaluated node group."""
    pending = dict(probes.values())
    for inst in bpy.context.evaluated_depsgraph_get().object_instances:
        if not inst.is_instance or not inst.parent:
            continue
        name = inst.parent.original.name
        if name not in pending:
            continue
        expected = pending[name]
        actual = inst.matrix_world
        error = max(abs(expected[i][j]-actual[i][j]) for i in range(4) for j in range(4))
        if error < .00018:
            del pending[name]
            if not pending:
                break
    if pending:
        raise ValueError(f"Instance placement not reproduced for {list(pending)}")
    log(f"Verified {len(probes)} evaluated instance transforms")


def geometry(scene, src, quick, cpu):
    data = src.scene
    collection = bpy.data.collections.new(data.get("title", data["view"]))
    placement = placements()
    materials, surfaces, templates, probes = {}, {}, {}, {}
    animated = {}
    for i, item in enumerate(data["meshes"]):
        k, gid = item["material"], item["geometry"]
        instances = item.get("instances", {})
        name = f"{item['part']} · {k}"
        geom = data["geometries"][gid]
        spec = (k, "color" in geom, "uv" in geom, "wear" in geom,
                "color" in instances, "state" in instances, geom.get("flat", False), "masonry" in geom)
        if spec not in materials:
            materials[spec] = surface(src, spec, quick)
            sky_haze(scene,materials[spec],data["grade"])
        key = (gid, spec)
        if key not in surfaces:
            mesh = read_mesh(src, geom, name)
            mesh.materials.append(materials[spec])
            surfaces[key] = mesh
        if instances:
            if key not in templates:
                templates[key] = bpy.data.objects.new("Source · " + name, surfaces[key])
            obj, first = scatter(src, name, instances, templates[key], placement)
        else:
            obj = bpy.data.objects.new(name, surfaces[key])
        obj.matrix_world = BASIS @ col_matrix(item["world"])
        if "motion" in item:
            animated.setdefault(item["motion"], []).append(obj)
            animation = data["animation"]
            switch = animation["tracks"][item["motion"]].get("visibleFrom")
            if switch is not None:
                obj.hide_render = data["time"] * animation["fps"] < switch
        if 'evidence' in item:
            obj['evidence'] = item['evidence']
        collection.objects.link(obj)
        if cpu and instances and k not in probes:
            probes[k] = (obj.name, BASIS @ col_matrix(item["world"]) @ first)
        if i % 250 == 0:
            log(f"Imported {i+1}/{len(data['meshes'])} meshes")
    scene.collection.children.link(collection)
    log(f"{len(surfaces)} meshes, {len(materials)} surface variants, {data['counts']['instances']} instances")
    if probes:
        verify_placements(probes)
    return animated


class Finish(Graph):
    """Build one non-emissive, scene-linear material for a source variant."""
    def __init__(self, src, spec):
        self.src = src
        self.key, paint, uv, self.wear, tint, self.state, flat, self.blocks = spec
        self.info = info = src.scene["materials"][self.key]
        self.kind = info['kind']
        self.weather = src.scene["weather"]
        self.material = mat = bpy.data.materials.new(self.key)
        if mat.node_tree is None:
            mat.use_nodes = True
        mat.cycles.emission_sampling = 'NONE'
        super().__init__(mat.node_tree)
        self.out = self.node("ShaderNodeOutputMaterial")
        self.geom = self.node("ShaderNodeNewGeometry")
        self.p = self.geom.outputs["Position"]
        self.local = self.node("ShaderNodeTexCoord").outputs["Object"]
        self.uv = self.node("ShaderNodeTexCoord").outputs["UV"]
        self.base = self.node("ShaderNodeBsdfPrincipled")
        self.bsdf = self.base.outputs[0]
        self.color = tuple(info["color"])
        self.rough = info["roughness"]
        self.metal = info["metallic"]
        self.alpha = info["opacity"] if self.kind == 'standard' else 1.
        self.normal = self.geom.outputs["Normal"] if flat else self.authored_normal()
        if paint and info["vertexColors"]:
            self.multiply(self.attr("pigment"))
        if tint:
            self.multiply(self.attr("tint", True))
        if "map" in info:
            albedo = self.texture("map", box=not uv)
            self.multiply(albedo)
            if info['alphaTest'] or info['transparent']:
                self.alpha = self.product(self.alpha, albedo.node.outputs['Alpha'])
        if "alphaMap" in info:
            self.alpha = self.product(self.alpha, self.split(self.texture("alphaMap", box=not uv))[1])
        if info["alphaTest"]:
            self.alpha = self.op("GREATER_THAN", self.alpha, info["alphaTest"])
        if uv and "roughnessMap" in info:
            self.rough = self.op("MULTIPLY", self.rough, self.texture("roughnessMap"))
        if uv and "normalMap" in info:
            mapped = self.node("ShaderNodeNormalMap")
            mapped.inputs["Strength"].default_value = min(1., abs(info["normalScale"][0])) * .72
            self.put(mapped.inputs["Color"], self.texture("normalMap"))
            offset = self.vec("SUBTRACT", mapped.outputs[0], self.geom.outputs["Normal"])
            self.normal = self.vec("NORMALIZE", self.vec("ADD", self.normal, offset))

    def attr(self, name, instance=False, scalar=False):
        a = self.node("ShaderNodeAttribute", attribute_name=name,
                      attribute_type='INSTANCER' if instance else 'GEOMETRY')
        return a.outputs['Fac' if scalar else 'Vector']

    def authored_normal(self):
        n = self.node("ShaderNodeVectorTransform", vector_type='NORMAL',
                      convert_from='OBJECT', convert_to='WORLD')
        self.put(n.inputs[0], self.attr("surface_n"))
        v = n.outputs[0]
        dot = self.vec('DOT_PRODUCT', v, self.geom.outputs['True Normal'])
        sign = self.op('MULTIPLY_ADD', self.op('LESS_THAN', dot, 0), -2, 1)
        return self.vec('SCALE', v, sign)

    def texture(self, name, box=False):
        desc = self.info[name]
        tex = self.node("ShaderNodeTexImage", image=self.src.image(desc, desc['colorSpace'] != 'srgb'))
        if box:
            # A few authored solid parts have
            # no UV set. Use the same stone in metres, with procedural relief.
            tex.projection = 'BOX'
            tex.projection_blend = .14
            uv = self.vec("MULTIPLY", self.local, (*desc["repeat"], desc["repeat"][0]))
        else:
            uv = self.vec("MULTIPLY", self.uv, (*desc["repeat"], 1))
        self.put(tex.inputs["Vector"], self.vec("ADD", uv, (*desc["offset"], 0)))
        return tex.outputs["Color"]

    def multiply(self, factor):
        self.color = self.vec("MULTIPLY", self.color, factor)

    def tone(self, factor):
        self.color = self.vec("SCALE", self.color, factor)

    def bump(self, height, metres, weight=.48):
        n = self.node("ShaderNodeBump")
        self.put(n.inputs["Normal"], self.normal)
        self.put(n.inputs["Height"], height)
        self.put(n.inputs["Distance"], metres)
        self.put(n.inputs["Strength"], weight)
        self.normal = n.outputs[0]

    def shader_mix(self, weight, a, b):
        n = self.node("ShaderNodeMixShader")
        for i, x in enumerate([weight, a, b]):
            self.put(n.inputs[i], x)
        return n.outputs[0]

    def visibility(self, radius, samples, upward=0.):
        # The cosine lobe can be tipped toward the sky for driving rain.
        # Its result controls deposits and roughness only, never lighting.
        ao = self.node("ShaderNodeAmbientOcclusion", samples=samples)
        ao.inputs["Distance"].default_value = radius
        if upward:
            n = self.vec("ADD", self.geom.outputs["Normal"], (0,0,upward))
            self.put(ao.inputs["Normal"], self.vec("NORMALIZE", n))
        return ao.outputs["AO"]

    def joints(self, grit):
        # Follow the actual front of each block. Weathered margins remain
        # visible at a distance where the recessed mortar is sub-pixel.
        u,v,runoff = self.split(self.attr("masonry"))
        distance = self.node("ShaderNodeCameraData").outputs["View Distance"]
        reach = self.ramp(distance, 24., 195., .14, 1.)
        width = self.product(reach, self.ramp(grit, .29, .75, .68, 1.24))
        def margin(coord, scale):
            dist = self.op("SUBTRACT", 1., self.op("ABSOLUTE", coord))
            edge = self.product(width, scale)
            return self.ramp(dist, 0., edge, 1., 0.)
        bed = margin(v, .34)
        head = margin(u, .135)
        erosion = self.op("MAXIMUM", bed, self.product(head, .88))
        self.tone(self.op("MULTIPLY_ADD", erosion, -.55, 1.))
        return runoff

    def stone(self, quick):
        # Little round-overs already exist on the individually laid faces.
        if self.kind in ("cutStone","mortar"):
            bevel = self.node("ShaderNodeBevel", samples=2 if quick else 4)
            self.put(bevel.inputs["Normal"], self.normal)
            bevel.inputs["Radius"].default_value = .0032
            self.normal = bevel.outputs[0]
        broad = self.noise(self.p, .26, 4)
        grit = self.noise(self.p, 3.6, 4)
        self.tone(self.ramp(broad, .27, .73, .75, 1.10))
        self.tone(self.ramp(grit, .21, .78, .86, 1.075))
        if self.kind == "mortar":
            # Variable lime and aggregate in a recessed joint.
            self.tone(self.ramp(self.noise(self.p, 1.7), .32, .68, .87, 1.58))
        runoff = self.joints(grit) if self.blocks else 0.
        normal = self.geom.outputs["Normal"]
        upright = self.ramp(self.op("ABSOLUTE", self.split(normal)[2]), .12, .78, 1., .07)
        z = self.split(self.p)[2]
        foot = self.attr("foot", scalar=True) if self.wear else self.op("SUBTRACT", z, self.weather.get("ground",0.))
        crown = self.attr("crown", scalar=True) if self.wear else 20.
        wind = self.vec("DOT_PRODUCT", normal, (*self.weather["wind"],0))
        sky = self.visibility(1.45, 3 if quick else 6, .59)
        cavity = self.ramp(sky, .23, .86, 1., 0.)
        rain = self.product(self.weather["rain"], self.ramp(wind,-1.,1.,.51,1.),
                            self.ramp(sky,.15,.87,.34,1.))
        # Gravity-aligned mineral trails continue over separate meshes.
        # Fine channels drift inside wider, irregularly aged wall panels.
        belt = self.noise(self.vec("MULTIPLY",self.p,(.74,.74,.063)), 1.05, 4)
        tracks = self.noise(self.vec("MULTIPLY",self.p,(3.2,3.2,.18)), 1.34, 3)
        hair = self.noise(self.vec("MULTIPLY",self.p,(14.,14.,.86)), 1.26, 3)
        streaks = self.op("MULTIPLY_ADD", tracks, .55, self.product(belt,.45))
        streaks = self.ramp(streaks, .40, .654, .07, 1.)
        height = self.ramp(belt,.31,.72,3.5,12.)
        cornice = self.ramp(crown, .02, height, 1., 0.)
        wet = self.op("MAXIMUM", runoff, self.product(cornice,.89))
        panel = self.product(rain, self.op("MULTIPLY_ADD", wet,.61,.29))
        under = self.product(wet, self.weather["rain"], self.op("MULTIPLY_ADD", cavity,.46,.39))
        stream = self.op("ADD",panel,under)
        # A concentrated flow from a sill can reach a sheltered part
        # of the wall even when little rain lands directly on its face.
        stream = self.op("MULTIPLY_ADD", self.product(runoff,self.weather["rain"]),.88,stream)
        paths = self.product(upright, stream, streaks, self.ramp(hair,.24,.68,.54,1.12))
        self.multiply(self.mix(paths,(1,1,1),(.36,.39,.35)))
        # Dry stone, the capillary fringe, dark wet stone and living growth
        # have different colours and specular widths. Use a noisy boundary.
        line = self.op("MULTIPLY_ADD", broad, 1.65, self.op("MULTIPLY_ADD", grit, .73, -1.19))
        grade = self.op("ADD", foot, line)
        rise = self.op("MULTIPLY_ADD", cavity, 1.1, self.ramp(belt,.21,.77,1.04,2.52))
        damp = self.product(self.ramp(grade,.06,rise,1.,0.),upright)
        tide = 0.
        if "waterLevel" in self.weather:
            above = self.op("SUBTRACT", z, self.weather["waterLevel"])
            tide = self.ramp(self.op("MULTIPLY_ADD",line,.48,above),.12,1.12,1.,0.)
        moisture = self.op("MAXIMUM", damp, tide)
        self.multiply(self.mix(moisture,(1,1,1),(.48,.53,.42)))
        self.multiply(self.mix(tide,(1,1,1),(.39,.57,.30)))
        spores = self.ramp(self.op("MULTIPLY_ADD",broad,.45,self.product(grit,.55)),.415,.625)
        habitat = self.op("MAXIMUM", self.product(tide,1.38), self.op("MAXIMUM",damp,self.product(cavity,.44)))
        moss = self.product(spores, habitat, self.op("MULTIPLY_ADD",cavity,.57,.79),self.weather["moss"])
        self.multiply(self.mix(moss,(1,1,1),(.29,.50,.16)))
        fine = self.noise(self.p, 62, 3)
        dry = self.ramp(fine, .28, .74, .69, .94)
        self.rough = self.product(dry,self.op("MULTIPLY_ADD",moisture,-.54,1.))
        self.bump(fine, .00135, .39)

    def roof(self):
        slate = self.kind == "slate"
        patina = self.noise(self.p, .48, 4)
        cleft = self.noise(self.vec("MULTIPLY", self.p, (1.3,1.3,4.7)), 9, 3)
        self.tone(self.ramp(patina, .23, .79, .77, 1.08))
        self.rough = self.ramp(cleft, .26, .76, .43 if slate else .67, .81 if slate else .96)
        if "course" in self.info:
            # Roof beds and continuous roofs use the original
            # course spacing, not a second pattern on each modeled tile.
            z = self.split(self.p)[2]
            course = self.op("FRACT", self.op("DIVIDE", z, self.info["course"]))
            joint = self.ramp(course, .015, .125, .61, 1.)
            self.tone(joint)
            self.bump(joint, .0045)
        self.bump(cleft, .0015, .42)

    def field(self, grid, layout):
        # Break the soil along the plough direction, without a periodic wave.
        plough = self.ramp(self.attr("mask", scalar=True), 1, 2)
        if layout.get("cover") == "stubble":
            # Dry cuttings and new grass occupy the same surface mask as
            # the crop. No ridged soil and no circular fill around trunks.
            base = self.noise(grid,.51,5)
            patch = self.noise(grid,3.8,3)
            straw = self.mix(self.ramp(base,.23,.74),(.47,.36,.158),(.292,.26,.103))
            self.color = self.mix(plough,self.color,straw)
            self.tone(self.ramp(patch,.24,.77,.71,1.22))
            self.rough = .86
            return
        patch = self.noise(grid, .21, 4)
        centre = (*layout["centre"],0)
        q = self.vec("SUBTRACT", grid, centre)
        bearing = layout["bearing"]
        co, si = math.cos(bearing), math.sin(bearing)
        u = self.vec("DOT_PRODUCT", q, (co,si,0))
        v = self.vec("DOT_PRODUCT", q, (-si,co,0))
        drift = self.op("MULTIPLY_ADD", self.noise(q,.84,3), .43, u)
        tracks = self.xyz(self.product(drift, 1/layout["spacing"]), self.product(v,.62), .1)
        broken = self.noise(tracks, .94, 3, .56)
        margin = self.op("PINGPONG", u, .5*layout["strip"])
        reach = self.vec("DISTANCE",grid,centre)
        band = self.product(plough, self.ramp(margin,.17,.62,.34,1.),
                            self.ramp(reach,layout["reach"]*.8,layout["reach"],1.,0.))
        if "roots" in layout:
            roots = self.vec("DISTANCE",grid,(*layout["roots"],0))
            band = self.product(band, self.ramp(roots,2.4,4.2))
        def clod(scale):
            cells = self.node("ShaderNodeTexVoronoi", voronoi_dimensions='2D', feature='F1')
            self.put(cells.inputs['Vector'], grid)
            self.put(cells.inputs['Scale'], scale)
            radius = self.ramp(self.split(cells.outputs['Color'])[0], 0, 1, .14, .72)
            d = cells.outputs["Distance"]
            return self.op("MAXIMUM", 0., self.op("SUBTRACT", radius, d))
        lumps = self.op("MULTIPLY_ADD", clod(3.9), .93, self.product(clod(10.7),.43))
        height = self.op("MULTIPLY_ADD", broken,.38,lumps)
        height = self.op("MULTIPLY_ADD", self.noise(grid, 14, 3), .24, height)
        self.bump(self.product(band,height), layout["depth"], .77)
        mud = self.mix(self.ramp(patch,.26,.7),(.235,.154,.077),(.108,.065,.031))
        self.color = self.mix(self.product(plough,.72),self.color,mud)
        self.tone(self.op("MULTIPLY_ADD", self.product(band,self.op("SUBTRACT",height,.66)), .76, 1.))
        weeds = self.product(plough, self.ramp(self.noise(grid,.92),.54,.73,0,.57))
        self.color = self.mix(weeds, self.color, (.19,.20,.08))
        if "roots" in layout:
            border = self.op("MULTIPLY_ADD",self.noise(grid,1.9),.84,roots)
            self.color = self.mix(self.ramp(border,1.5,2.8,1.,0.),self.color,(.135,.15,.043))
            self.tone(self.ramp(roots,.15,2.3,.46,1.))

    def soil(self, quick):
        grain = self.noise(self.p, 25, 4)
        self.tone(self.ramp(self.noise(self.p,.48,5),.21,.8,.64,1.16))
        self.tone(self.ramp(grain,.24,.76,.67,1.14))
        field = self.src.scene.get("field")
        terrain = self.src.scene.get("terrain",{})
        if self.kind in {"terrain", "yard", "track"}:
            x, _, z = self.split(self.local)
            coords = self.xyz(x,z,0)
            if field:
                shifted = self.vec('ADD',coords,(-field['u'],-field['v'],0))
                tex = self.node("ShaderNodeTexImage",image=self.src.image(field,True),extension='CLIP')
                self.put(tex.inputs[0],self.vec('SCALE',shifted,1/field['size']))
                rut,foot,grass = self.split(tex.outputs["Color"])
                wet = self.product(tex.outputs["Alpha"],terrain.get("wetness",1.))
                self.rough = self.ramp(wet,.18,.86,.9,.14)
                self.tone(self.op('MULTIPLY_ADD', wet, -.46, 1))
                self.tone(self.op('MULTIPLY_ADD',foot,.12,.93))
                # Both the road strip and the earth beneath it sample the
                # same world-space rut field, including at the broken edge.
                loose = self.noise(self.p,2.4,4)
                wheel = self.product(self.ramp(rut,.02,.69),self.ramp(loose,.3,.7,.76,1.21))
                self.multiply(self.mix(wheel,(1,1,1),(.26,.205,.135)))
                self.rough = self.product(self.rough,self.op("MULTIPLY_ADD",wheel,-.39,1.))
                self.color = self.mix(self.product(grass,.94),self.color,(.092,.12,.025))
                self.bump(self.op('SUBTRACT',1,rut),.085,.76)
                self.bump(loose,.044,.76)
                if self.kind == "terrain":
                    bare = self.ramp(self.attr("mask",scalar=True),.1,.92,1.,0.)
                    dust = self.ramp(self.noise(self.p,.16,4),.23,.72,.34,.77)
                    self.multiply(self.mix(bare,(1,1,1),self.vec("SCALE",(.99,.93,.87),dust)))
                    chip = self.ramp(self.noise(self.p,15,2),.59,.77)
                    self.tone(self.op("MULTIPLY_ADD",self.product(bare,chip),.68,1.))
                    self.bump(chip,.008,.64)
            if self.kind == "terrain" and "centre" in terrain:
                self.field(coords, terrain)
            if self.kind == "track":
                fine = self.noise(coords,3.8,4)
                spread = self.op("MULTIPLY_ADD",fine,.57,self.attr("mask",scalar=True))
                self.alpha = self.ramp(spread,.51,.95)
                self.tone(self.ramp(fine,.2,.77,.48,1.12))
        if self.kind in {"cobbles","yard"}:
            # Contact with neighbouring stones identifies dirty seams even
            # when the pavers are rotated or have different lengths.
            trapped = self.ramp(self.visibility(.105,3 if quick else 6),.32,.96,1.,0.)
            dirt = self.noise(self.p, 4.7, 4)
            wet = self.attr("damp",True,True) if self.state else .38
            wear = self.attr("wear",True,True) if self.state else .45
            if self.kind == "cobbles":
                side = self.ramp(self.split(self.geom.outputs["Normal"])[2],.54,.99,1.,0.)
                # The unit pavers have irregular margins that gather grit.
                u,_,v = self.split(self.local)
                rim = self.op("MAXIMUM", self.op("ABSOLUTE",u), self.op("ABSOLUTE",v))
                edge = self.ramp(rim, .337, .478)
                trapped = self.op("MAXIMUM",trapped,self.op("MAXIMUM",side,edge))
                self.rough = self.ramp(wet,.1,.9,.81,.36)
                self.tone(self.op("MULTIPLY_ADD",wet,-.35,.86))
            elif "paving" in terrain:
                # Between the individual stones the visible mesh is the
                # original earth. Follow the actual path in ground space.
                path = terrain["paving"]
                start = (*path["start"],0)
                axis = Vector((*path["end"],0))-Vector(start)
                rel = self.vec("SUBTRACT",coords,start)
                along = self.ramp(self.vec("DOT_PRODUCT",rel,tuple(axis.normalized())),0,axis.length)
                nearest = self.vec("ADD",start,self.vec("SCALE",tuple(axis),along))
                width = path["halfWidth"]
                band = self.ramp(self.vec("DISTANCE",coords,nearest),width-.3,width+.23,1.,0.)
                trapped = self.op("MAXIMUM",trapped,self.product(band,self.ramp(dirt,.18,.72,.72,1.)))
                self.tone(self.ramp(self.noise(self.p,1.2,4),.25,.78,.51,1.11))
            fertile = self.op("MULTIPLY_ADD",wet,.66,self.ramp(wear,.3,.91,.85,.39))
            patch = self.op("MULTIPLY_ADD",dirt,.63,self.product(self.noise(self.p,.92),.37))
            moss = self.product(trapped,self.ramp(patch,.41,.61),fertile,self.weather["moss"])
            self.color = self.mix(self.product(trapped,.92),self.color,(.043,.025,.013))
            self.color = self.mix(moss,self.color,(.061,.094,.013))
            self.bump(self.product(trapped,dirt),.011,.72)
        self.bump(grain,.009,.62)

    def timber(self):
        if self.kind == "bark" and self.info.get("relief"):
            # Across-grain scale is in object metres. Break up long
            # furrows with shorter, weathered flakes and small pits.
            tissue = self.vec("MULTIPLY",self.local,(1.,.216,1.))
            warp = self.node("ShaderNodeTexNoise",noise_dimensions='3D')
            self.put(warp.inputs["Vector"],tissue)
            warp.inputs["Scale"].default_value = 5.3
            warp.inputs["Detail"].default_value = 4.
            grain = self.vec("ADD",tissue,self.vec("SCALE",warp.outputs["Color"],.061))
            cracks = self.node("ShaderNodeTexVoronoi",feature='DISTANCE_TO_EDGE',voronoi_dimensions='3D')
            self.put(cracks.inputs["Vector"],grain)
            cracks.inputs["Scale"].default_value = 26.
            fissure = self.ramp(cracks.outputs["Distance"],.005,.091,1.,0.)
            flakes = self.noise(grain,37,5)
            split = self.product(fissure,self.ramp(flakes,.32,.61,.8,.025))
            ridges = self.ramp(self.noise(tissue,21,3),.23,.74)
            relief = self.op("MULTIPLY_ADD",ridges,.54,self.product(flakes,.61))
            relief = self.op("MULTIPLY_ADD",split,-.56,relief)
            self.tone(self.ramp(relief,.12,.88,.58,1.29))
            self.bump(relief,.0052,.67)
            self.bump(self.noise(self.local,110,3),.0019,.49)
            self.rough = self.ramp(flakes,.17,.81,.92,.72)
            self.base.inputs["Specular IOR Level"].default_value = .18
            # Use local height so a slope or an instanced tree at a
            # different elevation still grows moss from its own collar.
            y = self.split(self.local)[1]
            spread = self.noise(self.local,3.6,4)
            h = self.ramp(spread,.29,.66,.31,1.23)
            wet = self.ramp(y,.16,h,1.,0.)
            moss = self.product(wet,self.ramp(self.noise(self.local,15,3),.29,.62,.22,1.))
            self.color = self.mix(moss,self.color,(.076,.164,.018))
            return
        if self.kind == "bark":
            bark = self.noise(self.vec("MULTIPLY",self.local,(16,2.8,16)),1.2,4)
            self.tone(self.ramp(bark,.2,.78,.65,1.32))
            self.bump(bark,.018,.56)
            return
        if "worktop" in self.info:
            self.worktop()
            return
        direction = [(1,18,18),(16,1.8,16),(18,18,1)][self.info.get("grainAxis",1)]
        grain = self.noise(self.vec("MULTIPLY",self.local,direction),1.8,3)
        self.tone(self.ramp(grain,.21,.76,.61,1.13))
        self.bump(grain,.0028,.48)

    def worktop(self):
        # Sanded ridges and dark open pores. A jitter in world space
        # keeps neighbouring planks from sharing the same grain.
        width, height, depth = self.info["worktop"]
        x, y, z = self.split(self.local)
        end = self.info["grainAxis"] == 2
        along, across = (z, x) if end else (x, z)
        wear = self.noise(self.p, 6., 3)
        warp = self.op("MULTIPLY_ADD", wear, .023, across)
        growth = self.noise(self.xyz(self.product(along, 1.6), self.product(y, 48.),
                                     self.product(warp, 48.)), 1., 3)
        fibre = self.noise(self.vec("MULTIPLY", self.xyz(along, y, warp), (14., 360., 360.)), 1., 2)
        self.tone(self.ramp(growth, .24, .73, .55, 1.26))
        self.tone(self.ramp(fibre, .18, .70, .52, 1.17))
        self.tone(self.ramp(wear, .27, .7, .69, 1.24))
        # Rubbed front edges, including wear on the vertical face.
        edge = self.op("MINIMUM", self.op("SUBTRACT", width/2, self.op("ABSOLUTE", x)),
                       self.op("SUBTRACT", depth/2, self.op("ABSOLUTE", z)))
        edge = self.op("MAXIMUM", edge, self.op("SUBTRACT", height/2, y))
        buff = self.product(self.ramp(edge, .0005, .012, 1., 0.), wear)
        self.tone(self.op("MULTIPLY_ADD", buff, .84, 1.))
        if end:
            spacing = depth/5
            u = self.op("SUBTRACT", self.op("MODULO", self.op("ADD", z, depth/2), spacing), spacing/2)
            pegs = self.vec("DISTANCE", self.xyz(x, 0., u), (0., 0., 0.))
            self.tone(self.ramp(pegs, .0045, .0056, .32, 1.))
        if "cup" in self.info:
            ring = self.vec("DISTANCE", self.xyz(x, 0., z), (self.info["cup"], 0., .008))
            rim = self.op("ABSOLUTE", self.op("SUBTRACT", ring, .041))
            stain = self.product(self.ramp(rim, .0006, .004, 1., 0.), self.ramp(fibre, .23, .62))
            self.tone(self.op("MULTIPLY_ADD", stain, -.57, 1.))
        self.rough = self.ramp(self.op("ADD", wear, buff), .23, .88, .75, .43)
        self.base.inputs["Specular IOR Level"].default_value = .27
        self.bump(fibre, .00042, .38)

    def brick(self):
        # All reveals are axis-aligned. Project in world metres so the
        # courses line up across adjacent blocks and turn at the corners.
        x, y, z = self.split(self.p)
        p = self.xyz(self.op("ADD", x, y), z, 0.)
        clay = self.node("ShaderNodeTexBrick", offset=.5, offset_frequency=2)
        self.put(clay.inputs["Vector"], p)
        for key, value in (("Scale", 1.), ("Brick Width", .255), ("Row Height", .083),
                           ("Mortar Size", .0048), ("Mortar Smooth", .84),
                           ("Color1", (.59, .54, .52)), ("Color2", (1.1, 1.13, 1.19)),
                           ("Mortar", (.86, 1.47, 2.03))):
            self.put(clay.inputs[key], value)
        self.multiply(clay.outputs["Color"])
        dust = self.noise(self.vec("MULTIPLY", self.p, (1., 1., .48)), .98, 5)
        grit = self.noise(self.p, 72., 3)
        self.tone(self.ramp(dust, .26, .76, .64, 1.17))
        self.tone(self.ramp(z, .05, 2.16, .53, 1.))
        self.bump(self.op("MULTIPLY_ADD", clay.outputs["Fac"], -.56, grit), .0045, .47)

    def floorboards(self):
        # Continuous support at Y=0. Only the finish has seams and wear,
        # so wheels and thin hat pins cannot disappear into a plank gap.
        x, y, _ = self.split(self.p)
        stripe = self.op("MULTIPLY", x, 1/.188)
        course = self.op("FLOOR", stripe)
        def variation(q):
            n = self.node("ShaderNodeTexWhiteNoise", noise_dimensions='3D')
            self.put(n.inputs["Vector"], q)
            return n.outputs["Value"]
        stagger = variation(self.xyz(course, .3, 0.))
        length = self.op("ADD", self.product(y, 1/4.15), stagger)
        board = variation(self.xyz(course, self.op("FLOOR", length), .45))
        def edge(v, pitch):
            off = self.op("ABSOLUTE", self.op("SUBTRACT", self.op("FRACT", v), .5))
            return self.product(self.op("SUBTRACT", .5, off), pitch)
        u, v = edge(stripe, .188), edge(length, 4.15)
        joint = self.ramp(self.op("MINIMUM", u, v), .00045, .0028, .21, 1.)
        nails = self.vec("DISTANCE", self.xyz(u, v, 0.), (.028, .038, 0.))
        iron = self.ramp(nails, .0021, .0037, 1., 0.)
        fibre = self.noise(self.vec("MULTIPLY", self.p, (94., 3.2, 1.)), 1., 4)
        wear = self.noise(self.vec("MULTIPLY", self.p, (2.43, .56, 1.)), 1.61, 5)
        self.tone(self.ramp(board, 0., 1., .62, 1.1))
        self.tone(self.ramp(fibre, .18, .8, .52, 1.29))
        self.tone(self.ramp(wear, .27, .73, .78, 1.24))
        self.tone(joint)
        self.color = self.mix(iron, self.color, (.068, .059, .048))
        # Worn, waxed boards. Keep a broad glint but avoid a white image
        # of the windows on the floor when looking past the workbench.
        self.rough = self.ramp(wear, .24, .71, .81, .59)
        self.base.inputs["Specular IOR Level"].default_value = .24
        self.metal = self.product(iron, .67)
        self.bump(self.op("MULTIPLY_ADD", fibre, .19, joint), .0017, .54)

    def green_glass(self):
        # The glass glows towards the two bulbs and fades into the lower
        # lip and top cap. Coordinates are local to the lamp, in metres.
        x, y, _ = self.split(self.local)
        above = self.op("SUBTRACT", y, self.info["height"] - .27)
        body = self.product(self.ramp(above, .014, .03), self.ramp(above, .16, .216, 1., .07))
        centre = self.ramp(self.op("ABSOLUTE", x), .04, self.info["width"]*.5, 1., .31)
        glow = self.product(body, centre)
        self.color = self.mix(body, (.012, .044, .029), (.009, .159, .05))
        self.rough, self.metal = .18, 0.
        self.base.inputs["IOR"].default_value = 1.49
        self.base.inputs["Coat Weight"].default_value = .34
        self.put(self.base.inputs["Emission Color"], (.047, .65, .163))
        self.put(self.base.inputs["Emission Strength"], self.product(glow, .65))
        opal = self.node("ShaderNodeBsdfTranslucent")
        self.put(opal.inputs["Color"], (.032, .53, .17))
        self.bsdf = self.shader_mix(self.product(body, .26), self.bsdf, opal.outputs[0])

    def thin_glass(self):
        # Panels and bottles are often a pair of very close skins. Keep
        # straight-through rays for shadows, even behind several panes.
        pane = self.kind == 'pane'
        tint = (.975, .988, .992) if pane else self.mix(.36, (.94, .96, .93), self.color)
        clear = self.node("ShaderNodeBsdfTransparent")
        self.put(clear.inputs["Color"], tint)
        if pane:
            self.bump(self.noise(self.p, 5.2, 2), .00046, .38)
        # A straight ray never bends inside the glass. Use the same
        # external angle on both faces or a back face at a shallow angle
        # would give spurious total internal reflection and black sashes.
        cosine = self.op("ABSOLUTE", self.vec("DOT_PRODUCT", self.normal, self.geom.outputs["Incoming"]))
        grazing = self.op("POWER", self.ramp(cosine, 0., 1., 1., 0.), 5.)
        reflect = self.op("MINIMUM", .24, self.op("MULTIPLY_ADD", grazing, .959, .041))
        gloss = self.node("ShaderNodeBsdfAnisotropic")
        self.put(gloss.inputs["Roughness"], .067 if pane else .124)
        self.put(gloss.inputs["Normal"], self.normal)
        surface = clear.outputs[0] if pane else self.shader_mix(.24, clear.outputs[0], self.bsdf)
        reflection = self.shader_mix(reflect, surface, gloss.outputs[0])
        shadow = self.node("ShaderNodeLightPath").outputs["Is Shadow Ray"]
        self.bsdf = self.shader_mix(shadow, reflection, clear.outputs[0])

    def glass(self):
        # UVs are metres relative to the sill. The integer diagonal cells
        # give every piece a consistent tilt, tint and roughness.
        u,v,_ = self.split(self.uv)
        pitch = self.info.get("pitch",.13)
        a,b = [self.product(self.op("MULTIPLY_ADD",v,sign*.62,u),1/pitch) for sign in (-1,1)]
        floor = self.op("SUBTRACT",self.split(self.local)[1],v)
        cell = self.xyz(self.op("FLOOR",a), self.op("FLOOR",b), self.op("ROUND",floor))
        random = self.node("ShaderNodeTexWhiteNoise",noise_dimensions='3D')
        self.put(random.inputs["Vector"],cell)
        wobble, silver, tint = self.split(random.outputs["Color"])
        shift = self.vec("SUBTRACT",random.outputs["Color"],(.5,.5,.5))
        strength = self.info.get("wobble", 1.)
        self.normal = self.vec("NORMALIZE",self.vec("ADD",self.normal,self.vec("SCALE",shift,.225*strength)))
        ripple = self.noise(self.p,7.,3)
        self.bump(ripple,.0038*strength,.63)
        # Two air/glass interfaces. The imperfect pane scatters some
        # daylight and still transmits to and from the actual interior.
        cosine = self.op("ABSOLUTE",self.vec('DOT_PRODUCT',self.normal,self.geom.outputs["Incoming"]))
        grazing = self.op("POWER",self.ramp(cosine,0,1,1,0),5)
        r = self.op("MULTIPLY_ADD",grazing,.9587,.0413)
        reflect = self.op("DIVIDE",self.product(2,r),self.op("ADD",1,r))
        pane = self.node("ShaderNodeBsdfTransparent")
        self.put(pane.inputs["Color"],self.mix(tint,(.58,.75,.73),(.77,.85,.67)))
        gloss = self.node("ShaderNodeBsdfAnisotropic")
        self.put(gloss.inputs["Roughness"],self.ramp(wobble,0.,1.,.049,.205))
        self.put(gloss.inputs["Normal"], self.normal)
        haze = self.node("ShaderNodeBsdfDiffuse")
        self.put(haze.inputs["Normal"],self.normal)
        self.put(haze.inputs["Color"],self.mix(tint,(.087,.221,.378),(.233,.391,.431)))
        through = self.shader_mix(self.ramp(silver,0.,1.,.16,.52),pane.outputs[0],haze.outputs[0])
        clear = self.shader_mix(reflect,through,gloss.outputs[0])
        if self.kind == "glass":
            self.bsdf = clear
            return
        def boundary(coord):
            return self.op("ABSOLUTE",self.op("SUBTRACT",self.op("FRACT",coord),.5))
        edge = self.op("MAXIMUM",boundary(a),boundary(b))
        came = self.ramp(edge,.44,.47)
        self.normal = self.geom.outputs["Normal"]
        # A worn convex bead along the came catches light across its
        # width. Oxidised lead scatters more than the hammered iron grille.
        bead = self.ramp(edge,.437,.5)
        self.bump(bead,.0031,.87)
        self.color = self.mix(bead,(.147,.151,.152),(.446,.451,.432))
        self.metal, self.rough = .32,.56
        self.bsdf = self.shader_mix(came,clear,self.bsdf)

    def water(self):
        waves = self.info.get("waves",1.)
        self.normal = self.geom.outputs['True Normal']
        self.base.inputs['IOR'].default_value = 1.333
        self.base.inputs['Transmission Weight'].default_value = .987
        self.color = (.68,.85,.78)
        self.metal = 0.
        # Overlapping, oblique wave trains. Stretched bands continually
        # change direction and strength across slower patches of current.
        x,_,z = self.split(self.local)
        q = self.xyz(x,z,0.)
        shelter = self.noise(q,.074,3)
        drift = self.op("MULTIPLY_ADD",self.noise(q,.24,3),.82,z)
        along = self.xyz(self.product(x,.19),drift,0.)
        cross = self.xyz(self.op("MULTIPLY_ADD",z,.39,x),self.op("MULTIPLY_ADD",x,-.21,drift),0.)
        swell = self.product(self.noise(along,.56,2,.48),.042)
        ripples = self.product(self.noise(along,2.38,2,.49),.013)
        crossing = self.product(self.noise(cross,3.8,2,.44),.0037)
        capillary = self.product(self.noise(along,13.,2,.45),.0011)
        shape = self.op("ADD",self.op("ADD",swell,ripples),self.op("ADD",crossing,capillary))
        self.bump(self.product(shape,self.ramp(shelter,.27,.68,.39,1.28)),waves,.71)
        self.rough = self.ramp(shelter,.27,.72,.016,.051)
        if self.info.get("absorption"):
            absorption = self.node("ShaderNodeVolumeAbsorption")
            absorption.inputs["Color"].default_value = (.31,.56,.39,1)
            absorption.inputs["Density"].default_value = self.info["absorption"]
            self.put(self.out.inputs["Volume"],absorption.outputs[0])
        shadow = self.node("ShaderNodeLightPath").outputs["Is Shadow Ray"]
        passing = self.node("ShaderNodeBsdfTransparent")
        passing.inputs[0].default_value = (.76,.85,.78,1.)
        self.bsdf = self.shader_mix(shadow,self.bsdf,passing.outputs[0])

    def foliage(self):
        if self.info.get("thin"):
            # Folded geometry supplies both the silhouette and local normals.
            # Matte reflection and broad transmission keep grazing light
            # out of a plastic specular lobe. Use linear vertex pigments.
            blade = self.kind == 'leaf'
            if not blade:
                # Broad patches dry at different rates across many tufts.
                dry = self.ramp(self.noise(self.p,.36,4),.28,.72)
                self.multiply(self.mix(dry,(.65,.88,.82),(1.05,1.12,1.39)))
            front = self.node("ShaderNodeBsdfDiffuse")
            self.put(front.inputs["Color"],self.color)
            self.put(front.inputs["Normal"],self.normal)
            front.inputs["Roughness"].default_value = .56
            back = self.node("ShaderNodeBsdfTranslucent")
            self.put(back.inputs["Normal"],self.normal)
            lit = self.vec("MULTIPLY",self.color,(1.39,1.29,.83) if blade else (1.09,1.12,.91))
            self.put(back.inputs["Color"],lit)
            self.bsdf = self.shader_mix(.51 if blade else .39,front.outputs[0],back.outputs[0])
            if blade:
                through = self.node("ShaderNodeBsdfTransparent")
                self.put(through.inputs["Color"],self.vec("SCALE",lit,1.18))
                self.bsdf = self.shader_mix(.09,self.bsdf,through.outputs[0])
            return
        if self.kind == "leaf" and "pigment" in self.info:
            # Replace the source's baked crown darkness with leaf pigments.
            # Keep fine local colour variation. Cycles shades the full crown.
            pale = self.info["pigment"] == "silver"
            lightness = self.vec("DOT_PRODUCT",self.color,(.21,.72,.07))
            dye = self.ramp(lightness,.17 if pale else .036,.68 if pale else .184,.85,1.065)
            cluster = self.ramp(self.noise(self.p,1.06,3),.29,.72)
            yellow = self.ramp(self.noise(self.p,14.,2),.28,.73)
            greens = self.mix(yellow,(.059,.124,.021),(.231,.34,.058))
            gold = self.mix(yellow,(.46,.192,.009),(.91,.67,.061))
            autumn = self.weather.get("autumn",0)
            age = self.product(autumn,self.ramp(cluster,.12,.8,.29 if pale else .76,1.18))
            self.color = self.mix(age,greens,gold)
            self.tone(dye)
            self.rough = .66
            self.base.inputs["Specular IOR Level"].default_value = .22
        elif self.kind == "hedge":
            self.tone(self.ramp(self.noise(self.p,38.,2),.21,.76,.52,1.02))
        elif self.kind == "reed":
            self.tone(self.ramp(self.noise(self.p,5.,3),.26,.72,.87,1.43))
        self.bump(self.noise(self.p,47,2),.0006,.22)
        other = self.node("ShaderNodeBsdfTranslucent")
        self.put(other.inputs["Color"],self.color)
        self.bsdf = self.shader_mix(.34 if self.kind == "leaf" else .23,self.bsdf,other.outputs[0])
        if self.kind == "leaf":
            # A small unscattered component in the film of the blade.
            through = self.node("ShaderNodeBsdfTransparent")
            self.put(through.inputs["Color"],self.color)
            self.bsdf = self.shader_mix(.075,self.bsdf,through.outputs[0])

    def veil(self):
        x,y,_ = self.split(self.uv)
        if self.kind == 'stain':
            lines = self.noise(self.vec("MULTIPLY",self.p,(13,13,.83)),1.6,4)
            taper = self.ramp(y,.04,.94,1.,.06)
            spread = self.op("MULTIPLY_ADD",lines,.4,.68)
            width = self.ramp(self.op("ABSOLUTE",x),.05,spread,.82,0.)
            self.alpha = self.product(width,taper,self.ramp(lines,.26,.74,.15,.94))
            self.color = (.064,.056,.035)
        else:
            radius = self.vec('DISTANCE', self.uv, (.5,.5,0))
            soft = self.ramp(radius, .08, .5, 1., 0.)
            fading = self.op("MULTIPLY", self.attr("damp", True, True), soft)
            self.alpha = self.op("MULTIPLY", fading, self.noise(self.p, 1.8, 5))

    def finish(self):
        for socket, v in (("Base Color", self.color), ("Normal", self.normal), ("Roughness", self.rough),
                          ("Metallic", self.metal), ("Alpha", self.alpha)):
            self.put(self.base.inputs[socket], v)
        self.put(self.out.inputs["Surface"], self.bsdf)
        return self.material


def surface(src, spec, quick):
    f = Finish(src,spec)
    k = f.kind
    if k in {"ashlar","cutStone","mortar","stone","lime"}:
        f.stone(quick)
    elif k == "plaster":
        run = f.noise(f.vec('MULTIPLY',f.p,(2.4,2.4,.4)),.84)
        f.tone(f.ramp(run,.27,.7,.76,1.06))
        f.bump(f.noise(f.p,33,3),.0021)
    elif k in {"slate","tile"}:
        f.roof()
    elif k in {"terrain","yard","track","gravel","soil","cobbles"}:
        f.soil(quick)
    elif k in {"timber","bark"}:
        f.timber()
    elif k == "brick":
        f.brick()
    elif k == "boards":
        f.floorboards()
    elif k in {"pane", "bottleGlass"}:
        f.thin_glass()
    elif k == "greenGlass":
        f.green_glass()
    elif k == "practical":
        f.put(f.base.inputs["Emission Color"], (1., .48, .16))
        f.put(f.base.inputs["Emission Strength"], 3.25)
    elif k == "liquid":
        f.base.inputs["IOR"].default_value = 1.333
        f.base.inputs["Transmission Weight"].default_value = .64
        f.metal = 0.
        f.rough = .077
    elif k in {"glass","leadedGlass"}:
        f.glass()
    elif k == "water":
        f.water()
    elif k in {"leaf","grass","plant","hedge","reed"}:
        f.foliage()
    elif k in {"stain","smoke"}:
        f.veil()
    elif k == "opening":
        empty = f.node("ShaderNodeBsdfTransparent")
        empty.inputs["Color"].default_value = (1,1,1,1)
        f.bsdf = empty.outputs[0]
    elif k == "lead":
        f.metal, f.rough = .59,.54
    elif k == "gilding":
        f.metal, f.rough = .91,.31
    elif k == "cloth":
        f.base.inputs["Sheen Weight"].default_value = .18
        weave = f.node("ShaderNodeBsdfTranslucent")
        f.put(weave.inputs["Color"],f.color)
        f.bsdf = f.shader_mix(f.info.get("translucency",.14),f.bsdf,weave.outputs[0])
    elif k != "standard":
        raise ValueError(f"Unknown surface {k!r} for {f.key}")
    return f.finish()


def frame(scene, args, lens, path):
    r = scene.render
    width, height = lens["size"]
    if args.quick:
        width, height = 960, round(960 * height / width)
    r.resolution_x, r.resolution_y = args.size or (width, height)
    fmt = {".webp": "WEBP", ".jpg": "JPEG"}.get(path.suffix.lower(), "PNG")
    r.image_settings.file_format = fmt
    r.image_settings.color_mode = 'RGB'
    if fmt == "PNG":
        r.image_settings.color_depth = '16'
        r.image_settings.compression = 20
    else:
        r.image_settings.quality = 96
    r.filepath = str(path)
    camera(scene, lens)
    log(f"{path.name} {r.resolution_x}x{r.resolution_y} / {scene.cycles.samples} spp / AgX")


def render(scene, path, backend):
    try:
        result = bpy.ops.render.render(write_still=True)
    except RuntimeError as err:
        # A device may be enumerated but fail to load the OptiX kernel.
        # Do not retry a cancelled job, allocation failure or output error.
        message = str(err).lower()
        if (backend != "OPTIX" or "optix" not in message or
                any(s in message for s in ("memory", "cancel", "timeout", "lost", "illegal address"))):
            raise
        log(f"OptiX initialization failed ({err}), trying CUDA")
        backend = device(scene, False, ("CUDA",))
        result = bpy.ops.render.render(write_still=True)
    if "FINISHED" not in result or not path.is_file():
        raise RuntimeError("Blender did not finish writing " + path.name)
    if not path.name.endswith(".part.png"):
        log("Saved " + str(path))
    return backend


def complete_png(path, size):
    """Only trust completed RGB16 renders of the requested dimensions."""
    header = b"\x89PNG\r\n\x1a\n\0\0\0\rIHDR" + struct.pack(">IIBB", *size, 16, 2)
    try:
        with path.open("rb") as f:
            if f.read(len(header)) != header:
                return False
            f.seek(-12, 2)
            return f.read() == b"\0\0\0\0IEND\xaeB\x60\x82"
    except FileNotFoundError:
        return False


def pending_frames(animation, args):
    if not animation:
        raise ValueError("Use an untimed film or all export for --range")
    first, last = args.frames
    cameras = animation["cameras"]
    if last >= len(cameras):
        raise ValueError(f"Last frame is {len(cameras)-1}")
    if args.png.exists() and not args.png.is_dir():
        raise ValueError("With --range, OUTPUT must be a directory")
    jobs = []
    for n in range(first, last+1):
        path = args.png / f"frame-{n:04d}.png"
        if not complete_png(path, animation["size"]):
            jobs.append((n, path))
    log(f"Range {first}-{last}: {len(jobs)} to render, {last-first+1-len(jobs)} already complete")
    return jobs


def pose_at(track, n):
    poses = track["poses"]
    return poses[max(0, min(len(poses)-1, n-track["first"]))]


def render_sequence(scene, args, animation, jobs, animated, backend):
    cameras, tracks = animation["cameras"], animation["tracks"]
    if tracks.keys() != animated.keys():
        raise ValueError("Animated mesh groups differ from the exported controls")
    scene.render.fps, scene.render.fps_base = animation["fps"], 1.
    scene.frame_start, scene.frame_end = 0, len(cameras)-1
    args.png.mkdir(parents=True, exist_ok=True)
    previous = {}
    hold, still = animation.get("hold", len(cameras)), None
    costs = []
    for n, path in jobs:
        start = time.perf_counter()
        temp = path.with_name(f".{path.stem}.{os.getpid()}.part.png")
        try:
            if n >= hold and still is not None:
                # The last pose is locked, including every lamp. Reuse an
                # actual render from this run so grain cannot crawl under a title.
                copyfile(still, temp)
            else:
                scene.frame_set(n)
                for key, objects in animated.items():
                    track = tracks[key]
                    if "visibleFrom" in track:
                        hidden = n < track["visibleFrom"]
                        if previous.get(key) != hidden:
                            for obj in objects:
                                obj.hide_render = hidden
                            previous[key] = hidden
                        continue
                    # Absolute transforms support cold starts and holes in a range.
                    pose = pose_at(track, n)
                    if previous.get(key) != pose:
                        matrix = BASIS @ col_matrix(pose)
                        for obj in objects:
                            obj.matrix_world = matrix
                        previous[key] = pose
                log(f"Film frame {n} at {n/animation['fps']:.3f}s")
                frame(scene, args, cameras[n], temp)
                backend = render(scene, temp, backend)
                if n >= hold:
                    still = path
            if not complete_png(temp, animation["size"]):
                raise RuntimeError(f"Incomplete frame {n}")
            temp.replace(path)
            elapsed = time.perf_counter()-start
            if n < hold or still == path:
                costs.append(elapsed)
            log(f"Saved {path} in {elapsed:.2f} s")
        finally:
            temp.unlink(missing_ok=True)
    if costs:
        log(f"First render {costs[0]:.2f} s. {len(costs)} renders and {len(jobs)-len(costs)} hold copies.")
        if len(costs)>1:
            warm = costs[1:]
            log(f"Subsequent renders averaged {sum(warm)/len(warm):.2f} s, "
                f"maximum {max(warm):.2f} s, {sum(c>8 for c in warm)} over 8 s.")


def main():
    args = options()
    src = Archive(args.directory)
    animation = src.scene.get("animation")
    # A portable export can carry a requested range. Explicit loader
    # flags take precedence, e.g. when splitting it between machines.
    if animation and "request" in animation:
        request = animation["request"]
        if args.frames is None:
            if args.quick or args.size:
                raise ValueError("A film range has a fixed gate")
            args.frames = request["range"]
        args.samples = args.samples or request.get("samples")
    if args.frames is not None:
        jobs = pending_frames(animation, args)
        if not jobs:
            return
    log("Blender " + bpy.app.version_string)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    backend = configure(scene, args, src.scene)
    if args.frames is None:
        frame(scene, args, src.scene["lens"], args.png)
    settings = src.scene["light"]
    daylight(scene, settings)
    if "interior" in settings:
        interior(scene, settings["interior"])
    else:
        air(scene, src.scene["grade"])
    try:
        animated = geometry(scene, src, args.quick, args.cpu)
    finally:
        src.close()
    if args.frames is not None:
        render_sequence(scene, args, animation, jobs, animated, backend)
        return
    args.png.parent.mkdir(parents=True, exist_ok=True)
    backend = render(scene, args.png, backend)
    for shot in src.scene.get("batch", [])[1:]:
        path = args.png.with_name(shot["file"])
        frame(scene, args, shot["lens"], path)
        backend = render(scene, path, backend)


if __name__ == "__main__":
    main()
