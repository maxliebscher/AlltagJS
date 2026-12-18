import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import { Box3 } from 'three'
import { planObject, describeObject, buildObject, createMaterials, kinds, familyOf, collectionOf } from 'alltagjs'

const laundry=['washBoard','laundryTub','wringer','clothesPeg','pegBasket','wickerHamper','collapsibleAirer',
  'flatIron','sleeveBoard','ironingBoard','soapDish','carpetBeater','clothBrush','washBoiler']
const lods=['near','mid','far']
const P=(f,[x,y,z])=>[0,1,2].map(i=>f.origin[i]+x*f.x[i]+y*f.y[i]+z*f.z[i])
const close=(a,b,eps=1e-9,msg='')=>assert.ok(Math.abs(a-b)<=eps,msg+' '+a+' vs '+b)
const same=(a,b,eps=1e-9,msg='')=>a.forEach((v,i)=>close(v,b[i],eps,msg+'['+i+']'))
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2]

// One build per kind and level, shared by all tests and released at the end.
let materials
const cache=new Map()
function model(kind,lod='near') {
  const key=kind+'/'+lod
  if (!cache.has(key)) {
    materials??=createMaterials({size:0})
    cache.set(key,buildObject(planObject(kind,{seed:1981}),{lod,materials}))
  }
  return cache.get(key)
}
after(()=>{
  for (const m of cache.values()) m.dispose()
  materials?.dispose()
})
function bounds(m) {
  m.group.updateMatrixWorld(true)
  const box=new Box3()
  for (const mesh of m.group.children) if (mesh.visible) box.expandByObject(mesh,true)
  return box
}
function part(m,id) {
  const p=m.parts.find(q=>q.id===id)
  assert.ok(p,m.plan.kind+' is missing part '+id)
  return p
}

test('the laundry collection registers fourteen market kinds',()=>{
  for (const kind of laundry) {
    assert.ok(kinds.includes(kind),kind)
    assert.equal(familyOf(kind),'market')
    assert.equal(collectionOf(kind),'laundry')
  }
  for (const kind of laundry) for (const key of Object.keys(planObject(kind).state)) {
    assert.ok(!['distance','steer','bottles'].includes(key),kind+' uses a reserved control')
  }
})

test('poses keep grounded supports, usable anchors, collision and operating space through every control',()=>{
  for (const kind of laundry) {
    const plan=planObject(kind),controls=Object.keys(plan.state).filter(k=>k!=='up')
    for (const t of controls.length?[0,.37,1]:[0]) {
      const pose=describeObject(plan,Object.fromEntries(controls.map(k=>[k,t])))
      const ground=pose.contacts.filter(c=>c.active&&c.role==='ground')
      assert.ok(ground.length>=(kind==='clothesPeg'?2:3),kind+' needs a stable footprint')
      for (const c of ground) close(c.position[1],0,1e-9,kind+'/'+c.id+' ground')
      assert.ok(pose.anchors.some(a=>a.role==='hand'),kind+' needs a hand anchor')
      assert.ok(pose.collision.length&&pose.spaces.length,kind+' needs collision and space')
      for (const row of [...pose.anchors,...pose.contacts,...pose.collision,...pose.spaces,...pose.surfaces]) {
        assert.ok(row.position.every(Number.isFinite),kind+'/'+row.id)
        close(dot(row.direction,row.up),0,1e-9,kind+'/'+row.id+' orthogonal')
        close(Math.hypot(...row.direction),1,1e-9)
        assert.ok(pose.rigs[row.rig],kind+'/'+row.id+' rig '+row.rig)
      }
    }
  }
})

