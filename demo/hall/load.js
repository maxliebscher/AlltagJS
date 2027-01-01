import { BufferAttribute, BufferGeometry, Mesh } from 'three'
import { staticStock } from './stock.js'

export function unpack(bytes) {
  const start=new DataView(bytes).getUint32(0,true)
  const header=JSON.parse(new TextDecoder().decode(new Uint8Array(bytes,4,start-4)))
  const info=header.records??header
  let offset=start
  function take(Type,n) {
    const a=new Type(bytes,offset,n)
    offset+=a.byteLength
    return a
  }
  const batches=info.map(({band,finish,min,scale,n,count})=>{
    const grid=take(Uint16Array,n),normal=take(Int8Array,n),color=take(Uint8Array,n),index=take(Uint32Array,count)
    const position=new Float32Array(n)
    for (let i=0;i<n;i++) position[i]=min[i%3]+scale[i%3]*grid[i]
    for (let i=1;i<count;i++) index[i]+=index[i-1]
    return {band,finish,position,normal,color,index}
  })
  if (header.floor) batches.contact={size:header.floor,pixels:take(Uint8Array,header.floor**2)}
  if (header.marks) {
    batches.marks=header.marks
    for (const mark of batches.marks) if (mark.size) mark.pixels=take(Uint8Array,mark.size**2)
  }
  if (offset!==bytes.byteLength) throw Error('Incomplete hall geometry')
  return batches
}

// The source demo needs no asset generation. Pages gets the same meshes in
// a single transfer so a phone need not run hundreds of emitters on startup.
export async function loadStock(materials) {
  if (typeof HALL_PACKED!=='undefined'&&HALL_PACKED&&typeof DecompressionStream!=='undefined') {
    const response=await fetch('./demo/hall/stock.bin')
    if (!response.ok) throw Error('Could not load the hall')
    const stream=response.body.pipeThrough(new DecompressionStream('gzip'))
    return unpack(await new Response(stream).arrayBuffer())
  }
  return staticStock(materials,()=>new Promise(resolve=>setTimeout(resolve,0)))
}

export function furnish(scene,batches,materials,glass) {
  for (const {band,finish,position,normal,color,index,floorRanges} of batches) {
    const g=new BufferGeometry()
    if (floorRanges) g.userData.floorRanges=floorRanges
    g.setAttribute('position',new BufferAttribute(position,3))
    g.setAttribute('normal',new BufferAttribute(normal,3,true))
    g.setAttribute('color',new BufferAttribute(color,3,true))
    g.setIndex(new BufferAttribute(index,1))
    g.computeBoundingSphere()
    const mat=finish==='greenGlass'?glass:materials.get(finish)
    const mesh=new Mesh(g,mat)
    mesh.name=band+'/'+finish
    mesh.castShadow=!mat.transparent
    mesh.receiveShadow=true
    mesh.matrixAutoUpdate=false
    scene.add(mesh)
  }
}
