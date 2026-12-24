// Collection contract: discovery, registry currency, strict entries, Three-free
// planning and identical lazy and static loading. Geometry quality, LOD and JSON
// round trips for every kind stay in render.test.js and plan.test.js.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'
import { spawnSync } from 'node:child_process'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { kinds, familyOf, collectionOf, planObject, describeObject, availableKinds } from 'alltagjs/plan'
import { catalogue as core, checkCollection, checkSlug, families } from '../src/catalog.js'
import registry from '../src/generated/plans.js'
import loaders from '../src/generated/lazy.js'
import { compose, hinge, point, dir, X, Y, O } from '../src/math.js'

const root=fileURLToPath(new URL('..',import.meta.url))
const slugs=Object.keys(registry)
const members=slug=>Object.keys(registry[slug].specs)
const lists=['anchors','contacts','surfaces','collision','spaces']
const close=(a,b,eps=1e-9)=>a.forEach((v,i)=>assert.ok(Math.abs(v-b[i])<eps,a+' vs '+b))

test('collections are discovered from src/collections and appended after the core kinds',async()=>{
  const files=await readdir(join(root,'src','collections')).catch(e=>e.code==='ENOENT'?[]:Promise.reject(e))
  assert.deepEqual(slugs,files.filter(name=>name.endsWith('-plans.js')).map(name=>name.slice(0,-9)).sort())
  assert.deepEqual(Object.keys(loaders),slugs)
  assert.ok(Object.isFrozen(kinds))
  assert.deepEqual([...kinds],[...Object.keys(core),...slugs.flatMap(members)])
  const taken={...core}
  for (const kind of Object.keys(core)) assert.equal(collectionOf(kind),undefined,kind)
  for (const slug of slugs) {
    assert.equal(checkSlug(slug),slug)
    assert.deepEqual(checkCollection(slug,registry[slug],taken),members(slug))
    for (const kind of members(slug)) {
      taken[kind]=registry[slug].specs[kind]
      assert.equal(collectionOf(kind),slug)
      assert.equal(familyOf(kind),registry[slug].specs[kind].family)
    }
  }
  for (const name of ['constructor','toString','__proto__','hasOwnProperty']) {
    assert.equal(collectionOf(name),undefined)
    assert.equal(familyOf(name),undefined)
  }
  assert.deepEqual(availableKinds(),[...kinds])
})

test('generated registries match src/collections',()=>{
  const run=spawnSync(process.execPath,[join(root,'tools','collections.mjs'),'--check'],{cwd:root,encoding:'utf8'})
  assert.equal(run.status,0,run.stderr||run.stdout)
})

