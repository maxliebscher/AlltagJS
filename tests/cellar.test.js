import test from 'node:test'
import assert from 'node:assert/strict'
import { Box3 } from 'three'
import { planObject, checkPlan, describeObject, buildObject, createMaterials, kinds, familyOf, collectionOf } from 'alltagjs'

const cellar=['wineBarrel','caskStand','woodenTub','grapeHotte','harvestHod','demijohn','bottleWasher','barrelTap',
  'cooperMallet','bungPuller','corkscrew','tastingCup','wineThief','fillingFunnel']
const controls={wineBarrel:['bung'],bottleWasher:['crank'],barrelTap:['turn'],bungPuller:['draw']}
const slots=new Set(['wood','zinc','steel','enamel','paint','rubber','cloth','brass','clay','glass','paper'])
const useful=new Set(['hand','mount','cargo','fill','outlet','support','joint','edge'])
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2]
const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2])
const close=(a,b,eps=1e-6,note='')=>assert.ok(Math.abs(a-b)<eps,`${note} ${a} differs from ${b}`)
const find=(pose,list,id)=>{
  const row=pose[list].find(r=>r.id===id)
  assert.ok(row,'missing '+list+' '+id)
  return row
}
function boundsOf(object) {
  object.group.updateMatrixWorld(true)
  const box=new Box3().setFromObject(object.group,true)
  return [...box.min.toArray(),...box.max.toArray()]
}
function withModel(kind,options,use) {
  const materials=createMaterials({size:0}),object=buildObject(planObject(kind),{materials,...options})
  try { return use(object) } finally { object.dispose(); materials.dispose() }
}

test('the cellar collection adds fourteen market kinds with unit controls',()=>{
  const slug=collectionOf('wineBarrel')
  assert.equal(typeof slug,'string')
  for (const kind of cellar) {
    assert.ok(kinds.includes(kind),kind+' is catalogued')
    assert.equal(familyOf(kind),'market')
    assert.equal(collectionOf(kind),slug)
    const plan=planObject(kind,{seed:7})
    assert.deepEqual(Object.keys(plan.state).filter(k=>k!=='up'),controls[kind]??[],kind+' controls')
    assert.deepEqual(JSON.parse(JSON.stringify(plan)),plan)
    assert.equal(checkPlan(JSON.parse(JSON.stringify(plan))).kind,kind)
    assert.ok(plan.size.every(v=>v>0&&v<2),kind+' has a hand or yard scale envelope')
    for (const key of controls[kind]??[]) {
      assert.equal(plan.state[key],0)
      assert.throws(()=>planObject(kind,{state:{[key]:1.01}}),RangeError)
      assert.throws(()=>planObject(kind,{state:{[key]:-.01}}),RangeError)
    }
    assert.throws(()=>planObject(kind,{state:{fold:.5}}),/control/)
  }
})

test('every kind rests on real contacts and offers an oriented anchor, a collision box and a working space',()=>{
  for (const kind of cellar) {
    const plan=planObject(kind),pose=describeObject(plan)
    const active=pose.contacts.filter(c=>c.active)
    assert.ok(active.length>0,kind+' needs a support')
    for (const c of active) close(c.position[1],0,1e-6,kind+' contact '+c.id)
    assert.ok(pose.anchors.some(a=>useful.has(a.role)),kind+' needs a usable anchor')
    assert.ok(pose.collision.length>0&&pose.spaces.length>0,kind+' needs collision and clearance')
    for (const row of [...pose.contacts,...pose.anchors,...pose.collision,...pose.spaces,...pose.surfaces]) {
      assert.ok(row.position.every(Number.isFinite),kind+' / '+row.id)
      close(Math.hypot(...row.direction),1,1e-9)
      close(dot(row.direction,row.up),0,1e-9)
    }
    for (const row of [...pose.collision,...pose.spaces]) assert.ok(row.size.every(v=>v>0),kind+' / '+row.id+' has a volume')
    const ids=pose.anchors.map(a=>a.id)
    assert.equal(new Set(ids).size,ids.length,kind+' anchor ids are unique')
    // Collision never reaches below the floor the object stands on.
    for (const row of pose.collision.filter(r=>r.rig==='fixed')) assert.ok(row.position[1]-row.size[1]*.5>-.002,kind+' / '+row.id)
  }
})

