# Period objects

The five contact sheets show 39 kinds with seed 1993 at near detail. Each row gives the measured width, height and depth in millimetres for the pose shown. Read across for front, reverse and detail. The [collection index](collections.md) uses nominal rest sizes in metres.

| Setting | Contact sheet | Variants shown |
| --- | --- | --- |
| Railway station around 1905 | [Luggage and station equipment](media/period/station.jpg) | Leather and cane cases, eight folded newspapers |
| City street around 1895 | [Shop and delivery goods](media/period/street.jpg) | Crank leaning towards −Z, blank folding board |
| Garden and park | [Games and refreshments](media/period/park.jpg) | Picnic basket closed and open, tea on a tray |
| Fortress yard | [Yard equipment](media/period/fortress.jpg) | Nine planks in the wheelbarrow |
| Roman bath | [Bathing equipment](media/period/baths.jpg) | Four folded towels |

The contact sheets mix families. For example, `picnicBasket` and `foldedNewspaper` belong to `market`, and `suitcase` belongs to `street`. Set counts and construction choices in `measures` when planning. Use `state` for motion on an existing model.

```js
import { planObject, buildObject } from 'alltagjs'

const paper = planObject('foldedNewspaper', { seed: 1993, measures: { copies: 8 } })
const basket = buildObject(planObject('picnicBasket', { seed: 1993 }), { lod: 'near' })
basket.setState({ lid: 1 })
```

| Kind | Measure | Whole values | Default |
| --- | --- | --- | --- |
| `suitcase` | `cane` | 0 leather, 1 cane | 0 |
| `foldedNewspaper` | `copies` | 1–12 | 1 |
| `teaService` | `tray` | 0 loose, 1 on tray | 0 |
| `woodenBarrow` | `planks` | 0–9 | 0 |
| `foldedTowels` | `towels` | 1–6 | 3 |

The open basket needs space behind its rear hinge. For the awning crank, place the heel on the ground and align the hook with a host support using the `hook` anchor. The station bell rests on its lip. The `swing` control moves its clapper inside the casting.

The [4K casting study](media/period/bronze-4k.jpg) shows the bell, flask and basin in Blender Cycles at a camera target distance of one metre. It uses the near meshes, vertex colours, roughness and metalness with studio lights. Browser texture maps are omitted.

## Fishing and landing gear

The fishing gear and festival objects cover Central European river villages from roughly 1500 to 1850. Individual forms suit different parts of that period. Some working dimensions come from later examples. For settings before 1800, select the kinds directly and keep the date in the scene. The optional `style.year` filter accepts 1800–2200.

The `riverside` collection belongs to `alltagjs/street`. The trap mouths face −X. Each basket in `fishTrapStack` has its own mouth anchor. The `fishBasket` lid opens towards −Z. Its slot stays open with the lid down. The perch belong to the crate.

