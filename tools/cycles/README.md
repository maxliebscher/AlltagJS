# The prop store

Run these commands from the repository root with Node 24 and the project's installed development packages. Only the render commands need Blender 5.2 or 5.3 with a Cycles GPU. Put `blender` on PATH or set `BLENDER` to the executable.

```sh
node tools/cycles/check.mjs
node tools/cycles/export.mjs overview
node tools/cycles/render.mjs all
```

The last command builds and checks one archive, imports the hall once and renders the eight stills in sequence. Stills use 1,024 samples, an adaptive minimum of 512 and a threshold of 0.004. Review `test-results/cycles/pictures/` before copying the files to `docs/media/`. A failed GPU selection stops the render.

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

`overview --time 2.4` follows the same camera. Other views keep their camera and sample the controls at that time. A timed render writes one 16-bit PNG. Each export replaces the archive for that view.

### Pullback cues

| Seconds | Movement | Position in the picture |
| --- | --- | --- |
| 0–2.8 | The watch lid opens to reveal the hands. | Left of centre, chain curving right |
| 3.8–6.1 | The telegraph key taps twice. | Top centre to centre |
| 8.9–13.3 | The postcard rack turns. | Right towards centre |
| 14.6–18.1 | The blue pump handle strokes and returns. | Upper left |
| 17.3–20.6 | The picnic basket opens. | Lower right, beside the aisle |
| 20.7–24.9 | The two brass gears turn together. | Lower left |
| 21.5–25.6 | The ice cart lid lifts and slides back. | Right, below the striped awning |
| 23–26.4 | The typewriter carriage travels. | Lower left, just left of the gears |
| 25.5–29.8 | The balance pans rock and settle. | Lower right, left of the coffee pot |
| 26.1–29.6 | The red coffee pot lid swings up and down. | Lower right corner |

### Rendering on two machines

The film has **900 frames at 30 fps**, numbered **0–899 inclusive**. Each frame samples the camera and controls at `frame / 30` seconds. The final six frames hold the overview. Run one command on each machine in its own copy of this checkout. The sample count below is an example.

```sh
node tools/cycles/render.mjs film --range 0 449 --samples 256
node tools/cycles/render.mjs film --range 450 899 --samples 256
```

Each command imports one scene, then updates its camera and moving parts in the same Blender process. Output is 1280 × 720 RGB16 PNG in `test-results/cycles/frames/frame-0000.png` through `frame-0899.png`. Use `--output path/to/frames` to choose another folder. Relative paths start at the working directory.

To share a single export, run `node tools/cycles/export.mjs film` once. Copy the entire `test-results/cycles/film/` directory, including its loader, to both machines. For example, with the copy in `./film`, run the following for the second half.

```sh
blender -b --factory-startup --python-exit-code 1 -P film/cycles_renderer.py -- film frames --range 450 899 --samples 256
```

Untimed `film` and `all` exports include the full animation. Both commands can resume after interruption. A frame gets its final name only after the render succeeds. The loader skips an existing PNG with the expected dimensions, RGB depth and end marker. Choose a fresh output directory when changing the scene or sample count.

## Checks

The check lists missing public kinds, measures the visible meshes and checks oriented bounds against props, walls and joinery. It traces connected fixtures back to the floor. On a modelled counter it tests bottom vertices against the supporting triangles. The fitting tolerance is 0.5 mm. These checks cover placement, without simulating structural loads.

The centre aisle is 95 cm wide. The loading bay and boat store each have a clear aisle at least a metre wide. The main subjects must fit the overview and the inner 80% of the share image. The complete camera curve needs 8 cm clearance. Moving props use swept bounds from 65 poses and 64 intermediate checks.

At every frame of a cue the check projects the whole prop, then traces a sightline and a daylight path through an opening to a moving surface. It also checks focus on the watch for the first three seconds. These geometric tests cannot predict final exposure or noise. Run `python -B tools/cycles/test_sequence.py` to test range splitting, skipped frames and interrupted writes without a graphics host.

The exporter reads back each compressed buffer and texture. Its memory allowance includes geometry, instances, acceleration structures, image buffers and overhead. Check peak VRAM on the render machine. Inspect window transmission, sun shafts, shadow noise and the close focus on the watch before committing to a sequence.
