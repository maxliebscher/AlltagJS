import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import { Box3 } from 'three'
import { planObject, describeObject, buildObject, createMaterials, kinds, familyOf, collectionOf } from 'alltagjs'

const cafe=['bistroChair','bentwoodChair','foldingArmchair','canvasDeckchair','rushChair','rockingChair','footStool',
  'childHighChair','foldingTrayStand','cafeTable','drinksTrolley','cigarAshtray','menuHolder','iceBucket']
const lods=['near','mid','far']
const materials=createMaterials({size:0})
const built=new Map()
function model(kind,lod='near') {
  const key=kind+'/'+lod
  if (!built.has(key)) built.set(key,buildObject(planObject(kind,{seed:1981}),{lod,materials}))
  return built.get(key)
}
after(()=>{for (const o of built.values()) o.dispose(); materials.dispose()})

const apply=(f,[x,y,z])=>[0,1,2].map(i=>f.origin[i]+x*f.x[i]+y*f.y[i]+z*f.z[i])
const lerp=(a,b,t)=>a+(b-a)*t
const near=(a,b,eps,msg)=>a.forEach((v,i)=>assert.ok(Math.abs(v-b[i])<eps,`${msg}: ${a} vs ${b}`))
function bounds(group,filter=()=>true) {
  group.updateMatrixWorld(true)
  const box=new Box3()
  for (const mesh of group.children) if (mesh.visible&&filter(mesh)) box.union(new Box3().setFromObject(mesh,true))
  return box
}
const grounded=(pose,msg)=>{
  const active=pose.contacts.filter(c=>c.active)
  assert.ok(active.length>0,msg+' has an active support')
  for (const c of active) assert.ok(Math.abs(c.position[1])<1e-6,`${msg} ${c.id} y=${c.position[1]}`)
}

test('the cafe collection registers fourteen market kinds',()=>{
  for (const kind of cafe) {
    assert.ok(kinds.includes(kind),kind)
    assert.equal(familyOf(kind),'market')
    assert.equal(collectionOf(kind),'cafe')
  }
})

test('every cafe kind rests on y=0 with matching extents and falling triangle counts per LOD',()=>{
  for (const kind of cafe) {
    let first,last=Infinity
    for (const lod of lods) {
      const o=model(kind,lod),box=bounds(o.group)
      assert.ok(Math.abs(box.min.y)<=.001,`${kind}/${lod} ground ${box.min.y}`)
      assert.ok(box.max.y<=o.plan.size[1]+.02,`${kind}/${lod} height ${box.max.y}`)
      first??=box
      for (const k of ['x','y','z']) {
        assert.ok(Math.abs(box.min[k]-first.min[k])<.012&&Math.abs(box.max[k]-first.max[k])<.012,`${kind}/${lod} ${k} extent`)
      }
      assert.ok(o.stats.triangles<=last,`${kind}/${lod} triangles`)
      last=o.stats.triangles
      assert.equal(new Set(o.parts.map(p=>p.id)).size,o.parts.length,kind+' part ids')
    }
  }
})

test('poses carry supports, usable anchors, collision and operating space',()=>{
  const roles=new Set(['hand','cargo','seat','support','fill'])
  for (const kind of cafe) {
    const pose=model(kind).pose
    grounded(pose,kind)
    assert.ok(pose.anchors.some(a=>roles.has(a.role)),kind+' usable anchor')
    assert.ok(pose.collision.length>0&&pose.spaces.length>0,kind+' collision and space')
  }
})

test('moving parts never pass below the floor over their full travel',()=>{
  for (const kind of cafe) {
    const o=model(kind,'mid'),controls=Object.keys(o.plan.state).filter(k=>k!=='up')
    for (const t of [0,.5,1]) {
      o.setState(Object.fromEntries(controls.map(k=>[k,t])))
      assert.ok(bounds(o.group).min.y>=-.001,`${kind} at ${t}`)
      grounded(o.pose,kind+' at '+t)
    }
    o.setState(planObject(kind).state)
  }
})

