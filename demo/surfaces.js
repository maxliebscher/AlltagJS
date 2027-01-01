import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { makePattern } from '../src/patterns.js'
import { Builder } from '../src/geometry.js'
import { sample,clamp } from '../src/math.js'
import { contactField, grounded, lowProfile } from './contact.js'
import { measure } from './hall/measure.js'

const stoneColors=[0xa49a87,0x918978,0xa19888,0x938774,0x908679,0x998473,0xa59a8a,0x847b71]
const tmp=new T.Object3D()
export function patterns() {
  const maps=new Map()
  function get(type) {
    if (!maps.has(type)) maps.set(type,makePattern(type,type==='stone'||type==='plaster'?512:256))
    return maps.get(type)
  }
  return {get,dispose(){for (const m of maps.values()) Object.values(m).forEach(t=>t.dispose());maps.clear()}}
}
export function builder(seed,lod='mid') {
  return new Builder({seed,style:{wear:.55}},lod)
}
export function compile(b,bank,patterns,parent) {
  const group=new T.Group()
  for (const {geometry,slot} of b.compile()) {
    const mat=['stone','plaster'].includes(slot)?new T.MeshStandardMaterial({
      vertexColors:true,...patterns.get(slot),roughness:.98,metalness:0,normalScale:new T.Vector2(.97,.97)
    }):bank.get(slot)
    if (['stone','plaster'].includes(slot)) mat.userData.local=true
    const mesh=new T.Mesh(geometry,mat)
    mesh.name='surround/'+slot
    mesh.castShadow=mesh.receiveShadow=true
    group.add(mesh)
  }
  parent.add(group)
  return group
}
export function drop(root) {
  root.removeFromParent()
  const owned=new Set()
  root.traverse(m=>{
    if (!m.isMesh) return
    if (m.isInstancedMesh||m.isReflector) m.dispose()
    m.geometry.dispose()
    if (m.material.userData.local) owned.add(m.material)
  })
  owned.forEach(m=>{if(m.userData.ownMap)m.map?.dispose();m.dispose()})
  root.clear()
}
function paverGeometry(seed,k) {
  const g=new RoundedBoxGeometry(.265,.082,.168,1,.009)
  const {position:p,normal:n,uv}=g.attributes
  // Below the top bevel, the underlay covers the underside and most of
  // the vertical faces. Keep the top course and exposed joint edges.
  const exposed=[]
  for(let i=0;i<p.count;i+=3) {
    if (Math.max(p.getY(i),p.getY(i+1),p.getY(i+2))>.029) exposed.push(i,i+1,i+2)
  }
  g.setIndex(exposed)
  const offsets=Array.from({length:4},(_,j)=>[(sample(seed,k,j,1)-.5)*.004,(sample(seed,k,j,2)-.5)*.006])
  for (let i=0;i<p.count;i++) {
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i)
    const [dx,dz]=offsets[(x>0?1:0)+(z>0?2:0)]
    const bevel=y>.035?.001*sample(seed,k,x,z):0
    p.setXYZ(i,x+dx,y-bevel,z+dz)
    uv.setXY(i,x/.57+sample(k,1),z/.57+sample(k,2)+y*.55)
  }
  return g
}
export function paving(scene,patterns,seed,wet,mode) {
  const deck=new T.Group()
  scene.add(deck)
  const joints=new T.MeshStandardMaterial({color:wet?0x443d33:0x64594b,roughness:.95})
  joints.userData.local=true
  const base=new T.Mesh(new T.PlaneGeometry(42,38),joints)
  base.rotation.x=-Math.PI/2
  base.position.y=mode==='stop'?-.12:-.011
  base.receiveShadow=true
  deck.add(base)
  // Open ground: the bare bed without its setts, wide enough for a hull.
  deck.userData.open=alone=>{
    for (const child of deck.children) child.visible=!alone||child===base
    base.scale.setScalar(alone?5:1)
  }
  const piles=Array.from({length:8},()=>[])
  const water=[.77,-.81]
  for (let row=mode==='gate'?-41:-21;row<=39;row++) for (let i=mode==='stop'?-46:-27;i<=(mode==='stop'?46:27);i++) {
    const x=(i+Math.abs(row%2)*.5)*.27,z=row*.172
    if (mode==='stop'&&z>1.3||row< -21&&Math.abs(x)>2.49) continue
    const rng=k=>sample(seed,i,row,k)
    const puddle=(mode==='yard'?0:2)+Math.hypot((x-water[0])*.85,z-water[1])+.18*Math.sin(x*11+z*6)+.13*Math.cos(z*14)
    const damp=puddle<.78||wet&&(rng(7)<.48||Math.sin(x*5+z*3)>.12)
    const idx=Math.floor(rng(8)*4)+(damp?4:0)
    const color=new T.Color(stoneColors[Math.floor(rng(3)*stoneColors.length)])
    const dirt=.17*clamp((-z-.68)*1.6)+.12*clamp((Math.abs(x)-2.5)*2)
    color.multiplyScalar((.89+rng(5)*.18-dirt)*(damp?.6:1)*(wet?.84:1))
    tmp.position.set(x,-.0411-rng(1)*.0014,z)
    tmp.rotation.set(0,(rng(2)-.5)*.024,0)
    tmp.scale.set(1,1,1)
    tmp.updateMatrix()
    piles[idx].push({matrix:tmp.matrix.clone(),color})
  }
  const mats=[false,true].map(w=>{
    const m=new T.MeshStandardMaterial({...patterns.get('stone'),roughness:w?.34:.95,metalness:w?.12:0,
      normalScale:new T.Vector2(w?.61:.82,w?.61:.82)})
    m.userData.local=true
    return m
  })
  piles.forEach((blocks,k)=>{
    if (!blocks.length) return
    const m=new T.InstancedMesh(paverGeometry(seed,k),mats[k>>2],blocks.length)
    for (let j=0;j<blocks.length;j++) {m.setMatrixAt(j,blocks[j].matrix);m.setColorAt(j,blocks[j].color)}
    m.receiveShadow=true
    m.name='yard.setts.'+k
    deck.add(m)
  })
  return deck
}

