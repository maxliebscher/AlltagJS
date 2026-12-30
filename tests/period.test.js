import test from 'node:test'
import assert from 'node:assert/strict'
import { Box3 } from 'three'
import { buildObject, planObject, checkPlan, describeObject, createMaterials } from 'alltagjs'
import { specs } from '../src/collections/period-plans.js'
import { point } from '../src/math.js'

const variants={
  foldedNewspaper:{copies:8},foldedTowels:{towels:6},woodenBarrow:{planks:9},
  suitcase:{cane:1},teaService:{tray:1}
}
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,a+' vs '+b)
test('period goods and loads stand on the floor and reproduce their finish by seed',()=>{
  const materials=createMaterials({size:0})
  try {
    for (const kind of [...Object.keys(specs),...Object.keys(variants)]) {
      const plan=planObject(kind,{seed:1910,measures:variants[kind]})
      checkPlan(JSON.parse(JSON.stringify(plan)))
      const colors=seed=>{
        const o=buildObject(planObject(kind,{seed,measures:variants[kind]}),{lod:'mid',materials})
        const data=o.group.children.map(m=>m.geometry.attributes.color.array)
        o.dispose()
        return data
      }
      assert.deepEqual(colors(1910),colors(1910),kind)
      assert.notDeepEqual(colors(1910),colors(1905),kind)
      let last=Infinity
      for (const lod of ['near','mid','far']) {
        const o=buildObject(plan,{materials,lod})
        assert.ok(o.stats.triangles<last,kind+' / '+lod)
        last=o.stats.triangles
        assert.ok(o.pose.contacts.length,kind)
        for (const p of o.pose.contacts) close(p.position[1],0)
        const bounds=new Box3().setFromObject(o.group,true)
        assert.ok(Math.abs(bounds.min.y)<.003,kind+' / '+lod+' '+bounds.min.y)
        assert.ok(Math.abs(bounds.max.y-plan.size[1])<.016,kind+' height '+bounds.max.y)
        o.dispose()
      }
    }
  } finally { materials.dispose() }
})

test('loads have integral limits and their surfaces rise with the goods',()=>{
  for (const [kind,values] of Object.entries(variants)) {
    const key=Object.keys(values)[0]
    for (const value of [-1,.5,13]) assert.throws(()=>planObject(kind,{measures:{[key]:value}}),RangeError)
  }
  for (const [kind,key] of [['foldedNewspaper','copies'],['foldedTowels','towels']]) {
    const height=n=>describeObject(planObject(kind,{measures:{[key]:n}})).surfaces[0].position[1]
    close(height(4)-height(1),kind==='foldedTowels'?.114:.036)
  }
})

test('the basket pin and crank heel remain fixed and the tea lid clears the tray',()=>{
  for (const t of [0,.25,.5,.75,1]) {
    const lid=describeObject(planObject('picnicBasket'),{lid:t}).rigs.lid
    const shaft=describeObject(planObject('awningCrank'),{lean:t}).rigs.shaft
    close(point(lid,[.14,.24,-.18])[1],.24)
    close(point(lid,[.14,.24,-.18])[2],-.18)
    close(point(shaft,[0,.02,0])[1],.02)
    const height=tray=>describeObject(planObject('teaService',{measures:{tray}}),{lid:t}).rigs.lid.origin[1]
    close(height(1)-height(0),.008)
  }
})