test('built models stand on the ground in every level and agree with their survey',()=>{
  const materials=createMaterials({size:0})
  try {
    for (const kind of cellar) {
      const plan=planObject(kind)
      let first,triangles=Infinity
      for (const lod of ['near','mid','far']) {
        const object=buildObject(plan,{lod,materials})
        try {
          const box=boundsOf(object)
          assert.ok(box.every(Number.isFinite),kind+'/'+lod)
          assert.ok(Math.abs(box[1])<=.001,`${kind}/${lod} ground ${box[1]}`)
          assert.ok(box[4]<=plan.size[1]+.02,`${kind}/${lod} height ${box[4]}`)
          first??=box
          box.forEach((v,i)=>assert.ok(Math.abs(v-first[i])<=.012,`${kind}/${lod} extent ${i}: ${v} vs ${first[i]}`))
          assert.ok(object.stats.triangles<=triangles&&object.stats.triangles>0,kind+'/'+lod+' triangle budget')
          triangles=object.stats.triangles
          for (const part of object.parts) assert.ok(slots.has(part.slot),kind+' slot '+part.slot)
          assert.equal(new Set(object.parts.map(p=>p.id)).size,object.parts.length,kind+' part ids')
          const rigs=new Set(object.parts.map(p=>p.rig))
          for (const rig of rigs) assert.ok(object.pose.rigs[rig],kind+' rig '+rig)
          // Every support point lies on the built footprint.
          for (const c of object.contacts.filter(c=>c.active)) {
            assert.ok(c.position[0]>=box[0]-.004&&c.position[0]<=box[3]+.004&&c.position[2]>=box[2]-.004&&c.position[2]<=box[5]+.004,
              `${kind}/${lod} contact ${c.id} leaves the footprint`)
          }
          for (const a of object.anchors) {
            assert.ok(a.position.every((v,i)=>v>=box[i]-.09&&v<=box[i+3]+.09),`${kind}/${lod} anchor ${a.id} is detached`)
          }
        } finally { object.dispose() }
      }
    }
  } finally { materials.dispose() }
})

test('moving kinds keep clear of the ground over their whole travel',()=>{
  for (const [kind,[key]] of Object.entries(controls)) withModel(kind,{},object=>{
    const meshes=object.group.children.slice()
    for (const t of [0,.125,.25,.5,.75,1,0]) {
      const pose=object.setState({[key]:t})
      assert.equal(pose.state[key],t)
      const box=boundsOf(object)
      assert.ok(box.every(Number.isFinite)&&box[1]>=-.001,`${kind} ${key}=${t} dips to ${box[1]}`)
      assert.ok(object.group.children.every((m,i)=>m===meshes[i]),'state changes reuse the buffers')
    }
    assert.ok(object.parts.some(p=>p.rig!=='fixed'),kind+' has moving geometry')
  })
})

