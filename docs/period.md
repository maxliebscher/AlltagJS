# Period objects

The five contact sheets show 39 kinds with seed 1993 at near detail. Each row gives the measured width, height and depth in millimetres for the pose shown. Read across for front, reverse and detail. The [collection index](collections.md) uses nominal rest sizes in metres.

| Setting | Contact sheet | Variants shown |
| --- | --- | --- |
| Railway station around 1905 | [Luggage and station equipment](media/period/station.jpg) | Leather and cane cases, eight folded newspapers |
| City street around 1895 | [Shop and delivery goods](media/period/street.jpg) | Crank leaning towards −Z, blank folding board |
| Garden and park | [Games and refreshments](media/period/park.jpg) | Picnic basket closed and open, tea on a tray |
| Fortress yard | [Yard equipment](media/period/fortress.jpg) | Nine planks in the wheelbarrow |
| Roman bath | [Bathing equipment](media/period/baths.jpg) | Four folded towels |

The 15 new kinds belong to the market family. Existing kinds retain their own families. Set counts and construction choices in `measures` when planning. Use `state` for motion on an existing model.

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