test('static chairs stand on four feet with their own seat construction',()=>{
  for (const [kind,part] of [['bistroChair','seat.weave.warp.0'],['bentwoodChair','seat.cane'],['rushChair','rush.0.0']]) {
    const o=model(kind),pose=o.pose
    assert.equal(pose.contacts.length,4,kind)
    assert.ok(o.parts.some(p=>p.id===part),kind+' '+part)
    const sit=pose.anchors.find(a=>a.id==='sit')
    assert.ok(Math.abs(sit.position[1]-o.plan.measures.seatHeight)<.03,kind+' seat height')
  }
  // Cane openings are real holes close up and a plain sheet far away.
  const count=lod=>model('bentwoodChair',lod).parts.find(p=>p.id==='seat.cane').count
  assert.ok(count('near')>count('far')*10)
  // The rush courses rise toward the middle of the seat.
  const rush=model('rushChair').parts
  assert.ok(rush.find(p=>p.id==='rush.10.0').max[1]>rush.find(p=>p.id==='rush.0.0').max[1]+.008)
})

test('director armchair braces stay pinned to rails and lugs while folding',()=>{
  const plan=planObject('foldingArmchair'),m=plan.measures
  const p0=m.openHalf-m.railInset,L=Math.hypot(2*p0,m.seatHeight-m.braceLow)
  let width=Infinity,rail=0
  for (const f of [0,.5,1]) {
    const pose=describeObject(plan,{fold:f}),r=pose.rigs
    const W=lerp(m.openHalf,m.closedHalf,f),p=W-m.railInset
    const left=apply(r['rail.-1'],[0,0,0]),right=apply(r['rail.1'],[0,0,0])
    near(apply(r['brace.front.a'],[-L/2,0,0]).slice(0,2),left.slice(0,2),1e-9,'brace top on left rail')
    near(apply(r['brace.front.b'],[L/2,0,0]).slice(0,2),right.slice(0,2),1e-9,'brace top on right rail')
    near(apply(r['brace.back.a'],[L/2,0,0]).slice(0,2),apply(r['side.1'],[-m.railInset,m.braceLow,0]).slice(0,2),1e-9,'lower pin')
    assert.ok(Math.abs(left[0]+p)<1e-9)
    near(apply(r['seat.-1'],[p0,0,0]),apply(r['seat.1'],[-p0,0,0]),1e-9,'seat canvas halves meet')
    near(apply(r['back.-1'],[m.openHalf,.73,0]),apply(r['back.1'],[-m.openHalf,.73,0]),1e-9,'back canvas halves meet')
    assert.ok(pose.width<width&&pose.seatRail>rail)
    width=pose.width;rail=pose.seatRail
    assert.equal(pose.anchors.some(a=>a.id==='sit'),f===0)
    grounded(pose,'armchair '+f)
  }
  assert.ok(rail<m.armHeight,'lifted rails stay below the arms')
})

test('deckchair frames share the pivot, the strut peg sits in its notch and the sling stays closed',()=>{
  const plan=planObject('canvasDeckchair'),m=plan.measures
  let head=Infinity
  for (const t of [0,.5,1]) {
    const pose=describeObject(plan,{recline:t}),r=pose.rigs
    near(apply(r.legs,[0,m.pivotG,0]),apply(r.back,[0,m.pivotH,0]),1e-9,'common pivot')
    near(apply(r.rest,[0,0,0]),apply(r.legs,[0,m.restHinge,0]),1e-9,'strut hinge on the leg frame')
    near(apply(r.rest,[0,m.strut,0]),apply(r.back,[0,m.pivotH+lerp(m.notch[0],m.notch[1],t),-m.rackOffset]),1e-6,'peg in notch')
    near(apply(r.slingSeat,[0,m.sling[0],0]),apply(r.slingBack,[0,m.sling[1],0]),1e-9,'sling crease')
    assert.ok(pose.crease[1]>.25,'the sling clears the floor and the pivot')
    const y=apply(r.back,[0,m.headAt,0])[1]
    assert.ok(y<head,'reclining lowers the head bar')
    head=y
    grounded(pose,'deckchair '+t)
  }
})

