import test from 'node:test'
import assert from 'node:assert/strict'
import { Box3, Ray, Triangle, Vector3 } from 'three'
import { planObject, buildObject, describeObject, checkPlan, createMaterials, kinds, familyOf } from 'alltagjs'

const kit=['secateurs','hedgeShears','loppers','grassShears','pruningSaw','foldingSaw','billhook',
  'graftingKnife','buddingKnife','pruningKnife','axe','hatchet','splittingMaul']
const moving=['secateurs','hedgeShears','loppers','grassShears','foldingSaw','graftingKnife','buddingKnife','pruningKnife']
const still=kit.filter(kind=>!moving.includes(kind))
const knives=['graftingKnife','buddingKnife','pruningKnife']
const lods=['near','mid','far']
const slots=new Set(['wood','steel','zinc','brass','rubber','paint'])
// Bulk densities in kg/m³ for the balance check. Painted parts are steel.
const density={steel:7850,paint:7850,zinc:7100,brass:8500,wood:700,rubber:1200}
const grips={secateurs:'grip.blade',hedgeShears:'grip.upper',loppers:'handle.blade',grassShears:'grip.lower',
  pruningSaw:'handle',foldingSaw:'cheek.lower',billhook:'handle',graftingKnife:'scale.upper',
  buddingKnife:'scale.upper',pruningKnife:'scale.upper',axe:'haft',hatchet:'haft',splittingMaul:'haft'}

const close=(a,b,eps=1e-6,note='')=>assert.ok(Math.abs(a-b)<eps,`${note} ${a} differs from ${b}`)
const same=(a,b,eps=1e-6,note='')=>a.forEach((v,i)=>close(v,b[i],eps,note))
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2]
const sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]]
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]
const angle=(a,b)=>Math.acos(Math.max(-1,Math.min(1,dot(a,b))))
// Carry a point of a rig into the object frame.
const at=(f,p)=>[0,1,2].map(i=>f.origin[i]+p[0]*f.x[i]+p[1]*f.y[i]+p[2]*f.z[i])
const part=(model,id)=>{
  const found=model.parts.find(p=>p.id===id)
  assert.ok(found,'missing part '+id+' on '+model.plan.kind)
  return found
}

function bounds(model) {
  model.group.updateMatrixWorld(true)
  const box=new Box3().setFromObject(model.group,true)
  return [...box.min.toArray(),...box.max.toArray()]
}

// Triangles of the whole model, or of one named part, in the object frame.
function soup(model,id) {
  model.group.updateMatrixWorld(true)
  const only=id===undefined?null:part(model,id)
  const rows=[],v=new Vector3()
  for (const mesh of model.group.children) {
    if (only&&mesh.name!==only.rig+'/'+only.slot) continue
    const p=mesh.geometry.attributes.position,all=mesh.geometry.index.array
    const world=new Float64Array(p.count*3)
    for (let i=0;i<p.count;i++) v.fromBufferAttribute(p,i).applyMatrix4(mesh.matrixWorld).toArray(world,3*i)
    rows.push({world,index:only?all.subarray(only.first,only.first+only.count):all,slot:mesh.userData.slot})
  }
  return rows
}

function points(rows) {
  const out=[]
  for (const {world,index} of rows) for (const i of new Set(index)) out.push([world[3*i],world[3*i+1],world[3*i+2]])
  return out
}

function extent(list) {
  const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity]
  for (const p of list) for (let i=0;i<3;i++) {
    min[i]=Math.min(min[i],p[i])
    max[i]=Math.max(max[i],p[i])
  }
  return {min,max}
}

// Vertices of one part in the frame of its own rig, as authored.
function local(model,id) {
  const found=part(model,id),mesh=model.group.getObjectByName(found.rig+'/'+found.slot)
  const p=mesh.geometry.attributes.position
  return Array.from(new Set(mesh.geometry.index.array.subarray(found.first,found.first+found.count)),
    i=>[p.getX(i),p.getY(i),p.getZ(i)])
}

// Distance from a point to the nearest surface among triangles within reach of its height.
function distance(rows,point,reach=.03) {
  const q=new Vector3(...point),triangle=new Triangle(),hit=new Vector3()
  let best=Infinity
  for (const {world,index} of rows) for (let i=0;i<index.length;i+=3) {
    const a=3*index[i],b=3*index[i+1],c=3*index[i+2]
    if (Math.min(world[a+1],world[b+1],world[c+1])>q.y+reach||Math.max(world[a+1],world[b+1],world[c+1])<q.y-reach) continue
    triangle.a.fromArray(world,a)
    triangle.b.fromArray(world,b)
    triangle.c.fromArray(world,c)
    best=Math.min(best,triangle.closestPointToPoint(q,hit).distanceTo(q))
  }
  return best
}

// True when a point lies within the closed skin of the given triangles:
// a ray in an arbitrary skew direction then leaves through an odd number of faces.
function inside(rows,point) {
  const ray=new Ray(new Vector3(...point),new Vector3(.1371,.9713,.1967).normalize())
  const a=new Vector3(),b=new Vector3(),c=new Vector3(),hit=new Vector3()
  let crossings=0
  for (const {world,index} of rows) for (let i=0;i<index.length;i+=3) {
    a.fromArray(world,3*index[i])
    b.fromArray(world,3*index[i+1])
    c.fromArray(world,3*index[i+2])
    if (ray.intersectTriangle(a,b,c,false,hit)) crossings++
  }
  return crossings%2===1
}

