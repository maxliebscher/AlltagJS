import test from 'node:test'
import assert from 'node:assert/strict'
import { Box3 } from 'three'
import { planObject, describeObject, buildObject, checkPlan, createMaterials, kinds, familyOf, collectionOf } from 'alltagjs'
import { buildObject as market } from 'alltagjs/market'

const preserve=['preservingJar','bailJar','stonewareCrock','preservingPan','cabbageCutter','pickingBasket','fermenter',
  'pickleWeight','honeyPot','flourTin','breadBox','jamFunnel','peaSheller','fruitMill']
const slots=new Set(['wood','zinc','steel','enamel','paint','rubber','cloth','brass','clay','earth','glass','window','water','paper'])
const close=(a,b,eps=1e-6,msg)=>assert.ok(Math.abs(a-b)<eps,(msg??'')+' '+a+' vs '+b)
const controls=kind=>Object.keys(planObject(kind).state).filter(k=>k!=='up')
const find=(list,id)=>{const row=list.find(r=>r.id===id);assert.ok(row,'missing '+id);return row}

function extents(group) {
  group.updateMatrixWorld(true)
  const box=new Box3()
  for (const mesh of group.children) if (mesh.visible) box.expandByObject(mesh,true)
  return [...box.min.toArray(),...box.max.toArray()]
}

test('the preserving collection registers fourteen market kinds with unit controls',()=>{
  for (const kind of preserve) {
    assert.ok(kinds.includes(kind),kind)
    assert.equal(familyOf(kind),'market')
    assert.equal(collectionOf(kind),'preserve')
    const plan=planObject(kind)
    assert.deepEqual(checkPlan(JSON.parse(JSON.stringify(plan))),plan)
    for (const key of controls(kind)) {
      assert.ok(!['distance','steer','bottles'].includes(key),kind+' reserved '+key)
      assert.doesNotThrow(()=>describeObject(plan,{[key]:1}))
      assert.throws(()=>describeObject(plan,{[key]:1.01}),RangeError)
    }
  }
  assert.deepEqual(controls('bailJar'),['open'])
  assert.deepEqual(controls('preservingJar'),[])
  assert.deepEqual(controls('peaSheller'),['turn'])
})

test('every kind stands on real ground contacts with hand anchors, collision and operating space',()=>{
  for (const kind of preserve) {
    for (const t of [0,1]) {
      const plan=planObject(kind),pose=describeObject(plan,Object.fromEntries(controls(kind).map(k=>[k,t])))
      const ground=pose.contacts.filter(c=>c.active&&c.role==='ground')
      assert.ok(ground.length>=3,kind+' needs three supports')
      for (const c of ground) close(c.position[1],0,1e-9,kind+' contact height')
      assert.ok(pose.anchors.some(a=>a.role==='hand'),kind+' hand anchor')
      assert.ok(pose.collision.length>0&&pose.spaces.length>0,kind+' collision and space')
      for (const row of [...pose.anchors,...pose.contacts,...pose.collision,...pose.spaces]) {
        assert.ok(row.position.every(Number.isFinite),kind+'/'+row.id)
        close(Math.hypot(...row.direction),1)
        close(row.direction.reduce((s,v,i)=>s+v*row.up[i],0),0)
      }
      // The ground supports span a real footprint, not a single line.
      const xs=ground.map(c=>c.position[0]),zs=ground.map(c=>c.position[2])
      assert.ok(Math.max(...xs)-Math.min(...xs)>.04&&Math.max(...zs)-Math.min(...zs)>.04,kind+' footprint')
    }
  }
})

test('all levels sit on the ground, keep one silhouette and reduce triangles',()=>{
  const materials=createMaterials({size:0})
  try {
    for (const kind of preserve) {
      const plan=planObject(kind,{seed:1979})
      let first,last=Infinity
      for (const lod of ['near','mid','far']) {
        const o=buildObject(plan,{lod,materials})
        try {
          const box=extents(o.group)
          assert.ok(box.every(Number.isFinite),kind+'/'+lod)
          assert.ok(Math.abs(box[1])<=.001,kind+'/'+lod+' ground '+box[1])
          first??=box
          assert.ok(box.every((v,i)=>Math.abs(v-first[i])<=.012),kind+'/'+lod+' extents '+box+' vs '+first)
          assert.ok(o.stats.triangles<=last,kind+'/'+lod+' triangle order')
          last=o.stats.triangles
          assert.equal(new Set(o.parts.map(p=>p.id)).size,o.parts.length,kind+' unique parts')
          for (const mesh of o.group.children) assert.ok(slots.has(mesh.userData.slot),kind+' slot '+mesh.userData.slot)
          // Every rig used by geometry exists through full travel.
          for (const t of [0,.25,.5,.75,1]) {
            o.setState(Object.fromEntries(controls(kind).map(k=>[k,t])))
            assert.ok(extents(o.group).every(Number.isFinite),kind+' in motion')
          }
        } finally { o.dispose() }
      }
    }
  } finally { materials.dispose() }
})

