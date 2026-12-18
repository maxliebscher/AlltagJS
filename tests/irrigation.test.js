import test from 'node:test'
import assert from 'node:assert/strict'
import { Box3, Vector3 } from 'three'
import { planObject, describeObject, checkPlan, kinds, familyOf, createMaterials } from 'alltagjs'
import { buildObject } from 'alltagjs/garden'

// Controls and moving rigs of each kind. tapKey is a rigid tool.
const catalogue={
  rotarySprinkler:{controls:['spin'],rigs:['rotor'],parts:['riser.casting','rotor.hub','rotor.arm.2','pad.0','hose.skin']},
  impactSprinkler:{controls:['sweep','beat'],rigs:['head','arm'],parts:['hub.casting','head.nozzle','arm.spoon','arm.weight','pad.2',
    'leg.clamp.1','hub.cheek.0.1','head.bridge','head.trip','arm.bar','arm.hammer']},
  fanSprinkler:{controls:['rock'],rigs:['bar'],parts:['sled.frame','housing.drum','bar.tube','bar.crank','pad.1.1']},
  brassNozzle:{controls:['twist'],rigs:['barrel'],parts:['nut','stem','barrel.sleeve','barrel.grip']},
  hoseGun:{controls:['squeeze'],rigs:['trigger','stem'],parts:['body.barrel','grip.mould','trigger.lever','stem.rod','inlet.nut']},
  hoseSplitter:{controls:['left','right'],rigs:['tapLeft','tapRight'],parts:['inlet.nut','branch.left','valve.right','lever.left','lever.right']},
  tapKey:{controls:[],rigs:[],parts:['bar','grip.-1','grip.1','shaft','socket.face','socket.well','thong']},
  wateringLance:{controls:['lever'],rigs:['lever'],parts:['handle.grip','valve.body','guard','tube','rose.funnel','rose.face','lever.arm']},
  hoseCoupling:{controls:['screw'],rigs:['tail','nut'],parts:['male.nose','male.hex','tail.flange','nut','hose.back.skin','hose.front.cut']},
  footValve:{controls:['lever'],rigs:['lever','poppet'],parts:['strainer.foot','strainer.bar.0','body.bell','tail','poppet.stem','lever.arm']},
  wellBucket:{controls:['bail'],rigs:['bail'],parts:['staves','hoop.0.06','hoop.0.235','ear.-1','ear.1','bail.wire','bail.swivel']},
  fieldSprayer:{controls:['pump'],rigs:['lever','link','plunger'],parts:['skirt','tank','strap.-1','strap.1','pump.barrel','lever.grip','link.rod','plunger.rod','lance.tube',
    'strap.bar','strap.ring.-1','strap.ring.1','lid.seal','lid.rim','lance.ferrule','lance.lever','lance.clip.rest','hose']},
  compressionSprayer:{controls:['pump'],rigs:['plunger'],parts:['tank','head.cap','plunger.handle','plunger.rod','strap','lance.nozzle','hose',
    'head.seal','head.wing.1','strap.ring.0.33','strap.ring.0.07','lance.ferrule','lance.lever','lance.clip.rest']},
  dripCan:{controls:['valve'],rigs:['key'],parts:['stand.hoop','stand.leg.0','vessel','vessel.rim','cock.plug','cock.pipe','key.wing']}
}
const names=Object.keys(catalogue)
const slots=new Set(['wood','zinc','steel','paint','rubber','cloth','brass'])
const tau=Math.PI*2

const close=(a,b,eps=1e-9)=>assert.ok(Math.abs(a-b)<=eps,a+' differs from '+b)
const sub=(a,b)=>a.map((v,i)=>v-b[i])
const dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0)
const cross=([x,y,z],[a,b,c])=>[y*c-z*b,z*a-x*c,x*b-y*a]
const length=a=>Math.hypot(...a)
const same=(a,b)=>{
  assert.equal(a.length,b.length)
  a.forEach((v,i)=>close(v,b[i]))
}
function find(pose,id) {
  const anchor=pose.anchors.find(a=>a.id===id)
  assert.ok(anchor,'missing anchor '+id)
  return anchor
}
// Extent of the visible vertices as posed. A local box carried through a rig
// rotation would overstate every turning part, so each vertex is transformed.
function bounds(model) {
  model.group.updateMatrixWorld(true)
  return new Box3().setFromObject(model.group,true)
}
// Every state used below: each control alone and all together over the full travel.
function states(kind) {
  const {controls}=catalogue[kind], list=[{}]
  for (const t of [0,.25,.5,.75,1]) {
    list.push(Object.fromEntries(controls.map(c=>[c,t])))
    for (const c of controls) list.push({[c]:t})
  }
  return list
}

