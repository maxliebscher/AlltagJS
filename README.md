<h1 align="center">AlltagJS</h1>

<p align="center">
  <a href="https://github.com/maxliebscher/AlltagJS/stargazers"><img src="https://img.shields.io/github/stars/maxliebscher/AlltagJS?style=flat-square&amp;labelColor=1e2433&amp;color=d9ae74" alt="GitHub stars"></a>
  <a href="https://github.com/maxliebscher/AlltagJS/releases"><img src="https://img.shields.io/github/package-json/v/maxliebscher/AlltagJS?style=flat-square&amp;labelColor=1e2433&amp;color=434b63&amp;label=version" alt="Version"></a>
  <a href="https://github.com/maxliebscher/AlltagJS/blob/main/LICENSE"><img src="https://img.shields.io/badge/license-MIT-434b63?style=flat-square&amp;labelColor=1e2433" alt="License MIT"></a>
  <a href="https://github.com/maxliebscher/AlltagJS/actions/workflows/pages.yml"><img src="https://img.shields.io/github/actions/workflow/status/maxliebscher/AlltagJS/pages.yml?style=flat-square&amp;labelColor=1e2433&amp;branch=main&amp;label=build" alt="Build status"></a>
  <a href="https://threejs.org"><img src="https://img.shields.io/badge/three.js-r185%E2%80%93r188-434b63?style=flat-square&amp;labelColor=1e2433&amp;logo=threedotjs" alt="three.js r185 to r188"></a>
  <a href="https://maxliebscher.github.io/AlltagJS/"><img src="https://img.shields.io/badge/WebGL%202%20%2B%20WebGPU-434b63?style=flat-square&amp;labelColor=1e2433" alt="WebGL 2 and WebGPU"></a>
  <a href="https://maxliebscher.github.io/AlltagJS/"><img src="https://img.shields.io/badge/live-demo-434b63?style=flat-square&amp;labelColor=1e2433" alt="Live demo"></a>
  <a href="https://github.com/sponsors/maxliebscher"><img src="https://img.shields.io/badge/%E2%99%A5-sponsor-d9ae74?style=flat-square&amp;labelColor=1e2433" alt="Sponsor"></a>
</p>

