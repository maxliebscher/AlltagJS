import test from 'node:test'
import assert from 'node:assert/strict'
import { Box3, Vector3 } from 'three'
import { planObject, describeObject, checkPlan, buildObject, createMaterials, kinds, familyOf } from 'alltagjs'
import { buildObject as garden } from 'alltagjs/garden'

const hammers=['clawHammer','engineersHammer','woodenMallet','clubHammer','tackHammer','ballPeenHammer']
const levers=['pincers','combinationPliers','sideCutters','needlePliers']
const movers=[...levers,'adjustableSpanner','pipeWrench','handVice']
const kit=[...hammers,...movers]
const strokes=[0,.25,.5,.75,1]
const slots=new Set(['wood','zinc','steel','paint','rubber'])
const tau=Math.PI*2

const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2]
const sub=(a,b)=>a.map((v,i)=>v-b[i])
const times=(a,k)=>a.map(v=>v*k)
const cross=([x,y,z],[a,b,c])=>[y*c-z*b,z*a-x*c,x*b-y*a]
const norm=a=>Math.hypot(...a)
const angle=(a,b)=>Math.atan2(norm(cross(a,b)),dot(a,b))
const close=(a,b,eps=1e-9,note='')=>assert.ok(Math.abs(a-b)<=eps,note+' '+a+' differs from '+b)
const same=(a,b,eps=1e-9,note='')=>a.forEach((v,i)=>close(v,b[i],eps,note))
// Published rig frames hold the columns x, y, z and an origin in survey metres.
const spot=(f,p)=>[0,1,2].map(i=>f.origin[i]+p[0]*f.x[i]+p[1]*f.y[i]+p[2]*f.z[i])
const local=(f,p)=>{
  const d=sub(p,f.origin)
  return [dot(d,f.x),dot(d,f.y),dot(d,f.z)]
}

// Build one tool, hand it to the study and release it again.
function study(kind,run,lod='near',options={}) {
  const materials=createMaterials({size:0}),plan=planObject(kind,options)
  const model=buildObject(plan,{lod,materials})
  try { return run(model,plan,plan.measures) }
  finally {
    model.dispose()
    materials.dispose()
  }
}
function bounds(model) {
  model.group.updateMatrixWorld(true)
  return new Box3().setFromObject(model.group,true)
}
function part(model,id) {
  const found=model.parts.find(p=>p.id===id)
  assert.ok(found,model.plan.kind+' lacks the part '+id)
  return found
}
// Vertices of one named part in the coordinates of its rig.
function rows(model,id) {
  const p=part(model,id),geo=model.group.getObjectByName(p.rig+'/'+p.slot).geometry
  const position=geo.attributes.position,mask=geo.attributes.wear
  return Array.from(new Set(geo.index.array.slice(p.first,p.first+p.count)),i=>
    ({x:position.getX(i),y:position.getY(i),z:position.getZ(i),wear:mask.getX(i),dirt:mask.getY(i)}))
}
// Every vertex and triangle of the posed model in survey coordinates.
function survey(model) {
  const points=[],faces=[]
  for (const mesh of model.group.children) {
    const frame=model.pose.rigs[mesh.userData.rig],p=mesh.geometry.attributes.position,index=mesh.geometry.index.array
    const at=Array.from({length:p.count},(_,i)=>spot(frame,[p.getX(i),p.getY(i),p.getZ(i)]))
    for (const vertex of at) points.push(vertex)
    for (let i=0;i<index.length;i+=3) faces.push([at[index[i]],at[index[i+1]],at[index[i+2]]])
  }
  return {points,faces}
}
// Lowest surface height over one plan position, Infinity beside the tool.
function under(faces,x,z) {
  let low=Infinity
  for (const [a,b,c] of faces) {
    const d=(b[2]-c[2])*(a[0]-c[0])+(c[0]-b[0])*(a[2]-c[2])
    if (Math.abs(d)<1e-14) continue
    const u=((b[2]-c[2])*(x-c[0])+(c[0]-b[0])*(z-c[2]))/d,v=((c[2]-a[2])*(x-c[0])+(a[0]-c[0])*(z-c[2]))/d,w=1-u-v
    if (u>=-1e-6&&v>=-1e-6&&w>=-1e-6) low=Math.min(low,u*a[1]+v*b[1]+w*c[1])
  }
  return low
}
// A contact may lie on an outer corner, so the mesh is also probed around it.
const probes=[-.002,0,.002].flatMap(x=>[-.002,0,.002].map(z=>[x,z]))
// Collision and clearance rows are boxes along the direction and up of their rig.
function within(row,p,slack=0) {
  const d=sub(p,row.position),axes=[cross(row.up,row.direction),row.up,row.direction]
  return axes.every((axis,i)=>Math.abs(dot(d,axis))<=row.size[i]/2+slack)
}

