import test from 'node:test'
import assert from 'node:assert/strict'
import {planObject,checkPlan,describeObject,availableKinds,kinds,toMatrix} from 'alltagjs/plan'
import {effectsBetween,fitBicycle,stack} from '../src/use.js'
import {hinge,point,unit,dot,sub,X,Y,Z} from '../src/math.js'

const close=(a,b,eps=1e-6)=>assert.ok(Math.abs(a-b)<eps,a+' vs '+b)
const same=(a,b)=>a.forEach((v,i)=>close(v,b[i]))
test('the entire catalogue round-trips through JSON with deterministic local frames',()=>{
  assert.equal(new Set(kinds).size,kinds.length)
  for(const kind of kinds) {
    const plan=planObject(kind,{seed:0,id:'case/01'})
    const restored=JSON.parse(JSON.stringify(plan))
    assert.deepEqual(restored,plan)
    assert.deepEqual(plan,planObject(kind,{seed:0,id:'case/01'}))
    assert.deepEqual(describeObject(restored),describeObject(plan))
    const pose=describeObject(plan)
    assert.ok(pose.collision.length,kind)
    for (const q of [...pose.contacts,...pose.anchors,...pose.collision,...pose.surfaces,...pose.spaces]) {
      assert.ok(q.position.every(Number.isFinite),kind+' / '+q.id)
      close(dot(q.direction,q.up),0)
      close(Math.hypot(...q.direction),1)
      close(Math.hypot(...q.up),1)
    }
    for (const f of Object.values(pose.rigs)) assert.ok(toMatrix(f).every(Number.isFinite),kind)
  }
})
test('dated collections fail explicitly and cannot introduce unknown kinds',()=>{
  const style={year:1981,region:'west',kinds:['bucket','phoneBooth','broom'],
    availability:{phoneBooth:{from:1984},broom:{regions:['south']}}}
  assert.deepEqual(availableKinds(style),['bucket'])
  assert.throws(()=>planObject('phoneBooth',{style}),/unavailable/)
  assert.throws(()=>planObject('constructor'),/Unknown/)
  assert.throws(()=>planObject('bucket',{seed:NaN}),/seed/)
  assert.throws(()=>planObject('bucket',{state:{lift:1}}),/control/)
  assert.throws(()=>planObject('wheelbarrow',{state:{lift:1.04}}),/lift/)
  assert.throws(()=>planObject('crate',{state:{bottles:1.3}}),/whole/)
  assert.throws(()=>describeObject({...planObject('broom'),revision:2}),/revision/)
})
test('axle, tyre, hands and skids share the same pivot throughout the stroke',()=>{
  const plan=planObject('wheelbarrow'),m=plan.measures
  const rest=describeObject(plan)
  assert.equal(rest.contacts.filter(c=>c.active).length,3)
  const before=rest.anchors.find(a=>a.id==='grip.1')
  for(let i=0;i<=24;i++) {
    const distance=i*.027,lift=i/24
    const pose=describeObject(plan,{lift,distance})
    const axle=pose.anchors.find(a=>a.id==='axle')
    same(axle.position,[0,m.radius,m.axle[2]+distance])
    same(point(pose.rigs.wheel,m.axle),axle.position)
    same(pose.contacts[0].position,[0,0,m.axle[2]+distance])
    close(pose.wheelAngle*m.radius,distance)
    const hand=pose.anchors.find(a=>a.id==='grip.1')
    close(Math.hypot(...sub(hand.position,axle.position)),Math.hypot(...sub(before.position,m.axle)))
    if (i) {
      assert.equal(pose.contacts.filter(c=>c.active).length,1)
      assert.ok(pose.contacts.slice(1).every(c=>c.position[1]>0))
      assert.ok(hand.position[1]>before.position[1])
    }
  }
  const opts={wetness:.85,snow:.14,dirt:.21}
  const track=effectsBetween(plan,{lift:1},{distance:.74},opts)
  assert.equal(track.events.filter(e=>e.type==='press').length,2)
  close(track.events.find(e=>e.type==='track').distance,.74)
  assert.equal(track.patches[0].wetness,.85)
  assert.deepEqual(effectsBetween(plan,{distance:.4},{distance:.4}).events,[])
})
test('gravity defines a clipped liquid plane and conserves fill up to the low lip',()=>{
  const can=planObject('wateringCan')
  const up=unit([.24,1,.087])
  for (const tilt of [0,.16,.28,.46,.74,.92,1]) {
    const pose=describeObject(can,{up,tilt})
    const {water}=pose
    close(water.litres+water.overflow,5,.0001)
    const v=pose.rigs.vessel
    const gravity=[0,1,2].map(i=>v.x[i]*water.up[0]+v.y[i]*water.up[1]+v.z[i]*water.up[2])
    same(gravity,up)
    assert.ok(water.litres>=0&&water.litres<=5)
  }
  assert.equal(describeObject(can,{fill:0}).water.litres,0)
  assert.ok(describeObject(can,{tilt:1}).water.overflow>2)
  const {events}=effectsBetween(can,{fill:.5},{fill:.25})
  close(events[0].litres,2.5,.00002)
  assert.equal(events[0].part,'rose')
})
test('cross rails, feet, seat hinge and the two backs remain separated during folding',()=>{
  const chair=planObject('foldingChair'),{halfRail}=chair.measures
  for(let i=0;i<=48;i++){
    const pose=describeObject(chair,{fold:i/48}),r=pose.rigs
    same(point(r.outer,[0,0,0]),point(r.inner,[0,0,0]))
    same(point(r.outer,[0,halfRail,0]),r.seat.origin)
    same(r.back.origin,r.seat.origin)
    for(const c of pose.contacts) close(c.position[1],0)
    for(const f of [r.outer,r.inner]) close(point(f,[0,-halfRail,0])[1],chair.measures.foot)
    // Signed clearance of the back-most face of the moving wood from
    // the front face of the back slats, evaluated in the backrest frame.
    for (const z of [.015,.071,.11,.203,.277,.31,.371,.437]) {
      const p=sub(point(r.seat,[0,.04,z]),r.back.origin)
      if (dot(p,r.back.y)>.225) assert.ok(dot(p,r.back.z)>.026,'fold '+i+' at '+z)
    }
    assert.equal(pose.anchors.some(a=>a.role==='seat'),i===0)
  }
})
test('stack registration and both bicycle channels reject incompatible loads',()=>{
  const crates=Array.from({length:3},(_,i)=>planObject('crate',{id:'case-'+i}))
  const rows=stack(crates)
  close(rows[2].matrix[13],2*crates[0].measures.stackPitch)
  crates[1].state.bottles=3
  assert.throws(()=>stack(crates),/occupied/)
  assert.throws(()=>stack([crates[0],planObject('stool')]),/Incompatible/)
  const rack=planObject('bikeRack')
  const first=fitBicycle(rack), second=fitBicycle(rack,{slot:1,occupied:[0]})
  assert.ok(first.ok&&second.ok)
  assert.ok(second.front[0]-first.front[0]>.7)
  assert.equal(fitBicycle(rack,{occupied:[0]}).reason,'occupied')
  assert.equal(fitBicycle(rack,{tyre:.11}).reason,'wheel')
  assert.equal(fitBicycle(rack,{barWidth:.84}).reason,'clearance')
})
test('restoring edited JSON rejects missing controls, invalid measures and non-rigid matrices',()=>{
  for(const k of kinds) assert.equal(checkPlan(JSON.parse(JSON.stringify(planObject(k)))).kind,k)
  const plan=planObject('wheelbarrow')
  delete plan.state.load
  assert.throws(()=>checkPlan(plan),/control/)
  const can=planObject('wateringCan')
  can.measures.radius=NaN
  assert.throws(()=>checkPlan(can),/radius/)
  assert.throws(()=>describeObject(planObject('mug'),{},{...hinge(),x:[2,0,0]}),/rigid/)
})
test('lifting a watering can clears the paving and produces positive head at the outlet',()=>{
  const plan=planObject('wateringCan')
  const before=describeObject(plan)
  assert.equal(before.water.outletHead,0)
  for(let i=1;i<=36;i++){
    const pose=describeObject(plan,{tilt:i/36})
    const rose=pose.anchors.find(p=>p.id==='rose')
    assert.ok(rose.position[1]>.048)
    assert.ok(pose.contacts.every(p=>!p.active))
    if(i>27) assert.ok(pose.water.outletHead>0)
  }
})
test('falling water over a low rim is distinguished from flow through a rose',()=>{
  const can=planObject('wateringCan')
  const tipped=effectsBetween(can,{tilt:0},{tilt:1}).events.find(e=>e.type==='drip')
  assert.equal(tipped.part,'low-rim')
  close(tipped.litres,describeObject(can,{tilt:1}).water.overflow)
  const pail=planObject('bucket')
  const poured=effectsBetween(pail,{fill:1},{fill:.75}).events
  assert.equal(poured[0].part,'low-rim')
  close(poured[0].litres,11.5*.25)
  assert.deepEqual(effectsBetween(pail,{fill:.1},{fill:.85}).events,[])
})
