import { execFileSync } from 'node:child_process'
import { publishLight } from './hall-light.mjs'
import { packHall } from './pack-hall.mjs'
import { copyFile, cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const root=resolve(dirname(fileURLToPath(import.meta.url)),'..')
const out=resolve(root,'dist')
if (dirname(out)!==root) throw Error('Unexpected build directory')
await rm(out,{force:true,recursive:true})
await mkdir(resolve(out,'demo/chunks'),{recursive:true})
// Keep the build's placement addresses available to the photo audit in
// this process. No placement table or diagnostics are published to Pages.
export const hallPieces=[]
const stamp=await packHall(out,piece=>hallPieces.push(piece))
export const light=await publishLight(root,out,stamp)
// The CLI can inherit the terminal even on Windows hosts that do not
// support anonymous service pipes. Its Windows entry is a Node launcher.
const cli=fileURLToPath(import.meta.resolve('esbuild/bin/esbuild'))
const args=['demo/hall.js','demo/studio.js','demo/minimal.js','--bundle','--splitting',
  '--platform=browser','--target=es2022','--define:HALL_PACKED=true','--define:HALL_LIGHT='+JSON.stringify(light),'--format=esm',
  '--outdir=dist','--outbase=.','--minify','--legal-comments=inline','--chunk-names=demo/chunks/[name]-[hash]']
const windows=process.platform==='win32'
execFileSync(windows?process.execPath:cli,windows?[cli,...args]:args,{cwd:root,stdio:'inherit'})
for (const file of ['index.html','example.html']) {
  const page=await readFile(resolve(root,file),'utf8')
  await writeFile(resolve(out,file),page.replace(/\s*<script type="importmap">.*?<\/script>/s,'')
    .replace('// Packed hall preloads',"if (window.DecompressionStream) preload('./demo/hall/stock.bin','fetch')"))
}
for (const file of ['demo/style.css','demo/hall.css','demo/hall/portraits.png','demo/mark.svg','LICENSE']) {
  await copyFile(resolve(root,file),resolve(out,file))
}
await copyFile(resolve(root,'node_modules/three/LICENSE'),resolve(out,'THREE-LICENSE.txt'))
await cp(resolve(root,'docs/media'),resolve(out,'docs/media'),{recursive:true}).catch(e=>{if(e.code!=='ENOENT')throw e})
await writeFile(resolve(out,'.nojekyll'),'')
console.log('GitHub Pages build ready in dist/')