test('the repair kit is catalogued as thirteen garden kinds with bounded controls',()=>{
  assert.equal(new Set(kit).size,13)
  for (const kind of kit) {
    assert.ok(kinds.includes(kind),kind+' is registered')
    assert.equal(familyOf(kind),'garden')
    const plan=planObject(kind,{seed:7})
    assert.equal(plan.family,'garden')
    assert.ok(plan.size.every(v=>v>0&&v<.4),kind+' is a hand tool')
    assert.deepEqual(checkPlan(JSON.parse(JSON.stringify(plan))),plan)
    for (const [key,value] of Object.entries(plan.measures)) {
      const list=Array.isArray(value)?value:[value,value]
      assert.ok(list.length>=2&&list.length<=3&&list.every(Number.isFinite),kind+' measure '+key)
    }
    assert.deepEqual(Object.keys(plan.state).filter(key=>key!=='up'),movers.includes(kind)?['open']:[],kind+' controls')
    if (movers.includes(kind)) {
      assert.ok(plan.state.open>0&&plan.state.open<1,kind+' starts part open')
      for (const open of [-.01,1.01]) assert.throws(()=>planObject(kind,{state:{open}}),RangeError,kind+' open '+open)
    } else assert.throws(()=>planObject(kind,{state:{open:.5}}),/control/)
  }
})

test('every tool builds at three levels, lies on the bench and keeps its envelope',()=>{
  const materials=createMaterials({size:0})
  try {
    for (const kind of kit) {
      const plan=planObject(kind,{seed:1981,wear:.8})
      let envelope,triangles=Infinity
      for (const lod of ['near','mid','far']) {
        const model=(lod==='mid'?garden:buildObject)(plan,{lod,materials}),note=kind+' / '+lod
        try {
          assert.equal(new Set(model.parts.map(p=>p.id)).size,model.parts.length,note+' part names')
          assert.ok(model.parts.every(p=>p.count>0&&slots.has(p.slot)&&Object.hasOwn(model.pose.rigs,p.rig)),note+' parts')
          for (const mesh of model.group.children) for (const attribute of Object.values(mesh.geometry.attributes)) {
            assert.ok(attribute.array.every(Number.isFinite),note+' / '+mesh.name)
          }
          const box=bounds(model),extent=box.getSize(new Vector3()).toArray(),centre=box.getCenter(new Vector3()).toArray()
          const flat=[...box.min.toArray(),...box.max.toArray()]
          envelope??=flat
          assert.ok(Math.abs(box.min.y)<.001,note+' ground offset '+box.min.y)
          assert.ok(flat.every((v,i)=>Math.abs(v-envelope[i])<.012),note+' envelope '+flat)
          for (const axis of [0,1,2]) assert.ok(Math.abs(extent[axis]-plan.size[axis])<.008,note+' size '+extent)
          assert.ok(Math.abs(centre[0])<.006&&Math.abs(centre[2])<.006,note+' is centred '+centre)
          assert.ok(model.stats.triangles<=triangles&&model.stats.drawCalls>0,note+' triangles')
          triangles=model.stats.triangles
        } finally { model.dispose() }
      }
    }
  } finally { materials.dispose() }
})

test('contacts, anchors, collision and clearances follow the built tools through their travel',()=>{
  for (const kind of kit) study(kind,(model,plan)=>{
    for (const open of movers.includes(kind)?strokes:[null]) {
      const pose=open===null?model.pose:model.setState({open}),note=kind+(open===null?'':' open '+open)
      assert.deepEqual(pose,describeObject(plan,open===null?{}:{open}),note)
      const {points,faces}=survey(model),box=bounds(model),roomy=box.clone().expandByScalar(.002)
      assert.ok(Math.abs(box.min.y)<.001,note+' ground offset '+box.min.y)
      for (const [name,frame] of Object.entries(pose.rigs)) {
        for (const axis of ['x','y','z']) close(norm(frame[axis]),1,1e-9,note+' rig '+name)
        close(dot(cross(frame.x,frame.y),frame.z),1,1e-9,note+' rig '+name)
      }
      // Three or more real bearing points, each with mesh down on the bench.
      assert.ok(pose.contacts.length>=3,note+' is carried at three points')
      for (const c of pose.contacts) {
        assert.ok(c.active&&c.role==='ground',note+' / '+c.id)
        close(c.position[1],0,1e-9,note+' / '+c.id)
        const low=Math.min(...probes.map(([x,z])=>under(faces,c.position[0]+x,c.position[2]+z)))
        assert.ok(low<.0005,note+' / '+c.id+' meets the mesh at '+low)
      }
      // A hand anchor on the handle, lying along the bench inside the clearance.
      const hands=pose.anchors.filter(a=>a.role==='hand'),operate=pose.spaces.find(s=>s.id==='operate')
      assert.ok(hands.length>=1&&operate,note+' can be picked up')
      for (const a of hands) {
        assert.ok(Math.abs(a.direction[1])<.2,note+' grip '+a.id+' lies along the bench')
        assert.ok(under(faces,a.position[0],a.position[2])<a.position[1]&&a.position[1]<box.max.y,note+' grip '+a.id+' is on the handle')
        assert.ok(within(operate,a.position),note+' grip '+a.id+' has room')
      }
      for (const a of pose.anchors) assert.ok(roomy.containsPoint(new Vector3(...a.position)),note+' anchor '+a.id)
      for (const row of [...pose.anchors,...pose.contacts,...pose.collision,...pose.spaces]) {
        assert.ok(row.position.every(Number.isFinite),note+' / '+row.id)
        close(norm(row.direction),1,1e-9,note+' / '+row.id)
        close(norm(row.up),1,1e-9,note+' / '+row.id)
        close(dot(row.direction,row.up),0,1e-9,note+' / '+row.id)
      }
      for (const row of [...pose.collision,...pose.spaces]) assert.ok(row.size.length===3&&row.size.every(v=>v>0),note+' / '+row.id)
      // The collision boxes ride on the same rigs as the metal they enclose.
      assert.ok(pose.collision.length>=2&&pose.collision.every(row=>row.id!=='envelope'),note+' collision')
      const stray=points.find(p=>!pose.collision.some(row=>within(row,p,.003)))
      assert.equal(stray,undefined,note+' has mesh outside its collision boxes at '+stray)
    }
  })
})

