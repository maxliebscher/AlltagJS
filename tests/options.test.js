import test from 'node:test'
import assert from 'node:assert/strict'
import { availableKinds, planObject } from '../src/plan.js'
import { placeSet } from '../src/placement.js'
import { fitBicycle } from '../src/use.js'
import { createMaterials } from '../src/materials.js'
import { createGraphics } from '../src/signs.js'

const rangeError = (call, option, range) => assert.throws(call, error =>
  error instanceof RangeError && error.message.includes(option) && error.message.includes(range))

test('numeric options preserve accepted values and name their ranges when rejected', () => {
  const plan = planObject('bucket', { seed: 0, wear: .37, state: { fill: .37 } })
  assert.equal(plan.seed, 0)
  assert.equal(plan.style.wear, .37)
  assert.equal(plan.state.fill, .37)

  rangeError(() => planObject('bucket', { wear: -.01 }), 'wear', '[0, 1]')
  rangeError(() => planObject('bucket', { seed: 1.5 }), 'seed', '[0, 4294967295]')
  rangeError(() => planObject('bucket', { style: { year: 1800.5 } }), 'year', '[1800, 2200]')
  rangeError(() => availableKinds({ year: NaN }), 'year', '[1800, 2200]')
  rangeError(() => placeSet({ id: 'probe' }, { items: [], density: Infinity }), 'density', '[0, 1]')
  rangeError(() => fitBicycle(planObject('bikeRack'), { radius: NaN }), 'radius', '[0.001, 3]')
  rangeError(() => fitBicycle(planObject('bikeRack'), { slot: 2 }), 'slot', '[0, 1]')

  rangeError(() => createMaterials({ size: -1 }), 'size', '[0, 64, 128, 256, 512, 1024]')
  rangeError(() => createMaterials({ wetness: 1.1 }), 'wetness', '[0, 1]')
  const palette = createMaterials()
  palette.setWetness(.61)
  assert.equal(palette.wetness, .61)
  rangeError(() => palette.setWetness(Infinity), 'wetness', '[0, 1]')
  palette.dispose()

  rangeError(() => createGraphics({ resolution: 63 }), 'resolution', '[64, 4096]')
  const graphics = createGraphics({ resolution: 1024 })
  assert.equal(typeof graphics.get, 'function')
  graphics.dispose()
})
