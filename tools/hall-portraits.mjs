// Regenerate the drawer's single, lazy PNG from the public models. No GL,
// external images, browser or image codec. Optional START COUNT for shards,
// followed by --pack to assemble pictures already made in this checkout.
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { crc32, deflateSync } from 'node:zlib'
import { Box3, DoubleSide, Matrix4, Vector3 } from 'three'
import { createMaterials } from '../src/materials.js'
import { loadObject } from '../src/lazy.js'
import { catalogue, recipe } from '../demo/hall/catalogue.js'
import { surfaces } from '../demo/hall/measure.js'

const W=120,H=88,columns=25,rows=Math.ceil(catalogue.length/columns)
const cache=new URL('../test-results/hall-portraits/',import.meta.url)
const paper=[246,242,233]
const clamp=x=>Math.max(0,Math.min(1,x))
const srgb=x=>Math.round(255*(1.055*clamp(x)**(1/2.4)-.055))

// Orthographic, with four subpixels per sample. Fit the actual visible
// mesh instead of using nominal sizes, which include room for motion.
function paint(root,view) {
  const width=2*W,height=2*H,depth=new Float32Array(width*height).fill(-Infinity)
  const rgb=new Uint8ClampedArray(width*height*3)
  for (let i=0;i<rgb.length;i+=3) rgb.set(paper,i)
  const camera=new Matrix4().lookAt(new Vector3(...view),new Vector3(),new Vector3(0,1,0)).invert()
  const m=new Matrix4(),point=new Vector3(),normal=new Vector3(),bounds=new Box3()
  const draws=[]
  surfaces(root,(mesh,matrix,index,start,stop)=>{
    const {position,normal:n,color}=mesh.geometry.attributes,mat=mesh.material
    m.multiplyMatrices(camera,matrix)
    const p=new Float32Array(position.count*6),base=mat.color.toArray()
    for (let j=0;j<position.count;j++) {
      point.fromBufferAttribute(position,j).applyMatrix4(m).toArray(p,j*6)
      normal.fromBufferAttribute(n,j).transformDirection(m)
      if (mat.side===DoubleSide&&normal.z<0) normal.negate()
      const {x,y,z}=normal
      const light=.44+.13*y+.75*Math.max(0,-x*.6+y*.69+z*.4)
      const glint=(.045+.32*mat.metalness)*(1-mat.roughness*.8)*Math.max(0,-x*.39+y*.42+z*.82)**12
      for (let k=0;k<3;k++) {
        const c=base[k]*(color&&mat.vertexColors?color.getComponent(j,k):1)
        p[j*6+k+3]=srgb(c*light+glint)
      }
    }
    for (let j=start;j<stop;j++) bounds.expandByPoint(point.fromArray(p,(index?index[j]:j)*6))
    draws.push({p,index,start,stop,double:mat.side===DoubleSide,alpha:mat.transparent?mat.opacity:1})
  })
  const centre=bounds.getCenter(point),size=bounds.getSize(new Vector3())
  const scale=.9*Math.min(width/size.x,height/size.y)
  for (const {p,index,start,stop,double,alpha} of draws.sort((a,b)=>b.alpha-a.alpha)) {
    for (let i=0;i<p.length;i+=6) {
      p[i]=width*.5-.5+(p[i]-centre.x)*scale
      p[i+1]=height*.5-.5-(p[i+1]-centre.y)*scale
    }
    for (let j=start;j<stop;j+=3) {
      const a=6*(index?index[j]:j),b=6*(index?index[j+1]:j+1),c=6*(index?index[j+2]:j+2)
      const ax=p[a],ay=p[a+1],bx=p[b],by=p[b+1],cx=p[c],cy=p[c+1]
      const det=(by-cy)*(ax-cx)+(cx-bx)*(ay-cy)
      if (!det||det>0&&!double) continue
      const x0=Math.ceil(Math.min(ax,bx,cx)),x1=Math.floor(Math.max(ax,bx,cx))
      const y0=Math.ceil(Math.min(ay,by,cy)),y1=Math.floor(Math.max(ay,by,cy))
      for (let y=y0;y<=y1;y++) for (let x=x0;x<=x1;x++) {
        const u=((by-cy)*(x-cx)+(cx-bx)*(y-cy))/det
        const v=((cy-ay)*(x-cx)+(ax-cx)*(y-cy))/det,w=1-u-v
        if (u<0||v<0||w<0) continue
        const i=y*width+x,z=u*p[a+2]+v*p[b+2]+w*p[c+2]
        if (depth[i]>=z) continue
        if (alpha===1) depth[i]=z
        for (let k=3;k<6;k++) {
          const pixel=i*3+k-3
          rgb[pixel]=(1-alpha)*rgb[pixel]+alpha*(u*p[a+k]+v*p[b+k]+w*p[c+k])
        }
      }
    }
  }
  const tile=Buffer.alloc(3*W*H)
  for (let y=0;y<H;y++) for (let x=0;x<W;x++) for (let k=0;k<3;k++) {
    const i=6*(y*width+x)+k
    tile[(y*W+x)*3+k]=Math.round((rgb[i]+rgb[i+3]+rgb[i+3*width]+rgb[i+3*width+3])/4)
  }
  if (!depth.some(Number.isFinite)) throw Error('Empty portrait')
  return tile
}