[![A tram, a carriage, a rowing boat and two workbenches in a sunlit prop store](docs/media/overview.webp)](https://maxliebscher.github.io/AlltagJS/)

AlltagJS generates **495 objects** for Three.js, from a pocket watch with a hinged lid to a full-size tram.

[Open the demo](https://maxliebscher.github.io/AlltagJS/) · [41 core objects](docs/catalog.md) · [454 objects in 53 collections](docs/collections.md) · [Quick start](#quick-start) · [API](#api) · [Placement](#placing-a-set) · [Performance](docs/measurements.md) · [MIT license](LICENSE)

## Gallery

Each picture opens a related object or scene in the demo.

| Street and travel | Workshop | Kitchen and enamel |
| --- | --- | --- |
| [![Tram and station clock](docs/media/gallery-street.webp)](https://maxliebscher.github.io/AlltagJS/?site=gate&view=table&item=tramMotorCar&seed=1993) | [![Bench plane below a rack of hand tools](docs/media/gallery-workshop.webp)](https://maxliebscher.github.io/AlltagJS/?site=gate&view=table&item=benchPlane&seed=1993) | [![Yellow kettle and enamel pots](docs/media/gallery-kitchen.webp)](https://maxliebscher.github.io/AlltagJS/?site=gate&view=table&item=kettle&seed=1993) |
| **Market and cafe** | **Garden and farm** | **Desk, games and light** |
| [![Market stalls and a cafe table](docs/media/gallery-market.webp)](https://maxliebscher.github.io/AlltagJS/?site=gate&view=cycle&seed=1993) | [![Garden tools and sheaves of grain](docs/media/gallery-garden.webp)](https://maxliebscher.github.io/AlltagJS/?site=yard&view=can&weather=wet&seed=1993&slope=4) | [![Chessboard and pocket watch under a green desk lamp](docs/media/gallery-desk.webp)](https://maxliebscher.github.io/AlltagJS/?site=gate&view=table&item=deskLamp&seed=1993) |

<details>
<summary>More demo views, stills and controls</summary>

[![Open the interactive courtyard](docs/media/open-lab.svg)](https://maxliebscher.github.io/AlltagJS/)

- [Courtyard](https://maxliebscher.github.io/AlltagJS/?site=yard&seed=1993&slope=4&stage=work&view=walk) · [Wheelbarrow](https://maxliebscher.github.io/AlltagJS/?site=yard&seed=1993&stage=work&slope=4&view=barrow) · [Axle and tread](https://maxliebscher.github.io/AlltagJS/?site=yard&view=wheel&seed=1993&slope=4) · [Rear view at noon](https://maxliebscher.github.io/AlltagJS/?site=yard&view=rear&stage=break&seed=1993&slope=4)
- [Market scale](https://maxliebscher.github.io/AlltagJS/?site=gate&seed=1981&view=scale&time=3.42) · [Water pump](https://maxliebscher.github.io/AlltagJS/?site=gate&seed=1993&view=pump&slope=4&time=2.74) · [Bus stop](https://maxliebscher.github.io/AlltagJS/?site=stop&view=walk&weather=wet&seed=1993&motion=off) · [Bicycle rack](https://maxliebscher.github.io/AlltagJS/?site=stop&seed=1981&view=rack&time=1.6) · [Wheel channels](https://maxliebscher.github.io/AlltagJS/?site=stop&view=rack&seed=1993)
- [Vine secateurs](https://maxliebscher.github.io/AlltagJS/?site=gate&view=table&item=secateurs&seed=1993) · [Potato sack](https://maxliebscher.github.io/AlltagJS/?site=gate&view=table&item=potatoSack&seed=1993) · [Folding armchair](https://maxliebscher.github.io/AlltagJS/?site=gate&view=table&item=foldingArmchair&seed=1993) · [Period objects and contact sheets](docs/period.md)

[Watch the nine-second film with sound](https://maxliebscher.github.io/AlltagJS/docs/media/launch.mp4) or view stills of the [yard](docs/media/hanghof.jpg), [wheel](docs/media/wheel.jpg), [load](docs/media/returns.jpg), [watering can](docs/media/water.jpg), [market](docs/media/market.jpg), [bus stop](docs/media/stop.jpg) and [bicycles](docs/media/bicycles.jpg).

Click a portrait for a close-up. Use **←** and **→** to browse, **Space** to play or pause, **Esc** for the wide view and **H** to hide the controls. Drag the background to orbit. The link button saves the current view and time. Add `motion=off` to skip automatic movement or `clean=1` to hide the controls.

</details>

## Quick start

Install the current catalogue from `main` alongside the host's Three.js. The library ships as ES modules with TypeScript declarations.

```sh
npm install three@0.185.1 https://github.com/maxliebscher/AlltagJS/archive/refs/heads/main.tar.gz
```

The [v0.3.0 release](https://github.com/maxliebscher/AlltagJS/releases/tag/v0.3.0) contains the original 41 objects. The demo and `main` also include the [supplemental collections](docs/collections.md).

This one-frame browser example works in a project with an ESM bundler and top-level `await`. A [running example with shadows](https://maxliebscher.github.io/AlltagJS/example.html) and its [complete source](demo/minimal.js) include cleanup and resizing.

```js
import * as THREE from 'three'
import { planObject } from 'alltagjs/plan'
import { loadObject } from 'alltagjs/lazy'

const scene = new THREE.Scene()
scene.background = new THREE.Color(0xece7db)
const camera = new THREE.PerspectiveCamera(36, innerWidth / innerHeight, 0.01, 30)
camera.position.set(2, 1.24, 1.5)
camera.lookAt(0, 0.35, 0)
const sun = new THREE.DirectionalLight(0xffefd7, 3.2)
sun.position.set(3, 5, 2)
scene.add(sun, new THREE.HemisphereLight(0xe4f1ff, 0xf6d196, 1.65))

const plan = planObject('wheelbarrow', { seed: 1981, finish: 'pine' })
const cart = await loadObject(plan, { lod: 'near' })
scene.add(cart.group)
const renderer = new THREE.WebGLRenderer({ antialias: true })
renderer.setSize(innerWidth, innerHeight)
document.body.append(renderer.domElement)
renderer.render(scene, camera)

addEventListener('pagehide', () => {
  cart.dispose()
  renderer.dispose()
}, { once: true })
```

### Loading geometry

`alltagjs/plan` creates and checks plans without geometry or Three.js. `loadObject` then imports the shared renderer with only the geometry a plan needs. A core kind loads the core objects of its family. A collection kind loads that single collection. Each chunk loads once and is reused.

The family entries build synchronously. `alltagjs/garden`, `alltagjs/market` and `alltagjs/street` each bundle the core objects of their family with every collection of that family. `loadFamily(kind)` imports the same entry on demand. Prefer `loadObject` for a scene with a few kinds and a family entry for a scene that draws on many collections at once.

```js
import { collectionOf } from 'alltagjs/plan'
import { planObject, buildObject } from 'alltagjs/garden'

collectionOf('secateurs')   // 'cutting'
collectionOf('wheelbarrow') // undefined for a core kind
const shears = buildObject(planObject('secateurs', { seed: 1981 }))
shears.setState({ open: 1 })
```

Each collection belongs to one family. `kinds` lists them after the core kinds and `collectionOf(kind)` names the collection that supplies one. Plans, poses, `describeObject`, instancing and disposal work as for the core kinds. The core kinds keep their v0.3.0 names and controls. The [collection index](docs/collections.md) lists each kind with its size, controls and demo link.

## API

| Import | Use |
| --- | --- |
| `alltagjs/plan` | `planObject`, `checkPlan`, `describeObject`, `availableKinds`, `kinds`, `familyOf`, `collectionOf`, `waterPlane`, `toMatrix` and the catalogue types. Runs without Three.js or a DOM. |
| `alltagjs/garden`, `alltagjs/market`, `alltagjs/street` | Build or prepare a model synchronously with that family's geometry, including its collections. |
| `alltagjs/lazy` | `await loadObject(plan, options)` imports the geometry of one family core or one collection. `await loadFamily(kind)` imports a whole family entry. |
| `alltagjs/placement` | `placeSet(site, options)` and `movePlacement(row, local, frame?, up?)`. |
| `alltagjs/konstrukt` | `fromKonstrukt(placement, { id })` reads surveyed surfaces, sockets, paths, walls and obstacles from a KonstruktJS placement. |
| `alltagjs/use` | `stack`, `fitBicycle` and `effectsBetween` for the host's simulation. |
| `alltagjs/materials`, `alltagjs/signs` | Shared `createMaterials` and optional `createGraphics` for the whole scene. |
| `alltagjs` | Convenience import with all three families and their collections. |

A plan is a JSON value with `revision: 1`. Call `checkPlan(JSON.parse(saved))` on restore. Use an unsigned 32-bit seed and a stable object ID. Store a live pose separately or write `{ ...plan, state: cart.state }` to save a change. The library has no clock, render loop or network request.

```js
import { effectsBetween } from 'alltagjs/use'

const previous = cart.state
cart.setState({ lift: 0.83, distance: 0.56, load: 0.25 })
const { patches, events } = effectsBetween(plan, previous, cart.state, {
  wetness: 0.7, dirt: 0.4, snow: 0
})
renderer.render(scene, camera)
```

A hewn beam is cut to size. Pass `measures` in metres and set `wear` from 0 (fresh) to 1 (grey). `tenon` counts towards the length, `mortise` is the length of the slot, and 0 leaves either out. Values that do not fit together throw a `RangeError`.

```js
const beam = planObject('hewnBeam', {
  wear: 0.8, measures: { length: 3.2, height: 0.24, width: 0.16, tenon: 0.12, mortise: 0.18 }
})
```

Farm objects stand in the open. `wear` sets how far their wood has greyed and their iron has rusted, from 0 (fresh) to 1; left out, the seed picks a used middle. From 0.8 on `handPump` has lost its paint. `ladderWagon` comes with a pole for a pair of horses, and `measures:{bar:2.45}` gives it the short cross-bar handle of a hand wagon. `logStack` is split firewood, or round logs with `measures:{split:0}`.

State values are absolute. Setting the same pose twice keeps the same wheel angle, waterline and contact points. The host chooses how to handle `track`, `press` and `drip` events. See the [object catalogue](docs/catalog.md) for the core measurements, controls and scene links and the [collection index](docs/collections.md) for the supplemental kinds.

`draughtHarness` is cut for a horse that faces +X with the origin on the ground below the middle of its barrel. It assumes 1.62 m at the withers and a girth of about 2.0 m, or 2.4 m with `measures:{build:1}` for a heavy horse. With `hitch:1` its `hitch` anchor meets the `hitch.-1` and `hitch.1` anchors of `drayCart`: move the horse and its harness together by the difference of the two positions.

### Coordinates and interaction

- Metres, right-handed axes, local **+Y** up. **+Z** faces the reader on a sign and points in the direction of positive travel on a barrow. Angles are radians except for the demo slope and `site.maxSlope`, both in degrees.
- `size` lists nominal width, height and depth along X, Y and Z. Ask the current pose for occupied volumes. Handles, moving legs, cargo and open lids can extend past nominal dimensions.
- `describeObject(plan, patch, frame)` and `model.describe(frame)` return oriented `anchors`, `contacts`, `surfaces`, `collision` and `spaces`. Each entry carries a stable ID, rig, position, direction and up vector. Use active contacts for support. The returned rig frames remain local to the model.
- `model.parts` maps construction names to material and rig batches, index ranges and construction bounds. A detail level can omit small parts. Mounts and primary contacts stay consistent across `near`, `mid` and `far`.
- `state.up` is the direction opposite gravity in object coordinates. The tapered pail and the can report retained `water.litres` and `overflow` in litres. The can also reports `outletHead` in metres. The host controls how much water leaves. [The demo](demo/direction.js) uses fixed-time samples to make a pour reversible.

## Placing a set

The optional planner reads a survey in local metres. Footprints are XZ rectangles `[minX, minZ, maxX, maxZ]` or simple polygons of `[x, z]` pairs. Heights, surface points and socket positions belong to the same frame.

```js
import { placeSet } from 'alltagjs/placement'
import { loadObject } from 'alltagjs/lazy'

const site = {
  id: 'winery/yard',
  bounds: [-4, -2, 4, 4],
  heightAt: (x, z) => -0.07 * z,
  paths: [[-3.8, -2, -2.4, 4]],
  doors: [{ hinge: [-3.6, -1.6], radius: 1.05 }],
  sockets: [
    { id: 'tap', role: 'water', position: [1, 0.85, -1.3] },
    { id: 'peg', role: 'hook', position: [0, 1.67, -1.4] }
  ]
}
const { placed, rejected } = placeSet(site, {
  seed: 1981,
  items: [
    { id: 'can', kind: 'wateringCan', candidates: [{ at: [1.1, -0.65] }] },
    { id: 'spade', kind: 'spade' }
  ]
})
for (const row of placed) {
  const item = await loadObject(row.plan, { lod: 'mid' })
  item.group.matrixAutoUpdate = false
  item.group.matrix.fromArray(row.matrix)
  item.group.matrixWorldNeedsUpdate = true
  scene.add(item.group)
  // Keep the handle and call item.dispose() on removal.
}
```

Set `group` to `yard`, `market`, `stop` or `auto` for a default request list. Explicit `items` win. Supply `areas`, `shelters`, `surfaces`, `walls` or individual candidates for the objects you want. The planner reserves occupied footprints and checks working space against doors, paths, lanes, edges and sightlines. It points timetables towards `waiting`. Rejections carry a stable reason such as `no-support`, `out-of-reach` or `blocked`.

Give each parcel its own ID. Replanning another parcel leaves its seed stream alone. To keep a hand-placed or moved object, pass the row returned by `movePlacement` in `preserve`. Preserved objects take precedence. For a curved world, supply a rigid `site.frame` with `origin`, `x`, `y`, `z` and local height and normal callbacks. The returned `matrix` is a column-major world transform. See the [survey types](src/placement.d.ts) and [KonstruktJS adapter](src/konstrukt.d.ts).

Boats rest on their keel or flat bottom at `y = 0`, like every other model, so they can also stand on a slip. To set one afloat, lower its matrix by `describeObject(plan).draught`. The `waterline` anchor marks the same height amidships. Punt and barge sink deeper as `load` grows. Their floors stay above the surface, so a plain water plane does not show inside.

## Materials, instances and ownership

The default bank shares generated textures by detail level until the last model is disposed. Provide a palette with `createMaterials({ size: 256 })` to control wetness across a collection. The `tint` vertex attribute holds the source colour. `wear` stores abrasion, dirt and exposure. `color` feeds the standard materials. The host may read the masks for custom weather effects. Debug modes are `slots`, `wear` and `wire`.

Pass `graphics: createGraphics({ labels: { stop: 'Marktplatz' } })` in a browser to draw original labels on flat and curved panels. A custom `draw(context, plan, panel)` callback receives a unit canvas. Return `false` for the built-in artwork. Workers can provide a canvas factory. Hosts can also supply a material provider without Canvas.

For repeated static poses, call `prepareObject(plan, options)` once and `prepared.instantiate([{ id, matrix }, ...])`. Add the batch's `group` and use `batch.idAt(mesh, instanceId)` for picking. A batch retains its prototype even if the prepared handle closes first. Build an independent model to animate an individual copy.

Dispose each model, batch and prepared handle exactly once at the end of use. Disposal is idempotent and removes the render group from its parent. After all consumers are gone, dispose any palettes and graphic banks you created. Caller-supplied replacement materials, the scene, lights, renderer and animation clock belong to the host.

## Scope and limits

The initial collection interprets the southern German Wine Route around 1981. The supplemental collections add everyday equipment of the same wine villages from about 1975 to 1985. The luggage, pastime, toilette, seafaring, stokehold and service collections go back further, to travel and life aboard between about 1900 and 1914. A `style` can set region, year, finishes, construction, a list of kinds and dated availability rules. Changing the year alone does not reconstruct a different historical design. The [inventory](docs/catalog.md) distinguishes portable equipment from existing KonstruktJS structures.

Placement uses local tangent planes, projected collision boxes and a finite candidate search. The host still owns navigation, collision response, structural loads and fluid exchange. The demo supplies the buildings, bicycles, vineyards, rain reflections and animated droplets. These stay outside the package. The prop hall uses WebGL 2. All 495 models have been compared on WebGL 2 and WebGPU. See [measurements and limitations](docs/measurements.md).

## Local development

The [prop store scene and render commands](tools/cycles/README.md) produce the overview, gallery and share picture.

Use Node.js 24 and npm. Browser checks use installed Google Chrome through Playwright. The film also requires FFmpeg with H.264 and AAC encoding.

```sh
npm ci
npm run dev
```

Open the address printed by the server to enter the prop hall. Choose **Find an object** to search by name or group. Drag a model to turn it on the workbench. **Copy code** gives the full-size object with the same options and seed.

Run checks in another terminal.

```sh
npm test
npm run qa
npm run benchmark
```

`npm run build` writes the standalone Pages site to `dist/`. `npm run qa` checks plans, geometry, types, a clean tarball installation, the production UI and both renderers. Run `npm run portraits`, then `npm run build` and `npm run gallery` to refresh the selected images. `npm run reel` renders the launch film and synthesises its soundtrack. Reports, intermediate recordings and test captures stay in `test-results/`.

Run `node tools/hall-photos.mjs` on a machine with Chrome and a hardware GPU to photograph the built hall, its controls, the collection and the other places. The [lighting instructions](tools/cycles/README.md#live-hall-lighting) cover the optional Cycles maps.

### Collections

A collection lives in `src/collections` as `<slug>-plans.js`, `<slug>.js` and an optional `<slug>-parts.js`. A plan module can export `adjust` with the limits of measures a caller may set, and `fit(plan)` to check them and derive the size. Its names, use sentences and view directions go in `demo/items/<slug>.json`. After a change, regenerate in this order.

```sh
node tools/collections.mjs
node tools/showcase.mjs
node tools/catalogue.mjs
node tools/hall-portraits.mjs
```

The first three commands update the registries in `src/generated`, then `demo/items.js` and the [collection index](docs/collections.md). Each accepts `--check` to report stale output without writing. The last command draws the collection portraits from the models and writes the demo's PNG sheet. With `npm run dev` running, open `/?site=gate&view=table&item=<kind>&seed=1993` on the local server.

## License

[MIT](LICENSE) © 2026 maxliebscher. Models, textures, sign artwork, footage and audio are generated here. Three.js is a peer dependency under its [own MIT license](https://github.com/mrdoob/three.js/blob/dev/LICENSE).