test('hammer heads are wedged on hafts that run through the eye, and each lies as it would on a bench',()=>{
  const heads={clawHammer:'head.eye',engineersHammer:'head.forging',woodenMallet:'head.block',clubHammer:'head.forging',
    tackHammer:'head.eye',ballPeenHammer:'head.eye'}
  for (const kind of hammers) study(kind,(model,plan,m)=>{
    const rest=model.pose.rigs.rest,head=part(model,heads[kind]),haft=part(model,'haft.wood')
    const find=id=>model.anchors.find(a=>a.id===id)
    assert.ok(model.parts.every(p=>p.rig==='rest'),kind+' is one rigid body')
    assert.ok(model.stats.drawCalls>=2&&model.stats.drawCalls<=5,kind+' batches '+model.stats.drawCalls)
    // Load path: the eye anchor lies inside head and haft, the haft stands proud above it.
    assert.equal(find('eye').role,'joint')
    same(local(rest,find('eye').position),[0,0,0],1e-9,kind+' eye')
    for (const p of [head,haft]) assert.ok(p.min.every(v=>v<0)&&p.max.every(v=>v>0),kind+' eye inside '+p.id)
    close(haft.min[2],-m.top,1e-6,kind+' haft top')
    close(haft.max[2],m.length,1e-6,kind+' haft end')
    assert.ok(haft.min[2]<head.min[2]-.0005,kind+' haft stands proud of the eye')
    const lock=part(model,kind==='woodenMallet'?'head.pin':'haft.wedge')
    if (kind==='woodenMallet') assert.ok(lock.min[1]<haft.min[1]&&lock.max[1]>haft.max[1],'a pin crosses the haft inside the head')
    else assert.ok(lock.min[2]<haft.min[2]&&lock.max[2]>haft.min[2],kind+' wedge is driven into the end grain')
    // The hand closes below the head and faces it. The face anchor is the striking end.
    const grip=find('grip'),at=local(rest,grip.position),face=find('face'),strike=local(rest,face.position)
    assert.equal(grip.role,'hand')
    same(at,[0,0,m.grip],1e-9,kind+' grip')
    assert.ok(at[2]>head.max[2]+.05&&at[2]<haft.max[2]-.03,kind+' is held below the head')
    close(dot(grip.direction,rest.z),-1,1e-9,kind+' hand faces the head')
    const reach=Math.max(...model.parts.filter(p=>p.id.startsWith('head.')).map(p=>p.max[0]))
    assert.equal(face.role,'strike')
    assert.ok(Math.abs(strike[0]-reach)<.004&&Math.abs(strike[1])<1e-9&&Math.abs(strike[2])<1e-9,kind+' strikes with its face')
    close(dot(face.direction,rest.x),1,1e-9,kind+' face normal')
    // Mallet and club hammer lie flat on a cheek, the others lean on the butt.
    const wood=rows(model,'haft.wood'),lowest=Math.min(...wood.map(p=>spot(rest,[p.x,p.y,p.z])[1]))
    const ids=model.contacts.map(c=>c.id)
    if (kind==='woodenMallet'||kind==='clubHammer') {
      assert.ok(ids.every(id=>id.startsWith('cheek.')),kind+' lies on one cheek')
      close(rest.y[1],1,1e-12,kind+' lies flat')
      assert.ok(lowest>.005,kind+' haft is carried clear of the bench')
    } else {
      assert.ok(ids.includes('butt'),kind+' rests on its butt')
      assert.ok(rest.y[1]<1-1e-7,kind+' leans from head to butt')
      assert.ok(Math.abs(lowest)<.0003,kind+' butt touches at '+lowest)
    }
    const hold=wood.filter(p=>Math.abs(p.z-m.grip)<.035),neck=wood.filter(p=>p.z>m.depth[1]&&p.z<m.grip-.09)
    assert.ok(hold.length&&neck.length,kind+' haft stations')
    assert.ok(Math.max(...hold.map(p=>p.wear))>Math.max(...neck.map(p=>p.wear))+.3,kind+' is polished where the hand closes')
    // Working ends.
    if (kind==='clawHammer') {
      const tip=m.peen[0]+.008,prong=s=>rows(model,'head.claw.'+s).filter(p=>p.x<tip).map(p=>p.y)
      assert.ok(Math.min(...prong(1))-Math.max(...prong(-1))>.005,'the claw keeps an open nail slot')
      assert.equal(find('claw').role,'lever')
      assert.ok(local(rest,find('claw').position)[2]>.03,'the claw curves back towards the haft')
    }
    if (kind==='engineersHammer') {
      const peen=part(model,'head.peen'),span=peen.max.map((v,i)=>v-peen.min[i])
      assert.ok(span[1]>3*span[0]&&span[1]>3*span[2],'the peen edge runs across the haft')
      close(peen.min[0],m.peen[0],1e-6,'peen edge')
    }
    if (kind==='woodenMallet') {
      const block=rows(model,'head.block'),width=keep=>Math.max(...block.filter(keep).map(p=>Math.abs(p.x)))
      assert.equal(head.slot,'wood')
      close(width(p=>p.z<0)-width(p=>p.z>0),2*m.rake,1e-5,'both faces are raked to the swing')
    }
    if (kind==='clubHammer') {
      const faces=[-1,1].map(s=>part(model,'head.face.'+s))
      close(faces[0].min[0],-faces[1].max[0],1e-6,'two equal faces')
      close(faces[1].max[0],m.face[0],1e-6,'face')
      assert.ok(plan.size[2]<planObject('clawHammer').size[2]-.03,'a short haft for one hand')
    }
    if (kind==='tackHammer') {
      assert.equal(model.parts.filter(p=>p.id.startsWith('strap.rivet.')).length,6)
      for (const s of [-1,1]) {
        const strap=part(model,'strap.'+s)
        assert.ok(strap.min[2]<head.max[2]&&strap.max[2]>head.max[2]+.06,'straps run from the eye down the neck')
      }
    }
    if (kind==='ballPeenHammer') {
      const ball=part(model,'head.ball')
      close(ball.max[1]-ball.min[1],ball.max[2]-ball.min[2],1e-6,'the peen is round')
      close(ball.min[0],m.peen[0],1e-6,'ball')
      assert.equal(find('ball').role,'strike')
    }
  },'near',{wear:.9})
})

