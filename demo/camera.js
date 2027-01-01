import { Box3, Euler, Matrix4, Vector3 } from 'three'

// All camera and collision coordinates are in world metres. Keep the true
// axes of a stall roof, a bench or a long prop rather than closing its aisle
// with the corners of its world bounding box.
const vec=a=>new Vector3().fromArray(a)
export function solid(id,centre,size,rotation=[0,0,0]) {
  const local=rotation.isMatrix4 ? rotation.clone() : new Matrix4().makeRotationFromEuler(new Euler(...rotation))
  local.setPosition(...centre)
  const half=vec(size).multiplyScalar(.5)
  const box=new Box3(half.clone().negate(),half.clone()).applyMatrix4(local)
  return {id,half,min:box.min,max:box.max,inverse:local.invert()}
}

const p=new Vector3(),v=new Vector3()
const axes=['x','y','z']
// First time of impact of a moving sphere against an oriented box. Expanded
// slabs reject misses quickly. At edges and corners solve the actual squared
// distance to the box, piecewise quadratic between crossings of its faces.
export function impact(a,b,box,r) {
  const {min,max,half,inverse}=box
  for (const k of axes) if (Math.max(a[k],b[k])<min[k]-r||Math.min(a[k],b[k])>max[k]+r) return Infinity
  p.copy(a).applyMatrix4(inverse)
  v.copy(b).applyMatrix4(inverse).sub(p)
  let lo=0,hi=1
  for (const k of axes) {
    const h=half[k]+r
    if (Math.abs(v[k])<1e-12) {
      if (Math.abs(p[k])>h) return Infinity
    } else {
      const t=(-h-p[k])/v[k],u=(h-p[k])/v[k]
      lo=Math.max(lo,Math.min(t,u))
      hi=Math.min(hi,Math.max(t,u))
      if (lo>hi) return Infinity
    }
  }
  if (!r) return lo
  const knots=[lo,hi]
  for (const k of axes) if (Math.abs(v[k])>1e-12) {
    for (const h of [-half[k],half[k]]) {
      const t=(h-p[k])/v[k]
      if (lo<t&&t<hi) knots.push(t)
    }
  }
  knots.sort((x,y)=>x-y)
  for (let i=1;i<knots.length;i++) {
    const t=knots[i-1],end=knots[i],mid=(t+end)/2
    let A=0,B=0,C=-r*r
    for (const k of axes) {
      const value=p[k]+mid*v[k]
      if (Math.abs(value)<=half[k]) continue
      const x=p[k]+t*v[k]-Math.sign(value)*half[k]
      A+=v[k]*v[k]
      B+=v[k]*x
      C+=x*x
    }
    if (C<=1e-14) return t
    const discriminant=B*B-A*C
    if (B<0&&discriminant>=0) {
      const dt=C/(-B+Math.sqrt(discriminant))
      if (t+dt<=end+1e-10) return t+dt
    }
  }
  return Infinity
}

export function space(bounds,solids,grade=0) {
  const [x0,y0,z0,x1,y1,z1]=bounds
  const inside=(a,r)=>a.x>=x0+r&&a.x<=x1-r&&a.z>=z0+r&&a.z<=z1-r&&
    a.y+grade*a.z>=y0+r*Math.hypot(1,grade)&&a.y<=y1-r
  const obstacles=solids.filter(({min,max})=>max.x>=x0&&min.x<=x1&&max.z>=z0&&min.z<=z1&&min.y<=y1)
  function sweep(a,b,r) {
    if (!inside(a,r)||!inside(b,r)) return 'boundary'
    const hit=obstacles.find(box=>impact(a,b,box,r)<=1)
    return hit?.id
  }
  return {bounds,grade,solids,obstacles,inside,sweep}
}

// The entire near rectangle fits inside the collision sphere, including the
// off-centre gate above the village controls.
export function radius(camera) {
  const e=camera.projectionMatrix.elements
  return Math.max(.035,camera.near*Math.hypot(1,(1+Math.abs(e[8]))/e[0],(1+Math.abs(e[9]))/e[5])+.003)
}

