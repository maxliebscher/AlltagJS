# Object catalogue

The first collection follows a working courtyard, a roadside market and a bus stop on the southern German Wine Route around 1981. Select any kind below to open its view with a fixed seed. Use the ruler to operate a hinge, follow a wheel or inspect the other side.

These are the core kinds of v0.3.0. Kinds added by later collections are listed in the [collection index](collections.md).

## Inventory and boundaries

| Setting | Already in [KonstruktJS](https://github.com/maxliebscher/KonstruktJS/blob/main/docs/workshop.md) | Supplied here |
| --- | --- | --- |
| Yard | Beds, trellises, garden structures, plumbed rain barrels, compost bays, clotheslines and play ladders | Hand tools, vessels, hose and portable supports |
| Courtyard and market | Fixed bench, table, lounge and parasol | Folding furniture, stacking, returns and goods |
| Street | Road surfaces and profiles, walls, gates, bridges and drainage | Small fixtures, signs and their operating clearances |

Use the host's walls, sockets, surfaces and occupied areas. A rain barrel supplies an outlet and a table supplies a bearing plane. The host owns roads, weather, people, crops and specialist vineyard machinery.

## Reading the plans

Dimensions are nominal X × Y × Z in metres. Carried goods and moving parts have separate pose data. All controls run from 0 to 1 unless a unit or range appears below. Distance is signed travel along local +Z, in metres. The three-component gravity reference `up` is available on every object. The links show the near level. Add `&lod=mid` or `&lod=far` to compare levels.

## Garden and workshop

| Kind and live view | Size (m) | Controls | Construction and use |
| --- | --- | --- | --- |
| [`wheelbarrow`](https://maxliebscher.github.io/AlltagJS/?site=yard&seed=1993&stage=work&slope=4&view=barrow) | 0.66 × 0.68 × 1.65 | `lift`, `distance` m, `load` | 75 L tray. The grips pivot around the axle at 190 mm. Tyre rotation equals travel divided by 0.19 m. |
| [`wateringCan`](https://maxliebscher.github.io/AlltagJS/?site=yard&seed=1993&stage=work&slope=4&view=can&time=3.55) | 0.7 × 0.418 × 0.252 | `tilt`, `fill` | 10 L, open rolled rim and a perforated brass rose. The exposed water surface follows gravity. |
| [`spade`](https://maxliebscher.github.io/AlltagJS/?site=yard&seed=1993&stage=work&slope=4&view=tools) | 0.224 × 1.19 × 0.084 | — | A 34 mm shaft in a riveted socket. Use the hanging eye or support the head and shaft. |
| [`rake`](https://maxliebscher.github.io/AlltagJS/?site=yard&seed=1993&stage=work&slope=4&view=rake) | 0.466 × 1.54 × 0.12 | — | 466 mm head, individually formed tines and a braced socket. |
| [`shovel`](https://maxliebscher.github.io/AlltagJS/?site=yard&seed=1993&stage=work&slope=4&view=shovel) | 0.272 × 1.262 × 0.12 | — | Broad scooped blade and 269 mm socket. |
| [`hoe`](https://maxliebscher.github.io/AlltagJS/?site=yard&seed=1993&stage=work&slope=4&view=hoe) | 0.171 × 1.39 × 0.166 | — | Offset blade and narrow neck for working across a row. |
| [`broom`](https://maxliebscher.github.io/AlltagJS/?site=yard&seed=1993&stage=work&slope=4&view=broom) | 0.406 × 1.441 × 0.104 | — | 406 mm timber stock, bristle bundles and metal socket. |
| [`toolRack`](https://maxliebscher.github.io/AlltagJS/?site=yard&seed=1993&stage=work&slope=4&view=rail) | 1.24 × 0.104 × 0.157 | — | Three hook anchors on 370 mm centres and two wall fasteners. |
| [`bucket`](https://maxliebscher.github.io/AlltagJS/?site=yard&seed=1993&stage=work&slope=4&view=bucket&time=3.2) | 0.318 × 0.302 × 0.303 | `handle`, `fill` | 11.5 L tapered pail with a gravity-level surface. The grip follows the rotating bail. |
| [`hose`](https://maxliebscher.github.io/AlltagJS/?site=yard&seed=1993&stage=work&slope=4&view=hose) | 1.216 × 0.048 × 0.564 | — | 24 mm outside diameter. Supply a path in local XYZ metres. The size follows that path. |
| [`hoseReel`](https://maxliebscher.github.io/AlltagJS/?site=yard&seed=1993&stage=work&slope=4&view=reel) | 0.55 × 0.55 × 0.451 | `turn` | 181 mm drum radius. The crank and wound line share one turn. |
| [`stepLadder`](https://maxliebscher.github.io/AlltagJS/?site=yard&seed=1993&stage=work&slope=4&view=ladder) | 0.522 × 1.575 × 0.93 | `fold` | Five rung planes when open. Each foot stays on the base plane through the fold. |
| [`crate`](https://maxliebscher.github.io/AlltagJS/?site=yard&seed=1993&stage=work&slope=4&view=crate) | 0.52 × 0.278 × 0.356 | `bottles` 0–15 | 15 bottle positions on a 90 × 94 mm grid. Stack pitch 272 mm with clear neck space. |
| [`foldingChair`](https://maxliebscher.github.io/AlltagJS/?site=yard&seed=1993&stage=work&slope=4&view=chair&time=2.12) | 0.506 × 0.838 × 0.566 | `fold` | Two scissor frames, a hinged seat and a separate back. The seat anchor is available when open. |

## Courtyard and market

| Kind and live view | Size (m) | Controls | Construction and use |
| --- | --- | --- | --- |
| [`foldingTable`](https://maxliebscher.github.io/AlltagJS/?site=gate&seed=1993&stage=work&slope=0&view=table) | 1.24 × 0.75 × 0.72 | `fold` | A 1.20 × 0.68 m work surface, 740 mm high. Support the top while folding the legs. |
| [`stool`](https://maxliebscher.github.io/AlltagJS/?site=gate&seed=1993&stage=work&slope=0&view=stool) | 0.46 × 0.49 × 0.46 | — | 462 mm seat. Each additional stool rises 224 mm and turns 60°. |
| [`mug`](https://maxliebscher.github.io/AlltagJS/?site=gate&seed=1993&stage=work&slope=0&view=cup) | 0.182 × 0.116 × 0.112 | — | 350 ml enamel vessel with grip and fill anchors. |
| [`basket`](https://maxliebscher.github.io/AlltagJS/?site=gate&seed=1993&stage=work&slope=0&view=basket) | 0.43 × 0.606 × 0.35 | — | 12 L basket with woven sides and an arched handle. |
| [`fruitCrate`](https://maxliebscher.github.io/AlltagJS/?site=gate&seed=1993&stage=work&slope=0&view=fruit) | 0.6 × 0.17 × 0.4 | — | Two offset layers of 20 fruit positions. Stacks on a 170 mm pitch. |
| [`sack`](https://maxliebscher.github.io/AlltagJS/?site=gate&seed=1993&stage=work&slope=0&view=stock) | 0.46 × 0.57 × 0.42 | — | Tied 35 L produce sack with a gathered neck and lifting points. |
| [`scale`](https://maxliebscher.github.io/AlltagJS/?site=gate&seed=1993&stage=work&slope=0&view=scale&time=3.42) | 0.35 × 0.56 × 0.34 | `load` 0–15 kg | 15 kg dial. Place the load on the 215 mm platform and read the needle angle. |
| [`handcart`](https://maxliebscher.github.io/AlltagJS/?site=gate&seed=1993&stage=work&slope=0&view=cart&time=4.28) | 0.78 × 0.82 × 1.26 | `distance` m, `steer` ±0.8 rad | 670 mm track and 538 mm wheelbase. The drawbar turns with the front axle. |
| [`gloves`](https://maxliebscher.github.io/AlltagJS/?site=yard&seed=1993&stage=work&slope=4&view=gloves) | 0.46 × 0.07 × 0.34 | — | A pair laid flat with separate cuffs, thumbs and curled fingers. |
| [`milkCan`](https://maxliebscher.github.io/AlltagJS/?site=gate&seed=1993&stage=work&slope=0&view=milk) | 0.4 × 0.65 × 0.4 | — | 20 L churn with two side handles. |
| [`bottle`](https://maxliebscher.github.io/AlltagJS/?site=gate&seed=1993&stage=work&slope=0&view=wine) | 0.072 × 0.3 × 0.072 | — | 750 ml return bottle. A 71 mm body clears the return crate dividers. |
| [`chalkboard`](https://maxliebscher.github.io/AlltagJS/?site=gate&seed=1993&stage=work&slope=0&view=board) | 0.545 × 1.08 × 0.565 | `fold` | A hinged easel. The price panel moves with its front frame. |
| [`marketStall`](https://maxliebscher.github.io/AlltagJS/?site=gate&seed=1993&stage=work&slope=0&view=stand) | 2.24 × 2.38 × 1.68 | — | A 1.97 × 0.78 m counter at 836 mm with customer and seller clearances. |

## Street and stop

| Kind and live view | Size (m) | Controls | Construction and use |
| --- | --- | --- | --- |
| [`wireBin`](https://maxliebscher.github.io/AlltagJS/?site=stop&seed=1993&stage=work&slope=0&view=bin&time=3.5) | 0.56 × 0.86 × 0.54 | `pull` | The removable basket slides forward by up to 480 mm. |
| [`ashBin`](https://maxliebscher.github.io/AlltagJS/?site=stop&seed=1993&stage=work&slope=0&view=ash&time=2.42) | 0.34 × 1.16 × 0.34 | `lid` | Pivoting cover, service opening and mounting bracket. |
| [`dustbin`](https://maxliebscher.github.io/AlltagJS/?site=gate&seed=1993&stage=work&slope=0&view=dustbin&time=2.9) | 0.69 × 0.85 × 0.6 | `lid` | 90 L metal body with a rolled rim, side grips and hinged lid. |
| [`mailbox`](https://maxliebscher.github.io/AlltagJS/?site=stop&seed=1993&stage=work&slope=0&view=mail&time=3.35) | 0.48 × 1.42 × 0.49 | `flap` | 250 × 25 mm letter slot, moving flap and curved collection notice. |
| [`bikeRack`](https://maxliebscher.github.io/AlltagJS/?site=stop&seed=1993&stage=work&slope=0&view=rack) | 1.5 × 0.82 × 0.92 | — | Two wheel channels on 860 mm centres. Test tyre, bar and approach clearance with `fitBicycle`. |
| [`bikeHoop`](https://maxliebscher.github.io/AlltagJS/?site=stop&seed=1993&stage=work&slope=0&view=hoop) | 0.86 × 0.86 × 0.18 | — | 720 mm hoop between anchors, formed from 36 mm tube. |
| [`bollard`](https://maxliebscher.github.io/AlltagJS/?site=stop&seed=1993&stage=work&slope=0&view=guard) | 0.27 × 0.84 × 0.27 | — | 780 mm post with a flared foot and ground fixing. |
| [`posterStand`](https://maxliebscher.github.io/AlltagJS/?site=stop&seed=1993&stage=work&slope=0&view=placard) | 0.88 × 1.92 × 0.48 | — | 740 × 1,030 mm display facing local +Z. |
| [`posterColumn`](https://maxliebscher.github.io/AlltagJS/?site=stop&seed=1993&stage=work&slope=0&view=poster) | 1.06 × 2.5 × 1.06 | — | Three curved, independently replaceable posters around a 490 mm radius. |
| [`timetable`](https://maxliebscher.github.io/AlltagJS/?site=stop&seed=1993&stage=work&slope=0&view=schedule) | 0.64 × 2.14 × 0.46 | — | Printed area 370 × 780 mm. The planner requires a waiting point. |
| [`stopSign`](https://maxliebscher.github.io/AlltagJS/?site=stop&seed=1993&stage=work&slope=0&view=sign) | 0.56 × 2.14 × 0.18 | — | Round stop marker and name panel aligned with the waiting area. |
| [`newsBox`](https://maxliebscher.github.io/AlltagJS/?site=stop&seed=1993&stage=work&slope=0&view=news&time=2.91) | 0.6 × 1.51 × 0.5 | `hatch` | Swinging newspaper hatch with a framed cover display. |
| [`phoneBooth`](https://maxliebscher.github.io/AlltagJS/?site=stop&seed=1993&stage=work&slope=0&view=phone&time=3.2) | 1.12 × 2.4 × 1.08 | `door` | 910 mm doorway, handset, internal fittings and a glazed moving door. |
| [`handPump`](https://maxliebscher.github.io/AlltagJS/?site=gate&seed=1993&stage=work&slope=0&view=pump&time=2.74) | 0.46 × 1.95 × 1.37 | `stroke` | 790 mm lever and a fixed swan-neck outlet. In the demo four strokes deliver 6.6 L into a pail. |

## Integration notes

- **Attachments.** Read the hook anchors from a posed tool rack and pass them back as sockets with role `hook`. The [courtyard example](../demo/locations.js) shows this two-step placement. Hung tools report their hook as the active support. A leaning tool reports both wall and ground contacts.
- **Stacking.** Pass plans in bottom-to-top order to `stack(plans, frame)`. A loaded return crate may finish a stack. Placing another crate above its protruding bottles raises an error. The fruit crate includes a second, offset layer inside the rim.
- **Bicycles.** Supply slot indices already taken to `fitBicycle(plan, { slot: 1, occupied: [0] })`. The result gives front and rear axle positions plus the entry point, or a reason such as `wheel` or `clearance`. A host handles bike movement along that approach.
- **Artwork.** Call `createGraphics()` for original German motifs, including schedules and market prices. Panel positions, sizes, rig and optional curvature are stored in `plan.measures.panels`. Override the labels or draw on the provided unit canvas. The timetable is fictional.
- **Construction.** `weinstrasse` defaults to riveted sheet metal. The barrow and watering can also support welded joints. Supply `wear`, `repaired` and `finish` to direct ageing and colour. A region and date can restrict the selection with `style.availability`. The host supplies any other period collection.
- **Scope.** Dimensions and capacities describe the generated objects. They are illustrative. The models have no associated network calls, scanned meshes, proprietary labels or downloaded textures.

[Quick start and API](../README.md#quick-start) · [Measurements](measurements.md) · [Open the courtyard](https://maxliebscher.github.io/AlltagJS/)