test('the irrigation kinds join the garden catalogue with unit controls and plain measures',()=>{
  for (const kind of names) {
    assert.ok(kinds.includes(kind),kind+' is catalogued')
    assert.equal(familyOf(kind),'garden')
    const plan=planObject(kind,{seed:7})
    assert.deepEqual(Object.keys(plan.state).filter(k=>k!=='up').sort(),[...catalogue[kind].controls].sort(),kind+' controls')
    assert.ok(plan.size.every(v=>v>0&&v<1.2),kind+' is a portable object')
    for (const [key,value] of Object.entries(plan.measures)) {
      assert.ok(Number.isFinite(value)||Array.isArray(value)&&[2,3].includes(value.length)&&value.every(Number.isFinite),kind+'.'+key)
    }
    assert.equal(checkPlan(JSON.parse(JSON.stringify(plan))).kind,kind)
    assert.throws(()=>planObject(kind,{state:{wobble:.5}}),/control/)
    for (const control of catalogue[kind].controls) {
      assert.throws(()=>planObject(kind,{state:{[control]:1.01}}),RangeError)
      assert.throws(()=>planObject(kind,{state:{[control]:-.01}}),RangeError)
    }
  }
})

test('every pose rests on the ground and offers contacts, grips, collision and working space over the full travel',()=>{
  for (const kind of names) {
    const plan=planObject(kind)
    for (const state of states(kind)) {
      const pose=describeObject(plan,state), label=kind+' '+JSON.stringify(state)
      const ground=pose.contacts.filter(c=>c.active&&c.role==='ground')
      assert.ok(ground.length>=2,label+' supports')
      for (const c of ground) {
        close(c.position[1],0,1e-9)
        assert.ok(c.radius>0&&c.up[1]>.999,label+' / '+c.id)
      }
      assert.ok(pose.anchors.some(a=>['hand','mount','drive'].includes(a.role)),label+' grip or attachment')
      assert.ok(pose.collision.length>0,label+' collision')
      assert.ok(pose.spaces.some(s=>s.id==='operate')&&pose.spaces.length>=2,label+' operating space')
      for (const row of [...pose.anchors,...pose.contacts,...pose.collision,...pose.spaces]) {
        assert.ok(Object.hasOwn(pose.rigs,row.rig),label+' / '+row.id+' rig')
        assert.ok(row.position.every(Number.isFinite),label+' / '+row.id)
        close(length(row.direction),1,1e-9)
        close(dot(row.direction,row.up),0,1e-9)
      }
      // No oriented collision box may reach below the ground it stands on.
      for (const box of pose.collision) {
        assert.ok(box.size.every(v=>v>0),label+' / '+box.id+' size')
        const side=cross(box.up,box.direction)
        const drop=(Math.abs(side[1])*box.size[0]+Math.abs(box.up[1])*box.size[1]+Math.abs(box.direction[1])*box.size[2])/2
        assert.ok(box.position[1]-drop>=-1e-9,label+' / '+box.id+' enters the ground by '+(drop-box.position[1]))
      }
      for (const rig of catalogue[kind].rigs) assert.ok(pose.rigs[rig],label+' rig '+rig)
    }
    assert.ok(new Set(describeObject(plan).anchors.map(a=>a.id)).size===describeObject(plan).anchors.length,kind+' anchor ids')
  }
})