export function pose(eye,target,fov) {
  return {eye:vec(eye),target:vec(target),fov}
}

export function show(camera,{eye,target,fov}) {
  camera.position.copy(eye)
  camera.lookAt(target)
  camera.fov=fov
  camera.updateProjectionMatrix()
  camera.updateMatrixWorld()
}

// A per-shot orbit, never a free target. Pan is expressed as a fraction of
// the authored distance. The last third of each excursion is a soft spring.
// Store the resisted displacement, so reversing a huge swipe works at once.
function resist(current,delta,limit) {
  if (!delta||!limit) return current
  const sign=Math.sign(delta),left=limit-sign*current,knee=.35*limit
  const free=Math.max(0,left-knee)
  const step=Math.abs(delta)
  if (step<=free) return current+delta
  return current+sign*(free+Math.min(knee,left)*-Math.expm1(-(step-free)/knee))
}
const zero={yaw:0,pitch:0,zoom:0,x:0,y:0}
export function angles({eye,target}) {
  const d=eye.clone().sub(target)
  return [Math.atan2(d.x,d.z),Math.atan2(d.y,Math.hypot(d.x,d.z)),d.length()]
}
export function orbit(base,limits,room,r,blocked=()=>false) {
  const [yaw,pitch,distance]=angles(base)
  const [swing,rise,close,far,pan]=limits
  const ranges={yaw:[swing,swing],pitch:[Math.min(rise,pitch+.16),Math.min(rise,1.48-pitch)],
    zoom:[-Math.log(close),Math.log(far)],x:[pan,pan],y:[pan,pan]}
  let current=base,offset=zero
  function at(u) {
    const a=yaw+u.yaw,b=pitch+u.pitch,d=distance*Math.exp(u.zoom)
    const target=base.target.clone().add(new Vector3(u.x*Math.cos(yaw),u.y,-u.x*Math.sin(yaw)).multiplyScalar(distance))
    const eye=new Vector3(Math.sin(a)*Math.cos(b),Math.sin(b),Math.cos(a)*Math.cos(b)).multiplyScalar(d).add(target)
    return {eye,target,fov:base.fov}
  }
  function move(change) {
    const goal={}
    for (const k in ranges) {
      const n=Number.isFinite(change[k])?change[k]:0
      goal[k]=resist(offset[k],n,Math.max(0,ranges[k][n>0?1:0]))
    }
    const candidate=t=>{
      const u={}
      for (const k in goal) u[k]=offset[k]+(goal[k]-offset[k])*t
      const next=at(u)
      return room.sweep(current.eye,next.eye,r)||blocked(next) ? null : {u,next}
    }
    let result=candidate(1)
    // Keep a soft buffer in front of actual surfaces as well as range limits.
    const extra=Math.min(.085,distance*.06)
    const near=extra&&room.sweep(current.eye,(result?.next??current).eye,r+extra)
    if (!result||near) {
      let lo=0,hi=1
      if (!result) {
        for (let i=0;i<12;i++) {
          const mid=(lo+hi)*.5
          if (candidate(mid)) lo=mid
          else hi=mid
        }
        result=candidate(lo*.82)
      } else if (room.sweep(current.eye,current.eye,r+extra)&&
          !room.sweep(result.next.eye,result.next.eye,r+extra*.65)) {
        // Moving away from an obstruction is always unrestricted.
      } else result=candidate(.56)
    }
    if (result) {current=result.next;offset=result.u}
    return current
  }
  // Carry the visitor's own look over to a shot that moves with the action.
  function carry(look) {
    const candidate=t=>{
      const u={}
      for (const k in ranges) u[k]=Math.max(-ranges[k][0],Math.min(ranges[k][1],offset[k]+look[k]*t))
      const next=at(u)
      return room.sweep(current.eye,next.eye,r)||blocked(next) ? null : {u,next}
    }
    let result=candidate(1)
    if (!result) {
      let lo=0,hi=1
      for (let i=0;i<10;i++) {
        const mid=(lo+hi)*.5,found=candidate(mid)
        if (found) {lo=mid;result=found}
        else hi=mid
      }
    }
    if (result) {current=result.next;offset=result.u}
    return current
  }
  return {base,limits,ranges,room,r,blocked,move,carry,get current(){return current},get offset(){return offset}}
}

