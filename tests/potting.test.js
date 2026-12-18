import test from 'node:test'
import assert from 'node:assert/strict'
import { Box3 } from 'three'
import { planObject, describeObject, buildObject, createMaterials, kinds, familyOf, collectionOf } from 'alltagjs'

const potting=['terracottaPot','seedPan','strawberryPot','orchidPot','hangingBowl','windowBox','plantSaucer',
  'pressedFibrePot','pottingTray','gardenCloche','caneTeepee','seedSower','transplantBoard','rootTrainer']
const moving={windowBox:['liner'],gardenCloche:['lift'],seedSower:['turn','lid'],rootTrainer:['open']}
const usable=new Set(['hand','mount','cargo','fill','operate','suspend','socket'])
const near=(a,b,eps,msg)=>assert.ok(Math.abs(a-b)<=eps,(msg?msg+': ':'')+a+' differs from '+b)
const byId=(rows,id)=>{
  const row=rows.find(r=>r.id===id)
  assert.ok(row,'missing '+id)
  return row
}
function bounds(group) {
  group.updateMatrixWorld()
  const box=new Box3()
  for (const mesh of group.children) if (mesh.visible) box.expandByObject(mesh,true)
  return [...box.min.toArray(),...box.max.toArray()]
}
// Axis aligned union of collision boxes and operating spaces in object space.
function envelope(pose) {
  const out=[Infinity,Infinity,Infinity,-Infinity,-Infinity,-Infinity]
  for (const {position:p,size:s} of [...pose.collision,...pose.spaces]) for (let i=0;i<3;i++) {
    out[i]=Math.min(out[i],p[i]-s[i]/2)
    out[i+3]=Math.max(out[i+3],p[i]+s[i]/2)
  }
  return out
}
const inside=(box,env,eps)=>box.every((v,i)=>i<3?v>=env[i]-eps:v<=env[i]+eps)
const limits=kind=>[0,1].map(t=>Object.fromEntries((moving[kind]??[]).map(k=>[k,t])))

test('potting kinds register as one garden collection with bounded controls',()=>{
  for (const kind of potting) {
    assert.ok(kinds.includes(kind),kind)
    assert.equal(familyOf(kind),'garden')
    assert.equal(collectionOf(kind),'potting')
    const plan=planObject(kind,{seed:1979})
    assert.deepEqual(Object.keys(plan.state).filter(k=>k!=='up').sort(),[...(moving[kind]??[])].sort(),kind)
    for (const k of moving[kind]??[]) {
      assert.equal(plan.state[k],0)
      assert.throws(()=>describeObject(plan,{[k]:1.2}),RangeError)
    }
    assert.ok(plan.size.every(v=>v>0&&v<1.2),kind)
  }
})

test('every potting pose stands on real supports with usable anchors, collision and space',()=>{
  for (const kind of potting) {
    const plan=planObject(kind,{seed:1979}),rest=describeObject(plan)
    for (const patch of limits(kind)) {
      const pose=describeObject(plan,patch)
      const rows=[...pose.anchors,...pose.contacts,...pose.collision,...pose.spaces]
      assert.ok(rows.every(r=>r.position.every(Number.isFinite)),kind)
      const ground=pose.contacts.filter(c=>c.active&&c.role==='ground')
      if (kind==='gardenCloche'&&patch.lift>0) {
        // The whole bell is lifted off the bed: nothing touches, and its idle
        // feet ride up with it by exactly the lift travel.
        assert.equal(pose.contacts.filter(c=>c.active).length,0,kind+' lifted has no active contact')
        assert.equal(pose.contacts.length,rest.contacts.length)
        for (const c of pose.contacts) {
          const r=byId(rest.contacts,c.id).position
          near(c.position[1]-r[1],patch.lift*plan.measures.travel,1e-9,kind+' '+c.id+' rise')
          near(c.position[0],r[0],1e-9)
          near(c.position[2],r[2],1e-9)
        }
      } else {
        assert.ok(ground.length>=1,kind+' needs a ground contact')
        assert.ok(rest.contacts.some(c=>c.active&&c.role==='ground'),kind+' rests on the ground')
      }
      for (const c of ground) near(c.position[1],0,1e-9,kind+' contact '+c.id)
      assert.ok(pose.anchors.some(a=>usable.has(a.role)),kind+' needs a usable anchor')
      for (const a of pose.anchors) {
        near(Math.hypot(...a.direction),1,1e-9,kind+' '+a.id)
        near(a.direction.reduce((s,v,i)=>s+v*a.up[i],0),0,1e-9,kind+' '+a.id+' frame')
      }
      assert.ok(pose.collision.length>0&&pose.spaces.length>0,kind)
      assert.ok(pose.collision.every(b=>b.size.every(v=>v>0)),kind)
      for (const row of rows) assert.ok(row.rig in pose.rigs,kind+' '+row.id+' uses rig '+row.rig)
    }
    // Static ware carries no pretend joints.
    if (!moving[kind]) assert.deepEqual(Object.keys(describeObject(plan).rigs),['fixed'],kind)
  }
})