test('sprinklers spin with their jets, strike with their arm and rock about the tube axis',()=>{
  const rotary=planObject('rotarySprinkler'), r=rotary.measures
  const pads=describeObject(rotary).contacts.filter(c=>c.id.startsWith('pad.'))
  assert.equal(pads.length,3)
  for (const pad of pads) close(Math.hypot(pad.position[0],pad.position[2]),r.padRadius)
  for (const spin of [0,.2,.5,.85,1]) {
    const pose=describeObject(rotary,{spin}), jets=pose.anchors.filter(a=>a.role==='outlet')
    close(pose.rotorAngle,spin*tau)
    assert.equal(jets.length,r.arms)
    for (const jet of jets) {
      const [x,y,z]=jet.position
      close(y,jets[0].position[1])
      close(Math.hypot(x,z),Math.hypot(jets[0].position[0],jets[0].position[2]))
      assert.ok(jet.direction[1]>.2,'jets rise')
      // The reaction to each jet turns the rotor in the direction the pose turns it.
      assert.ok(z*-jet.direction[0]-x*-jet.direction[2]>.05,'thrust drives the rotor about +Y')
    }
    assert.deepEqual(pose.contacts,describeObject(rotary).contacts)
  }

  const impact=planObject('impactSprinkler'), i=impact.measures
  const rest=describeObject(impact,{sweep:.5,beat:0}), nozzle=find(rest,'nozzle')
  const gap=sub(find(rest,'spoon').position,nozzle.position)
  close(dot(gap,nozzle.direction),.02)
  close(length(gap),.02)
  assert.ok(nozzle.direction[2]<-.8&&nozzle.direction[1]>.3,'the jet leaves upwards, away from the operator')
  const struck=describeObject(impact,{sweep:.5,beat:1})
  const off=sub(find(struck,'spoon').position,find(struck,'nozzle').position), along=dot(off,nozzle.direction)
  assert.ok(Math.sqrt(dot(off,off)-along*along)>.03,'the spoon clears the jet at the end of its swing')
  close(struck.armAngle,i.armTravel)
  close(describeObject(impact,{sweep:1}).headAngle-describeObject(impact,{sweep:0}).headAngle,i.sector)
  for (const sweep of [0,.3,1]) {
    const pose=describeObject(impact,{sweep,beat:.4}), feet=pose.contacts
    assert.equal(feet.length,3)
    for (const foot of feet) close(Math.hypot(foot.position[0],foot.position[2]),i.footRadius)
    close(find(pose,'nozzle').position[1],nozzle.position[1])
    close(length(sub(find(pose,'spoon').position,find(pose,'nozzle').position)),
      length(sub(find(describeObject(impact,{sweep:.5,beat:.4}),'spoon').position,find(describeObject(impact,{sweep:.5,beat:.4}),'nozzle').position)))
  }

  const fan=planObject('fanSprinkler'), f=fan.measures
  const front=find(describeObject(fan),'jet.front').position[2]
  for (const rock of [0,.25,.5,1]) {
    const pose=describeObject(fan,{rock}), angle=(rock-.5)*2*f.swing, centre=find(pose,'jet.centre')
    close(pose.barAngle,angle)
    close(centre.direction[1],Math.cos(angle))
    close(centre.direction[0],-Math.sin(angle))
    close(centre.position[1],f.pivot[1]+(f.arch+.0125)*Math.cos(angle))
    close(find(pose,'jet.front').position[2],front)
    assert.ok(find(pose,'jet.back').position[1]>.03,'the tube never reaches the sled or the ground')
    assert.equal(pose.contacts.length,4)
  }
})