// Enclosed volume of one part. Positive only for a closed skin that faces outwards.
function volume(model,found) {
  const mesh=model.group.getObjectByName(found.rig+'/'+found.slot)
  const p=mesh.geometry.attributes.position.array,index=mesh.geometry.index.array,o=3*index[found.first]
  let sum=0
  for (let i=found.first;i<found.first+found.count;i+=3) {
    const [a,b,c]=[index[i],index[i+1],index[i+2]].map(k=>[p[3*k]-p[o],p[3*k+1]-p[o+1],p[3*k+2]-p[o+2]])
    sum+=dot(a,cross(b,c))
  }
  return sum/6
}

// Mass and centre of mass from the solids of every material batch.
function balance(rows) {
  let mass=0
  const moment=[0,0,0]
  for (const {world,index,slot} of rows) for (let i=0;i<index.length;i+=3) {
    const [a,b,c]=[index[i],index[i+1],index[i+2]].map(k=>[world[3*k],world[3*k+1],world[3*k+2]])
    const m=density[slot]*dot(a,cross(b,c))/6
    mass+=m
    for (let k=0;k<3;k++) moment[k]+=m*(a[k]+b[k]+c[k])/4
  }
  return {mass,centre:moment.map(v=>v/mass)}
}

// Clearance of a plan position inside the convex hull of the supports. Negative outside.
function margin(supports,[x,,z]) {
  const list=supports.map(c=>[c.position[0],c.position[2]]).sort((a,b)=>a[0]-b[0]||a[1]-b[1])
  const turn=(o,a,b)=>(a[0]-o[0])*(b[1]-o[1])-(a[1]-o[1])*(b[0]-o[0])
  const chain=row=>{
    const hull=[]
    for (const p of row) {
      while (hull.length>1&&turn(hull.at(-2),hull.at(-1),p)<=0) hull.pop()
      hull.push(p)
    }
    hull.pop()
    return hull
  }
  const hull=[...chain(list),...chain(list.slice().reverse())]
  let best=Infinity
  hull.forEach((a,i)=>{
    const b=hull[(i+1)%hull.length]
    best=Math.min(best,turn(a,b,[x,z])/Math.hypot(b[0]-a[0],b[1]-a[1]))
  })
  return best
}

// Largest distance by which any vertex lies outside every collision box.
function uncovered(model) {
  const boxes=model.collision.map(b=>({...b,side:cross(b.up,b.direction)}))
  let worst=-Infinity
  for (const p of points(soup(model))) {
    let nearest=Infinity
    for (const b of boxes) {
      const d=sub(p,b.position)
      nearest=Math.min(nearest,Math.max(Math.abs(dot(d,b.side))-b.size[0]/2,
        Math.abs(dot(d,b.up))-b.size[1]/2,Math.abs(dot(d,b.direction))-b.size[2]/2))
    }
    worst=Math.max(worst,nearest)
  }
  return worst
}

function withMaterials(run) {
  const materials=createMaterials({size:0})
  try { run(materials) } finally { materials.dispose() }
}

function withModel(plan,options,run) {
  const model=buildObject(plan,options)
  try { return run(model) } finally { model.dispose() }
}

test('the pruning kit registers thirteen garden kinds with plain measures and one bounded control',()=>{
  assert.equal(new Set(kit).size,13)
  for (const kind of kit) {
    assert.ok(kinds.includes(kind),kind+' is catalogued')
    assert.equal(familyOf(kind),'garden')
    const plan=planObject(kind,{seed:7,id:'kit/'+kind})
    assert.equal(plan.family,'garden')
    assert.deepEqual(JSON.parse(JSON.stringify(plan)),plan)
    assert.equal(checkPlan(JSON.parse(JSON.stringify(plan))).kind,kind)
    assert.ok(plan.size.every(v=>v>.01&&v<.9),kind+' is sized in metres')
    for (const [key,value] of Object.entries(plan.measures)) {
      const list=Array.isArray(value)?value:[value]
      assert.ok(list.every(Number.isFinite)&&(!Array.isArray(value)||value.length===2||value.length===3),kind+'.'+key)
    }
    const controls=Object.keys(plan.state).filter(key=>key!=='up')
    if (moving.includes(kind)) {
      assert.deepEqual(controls,['open'])
      assert.equal(plan.state.open,.5,kind+' is shown half open')
      assert.equal(planObject(kind,{state:{open:1}}).state.open,1)
      assert.throws(()=>planObject(kind,{state:{open:1.01}}),RangeError)
      assert.throws(()=>planObject(kind,{state:{open:-.01}}),RangeError)
    } else {
      assert.deepEqual(controls,[])
      assert.throws(()=>planObject(kind,{state:{open:.5}}),/control/)
    }
  }
})

