import test from 'node:test'
import assert from 'node:assert/strict'
import { Box3 } from 'three'
import { createMaterials, planObject, describeObject, checkPlan, kinds, familyOf, collectionOf } from 'alltagjs'
import { buildObject } from 'alltagjs/garden'

const tillage=['handTrowel','pottingScoop','transplantingSpade','handFork','daisyGrubber','handCultivator','stirrupHoe',
  'seedDibber','bulbPlanter','gardenClaw','soilSieve','edgingIron','lawnAerator','gardenRoller']
const slots=new Set(['wood','zinc','steel','paint','rubber','brass','earth'])
const lods=['near','mid','far']

const at=(f,[x,y,z])=>[0,1,2].map(i=>f.origin[i]+x*f.x[i]+y*f.y[i]+z*f.z[i])
const gap=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2])
function bounds(model) {
  model.group.updateMatrixWorld(true)
  // The swung strap's local AABB contains empty corners below the cutting edge.
  const box=new Box3().setFromObject(model.group,true)
  return [...box.min.toArray(),...box.max.toArray()]
}
const part=(model,id)=>{
  const found=model.parts.find(p=>p.id===id)
  assert.ok(found,model.plan.kind+' lacks part '+id)
  return found
}
const span=(p,axis)=>p.max[axis]-p.min[axis]
function withModels(run,options={}) {
  const materials=createMaterials({size:0,...options})
  try { run(materials) } finally { materials.dispose() }
}

test('tillage kinds are catalogued as one garden collection with unit controls',()=>{
  const slug=collectionOf('handTrowel')
  assert.equal(typeof slug,'string')
  for (const kind of tillage) {
    assert.ok(kinds.includes(kind),kind+' is catalogued')
    assert.equal(familyOf(kind),'garden')
    assert.equal(collectionOf(kind),slug)
    const plan=planObject(kind,{seed:7})
    assert.deepEqual(checkPlan(JSON.parse(JSON.stringify(plan))),plan)
    for (const [key,value] of Object.entries(plan.state)) {
      if (key!=='up') assert.ok(value>=0&&value<=1,kind+'.'+key)
    }
  }
  assert.deepEqual(Object.keys(planObject('gardenRoller').state).sort(),['handle','roll','up'])
  assert.equal(planObject('stirrupHoe').state.swing,.5)
  assert.equal(planObject('bulbPlanter').state.squeeze,0)
  assert.throws(()=>planObject('gardenRoller',{state:{roll:1.2}}),/roll/)
  assert.throws(()=>planObject('soilSieve',{state:{shake:1}}),/control/)
})

test('every pose has ground contacts, an oriented working anchor, collision and an operating space',()=>{
  for (const kind of tillage) {
    const plan=planObject(kind),pose=describeObject(plan)
    const active=pose.contacts.filter(c=>c.active)
    assert.ok(active.length>=2,kind+' rests on at least two supports')
    for (const c of active) assert.ok(Math.abs(c.position[1])<1e-6,kind+' contact '+c.id+' at '+c.position[1])
    assert.ok(pose.anchors.some(a=>a.role==='hand'),kind+' hand anchor')
    assert.ok(pose.anchors.some(a=>['tool','cargo','foot','joint'].includes(a.role)),kind+' working anchor')
    assert.ok(pose.collision.length>0&&pose.spaces.length>0,kind+' collision and space')
    for (const row of [...pose.anchors,...pose.contacts]) {
      assert.ok(Math.abs(Math.hypot(...row.direction)-1)<1e-9,kind+' / '+row.id)
      assert.ok(Math.abs(row.direction.reduce((s,v,i)=>s+v*row.up[i],0))<1e-9,kind+' / '+row.id)
    }
    // Supports stay inside the nominal footprint, moving kinds included.
    for (const c of active) {
      assert.ok(Math.abs(c.position[0])<=plan.size[0]*.5+.002,kind+' / '+c.id+' across')
      assert.ok(Math.abs(c.position[2])<=plan.size[2]*.5+.012,kind+' / '+c.id+' along')
    }
    for (const box of pose.collision) assert.ok(box.size.every(v=>v>0),kind+' / '+box.id)
  }
})