test('the cask is coopered, bored and bunged, and its bung lifts clear',()=>{
  const plan=planObject('wineBarrel'),m=plan.measures,rest=describeObject(plan),open=describeObject(plan,{bung:1})
  const hole=find(rest,'anchors','bunghole'),tap=find(rest,'anchors','tap')
  close(hole.position[1],2*m.bilge)
  assert.ok(hole.direction[1]>.999&&tap.direction[2]>.999)
  assert.ok(tap.position[2]<m.length*.5&&tap.position[2]>m.length*.5-m.headInset,'the tap hole sits in the recessed head')
  assert.ok(tap.position[1]<m.bilge*.5,'the tap hole is low enough to drain the cask')
  close(find(open,'anchors','bung').position[1]-find(rest,'anchors','bung').position[1],m.bungLift)
  assert.deepEqual(find(open,'anchors','bunghole').position,hole.position)
  assert.equal(rest.bungOpen,false)
  assert.equal(open.bungOpen,true)
  assert.ok(m.bungLift>m.stave+.05,'the lifted bung clears the stave')
  withModel('wineBarrel',{},object=>{
    const ids=object.parts.map(p=>p.id)
    assert.equal(ids.filter(id=>/^stave\.\d+$/.test(id)).length,25)
    // The bung stave is cut around a real hole, as wide and as long as the bung.
    for (const s of [-1,1]) {
      const cheek=object.parts.find(p=>p.id==='stave.bung.cheek.'+s)
      close(cheek.max[2]-cheek.min[2],2*m.bungRadius,1e-6)
      assert.ok(Math.min(Math.abs(cheek.min[0]),Math.abs(cheek.max[0]))<1e-6,'cheeks meet on the centre line at both ends of the hole')
    }
    assert.ok(ids.includes('stave.bung.front')&&ids.includes('stave.bung.back'))
    assert.equal(ids.filter(id=>/^hoop\.(bilge|quarter|head)\./.test(id)).length,6)
    assert.equal(ids.filter(id=>id.startsWith('chock.')).length,2)
    const plug=object.parts.find(p=>p.id==='bung.plug')
    assert.equal(plug.rig,'bung')
    assert.ok(plug.min[1]<m.bung[1]-m.stave&&plug.max[1]>m.bung[1],'the plug passes through the stave')
    assert.ok(plug.max[0]<=m.bungRadius+.004&&plug.max[0]>=m.bungRadius-.004,'the plug fits the bung hole')
    // The bilge is the widest and lowest part of the staves.
    const bottom=object.parts.find(p=>p.id==='stave.19'),end=object.parts.find(p=>p.id==='head.front.0')
    close(bottom.min[1],0,1e-6)
    assert.ok(end.max[2]<m.length*.5-.02,'heads are set back behind the chime')
  })
})

test('the stand cradles the cask on its saddles and takes the wedges on its board',()=>{
  const cask=planObject('wineBarrel').measures,stand=planObject('caskStand'),m=stand.measures,pose=describeObject(stand)
  const radiusAt=z=>cask.head+(cask.bilge-cask.head)*(1-(z/(cask.length*.5))**2)
  const cradle=find(pose,'anchors','cradle')
  assert.equal(cradle.role,'cargo')
  close(cradle.position[1]+cask.bilge,m.axisY)
  const inner=m.cradleZ-m.bearer[2]*.5,gap=m.saddleRadius-radiusAt(inner)
  assert.ok(gap>=0&&gap<.002,'the saddle bears on the staves without cutting into them: '+gap)
  for (const z of cask.hoopZ) assert.ok(Math.abs(z-m.cradleZ)>m.bearer[2]*.5+.02,'bearers sit between the hoops')
  assert.ok(m.axisY-Math.sqrt(cask.bilge**2-m.railX**2)>m.railTop,'the rails pass under the bilge')
  assert.ok(cask.chock[1]<=m.board[0]*.5&&cask.chock[2]<=m.board[2],'both wedges land on the board')
  close(find(pose,'surfaces','board').position[1],m.saddleY)
  assert.equal(pose.contacts.length,4)
  assert.ok(find(pose,'spaces','load').size[2]>=cask.length)
  withModel('caskStand',{},object=>{
    for (const s of [-1,1]) {
      const bearer=object.parts.find(p=>p.id==='bearer.'+s)
      close(bearer.max[1],m.bearer[1],.002)
      close(bearer.min[1],0,.001)
      for (const f of [-1,1]) {
        const tenon=object.parts.find(p=>p.id===`rail.tenon.${s}.${f}`),tusk=object.parts.find(p=>p.id===`rail.tusk.${s}.${f}`)
        assert.ok(Math.max(Math.abs(tenon.min[2]),Math.abs(tenon.max[2]))>m.cradleZ+m.bearer[2]*.5,'the tenon passes right through the bearer')
        const tuskZ=(tusk.min[2]+tusk.max[2])*.5
        assert.ok(Math.abs(tuskZ)>m.cradleZ+m.bearer[2]*.5&&Math.abs(tuskZ)<Math.abs(tenon.min[2]+tenon.max[2])*.5+.06,'the tusk locks outside the bearer')
        assert.ok(tusk.min[1]<tenon.min[1]&&tusk.max[1]>tenon.max[1],'the tusk passes through the tenon')
      }
    }
  })
})

