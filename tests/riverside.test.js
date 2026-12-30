import test from 'node:test'
import assert from 'node:assert/strict'
import { Matrix4, Raycaster, Vector3 } from 'three'
import { planObject, describeObject, createMaterials, buildObject, prepareObject } from 'alltagjs'
import { specs, netPoint, rackSeats } from '../src/collections/riverside-plans.js'
import { point, add, sub, mul } from '../src/math.js'

const close=(a,b,tol=1e-6)=>assert.ok(Math.abs(a-b)<tol,a+' vs '+b)
const anchor=(p,id)=>p.anchors.find(a=>a.id===id).position
const models=(kind,fn)=>{
  const materials=createMaterials({size:0})
  try {
    for(const lod of ['near','mid','far']){
      const m=buildObject(planObject(kind,{seed:1993}),{materials,lod})
      try {m.group.updateMatrixWorld(true);fn(m)} finally {m.dispose()}
    }
  } finally {materials.dispose()}
}
function first(m,p,d) {
  return new Raycaster(new Vector3(...p),new Vector3(...d)).intersectObject(m.group,true)[0]?.point
}
function vertices(m,id,fn) {
  const part=m.parts.find(p=>p.id===id)
  assert.ok(part,id)
  const mesh=m.group.getObjectByName(part.rig+'/'+part.slot),g=mesh.geometry,v=new Vector3()
  for(let i=part.first;i<part.first+part.count;i++)
    fn(v.fromBufferAttribute(g.attributes.position,g.index.getX(i)).applyMatrix4(mesh.matrix))
}

test('the open throats lead into the pot and the fyke, and the cork is drilled through',()=>{
  models('eelTrap',m=>{
    assert.ok(first(m,[-.6,.15,0],[1,0,0]).x>.44)
    const heights=[]
    for(const i of [0,1])vertices(m,'pot.hoop.'+i,v=>heights.push(v.y))
    close(Math.min(...heights),0,.001)
  })
  models('fykeNet',m=>{
    assert.equal(m.parts.filter(p=>/^hoop\.\d$/.test(p.id)).length,5)
    assert.equal(m.parts.filter(p=>/^throat\.\d$/.test(p.id)).length,2)
    for(const [i,x] of [0,2].entries()){
      const [tx,ty,tz]=anchor(m.pose,'throat.'+i)
      const block=first(m,[tx-.3,ty,tz],[1,0,0])
      assert.ok(!block||block.x>tx)
      vertices(m,'throat.'+x,v=>close(Math.hypot(v.y-ty,v.z-tz),m.plan.measures.throat[i],.004))
    }
    assert.ok(m.parts.some(p=>p.id==='closing.cord'))
  })
  models('corkFloat',m=>{
    assert.equal(first(m,[-.2,.04,0],[1,0,0]),undefined)
    assert.ok(first(m,[-.2,.06,0],[1,0,0]))
  })
})

test('pot centres touch in pairs and the bindings bear the stack',()=>{
  models('fishTrapStack',m=>{
    for(const [i,j] of [[0,1],[0,2],[1,2]])
      close(Math.hypot(...sub(anchor(m.pose,'mouth.'+i),anchor(m.pose,'mouth.'+j))),m.plan.measures.radius*2)
    for(const i of [0,1]){
      let low=Infinity
      vertices(m,'stack.tie.'+i,v=>{low=Math.min(low,v.y)})
      close(low,0,.0015)
    }
  })
})

test('the creel has an open fish slot and its tongue moves about the hinge',()=>{
  models('fishBasket',m=>{
    close(first(m,[0,.6,0],[0,-1,0]).y,.0125,.001)
    for(const c of m.contacts){
      const bearing=new Vector3(...c.position)
      let nearest=Infinity
      vertices(m,'base',v=>{nearest=Math.min(nearest,v.distanceTo(bearing))})
      assert.ok(nearest<.0001,c.id)
    }
    const h=anchor(m.pose,'hinge'),r=Math.hypot(...sub(anchor(m.pose,'tongue'),h))
    for(const lid of [.25,.75,1,0]){
      const p=m.setState({lid})
      assert.deepEqual(anchor(p,'hinge'),h)
      close(Math.hypot(...sub(anchor(p,'tongue'),h)),r)
      if(lid===1)assert.ok(anchor(p,'tongue')[1]>.44)
    }
  })
})

