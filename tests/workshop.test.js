import test from 'node:test'
import assert from 'node:assert/strict'
import { Box3, Vector3 } from 'three'
import { createMaterials, planObject } from 'alltagjs'
import { buildObject } from 'alltagjs/garden'

const handTools=['hoe','shovel','spade','rake','broom']
const equipment=['bucket','hose','hoseReel','stepLadder','toolRack']

function bounds(model) {
  model.group.updateMatrixWorld(true)
  return new Box3().setFromObject(model.group)
}

function partRows(model,id) {
  const part=model.parts.find(p=>p.id===id)
  assert.ok(part,'missing part '+id+' on '+model.plan.kind)
  const mesh=model.group.getObjectByName(part.rig+'/'+part.slot)
  assert.ok(mesh,'missing batch for '+id)
  const geo=mesh.geometry,index=geo.index.array
  const vertices=new Set(index.slice(part.first,part.first+part.count))
  const p=geo.attributes.position,n=geo.attributes.normal,w=geo.attributes.wear
  return Array.from(vertices,i=>({x:p.getX(i),y:p.getY(i),z:p.getZ(i),ny:n.getY(i),wear:w.getX(i),dirt:w.getY(i)}))
}

function mean(rows,key) { return rows.reduce((sum,row)=>sum+row[key],0)/rows.length }

test('garden hand tools and workshop hardware stay inside their ground and detail envelopes at every LOD',()=>{
  const materials=createMaterials({size:0,debug:'wear'})
  try {
    for (const kind of [...handTools,...equipment]) {
      const plan=planObject(kind,{seed:1981,wear:.9,repaired:true})
      for (const lod of ['near','mid','far']) {
        const model=buildObject(plan,{lod,materials})
        const box=bounds(model)
        assert.ok(box.min.y>=-.001&&box.min.y<=.001,kind+' / '+lod+' ground offset '+box.min.y)
        assert.ok(Number.isFinite(box.max.y)&&box.max.y>box.min.y,kind+' / '+lod+' bounds')
        const ids=new Set(model.parts.map(p=>p.id))
        if (handTools.includes(kind)) {
          const eye=model.pose.anchors.find(a=>a.id==='eye')
          assert.ok(eye,kind+' eye anchor')
          assert.ok(Math.abs(eye.position[1]-(plan.size[1]-.046))<1e-8,kind+' eye height')
          assert.ok(ids.has('shaft.ash')&&ids.has('shaft.eye'),kind+' handle assembly')
          const head={hoe:'hoe.blade',shovel:'blade.face',spade:'blade.face',rake:'rake.head',broom:'brush.block'}[kind]
          assert.ok(ids.has(head),kind+' working head')
        } else if (kind==='bucket') {
          assert.ok(ids.has('body.floor')&&ids.has('bail.wire'),kind+' formed pail and bail')
          assert.equal(model.contacts.length,4)
        } else if (kind==='hose') {
          assert.ok(ids.has('hose.skin')&&ids.has('inlet.fitting')&&ids.has('outlet.fitting'))
          const span=plan.measures.path.reduce((a,p)=>a.map(([lo,hi],i)=>[Math.min(lo,p[i]),Math.max(hi,p[i])]),
            [[Infinity,-Infinity],[Infinity,-Infinity],[Infinity,-Infinity]])
          for (let axis=0;axis<3;axis++) assert.ok(plan.size[axis]>=span[axis][1]-span[axis][0]+.039)
        } else if (kind==='hoseReel') {
          assert.ok(ids.has('drum.hose')&&ids.has('outlet.spindle')&&ids.has('frame.grip'))
          assert.equal(model.contacts.length,4)
        } else if (kind==='stepLadder') {
          assert.ok(ids.has('cap.top')&&ids.has('hinge.axle'),kind+' top and hinge')
          assert.equal(model.contacts.length,4)
          assert.equal(model.surfaces.length,5)
          assert.equal(model.parts.filter(p=>p.id.startsWith('boot.sole.')).length,4)
        } else if (kind==='toolRack') {
          assert.equal(model.anchors.filter(a=>a.role==='mount').length,3)
          assert.equal(model.anchors.filter(a=>a.role==='fastener').length,2)
          assert.ok(model.parts.filter(p=>p.id.startsWith('hook.')).length>=3)
        }
        model.dispose()
      }
    }
  } finally { materials.dispose() }
})