test('harvest vessels are carried where their anchors say',()=>{
  const tub=planObject('woodenTub'),tubPose=describeObject(tub)
  for (const s of [-1,1]) {
    const grip=find(tubPose,'anchors','handle.'+s)
    assert.ok(grip.position[1]>tub.measures.height&&grip.position[1]<tub.measures.height+tub.measures.earRise)
    assert.ok(s*grip.position[0]>tub.measures.top[0]*.5-tub.measures.wall&&s*grip.direction[0]>.999)
  }
  assert.ok(find(tubPose,'anchors','load').position[1]<find(tubPose,'anchors','mouth').position[1])
  withModel('woodenTub',{},object=>{
    const g=tub.measures.grip
    for (const s of [-1,1]) {
      const crown=object.parts.find(p=>p.id===`ear.${s}.crown`),foot=object.parts.find(p=>p.id===`ear.${s}.foot`)
      close(crown.max[1],tub.measures.height+tub.measures.earRise,1e-6)
      close(foot.min[1],tub.measures.height,1e-6,'the ear continues its stave')
      close(crown.min[1]-foot.max[1],g[1],1e-6,'the slot is as tall as the grip')
      const [a,c]=[-1,1].map(f=>object.parts.find(p=>p.id===`ear.${s}.cheek.${f}`))
      assert.ok(Math.max(a.min[2],c.min[2])-Math.min(a.max[2],c.max[2])>g[0]*.6,'an open hand slot between the cheeks')
    }
    assert.equal(object.parts.filter(p=>/^hoop\.\d$/.test(p.id)).length,3)
  })

  const hotte=planObject('grapeHotte'),h=hotte.measures,hottePose=describeObject(hotte)
  assert.ok(h.top[1]>h.top[2]&&h.bottom[1]>h.bottom[2],'the belly is deeper than the flat back')
  for (const s of [-1,1]) {
    const strap=find(hottePose,'anchors','strap.'+s)
    assert.ok(strap.position[2]>h.bottom[2]&&strap.direction[2]>.999,'straps hang on the wearer side')
    close(strap.position[0],s*h.strapX)
  }
  withModel('grapeHotte',{},object=>{
    const box=boundsOf(object)
    close(box[4],h.height+h.backRise,.002,'raised back')
    for (const s of [-1,1]) {
      const strap=object.parts.find(p=>p.id==='strap.'+s),plate=object.parts.find(p=>p.id==='strap.plate.top.'+s)
      assert.equal(strap.slot,'cloth')
      assert.ok(strap.max[1]>plate.min[1]&&strap.max[1]<plate.max[1],'the strap ends under its riveted plate')
      close(strap.max[2],find(hottePose,'anchors','strap.'+s).position[2],.004)
    }
  })

  const hod=planObject('harvestHod'),d=hod.measures,hodPose=describeObject(hod)
  const grips=hodPose.anchors.filter(a=>a.id.startsWith('grip.'))
  assert.equal(grips.length,4)
  for (const grip of grips) {
    close(grip.position[1],d.poleY)
    assert.ok(Math.abs(grip.position[0])>d.bottomRadius+.4&&Math.abs(grip.position[0])<d.poleLength*.5)
  }
  assert.equal(hodPose.spaces.filter(s=>s.id.startsWith('bearer.')).length,2)
  withModel('harvestHod',{},object=>{
    for (const f of [-1,1]) {
      const pole=object.parts.find(p=>p.id==='pole.'+f)
      close(pole.max[0]-pole.min[0],d.poleLength,.001)
      for (const s of [-1,1]) {
        const eye=object.parts.find(p=>p.id===`lug.eye.${s}.${f}`)
        for (const i of [1,2]) assert.ok(eye.min[i]<pole.min[i]&&eye.max[i]>pole.max[i],'each eye encircles its pole')
      }
    }
  })
})