test('pliers, cutters and pincers swing two lapped levers about one riveted pivot',()=>{
  const nose={},tip={}
  for (const kind of levers) study(kind,(model,plan,m)=>{
    const [radius,thick,proud]=m.joint,bite=[0,0,-m.nose*m.bite],find=(pose,id)=>pose.anchors.find(a=>a.id===id)
    let opening=-1,reach=0
    for (const open of strokes) {
      const pose=model.setState({open}),{rest,left,right}=pose.rigs,note=kind+' open '+open
      // One pivot and one axis for both levers.
      const pivot=find(pose,'pivot')
      assert.equal(pivot.role,'joint')
      close(dot(pivot.direction,rest.y),1,1e-9,note+' pivot axis')
      for (const lever of [left,right]) {
        same(lever.origin,pivot.position,1e-12,note+' pivot')
        same(lever.y,rest.y,1e-12,note+' pivot axis')
      }
      // Equal and opposite turns. The reported opening is the gap at the bite.
      close(pose.jawAngle,2*open*m.spread,1e-12,note+' jaw angle')
      close(angle(left.z,right.z),pose.jawAngle,1e-9,note+' lever angle')
      close(angle(left.z,rest.z),angle(right.z,rest.z),1e-9,note+' symmetry')
      close(norm(sub(spot(left,bite),spot(right,bite))),pose.opening,1e-12,note+' opening')
      assert.ok(pose.opening>opening,note+' opens steadily')
      opening=pose.opening
      const hands=['left','right'].map(side=>find(pose,'grip.'+side)),span=norm(sub(hands[0].position,hands[1].position))
      assert.ok(span>reach,note+' handles spread with the jaws')
      reach=span
      const jaws=find(pose,'jaws')
      assert.equal(jaws.role,kind==='pincers'||kind==='sideCutters'?'cut':'grip')
      same(jaws.position,spot(rest,bite),1e-12,note+' bite')
      assert.deepEqual(pose.contacts.map(c=>c.id).sort(),
        kind==='pincers'?['grip.left','grip.right','lip.left','lip.right']:['grip.left','grip.right','pivot'],note)
    }
    close(model.setState({open:0}).opening,0,1e-12,kind+' shut')
    // Lap joint: each lever keeps half the thickness and crosses to the far side.
    const [low,high]=['left','right'].map(side=>part(model,'joint.leaf.'+side))
    assert.ok(low.max[1]<=1e-7&&high.min[1]>=-1e-7,kind+' levers are halved at the joint')
    for (const leaf of [low,high]) close(leaf.max[0]-leaf.min[0],2*radius,1e-6,kind+' joint leaf')
    const mid=id=>(part(model,id).min[0]+part(model,id).max[0])/2
    assert.ok(mid('handle.right')>0&&mid('jaw.right')<0&&mid('handle.left')<0&&mid('jaw.left')>0,kind+' levers cross at the pivot')
    const foot=part(model,'joint.rivet.foot'),head=part(model,'joint.rivet.top')
    assert.ok(foot.min[1]<low.min[1]&&head.max[1]>high.max[1],kind+' rivet is peened proud of both faces')
    close(foot.min[1],-thick/2-proud,1e-6,kind+' rivet foot')
    // Shut jaws meet without running into each other.
    const gap=part(model,'jaw.left').min[0]-part(model,'jaw.right').max[0]
    assert.ok(gap>-1e-6&&gap<.001,kind+' jaws close to '+gap)
    const jaw=rows(model,'jaw.left')
    nose[kind]=-part(model,'jaw.left').min[2]
    const end=jaw.filter(p=>p.z<.002-nose[kind]).map(p=>p.x)
    tip[kind]=Math.max(...end)-Math.min(...end)
    if (kind==='pincers') {
      const ring=['left','right'].flatMap(side=>rows(model,'jaw.'+side)).map(p=>Math.hypot(p.x,p.z-m.lip[2]/2))
      const lips=part(model,'jaw.left')
      assert.ok(Math.min(...ring)>.007,'the round jaws ring an open eye')
      assert.ok(lips.max[1]-lips.min[1]>2*thick,'deep nipping lips')
      assert.equal(part(model,'handle.knob').rig,'left')
      for (const s of [-1,1]) assert.equal(part(model,'handle.claw.'+s).rig,'right')
    } else {
      // Dipped sleeves close over the handle ends. The proud rivet carries the pivot.
      for (const side of ['left','right']) {
        const sleeve=part(model,'grip.'+side)
        assert.equal(sleeve.slot,'rubber')
        close(sleeve.max[2],m.reach,1e-6,kind+' sleeve end')
        assert.ok(sleeve.max[2]>part(model,'handle.'+side).max[2],kind+' sleeve closes over the handle end')
      }
      const sleeve=rows(model,'grip.left').map(p=>p.wear)
      assert.ok(Math.max(...sleeve)>Math.min(...sleeve)+.2,kind+' sleeves are worn where they are squeezed')
      close(spot(model.pose.rigs.left,[0,foot.min[1],0])[1],0,1e-6,kind+' rests on its rivet')
    }
    if (kind==='combinationPliers') {
      const hollow=jaw.filter(p=>p.z<-.5*m.nose&&p.z>-.65*m.nose).map(p=>p.x),flat=jaw.filter(p=>p.z<-.75*m.nose).map(p=>p.x)
      assert.ok(Math.min(...hollow)>.003&&Math.min(...flat)<.0005,'a pipe grip is hollowed behind the flat nose')
      assert.ok(model.parts.filter(p=>p.id.startsWith('jaw.tooth.left.')).length>=8,'cross-cut teeth')
      for (const side of ['left','right']) assert.equal(part(model,'jaw.cutter.'+side).slot,'zinc')
    }
    if (kind==='sideCutters') for (const side of ['left','right']) {
      const blade=rows(model,'jaw.'+side).filter(p=>p.z<-radius-.002)
      const edge=blade.filter(p=>Math.abs(p.x)<1e-6),top=blade.filter(p=>p.y>1e-4)
      assert.ok(edge.length&&edge.every(p=>p.y<0),'the cutting line lies on the flush underside')
      assert.ok(top.length&&top.every(p=>Math.abs(p.x)>.001),'the upper side is bevelled back from the edge')
    }
  },'near',{wear:.9})
  assert.ok(nose.needlePliers>1.4*nose.combinationPliers&&nose.combinationPliers>1.5*nose.sideCutters,'three distinct reaches')
  assert.ok(tip.needlePliers<.5*tip.combinationPliers,'the needle nose is slender')
})

