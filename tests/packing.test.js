import test from 'node:test'
import assert from 'node:assert/strict'
import { Box3 } from 'three'
import { planObject, describeObject, checkPlan, buildObject, createMaterials, kinds, familyOf, collectionOf,
  stack, placeSet } from 'alltagjs'

const packing=['potatoSack','coalSack','refuseSack','flourSack','splitLogs','boxStrap','strawBale','sackScale',
  'seedPacket','burlapRoll','paperBag','twineSpool','butterPaperRoll','eggCarton']
const controls={sackScale:['load'],twineSpool:['turn'],butterPaperRoll:['lift','turn'],eggCarton:['lid']}
const slots=new Set(['wood','zinc','steel','enamel','paint','rubber','cloth','brass','clay','earth','paper'])
const tau=Math.PI*2
const close=(a,b,eps=1e-9)=>assert.ok(Math.abs(a-b)<=eps,a+' vs '+b)
const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2])
const at=(f,[x,y,z])=>[0,1,2].map(i=>f.origin[i]+x*f.x[i]+y*f.y[i]+z*f.z[i])
const named=(pose,id)=>pose.anchors.find(a=>a.id===id)

/** [minX,minY,minZ,maxX,maxY,maxZ] of the posed model. */
function bounds(object) {
  object.group.updateMatrixWorld(true)
  const box=new Box3().setFromObject(object.group,true)
  return [...box.min.toArray(),...box.max.toArray()]
}
/** Extent of one named part after its rig transform. */
function partBox(object,id) {
  const part=object.parts.find(p=>p.id===id)
  assert.ok(part,object.plan.kind+' lacks part '+id)
  const f=object.pose.rigs[part.rig],min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity]
  for (let c=0;c<8;c++) {
    const p=at(f,[c&1?part.max[0]:part.min[0],c&2?part.max[1]:part.min[1],c&4?part.max[2]:part.min[2]])
    for (let i=0;i<3;i++) {
      min[i]=Math.min(min[i],p[i])
      max[i]=Math.max(max[i],p[i])
    }
  }
  return {min,max,rig:part.rig,slot:part.slot}
}
const ids=(object,prefix)=>object.parts.filter(p=>p.id.startsWith(prefix)).map(p=>p.id)
function withMaterials(run) {
  const materials=createMaterials({size:0})
  const made=[]
  const build=(kind,{lod='near',...options}={})=>{
    const object=buildObject(planObject(kind,{seed:1981,...options}),{lod,materials})
    made.push(object)
    return object
  }
  try { run(build) } finally {
    for (const object of made) object.dispose()
    materials.dispose()
  }
}

test('the packing collection adds fourteen market kinds with unit controls only',()=>{
  const slug=collectionOf(packing[0])
  assert.ok(slug,'collection kinds report their owner')
  assert.equal(collectionOf('sack'),undefined)
  for (const kind of packing) {
    assert.ok(kinds.includes(kind),kind)
    assert.equal(familyOf(kind),'market')
    assert.equal(collectionOf(kind),slug)
    const plan=planObject(kind,{seed:7})
    assert.deepEqual(checkPlan(JSON.parse(JSON.stringify(plan))),plan)
    assert.deepEqual(Object.keys(plan.state).filter(k=>k!=='up').sort(),controls[kind]??[],kind)
    for (const key of controls[kind]??[]) {
      assert.throws(()=>planObject(kind,{state:{[key]:1.01}}),RangeError)
      assert.throws(()=>planObject(kind,{state:{[key]:-.01}}),RangeError)
    }
    assert.throws(()=>planObject(kind,{state:{distance:1}}),/control/)
    assert.ok(plan.size.every(v=>v>0)&&!plan.measures.panels)
    for (const [key,v] of Object.entries(plan.measures)) {
      assert.ok(Number.isFinite(v)||Array.isArray(v)&&[2,3].includes(v.length)&&v.every(Number.isFinite),kind+'.'+key)
    }
  }
})

