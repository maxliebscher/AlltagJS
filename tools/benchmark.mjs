import {mkdir, writeFile} from 'node:fs/promises'
import assert from 'node:assert/strict'
import {chromium} from 'playwright'
import {serve} from './server.mjs'

// node --expose-gc tools/benchmark.mjs [near|mid|far ...] [--extra=<n>] [--rotation=<n>]
// Every core kind is measured on every run. Collection kinds join as an explicit,
// bounded round-robin sample: --extra of them (default 24, capped so that every
// tested kind appears in the 100- and 1,000-object scenarios), interleaved across
// collections. --rotation=<n> moves that window so successive runs cover the rest.
// kindCounts lists every catalogue kind. coverage names the tested and untested kinds.
if(typeof globalThis.gc!=='function')throw Error('Run with --expose-gc (npm run benchmark already does this)')
const outDir='test-results'
const args=process.argv.slice(2)
const sampling={extra:24,rotation:0}
for (const arg of args.filter(arg=>arg.startsWith('--'))) {
  const [,key,value]=arg.match(/^--(extra|rotation)=(\d{1,6})$/)??[]
  assert.ok(key,'Unknown option '+arg+'. Use --extra=<n> and --rotation=<n>.')
  sampling[key]=Number(value)
}
const named=args.filter(arg=>!arg.startsWith('--'))
const levels=named.length?named:['near','mid','far']
for (const lod of levels) assert.ok(['near','mid','far'].includes(lod),'Unknown LOD')
const server=await serve()
let browser

