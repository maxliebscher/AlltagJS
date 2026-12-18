import * as T from 'three'
import { planObject, familyOf, collectionOf } from '../src/plan.js'
import items from './items.js'
import { ITEM } from './locations.js'
import { duration, ease } from './direction.js'

// Supplemental kinds open as items on the market table view. They come from
// generated metadata and the registered collections, never from a fixed list.
export { ITEM }
export const showcase=Object.keys(items).filter(kind=>familyOf(kind)&&collectionOf(kind))

/** The item of a ?site=gate&view=table&item=<kind> link, or null. Core kinds keep their own views. */
export function itemFrom(query,site=query.get('site')) {
  const kind=query.get('item')
  return site==='gate'&&showcase.includes(kind)?kind:null
}

const words=key=>key.replace(/([a-z0-9])([A-Z])/g,'$1 $2').toLowerCase()
const verbs={fold:'Fold it',lid:'Lift the lid',door:'Open the door',flap:'Open the flap',hatch:'Open the hatch',
  drawer:'Pull the drawer',pull:'Pull it out',open:'Open it',turn:'Turn it',tilt:'Tilt it',lift:'Lift it',
  fill:'Fill it',crank:'Turn the crank',lever:'Pull the lever',swing:'Swing it',slide:'Slide it'}
const infos=new Map()
export function itemInfo(kind) {
  if (!infos.has(kind)) {
    const {name=words(kind),use='',view=[.62,.5,1]}=items[kind]??{}
    const controls=Object.keys(planObject(kind,{id:ITEM}).state).filter(key=>key!=='up')
    const [a,b]=controls
    const action=!a?'Walk around it':!b?verbs[a]??'Work the '+words(a):
      'Work the '+words(a)+' & '+(controls.length>2?'more':words(b))
    infos.set(kind,{kind,name,use,view,controls,moving:controls.length>0,action})
  }
  return infos.get(kind)
}

// Each control gets an equal share of the ruler. It travels from its rest value
// to the far end and back, so scrubbing or dragging always lands on a real pose.
export function itemPose(plan,t) {
  const {controls}=itemInfo(plan.kind),span=duration/Math.max(1,controls.length),patch={}
  controls.forEach((key,i)=>{
    const u=(t-i*span)/span,from=plan.state[key]
    patch[key]=from+((from<.5?1:0)-from)*ease((u-.05)/.35)*(1-ease((u-.56)/.32))
  })
  return patch
}
// A static item turns the view instead, like the inspection views.
export const sway=28*Math.PI/180
export const turnAt=t=>Math.sin(t/duration*Math.PI*2)*sway
export function itemReading(model,t) {
  if (!model) return ['View','0°']
  const {controls,use,moving}=itemInfo(model.plan.kind)
  if (!moving) return [use||'View',Math.round(turnAt(t)*180/Math.PI)+'°']
  const key=controls[Math.min(controls.length-1,Math.floor(Math.max(0,t)/duration*controls.length))]
  const label=words(key)
  return [label[0].toUpperCase()+label.slice(1),Math.round(model.state[key]*100)+'%']
}

// Item-local bounds of every visible mesh over the whole control sweep, taken
// from the built geometry and its rig matrices. The model returns to its pose.
const part=new T.Box3()
export function sweep(model) {
  const bounds=new T.Box3(),rest={...model.state}
  const poses=[rest,...itemInfo(model.plan.kind).controls.flatMap(key=>[0,.25,.5,.75,1].map(v=>({...rest,[key]:v})))]
  for (const pose of poses) {
    model.setState(pose)
    for (const mesh of model.group.children) {
      if (!mesh.isMesh||!mesh.visible) continue
      if (mesh.isInstancedMesh) mesh.computeBoundingBox()
      else if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox()
      const box=mesh.isInstancedMesh?mesh.boundingBox:mesh.geometry.boundingBox
      if (!box.isEmpty()) bounds.union(part.copy(box).applyMatrix4(mesh.matrix))
    }
  }
  model.setState(rest)
  if (bounds.isEmpty()) {
    const [x,y,z]=model.plan.size
    bounds.set(new T.Vector3(-x/2,0,-z/2),new T.Vector3(x/2,y,z/2))
  }
  return bounds
}

