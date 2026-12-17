import { build } from 'esbuild'
import { copyFile, cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const root=resolve(dirname(fileURLToPath(import.meta.url)),'..')
const out=resolve(root,'dist')
const results=await build({
  absWorkingDir:root, bundle:true, splitting:true, platform:'browser', target:'es2022',
  entryPoints:['demo/studio.js','demo/minimal.js'], format:'esm', outdir:out, outbase:'.',
  minify:true, legalComments:'inline', chunkNames:'demo/chunks/[name]-[hash]', write:false
})
if (dirname(out)!==root) throw Error('Unexpected build directory')
await rm(out,{force:true,recursive:true})
await mkdir(resolve(out,'demo/chunks'),{recursive:true})
for (const file of results.outputFiles) await writeFile(file.path,file.contents)
for (const file of ['index.html','example.html']) {
  const page=await readFile(resolve(root,file),'utf8')
  await writeFile(resolve(out,file),page.replace(/\s*<script type="importmap">.*?<\/script>/s,''))
}
for (const file of ['demo/style.css','demo/mark.svg','LICENSE']) {
  await copyFile(resolve(root,file),resolve(out,file))
}
await copyFile(resolve(root,'node_modules/three/LICENSE'),resolve(out,'THREE-LICENSE.txt'))
await cp(resolve(root,'docs/media'),resolve(out,'docs/media'),{recursive:true}).catch(e=>{if(e.code!=='ENOENT')throw e})
await writeFile(resolve(out,'.nojekyll'),'')
console.log('GitHub Pages build ready in dist/ · '+results.outputFiles.length+' ESM files')
