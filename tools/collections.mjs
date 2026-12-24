// Generates the collection registries in src/generated from src/collections.
//
//   src/collections/<slug>-plans.js  export specs (entries of one family) and
//                                    pose(plan,state,api), Three-free
//   src/collections/<slug>.js        export emit(builder,plan) for that family
//   src/collections/<slug>-parts.js  optional helpers for the emitter
//
// node tools/collections.mjs          rewrites only the stale files in src/generated
// node tools/collections.mjs --check  writes nothing and exits with 1 when any is stale
// The output is a pure function of src/collections. A second run changes nothing.
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { catalogue, checkCollection, checkSlug, families } from '../src/catalog.js'

const root=resolve(dirname(fileURLToPath(import.meta.url)),'..')
const src=join(root,'src'),home=join(src,'collections'),out=join(src,'generated')
const posix=path=>path.split(sep).join('/')
const order=(a,b)=>a<b?-1:a>b?1:0
const fail=message=>{throw new Error(message)}
const missing=e=>e.code==='ENOENT'?null:Promise.reject(e)

async function scan() {
  const entries=await readdir(home,{withFileTypes:true}).catch(missing)??[]
  const names=entries.filter(e=>!e.name.startsWith('.')).map(e=>e.isFile()?e.name:
    fail('src/collections/'+e.name+' is not a file. Keep collection modules flat.')).sort(order)
  const slugs=names.filter(name=>name.endsWith('-plans.js')).map(name=>checkSlug(name.slice(0,-9))).sort(order)
  const owned=new Set(slugs.flatMap(slug=>[slug+'-plans.js',slug+'.js',slug+'-parts.js']))
  for (const slug of slugs) if (!names.includes(slug+'.js')) fail('src/collections/'+slug+'.js is missing. Each collection needs an emitter.')
  for (const name of names) if (!owned.has(name)) fail('src/collections/'+name+' is not <slug>-plans.js, <slug>.js or <slug>-parts.js of a collection.')
  return slugs
}