test('every level is grounded within a millimetre, agrees within 12 mm and sheds triangles',()=>{
  for (const kind of laundry) {
    let first,previous=Infinity
    for (const lod of lods) {
      const m=model(kind,lod),box=bounds(m),v=[...box.min.toArray(),...box.max.toArray()]
      assert.ok(Math.abs(box.min.y)<=.001,kind+'/'+lod+' ground '+box.min.y)
      assert.ok(box.max.y<=m.plan.size[1]+.02,kind+'/'+lod+' height '+box.max.y)
      first??=v
      v.forEach((x,i)=>assert.ok(Math.abs(x-first[i])<=.012,kind+'/'+lod+' extent '+i+' '+x+' vs '+first[i]))
      for (let i=0;i<3;i++) {
        const extent=box.max.getComponent(i)-box.min.getComponent(i),nominal=m.plan.size[i]
        assert.ok(Math.abs(extent-nominal)<=Math.max(.02,nominal*.1),kind+'/'+lod+' size '+i+' '+extent)
      }
      assert.ok(m.stats.triangles<=previous,kind+'/'+lod+' triangles '+m.stats.triangles)
      previous=m.stats.triangles
      assert.equal(new Set(m.parts.map(p=>p.id)).size,m.parts.length,kind+' unique parts')
      for (const mesh of m.group.children) assert.ok(m.pose.rigs[mesh.userData.rig],kind+' rig '+mesh.userData.rig)
      assert.ok(m.group.children.length<=16,kind+' batches')
    }
  }
})

test('every part at every level is finite and none sinks into the floor',()=>{
  for (const kind of laundry) for (const lod of lods) {
    const m=model(kind,lod)
    for (const p of m.parts) {
      assert.ok([...p.min,...p.max].every(Number.isFinite),kind+'/'+lod+'/'+p.id+' finite')
      assert.ok(p.min[1]>=-.001,kind+'/'+lod+'/'+p.id+' below floor '+p.min[1])
    }
  }
  // Canes and floor wires rest without spline sag at coarse levels too.
  for (const lod of lods) {
    for (const id of ['cane.main','cane.strand']) assert.ok(part(model('carpetBeater',lod),id).min[1]>=-.0001,lod+' '+id)
    for (const i of [0,1,9]) assert.ok(part(model('pegBasket',lod),'cross.z.'+i).min[1]>=.0044-.0002,lod+' floor wire '+i)
    const iron=model('flatIron',lod)
    assert.ok(part(iron,'iron.body').min[1]>=part(iron,'trivet.plate').max[1]-1e-6,lod+' iron on its trivet')
  }
})

test('the washboard has 22 separate slats with open gaps, tenoned between two grounded stiles',()=>{
  const m=model('washBoard'),{measures:k}=m.plan
  const slats=m.parts.filter(p=>/^slat\.\d+$/.test(p.id)).sort((a,b)=>a.min[2]-b.min[2])
  assert.equal(slats.length,22)
  for (let i=1;i<slats.length;i++) {
    const gap=slats[i].min[2]-slats[i-1].max[2]
    assert.ok(gap>.002&&gap<.006,'slot '+i+' '+gap)
  }
  const inner=k.width/2-k.stile[0]
  for (const s of slats) {
    assert.ok(s.max[0]>inner&&s.max[0]<inner+k.stile[0],'tenon enters the stile')
    close(s.max[1],k.ribTop,.0006,'slat crown')
  }
  for (const s of [-1,1]) close(part(m,'stile.'+s).min[1],0,.0002,'stile on the floor')
})

test('the tub is an open thin-walled vessel whose volume matches its capacity',()=>{
  const m=model('laundryTub'),k=m.plan.measures,sheet=part(m,'body.sheet')
  close(sheet.max[1],k.depth,1e-6,'rim height')
  assert.ok(sheet.min[1]>.01,'the floor sits on the pressed foot bead')
  close(part(m,'foot.bead').min[1],0,.0003)
  const a1=Math.PI*k.bottom[0]*k.bottom[1],a2=Math.PI*k.rim[0]*k.rim[1],h=k.depth-k.floor
  const litres=1000*h/3*(a1+a2+Math.sqrt(a1*a2))
  assert.ok(Math.abs(litres-k.capacity)/k.capacity<.06,'capacity '+litres)
  for (const s of [-1,1]) assert.ok(Math.abs(part(m,'handle.roll.'+s).max[0])>k.rim[0]+.04)
})

