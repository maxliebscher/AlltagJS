import { builders } from './render.js'
import { emitStand } from './market/stand.js'
import { foldingTable, stool, fruitCrate } from './market/wood.js'
import { mug, basket, scale, handcart, milkCan } from './market/metal.js'
import { sack, gloves } from './market/softgoods.js'

export function emitMarket(builder,plan) {
  if (plan.family!=='market') throw new RangeError('Expected a market plan')
  if (['chalkboard','marketStall','bottle'].includes(plan.kind)) return emitStand(builder,plan)
  const emit={foldingTable,stool,mug,basket,fruitCrate,sack,scale,handcart,gloves,milkCan}[plan.kind]
  if (!emit) throw new RangeError('Unknown market object '+plan.kind)
  return emit(builder,plan)
}

export const {buildObject,prepareObject}=builders(emitMarket)
export { planObject, describeObject } from './plan.js'