test('potting objects build at three levels on the ground with matching bounds and joints',()=>{
  const materials=createMaterials({size:0})
  for (const kind of potting) {
    const plan=planObject(kind,{seed:1979}),pose=describeObject(plan)
    let first,triangles=Infinity
    for (const lod of ['near','mid','far']) {
      const o=buildObject(plan,{lod,materials})
      const box=bounds(o.group)
      assert.ok(box.every(Number.isFinite),kind+' '+lod)
      near(box[1],0,.001,kind+' '+lod+' ground')
      if (first) box.forEach((v,i)=>near(v,first[i],.012,kind+' '+lod+' extent '+i))
      first??=box
      assert.ok(o.stats.triangles<=triangles,kind+' '+lod+' triangles')
      triangles=o.stats.triangles
      assert.equal(new Set(o.parts.map(p=>p.id)).size,o.parts.length,kind+' part ids')
      const rigs=new Set(o.parts.map(p=>p.rig))
      for (const rig of rigs) assert.ok(rig in pose.rigs,kind+' geometry rig '+rig+' has no pose')
      for (const rig of Object.keys(pose.rigs)) if (rig!=='fixed') assert.ok(rigs.has(rig),kind+' pose rig '+rig+' moves nothing')
      if (lod==='near') {
        for (let i=0;i<3;i++) {
          const actual=box[i+3]-box[i]
          assert.ok(Math.abs(actual-plan.size[i])<=.1*plan.size[i]+.006,kind+' nominal size '+i+' '+actual)
        }
        for (const patch of limits(kind)) {
          o.setState(patch)
          assert.ok(inside(bounds(o.group),envelope(describeObject(plan,patch)),.015),kind+' collision cover '+JSON.stringify(patch))
        }
      }
      o.dispose()
    }
  }
  materials.dispose()
})

test('clay ware has drains, nesting pitches and distinct sowing shapes',()=>{
  const pot=planObject('terracottaPot'),pm=pot.measures,pp=describeObject(pot)
  assert.ok(pm.stackPitch<pm.height/2&&pm.wall<pm.drain*2)
  near(byId(pp.anchors,'drain').direction[1],-1,1e-9)
  const potParts=buildObject(pot,{lod:'near'}).parts
  assert.ok(potParts.some(p=>p.id==='crock'),'crock shard over the drain')
  const pan=planObject('seedPan'),sm=pan.measures,drains=describeObject(pan).anchors.filter(a=>a.role==='outlet')
  assert.equal(drains.length,5)
  for (const d of drains) assert.ok(Math.hypot(d.position[0],d.position[2])<=sm.holeRadius+1e-9)
  assert.ok(2*sm.radius>3*sm.height,'a seed pan is wide and shallow')
  const tray=planObject('pottingTray').measures
  assert.ok(tray.back>2*tray.front&&tray.width>2*tray.back,'a potting tray is low fronted and open')
  const trainer=planObject('rootTrainer').measures
  assert.ok(trainer.cell[1]>3*trainer.cell[0],'root trainer cells are deep and narrow')
  const saucer=planObject('plantSaucer').measures
  assert.ok(saucer.stackPitch<saucer.height&&saucer.seat<saucer.radius)
  const fibre=planObject('pressedFibrePot').measures
  assert.ok(fibre.top>fibre.bottom&&fibre.stackPitch<fibre.height,'fibre pots taper and nest')
})

