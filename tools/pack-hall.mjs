import { createHash } from 'node:crypto'
import { gzipSync } from 'node:zlib'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { Scene } from 'three'
import { buildRoom } from '../demo/hall/room.js'
import { floorContact } from '../demo/hall/contact.js'
import { furnish } from '../demo/hall/load.js'
import { createMaterials } from '../src/materials.js'
import { fixtures, finishes } from '../demo/hall/plan.js'
import { dimensions, layout, probeSites, propWidth, probeTile } from '../demo/hall/charts.js'
import { sunDirection, sunColour, sunPower } from '../demo/hall/light.js'
import { staticStock } from '../demo/hall/stock.js'

function prefix(info) {
  const header=Buffer.from(JSON.stringify(info))
  const data=Buffer.alloc(4+Math.ceil(header.byteLength/4)*4,32)
  data.writeUInt32LE(data.byteLength,0)
  header.copy(data,4)
  return data
}

// A small demo asset, generated entirely from the library. One local grid
// per batch keeps the depth steps on a key or a book much finer than 1 mm.
export async function hallStock(recordPiece) {
  const materials=createMaterials({size:0})
  const batches=await staticStock(materials,undefined,recordPiece)
  const scene=new Scene()
  const shell=buildRoom(scene)
  furnish(scene,batches,materials,materials.get('glass'))
  const floor=floorContact(scene)
  // The existing light charts were keyed with the full floor projection.
  // Keep that fingerprint independent of the runtime contact masks.
  const full=floorContact(scene,floor.size,true)
  scene.traverse(o=>o.geometry?.dispose())
  shell.dispose()
  materials.dispose()
  const records=[],buffers=[]
  let triangles=0
  for (const {band,finish,position,normal,color,index} of batches) {
    const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity]
    for (let i=0;i<position.length;i++) {
      const k=i%3
      min[k]=Math.min(min[k],position[i])
      max[k]=Math.max(max[k],position[i])
    }
    const scale=max.map((v,k)=>(v-min[k]||1)/65535)
    const grid=Uint16Array.from(position,(v,i)=>Math.round((v-min[i%3])/scale[i%3]))
    // Indices visit vertices in insertion order. First differences repeat
    // between adjacent triangles and instrument instances.
    const delta=Int32Array.from(index,(v,i)=>v-(index[i-1]??0))
    records.push({band,finish,min,scale,n:grid.length,count:index.length})
    for (const data of [grid,normal,color,delta]) buffers.push(Buffer.from(data.buffer,data.byteOffset,data.byteLength))
    triangles+=index.length/3
  }
  const info={records,floor:floor.size}
  const hash=createHash('sha256').update(prefix(info))
  for (const b of buffers) hash.update(b)
  const stamp=hash.update(full.pixels).update(JSON.stringify([
    fixtures,finishes,dimensions,layout(),probeSites,propWidth,probeTile,sunDirection,sunColour,sunPower
  ])).digest('hex').slice(0,20)
  const marks=batches.marks.map(({pixels,...mark})=>mark)
  const tiles=batches.marks.filter(m=>m.pixels).map(m=>m.pixels)
  const raw=Buffer.concat([prefix({...info,marks}),...buffers,floor.pixels,...tiles])
  return {bytes:gzipSync(raw,{level:6}),stamp,triangles,records,raw}
}

export async function packHall(folder,recordPiece) {
  const {bytes,triangles,records,stamp}=await hallStock(recordPiece)
  await mkdir(join(folder,'demo/hall'),{recursive:true})
  await writeFile(join(folder,'demo/hall/stock.bin'),bytes)
  console.log('Hall · '+triangles+' fixed triangles in '+records.length+' batches · '+bytes.length+' bytes')
  return stamp
}
