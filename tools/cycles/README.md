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

## Trailer

[film.json](film.json) describes the cut at **30 fps, 1280 × 720**. Frames start at zero. The first six cuts are hard cuts. The camera stays with the top as it falls onto its painted side, then pulls back to the published overview. The last three seconds leave the rafters clear for a title in the edit.

| Frames, inclusive | Start in seconds | Model ID | Action |
| --- | ---: | --- | --- |
| 0–71 | 0.000 | `pocketWatch` | The gilt cover opens on the desk. |
| 72–137 | 2.400 | `gearPair` | The crank turns the large wheel. The smaller gear turns twice as fast. |
| 138–213 | 4.600 | `telegraphKey` | The lever sends GO in Morse code (`--. ---`). |
| 214–279 | 7.133 | `violinCase` | The lid lifts to reveal the violin against blue lining. |
| 280–350 | 9.333 | `typewriter` | Four strikes advance the carriage four columns. The carriage returns. |
| 351–413 | 11.700 | `balanceScale` | The pans swing and settle level. |
| 414–473 | 13.800 | `spinningTop` | The painted shoulder turns above the steel point. |
| 474–809 | 15.800 | Reveal | The camera crosses the aisle and rises over the gears. |
| 810–899 | 27.000 | Overview | Locked picture, no lettering. |

### Reveal cues

| Frames | Model ID | Where to look |
| --- | --- | --- |
| 474–514 | `spinningTop` | The top slows and tips over at the centre of the desk. |
| 541–617 | `postcardStand` | The rack turns on the right, in front of the boat. |
| 584–651 | `newsKiosk` | The shutters rise behind the boat, just right of centre. |
| 614–670 | `handPump` | The long handle dips and returns as the blue pump enters from the left. |
| 636–694 | `travellingCoach` | A door opens to the right of the kiosk. |
| 672–725 | `picnicBasket` | The wicker lid lifts on the floor, right of the aisle. |
| 684–785 | `gearPair` | The teeth enter from the lower left. Focus passes across the wheels. |
| 699–749 | `wheelChandelier` | Eight globes come on in succession above the kiosk. |
| 734–805 | `balanceScale` | The pans move again on the right worktop. |

[film-sounds.json](film-sounds.json) gives the frame, seconds, model ID and sound for manual editing. Use `frame` for sync. `time` is rounded to six decimal places. `until` includes the last frame of a sustained sound. `pitchFrames` gives the individual gear pitches. The file contains cues only.

### Render the trailer

From the repository root, this command builds and checks the scene, imports it once and renders the inclusive range.

```sh
node tools/cycles/render.mjs film --range 0 899 --samples 40
```

Frames are RGB16 PNGs in `test-results/cycles/trailer-frames/`, from `frame-0000.png` to `frame-0899.png`. Use `--output path/to/frames` to choose another folder. Relative paths start at the working directory. Use a fresh directory after changing the scene or the sample count.

To export without rendering, run `node tools/cycles/export.mjs film --range 0 899 --samples 40`. Copy the entire `test-results/cycles/film/` folder to a render machine. It contains the loader, meshes, textures, cameras, object transforms and cues. **Run this command inside that folder** with Blender on PATH.

```sh
blender -b --factory-startup --python-exit-code 1 -P cycles_renderer.py -- . ../trailer-frames --range 0 899 --samples 40
```

For two machines use `--range 0 404` and `--range 405 899`. The loader renders the first requested hold frame once per run and copies it through the hold. This keeps the grain still and leaves about 405 renders per machine. Explicit loader flags override the exported range and samples. A range uses persistent scene data and defaults to 40 samples. Check the first render time, subsequent peak time and count over eight seconds in the log.

Restart with the same command after an interruption. Only complete RGB16 frames of the right size with a PNG end marker are skipped. The loader writes to a temporary file before renaming it. Each frame has absolute poses, so ranges can start during a key strike or midway through the lamp sequence.

For a single frame, `node tools/cycles/export.mjs film --time 9.7` writes frame 291 to a separate `film-frame/` archive. `overview --time` follows the film camera. Other views keep their camera and sample the controls at that time. Lens keys use metres for eye, aim and focus, millimetres for focal length on a 36 mm gate and an f-number for aperture.