test('all levels sit on the ground, share one silhouette and thin out monotonically',()=>withModels(materials=>{
  for (const kind of tillage) {
    const plan=planObject(kind,{seed:1981,wear:.8})
    let reference,triangles=Infinity
    for (const lod of lods) {
      const model=buildObject(plan,{lod,materials})
      try {
        const box=bounds(model)
        assert.ok(Math.abs(box[1])<=.001,kind+' / '+lod+' ground offset '+box[1])
        reference??=box
        box.forEach((v,i)=>assert.ok(Math.abs(v-reference[i])<=.012,kind+' / '+lod+' bound '+i+' '+v+' vs '+reference[i]))
        for (let axis=0;axis<3;axis++) {
          const extent=box[axis+3]-box[axis]
          assert.ok(Math.abs(extent-plan.size[axis])<=.012,kind+' / '+lod+' extent '+axis+' '+extent)
        }
        assert.ok(model.stats.triangles<=triangles,kind+' / '+lod+' triangle budget')
        triangles=model.stats.triangles
        assert.equal(new Set(model.parts.map(p=>p.id)).size,model.parts.length,kind+' unique parts')
        for (const p of model.parts) assert.ok(slots.has(p.slot)&&p.count>0,kind+' / '+p.id+' '+p.slot)
        const rigs=new Set(model.parts.map(p=>p.rig))
        for (const rig of rigs) assert.ok(model.pose.rigs[rig],kind+' rig '+rig)
        // Every active support has geometry within a millimetre above it.
        for (const c of model.contacts.filter(c=>c.active)) {
          assert.ok(c.position[0]>=box[0]-.001&&c.position[0]<=box[3]+.001&&
            c.position[2]>=box[2]-.001&&c.position[2]<=box[5]+.001,kind+' / '+c.id+' under the model')
        }
      } finally { model.dispose() }
    }
  }
}))

test('tines, blades and vessels keep their distinguishing construction',()=>withModels(materials=>{
  const make=(kind,lod='near')=>buildObject(planObject(kind,{seed:1981,wear:.9}),{lod,materials})
  const count=(model,prefix)=>model.parts.filter(p=>p.id.startsWith(prefix)&&!p.id.includes('#')).length

  const fork=make('handFork'),claws=make('handCultivator'),twist=make('gardenClaw'),corer=make('lawnAerator')
  assert.equal(count(fork,'tine.'),3)
  assert.equal(count(claws,'tine.'),3)
  assert.equal(count(twist,'tine.'),4)
  assert.equal(count(corer,'tine.'),4)
  // Flat lapped fork tines, hooked cultivator claws, wound twist tines, straight hollow corers.
  const flat=part(fork,'tine.0'),hook=part(claws,'tine.0'),wound=part(twist,'tine.0'),tube=part(corer,'tine.0')
  assert.ok(span(flat,1)<.012&&span(flat,0)>span(flat,1)&&flat.min[1]<.0005,'fork tines are flat straps lying on their backs')
  assert.ok(span(hook,1)>.04&&hook.min[1]<1e-6,'cultivator claws hook down to the ground')
  assert.ok(span(wound,0)>.02&&span(wound,1)>.02,'twist tines wind around the shaft')
  assert.ok(Math.abs(span(tube,0)-2*corer.plan.measures.tine[0])<.0005&&Math.abs(span(tube,2)-corer.plan.measures.tine[2])<.0005)
  assert.ok(corer.plan.measures.tine[1]>.004&&corer.plan.measures.tine[1]<corer.plan.measures.tine[0],'coring tines are bored')
  const coarse=make('lawnAerator','far')
  assert.ok(tube.count>part(coarse,'tine.0').count&&part(coarse,'tine.0').count>=48,'bore keeps its wall at reduced detail')
  coarse.dispose()
  for (const s of [-1,1]) {
    const tip=twist.contacts.find(c=>c.id==='tip.'+s)
    assert.ok(Math.abs(tip.position[1])<1e-9&&tip.position[0]*s>.03)
  }
  for (const model of [fork,claws,twist,corer]) model.dispose()

  const grubber=make('daisyGrubber')
  assert.ok(part(grubber,'prong.-1').max[0]<0&&part(grubber,'prong.1').min[0]>0,'split tip leaves a notch')
  assert.ok(part(grubber,'shank').min[1]<.0005,'fulcrum bears on the ground')
  grubber.dispose()

  const sieve=make('soilSieve'),m=sieve.plan.measures
  const wires=2*Math.floor((m.radius-.012)/m.pitch)+1
  assert.equal(count(sieve,'mesh.warp.'),wires)
  assert.equal(count(sieve,'mesh.weft.'),wires)
  for (let i=1;i<wires;i++) {
    const open=part(sieve,'mesh.warp.'+i).min[0]-part(sieve,'mesh.warp.'+(i-1)).max[0]
    assert.ok(open>.009&&open<m.pitch,'clear opening between wires '+open)
  }
  assert.ok(part(sieve,'mesh.warp.0').min[1]>=part(sieve,'mesh.weft.0').max[1]-1e-6,'wires lap instead of intersecting')
  assert.ok(part(sieve,'hoop').min[1]>part(sieve,'mesh.warp.0').max[1]-1e-6,'hoop clamps the mesh from above')
  assert.equal(sieve.surfaces.length,1)
  sieve.dispose()

  const planter=make('bulbPlanter'),cone=planter.plan.measures.cone,wall=planter.plan.measures.wall
  const outer=part(planter,'cutter.outer'),inner=part(planter,'cutter.inner')
  assert.ok(cone[0]<cone[1],'cutter tapers towards the cutting edge')
  assert.ok(Math.abs(span(outer,0)-2*cone[1])<.002,'outer shell reaches the top radius')
  assert.ok(span(inner,0)>2*(cone[0]-wall)-.002&&span(inner,0)<span(outer,0)-wall,'open bore inside the wall')
  assert.equal(part(planter,'jaw.outer').rig,'jaw')
  assert.equal(part(planter,'lever.grip').rig,'jaw')
  assert.equal(outer.rig,'fixed')
  planter.dispose()

  const roller=make('gardenRoller'),drum=part(roller,'drum.shell')
  assert.equal(drum.rig,'drum')
  assert.ok(Math.abs(span(drum,1)-2*roller.plan.measures.radius)<1e-6&&Math.abs(span(drum,0)-roller.plan.measures.width)<1e-6)
  assert.equal(part(roller,'drum.shaft').rig,'drum')
  assert.ok(span(part(roller,'drum.shaft'),0)>roller.plan.measures.width,'shaft passes through both bearings')
  assert.equal(part(roller,'frame.grip').rig,'frame')
  assert.equal(part(roller,'frame.scraper').rig,'frame')
  roller.dispose()
}))

