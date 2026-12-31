import test from 'node:test'
import assert from 'node:assert/strict'
import { planObject, buildObject, createMaterials, kinds } from 'alltagjs'
import { insideOut, closedShells } from './facing.js'

// Netting is as thin. One layer of straw, leaf or petal is seen from both sides. Which side the
// neighbours leave free depends on chance, not on the winding.
const singlePly=/(^|\.)(linen|bridle|tie|hay|straw|wisp|sheaf|leaf|blade|sprig|twig|end|top|pleat|petal|rose|bloom|frond|tuft)(\.|$)/
const plants=/^(heapedNet|hay|straw|sheaf|drying|festival|flower|pigSty|ladiesHat|apple)/
// The nose of these bodies is buried in the bonnet, and the body has no floor.
// The notice case hangs on a wall and has no back board.
const buried=['prewarSaloon hull.nose','cityCar body.nose','parcelVan body.nose','noticeCase baize']
const materials=createMaterials({size:0})

test('the check finds a cap and a tube that are wound inwards',()=>{
  const o=buildObject(planObject('clothStack',{seed:1993}),{lod:'far',materials})
  assert.deepEqual(insideOut(o),[])
  for (const id of ['cloth.4','bolt.end.1']) {
    const part=o.parts.find(p=>p.id===id),x=o.group.getObjectByName(part.rig+'/'+part.slot).geometry.index.array
    for (let i=part.first;i<part.first+part.count;i+=3) [x[i+1],x[i+2]]=[x[i+2],x[i+1]]
  }
  assert.deepEqual(insideOut(o),['cloth.4','bolt.end.1'])
})

for (const lod of ['near','far']) test('no object has parts that are inside out, level '+lod,()=>{
  const found=[]
  let closed=0
  for (const kind of kinds) {
    const o=buildObject(planObject(kind,{seed:1993}),{lod,materials}),shells=closedShells(o)
    closed+=shells.closed
    found.push(...shells.wrong.map(id=>kind+' closed '+id))
    found.push(...insideOut(o).filter(id=>!(plants.test(kind)&&singlePly.test(id))).map(id=>kind+' '+id).filter(id=>!buried.includes(id)))
    o.dispose?.()
  }
  assert.ok(closed>kinds.length*5,'only '+closed+' closed shells')
  assert.equal(found.length,0,found.length+' parts face inwards: '+found.slice(0,20).join(', '))
})
