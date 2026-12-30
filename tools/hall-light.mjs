import { createHash } from 'node:crypto'
import { gunzipSync } from 'node:zlib'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { decodeLight } from '../demo/hall/indirect.js'
import { parts } from '../demo/hall/charts.js'

export async function readLight(root,part) {
  const sources=['demo/hall/baked','test-results/hall-bake/output']
  if (part==='props') sources.splice(1,0,'test-results/hall-bake-props/output')
  for (const from of sources) {
    try {return await readFile(join(root,from,part+'.bin'))}
    catch (e) {if (e.code!=='ENOENT') throw e}
  }
}

// Accept a single finished job, a complete set, or no files at all. Never
// silently publish lighting from a different set of vertices or UV charts.
export async function publishLight(root,out,stamp) {
  const available=[],revision={}
  let total=0
  for (const part of parts) {
    const name=part+'.bin'
    const data=await readLight(root,part)
    if (!data) continue
    decodeLight(gunzipSync(data,{maxOutputLength:9e6}),part,stamp)
    // Re-baking a single chart does not change the mesh fingerprint.
    revision[part]=createHash('sha256').update(data).digest('hex').slice(0,16)
    total+=data.length
    if (total>4328000) throw Error('Hall lightmaps exceed the transfer allowance')
    await mkdir(join(out,'demo/hall/baked'),{recursive:true})
    await writeFile(join(out,'demo/hall/baked',name),data)
    available.push(part)
  }
  console.log(available.length?'Cycles · '+available.join(', ')+' · '+total+' bytes':'Hall · procedural window light')
  return available.length?{stamp,available,revision}:null
}