test('every kind builds named parts on the ground and keeps one envelope across levels',()=>withMaterials(build=>{
  for (const kind of packing) {
    let first,triangles=Infinity
    for (const lod of ['near','mid','far']) {
      const object=build(kind,{lod}),{plan}=object,tag=kind+'/'+lod
      assert.ok(object.parts.length>0,tag)
      assert.equal(new Set(object.parts.map(p=>p.id)).size,object.parts.length,tag)
      for (const mesh of object.group.children) {
        assert.ok(slots.has(mesh.userData.slot),tag+' slot '+mesh.userData.slot)
        assert.ok(Object.hasOwn(object.pose.rigs,mesh.userData.rig),tag+' rig '+mesh.userData.rig)
        assert.ok(mesh.geometry.attributes.position.array.every(Number.isFinite),tag)
        assert.ok(mesh.geometry.index.count>0,tag)
      }
      const box=bounds(object)
      assert.ok(Math.abs(box[1])<=.001,tag+' rests at '+box[1])
      assert.ok(box[4]<=plan.size[1]+.02,tag+' height '+box[4])
      first??=box
      box.forEach((v,i)=>assert.ok(Math.abs(v-first[i])<=.012,tag+' envelope '+i+' moved '+(v-first[i])))
      assert.ok(object.stats.triangles<=triangles,tag+' triangles')
      triangles=object.stats.triangles
      if (lod==='near'&&!controls[kind]) {
        assert.ok(object.stats.drawCalls>=2&&object.stats.drawCalls<=5,tag+' batches '+object.stats.drawCalls)
      }
    }
  }
}))

test('contacts bear on built geometry and every anchor and collision box sits on the object',()=>withMaterials(build=>{
  for (const kind of packing) {
    const object=build(kind),pose=object.pose,box=bounds(object)
    const within=(p,grow)=>p.every((v,i)=>v>=box[i]-grow&&v<=box[i+3]+grow)
    const active=pose.contacts.filter(c=>c.active)
    assert.ok(active.length>=1,kind+' needs a support')
    for (const {id,position:[x,y,z]} of active) {
      close(y,0)
      const bearing=object.parts.some(p=>p.rig==='fixed'&&p.min[1]<=.003&&
        x>=p.min[0]-.02&&x<=p.max[0]+.02&&z>=p.min[2]-.02&&z<=p.max[2]+.02)
      assert.ok(bearing,kind+' contact '+id+' has nothing standing on it')
    }
    assert.ok(pose.anchors.some(a=>['hand','cargo','load'].includes(a.role)),kind+' needs a usable anchor')
    for (const a of pose.anchors) {
      close(Math.hypot(...a.direction),1,1e-9)
      close(a.direction.reduce((s,v,i)=>s+v*a.up[i],0),0,1e-9)
      assert.ok(within(a.position,.06),kind+' anchor '+a.id+' floats off the object')
    }
    assert.ok(pose.collision.length>=1,kind)
    for (const c of pose.collision) {
      assert.ok(c.size.every(v=>v>0)&&within(c.position,.05),kind+' collision '+c.id)
    }
    assert.ok(pose.spaces.some(s=>s.id==='operate'&&s.size.every(v=>v>0)),kind+' needs an operating space')
  }
}))