// Smallest plan distance from the axis of a hanging eye to any fixed vertex.
function bore(model,anchor) {
  const axis=local(model.pose.rigs.rest,anchor.position)
  let least=Infinity
  for (const p of model.parts) if (p.rig==='rest') for (const v of rows(model,p.id)) least=Math.min(least,Math.hypot(v.x-axis[0],v.z-axis[2]))
  return least
}

test('the adjustable spanner slides its jaw on a rack turned by a captive worm',()=>{
  study('adjustableSpanner',(model,plan,m)=>{
    const [wx,wz]=m.worm,find=(pose,id)=>pose.anchors.find(a=>a.id===id)
    const cheeks=[-1,1].map(s=>part(model,'head.cheek.'+s)),finger=part(model,'jaw.finger'),keel=part(model,'jaw.keel')
    const face=Math.max(...rows(model,'head.cheek.1').filter(p=>p.z<-.004).map(p=>p.x))
    let last=-1
    for (const open of strokes) {
      const pose=model.setState({open}),{rest,jaw,worm}=pose.rigs,note='spanner open '+open
      close(pose.opening,m.slack+open*m.capacity,1e-12,note+' opening')
      assert.ok(pose.opening>last,note+' opens steadily')
      last=pose.opening
      // The jaw only slides along the head.
      for (const axis of ['x','y','z']) same(jaw[axis],rest[axis],1e-12,note+' slide')
      same(sub(jaw.origin,rest.origin),times(rest.x,pose.opening),1e-12,note+' slide')
      // One turn of the worm on its fixed pin advances the rack by one pitch.
      close(pose.wormAngle*m.pitch,-tau*pose.opening,1e-12,note+' worm')
      same(worm.x,rest.x,1e-12,note+' worm axis')
      same(spot(worm,[wx,0,wz]),spot(rest,[wx,0,wz]),1e-12,note+' worm pin')
      close(dot(worm.y,rest.y),Math.cos(pose.wormAngle),1e-9,note+' worm turn')
      close(dot(worm.y,rest.z),Math.sin(pose.wormAngle),1e-9,note+' worm turn')
      // The built mouth shuts metal to metal and opens to the stated capacity.
      const gap=finger.min[0]+pose.opening-face
      assert.ok(gap>-1e-5,note+' jaws overlap by '+gap)
      close(gap,open*m.capacity,1e-4,note+' mouth')
      const jaws=find(pose,'jaws'),at=local(rest,jaws.position)
      assert.equal(jaws.role,'grip')
      close(at[0],pose.opening/2,1e-12,note+' mouth centre')
      assert.ok(at[2]<0&&within(pose.spaces.find(s=>s.id==='mouth'),jaws.position),note+' mouth clearance')
      assert.ok(keel.min[0]+pose.opening<cheeks[1].max[0]-.01,note+' keel stays in its track')
    }
    const {rest,haft}=model.pose.rigs
    close(angle(haft.z,rest.z),m.cant,1e-9,'the handle leaves the head at the cant angle')
    assert.ok(haft.z[2]>.999,'the handle lies along the bench')
    // The keel runs in a real channel between the cheeks, with its rack on top.
    assert.ok(keel.max[1]<cheeks[1].min[1]&&keel.min[1]>cheeks[0].max[1],'the keel runs between the cheeks')
    assert.equal(keel.rig,'jaw')
    close(part(model,'jaw.rack.1').min[0]-part(model,'jaw.rack.0').min[0],m.pitch,1e-6,'rack pitch')
    // The worm turns inside a window cut through both cheeks.
    const hole=rows(model,'head.cheek.1').filter(p=>Math.abs(p.x-wx)<.011&&Math.abs(p.z-wz)<.009)
    assert.ok(hole.length>=8,'a window is cut through the cheek')
    const span=key=>[Math.min(...hole.map(p=>p[key])),Math.max(...hole.map(p=>p[key]))]
    for (const id of ['worm.core','worm.thread']) {
      const p=part(model,id)
      assert.equal(p.rig,'worm')
      assert.ok(p.min[0]>=span('x')[0]&&p.max[0]<=span('x')[1]&&p.min[2]>=span('z')[0]&&p.max[2]<=span('z')[1],id+' turns inside the window')
      assert.ok(p.max[1]<=m.thick[0]/2&&p.min[1]>=-m.thick[0]/2,id+' stays within the head')
    }
    const hang=find(model.pose,'hang')
    assert.equal(hang.role,'mount')
    close(bore(model,hang),m.hole,1e-6,'the hanging eye is open')
  })
})

