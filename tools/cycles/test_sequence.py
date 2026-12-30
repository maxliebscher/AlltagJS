"""Exercise the range loop with a file-writing test double, without Blender."""
from pathlib import Path
from types import SimpleNamespace
import struct
import tempfile
import unittest
from unittest.mock import patch
import zlib

if __package__:
    from .core import render as loader
else:
    from core import render as loader


def blank_png(size):
    def chunk(name, data):
        return struct.pack('>I', len(data)) + name + data + struct.pack('>I', zlib.crc32(name + data))
    head = struct.pack('>IIBBBBB', *size, 16, 2, 0, 0, 0)
    pixels = bytes((size[0]*6+1)*size[1])
    return (b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', head) +
            chunk(b'IDAT', zlib.compress(pixels)) + chunk(b'IEND', b''))


class SequenceTest(unittest.TestCase):
    def setUp(self):
        out = Path(__file__).resolve().parents[2] / "test-results"
        out.mkdir(exist_ok=True)
        temp = tempfile.TemporaryDirectory(dir=out)
        self.addCleanup(temp.cleanup)
        self.output = Path(temp.name)
        self.data = dict(fps=30, size=[1280,720], cameras=list(range(900)),
                         tracks={"hinge": dict(first=450, poses=[("a",), ("b",), ("c",)])})

    def args(self, a, b):
        return loader.options([".", str(self.output), "--range", str(a), str(b), "--samples", "128"])

    def test_interior_settings(self):
        scene = SimpleNamespace(render=SimpleNamespace(), cycles=SimpleNamespace(),
                                view_settings=SimpleNamespace(), display_settings=SimpleNamespace(),
                                view_layers=[SimpleNamespace(cycles=SimpleNamespace())])
        data = {"light": {"interior": {}}, "grade": {"kelvin": 5450, "exposure": .92}}
        for flags, samples, minimum, persistent in [
                ([], 1024, 512, False),
                (["--range", "0", "899"], 40, 12, True),
                (["--range", "0", "899", "--samples", "128"], 128, 12, True)]:
            args = loader.options([".", "frames here", *flags])
            self.assertEqual(args.png, Path.cwd().resolve() / "frames here")
            with patch.object(loader, "device", return_value="OPTIX"):
                loader.configure(scene, args, data)
            self.assertEqual(scene.cycles.samples, samples)
            self.assertEqual(scene.cycles.adaptive_min_samples, minimum)
            self.assertEqual(scene.cycles.adaptive_threshold, .018 if persistent else .004)
            self.assertEqual(scene.cycles.denoising_use_gpu, persistent)
            self.assertTrue(scene.cycles.use_adaptive_sampling)
            self.assertEqual(scene.render.use_persistent_data, persistent)

    def test_two_machines(self):
        a, b = self.args(0,449), self.args(450,899)
        self.assertEqual(a.directory, Path.cwd().resolve())
        self.assertEqual(a.samples, 128)
        jobs = loader.pending_frames(self.data, a) + loader.pending_frames(self.data, b)
        self.assertEqual([n for n, _ in jobs], list(range(900)))
        self.assertEqual(len({p for _, p in jobs}), 900)
        self.assertEqual(jobs[-1][1], self.output / "frame-0899.png")
        with self.assertRaises(ValueError):
            loader.pending_frames(self.data, self.args(1,900))
        with self.assertRaises(ValueError):
            loader.pending_frames(None, a)

    def test_portable_range_and_loader_override(self):
        self.data["request"] = {"range": [0,899], "samples": 40}
        archive = SimpleNamespace(scene={"animation": self.data})
        for flags, frames, samples in [
                ([], [0,899], 40),
                (["--range", "405", "899"], [405,899], 40),
                (["--range", "7", "8", "--samples", "96"], [7,8], 96)]:
            args = loader.options([".", str(self.output), *flags])
            with patch.object(loader, "options", return_value=args), \
                    patch.object(loader, "Archive", return_value=archive), \
                    patch.object(loader, "pending_frames", return_value=[]) as pending:
                # Already complete. No graphics host or geometry import.
                loader.main()
                pending.assert_called_once_with(self.data, args)
            self.assertEqual(args.frames, frames)
            self.assertEqual(args.samples, samples)

    def test_resume_and_random_access(self):
        args = self.args(449,454)
        good = blank_png(self.data["size"])
        (self.output / "frame-0450.png").write_bytes(good)
        (self.output / "frame-0452.png").write_bytes(good[:-7])
        (self.output / "frame-0453.png").write_bytes(blank_png([2,2]))
        jobs = loader.pending_frames(self.data,args)
        self.assertEqual([n for n,_ in jobs],[449,451,452,453,454])
        obj, other = SimpleNamespace(), SimpleNamespace()
        poses = []
        scene = SimpleNamespace(render=SimpleNamespace(), frame_set=lambda n: setattr(scene,'number',n))

        class Basis:
            def __matmul__(self, value):
                return value

        def camera(s, opts, lens, path):
            self.assertEqual(lens,s.number)
            self.assertEqual(obj.matrix_world,other.matrix_world)
            poses.append(obj.matrix_world)

        interrupt_at = 453

        def write(s, path, backend):
            self.assertTrue(path.name.endswith(".part.png"))
            path.write_bytes(good[:100] if s.number == interrupt_at else good)
            return backend

        with patch.multiple(loader, BASIS=Basis(), col_matrix=tuple, frame=camera, render=write, create=True):
            with self.assertRaisesRegex(RuntimeError, "Incomplete frame 453"):
                loader.render_sequence(scene,args,self.data,jobs,{"hinge":[obj,other]},"GPU")
        self.assertEqual(poses,[("a",),("b",),("c",),("c",)])
        self.assertFalse(any(self.output.glob("*.part.png")))
        self.assertEqual([n for n,_ in loader.pending_frames(self.data,args)],[453,454])
        # A second machine can fill the gap without any previous poses.
        interrupt_at = None
        obj, other = SimpleNamespace(), SimpleNamespace()
        with patch.multiple(loader, BASIS=Basis(), col_matrix=tuple, frame=camera, render=write, create=True):
            loader.render_sequence(scene, args, self.data, loader.pending_frames(self.data, args),
                                   {"hinge": [obj, other]}, "GPU")
        self.assertEqual(poses[-2:], [("c",), ("c",)])
        self.assertEqual(loader.pending_frames(self.data, args), [])
        self.assertEqual(scene.render.fps, 30)
        self.assertEqual((scene.frame_start, scene.frame_end), (0, 899))

    def test_switch_and_hold(self):
        self.data.update(hold=810, tracks={"lamp": dict(visibleFrom=809)})
        lamp = SimpleNamespace()
        scene = SimpleNamespace(render=SimpleNamespace(), frame_set=lambda n: setattr(scene,'number',n))
        png = blank_png(self.data["size"])
        rendered = []

        def write(s, path, backend):
            rendered.append((s.number, lamp.hide_render))
            path.write_bytes(png)
            return backend

        with patch.multiple(loader, frame=lambda *args: None, render=write):
            for a,b in [(808,813),(895,899)]:
                args = self.args(a, b)
                loader.render_sequence(scene, args, self.data, loader.pending_frames(self.data,args),
                                       {"lamp": [lamp]}, "GPU")
                self.assertEqual(loader.pending_frames(self.data,args), [])
        self.assertEqual(rendered, [(808,True), (809,False), (810,False), (895,False)])
        self.assertEqual((self.output / "frame-0899.png").read_bytes(), png)


if __name__ == "__main__":
    unittest.main()