const UP=new T.Vector3(0,1,0)
// The market façades close the yard to the north (-Z). The eye stays on the yard
// side and above the horizon; a flat piece gets a steeper look so it reads.
const sector=1.3
// Authored heading and rise of the eye about the item, in world terms.
function angles(bounds,matrix,view) {
  const size=bounds.getSize(new T.Vector3())
  const back=new T.Vector3(...view).transformDirection(matrix)
  const level=Math.hypot(back.x,back.z),e=matrix.elements
  const flat=size.y<.3*Math.max(size.x,size.z)
  const rise=Math.min(1.36,Math.max(flat?.62:.16,Math.atan2(back.y,level)))
  const heading=Math.max(-sector,Math.min(sector,level>1e-6?Math.atan2(back.x,back.z):Math.atan2(e[8],e[10])))
  return [heading,rise]
}
const toward=(heading,rise,v=new T.Vector3())=>v.set(Math.sin(heading)*Math.cos(rise),Math.sin(rise),Math.cos(heading)*Math.cos(rise))
function aim(bounds,matrix,view,turn=0) {
  const [heading,rise]=angles(bounds,matrix,view)
  return toward(heading+turn,rise)
}
// World corners of the swept bounds about the target.
const spread=(bounds,matrix,target)=>Array.from({length:8},(_,i)=>new T.Vector3(i&1?bounds.max.x:bounds.min.x,
  i&2?bounds.max.y:bounds.min.y,i&4?bounds.max.z:bounds.min.z).applyMatrix4(matrix).sub(target))
const back=new T.Vector3(),right=new T.Vector3(),up=new T.Vector3()
function axes(heading,rise) {
  toward(heading,rise,back)
  right.crossVectors(UP,back).normalize()
  up.crossVectors(back,right)
}
// A corner at depth z toward the eye, drawn from distance d, sits at e/(d-z) in
// tangent units of the window: e is its larger offset across the half width or
// the part of the height above or below the centre.
function extent(c,{aspect,top=1,bottom=-1}) {
  const x=c.dot(right),y=c.dot(up)
  return [c.dot(back),Math.max(Math.abs(x)/aspect,y>0?y/Math.max(.15,top):-y/Math.max(.15,-bottom))]
}
// The least distance at which every corner, seen from each turn, lies within
// the tangent t of the window.
function depth(corners,heading,rise,turns,t,options) {
  let distance=0
  for (const turn of turns) {
    axes(heading+turn,rise)
    for (const c of corners) {
      const [z,e]=extent(c,options)
      distance=Math.max(distance,z+(options.near??.012)*4,z+e/t)
    }
  }
  return distance
}
// A static item turns by ±spin about the target. Its rest view is filled like a
// moving item's. A long piece seen across its length grows much wider at the
// ends of the arc, so the arc may draw the camera back only while the rest view
// keeps at least `least` of the window; lens() widens the angle for the rest.
// Through the arc the item keeps within `arcFill` of a lens at most `widen`
// times the rest tangent wherever the distance allows.
const arcFill=.9,widen=1.35,least=.6
function fit(bounds,matrix,heading,rise,options) {
  const {fov,fill=.8,spin=0}=options
  const target=bounds.getCenter(new T.Vector3()).applyMatrix4(matrix)
  const corners=spread(bounds,matrix,target),t=Math.tan(fov*Math.PI/360)
  let distance=depth(corners,heading,rise,[0],t*fill,options)
  if (spin) {
    const arc=depth(corners,heading,rise,[-spin,-spin/2,spin/2,spin],t*widen*arcFill,options)
    distance=Math.max(distance,Math.min(arc,depth(corners,heading,rise,[0],t*Math.min(fill,least),options)))
  }
  const eye=toward(heading,rise).multiplyScalar(distance).add(target)
  return {eye:eye.toArray(),target:target.toArray(),distance}
}
/**
 * The vertical field of view for a shot turned by `turn` about its target: the
 * framed fov, widened only as far as keeps the swept bounds within arcFill of
 * the window. The eye keeps its distance, so the sight lines stay those the
 * framing checked. At rest it returns fov, and it changes continuously with
 * the turn, so the orbit never jumps.
 */
export function lens(bounds,matrix,shot,turn,options) {
  const {fov}=options
  const target=new T.Vector3(...shot.target),offset=new T.Vector3(...shot.eye).sub(target)
  const d=offset.length()
  axes(Math.atan2(offset.x,offset.z)+turn,Math.asin(Math.max(-1,Math.min(1,offset.y/d))))
  let t=0
  for (const c of spread(bounds,matrix,target)) {
    const [z,e]=extent(c,options)
    t=Math.max(t,e/Math.max(d-z,1e-3))
  }
  return Math.min(80,Math.max(fov,Math.atan(t/arcFill)*360/Math.PI))
}