test('hand fittings open by screw, lever and quarter turn exactly as far as their mechanisms allow',()=>{
  const nozzle=planObject('brassNozzle'), n=nozzle.measures
  for (const twist of [0,.5,1]) {
    const pose=describeObject(nozzle,{twist}), outlet=find(pose,'outlet')
    close(pose.opening,twist*n.travel)
    close(pose.barrelAngle,twist*n.turns*tau)
    same(outlet.position,[0,n.axisY,n.tip+twist*n.travel])
    close(outlet.direction[2],1)
    close(pose.contacts.find(c=>c.id==='barrel').position[2]-.008,twist*n.travel)
  }

  const gun=planObject('hoseGun'), g=gun.measures
  let previous=-Infinity
  for (const squeeze of [0,.25,.5,.75,1]) {
    const pose=describeObject(gun,{squeeze}), trigger=find(pose,'trigger')
    close(pose.valveTravel,g.arm*Math.sin(g.throw*squeeze))
    close(pose.rigs.stem.origin[2],-pose.valveTravel)
    close(length(sub(trigger.position,g.pin)),length(sub(find(describeObject(gun),'trigger').position,g.pin)))
    assert.ok(trigger.position[2]>previous,'the lever closes on the grip')
    assert.ok(trigger.position[2]<find(pose,'grip').position[2]-.025,'the lever stops short of the grip')
    previous=trigger.position[2]
    same(find(pose,'pin').position,g.pin)
  }

  const splitter=planObject('hoseSplitter'), s=splitter.measures
  for (const [name,sign] of [['left',-1],['right',1]]) {
    const open=describeObject(splitter,{[name]:1}), shut=describeObject(splitter,{[name]:0})
    const branch=find(open,'outlet.'+name).direction, stem=find(open,'stem.'+name).position
    assert.ok(Math.sign(branch[0])===sign&&branch[2]>.8)
    close(dot(find(open,'tap.'+name).direction,branch),1)
    close(dot(find(shut,'tap.'+name).direction,branch),0)
    for (const pose of [open,shut,describeObject(splitter,{[name]:.4})]) {
      const reach=sub(find(pose,'tap.'+name).position,stem)
      close(Math.hypot(reach[0],reach[2]),s.lever*.7)
    }
    assert.ok(Math.abs(find(shut,'tap.'+name).position[0])>Math.abs(find(open,'tap.'+name).position[0]),'a shut lever points outwards')
    const other=name==='left'?'right':'left'
    assert.deepEqual(find(open,'tap.'+other),find(shut,'tap.'+other),'the taps are independent')
  }

  const lance=planObject('wateringLance'), l=lance.measures
  const flowing=find(describeObject(lance,{lever:1}),'lever'), stopped=find(describeObject(lance,{lever:0}),'lever')
  close(flowing.position[0],0)
  assert.ok(flowing.position[2]<l.valve[2]-.04,'an open lever lies back along the tube')
  close(stopped.position[2],l.valve[2])
  assert.ok(Math.abs(stopped.position[0])>.04,'a shut lever lies across the tube')
  const rose=find(describeObject(lance),'rose')
  close(rose.direction[0],Math.sin(l.neck))
  close(rose.direction[1],0)
  const foot=describeObject(lance).contacts.find(c=>c.id==='rose')
  close(foot.position[0],l.rose[0])
  close(foot.position[2],l.rose[2])
  close(l.rose[1],l.roseRadius)

  const coupling=planObject('hoseCoupling'), c=coupling.measures
  for (const screw of [0,.5,1]) {
    const pose=describeObject(coupling,{screw})
    close(pose.gap,screw*c.travel)
    close(pose.nutAngle,screw*c.turns*tau)
    close(find(pose,'hose.front').position[2],c.stub+pose.gap)
    close(find(pose,'hose.back').position[2],-c.stub)
    close(find(pose,'nut').position[2]-find(describeObject(coupling),'nut').position[2],pose.gap)
    close(pose.rigs.nut.origin[2]-pose.rigs.tail.origin[2],0,1e-9)
  }

  const key=planObject('tapKey'), k=key.measures, held=describeObject(key)
  close(find(held,'grip.-1').position[0],-find(held,'grip.1').position[0])
  same(find(held,'socket').direction,[0,0,1])
  close(find(held,'socket').position[2],k.shaft/2)
  assert.ok(k.socket/Math.SQRT2<k.axisY-.004,'the square socket leaves a wall inside the bell')
  assert.equal(held.contacts.length,3)
})