test('a sack on the hook draws rod, pointer and hook down the same travel',()=>withMaterials(build=>{
  const plan=planObject('sackScale'),m=plan.measures,rest=describeObject(plan)
  assert.equal(rest.reading,0)
  const feet=rest.contacts.map(c=>c.position)
  assert.equal(feet.length,3)
  // The plumb line of the hook falls inside the triangle of the feet.
  const turn=(a,b)=>(b[0]-a[0])*(0-a[2])-(b[2]-a[2])*(0-a[0])
  const sides=feet.map((p,i)=>Math.sign(turn(p,feet[(i+1)%3])))
  assert.ok(sides.every(s=>s===sides[0]&&s!==0))
  feet.forEach((foot,i)=>{
    // Each pole frame runs from its foot to its pin under the head.
    const length=rest.collision.find(c=>c.id==='leg.'+i).size[1],top=at(rest.rigs['leg.'+i],[foot[0],length,foot[2]])
    close(Math.hypot(top[0],top[2]),m.headRadius,1e-9)
    close(top[1],m.apex[1]-.02,1e-9)
    close(Math.hypot(foot[0],foot[2]),m.footRadius,1e-9)
  })
  for (const load of [0,.2,.5,1]) {
    const pose=describeObject(plan,{load}),hook=named(pose,'hook'),pointer=named(pose,'pointer')
    close(hook.position[1],m.hook[1]-load*m.travel)
    close(pointer.position[1],m.pointerY-load*m.travel)
    close(pose.reading,load*m.capacity)
    close(pose.extension,load*m.travel)
    close(pose.rigs.draw.x[0],1)
    close(pose.rigs.draw.y[1],1)
    assert.ok(hook.direction[1]<-.999,'the load hangs straight down')
    assert.ok(pointer.position[1]<m.bodyTop&&pointer.position[1]>m.bodyBottom)
    assert.deepEqual(named(pose,'eye'),named(rest,'eye'))
  }
  const object=build('sackScale'),part=id=>object.parts.find(p=>p.id===id)
  for (const id of ['draw.rod','draw.pointer','draw.pointer.stud','draw.swivel','draw.hook']) assert.equal(part(id).rig,'draw',id)
  for (const id of ['balance.case','balance.face','head.plate','leg.0.pole']) assert.equal(part(id).rig,'fixed',id)
  assert.ok(part('draw.rod').max[1]-m.travel>m.bodyBottom+.01,'the rod stays in its bush at full load')
  close(part('draw.hook').min[1],m.hook[1]-.009,.004)
  const face=part('balance.face')
  assert.ok(m.pointerY+.004<face.max[1]&&m.pointerY-m.travel-.004>face.min[1],'the pointer never leaves the brass face')
  assert.equal(ids(object,'balance.tick.').length,11)
  object.setState({load:1})
  assert.ok(partBox(object,'draw.hook').min[1]>.5&&bounds(object)[1]>=-.001)
  close(partBox(object,'draw.pointer').max[1],partBox(object,'draw.pointer').min[1]+.004,.0005)
}))

test('the egg carton lid swings on its back fold, clears the eggs and stays off the ground',()=>withMaterials(build=>{
  const object=build('eggCarton',{state:{lid:0}}),m=object.plan.measures,cells=m.grid[0]*m.grid[1]
  const lid=partBox(object,'lid.shell'),deck=partBox(object,'tray.deck'),tab=partBox(object,'lid.latch')
  close(lid.min[1],deck.max[1],.001)
  assert.equal(lid.rig,'lid')
  const eggs=ids(object,'egg.'),{empty}=object.pose
  assert.equal(eggs.length,cells-1)
  assert.equal(object.pose.eggs,cells-1)
  assert.ok(empty>=0&&empty<cells&&!eggs.includes('egg.'+empty))
  assert.equal(ids(object,'tray.cup.').length,cells)
  for (const id of eggs) {
    const egg=partBox(object,id),cup=partBox(object,'tray.cup.'+id.slice(4))
    assert.ok(egg.max[1]<lid.max[1]-.004,id+' touches the closed lid')
    assert.ok(egg.min[1]>0&&egg.min[1]<.004,id+' stands in its cup')
    assert.ok(egg.min[0]>cup.min[0]&&egg.max[0]<cup.max[0]&&egg.min[2]>cup.min[2]&&egg.max[2]<cup.max[2],id)
    close(cup.min[1],0,1e-6)
  }
  for (const s of [-1,1]) {
    const nub=partBox(object,'tray.nub.'+s)
    assert.ok(nub.min[0]>tab.min[0]&&nub.max[0]<tab.max[0]&&nub.min[1]>tab.min[1]&&nub.max[1]<tab.max[1])
    assert.ok(nub.max[2]>tab.max[2],'the nub buttons through the flap')
  }
  const hinge=named(object.pose,'hinge').position,radius=dist(named(object.pose,'latch').position,hinge)
  const grid=object.pose.anchors.filter(a=>a.role==='cargo').map(a=>a.position)
  assert.equal(grid.length,cells)
  close(dist(grid[0],grid[1]),m.pitch)
  close(dist(grid[0],grid[m.grid[0]]),m.pitch)
  for (let i=0;i<=20;i++) {
    const pose=object.setState({lid:i/20})
    close(pose.lidAngle,i/20*m.openAngle)
    close(dist(named(pose,'latch').position,hinge),radius,1e-9)
    assert.deepEqual(pose.anchors.filter(a=>a.role==='cargo').map(a=>a.position),grid)
    assert.ok(bounds(object)[1]>=-.001,'lid through the ground at '+i/20)
  }
  // Thrown right back, the whole lid lies behind its fold and the eggs are free.
  const open=partBox(object,'lid.shell')
  assert.ok(open.max[2]<=hinge[2]+.002&&open.min[1]>0)
}))