test('wringer rollers counter-rotate, the screw lowers the top roller and the clamps close on the rim',()=>{
  const plan=planObject('wringer'),k=plan.measures,[r]=k.roller,ax=k.bottomAxis,top0=ax[1]+2*r+k.gap
  for (const press of [0,.5,1]) for (const crank of [0,.25,.6]) {
    const pose=describeObject(plan,{press,crank,clamp:press}),g=pose.rigs
    same(P(g.bottomRoller,ax),ax,1e-12,'bottom axle')
    close(P(g.topRoller,[0,top0,0])[1]-ax[1],2*r+k.gap*(1-press),1e-12,'centre distance')
    close(pose.gap,k.gap*(1-press),1e-12)
    // Both surfaces at the nip travel the same way, so the rollers counter-rotate.
    close(P(g.bottomRoller,[0,ax[1]+r,0])[2],P(g.topRoller,[0,top0-r,0])[2],1e-12,'nip')
    same(P(g.screw,[0,top0+.035,0]),P(g.pressBlock,[0,top0+.035,0]),1e-12,'screw tip on leaf')
    const hand=pose.anchors.find(a=>a.id==='crank')
    close(Math.hypot(hand.position[1]-ax[1],hand.position[2]-ax[2]),k.crankArm,1e-9,'crank radius')
    for (const s of [-1,1]) {
      const pad=P(g['clamp.'+s],[s*k.frameX,k.clampY,.012])
      close(pad[2],.012-k.clampTravel*press,1e-12)
      assert.ok(pad[2]>-.017,'the pad stops short of the inner jaw')
    }
  }
  const m=model('wringer')
  const lower=part(m,'roller.bottom.body'),upper=part(m,'roller.top.body')
  close(upper.min[1]-lower.max[1],k.gap,.0005,'roller gap at rest')
  const tip=part(m,'gear.bottom').max[1]-ax[1]
  assert.ok(2*tip>2*r+k.gap,'long teeth stay engaged at the widest gap')
  close(part(m,'spring.leaf').min[1],part(m,'bearing.top.1').max[1],.001,'leaf on bearings')
  close(part(m,'screw.core').min[1],top0+.035,1e-6,'screw bears on the leaf crown')
  close(part(m,'spring.leaf').max[1],top0+.035,.001)
})

test('the peg jaw opens as the upper leg rocks on its coil while the handles stay apart',()=>{
  const plan=planObject('clothesPeg'),k=plan.measures,pivot=[0,k.pivot[1],k.pivot[0]]
  let last=-1
  for (let i=0;i<=12;i++) {
    const pose=describeObject(plan,{squeeze:i/12}),jaw=pose.rigs.jaw
    same(P(jaw,pivot),pivot,1e-12,'coil axis')
    close(P(jaw,[0,k.leg,-k.length/2])[1]-k.leg,pose.opening,2e-4,'jaw tip')
    assert.ok(pose.opening>last)
    last=pose.opening
    assert.ok(P(jaw,[0,k.leg+.0034,k.length/2])[1]>=k.leg-.0034,'handle faces never cross')
    assert.ok(pose.handleGap>=0)
  }
  assert.ok(last>.006,'a full squeeze opens the jaw by more than 6 mm')
  const m=model('clothesPeg')
  close(part(m,'peg.leg.base').min[1],0,.0004)
  close(part(m,'peg.leg.base').max[1],k.leg,.0004)
  close(part(m,'peg.leg.top').min[1],k.leg,.0004)
  assert.equal(m.parts.find(p=>p.id==='peg.leg.top').rig,'jaw')
})

test('the peg basket bail folds back from its ears and pegs grip the real rim wire',()=>{
  const plan=planObject('pegBasket'),k=plan.measures,[,h,d]=k.basket
  for (const fold of [0,.5,1]) {
    const pose=describeObject(plan,{fold})
    for (const s of [-1,1]) same(P(pose.rigs.bail,[s*.1245,h,0]),[s*.1245,h,0],1e-12,'ear')
    const hook=pose.anchors.find(a=>a.id==='hook').position
    assert.ok(hook[1]>0)
    if (fold===0) assert.ok(hook[1]>h+k.bailRise)
    if (fold===1) assert.ok(hook[2]<-d/2-.05&&hook[1]<h,'folded hook lies behind the basket')
  }
  const m=model('pegBasket')
  for (let i=0;i<k.pegs;i++) {
    const outer=part(m,'clipped.'+i+'.leg.base'),inner=part(m,'clipped.'+i+'.leg.top')
    assert.ok(outer.min[2]>=d/2-.0005&&inner.max[2]<=d/2+.0005,'legs either side of the rim')
    assert.ok(outer.min[1]<h&&outer.max[1]>h,'jaw reaches past the rim wire')
  }
  // Bottom frame, Z floor wires and X floor wires stack to 10.8 mm.
  close(part(m,'loose.1.leg.base').min[1],.0108,.0006,'loose peg on the floor wires')
  assert.ok(part(m,'cross.x.0.018').min[1]<.0085&&part(m,'cross.z.4').max[1]>=h,'floor wires turn up into the walls')
})

