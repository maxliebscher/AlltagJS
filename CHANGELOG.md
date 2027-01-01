# Changelog

## Unreleased

- Open the hall with a still taken from the live view. Colours no longer jump when the scene appears, and the first picture is about 185 kB instead of 1.1 MB.
- Draw studio contact shadows 0.01 mm above the surface without a depth bias. This stops them showing through paper in WebGPU.
- Separate opposite sheet surfaces and correct normals at sharp folds. Check all three detail levels for overlapping layers below 0.05 mm and for reversed normals.
- Fit the demo's contact shadows to the underside of small and flat objects. Raised edges cast a softer, lighter shadow. Inactive supports leave no mark.
- Pack the hall shadows into one draw and refresh the four light maps for the current hall geometry.
- Add a [comparison page and measurements](docs/measurements.md#contact-shadows) for both renderers.
