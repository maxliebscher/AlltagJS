// Inspect a real return without a browser or Blender. All measurements are
// before albedo, direct sun and the display transform, in linear light.
import { readFile, mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { gunzipSync } from 'node:zlib'
import { decodeLight } from '../demo/hall/indirect.js'
import { unpack } from '../demo/hall/load.js'
import { props } from '../demo/hall/plan.js'
import { looseFruit, mechanisms } from '../demo/hall/stock.js'
import { hallStock } from './pack-hall.mjs'
import { readLight } from './hall-light.mjs'

const root=fileURLToPath(new URL('../',import.meta.url))
const luma=(pixels,k)=>3*(.2126*pixels[k]**2+.7152*pixels[k+1]**2+.0722*pixels[k+2]**2)/255**2
const sum=()=>({area:0,flux:0,dark:0})
const centre=([,x,y,z,,,h])=>[x,y+h/2,z]
const distance=([x,y,z],[a,b,c])=>(x-a)**2+(y-b)**2+(z-c)**2

export function neighbours(rows) {
  // A local median resists an isolated black object or a very bright window.
  // Never include the subject itself or count a duplicated probe as a peer.
  const fixed=rows.filter(r=>r.source==='props')
  for (const r of rows) {
    const near=fixed.filter(s=>s!==r).sort((a,b)=>distance(a.at,r.at)-distance(b.at,r.at)).slice(0,8)
    r.neighbours=near.map(n=>n.id)
    const v=near.map(o=>o.mean).sort((a,b)=>a-b)
    r.local=(v[3]+v[4])/2
    if (r.mean===null) {r.outliers=['missing probe'];continue}
    r.ratio=r.mean/Math.max(r.local,1e-8)
    r.outliers=[]
    if (r.ratio<2**-1.5) r.outliers.push('dark')
    if (r.ratio>2**1.5) r.outliers.push('bright')
    for (const [name,m] of Object.entries(r.finishes)) {
      if (m.area>r.area*.10&&m.darkFraction>.7) r.outliers.push(name)
    }
  }
  return rows
}

export function measureProp({position:p,index},piece,light) {
  const {start,count,first,length,batch}=piece
  const [offset,n]=light.ranges[batch]
  if (start+count>n||p.length!==n*3) throw Error('Wrong vertex range for '+batch)
  const back=light.rear?.[batch]?.[0]
  const result=sum()
  function mean(base,a,b,c) {
    return (luma(light.pixels,base+a)+luma(light.pixels,base+b)+luma(light.pixels,base+c))/3
  }
  for (let k=first;k<first+length;k+=3) {
    const a=3*index[k],b=3*index[k+1],c=3*index[k+2]
    const u=p[b]-p[a],v=p[b+1]-p[a+1],w=p[b+2]-p[a+2]
    const x=p[c]-p[a],y=p[c+1]-p[a+1],z=p[c+2]-p[a+2]
    const area=.5*Math.hypot(v*z-w*y,w*x-u*z,u*y-v*x)
    // A sheet can close a volume. Its inward hemisphere is legitimately
    // dark. Use the brighter *whole face*, never a per-channel maximum.
    let Y=mean(3*offset,a,b,c)
    if (back!==undefined) Y=Math.max(Y,mean(3*back,a,b,c))
    result.area+=area
    result.flux+=area*Y
    if (Y<.005) result.dark+=area
  }
  return result
}

export function audit(stock,pieces,light,probes) {
  const batches=new Map(stock.map(b=>[b.band+'/'+b.finish,b]))
  const rows=props.map((row,id)=>({id,kind:row[0],at:centre(row),source:'props',finishes:{},...sum()}))
  for (const piece of pieces) {
    const {placement,batch}=piece
    const mesh=batches.get(batch)
    if (['window','water'].includes(mesh.finish)) continue // transparent, no baked response
    const totals=measureProp(mesh,piece,light)
    const row=rows[placement],finish=row.finishes[mesh.finish]??=sum()
    for (const key of ['area','flux','dark']) {row[key]+=totals[key];finish[key]+=totals[key]}
  }
  for (const row of rows) {
    const probe=looseFruit(props[row.id])?'balanceScale':row.kind
    if (mechanisms.includes(probe)) {
      row.source='probe/'+probe
      const i=probes?.sites.indexOf(probe)
      if (i===undefined||i<0) {row.mean=null;row.source='missing/'+probe;continue}
      row.mean=0
      for (let j=0;j<6;j++) row.mean+=luma(probes.pixels,i*18+j*3)/6
      continue
    }
    if (!row.area||!Number.isFinite(row.flux)) throw Error('Unmeasured prop '+row.id+' '+row.kind)
    for (const record of [row,...Object.values(row.finishes)]) {
      record.mean=record.flux/record.area
      record.darkFraction=record.dark/record.area
      delete record.flux
      delete record.dark
    }
  }
  return neighbours(rows)
}

async function report(raw,stamp,pieces,folder) {
  const stock=unpack(raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.length))
  async function load(part) {
    let data
    try {data=folder?await readFile(resolve(folder,part+'.bin')):await readLight(root,part)}
    catch (e) {if (e.code!=='ENOENT') throw e}
    return data&&decodeLight(gunzipSync(data,{maxOutputLength:9e6}),part,stamp)
  }
  const light=await load('props')
  if (!light) throw Error('Please supply the props.bin return')
  const rows=audit(stock,pieces,light,await load('probes'))
  const note='Area-weighted linear luminance. Brighter hemisphere per two-sided face. Movables use their six-face probe mean. Compare with the median of the eight nearest fixed props. Flag differences over 1.5 stops and finishes covering >10% of the prop with >70% of area below 0.005.'
  const output={stamp,twoSided:!!light.rear,note,rows}
  await mkdir(resolve(root,'test-results'),{recursive:true})
  const file='test-results/hall-irradiance.json'
  await writeFile(resolve(root,file),JSON.stringify(output,(_,n)=>typeof n==='number'?+n.toFixed(7):n,2)+'\n')
  const flagged=rows.filter(r=>r.outliers.length)
  console.log(rows.length+' placements · '+flagged.length+' to review · '+file)
  console.log('ID   Model                 Mean    Nearby  Ratio   Reason')
  for (const r of flagged) console.log([String(r.id).padEnd(4),r.kind.padEnd(21),r.mean?.toFixed(5),
    r.local.toFixed(5),r.ratio?.toFixed(2).padStart(6),r.outliers.join(', ')].join(' '))
  return {file,stamp,twoSided:output.twoSided,placements:rows.length,
    flagged:flagged.map(({id,kind,outliers})=>({id,kind,outliers}))}
}

export async function auditBuild(pieces,stamp) {
  const folder=resolve(root,'dist/demo/hall')
  const raw=gunzipSync(await readFile(resolve(folder,'stock.bin')))
  return report(raw,stamp,pieces,resolve(folder,'baked'))
}

if (process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url) {
  const pieces=[]
  const {raw,stamp}=await hallStock(piece=>pieces.push(piece))
  await report(raw,stamp,pieces,process.argv[2])
}