test('the hamper lid swings about its withy hinge and exposes the mouth only when open',()=>{
  const plan=planObject('wickerHamper'),k=plan.measures,hinge=[0,k.height,-k.rim[1]/2]
  const shut=describeObject(plan,{lid:0}),open=describeObject(plan,{lid:1})
  same(P(open.rigs.lid,hinge),hinge,1e-12)
  const a=shut.anchors.find(x=>x.id==='lid').position,b=open.anchors.find(x=>x.id==='lid').position
  assert.ok(b[1]>a[1]+.3&&b[2]<a[2]-.3)
  assert.ok(!shut.anchors.some(x=>x.role==='cargo')&&open.anchors.some(x=>x.role==='cargo'))
  const m=model('wickerHamper')
  close(part(m,'lid.board').min[1],part(m,'rim.border.0').max[1],.003,'lid rests on the border')
  assert.ok(m.parts.filter(p=>p.id.startsWith('strand.')).length>=30)
})

test('the clotheshorse leaves fold into a zigzag stack on their opposite-face hinges',()=>{
  const plan=planObject('collapsibleAirer'),k=plan.measures,[w,h]=k.panel,t=k.stile[1]
  for (let i=0;i<=16;i++) {
    const pose=describeObject(plan,{fold:i/16}),g=pose.rigs
    for (const c of pose.contacts) close(c.position[1],0,1e-12,c.id)
    const left=P(g.leftPanel,[-(w+.003),h/2,0]),right=P(g.rightPanel,[w+.003,h/2,0])
    assert.ok(left[2]>0&&right[2]<0,'leaves stay on opposite sides')
    if (i===16) {
      close(g.leftPanel.x[0],-1,1e-9)
      assert.ok(Math.abs(left[0])<.01&&Math.abs(right[0])<.01,'leaves cover the centre')
      assert.ok(P(g.leftPanel,[-w,h/2,t/2])[2]>=t/2,'front leaf clears the centre leaf')
      assert.ok(P(g.rightPanel,[w,h/2,-t/2])[2]<=-t/2,'back leaf clears the centre leaf')
    }
  }
  const m=model('collapsibleAirer')
  for (const side of ['left','right']) {
    const x=side==='left'?-w/2:w/2
    for (const leaf of ['fixed','moving']) {
      const p=part(m,'hinge.'+side+'.0.22.leaf.'+leaf)
      assert.ok(Math.min(Math.abs(p.min[0]-x),Math.abs(p.max[0]-x))<.0015,side+' '+leaf+' leaf meets the knuckle')
    }
  }
})

test('the ironing board scissor shares its cross bolt, pivot and rail through the whole fold',()=>{
  const plan=planObject('ironingBoard'),k=plan.measures
  const reach0=k.leg*Math.cos(k.open),top0=k.foot+k.leg*Math.sin(k.open)
  const mid=[k.pivotX-reach0/2,k.foot+k.leg*Math.sin(k.open)/2,0]
  let last=Infinity
  for (let i=0;i<=24;i++) {
    const pose=describeObject(plan,{fold:i/24}),g=pose.rigs
    same(P(g.legA,mid),P(g.legB,mid),1e-9,'cross bolt')
    same(P(g.legA,[k.pivotX,top0,0]),P(g.board,[k.pivotX,top0,0]),1e-9,'A pivot')
    const rider=P(g.legB,[k.pivotX-reach0,top0,0])
    close(rider[1],P(g.board,[0,top0,0])[1],1e-9,'rider under the rail')
    assert.ok(rider[0]>=k.nose+.04-1e-9&&rider[0]<=-.2+1e-9,'rider stays on the rail')
    close(P(g.legA,[k.pivotX-reach0,k.foot,0])[1],k.foot,1e-9,'A foot')
    close(P(g.legB,[k.pivotX,k.foot,0])[1],k.foot,1e-9,'B foot')
    assert.ok(pose.height<last)
    last=pose.height
  }
  assert.ok(last<.15,'folded flat')
  const m=model('ironingBoard'),under=top0+.016
  for (const s of [-1,1]) {
    assert.ok(part(m,'a.head.'+s).max[1]<=under,'A head clears the underside')
    assert.ok(part(m,'b.head.'+s).max[1]<=under,'B head clears the underside')
    assert.ok(part(m,'b.rider').max[1]<part(m,'rail.flange.'+s).min[1],'rider runs under the flange')
  }
})

