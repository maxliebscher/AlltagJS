# The prop store

Run these commands from the repository root with Node 24 and the project's installed development packages. Only the render commands need Blender 5.2 or 5.3 with a Cycles GPU. Put `blender` on PATH or set `BLENDER` to the executable.

```sh
node tools/cycles/check.mjs
node tools/cycles/export.mjs overview
node tools/cycles/render.mjs all
```

The last command builds and checks one archive, imports the hall once and renders the eight stills in sequence. Review the files in `test-results/cycles/pictures/` before copying them to `docs/media/`. A failed GPU selection stops the render.

| Picture | Size | Single GPU render |
| --- | --- | --- |
| `overview.webp` | 3200 × 1800 | `node tools/cycles/render.mjs overview` |
| `share.jpg` | 1280 × 640 | `node tools/cycles/render.mjs share` |
| `gallery-street.webp` | 1920 × 1080 | `node tools/cycles/render.mjs street` |
| `gallery-workshop.webp` | 1920 × 1080 | `node tools/cycles/render.mjs workshop` |
| `gallery-kitchen.webp` | 1920 × 1080 | `node tools/cycles/render.mjs kitchen` |
| `gallery-market.webp` | 1920 × 1080 | `node tools/cycles/render.mjs market` |
| `gallery-garden.webp` | 1920 × 1080 | `node tools/cycles/render.mjs garden` |
| `gallery-desk.webp` | 1920 × 1080 | `node tools/cycles/render.mjs desk` |

## Film

[film.json](film.json) holds seconds, eye and aim in metres, focal length in millimetres on a 36 mm gate, f-number and absolute control keys. The camera pulls back from the watch and settles on the overview at 30 seconds. The stills use that final pose. `film` starts at zero.

```sh
node tools/cycles/export.mjs film --time 2.4
node tools/cycles/render.mjs film --time 2.4
```

`overview --time 2.4` follows the same camera. Other views keep their camera and sample the controls at that time. A timed render writes a 16-bit PNG. Each export replaces the working archive in `test-results/cycles/<view>/`, so finish a frame before starting the next one.

## Checks

The check lists missing public kinds, measures the visible meshes and checks oriented bounds against props, walls and joinery. It traces connected fixtures back to the floor. On a modelled counter it tests bottom vertices against the supporting triangles. The fitting tolerance is 0.5 mm. These checks cover placement, without simulating structural loads.

The centre aisle is 95 cm wide. The loading bay and boat store each have a clear aisle at least a metre wide. The main subjects must fit the overview and the inner 80% of the share image. The complete camera curve needs 8 cm clearance. Moving props use swept bounds from 65 poses and 64 intermediate checks. Each stroke must move a part in the camera frame.

The exporter reads back each compressed buffer and texture. Its memory allowance includes geometry, instances, acceleration structures, image buffers and overhead. Check peak VRAM on the render machine. Inspect window transmission, sun shafts, shadow noise and the close focus on the watch before committing to a sequence.
