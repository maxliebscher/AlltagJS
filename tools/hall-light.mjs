import { gunzipSync } from 'node:zlib'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { decodeLight } from '../demo/hall/indirect.js'
import { parts } from '../demo/hall/charts.js'

// Accept a single finished job, a complete set, or no files at all. Never
// silently publish lighting from a different set of vertices or UV charts.
export async function publishLight(root,out,stamp) {
  const available=[]
  let total=0
  for (const part of parts) {
    const name=part+'.bin'
    let data
    for (const from of ['demo/hall/baked','test-results/hall-bake/output']) {
      try {data=await readFile(join(root,from,name));break}
      catch (e) {if (e.code!=='ENOENT') throw e}
    }
    if (!data) continue
    decodeLight(gunzipSync(data,{maxOutputLength:9e6}),part,stamp)
    total+=data.length
    if (total>4328000) throw Error('Hall lightmaps exceed the transfer allowance')
    await mkdir(join(out,'demo/hall/baked'),{recursive:true})
    await writeFile(join(out,'demo/hall/baked',name),data)
    available.push(part)
  }
  console.log(available.length?'Cycles · '+available.join(', ')+' · '+total+' bytes':'Hall · procedural window light')
  return available.length?{stamp,available}:null
}