test('strawberry jar pockets face outward around the jar',()=>{
  const plan=planObject('strawberryPot'),pose=describeObject(plan)
  const pockets=pose.anchors.filter(a=>a.id.startsWith('pocket.'))
  assert.equal(pockets.length,9)
  for (const p of pockets) {
    near(p.direction[1],0,1e-9)
    const r=Math.hypot(p.position[0],p.position[2])
    assert.ok(r>plan.measures.neck&&r<plan.size[0]/2+.01,p.id)
    assert.ok(p.direction[0]*p.position[0]+p.direction[2]*p.position[2]>0,p.id+' faces out')
  }
  const parts=buildObject(plan,{lod:'mid'}).parts
  assert.equal(parts.filter(p=>/^pocket\.\d+$/.test(p.id)).length,9)
})

test('the sitting hanging basket keeps its chains slack inside the rim',()=>{
  const plan=planObject('hangingBowl'),m=plan.measures,pose=describeObject(plan)
  assert.ok(pose.chainLength>m.radius,'chains reach the centre')
  near(byId(pose.anchors,'hang').position[1],pose.hangHeight,1e-9)
  assert.ok(pose.hangHeight>m.rimY+.1)
  assert.equal(pose.anchors.filter(a=>a.role==='mount').length,3)
  for (const lod of ['near','far']) {
    const chains=buildObject(plan,{lod}).parts.filter(p=>p.id.startsWith('chain.'))
    assert.ok(chains.length>=3,lod)
    for (const c of chains) {
      assert.ok(c.max[1]<=m.rimY+.012,c.id+' lies below the rim')
      for (const i of [0,2]) assert.ok(Math.abs(c.min[i])<=m.radius+.012&&Math.abs(c.max[i])<=m.radius+.012,c.id)
    }
  }
})

test('window box liner lifts straight out on its own rig',()=>{
  const plan=planObject('windowBox'),m=plan.measures
  const low=describeObject(plan),high=describeObject(plan,{liner:1})
  for (const id of ['grip.-1','grip.1','drain.0','fill']) {
    const a=byId(low.anchors,id).position,b=byId(high.anchors,id).position
    near(b[1]-a[1],m.lift,1e-9,id)
    near(b[0],a[0],1e-9)
    near(b[2],a[2],1e-9)
  }
  assert.deepEqual(byId(high.anchors,'hook.1').position,byId(low.anchors,'hook.1').position)
  near(high.linerHeight,m.lift,1e-9)
  const o=buildObject(plan,{lod:'mid'})
  const liner=o.group.children.filter(mesh=>mesh.userData.rig==='liner')
  assert.ok(liner.length>0)
  o.setState({liner:1})
  for (const mesh of liner) near(mesh.matrix.elements[13],m.lift,1e-9)
  o.dispose()
})

test('cloche lifts off its rim contacts by the knob',()=>{
  const plan=planObject('gardenCloche'),m=plan.measures
  const rest=describeObject(plan),up=describeObject(plan,{lift:1})
  const rim=p=>p.contacts.filter(c=>c.rig==='bell')
  assert.ok(rim(rest).length>=3&&rim(rest).every(c=>c.active))
  assert.ok(rim(up).every(c=>!c.active))
  near(byId(up.anchors,'knob').position[1]-byId(rest.anchors,'knob').position[1],m.travel,1e-9)
  near(up.clearance,m.travel,1e-9)
  assert.ok(byId(rest.anchors,'knob').position[1]<m.height)
})

test('cane wigwam is a loose five cane support resting on its tips',()=>{
  const plan=planObject('caneTeepee'),m=plan.measures,pose=describeObject(plan)
  const tips=pose.contacts.filter(c=>c.id.startsWith('tip.'))
  assert.equal(tips.length,m.canes)
  for (const t of tips) near(Math.hypot(t.position[0],t.position[2]),m.baseRadius,.002,t.id)
  near(byId(pose.anchors,'lash').position[1],m.gorge,1e-9)
  assert.equal(pose.anchors.filter(a=>a.role==='socket').length,m.canes)
  assert.ok(pose.anchors.filter(a=>a.role==='socket').every(a=>a.direction[1]<-.9),'tips push down into the pot')
  const parts=buildObject(plan,{lod:'mid'}).parts
  const top=Math.max(...parts.filter(p=>p.id.startsWith('cane.')).map(p=>p.max[1]))
  assert.ok(top>m.gorge&&top<=plan.size[1]+.003)
})

