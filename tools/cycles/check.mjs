import assert from 'node:assert/strict'
import { Box3, Matrix4, Ray, Triangle, Vector3 } from 'three'
import { kinds } from 'alltagjs/plan'
import { actions, controlAt, film, frameAt, shot, views } from './camera.mjs'
import { dress } from './layout.mjs'
import { room } from './hall.mjs'
import { createStage, measure, offset, rad, transform } from './stage.mjs'

// A yawed solid prism, not an axis-aligned world box. The long diagonals
// on the floor are real aisles. Tolerance for dressed timber is 0.5 mm.
const eps = .0005
function local(a,x,z) {
  const c=Math.cos(rad(a.yaw)), s=Math.sin(rad(a.yaw))
  return [c*(x-a.x)-s*(z-a.z), s*(x-a.x)+c*(z-a.z)]
}

function inset(a,b) {
  const [x,z] = local(a,b.x,b.z)
  const c=Math.abs(Math.cos(rad(a.yaw-b.yaw))), s=Math.abs(Math.sin(rad(a.yaw-b.yaw)))
  return [(a.w-b.w*c-b.d*s)/2-Math.abs(x), (a.d-b.w*s-b.d*c)/2-Math.abs(z)]
}

export function penetration(a,b) {
  const y = Math.min(a.top,b.top) - Math.max(a.bottom,b.bottom)
  if (y <= eps) return 0
  const [x,z] = local(a,b.x,b.z), [u,v] = local(b,a.x,a.z)
  const c=Math.abs(Math.cos(rad(a.yaw-b.yaw))), s=Math.abs(Math.sin(rad(a.yaw-b.yaw)))
  return Math.min(y, (a.w+b.w*c+b.d*s)/2-Math.abs(x), (a.d+b.w*s+b.d*c)/2-Math.abs(z),
    (b.w+a.w*c+a.d*s)/2-Math.abs(u), (b.d+a.w*s+a.d*c)/2-Math.abs(v))
}

// Where a counter sits *inside* the parent's envelope (the market
// awning), test the child's entire prism against actual parent triangles.
// Also used to check the underside of a hull over two separate trestles.
function intersects(stage, prop, box, lo, hi, accept) {
  const zone = new Box3(new Vector3(-box.w/2,lo,-box.d/2),new Vector3(box.w/2,hi,box.d/2))
  const basis = transform(box,0).invert().multiply(prop.matrix), tri = new Triangle(), m = new Matrix4()
  for (const mesh of stage.stock.get(prop.kind).model.group.children) {
    if (!mesh.visible) continue
    assert.ok(!mesh.isInstancedMesh, 'Expected a single supporting surface on ' + prop.id)
    const {index,attributes:{position},drawRange} = mesh.geometry
    m.multiplyMatrices(basis,mesh.matrix)
    for (let i=drawRange.start; i<Math.min(index.count,drawRange.start+drawRange.count); i+=3) {
      tri.setFromAttributeAndIndices(position,index.getX(i),index.getX(i+1),index.getX(i+2))
      tri.a.applyMatrix4(m)
      tri.b.applyMatrix4(m)
      tri.c.applyMatrix4(m)
      if (zone.intersectsTriangle(tri) && (!accept || accept(tri))) return true
    }
  }
  return false
}

// A public surface can have a cut-out or a raised rim. At least one real
// bottom vertex must meet the parent mesh at that point, in the same XZ
// frame. Seeing some part of a table within the footprint isn't enough.
function touchesParent(stage,p) {
  const lo=p.bottom-eps, hi=p.bottom+eps, points=[]
  intersects(stage,p,p,lo,hi,tri=>{
    for (const v of [tri.a,tri.b,tri.c]) if (v.y<=hi) points.push(v.clone())
    return false
  })
  const ray = new Ray(new Vector3(),new Vector3(0,-1,0)), hit = new Vector3()
  return intersects(stage,p.surface.parent,p,lo,hi,tri=>points.some(v=>{
    ray.origin.set(v.x,v.y+eps,v.z)
    return ray.intersectTriangle(tri.a,tri.b,tri.c,false,hit) && hit.y>=v.y-eps
  }))
}