test('the pipe wrench draws its hook jaw through the frame with a captive knurled nut',()=>{
  study('pipeWrench',(model,plan,m)=>{
    const [xs]=m.shank,[nz,nl,crest]=m.nut,find=(pose,id)=>pose.anchors.find(a=>a.id===id)
    const shank=part(model,'hook.shank'),rail=part(model,'frame.rail.0'),ring=part(model,'nut.ring'),heel=part(model,'heel.jaw')
    const bite=Math.max(...rows(model,'hook.jaw').filter(p=>p.x>0).map(p=>p.z))
    for (const open of strokes) {
      const pose=model.setState({open}),{rest,hook,nut}=pose.rigs,d=open*m.travel,note='wrench open '+open
      close(pose.opening,m.gap+d,1e-12,note+' opening')
      // The hook jaw only slides along its shank.
      for (const axis of ['x','y','z']) same(hook[axis],rest[axis],1e-12,note+' slide')
      same(sub(hook.origin,rest.origin),times(rest.z,-d),1e-12,note+' slide')
      // The nut turns in place, one pitch of travel to the turn.
      close(pose.nutAngle*m.pitch,tau*d,1e-12,note+' nut')
      same(nut.z,rest.z,1e-12,note+' nut axis')
      same(spot(nut,[xs,0,nz]),spot(rest,[xs,0,nz]),1e-12,note+' nut seat')
      close(dot(nut.x,rest.x),Math.cos(pose.nutAngle),1e-9,note+' nut turn')
      close(dot(nut.x,rest.y),Math.sin(pose.nutAngle),1e-9,note+' nut turn')
      close(heel.min[2]-(bite-d),pose.opening,.001,note+' between the jaw faces')
      assert.ok(shank.min[2]-d<=rail.min[2]&&shank.max[2]-d>=rail.max[2]-1e-6,note+' shank stays in both cross-members')
      const jaws=find(pose,'jaws')
      close(local(rest,jaws.position)[2],-pose.opening/2,1e-12,note+' mouth centre')
      assert.ok(within(pose.spaces.find(s=>s.id==='mouth'),jaws.position),note+' mouth clearance')
    }
    const pose=model.setState({open:0}),rest=pose.rigs.rest
    // Each cross-member is built round a real hole for the shank.
    for (const i of [0,1]) {
      const [a,b]=[-1,1].map(f=>part(model,'frame.cheek.'+i+'.'+f)),[c,e]=[-1,1].map(f=>part(model,'frame.skin.'+i+'.'+f))
      assert.ok(a.max[0]<shank.min[0]&&b.min[0]>shank.max[0]&&c.max[1]<shank.min[1]&&e.min[1]>shank.max[1],'cross-member '+i+' leaves a hole')
    }
    assert.ok(ring.min[2]>part(model,'frame.cheek.0.1').max[2]&&ring.max[2]<part(model,'frame.cheek.1.1').min[2],'the nut is captive in its window')
    const radial=id=>rows(model,id).map(p=>Math.hypot(p.x-xs,p.y))
    const inner=Math.min(...radial('nut.ring')),thread=Math.max(...radial('hook.thread.1.0'),...radial('hook.thread.-1.0'))
    assert.ok(inner>thread,'the nut turns clear of the threaded shank, '+inner+' over '+thread)
    // One knurl of the rim carries the tool where the pose reports the contact.
    close(-part(model,'nut.knurl.0').min[1],crest,1e-6,'knurled rim')
    assert.ok(crest>rail.max[1],'the rim stands proud of the frame for the thumb')
    same(pose.contacts.find(c=>c.id==='nut').position,spot(rest,[xs,-crest,nz+nl]),1e-9,'nut contact')
    const count=prefix=>model.parts.filter(p=>p.id.startsWith(prefix)).length
    assert.equal(count('hook.tooth.'),10)
    assert.equal(count('heel.tooth.'),10)
    assert.equal(part(model,'hook.tooth.0').rig,'hook')
    assert.equal(part(model,'heel.tooth.0').rig,'rest')
    assert.ok(part(model,'heel.tooth.0').min[2]-part(model,'hook.tooth.0').max[2]>.001,'the teeth do not clash when the jaws are shut')
    assert.equal(part(model,'handle.web').slot,'paint')
    close(bore(model,find(pose,'hang')),m.hole,1e-6,'the hanging eye is open')
  })
})