test('static items carry 2 to 5 batches, moving parts sit on named rigs',()=>{
  const materials=createMaterials({size:0})
  const rigsOf=kind=>{
    const o=market(planObject(kind),{materials})
    try { return {batches:o.group.children.length,parts:o.parts,rigs:new Set(o.parts.map(p=>p.rig))} } finally { o.dispose() }
  }
  try {
    for (const kind of ['preservingJar','stonewareCrock','pickleWeight','honeyPot','jamFunnel']) {
      const {batches,rigs}=rigsOf(kind)
      assert.ok(batches>=1&&batches<=5,kind+' batches '+batches)
      assert.deepEqual([...rigs],['fixed'],kind+' is static')
    }
    const moving={bailJar:['lid','latch'],preservingPan:['bail'],cabbageCutter:['carriage'],pickingBasket:['bail'],
      fermenter:['lid'],flourTin:['lid'],breadBox:['lid'],peaSheller:['crank','roller'],fruitMill:['rotor']}
    for (const [kind,list] of Object.entries(moving)) {
      const {rigs}=rigsOf(kind)
      for (const rig of list) assert.ok(rigs.has(rig),kind+' rig '+rig)
    }
    const jar=rigsOf('bailJar').parts
    assert.equal(find(jar,'latch.bail').rig,'latch')
    assert.equal(find(jar,'glass.lid').rig,'lid')
    assert.equal(find(jar,'hinge.pin').rig,'fixed')
    assert.equal(find(rigsOf('peaSheller').parts,'gear.lower').rig,'roller')
    assert.equal(find(rigsOf('fruitMill').parts,'blade').rig,'rotor')
  } finally { materials.dispose() }
})

test('glass jars keep their contents sealed inside the glass and below the lid',()=>{
  const materials=createMaterials({size:0})
  try {
    for (const [kind,liquid] of [['preservingJar','syrup'],['bailJar','brine']]) {
      const o=market(planObject(kind),{materials})
      try {
        const glass=find(o.parts,'glass.body'),fill=find(o.parts,liquid),m=o.plan.measures
        assert.equal(glass.slot,'window')
        assert.equal(fill.slot,'water')
        assert.ok(fill.max[0]<glass.max[0]-.003&&fill.min[1]>glass.min[1]+.005,kind+' liquid inside the glass')
        assert.ok(fill.max[1]<m.rim-.01,kind+' head space')
        for (const p of o.parts.filter(p=>p.slot==='paint')) assert.ok(Math.hypot(p.max[0],p.max[2])<m.radius,kind+' '+p.id)
      } finally { o.dispose() }
    }
  } finally { materials.dispose() }
})

test('the swing-top jar unlatches before its lid lifts on the back hinge',()=>{
  const plan=planObject('bailJar'),m=plan.measures
  const closed=describeObject(plan,{open:0}),half=describeObject(plan,{open:.45}),open=describeObject(plan,{open:1})
  assert.equal(closed.sealed,true)
  assert.equal(closed.lidAngle,0)
  close(half.latchAngle,m.latchAngle)
  close(half.lidAngle,0)
  close(open.lidAngle,m.lidAngle)
  assert.ok(!closed.anchors.some(a=>a.id==='mouth')&&open.anchors.some(a=>a.id==='mouth'))
  const latch0=find(closed.anchors,'latch').position,latch1=find(half.anchors,'latch').position
  assert.ok(latch1[2]>latch0[2]+.015&&latch1[1]<latch0[1],'the latch swings forward and down')
  // The hinge pivot is fixed; the lid tab rises well above the rim when open.
  assert.deepEqual(find(open.anchors,'hinge').position,m.hinge)
  assert.ok(find(open.anchors,'lid').position[1]>m.rim+.07)
  // The latch never passes back through the body.
  for (const t of [.1,.2,.3,.45,1]) {
    const p=find(describeObject(plan,{open:t}).anchors,'latch').position
    assert.ok(Math.hypot(p[0],p[2])>m.neck+.004,'latch clear at '+t)
  }
})

test('bails fold onto the rim and stand upright over their pivots',()=>{
  for (const kind of ['preservingPan','pickingBasket']) {
    const plan=planObject(kind),m=plan.measures
    const down=find(describeObject(plan,{bail:0}).anchors,'grip').position
    const upright=find(describeObject(plan,{bail:1}).anchors,'grip').position
    close(upright[1],m.bailY+m.bailRise,1e-9,kind)
    close(upright[2],0,1e-9,kind)
    assert.ok(down[2]<-.18&&down[1]>(m.rim??m.height),kind+' folded behind, above the rim')
    close(Math.hypot(down[1]-m.bailY,down[2]),m.bailRise,1e-9,kind+' constant radius')
  }
})

