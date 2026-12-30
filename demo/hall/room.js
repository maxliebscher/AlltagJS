import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { chartUV, layout } from './charts.js'
import { looseFruit } from './stock.js'
import { finishes, fixtures, props } from './plan.js'

function tile(size,pixel,alpha=false) {
  const data=new Uint8ClampedArray(size*size*4)
  for (let j=0;j<size;j++) for (let i=0;i<size;i++) {
    const k=4*(j*size+i),v=pixel((i+.5)/size,(j+.5)/size,i,j)
    if (Array.isArray(v)) {
      data[k]=v[0];data[k+1]=v[1];data[k+2]=v[2]
    } else data[k]=data[k+1]=data[k+2]=alpha?255:v
    data[k+3]=alpha?v:255
  }
  const map=new T.DataTexture(new Uint8Array(data.buffer),size,size)
  map.wrapS=map.wrapT=T.RepeatWrapping
  map.magFilter=T.LinearFilter
  map.minFilter=T.LinearMipmapLinearFilter
  map.generateMipmaps=true
  map.anisotropy=4
  if (!alpha) map.colorSpace=T.SRGBColorSpace
  map.needsUpdate=true
  return map
}
const tau=2*Math.PI
function hash(x,y) {
  let n=Math.imul(x,13171)^Math.imul(y,81173)
  n=Math.imul(n^(n>>>16),0x7feb352d)
  n=Math.imul(n^(n>>>15),0x846ca68b)
  return ((n^(n>>>16))>>>0)/4294967296
}

// Board widths and running bonds are measured in metres in mapUV below.
// Random butt joints, nail pairs and a rolled edge break the long highlights.
function floor(u,v,i,j) {
  const strip=Math.floor(u*20),along=(v+hash(strip,33))%1,cross=u*20-strip
  const side=Math.min(cross,1-cross),end=Math.min(along,1-along)
  const grain=cross+.056*Math.sin(tau*v+strip)+.014*Math.sin(tau*4*v+strip*9)
  const fibre=6*Math.sin(grain*53)+4*Math.sin(grain*31+Math.sin(grain*13))
  const nail=Math.hypot((side-.19)/20,end-.008)<.0025
  const patina=.5+.24*Math.sin(tau*(v*3+grain*.19))+.15*Math.sin(tau*(v*11+grain*.5))
  const wear=hash(strip,15)-.5
  const l=221+wear*34+fibre+16*(hash(i,j)-.5)+18*(patina-.5)
    -(side<.022?56:side<.049?-10:0)-(end<.001?49:nail?68:0)
  return [l+2,l-1+4*wear,l-3+10*wear+6*patina]
}
// Diffuse sky behind the glazing. Cool at the head, warmer at the horizon,
// with a dust rim, faint runs and a little variation between panes.
function glazing(u,v,i,j) {
  const edge=Math.min(u,1-u,v,1-v)
  const runs=hash(i,8)*.04+hash(i>>3,4)*.03
  const cloud=Math.sin(tau*(1.3*v+.16*u))*.046+.03*Math.sin(17*v+2*u)
  const veil=1-.19*Math.exp(-42*edge)-runs+cloud+.047*(hash(i,j)-.5)
  return [(247-v*86)*veil,(248-v*51)*veil,(244-v*8)*veil]
}
function brick(u,v,i,j) {
  const y=Math.floor(v*18),x=((u+(y%2)/12)*6)%6
  const a=x%1,b=v*18-y
  if (a<.031||b<.085) return 176+33*hash(i,j)
  return 188+hash(Math.floor(x),y)*59+24*(hash(i,j)-.5)-(b<.13?28:0)
}
function grain(u,v,i,j) {
  const flow=v+.012*Math.sin(2*tau*u+Math.sin(tau*v*4))+.005*Math.cos(5*tau*u+4)
  const arc=Math.sin(47*tau*flow+3*Math.sin(11*tau*flow))
  return 223+9*arc+7*Math.cos(9*tau*flow)+12*(hash(i,j)-.5)+5*(hash(i>>4,j)-.5)
}
const wood=new Set(['shelf','joist','pine','beech','oak','chestnut','stained','ash','board','toolboard'])

function mapUV(g,id,axes,offset) {
  const {position:p,normal:n,uv}=g.attributes
  const [a,b,c]=axes
  for (let i=0;i<p.count;i++) {
    if (id==='boards') uv.setXY(i,p.getX(i)/3.48,p.getZ(i)/3.48)
    else if (id==='brick') uv.setXY(i,(p.getX(i)+p.getZ(i))/1.62,p.getY(i)/1.62)
    else if (wood.has(id)) {
      const across=Math.abs(n.getComponent(i,b))>.65?c:b
      const desk=id==='shelf'||['oak','ash','stained','chestnut'].includes(id)
      uv.setXY(i,p.getComponent(i,a)/(desk?.54:1.62)+offset,p.getComponent(i,across)/(desk?.18:.47)+offset)
    }
  }
}