test('every tool builds at three levels as closed solids on the ground with matching silhouettes',()=>withMaterials(materials=>{
  for (const kind of kit) {
    const plan=planObject(kind,{seed:1993})
    let first,pose,near,budget=Infinity
    for (const lod of lods) withModel(plan,{lod,materials},model=>{
      const note=kind+' / '+lod
      const ids=model.parts.map(p=>p.id)
      assert.equal(new Set(ids).size,ids.length,note+' part names')
      for (const p of model.parts) {
        assert.ok(slots.has(p.slot),note+' / '+p.id+' uses '+p.slot)
        assert.ok(p.count>0&&p.count%3===0,note+' / '+p.id+' has triangles')
        assert.ok(model.pose.rigs[p.rig],note+' / '+p.id+' follows the posed rig '+p.rig)
        if (lod==='near') {
          // Every fitting, however small, is a watertight body and not a loose sheet.
          const room=p.max.reduce((all,v,i)=>all*(v-p.min[i]),1)
          assert.ok(volume(model,p)>.05*room,note+' / '+p.id+' is a closed solid facing outwards')
        }
      }
      for (const mesh of model.group.children) {
        for (const attribute of Object.values(mesh.geometry.attributes)) {
          assert.ok(attribute.array.every(Number.isFinite),note+' / '+mesh.name)
        }
      }
      const {triangles,drawCalls}=model.stats
      assert.ok(triangles>0&&triangles<=budget,note+' has '+triangles+' triangles')
      budget=triangles
      if (lod==='near') near=triangles
      if (lod==='far') assert.ok(triangles<=.8*near,kind+' sheds detail in the distance')
      if (still.includes(kind)) assert.ok(drawCalls>=2&&drawCalls<=5,note+' uses '+drawCalls+' batches')
      const box=bounds(model)
      assert.ok(Math.abs(box[1])<=.001,note+' ground offset '+box[1])
      first??=box
      box.forEach((v,i)=>assert.ok(Math.abs(v-first[i])<=.012,note+' extent '+i+' moved to '+v))
      if (lod==='near') {
        for (let i=0;i<3;i++) {
          const span=box[i+3]-box[i]
          assert.ok(span<=plan.size[i]+.002&&span>=.88*plan.size[i],note+' spans '+span+' on axis '+i)
        }
        assert.ok(Math.abs(box[0]+box[3])<.01&&Math.abs(box[2]+box[5])<.01,kind+' is centred on its origin')
      }
      pose??=model.pose
      assert.deepEqual(model.pose,pose)
    })
  }
}))

test('ground contacts are real points of the mesh and enclose the centre of mass in every state',()=>withMaterials(materials=>{
  for (const kind of kit) {
    const plan=planObject(kind)
    for (const lod of lods) withModel(plan,{lod,materials},model=>{
      for (const open of moving.includes(kind)?[.5,0,1]:[undefined]) {
        if (open!==undefined) model.setState({open})
        const note=kind+' / '+lod+(open===undefined?'':' / open '+open)
        const rows=soup(model),supports=model.contacts.filter(c=>c.active)
        assert.ok(supports.length>=3&&supports.length===model.contacts.length,note+' supports')
        for (const c of supports) {
          assert.equal(c.role,'ground')
          assert.ok(Math.abs(c.position[1])<1e-9&&c.radius>0,note+' / '+c.id+' lies on the ground')
          assert.ok(distance(rows,c.position,.003)<.001,note+' / '+c.id+' touches the model')
        }
        assert.ok(Math.abs(bounds(model)[1])<=.001,note+' ground offset')
        const {mass,centre}=balance(rows),clear=margin(supports,centre)
        assert.ok(mass>.02&&mass<6,note+' weighs '+mass)
        assert.ok(clear>.002,note+' centre of mass clears its supports by '+clear)
      }
    })
  }
}))

test('hands, joints, collision boxes and working space follow the visible parts',()=>withMaterials(materials=>{
  for (const kind of kit) withModel(planObject(kind),{lod:'near',materials},model=>{
    for (const open of moving.includes(kind)?[.5,0,1]:[undefined]) {
      if (open!==undefined) model.setState({open})
      const note=kind+(open===undefined?'':' / open '+open)
      const rows=soup(model),box=bounds(model),hands=model.anchors.filter(a=>a.role==='hand')
      assert.ok(hands.length>0,note+' can be picked up')
      for (const hand of hands) assert.ok(distance(rows,hand.position)<.02,note+' / '+hand.id+' is on a grip')
      for (const a of model.anchors) {
        close(Math.hypot(...a.direction),1,1e-9,note)
        close(dot(a.direction,a.up),0,1e-9,note)
        for (let i=0;i<3;i++) {
          assert.ok(a.position[i]>box[i]-.03&&a.position[i]<box[i+3]+.03,note+' / '+a.id+' stays with the tool')
        }
      }
      assert.ok(model.collision.length>0&&model.collision.every(b=>b.size.every(v=>v>0)),note+' collision')
      assert.ok(uncovered(model)<.0025,note+' leaves '+uncovered(model)+' m outside its collision boxes')
      const rigs=new Set(model.parts.map(p=>p.rig))
      for (const b of model.collision) {
        assert.ok(b.rig==='fixed'||rigs.has(b.rig),note+' / '+b.id+' rides on a rig without geometry')
      }
      for (const rig of rigs) {
        assert.ok(model.collision.some(b=>b.rig===rig),note+' / parts on '+rig+' have no collision box')
      }
      const operate=model.spaces.find(s=>s.id==='operate')
      assert.ok(operate&&operate.size.every(v=>v>0)&&operate.position[2]>box[5],note+' leaves room for its user')
      assert.equal(model.spaces.length,moving.includes(kind)?2:1,note+' spaces')
    }
  })
}))

test('every tool has its own hardwood and the grips are polished where the hand closes',()=>withMaterials(materials=>{
  const timbers=new Map()
  for (const kind of kit) withModel(planObject(kind,{seed:1981,wear:.9}),{lod:'near',materials},model=>{
    const grip=part(model,grips[kind])
    assert.equal(grip.slot,'wood',kind+' grip')
    const {index,attributes}=model.group.getObjectByName(grip.rig+'/wood').geometry
    const rows=[...new Set(index.array.subarray(grip.first,grip.first+grip.count))]
    timbers.set(kind,['getX','getY','getZ'].map(get=>Math.round(255*attributes.tint[get](rows[0]))).join())
    const wear=rows.map(i=>attributes.wear.getX(i))
    assert.ok(Math.max(...wear)-Math.min(...wear)>.25,kind+' grip wear')
  })
  assert.equal(new Set(timbers.values()).size,kit.length,'timbers '+[...timbers.values()].join(' | '))
}))