// Tall equipment keeps the shared soft stamp under its base and supports.
function shadowStamp() {
  const n=96,bytes=new Uint8Array(n*n*4)
  for (let y=0;y<n;y++) for (let x=0;x<n;x++) {
    const r2=((x+.5)/n*2-1)**2+((y+.5)/n*2-1)**2
    bytes.set([255,255,255,Math.round(255*clamp(1-r2)**2.4)],4*(y*n+x))
  }
  const map=new T.DataTexture(bytes,n,n)
  map.magFilter=T.LinearFilter
  map.minFilter=T.LinearMipmapLinearFilter
  map.generateMipmaps=true
  map.needsUpdate=true
  return map
}
export function occlusion() {
  const map=shadowStamp()
  const materials=new Map()
  // WebGPU can reuse one pipeline for both marks. A slope bias on either
  // one would pull the other through a flat sheet at oblique angles.
  const liftOffSurface=.00001
  const geometry=new T.PlaneGeometry(1,1).rotateX(-Math.PI/2)
  // Row zero in a projected map is the negative Z edge.
  const uv=geometry.attributes.uv
  for (let i=0;i<uv.count;i++) uv.setY(i,1-uv.getY(i))
  function add(parent,x,z,w,d,a=.5) {
    if (!materials.has(a)) materials.set(a,new T.MeshBasicMaterial({map,transparent:true,
      color:0x211810,opacity:a,depthWrite:false}))
    const plane=new T.Mesh(geometry,materials.get(a))
    plane.scale.set(w,1,d)
    plane.position.set(x,liftOffSurface,z)
    plane.name='contact'
    parent.add(plane)
    return plane
  }
  function stamps(parent,model,row) {
    const [x,,z]=model.plan.size,lift=row.base??0
    const [cx,cz,w,d]=row.shade??[0,0,x*1.72,z*1.23]
    const shadow=add(parent,cx,cz,w,d,row.id==='cart'?.32:.46)
    shadow.position.y+=lift
    const dots=model.contacts.map(c=>add(parent,0,0,Math.max(.09,c.radius*5),Math.max(.09,c.radius*5),.64))
    function update(row,active=true) {
      const onFloor=active&&row.mode!=='hung'&&row.mode!=='mounted'
      shadow.visible=onFloor&&row.id!=='hose'
      if (row.id==='water') shadow.scale.y=1-model.state.tilt*.54
      shadow.position.z=cz+(model.state.distance??0)
      const contacts=model.contacts
      for (let i=0;i<dots.length;i++) {
        const c=contacts[i],dot=dots[i]
        dot.visible=onFloor&&!!c?.active&&c.role==='ground'
        if (dot.visible) dot.position.set(c.position[0],lift+liftOffSurface,c.position[2])
      }
    }
    return {update,dispose(){}}
  }
  function place(parent,model,row) {
    const bounds=measure(model.group)
    if (!lowProfile(bounds)) {
      const old=stamps(parent,model,row)
      return {update(row){old.update(row,grounded(model.contacts))},dispose:old.dispose}
    }
    const base=row.base??0
    // At a fold both sides of a sheet can share the table's depth.
    // Leave at most 0.08 mm of extra clearance in the display.
    const clearance=Math.min(.00008,Math.max(0,base+.00008-bounds.base.y))
    const field=contactField(model.group,bounds,base-clearance)
    const refresh=model.group.userData.staticSubtree?null:field.update
    const {size,pixels,area}=field.mark
    const bytes=new Uint8Array(4*pixels.length).fill(255)
    const texture=new T.DataTexture(bytes,size,size)
    texture.magFilter=texture.minFilter=T.LinearFilter
    const material=new T.MeshBasicMaterial({map:texture,color:0,transparent:true,depthWrite:false})
    const plane=new T.Mesh(geometry,material)
    plane.name='contact'
    parent.add(plane)
    function upload() {
      plane.position.set(area.left+area.width/2,base+liftOffSurface,area.back+area.depth/2)
      plane.scale.set(area.width,1,area.depth)
      for (let i=0;i<pixels.length;i++) bytes[i*4+3]=255-pixels[i]
      texture.needsUpdate=true
    }
    upload()
    return {
      clearance,
      update(row) {
        plane.visible=row.mode!=='hung'&&row.mode!=='mounted'&&grounded(model.contacts)
        if (plane.visible&&refresh?.()) upload()
      },
      dispose(){texture.dispose();material.dispose()}
    }
  }
  return {place,stamps,dispose(){map.dispose();geometry.dispose();materials.forEach(m=>m.dispose())}}
}

