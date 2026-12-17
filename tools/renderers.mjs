import {mkdir, writeFile} from 'node:fs/promises'
import assert from 'node:assert/strict'
import {chromium} from 'playwright'
import {serve} from './server.mjs'

const outDir='test-results'
const imagePath=outDir+'/renderer-comparison.webp'
const jsonPath=outDir+'/renderer-comparison.json'
const server=await serve()
let browser

try {
  await mkdir(outDir,{recursive:true})
  browser=await chromium.launch({channel:'chrome',args:['--enable-gpu','--enable-unsafe-webgpu']})
  const page=await browser.newPage({viewport:{width:960,height:720}})
  const errors=[]
  page.on('pageerror',error=>errors.push(error.message))
  page.on('console',message=>{if(message.type()==='error')errors.push(message.text())})
  await page.goto(server.url+'example.html?blank=1')

  const report=await page.evaluate(async()=>{
    const T=await import('three')
    const {WebGPURenderer}=await import('three/webgpu')
    const {kinds,planObject,buildObject,createMaterials}=await import('alltagjs')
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
    let materials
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
      const sheet=document.createElement('canvas')
      sheet.width=width*3
      sheet.height=(height+labelHeight)*kinds.length
      const ctx=sheet.getContext('2d',{alpha:false,willReadFrequently:true})
      if(!ctx)throw Error('Could not create image comparison canvas')
      ctx.fillStyle='#faf8f1'
      ctx.fillRect(0,0,sheet.width,sheet.height)
      const rows=[]
      let totalDrawCalls={webgl2:0,webgpu:0}
      const minimumMaskIoU=.75

      function cameraFor(group){
        group.updateMatrixWorld(true)
        const bounds=new T.Box3().setFromObject(group)
        const center=bounds.isEmpty()?new T.Vector3():bounds.getCenter(new T.Vector3())
        const sphere=bounds.getBoundingSphere(new T.Sphere())
        const radius=Math.max(sphere.radius,.35)
        const camera=new T.PerspectiveCamera(32,width/height,Math.max(.001,radius/300),Math.max(100,radius*24))
        camera.position.copy(center).add(new T.Vector3(.66,.62,1).normalize().multiplyScalar(radius*4.5))
        camera.lookAt(center)
        camera.updateProjectionMatrix()
        return camera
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
          geometries:renderer.info.memory.geometries,
          textures:renderer.info.memory.textures
        }
      }
      function compare(a,b){
        let union=0,intersection=0,absoluteError=0,foregroundA=0,foregroundB=0
        for(let i=0;i<a.length;i+=4){
          const foregroundLeft=a[i]+a[i+1]+a[i+2]<714
          const foregroundRight=b[i]+b[i+1]+b[i+2]<714
          if(foregroundLeft)foregroundA++
          if(foregroundRight)foregroundB++
          if(foregroundLeft||foregroundRight)union++
          if(foregroundLeft&&foregroundRight)intersection++
          absoluteError+=Math.abs(a[i]-b[i])+Math.abs(a[i+1]-b[i+1])+Math.abs(a[i+2]-b[i+2])
        }
        return {foregroundWebGL2:foregroundA,foregroundWebGPU:foregroundB,maskIoU:intersection/Math.max(union,1),meanAbsoluteRgbError:absoluteError/(width*height*3)}
      }
      for(let index=0;index<kinds.length;index++){
        const kind=kinds[index]
        const plan=planObject(kind,{seed:1981})
        const model=buildObject(plan,{lod:'near',materials})
        const group=model.group
        scene.add(group)
        const camera=cameraFor(group)
        const y=index*(height+labelHeight)
        // Warm both pipelines once, then capture their settled static output.
        for(const renderer of renderers){
          if(typeof renderer.renderAsync==='function')await renderer.renderAsync(scene,camera)
          else renderer.render(scene,camera)
        }
        const left=await draw(webgl,camera,group,0,y)
        const right=await draw(webgpu,camera,group,width,y)
        const comparison=compare(left.pixels,right.pixels)
        if(comparison.foregroundWebGL2<4||comparison.foregroundWebGPU<4)throw Error(kind+' rendered blank on '+(comparison.foregroundWebGL2<4?'WebGL2':'WebGPU'))
        if(comparison.maskIoU<minimumMaskIoU)throw Error(kind+' silhouette agreement below '+minimumMaskIoU+': '+comparison.maskIoU.toFixed(3))
        ctx.fillStyle='#203a29'
        ctx.fillRect(0,y+height,width*3,labelHeight)
        ctx.fillStyle='#f6f7ed'
        ctx.font='12px monospace'
        ctx.fillText(kind+'  |  WebGL2  |  WebGPU  |  absolute RGB difference',8,y+height+17)
        for(let i=0;i<left.pixels.length;i+=4){
          const dx=Math.abs(left.pixels[i]-right.pixels[i])
          const dy=Math.abs(left.pixels[i+1]-right.pixels[i+1])
          const dz=Math.abs(left.pixels[i+2]-right.pixels[i+2])
          left.pixels[i]=dx
          left.pixels[i+1]=dy
          left.pixels[i+2]=dz
          left.pixels[i+3]=255
        }
        const diff=new ImageData(left.pixels,width,height)
        ctx.putImageData(diff,width*2,y)
        rows.push({kind,webgl2:left.info,webgpu:right.info,comparison})
        totalDrawCalls.webgl2+=left.info.drawCalls
        totalDrawCalls.webgpu+=right.info.drawCalls
        scene.remove(group)
        model.dispose()
      }
      const image=sheet.toDataURL('image/webp',.94).split(',')[1]
      return {
        browser:navigator.userAgent,
        backends:{webgl2:{name:'WebGL2',version:gl.getParameter(gl.VERSION)},webgpu:{name:backend.constructor.name,isWebGPUBackend:backend.isWebGPUBackend,adapterClass,isFallbackAdapter:adapter.isFallbackAdapter??null,adapter:adapterInfo}},
        modelCount:kinds.length,
        comparisonThresholds:{minimumMaskIoU},
        totalDrawCalls,
        rows,
        image
      }
    }finally{
      materials?.dispose()
      for(const renderer of renderers)renderer.dispose()
    }
  })

  const {image,...summary}=report
  await writeFile(imagePath,Buffer.from(image,'base64'))
  await writeFile(jsonPath,JSON.stringify({...summary,image:imagePath},null,2)+'\n')
  assert.deepEqual(errors,[],'Browser reported a runtime or WebGPU error')
  const worst=summary.rows.reduce((a,b)=>a.comparison.maskIoU<b.comparison.maskIoU?a:b)
  console.log(summary.modelCount+' objects · WebGL 2 and '+summary.backends.webgpu.name,
    summary.backends.webgpu.adapter,'· minimum overlap',worst.kind,worst.comparison.maskIoU.toFixed(3))
  console.log('Saved '+jsonPath+' and '+imagePath)
}finally{
  await browser?.close()
  await server.close()
}