test('the paper roll turns on its axle while the tear bar lifts clear on its own hinge',()=>withMaterials(build=>{
  const object=build('butterPaperRoll'),m=object.plan.measures
  const roll=partBox(object,'roll.paper'),left=partBox(object,'cheek.-1'),right=partBox(object,'cheek.1')
  const axle=partBox(object,'roll.axle')
  assert.ok(left.max[0]<roll.min[0]&&roll.max[0]<right.min[0],'the roll hangs between the cheeks')
  assert.ok(axle.min[0]<left.min[0]&&axle.max[0]>right.max[0],'the axle passes through both cheeks')
  assert.ok(roll.min[1]>partBox(object,'base.board').max[1]+.02,'the roll turns clear of the board')
  assert.ok(left.max[1]>m.axle[1]&&left.min[1]<m.axle[1],'the cheeks reach the axle')
  for (const id of ['roll.paper','roll.axle','roll.plug.1','roll.plug.-1.key']) assert.equal(partBox(object,id).rig,'roll',id)
  for (const id of ['blade.edge','blade.bar','blade.arm.1','blade.tab']) assert.equal(partBox(object,id).rig,'blade',id)
  assert.equal(partBox(object,'web').rig,'fixed')
  for (const turn of [0,.25,.5,1]) {
    const pose=object.setState({turn})
    at(pose.rigs.roll,m.axle).forEach((v,i)=>close(v,m.axle[i]))
    close(pose.payout,turn*tau*m.radius)
  }
  // Drawing paper towards the operator carries the top of the roll forward.
  close(object.setState({turn:.25}).rigs.roll.y[2],1)
  const pivot=named(object.pose,'hinge').position
  const reach=dist(named(object.setState({turn:0,lift:0}),'edge').position,pivot)
  let height=-Infinity
  for (let i=0;i<=10;i++) {
    const pose=object.setState({lift:i/10}),edge=named(pose,'edge').position,tab=named(pose,'lift').position
    close(pose.bladeAngle,i/10*m.liftAngle)
    close(dist(edge,pivot),reach,1e-9)
    assert.ok(edge[1]>height,'the edge rises all the way')
    height=edge[1]
    for (const p of [edge,tab]) assert.ok(Math.hypot(p[1]-m.axle[1],p[2]-m.axle[2])>m.radius+.015,'bar fouls the roll at '+i/10)
    assert.ok(bounds(object)[1]>=-.001)
  }
  assert.deepEqual(object.pose.state.lift,1)
}))

