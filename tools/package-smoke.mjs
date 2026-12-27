import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'

const root=resolve(dirname(fileURLToPath(import.meta.url)),'..')
const pkg=JSON.parse(await readFile(join(root,'package.json'),'utf8'))
const out=join(root,'test-results')
await mkdir(out,{recursive:true})
const npm=(cwd,...args)=>execFileSync(process.execPath,[process.env.npm_execpath,...args],{cwd,encoding:'utf8'})
const packed=JSON.parse(npm(root,'pack','--json','--ignore-scripts','--pack-destination',out))
const artifact=Array.isArray(packed)?packed[0]:(packed.files?packed:Object.values(packed)[0])
const paths=new Set(artifact.files.map(x=>x.path))
for(const file of paths) {
  assert.match(file,/^(src\/.*\.(js|d\.ts)|docs\/.*\.md|demo\/minimal\.js|package\.json|README\.md|LICENSE)$/)
}
for(const file of ['README.md','LICENSE','src/index.js','src/index.d.ts']) assert.ok(paths.has(file),file)
for(const entry of Object.values(pkg.exports)) for(const file of Object.values(entry)) assert.ok(paths.has(file.slice(2)),file)
const temp=await mkdtemp(join(out,'consumer-'))
try {
  await writeFile(join(temp,'package.json'),JSON.stringify({name:'studio-consumer',private:true,type:'module'}))
  npm(temp,'install','--legacy-peer-deps','--no-fund','--no-audit','--ignore-scripts','--offline','--no-save',join(out,artifact.filename))
  const imports=Object.keys(pkg.exports).map(k=>pkg.name+k.slice(1))
  const code=[
    "import assert from 'node:assert/strict'",
    "assert.match(import.meta.resolve('alltagjs'),/consumer-.*node_modules\\/alltagjs\\/src\\/index.js/)",
    'for (const key of '+JSON.stringify(imports)+') await import(key)',
    "const {kinds,planObject,loadObject}=await import('alltagjs')",
    "for (const kind of kinds) {",
    " const item=await loadObject(planObject(kind),{lod:'far'})",
    " assert.ok(item.stats.triangles>0)",
    " item.dispose()",
    "}"
  ].join('\n')
  await writeFile(join(temp,'verify.mjs'),code)
  execFileSync(process.execPath,['verify.mjs'],{cwd:temp,stdio:'inherit'})
  await writeFile(join(temp,'consumer.ts'),await readFile(join(root,'tests/consumer.ts')))
  await writeFile(join(temp,'tsconfig.json'),await readFile(join(root,'tests/tsconfig.json')))
  execFileSync(process.execPath,[join(root,'node_modules/typescript/bin/tsc'),'-p','tsconfig.json'],{cwd:temp,stdio:'inherit'})
  for(const name of ['plan','placement','garden','market','street','lazy']) {
    const {metafile}=await build({absWorkingDir:temp,entryPoints:['alltagjs/'+name],bundle:true,
      platform:'browser',metafile:true,format:'esm',write:false,external:['three','three/*']})
    const files=Object.keys(metafile.inputs)
    if (name==='plan'||name==='placement') {
      assert.ok(!files.some(s=>s.endsWith('/render.js')||s.endsWith('/geometry.js')))
      assert.ok(!Object.values(metafile.outputs).some(o=>o.imports.length))
    } else if (name!=='lazy') {
      for (const other of ['garden','market','street']) {
        assert.equal(files.some(f=>f.endsWith('/src/'+other+'.js')),other===name)
      }
    }
  }
  console.log(artifact.filename+' · '+artifact.entryCount+' files · '+artifact.size+' compressed bytes · all subpaths and declarations verified')
} finally {
  if (dirname(temp)===out) await rm(temp,{recursive:true,force:true})
}
