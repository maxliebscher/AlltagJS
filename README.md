<h1 align="center">AlltagJS</h1>
<p align="center">Procedural tools, folding furniture and street fixtures with working joints and site-aware placement for <strong>Three.js</strong>.</p>

<p align="center">
  <a href="https://maxliebscher.github.io/AlltagJS/"><img src="docs/media/open-lab.svg" width="328" alt="Open the interactive courtyard"></a>
</p>

<p align="center">
  <a href="https://maxliebscher.github.io/AlltagJS/?site=yard&amp;seed=1993&amp;stage=work&amp;slope=4&amp;view=barrow"><img src="docs/media/hanghof.jpg" width="100%" alt="A green steel wheelbarrow rests on its tyre and skids. A hose trails past the watering can on the sloping paving."></a>
</p>

<p align="center">
  <a href="https://maxliebscher.github.io/AlltagJS/docs/media/launch.mp4"><strong>Watch with sound · 9 seconds</strong></a> ·
  <a href="docs/catalog.md">41 objects</a> ·
  <a href="#quick-start">Quick start</a> ·
  <a href="#api">API</a> ·
  <a href="#placing-a-set">Placement</a> ·
  <a href="docs/measurements.md">Performance</a> ·
  <a href="LICENSE">MIT license</a>
</p>

A half-full watering can stands beside the tap. The hose still lies on the wet stones. A pair of gloves rests on the ledge where the gardener took them off.