// Does the segment a→b pass through a block? Exact slab clipping in x, z and
// the grade-relative height y+g*z, all linear along the segment.
function hits({x,z,w,g},a,b,pad) {
  let t0=0,t1=1
  const clip=(p,d,lo,hi)=>{
    if (Math.abs(d)<1e-12) return p>lo-pad&&p<hi+pad
    let u=(lo-pad-p)/d,v=(hi+pad-p)/d
    if (u>v) [u,v]=[v,u]
    t0=Math.max(t0,u)
    t1=Math.min(t1,v)
    return t0<t1
  }
  return clip(a.x,b.x-a.x,x[0],x[1])&&clip(a.z,b.z-a.z,z[0],z[1])&&
    clip(a.y+g*a.z,b.y-a.y+g*(b.z-a.z),w[0],w[1])
}
// Supports and neighbours in contact with the item never count as hiding it.
function touches({x,z,w,g},box) {
  const lo=box.min.y+Math.min(g*box.min.z,g*box.max.z),hi=box.max.y+Math.max(g*box.min.z,g*box.max.z)
  return x[0]<box.max.x&&x[1]>box.min.x&&z[0]<box.max.z&&z[1]>box.min.z&&w[0]<hi&&w[1]>lo
}
// Eye candidates by growing departure from the authored view: turn along the
// yard first, then look down more steeply. The order is fixed, so a link
// always opens on the same shot.
const offsets=Array.from({length:21*6},(_,i)=>[(Math.floor(i/6)-10)*.13,(i%6)*.2])
  .sort((a,b)=>Math.abs(a[0])+1.5*a[1]-Math.abs(b[0])-1.5*b[1])
function openShot(bounds,matrix,view,options) {
  const {room,spin=0,near=.012}=options
  const [heading,rise]=angles(bounds,matrix,view)
  const center=bounds.getCenter(new T.Vector3())
  // Sight lines run to the centre and to the swept corners drawn in a little.
  const points=[center.clone().applyMatrix4(matrix)]
  for (let i=0;i<8;i++) points.push(new T.Vector3(i&1?bounds.max.x:bounds.min.x,i&2?bounds.max.y:bounds.min.y,
    i&4?bounds.max.z:bounds.min.z).lerp(center,.15).applyMatrix4(matrix))
  const own=bounds.clone().applyMatrix4(matrix).expandByScalar(.02)
  const blocks=room.blocks.filter(b=>!touches(b,own))
  const pad=Math.max(.04,near*4),turns=spin?[-spin,-spin/2,0,spin/2,spin]:[0]
  const [x0,z0,x1,z1]=room.yard,eye=new T.Vector3(),end=new T.Vector3()
  const tried=new Set()
  let over=null,best=null,most=-1
  for (const [dh,dr] of offsets) {
    const h=heading+dh,r=Math.min(1.36,rise+dr),id=h.toFixed(3)+'/'+r.toFixed(3)
    if (Math.abs(h)>sector+1e-9||tried.has(id)) continue
    tried.add(id)
    const shot=fit(bounds,matrix,h,r,options)
    let seen=0,inside=true,high=true
    for (const turn of turns) {
      toward(h+turn,r,eye).multiplyScalar(shot.distance).add(points[0])
      inside&&=eye.x>x0&&eye.x<x1&&eye.z>z0&&eye.z<z1
      high&&=eye.y+room.grade*eye.z>room.over
      for (const p of points) {
        end.lerpVectors(eye,p,.985)
        if (!blocks.some(b=>hits(b,eye,end,pad))) seen++
      }
    }
    const clear=seen===turns.length*points.length
    if (clear&&inside) return shot
    if (clear&&high) over??=shot
    if (seen>most) {most=seen;best=shot}
  }
  return over??best
}
const framed=new WeakMap()

/**
 * Fits the swept bounds into the visible window of the real perspective camera.
 * top and bottom are the window edges in full-frame NDC after the view offset
 * that keeps the subject above the dock. spin also fits a turning view.
 * With a room from demo/locations.js the authored view is kept when its sight
 * lines are clear; otherwise the nearest clear eye inside the yard is used,
 * then one high above the walls, then the least obstructed one.
 */
export function frame(bounds,matrix,view,options) {
  const {room}=options
  if (!room) return fit(bounds,matrix,...angles(bounds,matrix,view),options)
  const {aspect,fov,top,bottom,fill,near,spin}=options
  const key=[...matrix.elements,...view,aspect,fov,top,bottom,fill,near,spin,room.key].join()
  let memo=framed.get(bounds)
  if (!memo) framed.set(bounds,memo=new Map())
  if (!memo.has(key)) {
    if (memo.size>23) memo.delete(memo.keys().next().value)
    memo.set(key,openShot(bounds,matrix,view,options))
  }
  const {eye,target,distance}=memo.get(key)
  return {eye:[...eye],target:[...target],distance}
}
// Signed distance from the orbit target to the swept bounds along the eye ray.
// As a minimum orbit radius it lets the camera close in on a flat hand tool
// from above, yet never pass into the object from any side.
const inverse=new T.Matrix4(),from=new T.Vector3(),ray=new T.Vector3()
export function clearance(bounds,matrix,target,eye,near) {
  inverse.copy(matrix).invert()
  from.copy(target).applyMatrix4(inverse)
  ray.copy(eye).sub(target).transformDirection(inverse)
  const margin=Math.max(.02,near*3)
  if (!bounds.containsPoint(from)) return margin
  let exit=Infinity
  for (const k of ['x','y','z']) if (Math.abs(ray[k])>1e-9) exit=Math.min(exit,((ray[k]>0?bounds.max[k]:bounds.min[k])-from[k])/ray[k])
  return exit+margin
}