test('the hand vice swings one leg on its hinge pin under a wing nut and a leaf spring',()=>{
  study('handVice',(model,plan,m)=>{
    const [hy,hz]=m.hinge,[zs]=m.screw,[rw,slit]=m.washer,[root,leaf,gauge]=m.spring,[,z0,z1]=m.jaw
    const zc=(z0+z1)/2,bear=Math.sqrt(rw*rw-slit*slit),foot=[0,gauge-m.gap/2,root]
    const tip=[0,m.gap/2,root-Math.sqrt(leaf*leaf-(m.gap-gauge)**2)]
    let rise=-1,lift=-1
    for (const open of strokes) {
      const pose=model.setState({open}),{rest,jaw,nut,spring}=pose.rigs,t=open*m.swing,note='vice open '+open
      // The leg turns about the fixed hinge pin.
      const pin=pose.anchors.find(a=>a.id==='hinge')
      assert.equal(pin.role,'joint')
      same(pin.position,spot(rest,[0,hy,hz]),1e-12,note+' hinge')
      for (const x of [-.01,.01]) same(spot(jaw,[x,hy,hz]),spot(rest,[x,hy,hz]),1e-12,note+' hinge axis')
      close(Math.atan2(dot(jaw.y,rest.z),dot(jaw.y,rest.y)),t,1e-12,note+' swing')
      // The reported opening is the gap square to the fixed jaw at its centre.
      same(local(rest,spot(jaw,[0,0,hz-(hz-zc)/Math.cos(t)])),[0,pose.opening,zc],1e-12,note+' opening')
      // The wing nut climbs the screw by one pitch to the turn.
      same(nut.y,rest.y,1e-12,note+' screw axis')
      same(local(rest,spot(nut,[0,0,zs])),[0,pose.nutRise,zs],1e-12,note+' nut')
      close(pose.nutAngle*m.pitch,tau*pose.nutRise,1e-12,note+' thread')
      close(dot(nut.z,rest.z),Math.cos(pose.nutAngle),1e-9,note+' nut turn')
      close(dot(nut.z,rest.x),Math.sin(pose.nutAngle),1e-9,note+' nut turn')
      assert.ok(pose.nutRise>rise,note+' nut backs off steadily')
      rise=pose.nutRise
      // Its washer bears on the inner edges of the rails and never sinks into them.
      const seat=m.seatY+pose.nutRise,clear=(x,z)=>local(jaw,spot(rest,[x,seat,z]))[1]-m.seatY
      for (const x of [-slit,slit]) close(clear(x,zs-bear),0,1e-9,note+' washer bearing')
      for (let i=0;i<72;i++) {
        const x=rw*Math.cos(tau*i/72),z=zs+rw*Math.sin(tau*i/72)
        if (Math.abs(x)>=slit) assert.ok(clear(x,z)>-1e-9,note+' washer sinks into a rail')
      }
      // The spring keeps its root and its tip stays under the swinging leg.
      same(spot(spring,foot),spot(rest,foot),1e-12,note+' spring root')
      const end=local(jaw,spot(spring,tip))
      close(end[1],m.gap/2,1e-9,note+' spring tip')
      assert.ok(end[2]>z1&&end[2]<root,note+' spring tip stays under the rails')
      assert.ok(pose.springAngle>lift,note+' spring follows')
      lift=pose.springAngle
    }
    const full=model.setState({open:1})
    assert.ok(full.opening>.015&&full.opening<.03,'a useful jaw gap')
    assert.ok(part(model,'nut.hub').max[1]+full.nutRise<part(model,'screw.stem').max[1],'the nut stays on the screw at full opening')
    model.setState({open:0})
    // Ground faces meet when shut.
    const fixed=part(model,'jaw.face.fixed'),moving=part(model,'jaw.face.moving')
    assert.equal(fixed.slot,'zinc')
    assert.equal(moving.rig,'jaw')
    close(moving.min[1],fixed.max[1],1e-6,'jaw faces meet')
    // The screw passes through an open slot and the washer spans it.
    const thread=part(model,'screw.thread'),rails=[-1,1].map(f=>part(model,'leg.rail.'+f)),washer=part(model,'nut.washer')
    assert.ok(rails[0].max[0]<thread.min[0]&&rails[1].min[0]>thread.max[0],'the screw passes through an open slot')
    close(rails[1].min[0],slit,1e-6,'slot')
    close(washer.min[1],rails[1].max[1],1e-6,'the washer sits on the rails')
    assert.ok(washer.max[0]>rails[1].min[0]&&washer.min[0]<rails[0].max[0],'the washer spans the slot')
    // Three knuckles on one pin.
    const barrel=part(model,'hinge.barrel'),knuckles=[-1,1].map(f=>part(model,'hinge.knuckle.'+f)),pin=part(model,'hinge.pin')
    assert.ok(knuckles[0].max[0]<barrel.min[0]&&barrel.max[0]<knuckles[1].min[0],'the knuckles interleave')
    assert.ok(pin.min[0]<knuckles[0].min[0]&&pin.max[0]>knuckles[1].max[0],'one pin passes through all three')
    assert.equal(barrel.rig,'jaw')
    for (const p of [barrel,...knuckles,pin]) {
      close((p.min[1]+p.max[1])/2,hy,1e-6,p.id+' is coaxial')
      close((p.min[2]+p.max[2])/2,hz,1e-6,p.id+' is coaxial')
    }
    assert.equal(part(model,'spring.leaf').rig,'spring')
    assert.equal(part(model,'nut.wings').rig,'nut')
  })
})

