"""Small numerical checks for the receiver, without a Blender installation."""
import unittest
import numpy as np
from bake import sample_faces, vertex_atlas


class HallReceiver(unittest.TestCase):
    def test_end_rails_and_sheet(self):
        # The ends of a 1.48 m board disappear 35 mm under its end stops.
        board = [[0, 0, 0], [0, 0, .1], [1.48, 0, 0], [1.48, 0, .1]]
        points = np.float32(board + [[0, 1, 0], [0, 2, 0], [1, 1, 0]])
        faces = np.int32([[0, 1, 2], [2, 1, 3], [4, 5, 6]])
        samples, index, n = sample_faces(points, faces, {"paper": (4, 3)}, {"paper": (7, 3)})
        self.assertEqual(n, 10)
        np.testing.assert_array_equal(index, [0, 1, 2, 2, 1, 3, 4, 5, 6, 9, 8, 7])
        self.assertTrue(np.all((samples[:6, 0] > .035) & (samples[:6, 0] < 1.445)))
        self.assertTrue(np.all(samples[:6, 1] > 0))
        self.assertTrue(np.all(samples[6:9, 2] < 0))
        self.assertTrue(np.all(samples[9:, 2] > 0))

        # Inward face sees no light. Only its reverse receives the sky.
        colours = np.zeros((len(index), 3), dtype=np.float32)
        colours[:3] = .25
        colours[3:6] = .75
        colours[9:] = (1, .7, .4)
        chart = vertex_atlas(colours, index, n, 4, 3).reshape(-1, 3)
        np.testing.assert_allclose(chart[:4, 0], [.25, .5, .5, .75])
        np.testing.assert_array_equal(chart[4:7], 0)
        np.testing.assert_allclose(chart[7:10], colours[9:])
        np.testing.assert_array_equal(chart[10:], 0)

    def test_reverse_rows_cannot_overwrite_front_samples(self):
        with self.assertRaisesRegex(ValueError, "reverse chart"):
            sample_faces(np.eye(3, dtype=np.float32), np.int32([[0, 1, 2]]),
                         {"cloth": (0, 3)}, {"cloth": (2, 3)})


if __name__ == "__main__":
    unittest.main()
