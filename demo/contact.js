import { BufferAttribute, Matrix4 } from 'three'
import { surfaces } from './hall/measure.js'

export function grounded(contacts) {
  for (let i=0;i<contacts.length;i++) {
    const c=contacts[i]
    if (c.active&&c.role==='ground') return true
  }
  return false
}

// Use the measured pose. A tool lying flat can also stand upright.
export function lowProfile({width,depth,height}) {
  const span=Math.max(width,depth)
  // Even the smallest old support stamp was 90 mm across.
  return span<=.09||height<=.10||height<=.20&&(span<=.20||height<=.30*span)
}

// Project from below, in metres. Only the lowest triangle in each
// column matters. Seed narrow wires that fall between sample centres.
export function raster(size,area,heights,limit,vertexCutoff=0) {
  // A narrow strip can run between two rows for its entire length.
  // Sample along those edges at intervals of at most one texel.
  function edge(ax,az,ay,bx,bz,by) {
    if (Math.min(ay,by)>limit) return
    const n=Math.max(1,Math.ceil(Math.max(Math.abs(bx-ax),Math.abs(bz-az))))
    for (let i=0;i<n;i++) {
      const t=(i+.5)/n,x=Math.round(ax+t*(bx-ax)),z=Math.round(az+t*(bz-az))
      if (x<0||x>=size||z<0||z>=size) continue
      const k=z*size+x
      heights[k]=Math.min(heights[k],ay+t*(by-ay))
    }
  }
  return (p,a,start,stop)=>{
    const {left,back,width,depth}=area
    const sx=size/width,sz=size/depth
    for (let k=start;k+2<stop;k+=3) {
      const i=a?a[k]:k,j=a?a[k+1]:k+1,l=a?a[k+2]:k+2
      const ay=p.getY(i),by=p.getY(j),cy=p.getY(l)
      if (Math.min(ay,by,cy)>limit||Math.max(ay,by,cy)<0) continue
      const ax=(p.getX(i)-left)*sx-.5,az=(p.getZ(i)-back)*sz-.5
      const bx=(p.getX(j)-left)*sx-.5,bz=(p.getZ(j)-back)*sz-.5
      const cx=(p.getX(l)-left)*sx-.5,cz=(p.getZ(l)-back)*sz-.5
      const x0=Math.max(0,Math.ceil(Math.min(ax,bx,cx))),x1=Math.min(size-1,Math.floor(Math.max(ax,bx,cx)))
      const z0=Math.max(0,Math.ceil(Math.min(az,bz,cz))),z1=Math.min(size-1,Math.floor(Math.max(az,bz,cz)))
      if (vertexCutoff&&ay<vertexCutoff&&ax>=0&&az>=0&&ax<size-1&&az<size-1) {
        const cell=Math.round(az)*size+Math.round(ax)
        heights[cell]=Math.min(heights[cell],ay)
      }
      const det=(bz-cz)*(ax-cx)+(cx-bx)*(az-cz)
      if (!vertexCutoff&&Math.abs(det)<Math.max(1,x1-x0,z1-z0)) {
        edge(ax,az,ay,bx,bz,by)
        edge(bx,bz,by,cx,cz,cy)
        edge(cx,cz,cy,ax,az,ay)
      }
      if (Math.abs(det)<1e-6||x0>x1||z0>z1) continue
      const ux=(bz-cz)/det,uz=(cx-bx)/det,vx=(cz-az)/det,vz=(ax-cx)/det
      for (let z=z0;z<=z1;z++) for (let x=x0;x<=x1;x++) {
        const u=(x-cx)*ux+(z-cz)*uz,v=(x-cx)*vx+(z-cz)*vz
        if (u<0||v<0||u+v>1) continue
        const cell=z*size+x
        heights[cell]=Math.min(heights[cell],cy+u*(ay-cy)+v*(by-cy))
      }
    }
  }
}

// The mask stores transmitted light, like an aoMap. Each sample has
// finite reach. Overlapping parts never darken a patch twice.
export function shade(heights,pixels,size,pitch,cutoff,pitchZ=pitch,opacity=1) {
  pixels.fill(255)
  for (let i=0;i<heights.length;i++) {
    const gap=Math.max(0,heights[i])
    if (gap>=cutoff) continue
    const strength=102*(1-gap/cutoff)**2*opacity
    if (strength<.5) continue
    const rx=Math.min(5.5,1.5+.65*gap/pitch),rz=Math.min(5.5,1.5+.65*gap/pitchZ)
    const nx=Math.floor(rx),nz=Math.floor(rz),x=i%size,z=(i-x)/size
    for (let dz=Math.max(-nz,-z);dz<=nz&&z+dz<size;dz++) {
      const row=i+dz*size
      for (let dx=Math.max(-nx,-x);dx<=nx&&x+dx<size;dx++) {
        const d2=dx*dx/(rx*rx)+dz*dz/(rz*rz)
        if (d2>=1) continue
        const value=255-Math.round(strength*(1-d2)**2)
        if (value<pixels[row+dx]) pixels[row+dx]=value
      }
    }
  }
}

