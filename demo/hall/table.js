import { CylinderGeometry, Group, Matrix4, Mesh, MeshStandardMaterial, PerspectiveCamera } from 'three'
import { loadObject } from '../../src/lazy.js'
import { createMaterials } from '../../src/materials.js'
import { show } from '../camera.js'
import { hallView } from './camera.js'
import { recipe } from './catalogue.js'
import { lightFinish } from './light.js'
import { layContact, projectContact } from './contact.js'
import { measure, surfaces } from './measure.js'

// Clear the typewriter's place on the front bench for the duration of a visit.
// The nearest swept obstruction is the gear base, 283 mm from this axis.
export const bench={x:-1.668,y:1.052,z:10.206,radius:.264}

// A portrait browser gets closer using the desk's own resisted controls.
// No new camera volume, lens or gesture range.
export function benchOffset(aspect) {
  const weight=Math.max(0,Math.min(1,(1.24-aspect)/.6))
  return {zoom:-.29*weight,pitch:.11*weight,y:-.03*weight}
}

export function benchCamera(aspect,room) {
  const camera=new PerspectiveCamera(35,aspect,.008,96)
  show(camera,hallView('typewriter',aspect,room).move(benchOffset(aspect)))
  return camera
}

// Bound the *entire* turn. A cylinder is inside a clip half-space iff its
// centre is at least one support radius from that plane. This also keeps
// long handles in frame edge-on and leaves space for the name and controls.
export function fit({height,radius},camera) {
  const {x,y,z}=bench
  const p=new Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse).elements
  const limits=[[0,1,.87],[0,-1,.87],[1,1,.592],[1,-1,.855]]
  const lift=h=>Math.max(.022,Math.min(.105,.114-h/2))
  function inside(scale) {
    const r=radius*scale,h=height*scale,mid=y+lift(h)+h/2
    for (const [axis,sign,margin] of limits) {
      const a=sign*p[axis]+margin*p[3],b=sign*p[axis+4]+margin*p[7]
      const c=sign*p[axis+8]+margin*p[11],d=sign*p[axis+12]+margin*p[15]
      if (a*x+b*mid+c*z+d<Math.abs(b)*h/2+Math.hypot(a,c)*r) return false
    }
    return true
  }
  let lo=0,hi=Math.min((bench.radius-.012)/radius,.72/height)
  for (let k=0;k<23;k++) {
    const mid=(lo+hi)/2
    if (inside(mid)) lo=mid
    else hi=mid
  }
  return {scale:lo,radius:Math.min(bench.radius,Math.max(.083,lo*radius+.012)),rise:lift(height*lo)}
}

function stand(probe) {
  const base=new Group()
  // A low turned walnut rim, a narrow brass line and a felt top.
  for (const [r1,r2,bottom,top,color,metalness,roughness] of [
    [.954,.94,0,.68,0x68432e,.01,.58],[.972,.954,.68,.76,0xb18a43,.69,.34],
    [1,.972,.76,.93,0x835738,.01,.62],[.986,1,.93,1,0x42534a,0,.91]
  ]) {
    const mat=new MeshStandardMaterial({color,metalness,roughness})
    lightFinish(mat,probe)
    const rim=new Mesh(new CylinderGeometry(r1,r2,top-bottom,96),mat)
    rim.position.y=(bottom+top)/2
    rim.castShadow=rim.receiveShadow=true
    base.add(rim)
  }
  return base
}

function footprint(group,{base,radius}) {
  const centre=new Matrix4().makeTranslation(-base.x,-base.y,-base.z)
  const scale=3/(radius*1.1),m=new Matrix4()
  return projectContact(160,draw=>{
    surfaces(group,(mesh,world,index,start,stop)=>{
      m.makeScale(scale,scale,scale).multiply(centre).multiply(world)
      draw(mesh.geometry.attributes.position.clone().applyMatrix4(m),index,start,stop)
    })
  },{left:-3,back:-3,width:6,depth:6})
}

export function workbench({scene,actors,bounce,focus},route) {
  const root=new Group(),pivot=new Group()
  const bank=createMaterials({size:256})
  const probe=bounce.probes.table,base=stand(probe),pad=base.children.at(-1)
  const original=actors.get('typewriter').group
  root.name='Turntable'
  root.position.set(bench.x,bench.y,bench.z)
  root.add(pivot,base)
  let current,serial=0
  function resize(aspect) {
    if (!current) return
    const {scale,radius,rise}=fit(current.bounds,benchCamera(aspect,route.rig.room))
    pivot.position.y=rise
    pivot.scale.setScalar(scale)
    base.scale.set(radius,rise,radius)
    pad.material.aoMap?.dispose()
    const r=scale*current.bounds.radius*1.1/radius
    layContact(pad,current.mark,{left:-r,back:-r,width:2*r,depth:2*r})
    root.updateMatrixWorld(true)
  }
  async function display(row,aspect,prepare) {
    const serialAtLoad=++serial
    const {plan,code}=recipe(row.kind)
    const model=await loadObject(plan,{materials:bank,lod:'near'})
    if (serialAtLoad!==serial) {model.dispose();return false}
    const bounds=measure(model.group)
    model.group.traverse(o=>{if (o.isMesh) lightFinish(o.material,probe)})
    if (prepare) {
      try {await prepare(model.group)}
      catch (error) {model.dispose();throw error}
      if (serialAtLoad!==serial) {model.dispose();return false}
    }
    const mark=footprint(model.group,bounds)
    current?.model.dispose()
    current={row,model,code,bounds,mark}
    model.group.position.copy(bounds.base).negate()
    pivot.add(model.group)
    pivot.rotation.y=base.rotation.y=Math.atan2(.208,.815)-Math.atan2(row.view[0],row.view[2])
    original.visible=false
    scene.add(root)
    resize(aspect)
    return true
  }
  function clear() {
    serial++
    current?.model.dispose()
    current=undefined
    focus.clear()
    root.removeFromParent()
    original.visible=true
  }
  return {display,resize,clear,root,offset:benchOffset,turn(angle){pivot.rotation.y+=angle;base.rotation.y=pivot.rotation.y},
    get current(){return current},get angle(){return pivot.rotation.y},
    dispose(){
      clear()
      pad.material.aoMap?.dispose()
      for (const m of base.children) {m.geometry.dispose();m.material.dispose()}
      bank.dispose()
    }}
}