// Same import scan as tools/collections.mjs, applied to the whole planner graph.
async function importGraph(entry) {
  const seen=new Set([entry]),queue=[entry],bare=[],dynamic=[]
  while (queue.length) {
    const file=queue.shift(),at=relative(root,file).replaceAll('\\','/')
    const code=(await readFile(file,'utf8')).replace(/\/\*[\s\S]*?\*\//g,' ').replace(/(^|[^:\\'"`])\/\/[^\n]*/g,'$1')
    if (/(?:^|[^\w$.])import\s*\(/.test(code)) dynamic.push(at)
    for (const [,,spec] of code.matchAll(/(?:^|[\n;}])[ \t]*(?:import|export)\b\s*(?:[\w$*{}\s,]*?\bfrom\s*)?(['"])([^'"\s]+)\1/g)) {
      if (!spec.startsWith('.')) {bare.push(at+' imports '+spec);continue}
      const target=resolve(dirname(file),spec)
      if (!seen.has(target)) {seen.add(target);queue.push(target)}
    }
  }
  return {files:seen.size,bare,dynamic}
}
test('the planner and all collection plans import without Three, a renderer or a browser',async t=>{
  const entry=join(root,'src','plan.js'),graph=await importGraph(entry)
  assert.deepEqual(graph.bare,[])
  assert.deepEqual(graph.dynamic,[])
  assert.ok(graph.files>=slugs.length+3)
  // Runtime proof in a clean process: any resolution of three fails the import.
  const probe=[
    "import * as module from 'node:module'",
    "if (typeof module.registerHooks!=='function') {console.log('unsupported');process.exit(0)}",
    "module.registerHooks({resolve(specifier,context,next) {",
    "  if (/^three(\\/|$)/.test(specifier)) throw new Error('planner resolved '+specifier)",
    "  return next(specifier,context)}})",
    'const plan=await import('+JSON.stringify(pathToFileURL(entry).href)+')',
    'console.log(plan.kinds.length)'].join('\n')
  const run=spawnSync(process.execPath,['--input-type=module','-e',probe],{cwd:root,encoding:'utf8'})
  assert.equal(run.status,0,run.stderr)
  if (run.stdout.trim()==='unsupported') return t.skip('module.registerHooks needs Node 22.15 or later; static scan passed')
  assert.equal(Number(run.stdout.trim()),kinds.length)
})

test('malformed collections are rejected before they can register',()=>{
  const pose=()=>{}
  const entry={family:'garden',size:[.21,.034,.062],state:{open:0},measures:{gap:.004,tip:[0,.01,.1]}}
  assert.deepEqual(checkCollection('test-kit',{specs:{testTrowel:entry},pose},core),['testTrowel'])
  const reject=(slug,specs,pattern,hook=pose)=>assert.throws(()=>checkCollection(slug,{specs,pose:hook},core),pattern,slug+' '+JSON.stringify(specs))
  for (const slug of ['Kit','kit-plans','kit-parts','kit--a','-kit','kit-','a'.repeat(41),'constructor',7]) reject(slug,{testTrowel:entry},/slug/)
  reject('kit',[],/export specs/)
  reject('kit',{testTrowel:entry},/export specs/,null)
  reject('kit',{},/family/)
  reject('kit',{testTrowel:{...entry,family:'kitchen'}},/family/)
  reject('kit',{testTrowel:entry,testCup:{...entry,family:'market'}},/family garden/)
  reject('kit',{wateringcan:entry},/duplicate/)
  reject('kit',{testCup:entry,testcup:entry},/duplicate/)
  for (const kind of ['9lives','has-dash','toString','T']) reject('kit',{[kind]:entry},/invalid kind/)
  reject('kit',{testTrowel:{...entry,tool:true}},/unsupported field tool/)
  for (const size of [[.1,.2],[.1,0,.1],[.1,NaN,.1],['.1',.2,.3],[.1,.2,Infinity]]) reject('kit',{testTrowel:{...entry,size}},/size/)
  reject('kit',{testTrowel:{...entry,state:[]}},/plain/)
  for (const key of ['up','distance','bottles','steer']) reject('kit',{testTrowel:{...entry,state:{[key]:0}}},/reserved/)
  for (const v of [2,-.1,-0,NaN,'0']) reject('kit',{testTrowel:{...entry,state:{open:v}}},/default/)
  reject('kit',{testTrowel:{...entry,state:{Open:0}}},/control name/)
  const panel={id:'face',at:[0,.1,.02],width:.2,height:.1}
  assert.deepEqual(checkCollection('test-kit',{specs:{testTrowel:{...entry,measures:{panels:[panel]}}},pose},core),['testTrowel'])
  for (const v of [[],{},[{...panel,id:''}],[{...panel,at:[0,1]}],[{...panel,width:0}],[{...panel,height:NaN}]]) reject('kit',{testTrowel:{...entry,measures:{panels:v}}},/panels/)
  for (const v of [[1,2,3,4],[1],'1',[1,-0],-0,[1,NaN]]) reject('kit',{testTrowel:{...entry,measures:{m:v}}},/measure m/)
})

test('collection kinds plan strictly and pose consistently in any host frame',()=>{
  const frame=compose(hinge(Y,.83,O,[3.2,-.4,1.7]),hinge(X,.11))
  for (const slug of slugs) for (const kind of members(slug)) {
    const spec=registry[slug].specs[kind],controls=Object.keys(spec.state??{})
    const plan=planObject(kind,{seed:1993})
    assert.equal(plan.family,spec.family)
    assert.deepEqual(plan.size,spec.size)
    assert.deepEqual(plan.measures,spec.measures??{})
    assert.deepEqual(Object.keys(plan.state).sort(),[...controls,'up'].sort(),kind)
    assert.throws(()=>planObject(kind,{state:{unknownControl:1}}),/control/)
    assert.throws(()=>describeObject({...plan,family:families.find(f=>f!==spec.family)}),/Unknown object plan/)
    for (const key of controls) for (const v of [-.01,1.01,NaN]) assert.throws(()=>planObject(kind,{state:{[key]:v}}),RangeError,kind+'.'+key+'='+v)
    const rest=describeObject(plan),rigs=Object.keys(rest.rigs).sort()
    for (const name of lists) {
      const ids=rest[name].map(q=>q.id)
      assert.equal(new Set(ids).size,ids.length,kind+' repeats an id in '+name)
      for (const q of rest[name]) assert.ok(rest.rigs[q.rig],kind+' / '+q.id+' uses missing rig '+q.rig)
    }
    for (const c of rest.contacts) if (c.active&&c.role==='ground') assert.ok(Math.abs(c.position[1])<.003,kind+' / '+c.id+' floats at rest')
    // Host frames move every query rigidly and leave local results unchanged.
    const placed=describeObject(plan,{},frame)
    for (const name of lists) rest[name].forEach((q,i)=>{
      close(placed[name][i].position,point(frame,q.position))
      close(placed[name][i].direction,dir(frame,q.direction))
    })
    // Hinges keep the same set of rigs through every control, as the renderer binds them once.
    for (const key of controls) for (const t of [0,.5,1]) {
      const pose=describeObject(plan,{[key]:t})
      assert.equal(pose.state[key],t)
      assert.deepEqual(Object.keys(pose.rigs).sort(),rigs,kind+'.'+key+'='+t)
    }
  }
})

test('every collection loads lazily, by family and statically with identical output',async()=>{
  const {Box3}=await import('three')
  const {buildObject,createMaterials}=await import('alltagjs')
  const {loadObject}=await import('alltagjs/lazy')
  const {builders}=await import('../src/render.js')
  const byFamily={},statics={}
  for (const family of families) {
    byFamily[family]=await import('alltagjs/'+family)
    statics[family]=(await import('../src/generated/'+family+'.js')).default
    assert.deepEqual(Object.keys(statics[family]),slugs.filter(slug=>registry[slug].specs[members(slug)[0]].family===family))
  }
  const materials=createMaterials({size:0})
  const signature=model=>({parts:model.parts,anchors:model.anchors,
    meshes:model.group.children.map(m=>[m.name,m.geometry.index.array,m.geometry.attributes.position.array])})
  try {
    for (const slug of slugs) {
      const family=registry[slug].specs[members(slug)[0]].family
      const {emit}=await loaders[slug]()
      assert.equal(typeof emit,'function')
      assert.equal(statics[family][slug].emit,emit,slug+': static and lazy emitters must be one module')
      const direct=builders(emit).buildObject
      for (const kind of members(slug)) {
        const plan=planObject(kind,{seed:1993}),options={lod:'mid',materials}
        const lazy=await loadObject(plan,options)
        const models=[byFamily[family].buildObject(plan,options),buildObject(plan,options),direct(plan,options)]
        try {
          assert.equal(lazy.plan,plan)
          const expected=signature(lazy)
          for (const model of models) assert.deepEqual(signature(model),expected,kind)
          for (const mesh of lazy.group.children) {
            assert.match(mesh.name,/^[A-Za-z][\w.-]*\/[\w.-]+$/,kind)
            assert.ok(lazy.pose.rigs[mesh.userData.rig],kind+' / '+mesh.name)
          }
          for (const other of families) if (other!==family) assert.throws(()=>byFamily[other].buildObject(plan,options),/Expected a/)
          // The nominal size describes the actual model at rest.
          const box=new Box3()
          for (const mesh of lazy.group.children) if (mesh.visible) box.expandByObject(mesh,true)
          const extent=box.max.clone().sub(box.min).toArray()
          extent.forEach((v,i)=>assert.ok(Math.abs(v-plan.size[i])<=Math.max(.01,.1*plan.size[i]),
            kind+' size '+plan.size+' but the model measures '+extent.map(e=>e.toFixed(3))))
          assert.throws(()=>lazy.setState({unknownControl:1}),/control/)
        } finally {
          for (const model of [lazy,...models]) model.dispose()
        }
        lazy.dispose()
        assert.equal(lazy.group.children.length,0)
        assert.throws(()=>lazy.setState({}),/disposed/)
      }
    }
  } finally {
    materials.dispose()
  }
})
