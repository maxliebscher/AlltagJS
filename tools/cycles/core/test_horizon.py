"""Run with bpy 5.2 or blender -b --factory-startup --python-exit-code 1 -P ..."""
import math
import sys
import tempfile
from pathlib import Path
import bpy
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import render as core


def check():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.render.engine = 'CYCLES'
    s.cycles.device = 'CPU'
    s.cycles.samples = 2
    s.view_layers[0].use_pass_z = True
    s.cycles.use_denoising = False
    s.render.resolution_x, s.render.resolution_y = 80, 48
    s.render.resolution_percentage = 100
    s.render.filter_size = .01  # isolate angular variation from subpixel jitter
    s.render.image_settings.file_format = 'OPEN_EXR'
    s.render.image_settings.color_depth = '32'
    bpy.ops.object.camera_add(rotation=(math.pi/2,0,0))
    s.camera = bpy.context.object
    s.camera.data.clip_end = 20000
    s.camera.data.lens = 34
    sky = dict(direction=[-.8,.5,.3],angularDiameter=.02,energy=4,color=[1,.9,.72],
               altitude=0,turbidity=3,clear=.19,clouds=.36,skyStrength=.72,
               cloudColor=[.82,.9,1.04],skyHaze=True)
    grade = dict(hazeStart=0,haze=.001,air=[.1,.2,.3])
    core.daylight(s, dict(sky, skyHaze=False))
    core.air(s, grade)
    assert s.compositing_node_group is not None
    core.daylight(s, sky)
    core.air(s, grade)
    assert s.compositing_node_group is None
    bpy.ops.mesh.primitive_plane_add(size=28000,rotation=(math.pi/2,0,0))
    plane = bpy.context.object
    m = bpy.data.materials.new('Dark field')
    if m.node_tree is None:
        m.use_nodes = True
    m.node_tree.nodes.get('Principled BSDF').inputs['Base Color'].default_value=(.02,.04,.01,1)
    plane.data.materials.append(m)
    core.sky_haze(s,m,grade)
    with tempfile.TemporaryDirectory() as out:
        def radiance(d):
            plane.location.y = d
            plane.hide_render = d == 0
            s.render.filepath = str(Path(out)/f'{d}.exr')
            bpy.ops.render.render(write_still=True)
            img = bpy.data.images.load(s.render.filepath)
            rgb = np.array(img.pixels[:]).reshape(48,80,4)[:,:,:3]
            bpy.data.images.remove(img)
            return rgb
        sky = radiance(0)
        assert np.isfinite(sky).all() and np.ptp(sky) > .05
        # The central rows cross the astronomical horizon, in both directions.
        luminance = sky @ [.2126,.7152,.0722]
        assert np.min(np.diff(luminance.reshape(48,10,8).mean(axis=2)[27:19:-1],axis=0)) > -.005
        differences = [abs(radiance(d)-sky).max() for d in (100,2000,14000)]
        print('maximum linear RGB errors', differences)
        assert differences[0] > differences[1] > differences[2]
        assert differences[2] < .0001


if __name__ == '__main__':
    check()