function restsOn(stage,p,errors) {
  const s=p.surface
  const {model} = stage.stock.get(p.kind)
  // Recover the pose in the measured prism from the *placed* mesh. This
  // catches a stale support or a transform that drifted after placement.
  const basis = transform(p,p.bottom).invert().multiply(p.matrix)
  const actual = measure(model,basis)
  if (Math.abs(actual.min.y)>eps || actual.max.y>p.top-p.bottom+eps ||
      Math.max(actual.max.x,-actual.min.x)>p.w/2+eps || Math.max(actual.max.z,-actual.min.z)>p.d/2+eps)
    errors.push(p.id+' outside its supported envelope')
  for (const rod of p.drops ?? [])
    if (!intersects(stage,p,rod,rod.bottom-eps,rod.bottom+eps)) errors.push(p.id+' misses '+rod.id)
  if (s.ends) {
    for (const post of s.ends)
      if (!intersects(stage,p,{...post,w:post.w+2*eps},p.top-.03,p.top+eps)) errors.push(p.id+' misses '+post.id)
    return
  }
  if (s.ceiling) {
    const y=s.ceiling.bottom
    if (!intersects(stage,p,s.ceiling,y-eps,y+eps)) errors.push(p.id+' misses its suspension')
    return
  }
  if (s.pieces) {
    for (const deck of s.pieces)
      if (!intersects(stage,p,deck,deck.top-eps,deck.top+eps)) errors.push(p.id+' misses '+deck.id)
    return
  }
  if (Math.abs(p.bottom-s.top)>eps) errors.push(p.id+' above '+s.id)
  const margin = Math.min(...inset(s,p))
  if (margin < (s.bevel ?? 0)-eps) errors.push(p.id+' overhangs '+s.id+' ('+mm(margin)+')')
  if (s.parent) {
    if (!touchesParent(stage,p)) errors.push(p.id+' lacks contact on '+s.id)
    if (intersects(stage,s.parent,p,p.bottom+eps,p.top)) errors.push(p.id+' cuts into '+s.id)
  }
}

const mm = value => (value*1000).toFixed(1)+' mm'

// Follow the fixed joinery from the floor. A prop can touch its shelf
// precisely and the shelf can still have no connection to the building.
function checkFixtures(fixtures,errors) {
  const floor = fixtures.find(f=>f.finish==='boards')
  assert.ok(floor && Math.abs(floor.top)<eps,'Missing board floor')
  const connected = [floor], pending = new Set(fixtures)
  pending.delete(floor)
  for (const f of connected) {
    // penetration removes eps at contact. Add it back plus the fitting
    // tolerance on each side so a flush joint also counts.
    const a = {...f,w:f.w+4*eps,d:f.d+4*eps,bottom:f.bottom-2*eps,top:f.top+2*eps}
    for (const b of pending) {
      if (penetration(a,b)<=eps) continue
      pending.delete(b)
      connected.push(b)
    }
  }
  for (const piece of pending) errors.push('Disconnected fixture '+piece.id)
}

export function inspectLayout(stage) {
  const {props,fixtures} = stage, errors = []
  checkFixtures(fixtures,errors)
  const present = new Set([...props,...fixtures])
  function compare(a,b) {
    const depth = penetration(a,b)
    if (depth>eps) errors.push(a.id+' overlaps '+b.id+' by '+mm(depth))
  }
  for (const [i,p] of props.entries()) {
    const s = p.surface
    const supports = s.pieces ?? s.ends ?? [s.ceiling ?? s.parent ?? s]
    for (const support of supports.concat(p.drops ?? []))
      if (!present.has(support)) errors.push(p.id+' missing support '+support.id)
    restsOn(stage,p,errors)
    const limit = room
    for (const s of [-1,1]) for (const t of [-1,1]) {
      const {x,z} = offset(p,s*p.w/2,t*p.d/2)
      if (x<limit.west || x>limit.east || z<limit.back || z>limit.front ||
          p.bottom < -eps || p.top>(z<limit.loft ? limit.high : limit.eaves))
        errors.push(p.id+' outside hall')
    }
    for (let j=0;j<i;j++)
      if (props[j]!==p.surface.parent) compare(p,props[j])
    for (const f of fixtures) {
      if (f.chockFor===p.id) {
        const test = delta=>intersects(stage,p,{...f,w:f.w+2*delta},f.bottom,f.top)
        if (test(-eps) || !test(eps)) errors.push(f.id+' does not fit '+p.id)
      } else compare(p,f)
    }
  }
  return errors
}

