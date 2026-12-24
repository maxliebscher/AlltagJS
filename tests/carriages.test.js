import test from 'node:test'
import assert from 'node:assert/strict'
import { Raycaster, Vector3, Box3 } from 'three'
import { planObject, describeObject, buildObject, createMaterials } from 'alltagjs'

const near=(a,b,eps,note)=>assert.ok(Math.abs(a-b)<=eps,`${note}: ${a} differs from ${b}`)
function using(kind,options,use) {
  const materials=createMaterials({size:0}),object=buildObject(planObject(kind,options),{materials})
  object.group.updateMatrixWorld(true)
  try { return use(object) } finally { object.dispose(); materials.dispose() }
}

test('carriage wheels cover the same ground without slipping',()=>{
  for (const kind of ['travellingCoach','postChaise']) {
    const half=describeObject(planObject(kind,{state:{roll:.5}})),{radii}=planObject(kind).measures
    near(half.travel,Math.PI*radii[0],1e-9,kind+' travel')
    for (const [i,id] of ['rear','front'].entries()) {
      // A point on the tyre turns by travel over radius about +X.
      const a=half.travel/radii[i],{y}=half.rigs[id]
      near(y[1],Math.cos(a),1e-9,kind+' '+id);near(y[2],Math.sin(a),1e-9,kind+' '+id)
    }
    // The loop closes on a whole number of front spokes.
    near(radii[0]/radii[1]*10%1,0,1e-9,kind+' loop')
  }
})

test('the carriage door closes its opening and clears the wheels',()=>{
  for (const kind of ['travellingCoach','postChaise']) {
    const probe=(object,y)=>new Raycaster(new Vector3(2,y,0),new Vector3(-1,0,0)).intersectObject(object.group,true)[0]?.point.x
    const {width,floor}=planObject(kind).measures
    using(kind,{},o=>near(probe(o,floor+.30),width,.06,kind+' closed door'))
    using(kind,{state:{open:1}},o=>{
      const x=probe(o,floor+.30)
      assert.ok(x===undefined||x<width-.2,kind+' opens into the cabin')
      const door=new Box3()
      o.group.traverse(m=>{if (m.isMesh&&m.name.startsWith('door/')) door.expandByObject(m,true)})
      const z=o.pose.contacts.map(c=>c.position[2]),{radii}=o.plan?.measures??planObject(kind).measures
      assert.ok(door.max.z<Math.max(...z)-radii[1]+.02||door.min.x>.9,kind+' door meets a wheel')
    })
  }
})

test('every wick anchor sits on the tip of a candle',()=>{
  for (const [kind,count] of [['branchCandelabrum',4],['pillarCandlestick',1],['tripodTorchere',1]]) using(kind,{},o=>{
    const wicks=o.anchors.filter(a=>a.id.startsWith('wick.'))
    assert.equal(wicks.length,count)
    for (const {position:[x,y,z]} of wicks) {
      const hit=new Raycaster(new Vector3(x,y+.2,z),new Vector3(0,-1,0)).intersectObject(o.group,true)[0]
      assert.ok(hit,kind+' has a wick below its anchor')
      near(hit.point.y,y,.002,kind+' wick')
    }
  })
})