test('the twine spool turns on a fixed spindle and pays out through a fixed eye',()=>withMaterials(build=>{
  const plan=planObject('twineSpool'),m=plan.measures,rest=describeObject(plan)
  for (const turn of [0,.3,1]) {
    const pose=describeObject(plan,{turn}),f=pose.rigs.spool,angle=turn*m.turns*tau
    close(f.y[1],1)
    f.origin.forEach(v=>close(v,0))
    close(f.x[0],Math.cos(angle))
    close(pose.spoolAngle,angle)
    close(pose.payout,angle*m.spoolRadius)
    assert.deepEqual(named(pose,'eye'),named(rest,'eye'))
    assert.deepEqual(named(pose,'tail'),named(rest,'tail'))
  }
  const object=build('twineSpool'),wound=partBox(object,'spool.twine'),arm=partBox(object,'guide.arm')
  assert.equal(wound.rig,'spool')
  assert.equal(partBox(object,'twine.run').rig,'fixed')
  assert.ok(arm.max[0]<wound.min[0]-.003,'the guide arm stands clear of the turning package')
  assert.ok(partBox(object,'stand.spindle').max[1]>wound.max[1],'the spindle passes right through')
  assert.ok(partBox(object,'spool.flange').min[1]>partBox(object,'stand.base').max[1],'the flange rides above the base')
  assert.equal(ids(object,'spool.wind.').length,18)
  close(partBox(object,'stand.base').min[1],0,1e-6)
  object.setState({turn:.4})
  assert.ok(bounds(object)[1]>=-.001)
}))

test('straw bales stack on their pressed pitch and loose goods refuse the register',()=>{
  const bales=[0,1,2].map(i=>planObject('strawBale',{id:'bale-'+i})),m=bales[0].measures
  stack(bales).forEach((row,i)=>close(row.matrix[13],i*m.stackPitch))
  assert.equal(m.stackPitch,m.height)
  assert.throws(()=>stack([planObject('potatoSack',{id:'a'}),planObject('potatoSack',{id:'b'})]),/stackable/)
  const pose=describeObject(bales[0]),strings=pose.anchors.filter(a=>a.id.startsWith('string.'))
  assert.equal(strings.length,2)
  close(strings[0].position[2],-strings[1].position[2])
  close(Math.abs(strings[0].position[2]),m.strings)
  assert.ok(strings.every(a=>Math.abs(a.direction[0])>.999),'hands close round the string along the bale')
  assert.ok(pose.surfaces.some(s=>s.id==='top'&&Math.abs(s.position[1]-m.height)<1e-9))
})

