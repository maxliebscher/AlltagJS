import { builders } from './render.js'
import { wheelbarrow } from './garden/wheelbarrow.js'
import { wateringCan } from './garden/can.js'
import { tool } from './garden/tools.js'
import { crate, foldingChair } from './garden/furniture.js'
import { equipment } from './garden/workshop.js'
import { isTool } from './catalog.js'

export function emitGarden(builder,plan) {
  if (plan.family!=='garden') throw new RangeError('Expected a garden plan')
  const emit=isTool(plan.kind)?tool:({wheelbarrow,wateringCan,crate,foldingChair})[plan.kind]??equipment
  emit(builder,plan)
}
export const {buildObject,prepareObject}=builders(emitGarden)
export { planObject, describeObject } from './plan.js'
