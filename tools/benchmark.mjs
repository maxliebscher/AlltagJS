import {mkdir, writeFile} from 'node:fs/promises'
import assert from 'node:assert/strict'
import {chromium} from 'playwright'
import {serve} from './server.mjs'

if(typeof globalThis.gc!=='function')throw Error('Run with --expose-gc (npm run benchmark already does this)')
const outDir='test-results'
const levels=process.argv.length>2?process.argv.slice(2):['near','mid','far']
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

  const report=await page.evaluate(async lod=>{
    const T=await import('three')
    const {kinds,planObject,buildObject,prepareObject,createMaterials}=await import('alltagjs')
    if(!Array.isArray(kinds)||kinds.length===0)throw Error('alltagjs returned no model kinds')
    if(typeof globalThis.gc!=='function')throw Error('Chrome page has no exposed V8 GC; retained-memory measurements would be invalid')
    if(!performance.memory||typeof performance.memory.usedJSHeapSize!=='number')throw Error('Chrome does not expose precise usedJSHeapSize')
    const counts=[1,100,1000]
    const hero=kinds.indexOf('wheelbarrow')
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

    // Warm every family, then mix kinds round-robin. The 1,000-object case is
    // deliberately prepared and instanced so its peak geometry memory stays
    // bounded by one prototype per kind instead of a thousand full rebuilds.
    for(const kind of kinds){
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
      for(let index=0;index<count;index++)indicesByKind.get(kinds[(index+hero)%kinds.length]).push(index)
      if(mode==='buildObject'){
        for(let index=0;index<count;index++){
          const kind=kinds[(index+hero)%kinds.length]
          const model=buildObject(planObject(kind,{seed:1981+index}),{lod,materials})
          setLocation(model.group,index,count)
          models.add(model.group)
          owned.push(model)
        }
      }else{
        for(const kind of kinds){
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
      rows.push({
        kind:'mixed',mode,count,kindCounts,lod,repetitions:1,setupMs:Number(setupMs.toFixed(3)),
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
      lod,counts,kinds:[...kinds],materialsBaseHeapBytes,
      benchmarkNotes:['Counts are total mixed objects distributed round-robin across kinds.','The 1,000-object run uses one prepared prototype per active kind and instanced copies to bound memory.'],
      memoryMetric:'performance.memory.usedJSHeapSize after explicit V8 GC; bufferBytes counts unique backing ArrayBuffers',
      rows
    }
  },level)

  assert.equal(report.released.rendererGeometries,report.baseline.rendererGeometries)
  assert.equal(report.released.rendererTextures,report.baseline.rendererTextures)
  for(const row of report.rows) assert.equal(row.rendererGeometriesAfterTeardown,report.baseline.rendererGeometries)
  const output={...report,launcherNodeHeapAfterBytes:process.memoryUsage().heapUsed}
  await writeFile(jsonPath,JSON.stringify(output,null,2)+'\n')
  assert.deepEqual(errors,[],'Browser reported a runtime or WebGL error')
  console.table(report.rows.map(({kind,mode,count,setupMs,drawCalls,triangles,bufferCount,bufferBytes,retainedHeapBytes})=>({kind,mode,count,setupMs,drawCalls,triangles,bufferCount,bufferBytes,retainedHeapBytes})))
  console.log('Saved '+jsonPath+'; browser GC was forced after every teardown.')
  await page.close()
  }
}finally{
  globalThis.gc?.()
  await browser?.close()
  await server.close()
}