function pointGap(x,y,z,solid) {
  const [u,v] = local(solid,x,z)
  return Math.hypot(Math.max(0, Math.abs(u)-solid.w/2),
    Math.max(0, solid.bottom-y, y-solid.top), Math.max(0, Math.abs(v)-solid.d/2))
}

export function clearance(stage) {
  let gap = Infinity, at
  const solids = [...stage.props,...stage.fixtures]
  function check(name,a,b=a) {
    const [x,y,z] = a.slice(0,3).map((v,i)=>(v+b[i])/2)
    const radius = Math.hypot(x-a[0],y-a[1],z-a[2])
    for (const solid of solids) {
      const distance = pointGap(x,y,z,solid)-radius
      if (distance<gap) { gap=distance; at=name+' near '+solid.id }
    }
  }
  // Split at every key, then enclose each whole monotone curve segment
  // in the sphere around its endpoint box. No gaps between point samples.
  for (let k=1; k<film.camera.length; k++) {
    const a=film.camera[k-1].t, b=film.camera[k].t, n=Math.ceil((b-a)*30)
    for (let i=0;i<n;i++) check('film at '+(a+(b-a)*i/n).toFixed(2),frameAt(a+(b-a)*i/n),frameAt(a+(b-a)*(i+1)/n))
  }
  for (const [name,{eye}] of Object.entries(views)) check(name,eye)
  return {gap,at}
}

const heroes = [
  'tramMotorCar','travellingCoach','marketStall','rowingBoat','postClock','newsKiosk',
  'gearPair','typewriter','handLantern','spectacles','secateurs','balanceScale','coffeePot','kettle',
  'mug','appleBasket'
]

function checkFraming(stage) {
  for (const name of Object.keys(views)) {
    const {mm,camera,framing} = shot(name)
    assert.ok(mm>=35 && mm<=50 && Math.abs(camera.getFocalLength()-mm)<1e-8)
    if (name==='share') assert.deepEqual(framing.size,[1280,640])
    else assert.equal(framing.size[0]/framing.size[1],16/9)
    if (name!=='share' && name!=='overview') continue
    const edge = name==='share' ? .8 : 1
    for (const kind of heroes) {
      const p = stage.stock.get(kind).copies[0]
      for (const i of [-1,1]) for (const j of [-1,1]) for (const y of [p.bottom,p.top]) {
        const {x,z} = offset(p,i*p.w/2,j*p.d/2)
        const q = new Vector3(x,y,z).project(camera)
        assert.ok(Math.max(Math.abs(q.x), Math.abs(q.y))<=edge && Math.abs(q.z)<1, kind+' outside '+name+' safe area')
      }
    }
  }
}

function checkAnimation(stage) {
  assert.equal(film.duration,30)
  assert.equal(film.camera[0].t,0)
  assert.equal(film.camera.at(-1).t,film.duration)
  assert.ok(actions.size>=8 && actions.size<=10 && actions.size===film.actions.length)
  for (const [i,key] of film.camera.entries()) {
    assert.ok((!i || key.t>film.camera[i-1].t) && key.mm>=35 && key.mm<=50)
    assert.ok(frameAt(key.t).every(Number.isFinite))
  }
  assert.deepEqual(shot('film',film.duration).camera.matrixWorld,shot('overview').camera.matrixWorld)
  assert.deepEqual(shot('film',film.duration).framing,shot('overview').framing)
  for (const [kind,{control,keys}] of actions) {
    const {model,local,copies} = stage.stock.get(kind)
    const [p] = copies
    assert.equal(copies.length,1)
    // At peak velocity on each stroke, check the moving part itself.
    // The base can enter the frame seconds before a handle or lid.
    for (const [i,[t,value]] of keys.entries()) {
      assert.ok(t>=0 && t<=film.duration && (!i || t>keys[i-1][0]),kind+' key order')
      if (!i) continue
      const time = (t+keys[i-1][0])/2
      const {camera} = shot('film',time)
      model.setState({[control]:value})
      const end = model.group.children.map(m=>m.matrix.clone())
      model.setState({[control]:controlAt(actions.get(kind),time)})
      const inFrame = model.group.children.some((mesh,j)=>{
        if (!mesh.visible || mesh.matrix.equals(end[j])) return false
        if (!mesh.geometry.boundingSphere) mesh.geometry.computeBoundingSphere()
        const q = mesh.geometry.boundingSphere.center.clone()
          .applyMatrix4(mesh.matrix).applyMatrix4(p.matrix).project(camera)
        return Math.max(Math.abs(q.x), Math.abs(q.y))<.96 && Math.abs(q.z)<1
      })
      assert.ok(inFrame,kind+' has no moving part in frame at '+time+' s')
    }
    // Sample between the 65 layout poses as well. Ground contact must
    // persist without translating the model or animating its support.
    const lo = Math.min(...keys.map(k=>k[1])), hi = Math.max(...keys.map(k=>k[1]))
    for (let i=0;i<64;i++) {
      model.setState({[control]:lo+(hi-lo)*(i+.5)/64})
      const b=measure(model,local)
      assert.ok(Math.abs(b.min.y)<eps && b.max.y<=p.h+eps &&
        Math.max(b.max.x,-b.min.x)<=p.w/2+eps && Math.max(b.max.z,-b.min.z)<=p.d/2+eps,
        kind+' leaves its envelope or support')
    }
  }
}

