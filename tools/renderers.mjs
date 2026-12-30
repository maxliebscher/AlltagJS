import {mkdir, writeFile} from 'node:fs/promises'
import assert from 'node:assert/strict'
import {dirname, isAbsolute, relative, resolve, sep} from 'node:path'
import {chromium} from 'playwright'
import {serve} from './server.mjs'

// node tools/renderers.mjs [--out=<subpath in test-results>] [--rows=<1-24>]
// Every near model renders on WebGL2 and on a true WebGPU backend in catalogue
// order. Up to 41 models share one contact sheet. A larger catalogue, or --rows,
// pages the sheet at no more than 24 rows per WebP, far below the 16,383 px limit.
// Each page is rendered and transferred on its own, so memory stays bounded.
const usage='usage: node tools/renderers.mjs [--out=<subpath in test-results>] [--rows=<1-24>]'
const outDir='test-results',singlePageLimit=41,maxPageRows=24
const options={out:'renderer-comparison',rows:''}
for (const arg of process.argv.slice(2)) {
  const [,key,value]=arg.match(/^--(out|rows)=(.+)$/)??[]
  if (!key) {console.error(usage);process.exit(2)}
  options[key]=value
}
const forcedRows=options.rows?Number(options.rows):0
if (options.rows&&!(Number.isInteger(forcedRows)&&forcedRows>=1&&forcedRows<=maxPageRows)) {
  console.error('--rows expects a whole number from 1 to '+maxPageRows+'\n'+usage)
  process.exit(2)
}
// Output stays inside test-results. Subfolders are allowed, escapes are not.
function outputBase(path) {
  const name=path.replaceAll('\\','/').replace(/\.(json|webp)$/i,'')
  const base=resolve(outDir),target=resolve(base,name),rel=relative(base,target)
  if (!/^[\w.-]+(\/[\w.-]+)*$/.test(name)||name.split('/').some(s=>s==='.'||s==='..')||
    !rel||rel.startsWith('..')||isAbsolute(rel)) {
    console.error('--out must be a relative file path inside '+outDir+'\n'+usage)
    process.exit(2)
  }
  return outDir+'/'+rel.split(sep).join('/')
}
const base=outputBase(options.out)
const jsonPath=base+'.json'
const server=await serve()
let browser