test('fine fittings are dropped with distance while the working parts stay',()=>{
  const detail={
    tackHammer:[['strap.rivet.'],['strap.1','head.claw.1','haft.wedge']],
    combinationPliers:[['jaw.tooth.'],['jaw.left','jaw.cutter.left','grip.right','joint.rivet.foot']],
    needlePliers:[['jaw.tooth.'],['jaw.right','grip.left','joint.leaf.left']],
    adjustableSpanner:[['jaw.rack.','worm.thread','head.cheek.'],['head.body','jaw.finger','jaw.keel','worm.core','handle.eye']],
    pipeWrench:[['hook.tooth.','heel.tooth.','nut.knurl.','hook.thread.','frame.skin.'],['hook.jaw','hook.shank','nut.ring','frame.bar.0','handle.eye']],
    handVice:[['screw.thread'],['screw.stem','nut.wings','spring.leaf','leg.moving','hinge.pin']]}
  for (const [kind,[fine,kept]] of Object.entries(detail)) {
    const names=lod=>study(kind,model=>model.parts.map(p=>p.id),lod)
    const near=names('near'),far=names('far')
    for (const prefix of fine) {
      assert.ok(near.some(id=>id.startsWith(prefix)),kind+' shows '+prefix+' close up')
      assert.ok(!far.some(id=>id.startsWith(prefix)),kind+' drops '+prefix+' far off')
    }
    for (const id of kept) assert.ok(far.includes(id),kind+' keeps '+id)
  }
})
