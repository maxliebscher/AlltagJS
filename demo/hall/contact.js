import { BufferAttribute, DataTexture, LinearFilter, LinearMipmapLinearFilter, RedFormat } from 'three'

// Orthographic projection from below. Keep the lowest surface in each cell,
// including spokes, tyres and table feet. The three filter widths approximate
// how much of the room is hidden at different distances above the boards.
const hallFloor={left:-10.8,back:-16,width:22,depth:32}
export function floorContact(scene,size=1024) {
  return projectContact(size,draw=>{
    for (const mesh of scene.children) {
      // The merged fixed batches are already in hall coordinates.
      if (!mesh.isMesh||mesh.isInstancedMesh||mesh.name==='room/boards'||!mesh.castShadow) continue
      const {index,attributes:{position:p}}=mesh.geometry
      draw(p,index?.array,0,index?.count??p.count)
    }
  })
}

export function projectContact(size,visit,area=hallFloor) {
  const {left,back,width,depth}=area
  const heights=new Float32Array(size*size).fill(2)
  const sx=size/width,sz=size/depth
  visit((p,a,start,stop)=>{
    for (let k=start;k<stop;k+=3) {
      const i=a?a[k]:k,j=a?a[k+1]:k+1,l=a?a[k+2]:k+2
      const ay=p.getY(i),by=p.getY(j),cy=p.getY(l)
      if (Math.min(ay,by,cy)>1.9||Math.max(ay,by,cy)<0) continue
      const ax=(p.getX(i)-left)*sx-.5,az=(p.getZ(i)-back)*sz-.5
      const bx=(p.getX(j)-left)*sx-.5,bz=(p.getZ(j)-back)*sz-.5
      const cx=(p.getX(l)-left)*sx-.5,cz=(p.getZ(l)-back)*sz-.5
      const x0=Math.max(0,Math.ceil(Math.min(ax,bx,cx))),x1=Math.min(size-1,Math.floor(Math.max(ax,bx,cx)))
      const z0=Math.max(0,Math.ceil(Math.min(az,bz,cz))),z1=Math.min(size-1,Math.floor(Math.max(az,bz,cz)))
      // A tyre or a rod can be narrower than a pixel.
      if (ay<.04&&ax>=0&&az>=0&&ax<size-1&&az<size-1) {
        const cell=Math.round(az)*size+Math.round(ax)
        heights[cell]=Math.min(heights[cell],ay)
      }
      const det=(bz-cz)*(ax-cx)+(cx-bx)*(az-cz)
      if (Math.abs(det)<1e-6||x0>x1||z0>z1) continue
      const ux=(bz-cz)/det,uz=(cx-bx)/det,vx=(cz-az)/det,vz=(ax-cx)/det
      for (let z=z0;z<=z1;z++) for (let x=x0;x<=x1;x++) {
        const u=(x-cx)*ux+(z-cz)*uz,v=(x-cx)*vx+(z-cz)*vz
        if (u<0||v<0||u+v>1) continue
        const cell=z*size+x
        heights[cell]=Math.min(heights[cell],cy+u*(ay-cy)+v*(by-cy))
      }
    }
  })
  const shade=new Float32Array(heights.length)
  const t=new Float32Array(heights.length),temp=new Float32Array(heights.length)
  function blur(from,to,radius,stride) {
    for (let j=0;j<size;j++) {
      const start=stride===1?j*size:j
      let sum=0
      for (let i=-radius;i<size;i++) {
        if (i+radius<size) sum+=from[start+(i+radius)*stride]
        if (i>radius) sum-=from[start+(i-radius-1)*stride]
        if (i>=0) to[start+i*stride]=sum/(2*radius+1)
      }
    }
  }
  for (const [cutoff,radius,power] of [[.11,.031,.87],[.63,.118,.63],[2,.45,.65]]) {
    for (let i=0;i<t.length;i++) t[i]=Math.max(0,1-heights[i]/cutoff)
    for (let pass=0;pass<2;pass++) {
      blur(t,temp,Math.round(radius*sx),1)
      blur(temp,t,Math.round(radius*sz),size)
    }
    for (let i=0;i<t.length;i++) shade[i]+=power*t[i]
  }
  const pixels=new Uint8Array(shade.length)
  for (let i=0;i<pixels.length;i++) pixels[i]=255*Math.max(.09,1-shade[i])
  return {size,pixels}
}

export function layContact(floor,{size,pixels},area=hallFloor) {
  const {left,back,width,depth}=area
  // Three reads the red channel of aoMap. Keep this as a single-channel
  // texture instead of reserving an RGBA target for the entire floor.
  const texture=new DataTexture(pixels,size,size,RedFormat)
  texture.magFilter=LinearFilter
  texture.minFilter=LinearMipmapLinearFilter
  texture.generateMipmaps=true
  texture.channel=1
  texture.needsUpdate=true
  const p=floor.geometry.attributes.position
  const uv=floor.geometry.attributes.uv1??new BufferAttribute(new Float32Array(p.count*2),2)
  for (let i=0;i<p.count;i++) uv.setXY(i,(p.getX(i)-left)/width,(p.getZ(i)-back)/depth)
  uv.needsUpdate=true
  floor.geometry.setAttribute('uv1',uv)
  floor.material.aoMap=texture
  return texture
}