function chunk(name,data) {
  const b=Buffer.alloc(data.length+12)
  b.writeUInt32BE(data.length);b.write(name,4);data.copy(b,8)
  b.writeUInt32BE(crc32(b.subarray(4,-4)),data.length+8)
  return b
}

// A median-cut palette shared across the collection. Reserve one clean
// background value. The drawer uses the same warm stock behind the labels.
async function pack() {
  const width=W*columns,height=H*rows,stride=width+1
  const pixels=new Uint16Array(width*height),counts=new Uint32Array(32768)
  for (const {kind,index} of catalogue) {
    const tile=await readFile(new URL(kind+'.rgb',cache))
    if (tile.length!==3*W*H) throw Error('Incomplete portrait: '+kind)
    const at=(index%columns)*W+Math.floor(index/columns)*H*width
    for (let i=0;i<W*H;i++) {
      const r=tile[3*i],g=tile[3*i+1],b=tile[3*i+2]
      if (r===paper[0]&&g===paper[1]&&b===paper[2]) continue
      const key=(r>>3)*1024+(g>>3)*32+(b>>3)
      pixels[at+(i%W)+Math.floor(i/W)*width]=key+1
      counts[key]++
    }
  }
  const value=(n,axis)=>((n>>(axis*5))&31)*8+4
  function range(keys) {
    const n=keys.reduce((s,k)=>s+counts[k],0)
    const mean=[0,1,2].map(a=>keys.reduce((s,k)=>s+counts[k]*value(k,a),0)/n)
    const variance=mean.map((v,a)=>keys.reduce((s,k)=>s+counts[k]*(value(k,a)-v)**2,0))
    const score=Math.max(...variance)
    return {keys,n,score,axis:variance.indexOf(score),rgb:mean.reverse().map(Math.round)}
  }
  const boxes=[range(Array.from(counts.keys()).filter(k=>counts[k]))]
  while (boxes.length<255) {
    boxes.sort((a,b)=>a.score-b.score)
    const {keys,n,axis}=boxes.pop()
    keys.sort((a,b)=>value(a,axis)-value(b,axis))
    let i=0,sum=0
    while (i<keys.length-1&&sum<n/2) sum+=counts[keys[i++]]
    boxes.push(range(keys.slice(0,i)),range(keys.slice(i)))
  }
  const ids=new Uint8Array(32769)
  boxes.forEach(({keys},i)=>{for (const k of keys) ids[k+1]=i+1})
  const bytes=Buffer.alloc(stride*height)
  for (let i=0;i<pixels.length;i++) bytes[i+1+Math.floor(i/width)]=ids[pixels[i]]
  const header=Buffer.alloc(13)
  header.writeUInt32BE(width);header.writeUInt32BE(height,4);header[8]=8;header[9]=3
  const png=Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',header),
    chunk('tEXt',Buffer.from('Kinds\0'+catalogue.slice().sort((a,b)=>a.index-b.index).map(row=>row.kind).join(','))),
    chunk('PLTE',Buffer.from([...paper,...boxes.flatMap(c=>c.rgb)])),
    chunk('IDAT',deflateSync(bytes,{level:9})),chunk('IEND',Buffer.alloc(0))])
  await writeFile(new URL('../demo/hall/portraits.png',import.meta.url),png)
  console.log(catalogue.length+' portraits · '+png.length+' bytes')
}

const args=process.argv.slice(2)
if (args[0]!=='--pack') {
  await mkdir(cache,{recursive:true})
  const materials=createMaterials({size:0})
  const start=Number(args[0]??0),count=Number(args[1]??catalogue.length)
  for (const {kind,view} of catalogue.slice(start,start+count)) {
    const model=await loadObject(recipe(kind).plan,{materials,lod:'near'})
    await writeFile(new URL(kind+'.rgb',cache),paint(model.group,view))
    model.dispose()
  }
  materials.dispose()
  console.log('Prepared '+start+' to '+Math.min(start+count,catalogue.length))
}
if (!args.length||args[0]==='--pack') await pack()
