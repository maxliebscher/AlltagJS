import { gzipSync } from 'node:zlib'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { createMaterials } from '../src/materials.js'
import { staticStock } from '../demo/hall/stock.js'

// A small demo asset, generated entirely from the library. One local grid
// per batch keeps the depth steps on a key or a book much finer than 1 mm.
export async function packHall(folder) {
  const materials=createMaterials({size:0})
  const batches=await staticStock(materials)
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
  const header=Buffer.from(JSON.stringify(records))
  const prefix=Buffer.alloc(4+Math.ceil(header.byteLength/4)*4,32)
  prefix.writeUInt32LE(prefix.byteLength,0)
  header.copy(prefix,4)
  const bytes=gzipSync(Buffer.concat([prefix,...buffers]),{level:6})
  await mkdir(join(folder,'demo/hall'),{recursive:true})
  await writeFile(join(folder,'demo/hall/stock.bin'),bytes)
  console.log('Hall · '+triangles+' fixed triangles in '+records.length+' batches · '+bytes.length+' bytes')
}
