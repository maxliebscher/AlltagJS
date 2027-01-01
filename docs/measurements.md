# Renderer and memory measurements

The library has **495 models**. All 495 have been compared on WebGL 2 and WebGPU. The [live hall](https://maxliebscher.github.io/AlltagJS/) uses WebGL 2.

## Contact shadows

Run `npm run dev` and open the [comparison page](http://127.0.0.1:4892/demo/contact-review.html?item=letterSet).
The columns show the previous and current shadows. The upper surface is light and the lower one is dark.
Choose a placement, object, camera and renderer. The arrows step through the list.
Select **Skip unchanged** to visit just the new outlines and removed marks.
The address keeps the selection. WebGPU requires a working WebGPU backend.
The page uses fixed lights without the sun shadow pass so the contact term is visible on its own.

Run `node tools/contact-audit.mjs` to list all 495 kinds in `test-results/contact-shadows.csv`.
The 1,367 rows cover 499 studio placements, 495 turntable poses, 101 hall surface placements
and 272 fixed hall props tested against the floor. Repeated kinds have different placement IDs.
Use `?path=hall&item=4`, for example, to inspect row 4 of the hall plan.
The floor rows isolate one prop at a time, including props that make no mark.

Dimensions are measured from the visible triangles at the listed seed and detail level.
Width and depth are the X and Z spans. Gap is the lowest Y above the receiver before the studio's
display clearance of at most 0.08 mm. Peak is the combined opacity of the stamps or the fraction
blocked in the ambient occlusion map, before lighting, coverage by the object and camera exposure.
The audit samples the stamps on a 512 × 512 grid and reads occlusion maps at native resolution.
Shadow width and depth cover samples at or above 1%. Outer margin is the largest extension past
one of the four footprint bounds. The tests also check distances inside holes in the outline.

| Studio kind | Footprint (mm) | Height (mm) | Old → new margin (mm) | Old → new peak |
| --- | ---: | ---: | ---: | ---: |
| `letterSet` | 335 × 227 | 17.4 | 60.8 → 4.5 | 79% → 40% |
| `foldedNewspaper` | 301 × 215 | 12.5 | 51.8 → 6.0 | 66% → 39% |
| `openNewspaper` | 737 × 552 | 17.1 | 126.1 → 10.0 | 67% → 40% |
| `spectacles` | 126 × 149 | 42.6 | 40.0 → 2.5 | 65% → 39% |
| `boatswainsCall` | 176 × 155 | 20.9 | 30.6 → 2.8 | 69% → 39% |
| `chartSet` | 681 × 456 | 55.3 | 133.8 → 10.6 | 65% → 39% |

The studio used a broad ellipse plus support stamps at least 90 mm wide.
The hall used an ellipse per raised prop and a separate floor map. The turntable used the room's
three blur widths on every model. Large upright objects keep those settings.
The new outline applies when the longer horizontal span is at most 90 mm, height is at most 100 mm,
or height is at most 200 mm and the object fits a 200 mm square or is at most 30% as high as its span.
It uses the lowest visible surface at each sample. A glass base contributes at its own opacity
when it is the only support. Without active ground contacts the object leaves no mark.

The new masks peak at 40% and fade to zero at 6.5% of the longer span or 30 mm, whichever is less.
Filter radius grows from 1.5 to at most 5.5 texels. Allow **8 texels** from the projected triangle
for sampling, edge coverage and linear filtering. One texel on the longer axis spans 1.1 times
the object span divided by 256 in the studio and on the turntable, or by 192 in the hall.
The studio uses one quad per corrected shadow. The turntable uses its existing surface.
The hall uses one draw and at most 216 triangles, up from 204, including seven floor outlines.
The old extra circle under the watch is gone.

Studio marks sit 0.01 mm above the surface with no slope bias. Three.js can reuse the same
WebGPU pipeline for both marks. With a negative slope bias the shadow showed through the
flat middle of the 0.16 mm letter at an oblique angle.

A native WebGPU render on an RTX 3080 Laptop GPU with D3D12 reproduced the band in
`letterSet` (studio, seed 173309068, near, oblique, 799 × 380 pixels per view).
In the right column, the median green value across pixels 265–363 on row 161 was 171/255.
Removing the underside left it at 171. Removing the shadow raised it to 214.
With the fix, all four views measured 214 with both paper surfaces and the shadow present.

The catalogue test scans the drawn triangles of every kind at near, mid and far detail.
It checks each corner normal against the winding and intersects opposite faces less than
0.05 mm apart. The signed distance can vary by up to 0.001 mm across the six vertices to
allow for rounding. A shared edge has no area. The test keeps buried joints and touching solids
such as stacked cards. It rejects exposed duplicate layers and repeated opposite triangles
within one part.

`npm test` checks the masks, draw budgets and renderer material paths without a GPU.
`node tools/contact-mutations.mjs` runs each fault separately in memory on Node 24.
The comparison page is for the final hardware check.

## WebGL 2 benchmark

Three.js 0.185.1 · Chrome 159 on Windows · 17 December 2026

These timings cover the original 41 core models. For 100 near objects, sharing prototypes reduced the draw count from 550 to 223. The same prototypes drew 1,000 objects in 223 calls. Triangle counts still scale with visible copies.

| Detail | Build | Objects | Setup ms | Calls | Triangles | Buffers | Buffer MiB | Heap after MiB | Heap Δ MiB |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| near | Individual | 1 | 46.2 | 10 | 43,057 | 77 | 2.59 | 14.12 | 0.63 |
| near | Instanced | 1 | 46.0 | 10 | 43,057 | 80 | 2.20 | 14.40 | 0.32 |
| near | Individual | 100 | 650.8 | 550 | 985,934 | 3,881 | 63.23 | 14.74 | 0.42 |
| near | Instanced | 100 | 279.6 | 223 | 982,819 | 1,743 | 24.91 | 14.77 | 0.14 |
| near | Instanced | 1,000 | 293.4 | 223 | 9,531,425 | 1,743 | 25.21 | 14.90 | 0.19 |
| mid | Individual | 1 | 23.0 | 9 | 12,312 | 70 | 0.70 | 8.96 | 0.40 |
| mid | Instanced | 1 | 24.0 | 9 | 12,312 | 72 | 0.61 | 9.26 | 0.29 |
| mid | Individual | 100 | 315.3 | 547 | 405,300 | 3,860 | 23.06 | 10.01 | 0.82 |
| mid | Instanced | 100 | 133.1 | 222 | 404,460 | 1,735 | 9.33 | 10.15 | 0.21 |
| mid | Instanced | 1,000 | 148.1 | 222 | 4,011,828 | 1,735 | 9.62 | 10.21 | 0.13 |
| far | Individual | 1 | 7.5 | 7 | 3,368 | 56 | 0.17 | 7.02 | 0.24 |
| far | Instanced | 1 | 7.1 | 7 | 3,368 | 56 | 0.16 | 7.35 | 0.36 |
| far | Individual | 100 | 162.6 | 480 | 178,592 | 3,343 | 11.35 | 7.94 | 0.62 |
| far | Instanced | 100 | 84.6 | 197 | 178,592 | 1,535 | 4.79 | 8.22 | 0.35 |
| far | Instanced | 1,000 | 90.1 | 197 | 1,815,156 | 1,535 | 5.05 | 8.38 | 0.18 |

Run `npm run benchmark` to repeat the measurement or `npm run benchmark -- far` to select a level. The script writes JSON under `test-results/`. Each row is one timed pass after warming the material bank and every family. Setup includes planning, construction and insertion into a group. It excludes the first render, shader compilation, camera fitting, diagnostics and teardown. Timing varies with hardware and browser load.

The single object is the wheelbarrow. The larger sets in the table cycle through the core kinds. Individual objects use seeds starting at 1981. Instanced sets use seed 1981 once per kind and share each prototype across its copies. The 1,000-object case measures the instanced path only. The render uses a 192 × 144 orthographic viewport with culling disabled, no shadows and no extra artwork. Calls and triangles come from the renderer. The benchmark excludes scenery and UI.

The current benchmark includes every core kind and a rotating sample of 24 collection kinds by default. Use `--extra=<n>` and `--rotation=<n>` on successive runs to cover the collections. Each JSON report lists the tested and untested kinds.

Buffer counts cover unique backing arrays reachable from the displayed meshes, including index and instance buffers. They exclude texture images, unused prototype meshes and driver allocations. MiB means 1,048,576 bytes. The last two columns show total JavaScript heap after teardown and its change from immediately before that row. The script forces V8 garbage collection and renders an empty scene between cases. A shared palette stays open until the last row, and renderer caches can remain in the heap.

**Disposal check.** All rows returned to zero registered geometries. After closing each palette, the renderer returned to one texture, the same baseline measured with a single unrelated standard material. These counters do not measure total GPU process memory.

## WebGL 2 and WebGPU

Run `npm run check:renderers` to compare all 495 near-detail objects at 320 × 230 pixels from matching cameras. Each row shows the two renders and their absolute RGB differences. Colour and edge coverage can differ between backends.

The check measures the intersection divided by the union of the two silhouettes. The minimum is **0.75**. Only `dryingNet` uses **0.66**. Its measured overlap was **0.678**. Many of its threads are narrower than a pixel, so a change in antialiasing can shift a large fraction of its visible pixels. The blank-image and clipping checks still apply.

In the original core comparison the native WebGPU adapter reported zero draw and triangle counts. The comparison JSON labels estimates separately. The performance table above uses measured WebGL 2 counts. The hall's lighting shaders and the courtyard's wet paving reflection pass use WebGL 2.

[Catalogue](catalog.md) · [API and integration](../README.md#api) · [Live demo](https://maxliebscher.github.io/AlltagJS/)