test('secateurs turn about the bolt while the volute spring telescopes and the catch lets go',()=>withMaterials(materials=>{
  const plan=planObject('secateurs'),m=plan.measures,P=m.pivot
  assert.ok(m.jaw>.4&&m.jaw<.7,'the opening suits one hand')
  for (const open of [0,.02,.1,.5,1]) {
    const pose=describeObject(plan,{open}),r=pose.rigs
    close(pose.jawAngle,open*m.jaw)
    for (const half of [r.blade,r.hook]) {
      same(at(half,P),P)
      same(half.y,[0,1,0])
    }
    close(angle(r.blade.z,r.hook.z),pose.jawAngle)
    const tips=[r.blade,r.hook].map(f=>at(f,[0,m.plane,P[2]-m.reach]))
    close(tips[1][0]-tips[0][0],2*m.reach*Math.sin(pose.jawAngle/2))
    // The outer coil sits on the seat of one handle, the inner coil on the other.
    const seats=[at(r.blade,[m.seat[0],m.plane,P[2]+m.seat[1]]),at(r.hook,[-m.seat[0],m.plane,P[2]+m.seat[1]])]
    const coils=[0,1,2].map(k=>r['spring.'+k])
    for (const f of coils) {
      same(f.x,[1,0,0])
      same(f.y,[0,1,0])
      same(f.z,[0,0,1])
    }
    close(coils[0].origin[0],seats[0][0])
    close(coils[0].origin[2],seats[0][2])
    close(coils[2].origin[0]-m.band,seats[1][0])
    close(coils[2].origin[2],seats[1][2])
    for (let k=1;k<3;k++) {
      const step=coils[k-1].origin[0]-coils[k].origin[0]
      assert.ok(step>0&&step<m.band,'coil '+k+' stays inside its neighbour at '+open)
    }
    // The catch is riveted to the hook handle and swings a quarter turn.
    const rivet=[m.latch[0],m.plane,P[2]+m.latch[1]]
    same(at(r.catch,rivet),at(r.hook,rivet))
    if (open===0) close(angle(r.catch.x,r.hook.x),0)
    if (open>=.1) close(angle(r.catch.x,r.hook.x),Math.PI/2)
  }
  withModel(plan,{lod:'mid',materials},model=>{
    for (const k of [0,1,2]) assert.equal(part(model,'spring.coil.'+k).rig,'spring.'+k)
    assert.equal(part(model,'catch.lever').rig,'catch')
    assert.equal(part(model,'catch.pin').rig,'blade')
    // Bypass action: the ground face of the blade slides on the face of the hook.
    close(part(model,'blade.cut').min[1],part(model,'blade.hook').max[1])
    // The bolt clamps the two flat eyes of the tangs between nut and head.
    const eyes=['pivot.eye.hook','pivot.eye.blade'].map(id=>part(model,id)),head=part(model,'pivot.head')
    close(eyes[0].max[1],eyes[1].min[1])
    assert.ok(part(model,'pivot.nut').max[1]<=eyes[0].min[1]+1e-6,'the nut lies below the lower eye')
    assert.ok(head.min[1]>=eyes[1].max[1]-1e-6&&head.min[1]-eyes[1].max[1]<.001,'the bolt head is drawn down on the upper eye')

    model.setState({open:0})
    const pin=extent(points(soup(model,'catch.pin'))),lever=extent(points(soup(model,'catch.lever')))
    const axis=[(pin.min[0]+pin.max[0])/2,(lever.min[1]+lever.max[1])/2,(pin.min[2]+pin.max[2])/2]
    const radius=(pin.max[2]-pin.min[2])/2,gap=distance(soup(model,'catch.lever'),axis)
    assert.ok(pin.min[0]>lever.min[0]&&pin.max[0]<lever.max[0],'the lever reaches across its pin')
    assert.ok(pin.max[1]>lever.min[1]&&pin.min[1]<lever.max[1],'the lever sits at the height of the pin')
    assert.ok(gap>radius+.0002&&gap<radius+.001,'the closed catch holds its pin with '+(gap-radius)+' m of play')
    const stops=['stop.blade','stop.hook'].map(id=>extent(points(soup(model,id))))
    const meet=stops[0].min[0]-stops[1].max[0]
    assert.ok(meet>0&&meet<.0015,'closed handles meet at their stops, gap '+meet)

    // Releasing the catch never drives its lever into a grip or through its pin.
    for (let i=0;i<=24;i++) {
      model.setState({open:i/200})
      const wood=['grip.blade','grip.hook'].map(id=>soup(model,id)),latch=soup(model,'catch.lever')
      for (const p of points(latch)) {
        assert.ok(!wood.some(rows=>inside(rows,p)),'the catch lever enters a grip at open '+i/200)
      }
      const stud=extent(points(soup(model,'catch.pin')))
      const core=[(stud.min[0]+stud.max[0])/2,axis[1],(stud.min[2]+stud.max[2])/2]
      assert.ok(distance(latch,core)>radius+.0002,'the catch lever cuts its pin at open '+i/200)
    }
    model.setState({open:1})
    const free=extent(points(soup(model,'catch.pin')))
    assert.ok(distance(soup(model,'catch.lever'),free.min.map((v,k)=>(v+free.max[k])/2))>.01,'the open catch is clear of its pin')

    // The lens-shaped seats rock in the mouths of the end coils without cutting them.
    for (const open of [0,.5,1]) {
      model.setState({open})
      for (const [rig,k,s] of [['blade',0,1],['hook',2,-1]]) {
        const centre=at(model.pose.rigs[rig],[s*m.seat[0],m.plane,P[2]+m.seat[1]])
        const bore=distance(soup(model,'spring.coil.'+k),centre)
        const reach=Math.max(...points(soup(model,'spring.seat.'+rig)).map(p=>Math.hypot(p[1]-centre[1],p[2]-centre[2])))
        assert.ok(reach<bore&&reach>.8*bore,'the '+rig+' seat spans '+reach+' m in a coil mouth of '+bore+' m at open '+open)
      }
    }
  })
}))