test('bulb planter jaw opens about its ear rivets as the lever is squeezed',()=>withModels(materials=>{
  const model=buildObject(planObject('bulbPlanter'),{materials}),m=model.plan.measures
  const edge=[0,2*m.cone[0],m.edgeZ],grip=model.anchors.find(a=>a.id==='grip').position
  let lift=-Infinity,drop=Infinity
  for (const squeeze of [0,.25,.5,.75,1]) {
    const pose=model.setState({squeeze})
    assert.ok(Math.abs(pose.jawAngle-squeeze*m.open)<1e-12)
    assert.ok(gap(at(pose.rigs.jaw,m.pivot),m.pivot)<1e-12,'pivot stays on the ears')
    const raised=at(pose.rigs.jaw,edge)[1],lever=pose.anchors.find(a=>a.id==='lever').position
    assert.ok(raised>lift&&lever[1]<drop,'edge rises while the lever closes')
    lift=raised
    drop=lever[1]
    assert.ok(lever[1]-grip[1]>m.grip[0]+.012,'lever stops clear of the fixed grip')
    assert.ok(bounds(model)[1]>=-.001,'nothing swings into the ground')
    assert.equal(pose.contacts.filter(c=>c.active).length,2)
  }
  assert.ok(lift-edge[1]>.02&&Math.abs(model.pose.opening-(lift-edge[1]))<.004,'plug releases through a real gap')
  model.dispose()
}))