export function sky(scene,wet) {
  const w=256,h=128,data=new Float32Array(w*h*4)
  const sun=new T.Vector3(-3.3,5,4.2).normalize(),v=new T.Vector3()
  const tint=new T.Color()
  for (let j=0;j<h;j++) for (let i=0;i<w;i++) {
    const phi=(i/w-.5)*Math.PI*2,a=(j/h-.5)*Math.PI
    v.set(Math.cos(phi)*Math.cos(a),Math.sin(a),Math.sin(phi)*Math.cos(a))
    const y=v.y
    if (y<0) tint.setRGB(.22,.172,.117).multiplyScalar(.78+.46*(1+y))
    else {
      tint.setRGB(.52+.47*(1-y)**3,.72+.36*(1-y)**3,1.04+.18*(1-y)**3)
      if (wet) tint.setRGB(.62,.705,.78)
      const glow=Math.max(0,v.dot(sun))**19
      tint.r+=glow*.84
      tint.g+=glow*.58
      tint.b+=glow*.3
      if (y<.38+.084*Math.sin(6*phi)&&Math.cos(3*phi)>.09) tint.setRGB(.31,.263,.173)
    }
    data.set([tint.r,tint.g,tint.b,1],(j*w+i)*4)
  }
  const t=new T.DataTexture(data,w,h,T.RGBAFormat,T.FloatType)
  t.mapping=T.EquirectangularReflectionMapping
  t.magFilter=t.minFilter=T.LinearFilter
  t.needsUpdate=true
  scene.environment=t
  scene.environmentIntensity=wet?.73:.525
  scene.background=new T.Color(wet?0xbdced1:0xaccfe3)
  scene.fog=new T.FogExp2(wet?0xc1ced0:0xcdd4c4,wet?.051:.029)
  const key=new T.DirectionalLight(wet?0xffefd7:0xffdfae,wet?1.65:4.08)
  key.position.set(-5.4,6.02,4.11)
  key.castShadow=true
  key.shadow.mapSize.set(2048,2048)
  key.shadow.bias=-.000115
  key.shadow.normalBias=.0029
  key.shadow.radius=wet?3.5:1.8
  const hemi=new T.HemisphereLight(wet?0xd4e8f4:0xd4e8ff,0xd4a674,wet?.91:.69)
  scene.add(key,key.target,hemi)
  const home=key.position.clone(),haze=scene.fog.density
  // Half width in metres of the lit scene. A hull on open ground needs more
  // shadow range and thinner haze than the court.
  function reach(span=5.2) {
    const far=Math.max(1,span/5.2)
    key.position.copy(home).multiplyScalar(far)
    Object.assign(key.shadow.camera,{left:-span,right:span,top:span,bottom:-span,near:.25,far:22*far})
    key.shadow.camera.updateProjectionMatrix()
    scene.fog.density=haze/far
  }
  reach()
  return {key,reach,dispose(){t.dispose();key.shadow.dispose();scene.remove(key,key.target,hemi)}}
}
