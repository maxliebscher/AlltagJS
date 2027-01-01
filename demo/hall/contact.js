import { BufferAttribute, DataTexture, LinearFilter, LinearMipmapLinearFilter, Matrix4, RedFormat } from 'three'
import { contactField, grounded, lowProfile, raster } from '../contact.js'
import { surfaces } from './measure.js'

// Orthographic projection from below. Keep the lowest surface in each cell,
// including spokes, tyres and table feet. The three filter widths approximate
// how much of the room is hidden at different distances above the boards.
export const hallFloor={left:-10.8,back:-16,width:22,depth:32}
export function floorContact(scene,size=1024,all=false) {
  return projectContact(size,draw=>{
    for (const mesh of scene.children) {
      // The merged fixed batches are already in hall coordinates.
      if (!mesh.isMesh||mesh.isInstancedMesh||mesh.name==='room/boards'||!mesh.castShadow) continue
      const {index,attributes:{position:p}}=mesh.geometry
      const ranges=mesh.geometry.userData.floorRanges
      if (!all&&ranges) {
        for (const [first,end] of ranges) draw(p,index?.array,first,end)
      } else draw(p,index?.array,0,index?.count??p.count)
    }
  })
}

export function projectContact(size,visit,area=hallFloor) {
  const {width,depth}=area
  const heights=new Float32Array(size*size).fill(2)
  const sx=size/width,sz=size/depth
  visit(raster(size,area,heights,1.9,.04))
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

export function broadContact(group,{base,radius}) {
  const centre=new Matrix4().makeTranslation(-base.x,-base.y,-base.z)
  const scale=3/(radius*1.1),m=new Matrix4()
  return projectContact(160,draw=>{
    surfaces(group,(mesh,world,index,start,stop)=>{
      m.makeScale(scale,scale,scale).multiply(centre).multiply(world)
      draw(mesh.geometry.attributes.position.clone().applyMatrix4(m),index,start,stop)
    })
  },{left:-3,back:-3,width:6,depth:6})
}

export function padContact(model,bounds) {
  if (!grounded(model.contacts)) return {size:1,pixels:new Uint8Array([255])}
  if (lowProfile(bounds)) return contactField(model.group,bounds).mark
  return broadContact(model.group,bounds)
}

export function layContact(floor,{size,pixels,mipmaps=true},area=hallFloor) {
  const {left,back,width,depth}=area
  // Three reads the red channel of aoMap. Keep this as a single-channel
  // texture instead of reserving an RGBA target for the entire floor.
  const texture=new DataTexture(pixels,size,size,RedFormat)
  texture.magFilter=LinearFilter
  texture.minFilter=mipmaps?LinearMipmapLinearFilter:LinearFilter
  texture.generateMipmaps=mipmaps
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
