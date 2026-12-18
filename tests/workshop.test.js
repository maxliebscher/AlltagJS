import test from 'node:test'
import assert from 'node:assert/strict'
import { Box3, Vector3 } from 'three'
import { createMaterials, planObject, describeObject, checkPlan, collectionOf, familyOf } from 'alltagjs'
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

// Joinery and measuring kit supplied by the workshop collection.
const joinery=['foldingRule','spiritLevel','trySquare','markingGauge','braceDrill','handDrill','benchPlane',
  'blockPlane','woodChisel','gouge','copingSaw','hacksaw','barClamp','screwClamp']
const near=(a,b,eps=1e-9)=>Math.abs(a-b)<=eps
const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2])
function exact(model) {
  model.group.updateMatrixWorld(true)
  const box=new Box3()
  for (const mesh of model.group.children) if (mesh.visible) box.expandByObject(mesh,true)
  return box
}
const pick=(list,id)=>{
  const item=list.find(a=>a.id===id)
  assert.ok(item,'missing '+id)
  return item
}

test('joinery kinds are garden objects of the workshop collection and survive a JSON round trip',()=>{
  for (const kind of joinery) {
    assert.equal(collectionOf(kind),'workshop',kind)
    assert.equal(familyOf(kind),'garden',kind)
    const plan=planObject(kind,{seed:1977})
    assert.equal(checkPlan(JSON.parse(JSON.stringify(plan))).kind,kind)
    for (const value of Object.values(plan.state)) if (typeof value==='number') assert.ok(value>=0&&value<=1,kind)
  }
})

test('joinery kit rests on the ground at every level with matching silhouettes and supports',()=>{
  const materials=createMaterials({size:0})
  try {
    for (const kind of joinery) {
      const plan=planObject(kind,{seed:1981,wear:.8,repaired:true})
      let first,triangles=Infinity
      for (const lod of ['near','mid','far']) {
        const model=buildObject(plan,{lod,materials})
        const box=exact(model)
        assert.ok(Math.abs(box.min.y)<=.001,kind+' / '+lod+' ground '+box.min.y)
        first??=box
        for (const key of ['min','max']) for (const axis of ['x','y','z']) {
          assert.ok(Math.abs(box[key][axis]-first[key][axis])<.012,kind+' / '+lod+' '+key+'.'+axis)
        }
        assert.ok(model.stats.triangles<=triangles,kind+' / '+lod+' triangle budget')
        triangles=model.stats.triangles
        const ground=model.contacts.filter(c=>c.active&&c.role==='ground')
        assert.ok(ground.length>=3,kind+' needs three supports')
        for (const c of ground) assert.ok(Math.abs(c.position[1])<.0015,kind+' contact '+c.id+' off the ground')
        assert.ok(model.anchors.some(a=>a.role==='hand'),kind+' hand anchor')
        for (const a of model.anchors) assert.ok(near(Math.hypot(...a.direction),1,1e-9)&&near(Math.hypot(...a.up),1,1e-9))
        assert.ok(model.collision.length>0&&model.spaces.length>0,kind+' collision and operating space')
        assert.equal(new Set(model.parts.map(p=>p.id)).size,model.parts.length)
        model.dispose()
      }
    }
  } finally { materials.dispose() }
})

test('measuring tools carry ruled millimetre geometry and recessed vials',()=>{
  const materials=createMaterials({size:0})
  try {
    const marks=(kind,lod)=>{
      const model=buildObject(planObject(kind),{lod,materials})
      const count=model.parts.filter(p=>p.id.startsWith('scale')).reduce((n,p)=>n+p.count,0)/30
      return {model,count}
    }
    for (const kind of ['foldingRule','spiritLevel','trySquare','markingGauge']) {
      const fine=marks(kind,'near'),mid=marks(kind,'mid'),far=marks(kind,'far')
      assert.ok(fine.count>=150,kind+' millimetre ticks '+fine.count)
      assert.ok(fine.count>mid.count&&mid.count>far.count&&far.count>0,kind+' coarser ticks further away')
      for (const m of [fine,mid,far]) m.model.dispose()
    }
    const level=buildObject(planObject('spiritLevel'),{lod:'near',materials})
    const {height,plate}=level.plan.measures
    for (const id of ['vial.glass','vial.spirit','vial.bubble','plumb.glass','plumb.bubble']) {
      const part=level.parts.find(p=>p.id===id)
      assert.ok(part,id)
      assert.ok(part.max[1]<height+plate,id+' sits below the brass top plate')
    }
    assert.ok(level.group.getObjectByName('fixed/window'),'glass vials and side windows')
    level.dispose()
  } finally { materials.dispose() }
})