test('seed drill wheel drives the roller through the belt and the lid hinges back',()=>{
  const plan=planObject('seedSower'),m=plan.measures
  const rest=describeObject(plan),half=describeObject(plan,{turn:.5})
  const ratio=m.pulleys[0]/m.pulleys[1]
  near(half.rollerAngle,half.wheelAngle*ratio,1e-9)
  near(half.travel,.5*2*Math.PI*m.wheelRadius,1e-9)
  near(m.axle[1],m.wheelRadius,1e-9,'wheel sits on the ground')
  near(byId(rest.contacts,'tyre').position[2],m.axle[2],1e-9)
  for (const k of [-1,1]) {
    const g=byId(rest.anchors,'grip.'+k).position
    assert.ok(g[1]>.7&&g[2]>.4&&k*g[0]>0,'grip '+k+' is behind and above for the operator')
  }
  const open=describeObject(plan,{lid:1}),a=byId(rest.anchors,'lid').position,b=byId(open.anchors,'lid').position
  assert.ok(b[1]>a[1]+.08&&b[2]<m.hinge[2],'lid flips up and back over its hinge')
  const o=buildObject(plan,{lod:'near'})
  const wheel=o.group.children.filter(mesh=>mesh.userData.rig==='wheel')
  const roller=o.group.children.filter(mesh=>mesh.userData.rig==='roller')
  const fixed=o.group.children.filter(mesh=>mesh.userData.rig==='fixed')
  assert.ok(wheel.length&&roller.length&&fixed.length)
  const pose=o.setState({turn:.25})
  for (const mesh of wheel) near(mesh.matrix.elements[5],Math.cos(pose.wheelAngle),1e-9)
  for (const mesh of roller) near(mesh.matrix.elements[5],Math.cos(pose.rollerAngle),1e-9)
  for (const mesh of fixed) near(mesh.matrix.elements[5],1,1e-12)
  assert.ok(bounds(o.group)[1]>-.003,'cleats roll over the ground')
  o.dispose()
})

test('root trainer front leaf swings forward and down on its bottom hinge',()=>{
  const plan=planObject('rootTrainer'),m=plan.measures
  const rest=describeObject(plan),open=describeObject(plan,{open:1})
  const a=byId(rest.anchors,'leaf').position,b=byId(open.anchors,'leaf').position
  assert.ok(b[2]>a[2]+.08&&b[1]<a[1]-.06)
  const radius=p=>Math.hypot(p[1]-m.hinge[1],p[2]-m.hinge[2])
  near(radius(a),radius(b),1e-9,'leaf turns about the hinge')
  near(open.leafAngle,m.openAngle,1e-9)
  assert.equal(rest.anchors.filter(x=>x.role==='cargo').length,m.cells[0]*m.cells[1])
  const cells=rest.anchors.filter(x=>x.role==='cargo')
  assert.deepEqual(cells.map(c=>c.position),open.anchors.filter(x=>x.role==='cargo').map(c=>c.position),'other cells stay put')
})

test('dibbing board pegs reach the ground on the tray pitch',()=>{
  const plan=planObject('transplantBoard'),m=plan.measures,pose=describeObject(plan)
  const holes=pose.anchors.filter(a=>a.id.startsWith('hole.'))
  assert.equal(holes.length,m.grid[0]*m.grid[1])
  for (const h of holes) near(h.position[1],0,1e-9)
  const xs=[...new Set(holes.map(h=>h.position[0].toFixed(4)))].map(Number).sort((a,b)=>a-b)
  for (let i=1;i<xs.length;i++) near(xs[i]-xs[i-1],m.pitch,1e-6)
  const parts=buildObject(plan,{lod:'far'}).parts.filter(p=>p.id.startsWith('peg.'))
  assert.equal(parts.length,m.grid[0]*m.grid[1])
  for (const p of parts) near(p.min[1],0,.001,p.id)
})