Open the [Hanghof](https://maxliebscher.github.io/AlltagJS/?site=yard&seed=1993&slope=4&stage=work&view=walk) and pick the barrow. Drag its tray to lift the handles, roll the wheel and leave a print. Choose **Break** to see it loaded with soil. In [the market gateway](https://maxliebscher.github.io/AlltagJS/?site=gate&seed=1981&view=scale&time=3.42), slide the ruler back to see the scale settle under a bowl of fruit. Try [drawing water](https://maxliebscher.github.io/AlltagJS/?site=gate&seed=1993&view=pump&slope=4&time=2.74) at the cast-iron pump to fill a pail. At [the bus stop](https://maxliebscher.github.io/AlltagJS/?site=stop&seed=1981&view=rack&time=1.6), guide a second bicycle past the first.

## Gallery

| [Axle and tread](https://maxliebscher.github.io/AlltagJS/?site=yard&view=wheel&seed=1993&slope=4) | [Rear view at noon](https://maxliebscher.github.io/AlltagJS/?site=yard&view=rear&stage=break&seed=1993&slope=4) | [Tin after rain](https://maxliebscher.github.io/AlltagJS/?site=yard&view=can&weather=wet&seed=1993&slope=4) |
| --- | --- | --- |
| [![Barrow hub and tyre](docs/media/wheel.jpg)](https://maxliebscher.github.io/AlltagJS/?site=yard&view=wheel&seed=1993&slope=4) | [![Loaded barrow from behind](docs/media/returns.jpg)](https://maxliebscher.github.io/AlltagJS/?site=yard&view=rear&stage=break&seed=1993&slope=4) | [![Water surface inside a zinc can](docs/media/water.jpg)](https://maxliebscher.github.io/AlltagJS/?site=yard&view=can&weather=wet&seed=1993&slope=4) |
| [**Market from a bicycle**](https://maxliebscher.github.io/AlltagJS/?site=gate&view=cycle&seed=1993) | [**Waiting for the bus**](https://maxliebscher.github.io/AlltagJS/?site=stop&view=walk&weather=wet&seed=1993&motion=off) | [**Two wheel channels**](https://maxliebscher.github.io/AlltagJS/?site=stop&view=rack&seed=1993) |
| [![Fruit and scales under a striped awning](docs/media/market.jpg)](https://maxliebscher.github.io/AlltagJS/?site=gate&view=cycle&seed=1993) | [![Wet street and timetable](docs/media/stop.jpg)](https://maxliebscher.github.io/AlltagJS/?site=stop&view=walk&weather=wet&seed=1993&motion=off) | [![Two bicycles at the stop](docs/media/bicycles.jpg)](https://maxliebscher.github.io/AlltagJS/?site=stop&view=rack&seed=1993) |

The scene bar follows the selected object. Click its portrait for a close-up. Use **←** and **→** to browse, **Space** to play or pause, **Esc** for the wide view and **H** to hide the controls. Drag the background to orbit. The link button records the location, stage, slope, weather, seed, camera preset and action time. Add `motion=off` to skip automatic movement or `clean=1` for an unobstructed view.

## Quick start

Install the [release tarball](https://github.com/maxliebscher/AlltagJS/releases/tag/v0.3.0) alongside the host's Three.js. The library ships as ES modules with TypeScript declarations.

```sh
npm install three@0.185.1 https://github.com/maxliebscher/AlltagJS/releases/download/v0.3.0/alltagjs-0.3.0.tgz
```

This one-frame browser example works in a project with an ESM bundler. A [running example with shadows](https://maxliebscher.github.io/AlltagJS/example.html) and its [complete source](demo/minimal.js) include cleanup and resizing.

```js
import * as THREE from 'three'
import { planObject, buildObject } from 'alltagjs/garden'

const scene = new THREE.Scene()
scene.background = new THREE.Color(0xece7db)
const camera = new THREE.PerspectiveCamera(36, innerWidth / innerHeight, 0.01, 30)
camera.position.set(2, 1.24, 1.5)
camera.lookAt(0, 0.35, 0)
const sun = new THREE.DirectionalLight(0xffefd7, 3.2)
sun.position.set(3, 5, 2)
scene.add(sun, new THREE.HemisphereLight(0xe4f1ff, 0xf6d196, 1.65))

const plan = planObject('wheelbarrow', { seed: 1981, finish: 'pine' })
const cart = buildObject(plan, { lod: 'near' })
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

## API

| Import | Use |
| --- | --- |
| `alltagjs/plan` | `planObject`, `checkPlan`, `describeObject`, `availableKinds`, `waterPlane`, `toMatrix` and the catalogue types. Runs without Three.js or a DOM. |
| `alltagjs/garden`, `alltagjs/market`, `alltagjs/street` | Build or prepare a model with just that family's geometry. |
| `alltagjs/lazy` | `await loadObject(plan, options)` or `await loadFamily(kind)` selects a geometry module at runtime. |
| `alltagjs/placement` | `placeSet(site, options)` and `movePlacement(row, local, frame?, up?)`. |
| `alltagjs/konstrukt` | `fromKonstrukt(placement, { id })` reads surveyed surfaces, sockets, paths, walls and obstacles from a KonstruktJS placement. |
| `alltagjs/use` | `stack`, `fitBicycle` and `effectsBetween` for the host's simulation. |
| `alltagjs/materials`, `alltagjs/signs` | Shared `createMaterials` and optional `createGraphics` for the whole scene. |
| `alltagjs` | Convenience import with all three families. |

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

State values are absolute. Setting the same pose twice keeps the same wheel angle, waterline and contact points. The host chooses how to handle `track`, `press` and `drip` events. See the [object catalogue](docs/catalog.md) for all measurements, controls and scene links.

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

## Materials, instances and ownership

The default bank shares generated textures by detail level until the last model is disposed. Provide a palette with `createMaterials({ size: 256 })` to control wetness across a collection. The `tint` vertex attribute holds the source colour. `wear` stores abrasion, dirt and exposure. `color` feeds the standard materials. The host may read the masks for custom weather effects. Debug modes are `slots`, `wear` and `wire`.

Pass `graphics: createGraphics({ labels: { stop: 'Marktplatz' } })` in a browser to draw original labels on flat and curved panels. A custom `draw(context, plan, panel)` callback receives a unit canvas. Return `false` for the built-in artwork. Workers can provide a canvas factory. Hosts can also supply a material provider without Canvas.

For repeated static poses, call `prepareObject(plan, options)` once and `prepared.instantiate([{ id, matrix }, ...])`. Add the batch's `group` and use `batch.idAt(mesh, instanceId)` for picking. A batch retains its prototype even if the prepared handle closes first. Build an independent model to animate an individual copy.

Dispose each model, batch and prepared handle exactly once at the end of use. Disposal is idempotent and removes the render group from its parent. After all consumers are gone, dispose any palettes and graphic banks you created. Caller-supplied replacement materials, the scene, lights, renderer and animation clock belong to the host.

## Scope and limits

The initial collection interprets the southern German Wine Route around 1981. A `style` can set region, year, finishes, construction, a list of kinds and dated availability rules. Changing the year alone does not reconstruct a different historical design. The [inventory](docs/catalog.md) distinguishes portable equipment from existing KonstruktJS structures.

Placement uses local tangent planes, projected collision boxes and a finite candidate search. The host still owns navigation, collision response, structural loads and fluid exchange. The demo supplies the buildings, bicycles, vineyards, rain reflections and animated droplets. These stay outside the package. The demo requires WebGL 2. The object meshes are also tested with the WebGPU renderer. See [measurements and limitations](docs/measurements.md).

## Local development

Use Node.js 24 and npm. Browser checks use installed Google Chrome through Playwright. The film also requires FFmpeg with H.264 and AAC encoding.

```sh
npm ci
npm run dev
```

Open [the local courtyard](http://127.0.0.1:4892/). Run checks in another terminal.

```sh
npm test
npm run qa
npm run benchmark
```

`npm run build` writes the standalone Pages site to `dist/`. `npm run qa` checks plans, geometry, types, a clean tarball installation, the production UI and both renderers. Run `npm run portraits`, then `npm run build` and `npm run gallery` to refresh the selected images. `npm run reel` renders the launch film and synthesises its soundtrack. Reports, intermediate recordings and test captures stay in `test-results/`.

## License

[MIT](LICENSE) © 2026 maxliebscher. Models, textures, sign artwork, footage and audio are generated here. Three.js is a peer dependency under its [own MIT license](https://github.com/mrdoob/three.js/blob/dev/LICENSE).
