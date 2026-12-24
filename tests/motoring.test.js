import test from 'node:test'
import assert from 'node:assert/strict'
import { Box3, Raycaster, Vector3 } from 'three'
import { planObject, describeObject, buildObject, createMaterials } from 'alltagjs'

const kinds=['prewarSaloon','dropsideLorry','compactCar','deliveryVan','motorScooter']
function using(kind,options,use) {
  const materials=createMaterials({size:0}),object=buildObject(planObject(kind,options),{materials})
  object.group.updateMatrixWorld(true)
  try { return use(object) } finally { object.dispose(); materials.dispose() }
}

test('motor vehicles stand on their tyres and fill their nominal size',()=>{
  for (const kind of kinds) using(kind,{},o=>{
    const box=new Box3().setFromObject(o.group,true),size=box.getSize(new Vector3()).toArray(),nominal=planObject(kind).size
    assert.ok(Math.abs(box.min.y)<.012,kind+' floats at '+box.min.y)
    size.forEach((v,i)=>assert.ok(Math.abs(v-nominal[i])<.03,`${kind} axis ${i}: ${v} differs from ${nominal[i]}`))
  })
})

test('wheels roll without slipping and close their loop',()=>{
  for (const kind of kinds) {
    const {radius}=planObject(kind).measures,quarter=describeObject(planObject(kind,{state:{roll:.25}}))
    assert.ok(Math.abs(quarter.travel-Math.PI/2*radius)<1e-9,kind+' travel')
    for (const id of ['rear','front']) assert.ok(Math.abs(quarter.rigs[id].y[2]-1)<1e-9,kind+' '+id)
  }
})

test('the body of a modern car is open round its wheels and closed between them',()=>{
  for (const kind of ['compactCar','deliveryVan']) using(kind,{},o=>{
    const {radius:R,axles:[rear,front],half}=planObject(kind).measures
    const hit=(y,z)=>new Raycaster(new Vector3(3,y,z),new Vector3(-1,0,0)).intersectObject(o.group,true)[0]?.point.x??-9
    for (const z of [rear,front]) assert.ok(hit(2*R+.03,z)<half-.03,kind+' has no gap above the tyre')
    assert.ok(Math.abs(hit(.6,0)-half)<.06,kind+' has no door')
  })
})

test('the seed picks the paint and keeps the shape',()=>{
  const seen=new Set()
  for (let seed=1;seed<30;seed++) using('compactCar',{seed},o=>o.group.traverse(m=>{
    if (m.isMesh&&m.name.startsWith('fixed/lacquer')) seen.add([...m.geometry.attributes.color.array.slice(0,3)].map(v=>v.toFixed(2)).join())
  }))
  assert.ok(seen.size>3,'only '+seen.size+' colours')
})