test('the demijohn keeps its glass inside a woven cover that simplifies with distance',()=>{
  const plan=planObject('demijohn'),m=plan.measures
  assert.ok(m.cover>m.radius&&m.lip>m.coverTop)
  withModel('demijohn',{},near=>{
    assert.ok(near.parts.filter(p=>p.id.startsWith('cover.course.')).length>=20,'woven courses')
    assert.ok(near.parts.filter(p=>p.id.startsWith('cover.stake.')).length>=24,'upright stakes')
    const glass=near.parts.find(p=>p.id==='glass.balloon'),collar=near.parts.find(p=>p.id==='cover.collar')
    assert.equal(glass.slot,'glass')
    close(glass.max[0],m.radius,.001)
    assert.ok(glass.max[1]>collar.max[1]+.08,'the neck stands out of the cover')
    assert.ok(glass.min[1]>.01,'the foot coil keeps the glass off the floor')
    const widest=Math.max(...near.parts.filter(p=>p.id.startsWith('cover.course.')).map(p=>p.max[0]))
    assert.ok(widest>m.radius+.008&&widest<m.cover+.004,'the weave wraps the widest part of the glass')
  })
  withModel('demijohn',{lod:'far'},far=>{
    assert.ok(far.parts.some(p=>p.id==='cover.shell')&&!far.parts.some(p=>p.id.startsWith('cover.course.')))
  })
})

test('one turn of the washer crank spins the brush four times the other way',()=>{
  const plan=planObject('bottleWasher'),m=plan.measures
  close(m.gear[0]+m.pinion[0],m.spindleY-m.crankY,1e-9,'pitch circles touch')
  close(m.gear[1]/m.pinion[1],m.ratio)
  close(m.gear[0]/m.gear[1],m.pinion[0]/m.pinion[1],1e-9,'both wheels share one tooth pitch')
  const axis=[(m.gripX[0]+m.gripX[1])*.5,m.crankY,0]
  for (const t of [0,.1,.25,.5,.75,1]) {
    const pose=describeObject(plan,{crank:t}),grip=find(pose,'anchors','crank')
    close(dist(grip.position,axis),m.armRadius,1e-9,'the grip keeps its radius')
    assert.ok(grip.position[1]>.03,'the grip clears the floor')
    close(pose.brushAngle,m.ratio*pose.crankAngle)
    close(pose.crankAngle,2*Math.PI*t)
    assert.deepEqual(find(pose,'anchors','brush').position,find(describeObject(plan),'anchors','brush').position)
  }
  const early=describeObject(plan,{crank:.1})
  assert.ok(early.rigs.crank.y[2]*early.rigs.brush.y[2]<0,'meshing spur wheels counter-rotate')
  assert.ok(find(describeObject(plan),'spaces','bottle').position[0]<m.brush[0],'bottles are offered from the brush end')
  withModel('bottleWasher',{},object=>{
    const ids=object.parts.map(p=>p.id)
    assert.equal(ids.filter(id=>id.startsWith('gear.tooth.')).length,m.gear[1])
    assert.equal(ids.filter(id=>id.startsWith('pinion.tooth.')).length,m.pinion[1])
    assert.equal(object.parts.find(p=>p.id==='gear.wheel').rig,'crank')
    assert.equal(object.parts.find(p=>p.id==='pinion.wheel').rig,'brush')
    assert.equal(object.parts.find(p=>p.id==='brush.bristle').rig,'brush')
    const brush=object.parts.find(p=>p.id==='brush.bristle'),tray=object.parts.find(p=>p.id==='tray.floor')
    assert.ok(brush.min[0]>tray.min[0]&&brush.max[0]<tray.max[0]&&brush.min[1]>tray.max[1],'the brush drips into the tray')
  })
})

