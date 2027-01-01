// Node 24. Mutate one module in memory per test run. A loader or syntax
// error does not count as a detected regression.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { closeSync, fstatSync, mkdirSync, openSync, readFileSync, writeFileSync } from 'node:fs'
import { registerHooks } from 'node:module'

const changes=[
  ['reach','contact.js','Math.min(5.5,','Math.min(12,','no contact sample'],
  ['height','contact.js','102*(1-gap/cutoff)**2','102','darkness falls'],
  ['softness','contact.js','1.5+.65*gap','1.5+0*gap','darkness falls'],
  ['outline','contact.js','if (u<0||v<0||u+v>1) continue','if (false) continue','a triangular sheet'],
  ['strip','contact.js','if (!vertexCutoff&&','if (false&&','a strip narrower'],
  ['glass','contact.js','opacity=mesh.material.opacity','opacity=1','a glass base'],
  ['support','contact.js',"c.active&&c.role==='ground'","c.active",'inactive, wall'],
  ['idle','surfaces.js','if (plane.visible&&refresh?.()) upload()','upload()','one studio draw'],
  ['tall','contact.js','return span<=.09','return true||span<=.09','tall objects keep'],
  ['draws','surfaces.js','parent.add(plane)','parent.add(plane,plane.clone())','one studio draw'],
  ['triangles','surfaces.js','new T.PlaneGeometry(1,1)','new T.PlaneGeometry(1,1,2,1)','one studio draw'],
  ['depth','surfaces.js','opacity:a,depthWrite:false','opacity:a,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1','studio stamps and outlines'],
  ['lift','surfaces.js','liftOffSurface=.00001','liftOffSurface=.001','studio stamps and outlines'],
  ['thickness','../src/skin.js','sheetThickness=.00016','sheetThickness=.00004','studio stamps and outlines'],
  ['hall','hall/marks.js','scene.add(mesh)','scene.add(mesh,mesh.clone())','packed hall marks']
]

if (process.env.CONTACT_MUTATION) {
  const [,file,from,to]=changes.find(([name])=>name===process.env.CONTACT_MUTATION)
  const target=new URL('../demo/'+file,import.meta.url).href
  registerHooks({load(url,context,next) {
    const result=next(url,context)
    if (url!==target) return result
    const source=result.source.toString()
    if (!source.includes(from)) throw Error('Missing mutation site in '+file)
    return {...result,source:source.replaceAll(from,to)}
  }})
} else {
  mkdirSync('test-results',{recursive:true})
  const file='test-results/contact-mutations.tap'
  writeFileSync(file,'')
  for (const [name,,,,pattern] of changes) {
    const fd=openSync(file,'a')
    const offset=fstatSync(fd).size
    const result=spawnSync(process.execPath,['--import',import.meta.url,'--test','--test-isolation=none',
      '--test-reporter=tap','--test-name-pattern='+pattern,'tests/contact.test.js'],{
      env:{...process.env,CONTACT_MUTATION:name},stdio:['ignore',fd,fd]})
    closeSync(fd)
    if (result.error) throw result.error
    const report=readFileSync(file).subarray(offset).toString()
    assert.ok(result.status===1&&report.includes('ERR_ASSERTION')&&report.includes('not ok ')&&
      report.includes(pattern),name+' was not caught by its test\n'+report)
    console.log(name+' detected · '+pattern)
  }
}