test('the boiler kettle is open under a hinged lid and the firing door swings clear',()=>{
  const plan=planObject('washBoiler'),k=plan.measures
  const lp=[0,k.height+.012,-k.radius-.022],dp=[-k.door[0]/2-.015,k.doorY,k.radius+.017]
  const shut=describeObject(plan),open=describeObject(plan,{lid:1,door:1})
  same(P(open.rigs.lid,lp),lp,1e-12)
  same(P(open.rigs.door,dp),dp,1e-12)
  assert.ok(open.anchors.find(a=>a.id==='door').position[2]>shut.anchors.find(a=>a.id==='door').position[2]+.1)
  assert.ok(open.anchors.find(a=>a.id==='lid').position[1]>shut.anchors.find(a=>a.id==='lid').position[1]+.15)
  assert.ok(!shut.anchors.some(a=>a.id==='fill')&&open.anchors.some(a=>a.id==='fill'))
  const m=model('washBoiler'),kettle=part(m,'kettle'),lid=part(m,'lid.dome')
  close(kettle.max[1],.8075,1e-6)
  close(lid.min[1],.8025,1e-6,'lid lip drops over the flange')
  assert.ok(part(m,'door.plate').min[2]>part(m,'door.frame').max[2],'door closes onto the frame face')
  const tap=shut.anchors.find(a=>a.id==='tap').position,spout=part(m,'tap.spout')
  assert.ok(Math.abs(spout.min[1]-tap[1])<.008,'outlet anchor at the spout mouth')
  const riveted=m.parts.some(p=>p.id.startsWith('seam.rivet.')),welded=m.parts.some(p=>p.id==='seam.weld')
  assert.ok(riveted!==welded)
})

test('static pieces carry their loads on real contacts',()=>{
  const iron=model('flatIron')
  assert.ok(part(iron,'iron.body').min[1]>=part(iron,'trivet.plate').max[1],'sole rests on the trivet')
  assert.ok(part(iron,'grip').min[1]>part(iron,'iron.body').max[1]+.03,'grip clears the hot casting')
  const sleeve=model('sleeveBoard')
  assert.ok(part(sleeve,'heel.post').min[0]>0&&part(sleeve,'board').min[0]<-.24,'the nose is a free cantilever')
  close(part(sleeve,'heel.post').max[1],part(sleeve,'board').min[1],.0013,'post meets the board')
  const dish=model('soapDish')
  close(part(dish,'soap').min[1],part(dish,'grid').max[1],.0004,'soap on the grid')
  const brush=model('clothBrush'),tufts=brush.parts.filter(p=>p.id.startsWith('tuft.'))
  assert.equal(tufts.length,64)
  for (const t of tufts) close(t.min[1],0,1e-6,t.id)
  const beater=model('carpetBeater'),bm=beater.plan.measures,cane=part(beater,'cane.main'),strand=part(beater,'cane.strand')
  assert.ok(cane.min[1]<=.0004&&cane.min[1]>=-.0001,'cane lies on the floor')
  close(cane.min[2],bm.apex-bm.cane,.001,'one cane forms the apex')
  close(cane.max[2],bm.grip[1],.001,'both ends run the full grip')
  assert.ok(strand.max[2]<.02&&strand.min[1]>=-.0001,'the strand stops at the neck lashing')
  close(part(beater,'grip.wrap').min[1],0,.001,'grip wrap rests on the floor')
})

test('moving models keep their buffers and grounded bounds through full travel',()=>{
  for (const kind of laundry) {
    const m=model(kind),controls=Object.keys(m.plan.state).filter(k=>k!=='up')
    if (!controls.length) continue
    const buffers=m.group.children.map(c=>c.geometry)
    for (const t of [1,.5,0]) {
      m.setState(Object.fromEntries(controls.map(k=>[k,t])))
      const box=bounds(m)
      assert.ok(box.min.y>=-.001,kind+' stays above the floor at '+t+' '+box.min.y)
      assert.ok(m.group.children.every((c,i)=>c.geometry===buffers[i]))
    }
  }
})