export function buildRoom(scene,charted=false) {
  const faces=charted?layout():null
  const maps={boards:tile(512,floor),brick:tile(256,brick),wood:tile(256,grain),pane:tile(256,glazing)}
  const materials=new Map(),groups=new Map()
  for (const [name,[color,roughness,metalness]] of Object.entries(finishes)) {
    const map=wood.has(name)?maps.wood:maps[name]
    const pane=name==='pane'
    const material=pane?new T.MeshBasicMaterial({map,color:new T.Color().setRGB(2.35,2.64,3.05)}):
      new T.MeshStandardMaterial({color,roughness,metalness,vertexColors:true,
        ...(map?{map,bumpMap:map,bumpScale:name==='boards'?.0018:.00085}:{})})
    material.name='hall.'+name
    // Oiled boards and worktops share a yellow oak ground under the grain.
    if (name==='boards') material.color.setHex(0xb69d75)
    if (name==='brick') material.color.setHex(0x936354)
    if (wood.has(name)) material.color.multiplyScalar(name==='joist'?.89:1.27)
    if (['oak','ash','chestnut','stained'].includes(name)) material.color.lerp(new T.Color(0xbd9f69),.46)
    materials.set(name,material)
  }
  const matrix=new T.Matrix4(),rotation=new T.Euler(0,0,0,'YXZ')
  for (const [i,[name,x,y,z,w,h,d,yaw,roll,radius]] of fixtures.entries()) {
    const rounded=radius&&z>0&&Math.abs(x)<4
    const g=rounded?new RoundedBoxGeometry(w,h,d,1,radius):new T.BoxGeometry(w,h,d).toNonIndexed()
    if (faces) chartUV(g,i,faces)
    const size=[w,h,d]
    mapUV(g,name,[0,1,2].sort((a,b)=>size[b]-size[a]),hash(i,3))
    matrix.makeRotationFromEuler(rotation.set(0,yaw,roll)).setPosition(x,y,z)
    g.applyMatrix4(matrix)
    const p=g.attributes.position,colors=new Float32Array(p.count*3)
    for (let j=0;j<p.count;j++) {
      const shade=name==='boards'?1:.94+.11*hash(i,7)
      colors.fill(shade,3*j,3*j+3)
    }
    g.setAttribute('color',new T.BufferAttribute(colors,3))
    // The west openings have a distance-dependent penumbra in light.js.
    // Leave them out of the hard shadow pass, never out of the scene.
    const group=x< -10.8&&name!=='pane'?'west/'+name:name
    if (!groups.has(group)) groups.set(group,[])
    groups.get(group).push(g)
  }
  for (const [group,parts] of groups) {
    const name=group.split('/').at(-1)
    const geometry=mergeGeometries(parts)
    parts.forEach(g=>g.dispose())
    const mesh=new T.Mesh(geometry,materials.get(name))
    mesh.name='room/'+group
    mesh.castShadow=group===name&&name!=='pane'&&name!=='boards'
    mesh.receiveShadow=name!=='pane'
    mesh.matrixAutoUpdate=false
    scene.add(mesh)
  }
  return {dispose(){for (const m of materials.values()) m.dispose();for (const t of Object.values(maps)) t.dispose()}}
}

export function contact(scene) {
  const marks=[]
  for (const row of props) {
    if (looseFruit(row)) continue
    const [,x,y,z,yaw,w,,d]=row
    if (y<.01||y>1.1||Math.abs(x)>9||z< -17) continue
    const factor=y>.4?1.09:1.37
    marks.push([x,y+.0008,z,w*factor,d*factor,yaw*Math.PI/180])
  }
  // The watch's swept bounds include the long chain. A separate footprint
  // under the round case keeps the rim seated on the writing desk.
  marks.push([-.6588,1.0183,1.3327,.081,.081,0])
  const map=tile(64,(u,v)=>255*Math.max(0,1-4*((u-.5)**2+(v-.5)**2))**2,true)
  const mat=new T.MeshBasicMaterial({map,transparent:true,opacity:.56,color:0x23170e,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-.25,polygonOffsetUnits:-2})
  const mesh=new T.InstancedMesh(new T.PlaneGeometry(),mat,marks.length)
  const transform=new T.Object3D()
  marks.forEach(([x,y,z,w,d,a],i)=>{
    transform.position.set(x,y,z)
    transform.rotation.set(-Math.PI/2,a,0,'YXZ')
    transform.scale.set(w,d,1)
    transform.updateMatrix()
    mesh.setMatrixAt(i,transform.matrix)
  })
  mesh.name='contact'
  mesh.renderOrder=-1
  scene.add(mesh)
  return {dispose(){map.dispose();mat.dispose();mesh.dispose()}}
}