test('the bedding supports three separate fish inside the four walls',()=>{
  models('fishCrate',m=>{
    const bodies=m.parts.filter(p=>p.id.endsWith('.flank')).sort((a,b)=>a.min[2]-b.min[2])
    assert.equal(bodies.length,3)
    const bed=m.parts.find(p=>p.id==='straw')
    for(const [i,body] of bodies.entries()){
      assert.ok(body.min[1]<bed.max[1]&&body.max[1]>bed.max[1])
      assert.ok(body.min[1]>.04&&body.max[1]<.15)
      if(i)assert.ok(body.min[2]>bodies[i-1].max[2])
      for(const p of m.parts.filter(p=>p.id.startsWith('perch.'+i+'.'))){
        assert.ok(p.min[0]>-.28&&p.max[0]<.28&&p.min[2]>-.184&&p.max[2]<.184,p.id)
      }
    }
  })
})

test('head and foot ropes keep their floats and weights in both arrangements',()=>{
  const meshes={}
  for(const kind of ['dryingNet','heapedNet'])models(kind,m=>{
    const e=m.plan.measures
    assert.deepEqual([e.length,e.depth,e.corks,e.leads],[3,1.25,12,24])
    const cut=m.parts.filter(p=>p.id.startsWith('linen.')).map(p=>[p.id,p.count])
    if(kind==='dryingNet')meshes[m.lod]=cut
    else assert.deepEqual(cut,meshes[m.lod])
    assert.equal(m.parts.filter(p=>p.id.startsWith('foot.tie.')).length,e.leads+1)
    assert.equal(m.parts.filter(p=>/^lead\.\d+$/.test(p.id)).length,e.leads)
    for(let i=0;i<e.corks;i++){
      const centre=anchor(m.pose,'cork.'+i)
      const disc=m.parts.find(p=>p.id==='cork.'+i)
      for(let k=0;k<3;k++)assert.ok(centre[k]>disc.min[k]&&centre[k]<disc.max[k])
    }
    if(kind==='dryingNet')for(let i=0;i<3;i++){
      const mid=netPoint(e,(i+.5)/3,0)
      assert.ok(netPoint(e,i/3,0)[1]-mid[1]>.09)
      assert.ok(mid[1]-netPoint(e,(i+.5)/3,1)[1]>1.14)
    }
    else for(let i=0;i<e.leads;i++)close(netPoint(e,(i+.5)/e.leads,1)[1],e.sinker,.00001)
  })
})

test('the gathered net clears the corks and preserves both line lengths',()=>{
  const hanging=planObject('dryingNet').measures,heap=planObject('heapedNet').measures
  const length=(m,v)=>{
    let L=0,last=netPoint(m,0,v)
    for(let i=1;i<=240;i++){
      const p=netPoint(m,i/240,v)
      L+=Math.hypot(...sub(p,last))
      last=p
    }
    return L
  }
  for(const edge of [0,1])close(length(heap,edge),length(hanging,edge),.02)
  models('heapedNet',m=>{
    const centres=m.anchors.filter(a=>a.id.startsWith('cork.')).map(a=>a.position)
    for(const [x,y,z] of centres){
      close(y,heap.cork)
      const r=heap.cork-.002
      const inside=m.parts.filter(p=>p.id.startsWith('linen.')&&p.min[2]<z+r&&p.max[2]>z-r&&p.min[0]<x+r&&p.max[0]>x-r)
      for(const p of inside)vertices(m,p.id,v=>{
        // An inscribed core catches thread passing through a disc.
        assert.ok((v.x-x)**2+(v.y-y)**2+(v.z-z)**2>.015**2)
      })
    }
  })
})

