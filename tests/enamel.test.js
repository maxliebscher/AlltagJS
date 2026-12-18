import assert from 'node:assert/strict'
import test from 'node:test'
import { Box3 } from 'three'
import { planObject, describeObject, checkPlan, buildObject, createMaterials, kinds, familyOf, collectionOf } from 'alltagjs'
import { buildObject as market } from 'alltagjs/market'

const enamel=['enamelPot','saucepan','fryingPan','milkPot','colander','kettle','coffeePot','teaPot',
  'enamelBowl','washBasin','butterDish','lunchPail','ladle','measuringJug']
const moving={enamelPot:'lid',coffeePot:'lid',teaPot:'lid',butterDish:'lid',kettle:'bail',lunchPail:'bail'}
const apply=(f,[x,y,z])=>[0,1,2].map(i=>f.origin[i]+x*f.x[i]+y*f.y[i]+z*f.z[i])
const near=(a,b,e=1e-9)=>a.every((v,i)=>Math.abs(v-b[i])<e)
const find=(list,id)=>{const row=list.find(r=>r.id===id);assert.ok(row,'missing '+id);return row}

function bounds(object) {
  object.group.updateMatrixWorld(true)
  return new Box3().setFromObject(object.group,true)
}

test('the enamel collection registers fourteen market kinds with unit controls',()=>{
  for (const kind of enamel) {
    assert.ok(kinds.includes(kind),kind)
    assert.equal(familyOf(kind),'market')
    assert.equal(collectionOf(kind),'enamel')
    const plan=planObject(kind,{seed:1979})
    assert.deepEqual(checkPlan(JSON.parse(JSON.stringify(plan))),JSON.parse(JSON.stringify(plan)))
    for (const [key,value] of Object.entries(plan.state)) if (key!=='up') {
      assert.ok(value>=0&&value<=1,kind+'.'+key)
      assert.throws(()=>planObject(kind,{state:{[key]:1.2}}),RangeError)
    }
  }
  assert.deepEqual(Object.keys(planObject('kettle').state).sort(),['bail','up'])
  assert.throws(()=>planObject('saucepan',{state:{lid:1}}),TypeError)
  // No two items share an envelope: each reads as its own silhouette.
  const sizes=enamel.map(kind=>planObject(kind).size)
  for (let i=0;i<sizes.length;i++) for (let j=i+1;j<sizes.length;j++) {
    assert.ok(sizes[i].some((v,k)=>Math.abs(v-sizes[j][k])>.01),enamel[i]+' and '+enamel[j]+' share an envelope')
  }
})

test('every kind rests on real contacts with usable anchors, collision and clearance',()=>{
  for (const kind of enamel) {
    const pose=describeObject(planObject(kind))
    const ground=pose.contacts.filter(c=>c.active&&c.role==='ground')
    assert.ok(ground.length>=3,kind+' needs at least three supports')
    for (const c of ground) assert.ok(Math.abs(c.position[1])<1e-9,kind+'.'+c.id+' leaves the ground')
    assert.ok(pose.anchors.some(a=>a.role==='hand'),kind+' has a hand anchor')
    assert.ok(pose.anchors.some(a=>['fill','outlet','mount','cargo'].includes(a.role)),kind+' has a working anchor')
    assert.ok(pose.collision.length>0&&pose.spaces.length>0,kind)
    for (const row of [...pose.anchors,...pose.contacts,...pose.collision,...pose.spaces,...pose.surfaces]) {
      assert.ok(row.position.every(Number.isFinite),kind+'.'+row.id)
      if (row.direction) assert.ok(Math.abs(Math.hypot(...row.direction)-1)<1e-9,kind+'.'+row.id+' direction')
    }
    for (const box of pose.collision) assert.ok(box.size.every(v=>v>0),kind+'.'+box.id)
  }
})

