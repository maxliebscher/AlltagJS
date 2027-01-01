# Three.js to Cycles

Copy this directory into a project with Three.js and Node 22.2 or newer. The archive uses metres in Three.js Y-up coordinates. The loader converts cameras, lights and geometry together to Blender Z-up. The exporter never opens a graphics context.

```js
import { exportScene, sunlight } from './core/index.mjs';
import { checkArchive } from './core/check.mjs';

const directory = 'output/cycles/front';
exportScene(directory, {
  root, camera, view: 'front',                       // existing scene and perspective camera
  framing: { size: [2560, 1440], focus: 25, aperture: .004 },
  light: sunlight([.84, .34, .43], { clouds: .38 }),
  grade: { exposure: -.4, kelvin: 6550 },
  weather: { rain: .8, moss: .65, waterLevel: -2 },
  material: mesh => ({
    kind: ({ plaster: 'plaster', stone: 'cutStone', pane: 'leadedGlass' })[mesh.material.name] ?? 'standard',
  }),
});
checkArchive(directory);
```

Set the camera aspect to match the output. Aperture is the lens radius in metres. The light vector points towards the sun. For a generator, use `beginScene(directory, adapter)`, call `addTree(root)` or `add(mesh)` with current world matrices, then `finish({camera, framing, light, ...})`. Call `close()` in a `finally` block.

The adapter can supply `palette`, `filter(mesh)`, `material(mesh, paletteName)` and `state(mesh)`. Regular meshes, nearest LODs, material groups, shared geometry, affine instances, vertex paint and RGBA8 data maps work directly. Freeze skinned and shader-deformed geometry first. Return a material descriptor for custom shaders. Reusing an explicit `name` shares a finish.

- Use `stone`, `ashlar`, `cutStone`, `lime`, `mortar` or `plaster`. An optional two-component `wear` attribute gives metres above the foot and below the crown. For individually laid blocks, `markAshlar` in `masonry.mjs` accepts consecutive indexed front faces with UVs and optional local drip points.
  Supply actual bedding beneath rails. Carry the moulding profile through each joint in mortar to keep it closed at grazing angles.
- `leadedGlass` expects UV metres and accepts `pitch`. `glass` leaves leading to the geometry. Both accept `wobble` to scale pane tilt and ripple together. Use `.25` for close windows and `0` for flat glass.
- A `water` surface accepts `waves`. Give only closed volumes `absorption` and a `holes` count. See `water.mjs`.
- Other finishes include `slate`, `tile`, `lead`, `timber`, `cloth`, `cobbles`, `gravel`, `bark`, `leaf`, `grass` and `reed`. Project-specific names and sampling locations belong in the adapter.

For close vegetation use white materials with vertex colours. In [vegetation.mjs](vegetation.mjs), `twigSprays(buds, options)` takes local `{base, direction}` vectors from the source branches and returns separate twig and folded leaf geometries. `flaredTrunk(rings)` joins matching rings of points to the original upper section. Use `{kind:'bark', relief:true}` on trunks with their base at local Y zero and `{kind:'leaf', thin:true}` for translucent foliage.

[cutMeadow](meadow.mjs) returns instanced tufts on a terrain mesh in its local XZ plane. Supply its geometry, a material and `{bounds:[xmin,zmin,xmax,zmax], density, margin}`. Density is tufts per square metre. The optional `margin(x,z)` gives the chance of longer grass. Copy the terrain transform to the tufts and use `{kind:'grass', thin:true}`.

Each export includes a standalone Python loader. Render a trusted export offline with Blender 5.2 or 5.3.

```sh
blender -b --factory-startup --python-exit-code 1 -P output/cycles/front/cycles_renderer.py -- output/cycles/front front.png --quick
```

## Directional atmospheric perspective

Opt in on a single view with `sunlight(direction, {skyHaze:true})`. Set `grade.haze` in inverse metres and `grade.hazeStart` in metres. The optional `grade.hazeEnd` forces complete extinction before a finite terrain edge. Use a distance greater than `hazeStart`. The usual exponential transmission applies without this option. With zero haze the surface stays clear.

The world and the camera-ray extinction shader evaluate one shared sky group at the same direction. Near the tangent plane the group keeps the azimuth and continues a low sky sample below the horizon. Cloud opacity fades and low clouds cannot shade the clear sky brown. With `skyHaze` enabled, the shader applies sky strength once in linear radiance and replaces the flat compositor colour.

In custom loaders call `daylight` before `geometry`. Rebuild the scene on changes of atmosphere or light settings, especially when batching opted-in and legacy views. Skip any local fog or compositor tint in this mode. If building materials outside `geometry`, call `sky_haze(scene, material, grade)` once per completed surface. Leave real lamps separate from these non-sampled surfaces.

Run `blender -b --factory-startup --python-exit-code 1 -P tools/cycles/core/test_horizon.py` from the repository root. The test compares linear EXR frames through a range of azimuths and elevations. It requires no project archive.