test('valve, bail and both pumps keep their pivots, rod lengths and strokes',()=>{
  const valve=planObject('footValve'), v=valve.measures
  let height=-Infinity
  for (const lever of [0,.25,.5,.75,1]) {
    const pose=describeObject(valve,{lever}), cord=find(pose,'cord')
    close(pose.lift,lever*v.lift)
    close(find(pose,'disc').position[1],v.seat+pose.lift)
    close(length(sub(cord.position,find(pose,'shaft').position)),Math.hypot(.014,v.arm))
    assert.ok(cord.position[1]>height,'pulling the cord raises the lever')
    height=cord.position[1]
    assert.equal(pose.contacts.length,4)
  }
  close(find(describeObject(valve),'suction').position[1],v.tail)

  const bucket=planObject('wellBucket'), w=bucket.measures
  const raised=find(describeObject(bucket,{bail:1}),'grip'), fallen=find(describeObject(bucket,{bail:0}),'grip')
  same(raised.position,[0,w.pivot[1]+w.bailRadius,0])
  assert.ok(fallen.position[1]<w.lip&&fallen.position[2]>w.topRadius,'the fallen bail hangs outside the staves below the rim')
  for (const bail of [0,.3,.7,1]) {
    const pose=describeObject(bucket,{bail})
    close(length(sub(find(pose,'grip').position,w.pivot)),w.bailRadius)
    close(pose.bailAngle,(1-bail)*w.rest)
    assert.equal(pose.resting,bail===0)
    assert.ok(find(pose,'hook').position[1]>find(pose,'grip').position[1]-.04)
  }
  assert.ok(w.bailRadius>w.topRadius+.008,'the bail clears the ears')

  const field=planObject('fieldSprayer'), f=field.measures
  let stroke=-Infinity, hand=Infinity
  const station=find(describeObject(field),'crosshead').position
  for (let step=0;step<=10;step++) {
    const pose=describeObject(field,{pump:step/10}), crank=find(pose,'crank'), head=find(pose,'crosshead')
    close(length(sub(head.position,crank.position)),f.rod)
    close(length(sub(crank.position,f.pivot)),f.crank)
    close(head.position[0],station[0])
    close(head.position[2],station[2])
    close(head.position[1]-station[1],pose.plunger)
    close(pose.leverAngle,f.throw*step/10)
    const grip=find(pose,'lever')
    close(length(sub(grip.position,f.pivot)),length(sub(f.grip,f.pivot)))
    assert.ok(pose.plunger>stroke&&grip.position[1]<hand,'pressing the handle down raises the plunger')
    assert.ok(grip.position[1]>.06,'the handle stays clear of the ground')
    stroke=pose.plunger
    hand=grip.position[1]
  }
  assert.ok(stroke>.02&&stroke<f.crank,'the stroke is set by the crank')
  assert.equal(describeObject(field).anchors.filter(a=>a.role==='mount').length,2)

  const pot=planObject('compressionSprayer'), p=pot.measures
  for (const pump of [0,.4,1]) {
    const pose=describeObject(pot,{pump}), handle=find(pose,'pump')
    close(pose.plunger,pump*p.stroke)
    same(handle.position,[0,p.handleY+pump*p.stroke,0])
  }
  // A knapsack has a harness, a side lever and a flat tank. The pot has one sling and a central plunger.
  assert.ok(f.tank[0]>f.tank[1]*1.5&&f.capacity>=3*p.capacity)
  assert.ok(!describeObject(pot).anchors.some(a=>a.id==='lever')&&find(describeObject(pot),'strap'))

  const can=planObject('dripCan'), d=can.measures
  close(describeObject(can,{valve:0}).flow,0)
  close(describeObject(can,{valve:1}).flow,1)
  assert.ok(describeObject(can,{valve:.5}).flow>.4&&describeObject(can,{valve:.5}).flow<.6)
  close(Math.abs(find(describeObject(can,{valve:0}),'key').direction[0]),1)
  close(Math.abs(find(describeObject(can,{valve:1}),'key').direction[2]),1)
  const drip=find(describeObject(can),'drip')
  same(drip.direction,[0,-1,0])
  assert.ok(drip.position[1]>.03&&drip.position[1]<d.cock[1]&&drip.position[2]>d.radius,'the drip falls clear in front of the vessel')
  assert.equal(describeObject(can).contacts.length,3)
  assert.ok(d.base>.1,'the vessel is raised on its stand')
})

test('each emitter builds named parts on its own rigs, grounded and consistent at near, mid and far',()=>{
  const materials=createMaterials({size:0})
  try {
    for (const kind of names) {
      const plan=planObject(kind,{seed:1993})
      let first,maximum=Infinity
      for (const lod of ['near','mid','far']) {
        const model=buildObject(plan,{lod,materials}), box=bounds(model), label=kind+' / '+lod
        assert.ok(box.min.y>=-.001&&box.min.y<=.001,label+' ground offset '+box.min.y)
        const extent=[...box.min.toArray(),...box.max.toArray()]
        first??=extent
        extent.forEach((v,i)=>assert.ok(Math.abs(v-first[i])<=.012,label+' bound '+i+' moved by '+(v-first[i])))
        assert.ok(model.stats.triangles<=maximum&&model.stats.triangles>0,label+' triangles')
        maximum=model.stats.triangles
        const ids=new Set(model.parts.map(p=>p.id))
        assert.equal(ids.size,model.parts.length,label+' unique parts')
        for (const id of catalogue[kind].parts) assert.ok(ids.has(id),label+' part '+id)
        for (const part of model.parts) assert.ok(slots.has(part.slot),label+' slot '+part.slot)
        const moving=new Set(model.group.children.map(mesh=>mesh.userData.rig).filter(rig=>rig!=='fixed'))
        assert.deepEqual([...moving].sort(),[...catalogue[kind].rigs].sort(),label+' moving batches')
        assert.ok(model.group.children.length>=2&&model.group.children.length<=14,label+' batches')
        // The nominal size covers the object as it rests.
        const size=box.max.clone().sub(box.min).toArray()
        size.forEach((v,i)=>assert.ok(v<=plan.size[i]+.02,label+' axis '+i+' measures '+v))
        model.dispose()
      }
    }
  } finally { materials.dispose() }
})