test('hedge shears and loppers share one bolt, part their grips and close on rubber stops',()=>withMaterials(materials=>{
  for (const [kind,a,b,upper,lower] of [['hedgeShears','upper','lower','blade.upper','blade.lower'],
    ['loppers','blade','hook','blade.cut','blade.hook']]) {
    const plan=planObject(kind),m=plan.measures,bolt=[0,m.plane,m.pivot[2]]
    assert.ok(m.jaw>.5&&m.jaw<1.1,kind+' opening')
    let spread=-1
    for (const open of [0,.25,.5,.75,1]) {
      const pose=describeObject(plan,{open}),r=pose.rigs
      close(pose.jawAngle,open*m.jaw)
      same(at(r[a],bolt),at(r[b],bolt))
      same(at(r[a],bolt),pose.anchors.find(x=>x.id==='pivot').position)
      close(angle(r[a].z,r[b].z),pose.jawAngle)
      close(dot(r[a].y,r[b].y),1,1e-9,kind+' halves stay in one plane')
      const hands=[a,b].map(id=>pose.anchors.find(x=>x.id==='grip.'+id).position)
      const next=Math.hypot(...sub(hands[0],hands[1]))
      assert.ok(next>spread,kind+' grips part as the jaw opens')
      spread=next
      assert.ok(pose.contacts.every(c=>c.active&&Math.abs(c.position[1])<1e-9))
    }
    assert.ok(spread>.2,kind+' needs both hands when open')
    withModel(plan,{lod:'mid',materials},model=>{
      close(part(model,upper).min[1],part(model,lower).max[1],1e-6,kind+' blades shear face to face')
      assert.equal(part(model,upper).rig,a)
      assert.equal(part(model,lower).rig,b)
      // The bolt clamps the two flat eyes of the shanks between nut and head.
      const eyes=[b,a].map(id=>part(model,'pivot.eye.'+id)),head=part(model,'pivot.head'),nut=part(model,'pivot.nut')
      close(eyes[0].max[1],eyes[1].min[1],1e-6,kind+' eyes lie on one another')
      assert.ok(head.min[1]>=eyes[1].max[1]-1e-6&&head.min[1]-eyes[1].max[1]<.001,kind+' bolt head is drawn down on the upper eye')
      assert.ok(nut.max[1]<=eyes[0].min[1]+1e-6&&eyes[0].min[1]-nut.max[1]<.003,kind+' nut is drawn up under the lower eye')
      model.setState({open:0})
      const pads=[a,b].map(id=>extent(points(soup(model,'stop.pad.'+id))))
      const meet=pads[0].min[0]-pads[1].max[0]
      assert.ok(meet>0&&meet<.002,kind+' closes on its rubber stops, gap '+meet)
      assert.equal(part(model,'stop.pad.'+a).slot,'rubber')
      model.setState({open:1})
      const wide=[a,b].map(id=>extent(points(soup(model,'stop.pad.'+id))))
      assert.ok(wide[0].min[0]-wide[1].max[0]>.02,kind+' stops part when open')
    })
  }
}))