## Live hall lighting

The hall starts with procedural daylight, a local reflection capture and a live sun shadow. The optional bake replaces the diffuse fill. It uses the same fixed geometry as the Pages build. The library needs no image files.

Run `node tools/bake-hall.mjs` at the repository root. Copy all of `test-results/hall-bake/` to the render machine. From that directory run one command per part with Blender 5.2 on PATH.

```sh
blender --background --factory-startup --python-exit-code 1 --python bake.py -- floor
blender --background --factory-startup --python-exit-code 1 --python bake.py -- shell
blender --background --factory-startup --python-exit-code 1 --python bake.py -- props
blender --background --factory-startup --python-exit-code 1 --python bake.py -- probes
```

Each command writes one file in `output/`. The two UV maps cover the floor and the structure, including walls, roof, beams and benches. Each of the four mechanisms and the display stand has six directional samples. Cycles contributes direct sky and indirect sky and sun. Direct sun, local lamps, reflections and the display transform stay live.

The prop job samples inside each triangle, clear of joints where a vertex can sit inside another part. The original mesh still casts shadows and reflects light. Paper, cloth and fine fibres carry separate front and back values. The renderer picks the visible side. For an older one-sided return it estimates missing fill from the windows.

Copy completed `.bin` files back to `test-results/hall-bake/output/` for local review. To replace just the prop atlas, run `node tools/bake-hall.mjs --props`. Copy `test-results/hall-bake-props/` to the render machine, run the props command there and return `output/props.bin` to that same subfolder locally. This separate return takes precedence over the full local job. Files in `demo/hall/baked/` still take precedence for publication. The build rejects a mismatched scene fingerprint.

Run `node tools/hall-irradiance.mjs` to audit the active return, or append the path to an output folder. The command lists outliers and writes all placements to `test-results/hall-irradiance.json`. It integrates linear luminance over triangle area before tint and sun. For a two-sided face it uses the brighter side, and for moving objects it takes the six-direction probe mean. A difference over 1.5 stops from the median of the eight nearest fixed props merits a look. A finish is also flagged if it covers over 10% of the prop and more than 70% of its area falls below 0.005. Legitimate shadows and direct views of sky can also trigger a flag.

Run `node tools/hall-photos.mjs` to rebuild and photograph the page in Chrome. Check `test-results/hall-photos/report.json` for the installed parts, picture and ready times, GPU time, action delays and transfers. Missing jobs use window light. Use `?lighting=fallback` on the built page or pass `--fallback` to the photo command to compare the same view without the maps. The latter saves a separate set in `test-results/hall-photos/fallback/`. The unbundled development page always uses the fallback.

The photo command audits the packed prop map automatically when present and includes the outliers in its report. Before taking pictures the photographer approaches, opens and closes the watch at normal speed and returns to the hall. The `timing` section separates that visit from the posed photographs. It records input to draw submission, CPU work in the update and draw, shader and upload calls, shadow passes, and GPU timers where available. For intervals over 100 ms, `gaps` pairs the previous draw with the wait until the next callback and overlapping long tasks. The camera benchmark includes a no-draw control. These measurements run only in the photo command.

## Checks

`node tools/cycles/check.mjs` lists missing kinds and tests support, oriented bounds, walls, joinery, aisles and the share crop. It checks prop contacts on the flat part of the rounded boards, with a 0.5 mm fitting tolerance. Each animated channel gets 65 poses and 64 intermediate probes.

Camera clearance must be at least 8 cm along each continuous move. The check projects the moving parts throughout each close shot, tests sightlines and daylight paths, and checks each globe when it comes on. It also checks the Morse rhythm, typewriter advances, gear pitches, sound cues and the locked overview. These are geometry and timing tests. Check final exposure, focus, noise, VRAM and frame time on the GPU.

```sh
node tests/mechanisms.test.js
python -B tools/cycles/test_sequence.py
```

The first command tests the seven mechanisms on their posed meshes. The second uses a stand-in renderer to exercise range splitting, resume, interrupted writes, lamp switches and the hold.