// Pointer and wheel inputs share this exact path with the CPU stress test.
// Legacy object scrubbing and hall part drags take ownership before pointerdown.
export function navigation(canvas,change) {
  const pointers=new Map(),events=new AbortController()
  let enabled=true
  const on=(key,fn)=>canvas.addEventListener(key,fn,{signal:events.signal,passive:false})
  const scale=()=>1/Math.max(240,Math.min(canvas.clientWidth,canvas.clientHeight))
  on('pointerdown',e=>{
    if (!enabled||pointers.size>=2) return
    pointers.set(e.pointerId,e)
    canvas.setPointerCapture(e.pointerId)
  })
  on('pointermove',e=>{
    const before=pointers.get(e.pointerId)
    if (!enabled||!before) return
    const dx=e.clientX-before.clientX,dy=e.clientY-before.clientY,s=scale()
    pointers.set(e.pointerId,e)
    if (pointers.size===2) {
      const other=[...pointers.values()].find(p=>p!==e)
      const length=p=>Math.max(12,Math.hypot(p.clientX-other.clientX,p.clientY-other.clientY))
      change({zoom:Math.log(length(before)/length(e)),x:-dx*s*.25,y:dy*s*.25})
    } else if (e.buttons>1||e.shiftKey||e.ctrlKey) change({x:-dx*s*.5,y:dy*s*.5})
    else change({yaw:-dx*s*1.35,pitch:dy*s*.93})
  })
  for (const key of ['pointerup','pointercancel','lostpointercapture']) on(key,e=>pointers.delete(e.pointerId))
  on('wheel',e=>{
    e.preventDefault()
    if (enabled) change({zoom:e.deltaY*(e.deltaMode===1?.028:e.deltaMode===2?.32:.00125)})
  })
  on('contextmenu',e=>e.preventDefault())
  return {set enabled(v){enabled=v;if(!v)pointers.clear()},get enabled(){return enabled},
    dispose(){events.abort();pointers.clear()}}
}

// The dolly actually follows these checked line segments. Even if a frame is
// dropped, the path between the two times is still the same certified rail.
export function flight(from,to,room,r,aisle=false) {
  const distance=from.eye.distanceTo(to.eye)
  const count=aisle?64:24
  const forward=from.eye.z>=to.eye.z
  const toDesk=Math.min(from.eye.z,to.eye.z)<3
  const lifts=aisle?[toDesk?.38:.145,.58,1,0]:[Math.min(.52,distance*.15),0,.8]
  for (const lift of lifts) {
    const keys=[from]
    for (let i=1;i<=count;i++) {
      const t=i/count,arc=4*t*(1-t)
      const eye=from.eye.clone().lerp(to.eye,t)
      eye.y+=arc*lift
      const target=from.target.clone().lerp(to.target,t)
      if (aisle&&toDesk) {
        // Pass on the open side of the pump, with a little room to see the
        // lamp and writing desk before tipping onto the watch.
        const u=forward?t:1-t
        eye.x+=(.58-eye.x)*arc*u*1.11
        target.z-=arc*1.78
      }
      const next=i===count?to:{eye,target,fov:from.fov+(to.fov-from.fov)*t}
      if (room.sweep(keys.at(-1).eye,next.eye,r)) break
      keys.push(next)
    }
    if (keys.length===count+1) return keys
  }
  return null
}

export function along(keys,t) {
  const k=Math.max(0,Math.min(1,t))*(keys.length-1)
  const i=Math.min(keys.length-2,Math.floor(k)),u=k-i,a=keys[i],b=keys[i+1]
  return {eye:a.eye.clone().lerp(b.eye,u),target:a.target.clone().lerp(b.target,u),fov:a.fov+(b.fov-a.fov)*u}
}