test('hinges, slides and cranks follow their full travel',()=>{
  const at=(kind,state)=>describeObject(planObject(kind),state)

  const rule=[0,1].map(open=>at('foldingRule',{open}))
  assert.ok(near(rule[0].reach,0)&&near(rule[1].reach,.383,1e-6))
  const end=rule.map(p=>pick(p.anchors,'end').position)
  assert.ok(near(end[0][1],end[1][1])&&near(end[1][0],.283,1e-6))

  const gauge=[0,1].map(set=>at('markingGauge',{set}))
  assert.ok(near(gauge[0].setting,.004)&&near(gauge[1].setting,.144))
  assert.ok(near(pick(gauge[0].anchors,'fence').position[0]-pick(gauge[1].anchors,'fence').position[0],.14))

  const pin=pick(at('braceDrill',{turn:0}).anchors,'bit').position
  for (const turn of [0,.25,.5,.75,1]) {
    const pose=at('braceDrill',{turn})
    assert.ok(dist(pick(pose.anchors,'bit').position,pin)<1e-9,'bit stays on the axis')
    assert.equal(pick(pose.contacts,'grip').active,turn===0||turn===1)
  }
  // Rest at both ends; under the axis the head rolls up about the fixed bit point.
  const brace=t=>at('braceDrill',{turn:t}),rest=brace(0),low=brace(.75)
  assert.ok(rest.pitch===0&&brace(1).pitch===0&&brace(.25).pitch===0,'lies flat while the sweep is up')
  assert.ok(low.pitch>.2&&low.pitch<.6,'rolls up to clear the sweep '+low.pitch)
  assert.ok(pick(low.anchors,'head').position[1]>pick(rest.anchors,'head').position[1]+.1)
  assert.ok(!pick(low.contacts,'pad').active&&pick(low.contacts,'tip').active&&pick(rest.contacts,'pad').active)
  for (const id of ['pad','chuck','grip']) assert.ok(Math.abs(pick(rest.contacts,id).position[1])<1e-9,'brace '+id)
  let prev=0
  for (let i=0;i<=96;i++) {
    const pose=brace(i/96),bit=pick(pose.anchors,'bit').position
    assert.ok(Math.abs(pose.pitch-prev)<.04,'pitch is continuous at '+i/96)
    prev=pose.pitch
    for (const id of ['grip','head']) {
      assert.ok(near(dist(pick(pose.anchors,id).position,bit),dist(pick(rest.anchors,id).position,pin),1e-9),id+' travels rigidly')
    }
  }

  const crank=[0,.5,1].map(turn=>at('handDrill',{turn}))
  assert.ok(near(crank[1].chuckAngle,4*Math.PI))
  assert.ok(dist(pick(crank[0].anchors,'crank').position,pick(crank[2].anchors,'crank').position)<1e-9)
  assert.ok(dist(pick(crank[0].anchors,'crank').position,pick(crank[1].anchors,'crank').position)>.08)

  const plane=[0,1].map(depth=>at('benchPlane',{depth}))
  assert.ok(near(plane[0].projection,-.0015)&&near(plane[1].projection,.0001))
  assert.deepEqual(plane.map(p=>pick(p.contacts,'edge').active),[false,true])
  const [e0,e1]=plane.map(p=>pick(p.anchors,'edge').position)
  assert.ok(near(e1[1]-e0[1],-.0016)&&near(e1[1]-e0[1],-(e1[2]-e0[2])),'iron slides down the 45° bed')

  const block=[0,1].map(v=>at('blockPlane',{mouth:v,depth:v}))
  assert.ok(near(block[0].mouthGap,.0004)&&near(block[1].mouthGap,.004))
  assert.ok(near(pick(block[1].contacts,'toe').position[2]-pick(block[0].contacts,'toe').position[2],.0036))
  assert.ok(near(pick(block[1].anchors,'edge').position[1],-.0001,1e-9))

  for (const [kind,anchor,rig] of [['copingSaw','handle','handle'],['hacksaw','nut','nut']]) {
    const loose=at(kind,{tension:0}),quarter=at(kind,{tension:kind==='hacksaw'?1/12:1/8})
    const a=pick(loose.anchors,anchor),b=pick(quarter.anchors,anchor)
    assert.equal(a.rig,rig)
    assert.ok(dist(a.position,b.position)<1e-9,kind+' turns on its own axis')
    assert.ok(Math.abs(a.up.reduce((s,v,i)=>s+v*b.up[i],0))<1e-6,kind+' quarter turn')
  }
  const saw=[0,1].map(tension=>pick(at('copingSaw',{tension}).anchors,'teeth').position)
  assert.ok(near(dist(saw[0],saw[1]),.0015),'blade takes up its slack')

  for (const open of [0,.5,1]) for (const screw of [0,.5,1]) {
    assert.ok(at('barClamp',{open,screw}).opening>.001,'pad never reaches the fixed jaw')
  }
  const pads=[0,1].map(screw=>pick(at('barClamp',{open:.5,screw}).anchors,'pad').position)
  assert.ok(near(pads[0][0]-pads[1][0],.035))
  const jaws=[0,1].map(open=>pick(at('barClamp',{open}).contacts,'jaw.0').position[0])
  assert.ok(near(jaws[1]-jaws[0],.24))

  const hand=[0,1].map(open=>at('screwClamp',{open}))
  assert.ok(near(hand[0].opening,.004)&&near(hand[1].opening,.154))
  assert.ok(near(pick(hand[1].anchors,'handleB').position[2]-pick(hand[0].anchors,'handleB').position[2],.15))
  assert.ok(dist(pick(hand[0].anchors,'handleA').position,pick(hand[1].anchors,'handleA').position)<1e-9)
})