function checkPlacements(stage) {
  const ids = new Set(stage.props.map(p=>p.id))
  assert.equal(ids.size,stage.props.length)
  const m = new Matrix4(), target = new Matrix4()
  for (const {model,copies,batch} of stage.stock.values()) {
    for (const [i,p] of copies.entries()) {
      assert.ok(ids.delete(p.id),'Unknown placement '+p.id)
      const {elements:e} = p.matrix
      for (const j of [0,4,8]) assert.ok(Math.abs(Math.hypot(...e.slice(j,j+3))-1)<1e-8,'Scaled '+p.id)
      assert.ok(Math.abs(p.matrix.determinant()-1)<1e-8,'Non-rigid '+p.id)
      if (batch) {
        for (const mesh of batch.group.children) {
          const src = model.group.children.find(c=>c.name===mesh.name)
          const n = src.isInstancedMesh ? src.count : 1
          assert.equal(mesh.count,n*copies.length)
          for (let k=0;k<n;k++) {
            target.multiplyMatrices(p.matrix,src.matrix)
            if (src.isInstancedMesh) {
              src.getMatrixAt(k,m)
              target.multiply(m)
            }
            mesh.getMatrixAt(i*n+k,m)
            m.premultiply(mesh.matrixWorld)
            assert.ok(m.elements.every((v,j)=>Math.abs(v-target.elements[j])<.000005),'Misplaced instance '+p.id)
          }
        }
      } else assert.ok(model.group.matrixWorld.equals(p.matrix),'Misplaced prop '+p.id)
    }
  }
  assert.equal(ids.size,0)
}

export function verify(stage, time=film.duration) {
  const missing = stage.missing()
  console.log('Missing kinds:', missing.join(', ') || 'none')
  assert.deepEqual(missing,[])
  assert.equal(stage.stock.size,kinds.length)
  checkAnimation(stage)
  // Leave the exact pose checked here in the scene for export.
  stage.pose(time)
  checkPlacements(stage)
  const errors = inspectLayout(stage)
  const aisles = [
    {name:'centre', x:.1, z:8.5, w:.95, d:13},
    {name:'loading bay', x:27.25, z:5.85, w:1, d:27.1},
    {name:'boat storage', x:4.35, z:-27.5, w:28.9, d:1.04}
  ]
  for (const lane of aisles) {
    const aisle = {...lane,yaw:0,top:2.05,bottom:0}
    for (const p of [...stage.props,...stage.fixtures])
      if (penetration(p,aisle)>eps) errors.push(p.id+' blocks the '+lane.name+' aisle')
  }
  assert.equal(errors.length,0,errors.join('\n'))
  checkFraming(stage)
  const {gap,at}=clearance(stage)
  assert.ok(gap>=.08,'Camera clearance '+mm(gap)+' at '+at)
  console.log(kinds.length+' kinds, '+stage.props.length+' placements. Supports, solid bounds, walls and share crop passed.')
  console.log(actions.size+' moving rigs. Camera clearance at least '+mm(gap)+' ('+at+').')
}

if (import.meta.main) {
  const stage = createStage({textureSize:0})
  try {
    dress(stage)
    stage.assemble()
    verify(stage)
  } finally { stage.dispose() }
}