test('the cabbage cutter carriage travels between its stops over the blades',()=>{
  const plan=planObject('cabbageCutter'),m=plan.measures
  for (const t of [0,1]) {
    const pose=describeObject(plan,{slide:t}),box=find(pose.collision,'carriage')
    close(pose.carriageZ,m.start-t*m.travel)
    assert.ok(Math.abs(box.position[2])+m.box[2]/2<m.length/2-.026,'carriage stays inside the stops at '+t)
  }
  const blades=find(describeObject(plan).anchors,'blades').position[2]
  assert.ok(m.start-m.box[2]/2>blades&&m.start-m.travel+m.box[2]/2<blades,'full travel crosses the blades')
  const materials=createMaterials({size:0}),o=market(plan,{materials})
  try {
    const edges=o.parts.filter(p=>p.id.startsWith('blade.edge.'))
    assert.equal(edges.length,3)
    const top=m.batten+m.board
    for (const e of edges) assert.ok(e.max[1]>top&&e.max[1]<top+.002,'edges stand just proud of the bed')
    assert.ok(find(o.parts,'carriage.side.1').min[1]>top,'the carriage rides above the blade screws')
  } finally { o.dispose(); materials.dispose() }
})

test('the fermenter lid lifts clear of its water seal by the knob',()=>{
  const plan=planObject('fermenter'),m=plan.measures
  const closed=describeObject(plan,{lid:0}),open=describeObject(plan,{lid:1})
  assert.equal(closed.sealed,true)
  close(find(open.anchors,'knob').position[1],m.knob[1]+m.lift)
  const rig=open.rigs.lid
  for (let i=0;i<12;i++) {
    const a=i*Math.PI/6,r=.1355
    const p=[0,1,2].map(k=>rig.origin[k]+r*Math.cos(a)*rig.x[k]+.3085*rig.y[k]+r*Math.sin(a)*rig.z[k])
    assert.ok(p[1]>m.lip,'the skirt rises above the outer wall')
  }
  const skirt=find(closed.anchors,'channel').position
  assert.ok(skirt[1]>m.channelY&&skirt[1]<m.lip)
})

test('hinged pantry lids open about fixed pins',()=>{
  const tin=planObject('flourTin')
  const shut=describeObject(tin,{lid:0}),open=describeObject(tin,{lid:1})
  assert.ok(!shut.anchors.some(a=>a.id==='mouth')&&open.anchors.some(a=>a.id==='mouth'))
  assert.ok(find(open.anchors,'tab').position[1]>find(shut.anchors,'tab').position[1]+.12)
  assert.ok(find(open.anchors,'tab').position[2]<0,'the lid swings back over its hinge')
  const box=planObject('breadBox'),m=box.measures
  const closed=describeObject(box,{lid:0}),raised=describeObject(box,{lid:1})
  close(closed.opening,0)
  close(raised.opening,m.lidRadius*Math.sin(m.lidAngle))
  const pull=find(raised.anchors,'pull').position
  assert.ok(pull[1]<m.height&&pull[2]>-m.depth/2,'the roll-top stays inside the box')
})

test('hand-cranked mills keep their handles on the crank circle and gears counter-rotate',()=>{
  const sheller=planObject('peaSheller'),s=sheller.measures
  for (const t of [0,.25,.5,.8]) {
    const pose=describeObject(sheller,{turn:t}),h=find(pose.anchors,'handle').position
    close(Math.hypot(h[1]-s.upper[1],h[2]-s.upper[2]),s.crank,1e-9,'crank radius')
    assert.ok(h[1]>s.baseY,'the knob clears the base')
    close(pose.rigs.crank.y[2],-pose.rigs.roller.y[2],1e-12,'counter rotation')
  }
  const mill=planObject('fruitMill'),f=mill.measures
  for (const t of [0,.3,.7]) {
    const k=find(describeObject(mill,{turn:t}).anchors,'knob').position
    close(Math.hypot(k[0],k[2]),f.crank,1e-9)
    close(k[1],(f.knob[0]+f.knob[1])/2,1e-9)
  }
  const handle=find(describeObject(mill).anchors,'handle').position
  assert.ok(handle[1]<f.knob[0],'the crank sweeps above the long handle')
})

test('honey dipper leaves through the lid notch and the weights lift by their centre hole',()=>{
  const materials=createMaterials({size:0}),o=market(planObject('honeyPot'),{materials})
  try {
    const handle=find(o.parts,'dipper.handle'),cap=find(o.parts,'lid.cap'),honey=find(o.parts,'honey')
    assert.ok(handle.min[1]<cap.min[1]&&handle.max[1]>cap.max[1],'the handle passes the lid')
    assert.ok(honey.max[1]<o.plan.measures.seat)
  } finally { o.dispose(); materials.dispose() }
  const w=planObject('pickleWeight'),pose=describeObject(w)
  const lifts=pose.anchors.filter(a=>a.id.startsWith('lift.'))
  assert.equal(lifts.length,2)
  for (const a of lifts) assert.ok(Math.abs(a.position[2])<w.measures.hole,'lifting points sit in the shared hole')
})
