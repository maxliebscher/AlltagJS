import { familyOf, checkPlan } from './plan.js'

// Use this entry point for a mixed library with no eager geometry imports.
export async function loadFamily(kind) {
  switch(familyOf(kind)) {
    case 'garden': return import('./garden.js')
    case 'market': return import('./market.js')
    case 'street': return import('./street.js')
    default: throw new RangeError('Unknown object '+kind)
  }
}
export async function loadObject(plan,options) {
  checkPlan(plan)
  const { buildObject }=await loadFamily(plan.kind)
  return buildObject(plan,options)
}