test('abrasion and grime follow grip, working edges, ground contact and handling points',()=>{
  const materials=createMaterials({size:0,debug:'wear'})
  try {
    const make=kind=>buildObject(planObject(kind,{seed:1981,wear:.9,repaired:true}),{lod:'near',materials})
    const shovel=make('shovel')
    assert.ok(Math.max(...partRows(shovel,'blade.edge').map(p=>p.wear))>
      Math.max(...partRows(shovel,'blade.crown').map(p=>p.wear))+.5)
    assert.ok(Math.max(...partRows(shovel,'shaft.ash').map(p=>p.wear))>.65)
    shovel.dispose()

    const rake=make('rake')
    assert.ok(Math.max(...partRows(rake,'rake.tip.0').map(p=>p.wear))>.7)
    rake.dispose()

    const broom=make('broom')
    assert.ok(Math.max(...partRows(broom,'tuft.0.10').map(p=>p.wear))>.55)
    broom.dispose()

    const bucket=make('bucket'),sheet=partRows(bucket,'body.sheet')
    assert.ok(Math.max(...sheet.map(p=>p.dirt))>.5)
    assert.ok(Math.min(...sheet.map(p=>p.dirt))<.15)
    bucket.dispose()

    const hose=make('hose'),skin=partRows(hose,'hose.skin')
    const ground=skin.filter(p=>p.y<.014&&p.ny<-.45)
    const exposed=skin.filter(p=>p.y>.024||p.ny>.45)
    assert.ok(ground.length&&exposed.length)
    assert.ok(mean(ground,'wear')>mean(exposed,'wear')+.25)
    hose.dispose()

    const reel=make('hoseReel'),grip=partRows(reel,'frame.grip')
    assert.ok(Math.max(...grip.map(p=>p.wear))>Math.min(...grip.map(p=>p.wear))+.25)
    reel.dispose()

    const ladder=make('stepLadder')
    assert.ok(Math.max(...partRows(ladder,'tread.3').map(p=>p.wear))>.4)
    assert.ok(Math.max(...partRows(ladder,'boot.sole.stairs.1').map(p=>p.dirt))>.5)
    ladder.dispose()

    const rack=make('toolRack'),hook=partRows(rack,'hook.0')
    assert.ok(Math.max(...hook.map(p=>p.wear))>.5)
    assert.ok(Math.max(...partRows(rack,'cleat.rub.0').map(p=>p.wear))>.4)
    rack.dispose()
  } finally { materials.dispose() }
})

test('moving workshop parts preserve hose bounds and level ladder feet through their full strokes',()=>{
  const materials=createMaterials({size:0})
  try {
    const bucket=buildObject(planObject('bucket'),{lod:'near',materials})
    for (const handle of [0,.5,1]) {
      bucket.setState({handle})
      const box=bounds(bucket)
      assert.ok(box.min.y>=-.001&&box.min.y<=.001,'bucket handle '+handle)
    }
    bucket.dispose()

    const reel=buildObject(planObject('hoseReel'),{lod:'near',materials})
    for (const turn of [0,.25,.5,.75,1]) {
      reel.setState({turn})
      assert.ok(bounds(reel).min.y>=-.001)
      assert.equal(reel.contacts.length,4)
    }
    reel.dispose()

    const ladder=buildObject(planObject('stepLadder'),{lod:'near',materials})
    for (const fold of [0,.25,.5,.75,1,0]) {
      ladder.setState({fold})
      assert.ok(bounds(ladder).min.y>=-.001&&bounds(ladder).min.y<=.001,'ladder fold '+fold)
      assert.equal(ladder.contacts.length,4)
      for (const side of [-1,1]) {
        const foot=ladder.pose.rigs['stairsFoot.'+side]
        assert.ok(Math.abs(foot.y[1]-1)<1e-7&&Math.abs(foot.y[0])<1e-7&&Math.abs(foot.y[2])<1e-7,
          'front sole remains level')
      }
      assert.equal(ladder.surfaces.length,fold===0?5:0)
    }
    ladder.dispose()

    const hose=buildObject(planObject('hose'),{lod:'near',materials})
    const box=bounds(hose),extent=box.getSize(new Vector3())
    for (let axis=0;axis<3;axis++) assert.ok(extent.toArray()[axis]<=hose.plan.size[axis]+.002)
    assert.equal(hose.anchors.filter(a=>a.role==='inlet'||a.role==='outlet').length,2)
    assert.equal(hose.contacts.length,hose.plan.measures.path.length)
    hose.dispose()
  } finally { materials.dispose() }
})