test('moving joinery parts stay above the ground and edges carry the wear',()=>{
  const materials=createMaterials({size:0,debug:'wear'})
  try {
    for (const [kind,key] of [['markingGauge','set'],['benchPlane','depth'],['blockPlane','mouth'],
      ['copingSaw','tension'],['hacksaw','tension'],['barClamp','open'],['screwClamp','open'],['handDrill','turn']]) {
      const model=buildObject(planObject(kind),{lod:'mid',materials})
      for (const v of [0,.5,1]) {
        model.setState({[key]:v})
        assert.ok(exact(model).min.y>=-.0012,kind+' '+key+' '+v)
      }
      model.dispose()
    }
    // Scrubbing the whole turn: no part of the brace may pass through the bench.
    for (const lod of ['near','mid']) {
      const brace=buildObject(planObject('braceDrill'),{lod,materials})
      let lowest=Infinity
      for (let i=0;i<=64;i++) {
        brace.setState({turn:i/64})
        const y=exact(brace).min.y
        assert.ok(y>=-.001,'brace '+lod+' turn '+i/64+' at '+y)
        lowest=Math.min(lowest,y)
      }
      assert.ok(lowest<=.001,'brace still lies on the bench')
      brace.dispose()
    }
    const square=buildObject(planObject('trySquare'),{lod:'near',materials})
    for (const c of square.contacts) assert.ok(Math.abs(c.position[1])<1e-6,'try square '+c.id+' '+c.position[1])
    assert.ok(pick(square.contacts,'tip.0').position[0]>.2&&Math.abs(exact(square).min.y)<.0005)
    square.dispose()

    const chisel=buildObject(planObject('woodChisel',{wear:.9}),{lod:'near',materials})
    const rows=partRows(chisel,'blade'),tip=chisel.plan.measures.tip
    const edge=Math.max(...rows.filter(r=>r.z>tip-.004).map(r=>r.wear))
    const neck=Math.max(...rows.filter(r=>r.z<.05).map(r=>r.wear))
    assert.ok(edge>neck+.3,'honed edge '+edge+' against neck '+neck)
    chisel.dispose()
  } finally { materials.dispose() }
})
