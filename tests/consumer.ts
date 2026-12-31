import { Matrix4, Scene } from 'three'
import { buildObject, prepareObject, type Frame, type Plan, type Point, type Style } from 'alltagjs'
import { planObject, describeObject, toMatrix, availableKinds, weinstrasse, checkPlan } from 'alltagjs/plan'
import { loadFamily, loadObject } from 'alltagjs/lazy'
import { buildObject as garden } from 'alltagjs/garden'
import { buildObject as market } from 'alltagjs/market'
import { buildObject as street } from 'alltagjs/street'
import { placeSet, movePlacement, type Site } from 'alltagjs/placement'
import { createMaterials } from 'alltagjs/materials'
import { createGraphics } from 'alltagjs/signs'
import { fromKonstrukt } from 'alltagjs/konstrukt'
import { effectsBetween, stack, fitBicycle } from 'alltagjs/use'

const scene = new Scene()
const frame: Frame = {origin:[0,0,0], x:[1,0,0], y:[0,1,0], z:[0,0,1]}
const style: Style = { ...weinstrasse, availability: { handcart: { from: 1975 } } }
const plan: Plan<'wheelbarrow'> = planObject('wheelbarrow', {state:{lift:1}, style})
const materials = createMaterials({size:128})
const graphics = createGraphics({labels:{route:'17  Landau'}})
const cart = garden(plan, {materials, lod:'near'})
scene.add(cart.group)
const axis: Point = plan.measures.axle
cart.setState({distance: 2 * Math.PI * plan.measures.radius})
cart.pose.wheelAngle.toFixed()
cart.describe(frame).anchors[0].position satisfies Point
const can = await loadObject(planObject('wateringCan'))
can.setState({fill:.4}).water.litres.toFixed()
effectsBetween(can.plan, {}, {tilt:.8}, {snow:.55}).events.forEach(e=>{
  if(e.type==='drip') e.litres.toFixed()
})
const lazy = await loadFamily('timetable')
const sign = lazy.buildObject(planObject('stopSign'), {graphics})
const rack = street(planObject('bikeRack'))
const fit = fitBicycle(rack.plan, {slot:1, occupied:[0]})
if (fit.ok) fit.entry satisfies Point
const scale = market(planObject('scale'), {graphics})
scale.setState({load:12}).needleAngle.toFixed()
scale.plan.measures.panels?.[0].at satisfies Point | undefined
const pail = planObject('bucket', {state:{fill:.25}})
describeObject(pail).water.taper.toFixed()
const site: Site = {...fromKonstrukt({surfaces:[]}), bounds:[-4,-3,4,3], frame}
const {placed} = placeSet(site, {items:[{id:'one',kind:'crate',options:{state:{bottles:5}}}],density:.99})
for (const row of placed) {
  const update = movePlacement(row, frame)
  const model = buildObject(checkPlan(update.plan))
  model.group.matrix.fromArray(update.matrix)
  model.dispose()
}
const stool = planObject('stool')
const prepared = prepareObject(stool)
const batch = prepared.instantiate([...stack([stool,planObject('stool',{id:'two'})]),
  {id:'three',matrix:new Matrix4()}, {id:'four',matrix:toMatrix(frame)}])
for(const item of [batch,prepared,sign,scale,rack,can,cart,graphics,materials]) item.dispose()
availableKinds(style).map(kind=>describeObject(planObject(kind)))

planObject('hewnBeam',{measures:{length:3,tenon:.1}}).measures.length.toFixed()
// @ts-expect-error an anvil is not cut to size
planObject('anvilBlock',{measures:{face:1}})
// @ts-expect-error a beam has no depth measure
planObject('hewnBeam',{measures:{depth:.2}})
// @ts-expect-error a chair has no wheel
planObject('foldingChair',{state:{distance:1}})
// @ts-expect-error a wheelbarrow has no folding control
cart.setState({fold:1})
// @ts-expect-error wrong family
street(plan)
// @ts-expect-error wrong LOD
buildObject(plan,{lod:'automatic'})
// @ts-expect-error unknown object
planObject('unspecified')

const hamper = planObject('picnicBasket', { state: { lid: 1 } })
describeObject(hamper).rigs.lid.origin
planObject('suitcase', { measures: { cane: 1 } })
planObject('woodenBarrow', { measures: { planks: 7 } })
planObject('foldedNewspaper', { measures: { copies: 8 } })
planObject('foldedTowels', { measures: { towels: 2 } })
planObject('teaService', { measures: { tray: 1 } })

const creel = street(planObject('fishBasket', { state: { lid: .25 } }))
creel.setState({ lid: 1 }).rigs.lid.origin satisfies Point
creel.dispose()
describeObject(planObject('washingPlank'), { bail: 1 }).rigs.bail.y satisfies Point
planObject('fykeNet').measures.throat satisfies [number, number]
// @ts-expect-error the lid belongs to the creel
planObject('fishCrate', { state: { lid: 1 } })

const light = describeObject(planObject('lanternString'), { light: .5 }).flames[0]
light.position satisfies Point
light.color.toString(16)
light.strength.toFixed()
describeObject(planObject('festivalCart'), { roll: 1, turn: .5, lift: .8 }).travel.toFixed()
planObject('festivalFlag', { state: { wind: .4 } })
describeObject(planObject('washingPlank')).bailAngle.toFixed()
// @ts-expect-error a garland has a wind state and no lamp control
planObject('pennantGarland', { state: { light: 1 } })

createGraphics({labels:{board:['Shop','Tea'],plate:'KAKAO'}})
describeObject(planObject('treeTub')).litres?.toFixed()