try{
  await mkdir(outDir,{recursive:true})
  browser=await chromium.launch({channel:'chrome',args:['--enable-gpu','--enable-precise-memory-info','--js-flags=--expose-gc']})
  for (const level of levels) {
  const jsonPath=outDir+'/benchmark-'+level+'.json'
  const page=await browser.newPage({viewport:{width:960,height:720}})
  const errors=[]
  page.on('pageerror',error=>errors.push(error.message))
  page.on('console',message=>{if(message.type()==='error')errors.push(message.text())})
  await page.goto(server.url+'example.html?blank=1')
  globalThis.gc()

  const report=await page.evaluate(async([lod,sampling])=>{
    const T=await import('three')
    const {kinds,collectionOf,planObject,buildObject,prepareObject,createMaterials}=await import('alltagjs')
    if(!Array.isArray(kinds)||kinds.length===0)throw Error('alltagjs returned no model kinds')
    if(typeof globalThis.gc!=='function')throw Error('Chrome page has no exposed V8 GC; retained-memory measurements would be invalid')
    if(!performance.memory||typeof performance.memory.usedJSHeapSize!=='number')throw Error('Chrome does not expose precise usedJSHeapSize')
    const counts=[1,100,1000]
    // Tested kinds: all core kinds plus a bounded, interleaved window of
    // collection kinds. With no collections this is exactly the catalogue.
    const bySlug=new Map()
    for(const kind of kinds){
      const slug=collectionOf(kind)
      if(slug)bySlug.set(slug,[...bySlug.get(slug)??[],kind])
    }
    const pool=[],longest=Math.max(0,...[...bySlug.values()].map(list=>list.length))
    for(let i=0;i<longest;i++)for(const list of bySlug.values())if(i<list.length)pool.push(list[i])
    const coreKinds=kinds.filter(kind=>!collectionOf(kind))
    const budget=Math.min(pool.length,sampling.extra,Math.max(0,counts[1]-coreKinds.length))
    const offset=budget?(sampling.rotation*budget)%pool.length:0
    const chosen=new Set(Array.from({length:budget},(_,i)=>pool[(offset+i)%pool.length]))
    const tested=kinds.filter(kind=>!collectionOf(kind)||chosen.has(kind))
    const coverage={
      catalogueKinds:kinds.length,coreKinds:coreKinds.length,collectionKinds:pool.length,
      testedKinds:tested.length,testedCollectionKinds:budget,
      rotation:sampling.rotation,rotationsForFullCoverage:budget?Math.ceil(pool.length/budget):pool.length?null:0,
      collections:Object.fromEntries([...bySlug].map(([slug,list])=>[slug,{kinds:list.length,tested:list.filter(kind=>chosen.has(kind))}])),
      untestedKinds:kinds.filter(kind=>!tested.includes(kind))
    }
    const hero=Math.max(0,tested.indexOf('wheelbarrow'))
    const width=192,height=144,aspect=width/height,spacing=4
    const renderer=new T.WebGLRenderer({antialias:false,alpha:false})
    if(!renderer.capabilities.isWebGL2)throw Error('Benchmark renderer is not WebGL2')
    renderer.setPixelRatio(1)
    renderer.setSize(width,height,false)
    const gl=renderer.getContext()
    const webgl2Version=gl.getParameter(gl.VERSION)
    const materials=createMaterials({size:lod==='near'?256:lod==='mid'?128:0})
    const scene=new T.Scene()
    scene.add(new T.HemisphereLight(0xffffff,0x64503b,2.2))
    const key=new T.DirectionalLight(0xffffff,2.3)
    key.position.set(-5,9,7)
    scene.add(key)
    const models=new T.Group()
    scene.add(models)
    const camera=new T.OrthographicCamera(-4,4,3,-3,.1,500)
    camera.up.set(0,0,-1)
    camera.position.set(0,180,0)
    camera.lookAt(0,0,0)

    async function collectGarbage(){
      for(let i=0;i<3;i++){
        globalThis.gc()
        await new Promise(resolve=>setTimeout(resolve,0))
      }
    }
    function heapBytes(){return performance.memory.usedJSHeapSize}
    function location(index,count){
      const columns=Math.ceil(Math.sqrt(count))
      const rows=Math.ceil(count/columns)
      const x=(index%columns-(columns-1)/2)*spacing
      const z=(Math.floor(index/columns)-(rows-1)/2)*spacing
      return [x,z]
    }
    function setLocation(group,index,count){
      const [x,z]=location(index,count)
      group.position.set(x,0,z)
      group.updateMatrix()
      group.traverse(object=>{if(object.isMesh||object.isLine||object.isPoints)object.frustumCulled=false})
    }
    function fitCamera(count){
      const columns=Math.ceil(Math.sqrt(count))
      const rows=Math.ceil(count/columns)
      const halfHeight=Math.max(rows*spacing,columns*spacing/aspect)*.58
      camera.left=-halfHeight*aspect
      camera.right=halfHeight*aspect
      camera.top=halfHeight
      camera.bottom=-halfHeight
      camera.updateProjectionMatrix()
    }
    function geometryBuffers(root){
      const geometries=new Set(),buffers=new Set()
      let meshes=0,attributeSlots=0,bufferBytes=0
      function record(attribute){
        if(!attribute)return
        const data=attribute.isInterleavedBufferAttribute?attribute.data:attribute
        if(!data?.array)return
        attributeSlots++
        const backing=data.array.buffer
        if(!buffers.has(backing)){
          buffers.add(backing)
          bufferBytes+=backing.byteLength
        }
      }
      root.traverse(object=>{
        if(object.isMesh||object.isLine||object.isPoints){
          meshes++
          const geometry=object.geometry
          if(!geometry)return
          geometries.add(geometry)
          for(const attribute of Object.values(geometry.attributes))record(attribute)
          record(geometry.index)
          for(const morphs of Object.values(geometry.morphAttributes))for(const attribute of morphs)record(attribute)
          if(object.isInstancedMesh){record(object.instanceMatrix);record(object.instanceColor)}
        }
      })
      return {meshes,geometryCount:geometries.size,bufferCount:buffers.size,attributeSlots,bufferBytes}
    }
    function renderStats(){
      const info=renderer.info
      return {drawCalls:info.render.calls,triangles:info.render.triangles,rendererGeometries:info.memory.geometries,rendererTextures:info.memory.textures}
    }
    async function finishFrame(){
      renderer.info.reset()
      renderer.render(scene,camera)
      return renderStats()
    }
    async function clearAndCollect(){
      models.clear()
      await finishFrame()
      await collectGarbage()
    }
    // Three.js lazily allocates renderer-owned resources on the first PBR
    // draw (including the DFG lookup texture). Measure that baseline with a
    // completely unrelated primitive before any AlltagJS resources are used.
    const probe=new T.Mesh(new T.BoxGeometry(),new T.MeshStandardMaterial())
    models.add(probe)
    await finishFrame()
    probe.geometry.dispose()
    probe.material.dispose()
    await clearAndCollect()
    const baseline=renderStats()
    const rows=[]
    let materialsBaseHeapBytes
    await collectGarbage()
    materialsBaseHeapBytes=heapBytes()

    // Warm each tested kind once, then mix them round-robin. The 1,000-object
    // case is deliberately prepared and instanced so its peak geometry memory
    // stays bounded by one prototype per kind instead of a thousand full rebuilds.
    for(const kind of tested){
      const model=buildObject(planObject(kind,{seed:1981}),{lod,materials})
      model.dispose()
      const prepared=prepareObject(planObject(kind,{seed:1981}),{lod,materials})
      const warm=prepared.instantiate([{id:'warmup-'+kind,matrix:new T.Matrix4()}])
      warm.dispose()
      prepared.dispose()
    }
    await clearAndCollect()

    const scenarios=[
      {count:1,mode:'buildObject'},
      {count:1,mode:'prepareObject'},
      {count:100,mode:'buildObject'},
      {count:100,mode:'prepareObject'},
      {count:1000,mode:'prepareObject'}
    ]
    for(const {count,mode} of scenarios){
      await clearAndCollect()
      const heapBeforeBytes=heapBytes()
      const started=performance.now()
      const owned=[]
      const preparedRows=[]
      const indicesByKind=new Map(kinds.map(kind=>[kind,[]]))
      for(let index=0;index<count;index++)indicesByKind.get(tested[(index+hero)%tested.length]).push(index)
      if(mode==='buildObject'){
        for(let index=0;index<count;index++){
          const kind=tested[(index+hero)%tested.length]
          const model=buildObject(planObject(kind,{seed:1981+index}),{lod,materials})
          setLocation(model.group,index,count)
          models.add(model.group)
          owned.push(model)
        }
      }else{
        for(const kind of tested){
          const indices=indicesByKind.get(kind)
          if(!indices.length)continue
          const prepared=prepareObject(planObject(kind,{seed:1981}),{lod,materials})
          const transforms=indices.map(index=>{
            const [x,z]=location(index,count)
            return {id:kind+'-'+index,matrix:new T.Matrix4().makeTranslation(x,0,z)}
          })
          const batch=prepared.instantiate(transforms)
          transforms.length=0
          batch.group.traverse(object=>{if(object.isMesh||object.isLine||object.isPoints)object.frustumCulled=false})
          models.add(batch.group)
          preparedRows.push({prepared,batch})
        }
      }
      const setupMs=performance.now()-started
      fitCamera(count)
      scene.updateMatrixWorld(true)
      const buffers=geometryBuffers(models)
      const heapAfterBuildBytes=heapBytes()
      const drawing=await finishFrame()
      const heapAfterRenderBytes=heapBytes()
      for(const model of owned)model.dispose()
      for(const row of preparedRows){row.batch.dispose();row.prepared.dispose()}
      owned.length=0
      preparedRows.length=0
      await clearAndCollect()
      const heapAfterTeardownBytes=heapBytes()
      const afterRenderer=renderStats()
      const kindCounts=Object.fromEntries(kinds.map(kind=>[kind,indicesByKind.get(kind).length]))
      const distinctKinds=tested.filter(kind=>kindCounts[kind]>0).length
      rows.push({
        kind:'mixed',mode,count,kindCounts,distinctKinds,lod,repetitions:1,setupMs:Number(setupMs.toFixed(3)),
        drawCalls:drawing.drawCalls,triangles:drawing.triangles,
        meshes:buffers.meshes,geometryCount:buffers.geometryCount,
        bufferCount:buffers.bufferCount,attributeSlots:buffers.attributeSlots,bufferBytes:buffers.bufferBytes,
        heapBeforeBytes,heapAfterBuildBytes,heapAfterRenderBytes,heapAfterTeardownBytes,
        retainedHeapBytes:heapAfterTeardownBytes-heapBeforeBytes,
        rendererGeometriesAfterTeardown:afterRenderer.rendererGeometries,
        rendererTexturesAfterTeardown:afterRenderer.rendererTextures
      })
    }
    materials.dispose()
    await clearAndCollect()
    const released=renderStats()
    renderer.dispose()
    return {
      browser:navigator.userAgent,
      webgl2Version,baseline,released,
      lod,counts,kinds:[...kinds],testedKinds:tested,coverage,materialsBaseHeapBytes,
      benchmarkNotes:[
        'Counts are total mixed objects distributed round-robin across testedKinds, starting at wheelbarrow.',
        'The 1,000-object run uses one prepared prototype per active kind and instanced copies to bound memory.',
        'Warm-up builds and prepares each tested kind once. kinds and kindCounts cover the whole catalogue; coverage.untestedKinds were not measured in this run.',
        ...(pool.length?['testedKinds holds all '+coreKinds.length+' core kinds and '+budget+' of '+pool.length+' collection kinds (rotation '+sampling.rotation+'). Figures describe this mix, not the untested kinds.']:[])
      ],
      memoryMetric:'performance.memory.usedJSHeapSize after explicit V8 GC; bufferBytes counts unique backing ArrayBuffers',
      rows
    }
  },[level,sampling])

  assert.equal(report.released.rendererGeometries,report.baseline.rendererGeometries)
  assert.equal(report.released.rendererTextures,report.baseline.rendererTextures)
  for(const row of report.rows) {
    assert.equal(row.rendererGeometriesAfterTeardown,report.baseline.rendererGeometries)
    assert.equal(Object.values(row.kindCounts).reduce((a,b)=>a+b,0),row.count,'kindCounts must add up to the scenario count')
    assert.equal(row.distinctKinds,Math.min(row.count,report.testedKinds.length))
  }
  const output={...report,launcherNodeHeapAfterBytes:process.memoryUsage().heapUsed}
  await writeFile(jsonPath,JSON.stringify(output,null,2)+'\n')
  assert.deepEqual(errors,[],'Browser reported a runtime or WebGL error')
  console.table(report.rows.map(({kind,mode,count,distinctKinds,setupMs,drawCalls,triangles,bufferCount,bufferBytes,retainedHeapBytes})=>({kind,mode,count,distinctKinds,setupMs,drawCalls,triangles,bufferCount,bufferBytes,retainedHeapBytes})))
  const {coverage}=report
  console.log(level+': tested '+coverage.testedKinds+' of '+coverage.catalogueKinds+' kinds ('+coverage.coreKinds+' core, '+
    coverage.testedCollectionKinds+' of '+coverage.collectionKinds+' collection kinds, rotation '+coverage.rotation+
    (coverage.untestedKinds.length?', '+coverage.untestedKinds.length+' untested; '+(coverage.rotationsForFullCoverage?
      'rotations 0 to '+(coverage.rotationsForFullCoverage-1)+' cover all':'raise --extra to include them'):'')+')')
  console.log('Saved '+jsonPath+'; browser GC was forced after every teardown.')
  await page.close()
  }
}finally{
  globalThis.gc?.()
  await browser?.close()
  await server.close()
}