test('each packed good keeps the construction that identifies it',()=>withMaterials(build=>{
  {
    const o=build('potatoSack'),m=o.plan.measures,tubers=ids(o,'potato.')
    close(partBox(o,'sack.cuff').max[1],m.rimY,.001)
    assert.equal(tubers.length,10)
    assert.equal(ids(build('potatoSack',{lod:'far'}),'potato.').length,5)
    for (const id of tubers) {
      const p=partBox(o,id)
      assert.ok(p.min[1]>m.fillY-.03,id+' sinks through the fill')
      assert.ok(p.min[0]>-m.mouth[0]&&p.max[0]<m.mouth[0]&&p.min[2]>-m.mouth[1]&&p.max[2]<m.mouth[1],id+' leaves the sack')
      assert.equal(p.slot,'clay')
    }
    assert.ok(partBox(o,'potato.0').max[1]>m.rimY-m.cuff,'the heap shows above the collar')
    close(partBox(o,'sack.shell').min[1],0,1e-6)
  }
  {
    const o=build('coalSack'),m=o.plan.measures,spilled=ids(o,'coal.spilled.'),top=partBox(o,'coal.0')
    close(partBox(o,'bag.shell').max[1],m.height,.001)
    assert.ok(spilled.length>=3)
    for (const id of spilled) {
      const p=partBox(o,id)
      close(p.min[1],0,1e-6)
      assert.ok(p.min[2]>m.body[1]*.5,id+' lies outside the bag')
    }
    assert.ok(top.max[1]<m.height&&top.min[1]>m.height-m.tearDepth,'the heap fills the bag past the tear')
    assert.equal(top.slot,'earth')
    const bed=partBox(o,'coal.bed')
    assert.ok(bed.min[1]<m.height-m.tearDepth&&bed.max[1]<=m.fillY,'coal is solid behind the rip')
  }
  {
    const o=build('refuseSack'),m=o.plan.measures,film=partBox(o,'sack.film'),tie=partBox(o,'sack.tie.1')
    close(film.max[1],m.topY,.001)
    close(film.min[1],0,1e-6)
    assert.ok(film.max[0]-film.min[0]>m.radius*1.8)
    assert.ok(tie.max[0]-tie.min[0]<.09&&Math.abs((tie.min[1]+tie.max[1])*.5-m.tieY)<.006,'the tie chokes the neck')
    assert.equal(tie.slot,'cloth')
    assert.equal(ids(o,'sack.pleat.').length,9)
    assert.ok(partBox(o,'sack.tie.knot').max[2]>tie.max[2]-.004,'the knot sits proud of the turns')
  }
  {
    const o=build('flourSack'),m=o.plan.measures,body=partBox(o,'pack.body')
    close(partBox(o,'pack.roll').max[1],m.topY,.001)
    assert.ok(body.min[1]<.001&&body.max[1]<m.topY)
    assert.equal(ids(o,'pack.ear.').length,2)
    assert.equal(partBox(o,'pack.band').slot,'paint')
    for (const s of [-1,1]) assert.ok(partBox(o,'pack.base.flap.'+s).max[1]<=body.min[1]+1e-6,'the pasted flaps lie under the block bottom')
  }
  {
    const o=build('splitLogs'),m=o.plan.measures
    for (let i=0;i<6;i++) {
      for (const part of ['bark','cleft.-1','cleft.1','end.top']) assert.equal(partBox(o,'billet.'+i+'.'+part).slot,'wood')
      const base=partBox(o,'billet.'+i+'.end.base')
      close(base.min[1],0)
      close(base.max[1],0)
      assert.ok(partBox(o,'billet.'+i+'.end.top').max[1]<m.handleY-.03,'billet '+i+' reaches the carrying loop')
      assert.equal(ids(o,'billet.'+i+'.ring.').length,5)
    }
    for (const [g,y] of m.ringY.entries()) {
      const hoop=partBox(o,'hoop.'+g)
      close((hoop.min[1]+hoop.max[1])*.5,y,.002)
      assert.equal(hoop.slot,'steel')
      assert.ok(hoop.max[0]-hoop.min[0]>m.radius*1.6)
    }
    close(partBox(o,'handle').max[1],m.handleY,.004)
  }
  {
    const o=build('boxStrap'),m=o.plan.measures,coil=partBox(o,'strap.coil'),tail=partBox(o,'strap.tail')
    close(coil.max[1]-coil.min[1],m.width+m.rise,.001)
    close(coil.max[0],m.outer,.002)
    assert.ok(tail.max[2]>m.outer+m.tail*.8&&tail.min[1]>=0,'the cut end springs away on edge')
    assert.ok(ids(o,'tie.').length>=10)
    const far=partBox(build('boxStrap',{lod:'far'}),'strap.coil')
    close(far.max[0],m.outer,.002)
    close(far.max[1],coil.max[1],.001)
  }
  {
    const o=build('seedPacket'),m=o.plan.measures,seeds=ids(o,'seed.')
    assert.equal(seeds.length,7)
    for (const id of seeds) close(partBox(o,id).min[1],0,1e-6)
    close(partBox(o,'packet.flap').max[1],m.flap,.001)
    close(partBox(o,'packet.sleeve').max[1],m.bulge,.0005)
    assert.ok(partBox(o,'seed.0').max[2]<partBox(o,'packet.sleeve').min[2],'beans lie beyond the torn end')
  }
  {
    const o=build('burlapRoll'),m=o.plan.measures,cloth=partBox(o,'roll.cloth'),core=partBox(o,'roll.core')
    assert.ok(core.max[0]>cloth.max[0]+.01&&core.min[0]<cloth.min[0]-.01,'the core stands proud for carrying')
    close(cloth.max[1],m.radius*2-.004,.003)
    close(cloth.min[1],0,1e-6)
    close(partBox(o,'tail.cloth').max[2],m.axisZ+m.tail,.001)
    assert.ok(partBox(o,'tail.cloth').max[1]<.03,'the drawn end lies on the ground')
  }
  {
    const o=build('paperBag'),m=o.plan.measures,bag=partBox(o,'bag.paper')
    close(bag.max[1],m.height+.003,.001)
    const rolls=ids(o,'roll.').filter(id=>!id.endsWith('.score'))
    assert.equal(rolls.length,5)
    for (const id of rolls) {
      const r=partBox(o,id)
      assert.ok(r.min[0]>bag.min[0]&&r.max[0]<bag.max[0]&&r.min[2]>bag.min[2]&&r.max[2]<bag.max[2]&&r.min[1]>0&&r.max[1]<bag.max[1],id)
    }
  }
}))