test('stirrup hoe rocks on its pin while blade and butt stay on the ground',()=>withModels(materials=>{
  const model=buildObject(planObject('stirrupHoe'),{materials}),m=model.plan.measures
  const pitches=[]
  for (const swing of [0,.25,.5,.75,1]) {
    const pose=model.setState({swing})
    for (const c of pose.contacts) assert.ok(c.active&&Math.abs(c.position[1])<1e-6,'swing '+swing+' '+c.id+' '+c.position[1])
    const pin=pose.anchors.find(a=>a.id==='pivot').position,blade=pose.anchors.find(a=>a.id==='blade').position
    assert.ok(Math.abs(gap(pin,blade)-m.arm)<1e-9,'strap length is rigid')
    assert.ok(gap(at(pose.rigs.stirrup,m.pin),pin)<1e-9,'strap and shaft share the pin')
    assert.ok(Math.abs(pose.swingAngle-(swing-.5)*2*m.swing)<1e-12)
    const low=bounds(model)[1]
    assert.ok(low>=-.001&&low<=.001,'swing '+swing+' ground offset '+low)
    pitches.push(pose.pitch)
  }
  assert.ok(Math.abs(pitches[2])<1e-9,'mid swing is the modelled rest pose')
  assert.ok(pitches[0]!==pitches[4]&&pitches.every(p=>Math.abs(p)<.03),'shaft pitch follows the strap')
  assert.ok((pitches[1]-pitches[2])*(pitches[3]-pitches[2])<0,'pitch changes sign across the stroke')
  model.dispose()
}))

test('garden roller rolls without slipping and its handle lifts off the ground',()=>withModels(materials=>{
  const model=buildObject(planObject('gardenRoller'),{materials}),m=model.plan.measures
  for (const roll of [0,.25,.5,1]) {
    const pose=model.setState({roll,handle:0})
    assert.ok(Math.abs(pose.travel+roll*2*Math.PI*m.radius)<1e-12,'pushed away from the operator')
    assert.ok(Math.abs(pose.drumAngle*m.radius-pose.travel)<1e-12)
    const centre=at(pose.rigs.drum,m.axle)
    assert.ok(gap(centre,[0,m.radius,m.axle[2]+pose.travel])<1e-9,'drum turns about its own shaft')
    // A point on the tread that starts on the ground returns after one revolution.
    const mark=at(pose.rigs.drum,[0,0,m.axle[2]])
    assert.ok(Math.abs(mark[1]-m.radius*(1-Math.cos(pose.drumAngle)))<1e-9)
    for (const c of pose.contacts.filter(c=>c.id.startsWith('drum.'))) {
      assert.ok(c.active&&Math.abs(c.position[1])<1e-9&&Math.abs(c.position[2]-centre[2])<1e-9)
    }
    const low=bounds(model)[1]
    assert.ok(low>=-.001&&low<=.001,'roll '+roll+' ground offset '+low)
  }
  let height=-1
  for (const handle of [0,.5,1]) {
    const pose=model.setState({roll:0,handle})
    const grip=pose.anchors.find(a=>a.id==='grip').position,rest=pose.contacts.find(c=>c.id==='grip')
    assert.equal(rest.active,handle===0)
    assert.ok(Math.abs(gap(grip,m.axle)-Math.hypot(m.axle[1]-m.gripRadius,m.gripZ-m.axle[2]))<1e-9,'handle pivots on the shaft')
    assert.ok(grip[1]>height&&Math.abs(grip[1]-pose.handleHeight)<1e-9)
    height=grip[1]
    assert.ok(bounds(model)[1]>=-.001)
  }
  assert.ok(Math.abs(height-.92)<1e-6,'raised grip reaches pushing height')
  model.dispose()
}))

test('wear and soil follow the hand and the working end',()=>withModels(materials=>{
  const rows=(model,id)=>{
    const p=part(model,id),mesh=model.group.getObjectByName(p.rig+'/'+p.slot)
    const geo=mesh.geometry,used=new Set(geo.index.array.slice(p.first,p.first+p.count))
    return Array.from(used,i=>({z:geo.attributes.position.getZ(i),wear:geo.attributes.wear.getX(i),dirt:geo.attributes.wear.getY(i)}))
  }
  const mean=(list,key)=>list.reduce((s,r)=>s+r[key],0)/list.length
  const trowel=buildObject(planObject('handTrowel',{wear:.9}),{materials})
  const wood=rows(trowel,'grip.wood'),face=rows(trowel,'blade.face')
  assert.ok(Math.max(...wood.map(r=>r.wear))-Math.min(...wood.map(r=>r.wear))>.3,'polished belly of the grip')
  assert.ok(mean(face.filter(r=>r.z<-.12),'wear')>mean(face.filter(r=>r.z>-.06),'wear')+.2,'blade is brightest at the tip')
  assert.ok(mean(face.filter(r=>r.z<-.12),'dirt')>mean(face.filter(r=>r.z>-.04),'dirt'),'soil clings to the tip')
  trowel.dispose()
},{debug:'wear'}))