test('near, mid and far meshes stand on the ground and keep one envelope',()=>{
  const materials=createMaterials({size:0})
  try {
    for (const kind of enamel) {
      const plan=planObject(kind),seen={}
      for (const lod of ['near','mid','far']) {
        const object=buildObject(plan,{lod,materials})
        try {
          const box=bounds(object)
          assert.ok(Math.abs(box.min.y)<=.001,`${kind}/${lod} ground ${box.min.y}`)
          const extent=[box.max.x-box.min.x,box.max.y-box.min.y,box.max.z-box.min.z]
          extent.forEach((v,i)=>assert.ok(Math.abs(v-plan.size[i])<.02,`${kind}/${lod} axis ${i}: ${v} vs ${plan.size[i]}`))
          seen[lod]={box,triangles:object.stats.triangles,parts:object.parts.map(p=>p.id)}
          const slots=new Set(object.group.children.map(m=>m.userData.slot))
          assert.ok(slots.has('enamel'),kind+' is enamelled')
          assert.ok(object.group.children.length<=8,kind+' batches')
        } finally { object.dispose() }
      }
      for (const lod of ['mid','far']) for (const k of ['min','max']) for (const a of ['x','y','z']) {
        assert.ok(Math.abs(seen[lod].box[k][a]-seen.near.box[k][a])<=.012,`${kind}/${lod} ${k}.${a}`)
      }
      assert.ok(seen.near.triangles>=seen.mid.triangles&&seen.mid.triangles>=seen.far.triangles,kind+' detail tiers')
      assert.ok(seen.near.parts.some(id=>id.includes('rim')||id.includes('edge')),kind+' has a rolled rim')
    }
  } finally { materials.dispose() }
})

test('lids and bails travel on their own rigs to realistic endpoints',()=>{
  const materials=createMaterials({size:0})
  try {
    for (const [kind,control] of Object.entries(moving)) {
      const object=market(planObject(kind),{materials})
      try {
        const rig=control==='lid'?'lid':'bail'
        assert.ok(object.group.children.some(m=>m.userData.rig===rig),kind+' draws the '+rig)
        const rest=bounds(object).clone(),anchors=object.anchors.filter(a=>a.rig===rig).map(a=>a.position)
        assert.ok(anchors.length>0,kind+' anchors follow '+rig)
        object.setState({[control]:1})
        const moved=object.anchors.filter(a=>a.rig===rig).map(a=>a.position)
        assert.ok(moved.some((p,i)=>!near(p,anchors[i],.01)),kind+' anchors move')
        assert.ok(bounds(object).min.y>=-.001,kind+' stays above ground at full travel')
        if (control==='lid') assert.ok(bounds(object).max.y>rest.max.y+.02,kind+' lid lifts')
        object.setState({[control]:0})
        assert.ok(near(object.anchors.filter(a=>a.rig===rig).map(a=>a.position).flat(),anchors.flat(),1e-12))
      } finally { object.dispose() }
    }
  } finally { materials.dispose() }
})

test('pivots stay on their axes and lids clear the rim',()=>{
  const kettle=planObject('kettle'),m=kettle.measures
  for (const bail of [0,.5,1]) {
    const pose=describeObject(kettle,{bail})
    for (const s of [-1,1]) assert.ok(near(apply(pose.rigs.bail,[s*m.earX,m.pivotY,0]),[s*m.earX,m.pivotY,0]))
    assert.ok(Math.abs(pose.bailAngle-m.bailTravel*bail)<1e-12)
  }
  const folded=describeObject(kettle,{bail:1}),grip=find(folded.anchors,'grip').position
  assert.ok(grip[2]<-.09&&grip[1]>m.height*.6,'kettle bail rests back on the shoulder, clear of the body')
  assert.equal(describeObject(kettle).carry,true)

  const pail=planObject('lunchPail'),p=pail.measures,down=describeObject(pail,{bail:1})
  const g=find(down.anchors,'grip').position
  assert.ok(g[1]>.02&&Math.abs(g[2])>p.radius*p.oval+.005,'folded bail hangs outside the oval body')

  const pot=planObject('coffeePot'),hinge=pot.measures.hinge
  const open=describeObject(pot,{lid:1})
  assert.ok(near(apply(open.rigs.lid,hinge),hinge),'lid turns about its pin')
  const knob=find(open.anchors,'knob').position
  assert.ok(knob[0]<hinge[0]+.03&&knob[1]>pot.measures.height+.04,'opened lid stands back over the handle')

  for (const kind of ['enamelPot','teaPot','butterDish']) {
    const shut=describeObject(planObject(kind)),lifted=describeObject(planObject(kind),{lid:1})
    assert.equal(shut.open,false)
    assert.equal(lifted.open,true)
    assert.ok(find(lifted.anchors,'knob').position[1]-find(shut.anchors,'knob').position[1]>.05,kind)
  }
})