/**
 * A strip plate for the item from its own posed model under the scene's lights.
 * Two tiny passes on black and white give coverage by difference, so edges and
 * glass keep their alpha on the opaque canvas. Call it after a full draw, then
 * draw again in the same task; it restores every renderer and scene setting.
 */
export function miniature(renderer,scene,root,bounds,view) {
  const gl=renderer.getContext(),ratio=renderer.getPixelRatio()
  const buffer=renderer.getDrawingBufferSize(new T.Vector2())
  const width=Math.floor(Math.min(384,buffer.x,buffer.y*384/232)),height=Math.round(width*232/384)
  if (width<64) return null
  root.updateMatrixWorld()
  const target=bounds.getCenter(new T.Vector3()).applyMatrix4(root.matrixWorld)
  const reach=bounds.getSize(new T.Vector3()).length()+1
  const camera=new T.OrthographicCamera(-1,1,1,-1,.01,reach*2)
  camera.position.copy(aim(bounds,root.matrixWorld,view)).multiplyScalar(reach).add(target)
  camera.lookAt(target)
  camera.updateMatrixWorld()
  // Fit the actual vertices, as the catalogue plates do.
  const fit=new T.Box3(),point=new T.Vector3(),m=new T.Matrix4(),cell=new T.Matrix4()
  root.traverseVisible(mesh=>{
    if (!mesh.isMesh||mesh.name==='contact') return
    const p=mesh.geometry.attributes.position
    for (let i=0;i<(mesh.isInstancedMesh?mesh.count:1);i++) {
      m.multiplyMatrices(camera.matrixWorldInverse,mesh.matrixWorld)
      if (mesh.isInstancedMesh) {mesh.getMatrixAt(i,cell);m.multiply(cell)}
      for (let j=0;j<p.count;j++) fit.expandByPoint(point.fromBufferAttribute(p,j).applyMatrix4(m))
    }
  })
  if (fit.isEmpty()) return null
  const c=fit.getCenter(new T.Vector3()),d=fit.getSize(new T.Vector3()),f=Math.max(d.x/width,d.y/height)*.56
  Object.assign(camera,{left:c.x-width*f,right:c.x+width*f,top:c.y+height*f,bottom:c.y-height*f})
  camera.updateProjectionMatrix()
  const hidden=[],hide=o=>{if (o.visible) {o.visible=false;hidden.push(o)}}
  for (const child of scene.children) if (child!==root&&!child.isLight) hide(child)
  root.traverse(o=>{if (o.name==='contact') hide(o)})
  const background=scene.background,shadows=renderer.shadowMap.needsUpdate
  const clear=renderer.getClearColor(new T.Color()),alpha=renderer.getClearAlpha(),test=renderer.getScissorTest()
  const port=renderer.getViewport(new T.Vector4()),scissor=renderer.getScissor(new T.Vector4())
  const layers=[]
  try {
    scene.background=null
    // Keep the sun's shadow map from the full scene.
    renderer.shadowMap.needsUpdate=false
    renderer.setViewport(0,0,width/ratio,height/ratio)
    renderer.setScissor(0,0,width/ratio,height/ratio)
    renderer.setScissorTest(true)
    for (const color of [0x000000,0xffffff]) {
      renderer.setClearColor(color,1)
      renderer.render(scene,camera)
      const pixels=new Uint8Array(width*height*4)
      gl.readPixels(0,0,width,height,gl.RGBA,gl.UNSIGNED_BYTE,pixels)
      layers.push(pixels)
    }
  } finally {
    for (const o of hidden) o.visible=true
    scene.background=background
    renderer.shadowMap.needsUpdate=shadows
    renderer.setClearColor(clear,alpha)
    renderer.setViewport(port)
    renderer.setScissor(scissor)
    renderer.setScissorTest(test)
  }
  const [black,white]=layers,image=new ImageData(width,height),data=image.data
  for (let y=0;y<height;y++) for (let x=0;x<width;x++) {
    const i=((height-1-y)*width+x)*4,j=(y*width+x)*4
    const a=1-(white[i]-black[i]+white[i+1]-black[i+1]+white[i+2]-black[i+2])/765
    if (a<.004) continue
    for (let k=0;k<3;k++) data[j+k]=black[i+k]/a
    data[j+3]=a*255
  }
  const canvas=document.createElement('canvas')
  canvas.width=width
  canvas.height=height
  canvas.getContext('2d').putImageData(image,0,0)
  return canvas.toDataURL('image/png')
}