test('the glass float closes its two walls at the seal, under the cord eye',()=>{
  models('glassFloat',m=>{
    const part=id=>m.parts.find(p=>p.id===id)
    const outer=part('glass'),inner=part('lining'),seal=part('seal')
    assert.equal(outer.slot,'window')
    assert.equal(inner.slot,'window')
    assert.ok(outer.min[1]<inner.min[1]&&inner.max[1]<outer.max[1])
    close(seal.min[1],inner.max[1])
    assert.ok(seal.max[1]>outer.max[1])
    assert.ok(anchor(m.pose,'eye')[1]>seal.max[1])
  })
})

test('each implement has a seat on the sill and an upper bearing',()=>{
  const plan=planObject('oarRack'),p=describeObject(plan),m=plan.measures
  for(const {name,front,axis,base,r} of rackSeats(m)){
    close(sub(base,mul(front,r))[1],m.sill)
    const seat=anchor(p,'rest.'+name)
    const centre=add(seat,mul(front,r))
    const y=(centre[1]-base[1])/axis[1]
    close(Math.hypot(...sub(point(p.rigs[name],[0,y,0]),centre)),0)
  }
})

test('the landing uses the well bucket, with the same bail travel and a pitched board',()=>{
  const p=planObject('washingPlank'),bucket=planObject('wellBucket')
  for(const bail of [0,.5,1]){
    const a=describeObject(p,{bail}),b=describeObject(bucket,{bail})
    const hand=anchor(a,'grip')
    close(Math.hypot(...sub(sub(hand,p.measures.pail),anchor(b,'grip'))),0)
    assert.ok(anchor(a,'handle')[1]>anchor(a,'wash')[1]&&anchor(a,'wash')[1]>anchor(a,'edge')[1])
  }
})

test('the stock anchor has a closed forging from one palm to the other',()=>{
  models('stockAnchor',m=>{
    const edges=new Map(),tri=[]
    vertices(m,'arms',v=>{
      // Weld the duplicated UV seam at micrometre precision.
      tri.push(v.toArray().map(x=>Math.round(x*1e6)).join(','))
      if(tri.length<3)return
      for(let i=0;i<3;i++){
        const a=tri[i],b=tri[(i+1)%3],edge=a<b?a+'/'+b:b+'/'+a
        const sides=edges.get(edge)??[]
        sides.push(a<b?1:-1)
        edges.set(edge,sides)
      }
      tri.length=0
    })
    assert.ok(edges.size)
    for(const [key,sides] of edges)assert.ok(sides.length===2&&sides[0]===-sides[1],key)
  })
})

test('both anchors rest on three real bearings, with room in the line ring',()=>{
  for(const kind of ['stockAnchor','grapnel'])models(kind,m=>{
    for(const c of m.contacts){
      close(c.position[1],0)
      const [x,,z]=c.position
      let nearest=Infinity
      for(const p of m.parts)vertices(m,p.id,v=>{
        nearest=Math.min(nearest,Math.hypot(v.x-x,v.y,v.z-z))
      })
      assert.ok(nearest<.014,kind+' / '+c.id+' '+nearest)
    }
    const a=new Vector3(...anchor(m.pose,'ring'))
    vertices(m,'ring',v=>close(a.distanceTo(v),m.plan.measures.ring,.0081))
  })
})

test('all riverside kinds share their indexed buffers across instances',()=>{
  const materials=createMaterials({size:0})
  try {
    for(const k of Object.keys(specs))for(const lod of ['near','far']){
      const p=prepareObject(planObject(k,{seed:29}),{lod,materials})
      const copy=p.instantiate([{id:'one',matrix:new Matrix4()},{id:'two',matrix:new Matrix4().makeTranslation(3,0,0)}])
      try {
        assert.equal(copy.stats.triangles,p.stats.triangles*2,k)
        assert.equal(copy.stats.drawCalls,p.stats.drawCalls,k)
        if(lod==='far')assert.ok(p.stats.triangles<=4000&&p.stats.drawCalls<=5,k)
        assert.ok(copy.group.children.every(mesh=>mesh.isInstancedMesh&&copy.idAt(mesh,1)==='two'))
      } finally {copy.dispose();p.dispose()}
    }
  } finally {materials.dispose()}
})