test('pours, drains and hanging eyes sit where the hardware is',()=>{
  const sauce=describeObject(planObject('saucepan'))
  const lips=sauce.anchors.filter(a=>a.role==='outlet')
  assert.equal(lips.length,2)
  assert.ok(lips.every(a=>Math.abs(a.position[0])>.08&&Math.abs(a.direction[0])>.99),'two side pouring lips')
  const eye=find(sauce.anchors,'eye').position,handle=find(sauce.anchors,'handle').position
  assert.ok(eye[2]>handle[2]&&eye[1]>handle[1],'hanging hole at the end of the rising handle')

  const colander=planObject('colander'),drain=find(describeObject(colander).anchors,'drain')
  assert.ok(drain.direction[1]<-.99&&drain.position[1]>.01,'drain faces down above the stand ring')
  const materials=createMaterials({size:0})
  try {
    const nearC=buildObject(colander,{lod:'near',materials}),farC=buildObject(colander,{lod:'far',materials})
    try {
      assert.ok(nearC.parts.some(p=>p.id==='wall.punched'),'near colander wall is pierced')
      assert.ok(!farC.parts.some(p=>p.id==='wall.punched'),'far colander uses a plain shell')
    } finally { nearC.dispose(); farC.dispose() }
  } finally { materials.dispose() }

  for (const kind of ['kettle','coffeePot','teaPot']) {
    const plan=planObject(kind),spout=find(describeObject(plan).anchors,'spout')
    assert.ok(spout.position[1]>=plan.measures.height-.02,kind+' spout tip reaches the brim')
    assert.ok(spout.direction[0]>.8,kind+' pours forward along +X')
  }

  const jug=planObject('measuringJug'),pose=describeObject(jug),marks=pose.marks
  assert.equal(marks.length,4)
  for (let i=1;i<4;i++) assert.ok(marks[i]>marks[i-1],'graduations rise')
  assert.ok(marks[1]-marks[0]>marks[3]-marks[2],'flared wall narrows the spacing upwards')
  assert.ok(marks[3]<jug.measures.height-.015,'one litre sits below the brim')
  assert.ok(pose.anchors.filter(a=>a.role==='readout').every(a=>a.direction[2]>.99))
})

test('the ladle lies on its bowl and hook',()=>{
  const plan=planObject('ladle'),pose=describeObject(plan)
  assert.ok(pose.restAngle>.8&&pose.restAngle<1.3,'handle lies near the table')
  const bowl=find(pose.contacts,'bowl').position,hooks=pose.contacts.filter(c=>c.id.startsWith('hook.'))
  assert.ok(near(bowl,[0,0,0]))
  assert.equal(hooks.length,2)
  assert.ok(hooks.every(c=>c.position[2]>.2),'hook rests at the far end of the handle')
  const fill=find(pose.anchors,'bowl')
  assert.ok(fill.direction[1]>.3&&fill.direction[2]>.5,'bowl opening faces up and toward the user')
})