test('the grass shear lever drives the upper blade through its slotted tail between spring and stops',()=>withMaterials(materials=>{
  const plan=planObject('grassShears'),m=plan.measures,P=m.pivot,Q=m.hinge
  const closed=Math.atan2(Q[2]-P[2],m.drive)
  // The drive pin hangs from the lever and leans with it. It is followed
  // where its axis crosses the middle of the tail plate.
  const drive=r=>{
    const top=at(r.lever,[m.drive,Q[1],Q[2]]),low=at(r.lever,[m.drive,Q[1]-m.finger,Q[2]])
    const k=(1.5*m.blade-low[1])/(top[1]-low[1])
    return low.map((v,i)=>v+k*(top[i]-v))
  }
  let jaw=-1
  for (let i=0;i<=20;i++) {
    const open=i/20,pose=describeObject(plan,{open}),r=pose.rigs
    same(at(r.lever,Q),Q)
    same(at(r.blade,P),P)
    close(pose.leverAngle,-open*m.swing)
    // The pin must stay on the axis of the radial slot and between its ends.
    const pin=drive(r)
    const slot=[0,1,2].map(k=>Math.cos(closed)*r.blade.x[k]+Math.sin(closed)*r.blade.z[k])
    const arm=[pin[0]-P[0],0,pin[2]-P[2]],reach=Math.hypot(arm[0],arm[2])
    close(cross(arm,slot)[1]/reach,0,1e-9,'pin leaves the slot axis at '+open)
    assert.ok(dot(arm,slot)>0&&reach>.0138&&reach<.0187,'pin runs off the slot at '+open)
    assert.ok(pose.jawAngle>=jaw,'releasing the lever opens the blades steadily')
    jaw=pose.jawAngle
    const grip=pose.anchors.find(a=>a.id==='grip.upper').position
    assert.ok(open===0||grip[1]>m.grip[1],'the released lever rises')
  }
  close(describeObject(plan,{open:0}).jawAngle,0)
  assert.ok(jaw>.35&&jaw<.7,'full blade opening of '+jaw+' rad')
  withModel(plan,{lod:'mid',materials},model=>{
    assert.equal(part(model,'blade.upper').rig,'blade')
    assert.equal(part(model,'blade.tail').rig,'blade')
    assert.equal(part(model,'lever.pin').rig,'lever')
    assert.equal(part(model,'blade.lower').rig,'fixed')
    // The torsion spring is wound on the hinge pin between yoke and lever.
    assert.equal(part(model,'spring.coil.0').rig,'fixed')
    assert.equal(part(model,'spring.turn.0').rig,'lever')
    close(part(model,'blade.upper').min[1],part(model,'blade.lower').max[1])
    const seat=part(model,'pivot.head').min[1]-part(model,'blade.upper').max[1]
    assert.ok(seat>=-1e-6&&seat<.001,'the bolt head is drawn down on the upper blade')
    // The leaning pin keeps clear of the walls of its slot over the whole stroke.
    const stud=extent(local(model,'lever.pin')),thick=(stud.max[0]-stud.min[0])/2
    for (const open of [0,.25,.5,.75,1]) {
      model.setState({open})
      const play=distance(soup(model,'blade.tail'),drive(model.pose.rigs))-thick
      assert.ok(play>.0003&&play<.0015,'the drive pin has '+play+' m of play in its slot at open '+open)
    }
    const bar=extent(points(soup(model,'yoke.stop')))
    const centre=bar.min.map((v,i)=>(v+bar.max[i])/2),radius=(bar.max[1]-bar.min[1])/2
    model.setState({open:1})
    const raised=distance(soup(model,'lever.strap'),centre)
    assert.ok(raised>radius&&raised<radius+.0006,'the raised lever meets its stop bar, '+raised)
    // The spring leg lifts the strap from below and passes under the bar.
    const leg=extent(points(soup(model,'spring.arm')))
    assert.ok(distance(soup(model,'spring.arm'),[(leg.min[0]+leg.max[0])/2,centre[1],centre[2]])>radius+.003,
      'the spring leg stays clear of the stop bar')
    model.setState({open:0})
    assert.ok(distance(soup(model,'lever.strap'),centre)>radius+.002,'the squeezed lever leaves the stop bar')
    // Squeezed, the upper grip comes down on the rubber buffer of the lower one.
    const lower=extent(points(soup(model,'grip.lower'))),upper=extent(points(soup(model,'grip.upper')))
    const buffer=extent(points(soup(model,'grip.buffer')))
    assert.ok(upper.min[1]>lower.max[1],'grips keep '+(upper.min[1]-lower.max[1])+' m apart')
    assert.ok(Math.abs(upper.min[1]-buffer.max[1])<.001,'the buffer fills the gap between the grips')
    assert.equal(part(model,'grip.buffer').slot,'rubber')
  })
}))

test('saw teeth are cut into the plate and the folding blade swings from kerf to stop',()=>withMaterials(materials=>{
  const saw=planObject('pruningSaw')
  const plates=Object.fromEntries(lods.map(lod=>[lod,withModel(saw,{lod,materials},model=>({...part(model,'blade')}))]))
  assert.ok(plates.near.count>4*plates.far.count&&plates.mid.count>2*plates.far.count,'pruning saw teeth are geometry')
  const proud=plates.far.min[0]-plates.mid.min[0]
  assert.ok(proud>.0015&&proud<.006,'teeth stand '+proud+' m proud of the root line')
  const set=(plates.near.max[1]-plates.near.min[1])-(plates.mid.max[1]-plates.mid.min[1])
  assert.ok(set>.0003&&set<.001,'alternate teeth are set by '+set+' m')
  withModel(saw,{lod:'mid',materials},model=>{
    for (const i of [0,1,2]) assert.equal(part(model,'sawnut.'+i).slot,'brass')
    const hang=model.anchors.find(a=>a.id==='hang')
    assert.ok(distance(soup(model,'blade'),hang.position)>.003,'the hanging hole is open')
  })

  const plan=planObject('foldingSaw'),m=plan.measures,P=m.pivot
  const tips=Object.fromEntries(lods.map(lod=>[lod,withModel(plan,{lod,materials},model=>{
    const teeth=local(model,'blade').filter(p=>p[0]<P[0]-.0075&&p[2]<P[2]-.012)
    return new Set(teeth.map(p=>Math.round(p[2]*1000))).size
  })]))
  assert.ok(tips.near>=40&&tips.mid>=20&&tips.mid<=22&&tips.far===0,'folding saw teeth '+JSON.stringify(tips))
  for (const open of [0,.5,1]) {
    const pose=describeObject(plan,{open}),tip=pose.anchors.find(a=>a.id==='tip')
    close(pose.bladeAngle,(1-open)*Math.PI)
    same(at(pose.rigs.blade,P),P)
    close(Math.hypot(tip.position[0]-P[0],tip.position[2]-P[2]),Math.hypot(.004,m.reach))
    if (open===1) same(tip.direction,[0,0,-1])
    if (open===0) same(tip.direction,[0,0,1])
    if (open===.5) same(tip.direction,[-1,0,0])
  }
  withModel(plan,{lod:'mid',materials},model=>{
    const lower=part(model,'cheek.lower'),upper=part(model,'cheek.upper'),blade=part(model,'blade')
    assert.equal(blade.rig,'blade')
    close(lower.min[1],0)
    assert.ok(blade.min[1]>lower.max[1]+.0005&&blade.max[1]<upper.min[1]-.0005,'the blade runs free in an open kerf')
    model.setState({open:0})
    const folded=extent(points(soup(model,'blade'))),cheek=extent(points(soup(model,'cheek.lower')))
    for (const i of [0,2]) {
      assert.ok(folded.min[i]>cheek.min[i]&&folded.max[i]<cheek.max[i],'the folded blade hides in the handle on axis '+i)
    }
    model.setState({open:1})
    const out=extent(points(soup(model,'blade'))),spine=extent(points(soup(model,'spine')))
    assert.ok(out.min[2]<cheek.min[2]-.14,'the open blade reaches '+(cheek.min[2]-out.min[2])+' m ahead')
    const stop=spine.min[2]-out.max[2]
    assert.ok(stop>0&&stop<.003,'the open tang rests before the spine strip, gap '+stop)
    assert.ok(model.anchors.find(a=>a.id==='lock').position[1]>upper.max[1]+.008,'the wing nut stands above the cheek')
  })
}))

