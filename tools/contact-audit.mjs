// Run with Node. Report the shadow signal before lights, surface colour and
// camera exposure. Width and depth include samples at 1% darkness or more.
import { mkdir, writeFile } from 'node:fs/promises'
import { Vector3 } from 'three'
import { createMaterials } from '../src/materials.js'
import { cases, compare } from '../demo/contact-cases.js'

const mm=v=>Math.abs(v)<.000005?'0.00':(v*1000).toFixed(2)
const percent=v=>(v*100).toFixed(2)
const point=new Vector3()

// Read the actual quad transforms, atlas coordinates and opacity. Studio
// stamps overlap, so accumulate their transmittance in the same grid.
function composite(group) {
  const quads=[]
  let left=Infinity,back=Infinity,right=-Infinity,front=-Infinity
  group.updateMatrixWorld(true)
  group.traverseVisible(mesh=>{
    if (!mesh.isMesh||!mesh.material.visible) return
    const {position:p,uv}=mesh.geometry.attributes
    for (let i=0;i<p.count;i+=4) {
      const corners=[]
      for (let j=i;j<i+4;j++) {
        const {x,z}=point.fromBufferAttribute(p,j).applyMatrix4(mesh.matrixWorld)
        left=Math.min(left,x);back=Math.min(back,z)
        right=Math.max(right,x);front=Math.max(front,z)
        corners.push({x,z})
      }
      const [a,b,c]=corners
      const ux=b.x-a.x,uz=b.z-a.z,vx=c.x-a.x,vz=c.z-a.z
      const det=ux*vz-uz*vx
      const {width:w,height:h,data}=mesh.material.map.image
      const x0=uv.getX(i),z0=uv.getY(i),du=uv.getX(i+1)-x0,dv=uv.getY(i+2)-z0
      quads.push((x,z)=>{
        const u=((x-a.x)*vz-(z-a.z)*vx)/det,v=((z-a.z)*ux-(x-a.x)*uz)/det
        if (u<0||u>=1||v<0||v>=1) return 0
        const k=Math.floor((x0+du*u)*w)+Math.floor((z0+dv*v)*h)*w
        return mesh.material.opacity*data[4*k+3]/255
      })
    }
  })
  if (!quads.length) return
  const area={left,back,width:right-left,depth:front-back}
  const size=512,pixels=new Uint8Array(size*size)
  for (let j=0;j<size;j++) for (let i=0;i<size;i++) {
    const x=left+(i+.5)*area.width/size,z=back+(j+.5)*area.depth/size
    let pass=1
    for (let k=0;k<quads.length;k++) pass*=1-quads[k](x,z)
    pixels[j*size+i]=Math.round(255*pass)
  }
  return {size,pixels,area}
}

function profile(group,bounds) {
  const map=group.ao??composite(group)
  if (!map) return [0,0,0,0]
  const {pixels,size,area}=map
  let peak=0,l=size,r=-1,b=size,f=-1
  for (let i=0;i<pixels.length;i++) {
    const dark=255-pixels[i]
    peak=Math.max(peak,dark)
    if (dark<3) continue
    const x=i%size,z=(i-x)/size
    l=Math.min(l,x);r=Math.max(r,x);b=Math.min(b,z);f=Math.max(f,z)
  }
  if (peak<3) return [0,0,percent(peak/255),0]
  const dx=area.width/size,dz=area.depth/size
  const {base,width,depth}=bounds
  const margin=Math.max(0,base.x-width/2-(area.left+l*dx),area.left+(r+1)*dx-(base.x+width/2),
    base.z-depth/2-(area.back+b*dz),area.back+(f+1)*dz-(base.z+depth/2))
  return [mm((r-l+1)*dx),mm((f-b+1)*dz),percent(peak/255),mm(margin)]
}

const columns=['width_mm','depth_mm','peak_pct','outer_margin_mm']
const lines=[['path','placement','kind','lod','seed','width_mm','depth_mm','height_mm','gap_mm','contact',
  ...columns.map(k=>'old_'+k),...columns.map(k=>'new_'+k)].join(',')]
const materials=createMaterials({size:0})
for (const [path,entries] of Object.entries(cases)) {
  const totals={rows:0,outline:0,unchanged:0,none:0}
  for (const entry of entries) {
    const pair=await compare(path,entry,materials)
    try {
      const {bounds,model,base,before,after,mode}=pair
      const prev=profile(before,bounds),next=profile(after,bounds)
      const label=path+'/'+entry.id
      if (mode==='outline') {
        const n=path==='studio'||path==='pad'?256:192
        const reach=8*1.1*Math.max(bounds.width,bounds.depth)*1000/n
        if (+next[2]<1||+next[2]>40) throw Error('Contact strength out of range on '+label)
        if (+next[3]>reach+.01) throw Error('Excess contact width on '+label)
      }
      if (mode==='none'&&+next[2]!==0) throw Error('Unwanted contact on '+label)
      if (mode==='unchanged'&&prev.join()!==next.join()) throw Error('Changed baseline on '+label)
      if (path==='studio') {
        const draws=group=>group.children.filter(m=>m.visible)
        const prevDraws=draws(before),now=draws(after)
        if (now.length>prevDraws.length||now.some(m=>m.geometry.index.count>6)) throw Error('Extra geometry on '+label)
      }
      totals.rows++
      totals[mode]++
      lines.push([path,entry.id,entry.kind,model.lod,model.plan.seed,mm(bounds.width),mm(bounds.depth),
        mm(bounds.height),mm(bounds.base.y-base),mode,...prev,...next].join(','))
    } finally {pair.dispose()}
  }
  console.log(path,totals)
}
materials.dispose()
await mkdir('test-results',{recursive:true})
const file='test-results/contact-shadows.csv'
await writeFile(file,lines.join('\n')+'\n')
console.log(lines.length-1,'placements in',file)