// The stand and the hall sample once. The studio keeps the buffers and
// updates them only when a rig, its vertices or its draw range changes.
export function contactField(group,bounds,base=bounds.base.y,size=256) {
  const area={}
  let span
  // A square projection wastes most samples on a long, narrow object.
  function fit(x,z,w,d) {
    span=Math.max(w,d)
    area.width=w+.1*span
    area.depth=d+.1*span
    area.left=x-area.width/2
    area.back=z-area.depth/2
  }
  fit(bounds.base.x,bounds.base.z,bounds.width,bounds.depth)
  const pixels=new Uint8Array(size*size),heights=new Float32Array(size*size)
  const draw=raster(size,area,heights,.03)
  const position=new Matrix4(),cell=new Matrix4(),parts=[]
  const local=new Matrix4().makeTranslation(0,-base,0)
  surfaces(group,(mesh,world,index,start,stop,instance)=>{
    const glass=mesh.material.transparent&&mesh.userData.slot==='window'
    if (mesh.material.opacity===0||mesh.material.transparent&&!glass) return
    const p=mesh.geometry.attributes.position
    const projected=new BufferAttribute(new Float32Array(3*p.count),3)
    parts.push({mesh,p,index,start,stop,instance,glass,m:new Matrix4().multiplyMatrices(local,world),
      version:p.version,visible:true,projected})
  })
  const glazing=parts.filter(p=>p.glass)
  const touching=y=>y<=.0005
  function paint(refit) {
    heights.fill(Infinity)
    let left=Infinity,back=Infinity,right=-Infinity,front=-Infinity
    for (let i=0;i<parts.length;i++) {
      const {p,index,start,stop,m,visible,projected}=parts[i]
      if (!visible) continue
      projected.copyArray(p.array).applyMatrix4(m)
      if (refit) for (let j=start;j<stop;j++) {
        const k=index?index[j]:j,x=projected.getX(k),z=projected.getZ(k)
        left=Math.min(left,x);right=Math.max(right,x)
        back=Math.min(back,z);front=Math.max(front,z)
      }
    }
    if (refit&&right>left) fit((left+right)/2,(back+front)/2,right-left,front-back)
    for (let i=0;i<parts.length;i++) {
      const {projected,index,start,stop,visible,glass}=parts[i]
      if (visible&&!glass) draw(projected,index,start,stop)
    }
    // A glass base can be the only support. Use its opacity at contact.
    // Suspended glazing and liquids contribute nothing.
    let opacity=1
    if (glazing.length&&!heights.some(touching)) {
      for (let i=0;i<glazing.length;i++) {
        const {mesh,projected,index,start,stop,visible}=glazing[i]
        if (!visible) continue
        for (let j=start;j<stop;j++) if (touching(projected.getY(index?index[j]:j))) {
          draw(projected,index,start,stop)
          opacity=mesh.material.opacity
          break
        }
      }
    }
    shade(heights,pixels,size,area.width/size,Math.min(.03,.065*span),area.depth/size,opacity)
  }
  // Studio rigs are direct children of the model. Its placement matrix
  // also moves the shadow plane, so it must stay out of this projection.
  function update() {
    let dirty=false
    for (let i=0;i<parts.length;i++) {
      const part=parts[i],{mesh,p,index,instance,m}=part
      const range=mesh.geometry.drawRange
      const end=Math.min(index?.length??p.count,range.start+range.count)
      const visible=mesh.visible&&mesh.material.visible&&(instance<0||instance<mesh.count)
      position.multiplyMatrices(local,mesh.matrix)
      if (instance>=0) {mesh.getMatrixAt(instance,cell);position.multiply(cell)}
      if (m.equals(position)&&part.version===p.version&&part.visible===visible&&
        part.start===range.start&&part.stop===end) continue
      m.copy(position)
      part.version=p.version
      part.visible=visible
      part.start=range.start
      part.stop=end
      dirty=true
    }
    if (dirty) paint(true)
    return dirty
  }
  paint(false)
  return {mark:{size,pixels,area,mipmaps:false},update,heights}
}