// Static import graph with comments removed. Declarations begin a statement.
const sources=new Map()
async function parse(file) {
  if (!sources.has(file)) {
    const code=(await readFile(file,'utf8')).replace(/\/\*[\s\S]*?\*\//g,' ').replace(/(^|[^:\\'"`])\/\/[^\n]*/g,'$1')
    const imports=Array.from(code.matchAll(/(?:^|[\n;}])[ \t]*(?:import|export)\b\s*(?:[\w$*{}\s,]*?\bfrom\s*)?(['"])([^'"\s]+)\1/g),m=>m[2])
    sources.set(file,{code,imports,dynamic:/(?:^|[^\w$.])import\s*\(/.test(code)})
  }
  return sources.get(file)
}
// Entry modules that reach src/generated. lazy-builders.js holds the dynamic
// collection loaders behind lazy.js, so it closes the same cycle.
const fronts=['index.js','lazy.js','lazy-builders.js','garden.js','market.js','street.js']
const emitter=/(?:^|[\n;}])[ \t]*export\s*(?:function\s+emit\s*\(|(?:const|let|var)\s+emit\b|\{[^}]*\bemit\b[^}]*\})/

// Plan modules stay static, Three-free and browser-free. Emitters may add three.
// Neither may reach another collection or close a cycle through src/generated,
// so any subset of collections can be combined.
async function audit(slug,name,plan) {
  const own=[slug+'-plans.js',slug+'.js',slug+'-parts.js']
  const start=join(home,name),parent=new Map([[start,null]]),queue=[start]
  const trail=file=>{
    const list=[]
    for (let f=file;f;f=parent.get(f)) list.unshift(posix(relative(root,f)))
    return list.join(' → ')
  }
  while (queue.length) {
    const file=queue.shift()
    const {imports,dynamic}=await parse(file).catch(()=>fail(trail(file)+' cannot be read.'))
    if (plan&&dynamic) fail(trail(file)+' uses import(). Plan modules load statically.')
    for (const spec of imports) {
      if (!spec.startsWith('.')) {
        if (!plan&&(spec==='three'||spec.startsWith('three/'))) continue
        fail(trail(file)+' imports '+spec+'. '+(plan?'Plan modules must stay Three-free and browser-free.':'Emitters may only import three and src modules.'))
      }
      const target=resolve(dirname(file),spec),rel=posix(relative(src,target))
      if (rel.startsWith('..')||isAbsolute(rel)||!rel.endsWith('.js')) fail(trail(file)+' imports '+spec+'. Use a module inside src with a .js extension.')
      if (parent.has(target)) continue
      parent.set(target,file)
      const inside=rel.startsWith('collections/')
      if (rel.startsWith('generated/')&&(plan||rel!=='generated/plans.js')||!plan&&fronts.includes(rel)) {
        fail(trail(target)+' closes an import cycle. Collections must not import index.js, lazy.js, lazy-builders.js or a family entry, and plan modules must not reach plan.js.')
      }
      if (inside&&!own.includes(rel.slice(12))) fail(trail(target)+' reaches another collection. Each collection must work alone.')
      if (plan||inside) queue.push(target)
    }
  }
}

async function collect() {
  const owner=new Map(Object.keys(catalogue).map(kind=>[kind.toLowerCase(),'core kind '+kind]))
  const taken={...catalogue},found=[]
  for (const slug of await scan()) {
    await audit(slug,slug+'-plans.js',true)
    await audit(slug,slug+'.js',false)
    if (!emitter.test((await parse(join(home,slug+'.js'))).code)) fail('src/collections/'+slug+'.js must export emit(builder,plan).')
    const entry=await import(pathToFileURL(join(home,slug+'-plans.js')).href)
      .catch(e=>fail('src/collections/'+slug+'-plans.js does not load: '+e.message))
    for (const kind of Object.keys(Object(entry.specs))) {
      const other=owner.get(kind.toLowerCase())
      if (other) fail(slug+'/'+kind+' duplicates '+other+'.')
    }
    const kinds=checkCollection(slug,entry,taken)
    for (const kind of kinds) {
      taken[kind]=entry.specs[kind]
      owner.set(kind.toLowerCase(),slug+'/'+kind)
    }
    found.push({slug,family:entry.specs[kinds[0]].family,specs:entry.specs,kinds})
  }
  return found
}

// One line per collection under a stable identifier keeps diffs and merges small.
const banner='// Generated by tools/collections.mjs from src/collections. Do not edit.\n'
const local=slug=>'c_'+slug.replaceAll('-','_')
const table=rows=>'export default {'+rows.map(row=>'\n  '+row+',').join('')+(rows.length?'\n':'')+'}\n'
const imports=(list,suffix)=>list.map(c=>'import * as '+local(c.slug)+" from '../collections/"+c.slug+suffix+"'\n").join('')
const keyed=list=>list.map(c=>"'"+c.slug+"':"+local(c.slug))
const shape=(object,type)=>'{'+Object.entries(object).map(([key,value])=>key+': '+type(value)).join(', ')+'}'
const measure=value=>Array.isArray(value)?'['+value.map(()=>'number').join(', ')+']':'number'

function render(found) {
  const tuples=found.flatMap(({specs,kinds})=>kinds.map(kind=>{
    const {family,state={},measures={}}=specs[kind]
    return '  '+kind+": ['"+family+"', "+shape(state,()=>'number')+', '+shape(Object.fromEntries(Object.entries(measures).filter(([key])=>key!=='panels')),measure)+']\n'
  }))
  const files=new Map([
    ['plans.js',banner+'// Three-free plan modules by collection slug, read by src/plan.js.\n'+
      imports(found,'-plans.js')+table(keyed(found))],
    ['plans.d.ts',banner+'// Catalogue tuples [family, controls, measures], merged into Specs by src/plan.d.ts.\n'+
      'export interface CollectionSpecs {'+(tuples.length?'\n'+tuples.join(''):'')+'}\n'+
      'declare const collections: Readonly<Record<string, {readonly specs: object, readonly pose: Function}>>\n'+
      'export default collections\n']])
  for (const family of families) {
    const list=found.filter(c=>c.family===family)
    files.set(family+'.js',banner+'// Static '+family+' emitters by collection slug, read by src/'+family+'.js.\n'+
      imports(list,'.js')+table(keyed(list)))
  }
  files.set('lazy.js',banner+'// One literal dynamic import per collection emitter, read by src/lazy.js.\n'+
    table(found.map(c=>"'"+c.slug+"':()=>import('../collections/"+c.slug+".js')")))
  return files
}

const args=process.argv.slice(2)
if (args.some(arg=>arg!=='--check')) {
  console.error('usage: node tools/collections.mjs [--check]')
  process.exit(2)
}
const check=args.includes('--check')
// Line endings and the final newline never make a file stale.
const same=(old,text)=>old!==null&&old.replace(/\r\n/g,'\n').trimEnd()===text.trimEnd()
try {
  const found=await collect(),files=render(found),stale=[]
  for (const [name,text] of files) {
    if (!same(await readFile(join(out,name),'utf8').catch(missing),text)) stale.push(name)
  }
  const paths=stale.map(name=>'src/generated/'+name).join(', ')
  const summary=found.length+' collection(s) with '+found.reduce((n,c)=>n+c.kinds.length,0)+
    ' kind(s) after the '+Object.keys(catalogue).length+' core kinds'
  if (check) {
    if (stale.length) {
      console.error('collections: stale '+paths+'. Run npm run collections.')
      process.exitCode=1
    } else console.log('collections: up to date · '+summary)
  } else {
    await mkdir(out,{recursive:true})
    for (const name of stale) await writeFile(join(out,name),files.get(name))
    console.log('collections: '+(stale.length?'wrote '+paths:'up to date')+' · '+summary)
  }
} catch (e) {
  console.error('collections: '+(e?.message??e))
  process.exitCode=1
}