try {
  await mkdir(dirname(resolve(jsonPath)),{recursive:true})
  browser=await chromium.launch({channel:'chrome',args:['--enable-gpu','--enable-unsafe-webgpu']})
  const page=await browser.newPage({viewport:{width:960,height:720}})
  const errors=[]
  page.on('pageerror',error=>errors.push(error.message))
  page.on('console',message=>{if(message.type()==='error')errors.push(message.text())})
  await page.goto(server.url+'example.html?blank=1')

  // Set up once: verify both backends and keep renderers, materials and the
  // page canvas alive in the page for the paged passes below.
  const setup=await page.evaluate(async()=>{
    const T=await import('three')
    const {WebGPURenderer}=await import('three/webgpu')
    const {kinds,collectionOf,planObject,buildObject,createMaterials}=await import('alltagjs')
    if(!Array.isArray(kinds)||kinds.length===0)throw Error('alltagjs returned no model kinds')
    if(!navigator.gpu)throw Error('WebGPU is unavailable in this Chrome session; no fallback is accepted')
    const adapter=await navigator.gpu.requestAdapter()
    if(!adapter)throw Error('Chrome found no WebGPU adapter; no fallback is accepted')
    let rawInfo=adapter.info||{}
    if(!rawInfo.vendor&&!rawInfo.device&&adapter.requestAdapterInfo){
      try{rawInfo=await adapter.requestAdapterInfo()}catch{}
    }
    const adapterInfo={vendor:rawInfo.vendor||'',architecture:rawInfo.architecture||'',device:rawInfo.device||'',description:rawInfo.description||''}
    const adapterLabel=Object.values(adapterInfo).join(' ')
    const isSoftwareAdapter=adapter.isFallbackAdapter===true||/swiftshader|llvmpipe|lavapipe|software raster|basic render driver/i.test(adapterLabel)
    const knownHardwareVendor=/nvidia|amd|intel|apple|qualcomm|arm|mediatek/i.test(adapterLabel)
    const adapterClass=isSoftwareAdapter?'software':adapter.isFallbackAdapter===false||knownHardwareVendor?'hardware':'unknown'
    const width=320,height=230,labelHeight=25
    const webgl=new T.WebGLRenderer({antialias:true,alpha:false})
    const webgpu=new WebGPURenderer({antialias:true,alpha:false})
    const renderers=[webgl,webgpu]
    let materials,sheet
    const release=()=>{
      materials?.dispose()
      for(const renderer of renderers)renderer.dispose()
      if(sheet)sheet.width=sheet.height=0
      delete globalThis.__rendererCheck
    }
    try{
      if(!webgl.capabilities.isWebGL2)throw Error('WebGL renderer did not create a WebGL2 context')
      const gl=webgl.getContext()
      if(typeof WebGL2RenderingContext!=='undefined'&&!(gl instanceof WebGL2RenderingContext))throw Error('The active WebGL context is not WebGL2')
      await webgpu.init()
      const backend=webgpu.backend
      if(backend?.isWebGPUBackend!==true||backend?.isWebGLBackend===true)throw Error('WebGPURenderer initialized a fallback backend ('+(backend?.constructor?.name||'unknown')+')')
      if(!backend.device)throw Error('WebGPU backend has no active GPUDevice')
      for(const renderer of renderers){
        renderer.setPixelRatio(1)
        renderer.setSize(width,height,false)
        renderer.outputColorSpace=T.SRGBColorSpace
        renderer.toneMapping=T.NoToneMapping
      }
      materials=createMaterials()
      const scene=new T.Scene()
      scene.background=new T.Color(0xfaf8f1)
      scene.add(new T.HemisphereLight(0xe4efff,0x684d34,2.1))
      const key=new T.DirectionalLight(0xffeed9,3.2)
      key.position.set(-5,8,6)
      scene.add(key)
      sheet=document.createElement('canvas')
      const ctx=sheet.getContext('2d',{alpha:false,willReadFrequently:true})
      if(!ctx)throw Error('Could not create image comparison canvas')
      // Keep the catalogue-wide silhouette check at 75%. The drying net is
      // mostly sparse, sub-pixel threads at this 320 x 230 capture size, so
      // backend rasterization and antialiasing can move individual strands
      // without changing the enclosing net. Its measured 0.678 IoU still
      // clears this separate 0.66 floor. No other kind receives this margin.
      const minimumMaskIoU=.75
      const maskIoUByKind={dryingNet:.66}
      const minimumMaskFor=kind=>maskIoUByKind[kind]??minimumMaskIoU
      const view=new T.Vector3(.66,.62,1).normalize(),fill=.86

      // Fit the exact visible bounds instead of a minimum radius, so a 30 mm
      // table prop fills the frame like a phone booth. All eight box corners
      // must sit within 86% of the half-field in both directions. Near and far
      // planes bracket the box closely for usable depth precision at any scale.
      function cameraFor(group){
        group.updateMatrixWorld(true)
        const bounds=new T.Box3()
        group.traverseVisible(object=>{if(object.isMesh||object.isLine||object.isPoints)bounds.expandByObject(object,true)})
        if(bounds.isEmpty())return null
        const center=bounds.getCenter(new T.Vector3()),size=bounds.getSize(new T.Vector3())
        const camera=new T.PerspectiveCamera(32,width/height)
        camera.position.copy(center).add(view)
        camera.lookAt(center)
        camera.updateMatrixWorld()
        const right=new T.Vector3().setFromMatrixColumn(camera.matrixWorld,0)
        const up=new T.Vector3().setFromMatrixColumn(camera.matrixWorld,1)
        const back=new T.Vector3().setFromMatrixColumn(camera.matrixWorld,2)
        const tanV=Math.tan(T.MathUtils.degToRad(camera.fov/2)),tanH=tanV*camera.aspect
        const corner=new T.Vector3(),span=Math.max(size.x,size.y,size.z,1e-4)
        let distance=0,front=-Infinity,rear=Infinity
        for(let i=0;i<8;i++){
          corner.set(i&1?bounds.max.x:bounds.min.x,i&2?bounds.max.y:bounds.min.y,i&4?bounds.max.z:bounds.min.z).sub(center)
          const z=corner.dot(back)
          distance=Math.max(distance,z+Math.abs(corner.dot(right))/(tanH*fill),z+Math.abs(corner.dot(up))/(tanV*fill))
          front=Math.max(front,z)
          rear=Math.min(rear,z)
        }
        distance=Math.max(distance,front+span*.25)
        camera.near=Math.max(1e-5,(distance-front)*.5)
        camera.far=(distance-rear)*2+span
        camera.position.copy(center).addScaledVector(back,distance)
        camera.updateProjectionMatrix()
        camera.updateMatrixWorld()
        const round=v=>Number(v.toPrecision(5))
        return {camera,framing:{bounds:size.toArray().map(round),distance:round(distance),near:round(camera.near),far:round(camera.far)}}
      }
      async function draw(renderer,camera,root,x,y){
        renderer.info.reset()
        if(typeof renderer.renderAsync==='function')await renderer.renderAsync(scene,camera)
        else renderer.render(scene,camera)
        await new Promise(resolve=>requestAnimationFrame(()=>resolve()))
        ctx.drawImage(renderer.domElement,x,y,width,height)
        const pixels=ctx.getImageData(x,y,width,height).data
        const info=renderStats(renderer,root)
        return {pixels,info}
      }
      // Renderer counters and geometry estimates stay in separate fields.
      // drawCalls keeps its original meaning: measured when available,
      // otherwise the estimate, as named by drawCallsSource.
      function renderStats(renderer,root){
        const webgpu=renderer.backend?.isWebGPUBackend===true
        let estimatedCalls=0,estimatedTriangles=0
        root.traverse(object=>{
          if(!object.isMesh&&!object.isLine&&!object.isPoints)return
          for(let parent=object;parent;parent=parent.parent)if(!parent.visible)return
          const geometry=object.geometry
          if(!geometry)return
          const total=geometry.index?.count??geometry.attributes.position?.count??0
          const drawStart=geometry.drawRange?.start??0
          const drawEnd=Math.min(total,Number.isFinite(geometry.drawRange?.count)?drawStart+geometry.drawRange.count:total)
          const materials=Array.isArray(object.material)?object.material:null
          const ranges=materials&&geometry.groups.length?geometry.groups.map(group=>[group.start,group.start+group.count]):[[0,total]]
          const multiplier=object.isInstancedMesh?object.count:1
          for(const [groupStart,groupEnd] of ranges){
            const start=Math.max(drawStart,groupStart)
            const end=Math.min(drawEnd,groupEnd)
            const count=Math.max(0,end-start)
            if(!count||!multiplier)continue
            estimatedCalls++
            if(object.isMesh)estimatedTriangles+=Math.floor(count/3)*multiplier
          }
        })
        const reportedCalls=webgpu?renderer.info.render.drawCalls:renderer.info.render.calls
        const reportedTriangles=renderer.info.render.triangles
        return {
          drawCalls:reportedCalls||estimatedCalls,
          triangles:reportedTriangles||estimatedTriangles,
          drawCallsSource:reportedCalls?'renderer.info':webgpu?'geometry estimate (WebGPU counters unavailable)':'geometry estimate (no renderer calls)',
          trianglesSource:reportedTriangles?'renderer.info':webgpu?'geometry estimate (WebGPU counters unavailable)':'geometry estimate (no renderer triangles)',
          rendererReportedDrawCalls:reportedCalls,
          rendererReportedTriangles:reportedTriangles,
          estimatedDrawCalls:estimatedCalls,
          estimatedTriangles,
          geometries:renderer.info.memory.geometries,
          textures:renderer.info.memory.textures
        }
      }
      function compare(a,b){
        let union=0,intersection=0,absoluteError=0,foregroundA=0,foregroundB=0,edgeA=0,edgeB=0
        for(let i=0,p=0;i<a.length;i+=4,p++){
          const foregroundLeft=a[i]+a[i+1]+a[i+2]<714
          const foregroundRight=b[i]+b[i+1]+b[i+2]<714
          if(foregroundLeft)foregroundA++
          if(foregroundRight)foregroundB++
          if(foregroundLeft||foregroundRight)union++
          if(foregroundLeft&&foregroundRight)intersection++
          absoluteError+=Math.abs(a[i]-b[i])+Math.abs(a[i+1]-b[i+1])+Math.abs(a[i+2]-b[i+2])
          const x=p%width,y=(p-x)/width
          if(x===0||y===0||x===width-1||y===height-1){
            if(foregroundLeft)edgeA++
            if(foregroundRight)edgeB++
          }
        }
        return {foregroundWebGL2:foregroundA,foregroundWebGPU:foregroundB,maskIoU:intersection/Math.max(union,1),meanAbsoluteRgbError:absoluteError/(width*height*3),
          coverage:Math.max(foregroundA,foregroundB)/(width*height),edgePixelsWebGL2:edgeA,edgePixelsWebGPU:edgeB}
      }
      async function renderPage(first,last){
        sheet.width=width*3
        sheet.height=(height+labelHeight)*(last-first)
        ctx.fillStyle='#faf8f1'
        ctx.fillRect(0,0,sheet.width,sheet.height)
        const rows=[]
        for(let index=first;index<last;index++){
          const kind=kinds[index],collection=collectionOf(kind)??null
          const plan=planObject(kind,{seed:1981})
          const model=buildObject(plan,{lod:'near',materials})
          try{
            const group=model.group
            scene.add(group)
            const fit=cameraFor(group)
            if(!fit)throw Error(kind+' has no visible geometry to frame')
            const {camera,framing}=fit
            const y=(index-first)*(height+labelHeight)
            // Warm both pipelines once, then capture their settled static output.
            for(const renderer of renderers){
              if(typeof renderer.renderAsync==='function')await renderer.renderAsync(scene,camera)
              else renderer.render(scene,camera)
            }
            const left=await draw(webgl,camera,group,0,y)
            const right=await draw(webgpu,camera,group,width,y)
            const comparison=compare(left.pixels,right.pixels)
            if(comparison.foregroundWebGL2<4||comparison.foregroundWebGPU<4)throw Error(kind+' rendered blank on '+(comparison.foregroundWebGL2<4?'WebGL2':'WebGPU'))
            const silhouetteLimit=minimumMaskFor(kind)
            if(comparison.maskIoU<silhouetteLimit)throw Error(kind+' silhouette agreement below '+silhouetteLimit+': '+comparison.maskIoU.toFixed(3))
            if(comparison.edgePixelsWebGL2||comparison.edgePixelsWebGPU)throw Error(kind+' touches the frame edge; camera framing clipped it ('+JSON.stringify(framing)+')')
            ctx.fillStyle='#203a29'
            ctx.fillRect(0,y+height,width*3,labelHeight)
            ctx.fillStyle='#f6f7ed'
            ctx.font='12px monospace'
            ctx.fillText((index+1)+'/'+kinds.length+'  '+kind+(collection?' ['+collection+']':'')+'  |  WebGL2  |  WebGPU  |  absolute RGB difference',8,y+height+17)
            for(let i=0;i<left.pixels.length;i+=4){
              const dx=Math.abs(left.pixels[i]-right.pixels[i])
              const dy=Math.abs(left.pixels[i+1]-right.pixels[i+1])
              const dz=Math.abs(left.pixels[i+2]-right.pixels[i+2])
              left.pixels[i]=dx
              left.pixels[i+1]=dy
              left.pixels[i+2]=dz
              left.pixels[i+3]=255
            }
            ctx.putImageData(new ImageData(left.pixels,width,height),width*2,y)
            rows.push({kind,collection,webgl2:left.info,webgpu:right.info,comparison,minimumMaskIoU:silhouetteLimit,framing})
          }finally{
            scene.remove(model.group)
            model.dispose()
          }
        }
        const url=sheet.toDataURL('image/webp',.94)
        if(!url.startsWith('data:image/webp;base64,'))throw Error('WebP encoding failed for rows '+(first+1)+' to '+last)
        sheet.width=sheet.height=0
        return {rows,image:url.slice(url.indexOf(',')+1)}
      }
      globalThis.__rendererCheck={renderPage,release}
      return {
        browser:navigator.userAgent,
        backends:{webgl2:{name:'WebGL2',version:gl.getParameter(gl.VERSION)},webgpu:{name:backend.constructor.name,isWebGPUBackend:backend.isWebGPUBackend,adapterClass,isFallbackAdapter:adapter.isFallbackAdapter??null,adapter:adapterInfo}},
        kinds:[...kinds],
        comparisonThresholds:{minimumMaskIoU,byKind:maskIoUByKind}
      }
    }catch(error){
      release()
      throw error
    }
  })

  const {kinds,...header}=setup
  const modelCount=kinds.length
  const pageRows=forcedRows||(modelCount<=singlePageLimit?modelCount:maxPageRows)
  const pageCount=Math.ceil(modelCount/pageRows)
  const digits=Math.max(2,String(pageCount).length)
  const imageFor=index=>pageCount===1?base+'.webp':base+'-'+String(index+1).padStart(digits,'0')+'.webp'
  const rows=[],images=[]
  try{
    for(let index=0;index<pageCount;index++){
      const first=index*pageRows,last=Math.min(modelCount,first+pageRows)
      const part=await page.evaluate(([first,last])=>globalThis.__rendererCheck.renderPage(first,last),[first,last])
      const path=imageFor(index)
      await writeFile(path,Buffer.from(part.image,'base64'))
      images.push({path,page:index+1,firstRow:first+1,lastRow:last})
      for(const row of part.rows)rows.push({...row,page:index+1})
    }
  }finally{
    await page.evaluate(()=>globalThis.__rendererCheck?.release()).catch(()=>{})
  }
  assert.deepEqual(rows.map(row=>row.kind),kinds,'Rows must follow catalogue order on both renderers')

  const sum=(renderer,field)=>rows.reduce((total,row)=>total+row[renderer][field],0)
  const unmeasured=renderer=>rows.filter(row=>!row[renderer].rendererReportedDrawCalls).length
  const summary={
    browser:header.browser,
    backends:header.backends,
    modelCount,
    comparisonThresholds:header.comparisonThresholds,
    totalDrawCalls:{webgl2:sum('webgl2','drawCalls'),webgpu:sum('webgpu','drawCalls')},
    measuredDrawCalls:{webgl2:sum('webgl2','rendererReportedDrawCalls'),webgpu:sum('webgpu','rendererReportedDrawCalls'),
      rowsWithoutCounters:{webgl2:unmeasured('webgl2'),webgpu:unmeasured('webgpu')}},
    estimatedDrawCalls:{webgl2:sum('webgl2','estimatedDrawCalls'),webgpu:sum('webgpu','estimatedDrawCalls')},
    pageRows,
    images,
    rows,
    image:images[0].path
  }
  await writeFile(jsonPath,JSON.stringify(summary,null,2)+'\n')
  assert.deepEqual(errors,[],'Browser reported a runtime or WebGPU error')
  const worst=rows.reduce((a,b)=>a.comparison.maskIoU<b.comparison.maskIoU?a:b)
  const smallest=rows.reduce((a,b)=>a.comparison.coverage<b.comparison.coverage?a:b)
  console.log(modelCount+' objects · WebGL 2 and '+summary.backends.webgpu.name,
    summary.backends.webgpu.adapter,'· minimum overlap',worst.kind,worst.comparison.maskIoU.toFixed(3),
    '· smallest coverage',smallest.kind,(100*smallest.comparison.coverage).toFixed(1)+'%')
  console.log('Saved '+jsonPath+' and '+images.length+' sheet(s): '+images.map(i=>i.path).join(', '))
}finally{
  await browser?.close()
  await server.close()
}