test('the tap rests on tail and spout while its key makes a quarter turn about the plug',()=>{
  const plan=planObject('barrelTap'),shut=describeObject(plan),open=describeObject(plan,{turn:1})
  for (const pose of [shut,describeObject(plan,{turn:.4}),open]) {
    for (const id of ['shank','spout']) close(find(pose,'contacts',id).position[1],0,1e-9)
    close(dot(pose.rigs.key.y,pose.rigs.tap.y),1,1e-9,'the key turns about the plug axis')
    close(dist(pose.rigs.key.origin,pose.rigs.tap.origin),0,1e-12,'the plug stays seated in the body')
  }
  close(dot(find(shut,'anchors','key').direction,find(open,'anchors','key').direction),0,1e-9)
  assert.ok(Math.abs(find(shut,'anchors','key').direction[0])>.999,'shut, the wing lies across the flow')
  close(dist(find(shut,'anchors','key').position,find(open,'anchors','key').position),0,1e-9)
  assert.equal(shut.opening,0)
  close(open.opening,1)
  const inlet=find(shut,'anchors','inlet'),spout=find(shut,'anchors','spout')
  assert.ok(inlet.direction[2]<-.9&&spout.direction[1]<-.9,'wine runs from the shank down through the spout')
  assert.ok(inlet.position[2]<spout.position[2])
  withModel('barrelTap',{},object=>{
    assert.deepEqual(new Set(object.parts.map(p=>p.rig)),new Set(['tap','key']))
    const wing=object.parts.find(p=>p.id==='key.wing'),body=object.parts.find(p=>p.id==='body')
    assert.ok(wing.min[1]>body.max[1]&&wing.max[0]-wing.min[0]>3*(wing.max[2]-wing.min[2]),'a flat wing above the body')
  })
})

test('the bung puller draws its screw up through the bridge by the pitch of the nut',()=>{
  const plan=planObject('bungPuller'),m=plan.measures,rest=describeObject(plan),drawn=describeObject(plan,{draw:1})
  close(rest.pitch*m.turns,m.travel)
  close(find(rest,'anchors','screw').position[1],m.tip)
  assert.ok(m.tip>0,'the screw point stays above the floor at rest')
  close(find(drawn,'anchors','screw').position[1],m.tip+m.travel)
  close(find(drawn,'anchors','handle').position[1]-find(rest,'anchors','handle').position[1],m.travel)
  close(find(drawn,'anchors','nut').position[1],find(rest,'anchors','nut').position[1],1e-9,'the nut stays seated on the hub')
  assert.deepEqual(drawn.rigs.spindle.x,rest.rigs.spindle.x,'the spindle rises without turning')
  const part=describeObject(plan,{draw:.25/m.turns})
  close(dot(part.rigs.nut.x,rest.rigs.nut.x),0,1e-9,'a quarter turn of the nut')
  close(part.lift,m.travel*.25/m.turns)
  assert.ok(find(drawn,'anchors','screw').position[1]+m.screw[1]<m.crown-.015,'the screw stops below the bridge')
  assert.equal(rest.contacts.filter(c=>c.active).length,2)
  withModel('bungPuller',{},object=>{
    assert.deepEqual(new Set(object.parts.map(p=>p.rig)),new Set(['fixed','spindle','nut']))
    const core=object.parts.find(p=>p.id==='screw.core'),thread=object.parts.find(p=>p.id==='screw.thread')
    close(core.min[1],m.tip,1e-6)
    assert.ok(thread.max[0]>core.max[0],'the thread stands proud of the core')
  })
})