test('the rocker rolls on its arc without slipping',()=>{
  const plan=planObject('rockingChair'),m=plan.measures
  for (const rock of [0,.5,1]) {
    const pose=describeObject(plan,{rock}),theta=(.5-rock)*2*m.rockLimit
    assert.ok(Math.abs(pose.rockAngle-theta)<1e-12)
    for (const c of pose.contacts) {
      assert.ok(Math.abs(c.position[1])<1e-9)
      assert.ok(Math.abs(c.position[2]-m.arcRadius*theta)<1e-9,'contact advances by R theta')
    }
  }
  const o=model('rockingChair','near')
  for (const rock of [0,1]) {
    o.setState({rock})
    const box=bounds(o.group)
    assert.ok(box.min.y>-.0005&&box.min.y<.002,'runner bottom touches the floor at '+rock)
  }
  o.setState({rock:.5})
})

test('footrest prop rides in its guide rail and holds the top',()=>{
  const plan=planObject('footStool'),m=plan.measures
  let rear=0
  for (const tilt of [0,.25,.5,.75,1]) {
    const pose=describeObject(plan,{tilt}),r=pose.rigs
    const foot=apply(r.prop,[0,m.prop,0])
    assert.ok(Math.abs(foot[1]-m.railY)<1e-9,'prop foot on the rail')
    assert.ok(Math.abs(foot[2])<m.legTop[1]-.02,'prop foot inside the guide')
    near(apply(r.prop,[0,0,0]),apply(r.top,[0,m.pivot[0]-.01,m.pivot[1]-m.propAt]),1e-9,'prop hinge under the top')
    const y=apply(r.top,[0,m.pivot[0]+m.board,-m.top[1]/2])[1]
    assert.ok(y>=rear-1e-12)
    rear=y
  }
  assert.ok(rear>m.pivot[0]+.09,'full tilt raises the rear edge')
})

test('high chair tray parks behind the backrest above the arms',()=>{
  const o=model('childHighChair'),m=o.plan.measures
  assert.ok(o.surfaces.some(s=>s.id==='tray'))
  const pivot=o.anchors.find(a=>a.id==='trayPivot.1').position
  o.setState({tray:1})
  const tray=o.anchors.find(a=>a.id==='tray')
  assert.ok(tray.position[1]>m.backTop&&tray.position[2]<0,'tray edge over and behind the back')
  near(o.anchors.find(a=>a.id==='trayPivot.1').position,pivot,1e-12,'pivot stays put')
  assert.ok(!o.surfaces.some(s=>s.id==='tray'))
  const board=bounds(o.group,mesh=>mesh.userData.rig==='tray'&&mesh.userData.slot==='wood')
  assert.ok(board.min.y>m.armHeight+.1,'the raised tray clears the armrests')
  o.setState({tray:0})
})

test('tray stand straps meet between the rails at every fold',()=>{
  const plan=planObject('foldingTrayStand'),m=plan.measures,c=m.half*Math.sin(m.openAngle)
  for (const fold of [0,.5,1]) {
    const pose=describeObject(plan,{fold}),r=pose.rigs
    near(apply(r['strap.rear'],[0,0,0]),apply(r.outer,[0,m.half,0]),1e-9,'rear strap on the outer rail')
    near(apply(r['strap.front'],[0,0,0]),apply(r.inner,[0,m.half,0]),1e-9,'front strap on the inner rail')
    const a=apply(r['strap.rear'],[0,0,c]),b=apply(r['strap.front'],[0,0,-c])
    near(a,b,1e-9,'strap halves meet')
    if (fold===0) assert.ok(Math.abs(a[1]-apply(r.outer,[0,m.half,0])[1])<1e-9,'taut when open')
    grounded(pose,'tray stand '+fold)
  }
})

test('the tip-up stone top stands clear of the column',()=>{
  const o=model('cafeTable'),m=o.plan.measures
  const level=bounds(o.group,mesh=>mesh.userData.rig==='top'&&mesh.userData.slot==='enamel')
  assert.ok(Math.abs(level.max.y-m.height)<.001)
  o.setState({tilt:1})
  assert.ok(Math.abs(o.pose.rigs.top.y[1])<1e-9&&o.pose.rigs.top.y[2]>.999,'top stands upright')
  const up=bounds(o.group,mesh=>mesh.userData.rig==='top'&&mesh.userData.slot==='enamel')
  assert.ok(up.min.z>.05,'slab in front of the lugs and column')
  assert.ok(up.min.y>.35,'slab clears the feet')
  assert.ok(!o.surfaces.some(s=>s.id==='tabletop'))
  o.setState({tilt:0})
})