test('the billhook carries a double ground blade with a forward beak on a tang handle',()=>withMaterials(materials=>{
  const plan=planObject('billhook'),m=plan.measures
  withModel(plan,{lod:'near',materials},model=>{
    const blade=part(model,'blade'),rows=local(model,'blade')
    close(blade.max[1]-blade.min[1],m.blade)
    const reach=Math.min(...rows.map(p=>p[0])),beak=rows.filter(p=>p[0]<reach+1e-5)
    assert.ok(beak.every(p=>Math.abs(p[1]-m.plane)<.001),'the beak is drawn out thin on the centre line')
    const belly=rows.filter(p=>p[2]>m.ferrule[2]-.14&&p[2]<m.ferrule[2]-.03)
    const edge=belly.reduce((a,b)=>b[0]<a[0]?b:a)
    close(edge[1],m.plane,1e-6,'the edge runs on the centre line of a double bevel')
    assert.ok(reach<edge[0]-.03,'the beak hooks '+(edge[0]-reach)+' m past the belly of the edge')
    assert.ok(beak[0][2]>blade.min[2]+.02,'the crown of the hook rises beyond its point')
    const anchors=Object.fromEntries(model.anchors.map(a=>[a.id,a]))
    const steel=soup(model,'blade')
    assert.ok(distance(steel,anchors.beak.position)<.0015&&distance(steel,anchors.edge.position)<.0015)
    assert.equal(part(model,'ferrule').slot,'steel')
    assert.equal(part(model,'handle').slot,'wood')
    const handle=part(model,'handle'),cap=part(model,'cap'),ferrule=part(model,'ferrule')
    assert.ok(handle.max[1]-handle.min[1]>2*m.plane-1e-6&&cap.min[2]>=handle.max[2]-1e-6,'the tang is peened over an end cap')
    assert.ok(ferrule.min[2]>=blade.max[2]-1e-6&&handle.min[2]>ferrule.min[2],'the blade shoulders against the ferrule')
    // It rests on the swell of the handle and on the crown of the hook.
    assert.deepEqual(model.contacts.map(c=>c.id).sort(),['belly','crown.back','crown.front'])
  })
}))

test('folding knives close into their handles and keep three distinct blade forms',()=>withMaterials(materials=>{
  const shapes={}
  for (const kind of knives) {
    const plan=planObject(kind),m=plan.measures,P=m.pivot
    for (const open of [0,.5,1]) {
      const pose=describeObject(plan,{open}),tip=pose.anchors.find(a=>a.id==='tip')
      close(pose.bladeAngle,(1-open)*Math.PI)
      same(at(pose.rigs.blade,P),P)
      close(Math.hypot(tip.position[0]-P[0],tip.position[2]-P[2]),Math.hypot(...m.tip))
      if (open===1) same(tip.position,[P[0]+m.tip[0],tip.position[1],P[2]+m.tip[1]])
      if (open===.5) assert.ok(tip.position[0]<P[0]-m.reach*.8,kind+' opens on the belly side')
    }
    withModel(plan,{lod:'mid',materials},model=>{
      const blade=part(model,'blade'),spring=part(model,'spring')
      const liners=[part(model,'liner.lower'),part(model,'liner.upper')]
      assert.equal(blade.rig,'blade')
      assert.equal(part(model,'bolster.lower').slot,'steel')
      assert.equal(part(model,'liner.lower').slot,'brass')
      close(part(model,'scale.lower').min[1],0)
      // The back spring fills the gap between the liners; the blade runs free in it.
      close(spring.min[1],liners[0].max[1])
      close(spring.max[1],liners[1].min[1])
      assert.ok(blade.min[1]>liners[0].max[1]+.0002&&blade.max[1]<liners[1].min[1]-.0002,kind+' blade clearance')
      const stop=spring.min[2]-blade.max[2]
      assert.ok(stop>0&&stop<.0015,kind+' tang stops '+stop+' m before the spring')
      model.setState({open:0})
      const folded=extent(points(soup(model,'blade'))),hilt=extent(points(soup(model,'liner.lower')))
      for (const i of [0,2]) {
        assert.ok(folded.min[i]>hilt.min[i]&&folded.max[i]<hilt.max[i],kind+' blade folds into the handle on axis '+i)
      }
      // Folded, the edge lies in the open well beside the back spring, not in it.
      const back=soup(model,'spring')
      assert.ok(!points(soup(model,'blade')).some(p=>inside(back,p)),kind+' blade folds into its back spring')
      model.setState({open:1})
      const out=extent(points(soup(model,'blade')))
      assert.ok(hilt.min[2]-out.min[2]>.75*m.reach,kind+' shows its blade when open')
      // Blade form in the frame of the open blade.
      const rows=local(model,'blade'),end=Math.min(...rows.map(p=>p[2]))
      const point=Math.min(...rows.filter(p=>p[2]<end+.0005).map(p=>p[0]))
      const straight=rows.filter(p=>p[2]>P[2]-.04).reduce((a,b)=>b[0]<a[0]?b:a)
      shapes[kind]={sweep:point-straight[0],bevel:(straight[1]-blade.min[1])/(blade.max[1]-blade.min[1]),
        width:blade.max[0]-blade.min[0],ids:new Set(model.parts.map(p=>p.id))}
    })
  }
  const {graftingKnife:graft,buddingKnife:bud,pruningKnife:prune}=shapes
  assert.ok(Math.abs(graft.sweep)<.001,'the grafting edge runs straight to its point')
  assert.ok(bud.sweep>.005,'the budding blade sweeps up to its point')
  assert.ok(prune.sweep<-.002,'the pruning blade hooks down to its point')
  close(graft.bevel,0,1e-3,'the grafting blade is ground on one face')
  close(bud.bevel,.5,1e-3,'the budding blade is ground on both faces')
  close(prune.bevel,.5,1e-3,'the pruning blade is ground on both faces')
  assert.ok(prune.width>graft.width+.003&&prune.width>bud.width+.003)
  assert.ok(graft.ids.has('shield')&&!bud.ids.has('shield'))
  assert.ok(bud.ids.has('lifter')&&!graft.ids.has('lifter')&&!prune.ids.has('lifter'),'only the budding knife lifts bark')
  assert.ok(prune.ids.has('cap.lower')&&bud.ids.has('cap.lower')&&!graft.ids.has('cap.lower'))
}))