test('bale strings lie in their grooves and bear on the ground at every level',()=>withMaterials(build=>{
  for (const lod of ['near','mid','far']) {
    const o=build('strawBale',{lod}),m=o.plan.measures,body=partBox(o,'bale.body'),floor=m.height-m.bite
    close(body.min[1],0,1e-6)
    close(body.max[1],m.height,1e-6)
    for (const s of [-1,1]) {
      const string=partBox(o,'string.'+s),tag=lod+' string '+s
      assert.equal(string.slot,'cloth')
      assert.ok(string.min[1]>=-1e-6&&string.min[1]<.001,tag+' rests at '+string.min[1])
      assert.ok(string.max[1]>floor+.004&&string.max[1]<floor+.0065,tag+' lies in its groove under the crown')
      assert.ok(string.min[0]<body.min[0]&&string.max[0]>body.max[0],tag+' passes round both ends')
      assert.ok(string.max[0]-body.max[0]<.0065&&body.min[0]-string.min[0]<.0065,tag+' lies on the end faces')
      close((string.min[2]+string.max[2])*.5,s*m.strings,.001)
      assert.ok(partBox(o,'string.'+s+'.knot').min[1]<string.max[1],tag+' carries its knot')
    }
    assert.ok(bounds(o)[1]>=-1e-6,lod+' bale sinks to '+bounds(o)[1])
  }
  const o=build('strawBale'),m=o.plan.measures,body=partBox(o,'bale.body'),straw=ids(o,'straw.').map(id=>partBox(o,id))
  assert.equal(straw.length,120)
  assert.ok(straw.some(p=>p.max[2]>body.max[2]),'sheared stubs stand proud of the cut side')
  assert.ok(straw.every(p=>p.max[2]<body.max[2]+.01&&p.min[2]>body.min[2]-.01&&p.min[1]>0&&p.max[1]<m.height+.008),'loose straw stays on the bale')
  for (const a of describeObject(o.plan).anchors.filter(a=>a.id.startsWith('string.'))) {
    close(a.position[1],m.height-m.bite+.003)
  }
}))