test('built mechanisms move only their own batches and never enter the ground',()=>{
  const materials=createMaterials({size:0})
  try {
    for (const kind of names) {
      const {controls}=catalogue[kind]
      const model=buildObject(planObject(kind),{lod:'mid',materials})
      const matrices=()=>new Map(model.group.children.map(mesh=>[mesh.name,mesh.matrix.elements.slice()]))
      for (const control of controls) {
        model.setState(Object.fromEntries(controls.map(c=>[c,c===control?0:model.plan.state[c]])))
        const before=matrices()
        // Part of the travel, because a full turn of a rotor or nut returns to its start.
        model.setState({[control]:.4})
        const after=matrices()
        let moved=0
        for (const mesh of model.group.children) {
          const changed=before.get(mesh.name).some((v,i)=>Math.abs(v-after.get(mesh.name)[i])>1e-6)
          if (mesh.userData.rig==='fixed') assert.ok(!changed,kind+' fixed batch moved with '+control)
          else if (changed) moved++
        }
        assert.ok(moved>0,kind+' '+control+' moves geometry')
      }
      for (const state of states(kind)) {
        model.setState(state)
        const box=bounds(model)
        assert.ok(box.min.y>=-.001,kind+' '+JSON.stringify(state)+' reaches '+box.min.y)
        assert.equal(model.pose.contacts.filter(c=>c.active).length,model.contacts.length)
      }
      model.dispose()
    }
  } finally { materials.dispose() }
})