test('lifting the trolley handle pivots the body on the wheel axle',()=>{
  const plan=planObject('drinksTrolley'),m=plan.measures
  const rest=describeObject(plan,{tilt:0}),lifted=describeObject(plan,{tilt:1})
  for (const s of [-1,1]) {
    assert.ok(rest.contacts.find(c=>c.id==='leg.'+s).active)
    const leg=lifted.contacts.find(c=>c.id==='leg.'+s)
    assert.ok(!leg.active&&leg.position[1]>.05,'glides leave the floor')
    const wheel=lifted.contacts.find(c=>c.id==='wheel.'+s)
    assert.ok(wheel.active&&Math.abs(wheel.position[1])<1e-12)
  }
  near(apply(lifted.rigs.body,[0,m.axle[0],m.axle[1]]),[0,m.axle[0],m.axle[1]],1e-12,'axle is the pivot')
  const h=a=>a.anchors.find(x=>x.id==='handle').position[1]
  assert.ok(h(lifted)>h(rest)+.07)
})

test('ashtray fingers ride on the flaps and the flaps open inside the bowl',()=>{
  const plan=planObject('cigarAshtray'),m=plan.measures,y0=m.flapY+m.flapThick/2
  let angle=-1
  for (const press of [0,.5,1]) {
    const pose=describeObject(plan,{press}),r=pose.rigs
    assert.ok(pose.flapAngle>angle&&(press>0||Math.abs(pose.flapAngle)<1e-12))
    angle=pose.flapAngle
    for (const s of [-1,1]) {
      const flap=r['flap.'+s],a=apply(flap,[s*m.hingeX,y0,0]),pad=apply(r.plunger,[s*m.collar,y0,0])
      const surface=a[1]+(pad[0]-a[0])/flap.x[0]*flap.x[1]
      assert.ok(pad[1]-surface>=-1e-9&&pad[1]-surface<.002,'pad rests on the flap')
      const tip=apply(flap,[s*.0625,m.flapY,0])
      assert.ok(Math.abs(tip[0])<.078&&tip[1]>.012,'flap edge stays inside the bowl cavity')
    }
  }
  const open=describeObject(plan,{press:1})
  assert.ok(apply(open.rigs['flap.1'],[.0625,m.flapY,0])[1]<m.flapY-.035,'the flap tips its ash')
})

test('menu leaves swing on the pin and stand on their glides',()=>{
  const plan=planObject('menuHolder'),m=plan.measures
  const closed=describeObject(plan,{open:0}),open=describeObject(plan,{open:1})
  const x=(p,leaf)=>p.contacts.find(c=>c.id==='glide.'+leaf).position
  near(x(closed,'a'),[m.leafGap,0,m.leaf[0]],1e-12,'closed leaf a')
  near(x(closed,'b'),[-m.leafGap,0,m.leaf[0]],1e-12,'closed leaf b')
  const za=open.rigs['leaf.a'].z,zb=open.rigs['leaf.b'].z
  assert.ok(Math.abs(Math.acos(za[0]*zb[0]+za[2]*zb[2])-2*m.spread)<1e-9,'opening angle')
  grounded(open,'menu')
})

test('cooler bucket seats on its ring and the drop handles swing outward',()=>{
  const plan=planObject('iceBucket'),m=plan.measures,[rb,rt,h]=m.bucket
  const seat=m.bucketBase+h*(m.ringRadius-.0035-rb)/(rt-rb)
  assert.ok(Math.abs(seat-(m.ringY+.0035))<.001,'tapered wall meets the ring')
  const hang=describeObject(plan,{grip:0}),lift=describeObject(plan,{grip:1})
  for (const s of [-1,1]) {
    const a=hang.anchors.find(x=>x.id==='handle.'+s).position,b=lift.anchors.find(x=>x.id==='handle.'+s).position
    assert.ok(Math.abs(a[1]-(m.bucketBase+m.lug[0]-.044))<1e-9)
    assert.ok(Math.abs(b[1]-(m.bucketBase+m.lug[0]))<1e-9&&s*b[0]>m.lug[1]+.04,'raised handle points outward')
  }
})
