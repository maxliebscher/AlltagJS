// Lazy split: loadObject for a core kind reaches the shared renderer and the core
// emitters of that family only; a collection kind adds exactly its own emitter.
// loadFamily still returns the whole family. The static graphs of the lazy entry
// and the demo are scanned, then clean child processes record every module that
// Node actually loads, step by step.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { spawnSync } from 'node:child_process'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { kinds, familyOf, collectionOf } from '../src/plan.js'
import { families } from '../src/catalog.js'
import loaders from '../src/generated/lazy.js'

const root=fileURLToPath(new URL('..',import.meta.url))
const src=pathToFileURL(join(root,'src')).href+'/'
const slugs=Object.keys(loaders)
const coreKind=family=>kinds.find(kind=>familyOf(kind)===family&&!collectionOf(kind))
const member=slug=>kinds.find(kind=>collectionOf(kind)===slug)
// Paths are relative to src. Supplemental geometry is a collection emitter, its
// parts or a static registry of them; plan modules are tiny and always loaded.
const supplemental=file=>/^collections\/[^/]+\.js$/.test(file)&&!file.endsWith('-plans.js')||
  /^generated\/(garden|market|street)\.js$/.test(file)
const owner=file=>file.match(/^collections\/(.+?)(?:-parts)?\.js$/)?.[1]
const entry=file=>/^(index|garden|market|street)\.js$/.test(file)
const coreModule=file=>/^(garden|market|street)\/core\.js$/.test(file)

// Same static import scan as tests/collections.test.js. Bare specifiers such as
// three are skipped; dynamic import() targets are not followed.
async function staticGraph(start) {
  const seen=new Set([start]),queue=[start]
  while (queue.length) {
    const file=queue.shift()
    const code=(await readFile(file,'utf8')).replace(/\/\*[\s\S]*?\*\//g,' ').replace(/(^|[^:\\'"`])\/\/[^\n]*/g,'$1')
    for (const [,,spec] of code.matchAll(/(?:^|[\n;}])[ \t]*(?:import|export)\b\s*(?:[\w$*{}\s,]*?\bfrom\s*)?(['"])([^'"\s]+)\1/g)) {
      if (!spec.startsWith('.')) continue
      const target=resolve(dirname(file),spec)
      if (!seen.has(target)) {seen.add(target);queue.push(target)}
    }
  }
  return [...seen].map(file=>relative(root,file).replaceAll('\\','/'))
}

test('the lazy entry, its builder cache and the demo import no geometry module statically',async()=>{
  for (const start of ['src/lazy.js','src/lazy-builders.js','demo/studio.js']) {
    const files=(await staticGraph(join(root,start))).filter(f=>f.startsWith('src/')).map(f=>f.slice(4))
    assert.deepEqual(files.filter(supplemental),[],start)
    assert.deepEqual(files.filter(entry),[],start)
    assert.deepEqual(files.filter(coreModule),[],start)
    if (start.startsWith('src/')) assert.ok(!files.includes('render.js')&&!files.includes('geometry.js'),start)
  }
})

// Runs steps of [call, kind] in a fresh Node process and reports the src files
// each step added. Returns null where module.registerHooks is unavailable.
function trace(steps) {
  const probe=[
    "import * as module from 'node:module'",
    "if (typeof module.registerHooks!=='function') {console.log('null');process.exit(0)}",
    'const loaded=new Set()',
    'module.registerHooks({load(url,context,next) {loaded.add(url);return next(url,context)}})',
    'const src='+JSON.stringify(src),
    'const files=()=>[...loaded].filter(u=>u.startsWith(src)).map(u=>u.slice(src.length))',
    "const {planObject}=await import(src+'plan.js')",
    "const lazy=await import(src+'lazy.js')",
    'const report={start:files(),steps:[]}',
    'for (const [call,kind] of '+JSON.stringify(steps)+') {',
    '  const before=new Set(files())',
    '  let built=0',
    "  if (call==='object') {",
    "    const model=await lazy.loadObject(planObject(kind),{lod:'far'})",
    '    built=model.stats.triangles',
    '    model.dispose()',
    "  } else built=typeof (await lazy.loadFamily(kind)).buildObject==='function'?1:0",
    '  report.steps.push({call,kind,built,added:files().filter(f=>!before.has(f))})',
    '}',
    'console.log(JSON.stringify(report))'].join('\n')
  const run=spawnSync(process.execPath,['--input-type=module','-e',probe],{cwd:root,encoding:'utf8'})
  assert.equal(run.status,0,run.stderr)
  return JSON.parse(run.stdout.trim().split('\n').at(-1))
}
const unsupported='module.registerHooks needs Node 22.15 or later; static scan passed'

function coreStep(step,family) {
  const where=step.call+' '+step.kind
  assert.ok(step.built>0,where)
  assert.deepEqual(step.added.filter(coreModule),[family+'/core.js'],where)
  assert.deepEqual(step.added.filter(supplemental),[],where)
  assert.deepEqual(step.added.filter(entry),[],where)
}
function collectionStep(step,slug) {
  const where=step.call+' '+step.kind
  assert.ok(step.built>0,where)
  assert.ok(step.added.includes('collections/'+slug+'.js'),where+' adds '+step.added)
  assert.deepEqual(step.added.filter(supplemental).filter(f=>owner(f)!==slug),[],where)
  assert.deepEqual(step.added.filter(coreModule),[],where)
  assert.deepEqual(step.added.filter(entry),[],where)
}

test('loadObject loads one core family or exactly one collection, loadFamily the whole family',t=>{
  const steps=[...families.map(f=>['object',coreKind(f)]),['object',coreKind(families[0])],
    ...slugs.map(slug=>['object',member(slug)])]
  if (slugs.length) steps.push(['family',member(slugs[0])])
  const report=trace(steps)
  if (!report) return t.skip(unsupported)
  // Importing the planner and the lazy entry loads no renderer or emitter at all.
  assert.deepEqual(report.start.filter(f=>supplemental(f)||entry(f)||coreModule(f)||f==='render.js'),[])
  const done=report.steps
  families.forEach((family,i)=>coreStep(done[i],family))
  // The second core build of a family reuses the cached builder.
  assert.deepEqual(done[families.length].added,[])
  // Nothing supplemental arrives before the first collection is asked for.
  assert.deepEqual(done.slice(0,families.length+1).flatMap(s=>s.added).filter(supplemental),[])
  slugs.forEach((slug,i)=>collectionStep(done[families.length+1+i],slug))
  if (slugs.length) {
    const family=familyOf(member(slugs[0])),last=done.at(-1)
    assert.equal(last.built,1)
    assert.ok(last.added.includes(family+'.js')&&last.added.includes('generated/'+family+'.js'),'loadFamily adds '+last.added)
  }
})

test('a collection loaded first brings no core emitters, a later core kind no collections',t=>{
  if (!slugs.length) return t.skip('no collections registered')
  const slug=slugs.at(-1),family=familyOf(member(slug))
  const report=trace([['object',member(slug)],['object',coreKind(family)]])
  if (!report) return t.skip(unsupported)
  const [first,second]=report.steps
  collectionStep(first,slug)
  assert.ok(first.added.includes('render.js'))
  coreStep(second,family)
  assert.ok(!second.added.includes('render.js'))
})