test('the impact head works above its tripod and both sprayers hang straps and lances on real mounts',()=>{
  const materials=createMaterials({size:0})
  // Rest extent of one named part, read from the index range it owns in its batch.
  function extent(model,id) {
    const part=model.parts.find(p=>p.id===id)
    assert.ok(part,'missing part '+id)
    const geometry=model.group.getObjectByName(part.rig+'/'+part.slot).geometry, {position}=geometry.attributes
    const box=new Box3(), point=new Vector3()
    for (const i of new Set(geometry.index.array.slice(part.first,part.first+part.count))) box.expandByPoint(point.fromBufferAttribute(position,i))
    return box
  }
  const make=kind=>buildObject(planObject(kind),{lod:'near',materials})
  try {
    const impact=make('impactSprinkler'), i=impact.plan.measures
    const arm=extent(impact,'arm.bar'), bridge=extent(impact,'head.bridge'), trip=extent(impact,'head.trip')
    assert.ok(arm.max.z-arm.min.z>.19,'the arm is a hand long')
    assert.ok(bridge.max.y-i.pivot[1]>.11&&bridge.max.y<=impact.plan.size[1]+.001,'the bridge carries the pin above the chamber')
    assert.ok(arm.min.y>extent(impact,'head.nozzle').max.y,'the arm swings over the nozzle')
    assert.ok(extent(impact,'arm.hammer').max.x>bridge.max.x-.01,'the hammer reaches the bridge it strikes')
    for (const s of [-1,1]) {
      const tab=extent(impact,'bearing.tab.'+s), reach=Math.hypot((tab.min.x+tab.max.x)/2,(tab.min.z+tab.max.z)/2)
      assert.ok(tab.min.y>trip.min.y&&tab.max.y<trip.max.y,'the trip lever spans both sector tabs')
      assert.ok(reach>trip.min.x&&reach<trip.max.x&&tab.max.x<0,'the tabs stand in its path, opposite its middle position')
    }
    impact.dispose()

    const field=make('fieldSprayer'), f=field.plan.measures, bar=extent(field,'strap.bar')
    for (const s of [-1,1]) {
      const strap=extent(field,'strap.'+s), ring=extent(field,'strap.ring.'+s)
      assert.ok(strap.max.y>bar.min.y&&strap.min.y<ring.max.y+.006,'each strap runs from the bar to its D-ring')
      assert.ok(ring.min.z<f.tank[1]+.001&&ring.min.y>f.skirt,'the D-rings lie on the tank above the skirt')
    }
    assert.ok(extent(field,'lid.seal').max.y<=extent(field,'lid.rim').min.y+1e-4,'the lid closes on its seal')

    const pot=make('compressionSprayer'), q=pot.plan.measures, sling=extent(pot,'strap')
    for (const y of [.33,.07]) {
      const ring=extent(pot,'strap.ring.'+y), fold=extent(pot,'strap.fold.'+y)
      assert.ok(ring.min.x>q.radius-.002&&ring.min.x<q.radius+.004,'the sling loops lie flat on the shell')
      assert.ok(fold.max.y>ring.min.y&&fold.min.y<ring.max.y,'each end of the sling is folded round its loop')
      assert.ok(sling.max.y>fold.min.y&&sling.min.y<fold.max.y,'the webbing reaches both folds')
    }
    assert.ok(extent(pot,'head.wing.1').max.z>extent(pot,'head.cap').max.z+.01,'the wings stand proud of the cap')
    assert.ok(extent(pot,'head.seal').max.y<=extent(pot,'head.cap').min.y+1e-4,'the pump head closes on its seal')

    for (const model of [field,pot]) {
      const ferrule=extent(model,'lance.ferrule'), rest=extent(model,'lance.clip.rest'), lever=extent(model,'lance.lever')
      assert.ok(rest.max.y>ferrule.min.y&&rest.max.y<ferrule.max.y,model.plan.kind+' lance stands in its stirrup')
      assert.ok(lever.max.y>extent(model,'lance.stem').min.y&&lever.min.y<extent(model,'lance.grip').max.y,
        model.plan.kind+' lance lever lies along the grip up to the valve stem')
      model.dispose()
    }
  } finally { materials.dispose() }
})

test('wear gathers on grips and grime where water and soil collect',()=>{
  const materials=createMaterials({size:0,debug:'wear'})
  function rows(model,id) {
    const part=model.parts.find(p=>p.id===id)
    assert.ok(part,'missing part '+id)
    const geometry=model.group.getObjectByName(part.rig+'/'+part.slot).geometry, index=geometry.index.array
    const vertices=new Set(index.slice(part.first,part.first+part.count)), {position,wear}=geometry.attributes
    return Array.from(vertices,i=>({x:position.getX(i),y:position.getY(i),z:position.getZ(i),wear:wear.getX(i),dirt:wear.getY(i)}))
  }
  const spread=(list,key)=>Math.max(...list.map(p=>p[key]))-Math.min(...list.map(p=>p[key]))
  const make=kind=>buildObject(planObject(kind,{seed:1981,wear:.9}),{lod:'near',materials})
  try {
    const lance=make('wateringLance')
    assert.ok(spread(rows(lance,'handle.grip'),'wear')>.2,'the lance grip is polished in the middle')
    lance.dispose()
    const gun=make('hoseGun')
    assert.ok(Math.max(...rows(gun,'grip.mould').map(p=>p.wear))>.6,'the finger scallops are rubbed')
    gun.dispose()
    const bucket=make('wellBucket'), staves=rows(bucket,'staves')
    assert.ok(Math.max(...staves.map(p=>p.dirt))>.5&&Math.min(...staves.map(p=>p.dirt))<.2,'the staves are dark inside and clean at the rim')
    bucket.dispose()
    const can=make('dripCan')
    assert.ok(Math.min(...rows(can,'pad.0').map(p=>p.dirt))>.4,'the pads stand in the dirt')
    assert.ok(spread(rows(can,'handle'),'wear')>.2,'the strap handle is worn where it is held')
    can.dispose()
    const pot=make('compressionSprayer')
    assert.ok(spread(rows(pot,'tank'),'dirt')>.3,'the pot is dirtiest at its foot')
    pot.dispose()
  } finally { materials.dispose() }
})