test('the bundle is made of unlike billets inside hoops that clear every one',()=>withMaterials(build=>{
  const o=build('splitLogs'),m=o.plan.measures,ending=tail=>ids(o,'billet.').filter(id=>id.endsWith(tail))
  assert.equal(ending('.flat').length,3,'three billets lost a slab to a second blow')
  assert.equal(ending('.sapwood').length,1,'one billet has shed bark')
  assert.equal(ending('.end.rind').length,5,'bark shows on every other sawn end')
  assert.equal(ending('.sliver.1').length,6)
  const tops=[]
  for (let i=0;i<6;i++) {
    const bark=partBox(o,'billet.'+i+'.bark'),top=partBox(o,'billet.'+i+'.end.top')
    for (const [g] of m.ringY.entries()) {
      const hoop=partBox(o,'hoop.'+g)
      for (const axis of [0,2]) {
        assert.ok(bark.min[axis]>hoop.min[axis]&&bark.max[axis]<hoop.max[axis],'billet '+i+' breaks hoop '+g)
      }
    }
    close(bark.min[1],0,1e-6)
    assert.ok(top.min[1]>m.ringY[1]+.01,'billet '+i+' stands through the upper hoop')
    tops.push(top.max[1])
  }
  assert.ok(Math.max(...tops)-Math.min(...tops)>.004,'the billets were sawn to unlike lengths')
  for (const s of [-1,1]) {
    const knot=partBox(o,'handle.knot.'+s)
    close((knot.min[1]+knot.max[1])*.5,m.ringY[1],1e-6)
    assert.ok(Math.abs(knot.min[0]+knot.max[0])<1e-6,'the loop is tied across the middle')
  }
  for (const lod of ['mid','far']) {
    const far=build('splitLogs',{lod})
    for (let i=0;i<6;i++) close(partBox(far,'billet.'+i+'.end.base').max[1],0)
    assert.ok(partBox(far,'hoop.0').max[0]-partBox(far,'hoop.0').min[0]>m.radius*1.6,lod)
  }
}))

test('the potato heap is of unlike tubers, and each eye sits in its own tuber',()=>withMaterials(build=>{
  const o=build('potatoSack'),tall=id=>partBox(o,id).max[1]-partBox(o,id).min[1]
  assert.ok(tall('potato.0')>tall('potato.7')*1.2,'the crowning tuber outgrows the smallest')
  const eyes=ids(o,'eye.')
  assert.equal(eyes.length,15)
  for (const id of eyes) {
    const eye=partBox(o,id),tuber=partBox(o,'potato.'+id.split('.')[1])
    assert.equal(eye.slot,'clay')
    for (let axis=0;axis<3;axis++) {
      assert.ok(eye.min[axis]>tuber.min[axis]-.001&&eye.max[axis]<tuber.max[axis]+.001,id+' leaves its tuber')
    }
  }
  assert.equal(ids(build('potatoSack',{lod:'mid'}),'eye.').length,0)
  const patch=partBox(o,'sack.patch'),shell=partBox(o,'sack.shell')
  assert.ok(patch.min[1]>.15&&patch.max[1]<o.plan.measures.fillY,'the patch is darned onto the belly')
  for (const axis of [0,2]) assert.ok(patch.min[axis]>shell.min[axis]-.003&&patch.max[axis]<shell.max[axis]+.003)
}))

test('nominal sizes follow the built extents',()=>withMaterials(build=>{
  for (const kind of packing) {
    const o=build(kind),box=bounds(o)
    for (let axis=0;axis<3;axis++) {
      const extent=box[axis+3]-box[axis],nominal=o.plan.size[axis]
      assert.ok(extent<=nominal*1.1+.01&&extent>=nominal*.8-.01,kind+' axis '+axis+' spans '+extent+' against '+nominal)
    }
  }
}))

test('placement honours the collision and operating space of packed goods',()=>{
  const site={id:'yard-packing',bounds:[-3,-3,3,3]}
  const items=[{kind:'strawBale',id:'bale',candidates:[{at:[0,0]}]},
    {kind:'sackScale',id:'scale',candidates:[{at:[1.7,0]}]},
    {kind:'potatoSack',id:'sack',candidates:[{at:[.1,.1]}]}]
  const {placed,rejected}=placeSet(site,{items})
  assert.deepEqual(placed.map(p=>p.id),['bale','scale'])
  assert.deepEqual(rejected,[{id:'sack',kind:'potatoSack',reason:'blocked'}])
  for (const row of placed) {
    const pose=describeObject(row.plan,{},row.local)
    assert.ok(pose.contacts.filter(c=>c.active).every(c=>Math.abs(c.position[1])<1e-9))
  }
  const free=placeSet(site,{items:[{kind:'potatoSack',id:'sack',candidates:[{at:[-1.5,-1.5]}]}]})
  assert.equal(free.placed.length,1)
})