`dryingNet` and `heapedNet` carry the same twelve corks and twenty-four leads. Use `head.0` and `head.1` for the headrope and `foot.0` and `foot.1` for the lead line. Each `cork.n` anchor marks the centre of a float. The separate `glassFloat` uses the transparent `window` finish for the globe and has a cord eye above the seal. Use cork for earlier settings and reserve glass for a harbour in the [1840s or later](https://theglassmuseum.com/fishingfloats.htm).

The rack carries two sweeps, a hook and a [four-metre punting pole](https://spreewaldverein.de/vereinsarbeit/der-spreewaldkahn-bau-und-nutzung/). The `ring` of either anchor takes a line. Set the two cleats of `washingPlank` on a landing with the low end towards the water. Its `edge` marks the end of the board and `bail` raises the bucket handle. The landing and water surface belong to the scene.

The one-metre willow pot follows the proportions of [river eel baskets](https://www.fao.org/fishery/docs/CDrom/aquaculture/a0844t/docrep/009/C2876B/C2876B12.htm). The [fyke dimensions](https://engelnetze.com/media/15426/catalog/Katalog_2024_web_eng.pdf#page=43), [linen net](https://www.volkskundemuseum.at/jart/prj3/volkskundemuseum/report.jart?conf=collections%2FobjektDetail.xml&nice_url=oemv63550#page=1) and [cork sizes](https://volkskundemuseum.at/onlinesammlungen/oemv63540) give working scales. The fittings and finishes are illustrative.

The tables give `model.stats` for one model at rest with seed 1993. Draws count visible batches. Shadow passes and any extra passes for two-sided transparency depend on the renderer. Copies of one prepared pose share its draw calls.

| Kind | Near triangles | Near draws | Far triangles | Far draws |
| --- | ---: | ---: | ---: | ---: |
| `eelTrap` | 21,896 | 2 | 1,226 | 2 |
| `fykeNet` | 64,890 | 2 | 2,732 | 2 |
| `fishTrapStack` | 68,132 | 2 | 3,966 | 2 |
| `fishBasket` | 34,096 | 7 | 2,506 | 2 |
| `fishCrate` | 28,174 | 5 | 2,458 | 2 |
| `dryingNet` | 66,834 | 3 | 3,972 | 2 |
| `heapedNet` | 64,842 | 3 | 3,974 | 2 |
| `oarRack` | 12,152 | 3 | 1,310 | 3 |
| `corkFloat` | 7,608 | 1 | 264 | 1 |
| `glassFloat` | 15,686 | 3 | 1,990 | 3 |
| `stockAnchor` | 4,564 | 3 | 720 | 2 |
| `grapnel` | 4,084 | 2 | 496 | 1 |
| `washingPlank` | 16,582 | 8 | 1,432 | 5 |

## Village festival

The `festival` collection belongs to `alltagjs/street`. The processional staff has two grip anchors. The smaller paper lantern hangs by a wire handle. The string carries seven shades on a five-metre span. Between the posts the line drops 48 cm at the middle lamp.

All three lanterns return `flames` from `describeObject` and from the model's `describe(frame)`. Each record gives the anchor `id`, a `position` in the requested frame, an sRGB `color` and a relative `strength`. One uncovered candle has strength 1. The paper shade transmits 0.6. Setting `light` to 0 leaves the same records at zero strength. The host supplies any lights.

```js
import { planObject, describeObject } from 'alltagjs/plan'

const frame = { origin: [4, 0, 2], x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] }
const string = planObject('lanternString')
const { flames } = describeObject(string, { light: 0.7 }, frame)
```

`wind` lifts the tips of the pennants and the tails of the banner towards +Z. The upper seams stay in place. The banner cloth uses half the dimensions of [a processional banner from 1805](https://opac.geologie.ac.at/ais312/dokumente/NOE_Denkmalpflege_047.pdf#page=35). The brass lantern head follows [an eighteenth-century example](https://www.bayerisches-nationalmuseum.de/sammlung/00153304).

The cart faces +Z. Set `turn` to 0.5 for straight travel. A full `roll` advances the centre of the rear axle by one rear tyre circumference. The four wheels turn according to the paths they follow. The host moves the cart by `travel` metres along the arc given by `turnRadius`, or straight ahead when that value is null. At `lift` 0 the drawbar rests on its shoe. Use `grip.-1` and `grip.1` for the raised handle. The [wheel and track dimensions](https://www.babs.admin.ch/dam/de/sd-web/edmJRWA5nM0h/fuhrwerke_merkblatt-de.pdf#page=1) follow working farm wagons.

`festivalTub` holds a tied bundle of cut boughs. Place the tub beside a gate with its rosette facing +Z.

| Kind | Near triangles | Near draws | Far triangles | Far draws |
| --- | ---: | ---: | ---: | ---: |
| `poleLantern` | 8,158 | 6 | 1,275 | 4 |
| `paperLantern` | 9,704 | 7 | 843 | 4 |
| `lanternString` | 61,638 | 7 | 3,653 | 4 |
| `pennantGarland` | 18,156 | 4 | 1,784 | 3 |
| `festivalFlag` | 22,152 | 4 | 2,122 | 3 |
| `festivalCart` | 67,060 | 15 | 5,842 | 8 |
| `festivalTub` | 54,252 | 4 | 3,388 | 4 |