test('axe, hatchet and maul differ in head, poll and haft and lie on cheek and knob',()=>withMaterials(materials=>{
  const heads={}
  for (const kind of ['axe','hatchet','splittingMaul']) {
    const plan=planObject(kind),m=plan.measures
    withModel(plan,{lod:'near',materials},model=>{
      const head=part(model,'head'),haft=part(model,'haft'),rows=local(model,'head')
      close(head.min[1],0,1e-6,kind+' cheek lies in the rest plane')
      close(head.max[1],2*m.plane,1e-6,kind+' head thickness')
      const edge=rows.filter(p=>p[0]<head.min[0]+.002),bit=rows.filter(p=>p[0]<head.min[0]+.014)
      assert.ok(edge.length>0&&edge.every(p=>Math.abs(p[1]-m.plane)<1e-5),kind+' is ground to a sharp bit')
      const poll=extent(rows.filter(p=>p[0]>head.max[0]-1e-4))
      heads[kind]={poll:poll.max[1]-poll.min[1],thick:head.max[1]-head.min[1],
        bit:extent(bit).max[2]-extent(bit).min[2],beard:(head.max[2]-m.eye[2])/(m.eye[2]-head.min[2]),
        length:haft.max[2]-haft.min[2],slot:head.slot,ids:new Set(model.parts.map(p=>p.id))}
      // The haft passes through the eye and is wedged at the far side.
      assert.equal(haft.slot,'wood')
      assert.ok(haft.min[2]<m.eye[2]-.02&&haft.min[2]<head.min[2]+.035,kind+' haft fills the eye')
      const wedge=part(model,'wedge')
      assert.ok(Math.abs((wedge.min[2]+wedge.max[2])/2-haft.min[2])<.002,kind+' wedge sits in the end grain')
      const anchors=Object.fromEntries(model.anchors.map(a=>[a.id,a])),steel=soup(model,'head')
      assert.ok(dot(anchors.bit.direction,anchors.poll.direction)<-.999,kind+' bit and poll face apart')
      assert.ok(distance(steel,anchors.bit.position)<.0015,kind+' bit anchor lies on the edge')
      assert.ok(distance(steel,anchors.poll.position)<.0015,kind+' poll anchor lies on the striking face')
      assert.equal(anchors.poll.role,'strike')
      assert.ok(distance(soup(model,'haft'),anchors.grip.position)<.02&&anchors.grip.position[2]>anchors.throat.position[2])
      const ids=model.contacts.map(c=>c.id)
      assert.ok(['cheek.back','cheek.front','knob'].every(id=>ids.includes(id)),kind+' supports '+ids)
    })
  }
  const {axe,hatchet,splittingMaul:maul}=heads
  assert.ok(maul.thick>axe.thick+.015&&axe.thick>hatchet.thick,'head thickness')
  assert.ok(maul.poll>.04&&axe.poll>.02&&axe.poll<.035&&hatchet.poll>.02,'only the maul has a sledge poll')
  assert.ok(maul.length>axe.length&&axe.length>1.8*hatchet.length,'haft lengths')
  assert.ok(hatchet.beard>2.5&&axe.beard<1.5&&Math.abs(maul.beard-1)<.05,'only the hatchet is bearded')
  assert.ok(hatchet.bit>.1&&axe.bit>.11&&maul.bit<.08,'the maul splits with a narrow wedge')
  assert.deepEqual([axe.slot,hatchet.slot,maul.slot],['steel','steel','paint'])
  assert.ok(maul.ids.has('collar')&&!axe.ids.has('collar')&&!hatchet.ids.has('collar'),'only the maul wears an overstrike collar')
}))
