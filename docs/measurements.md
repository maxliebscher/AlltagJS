# Renderer and memory measurements

AlltagJS 0.3.0 · Three.js 0.185.1 · Chrome 159 on Windows · 17 December 2026

At 100 near objects the shared prototypes reduced the WebGL 2 draw count from 550 to 223. The same 41 prototypes drew 1,000 objects in 223 calls. The triangle count still scales with the visible copies. Choose the detail level by projected size and use batches for repeated poses.

## WebGL 2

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

The single object is the wheelbarrow. Larger sets cycle through all 41 kinds. Individual objects use seeds starting at 1981. Instanced sets use seed 1981 once per kind and share each prototype across its copies. The 1,000-object case measures the instanced path only. The render uses a 192 × 144 orthographic viewport with culling disabled, no shadows and no extra artwork. Calls and triangles come from the renderer. The benchmark excludes scenery and UI.

Buffer counts cover unique backing arrays reachable from the displayed meshes, including index and instance buffers. They exclude texture images, unused prototype meshes and driver allocations. MiB means 1,048,576 bytes. The last two columns show total JavaScript heap after teardown and its change from immediately before that row. The script forces V8 garbage collection and renders an empty scene between cases. A shared palette stays open until the last row, and renderer caches can remain in the heap.

**Disposal check.** All rows returned to zero registered geometries. After closing each palette, the renderer returned to one texture, the same baseline measured with a single unrelated standard material. These counters do not measure total GPU process memory.

## WebGL 2 and WebGPU

`npm run check:renderers` renders all 41 near models from matching cameras at 320 × 230 pixels on both backends. The WebGPU run used a native NVIDIA Ampere adapter. Each row of the generated contact sheet shows WebGL 2, WebGPU and absolute RGB differences. The lowest silhouette intersection over union was 96.05% for the rake. The automated threshold is 75%. This measures silhouettes. The two shading pipelines can differ in colour and edge coverage.

WebGPU reported zero for draw and triangle counters on this setup. The comparison JSON labels geometry estimates separately. The performance table uses measured WebGL 2 counts throughout. The interactive courtyard uses WebGL 2 for its wet paving reflection pass.

[Catalogue](catalog.md) · [API and integration](../README.md#api) · [Live demo](https://maxliebscher.github.io/AlltagJS/)