test('hand tools lie the way they are put down',()=>{
  const mallet=planObject('cooperMallet'),mm=mallet.measures,malletPose=describeObject(mallet)
  assert.ok(find(malletPose,'anchors','grip').position[2]>mm.head[2]*.5+.15,'the grip is well down the handle')
  close(find(malletPose,'anchors','grip').position[1],mm.axisY)
  withModel('cooperMallet',{},object=>{
    const head=object.parts.find(p=>p.id==='head'),handle=object.parts.find(p=>p.id==='handle')
    for (const s of [-1,1]) {
      const band=object.parts.find(p=>p.id==='band.'+s)
      close(band.min[1],0,1e-6,'the mallet rests on its bands')
      assert.ok(band.min[1]<head.min[1]&&band.max[1]>head.max[1]&&band.slot==='steel')
    }
    assert.ok(handle.min[2]<head.min[2]&&handle.max[2]>head.max[2]+.25,'the handle is wedged right through the head')
  })

  const screw=planObject('corkscrew'),screwPose=describeObject(screw),worm=find(screwPose,'anchors','worm')
  assert.ok(worm.direction[1]<0&&worm.direction[2]>.98,'the worm slopes down to the floor')
  assert.ok(worm.position[1]>0&&worm.position[1]<screw.measures.handle[1])
  close(dist(worm.position,find(screwPose,'anchors','grip').position),screw.measures.reach)
  withModel('corkscrew',{},object=>{
    const coil=object.parts.find(p=>p.id==='worm'),handle=object.parts.find(p=>p.id==='handle')
    close(handle.min[1],0,1e-6)
    assert.ok(coil.min[1]>-.0005&&coil.min[1]<.0008,'the last full coil touches down: '+coil.min[1])
    const width=coil.max[0]-coil.min[0]
    assert.ok(width>2*screw.measures.worm[1]&&width<2*(screw.measures.worm[1]+screw.measures.worm[2])+.001,'an open helix, not a rod')
  })

  const thief=planObject('wineThief'),t=thief.measures,thiefPose=describeObject(thief)
  close(dist(find(thiefPose,'anchors','tip').position,find(thiefPose,'anchors','thumb').position),t.length)
  assert.ok(find(thiefPose,'anchors','tip').direction[2]<-.999)
  for (const c of thiefPose.contacts) {
    const s=c.position[2]+t.length*.5
    assert.ok(s>=t.bulb[1]-1e-9&&s<=t.bulb[2]+1e-9,'it lies on its chamber')
  }
  assert.ok(t.bore<t.tip&&t.tip<t.tube&&t.tube<t.bulb[0])

  const cup=planObject('tastingCup'),c=cup.measures,cupPose=describeObject(cup)
  assert.ok(find(cupPose,'anchors','handle').position[0]>c.radius&&find(cupPose,'anchors','sip').position[0]<0)
  close(find(cupPose,'anchors','mouth').position[1],c.lip)
  withModel('tastingCup',{},object=>{
    const bowl=object.parts.find(p=>p.id==='bowl.open')
    close(bowl.max[1],c.lip,1e-6)
    close(bowl.max[0],c.radius,1e-6)
    assert.equal(object.parts.filter(p=>p.id.startsWith('boss.')).length,12)
  })
})

test('the funnel lies on rim and spout with both ends open to the same axis',()=>{
  const plan=planObject('fillingFunnel'),m=plan.measures,pose=describeObject(plan)
  const mouth=find(pose,'anchors','mouth'),spout=find(pose,'anchors','spout')
  close(dist(mouth.position,spout.position),m.length)
  close(dot(mouth.direction,spout.direction),-1,1e-9)
  assert.ok(mouth.direction[1]>0&&mouth.direction[2]>0&&mouth.position[1]>spout.position[1])
  close(spout.position[1],m.spout[0]*mouth.direction[2],1e-9,'the spout tip lies on the floor')
  close(mouth.position[1],m.rim*mouth.direction[2],1e-9,'the rim lies on the floor')
  assert.ok(find(pose,'contacts','rim').position[2]>find(pose,'contacts','spout').position[2])
  const handle=find(pose,'anchors','handle')
  assert.ok(handle.position[1]>mouth.position[1]*.8&&handle.up[1]>.9,'the handle is uppermost')
  withModel('fillingFunnel',{},object=>{
    const body=object.parts.find(p=>p.id==='body.open')
    close(body.min[1],0,.0005)
    close(body.max[0],m.rim,1e-6)
    assert.ok(object.parts.some(p=>p.id==='strainer'&&p.slot==='brass'))
    assert.ok(object.parts.some(p=>p.id==='spout.vent'))
  })
})
