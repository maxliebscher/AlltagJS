// Owner-operated GPU check. Build and photograph the actual Pages bundle.
import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { serve } from './server.mjs'
import { views as hallViews } from '../demo/hall/camera.js'
import { views as streetViews } from '../demo/direction.js'
import './build.mjs'

const folder=new URL('../test-results/hall-photos/',import.meta.url)
const report={screens:[],messages:[],errors:[],actions:{},sites:{}}
await mkdir(folder,{recursive:true})
const server=await serve({dist:true})
let browser
function listen(page) {
  page.on('console',message=>{
    const entry={url:page.url(),type:message.type(),text:message.text()}
    report.messages.push(entry)
    if (entry.type==='error') report.errors.push(entry)
  })
  page.on('pageerror',e=>report.errors.push({url:page.url(),text:String(e)}))
  page.on('response',r=>{if (r.status()>=400) report.errors.push({url:r.url(),status:r.status()})})
}
async function photograph(page,file) {
  await page.screenshot({path:fileURLToPath(new URL(file+'.png',folder)),animations:'disabled'})
  report.screens.push(file)
}
async function visit(page,site) {
  await page.goto(server.url+'?inspect=1&site='+site,{waitUntil:'load'})
  await page.waitForFunction(()=>window.study&&document.querySelector('#world[data-ready]'),null,{timeout:90000})
  const stats=await page.evaluate(()=>{
    const {renderer}=study,gl=renderer.getContext(),debug=gl.getExtension('WEBGL_debug_renderer_info')
    const resources=['navigation','resource'].flatMap(type=>performance.getEntriesByType(type))
    const bytes=key=>resources.reduce((n,r)=>n+(r[key]||0),0)
    return {
      renderer:debug?gl.getParameter(debug.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER),
      viewport:[innerWidth,innerHeight],buffer:[gl.drawingBufferWidth,gl.drawingBufferHeight],
      dpr:devicePixelRatio,transferBytes:bytes('transferSize'),encodedBodyBytes:bytes('encodedBodySize'),
      readyMs:performance.getEntriesByName('hall-ready')[0]?.startTime??performance.now(),
      firstPaintMs:performance.getEntriesByName('first-contentful-paint')[0]?.startTime,
      drawCalls:renderer.info.render.calls,triangles:renderer.info.render.triangles,
      resources:resources.map(r=>[r.name,r.transferSize])
    }
  })
  assert.doesNotMatch(stats.renderer,/swiftshader|llvmpipe|software rasterizer|basic render driver/i,'A hardware GPU is required')
  return stats
}
const idle=page=>page.waitForFunction(()=>study.idle&&!study.route.moving)
async function photoAction(page,name) {
  const centre=await page.evaluate(id=>study.point(id),name)
  await page.mouse.click(...centre)
  await page.waitForFunction(id=>study.route.name===id&&study.idle,name)
  await page.mouse.move(8,8)
  await photograph(page,name+'-before')
  // Hold a contact for the shutter. Use real pointer/keyboard events and
  // advance the same controller at 120 Hz, independent of GPU latency.
  await page.evaluate(()=>study.hold(true))
  const part=name==='balanceScale'?'left':undefined
  const p=await page.evaluate(([id,part])=>study.point(id,part),[name,part])
  if (name==='typewriter') {
    for (const letter of 'hall') await page.keyboard.press(letter)
  }
  else if (name==='gearPair') {
    const [x,y]=await page.evaluate(()=>study.point('gearPair','axle'))
    await page.mouse.move(...p)
    await page.mouse.down()
    const r=Math.hypot(p[0]-x,p[1]-y)
    await page.mouse.move(x-.5*r,y+.866*r,{steps:10})
    await page.mouse.up()
  } else await page.mouse.click(...p)
  const pose=await page.evaluate(id=>{
    study.advance({gearPair:1,pocketWatch:70,balanceScale:100,typewriter:68}[id])
    return {state:study.actors.get(id).model.state,text:study.work.writer.text}
  },name)
  report.actions[name]=pose
  await photograph(page,name+'-during')
  if (name==='pocketWatch') assert.ok(pose.state.lid>.7)
  if (name==='gearPair') assert.ok(pose.state.turn>.05&&pose.state.turn<.97)
  if (name==='balanceScale') assert.ok(pose.state.tilt<.45)
  if (name==='typewriter') assert.ok(pose.text.startsWith('HAL')&&pose.state.key>.4)
  await page.evaluate(()=>study.hold(false))
  await idle(page)
  await page.keyboard.press('Escape')
  await page.waitForFunction(()=>study.route.name==='hall'&&study.idle)
}

async function extremes(page,site) {
  const hall=site==='hall',names=hall?hallViews:streetViews
  let i=0
  for (const name of names) {
    const count=hall?(name==='hall'?8:4):6
    for (let k=0;k<count;k++) {
      const yaw=k&1?1:-1,pitch=k&2?1:-1,zoom=k&4?1:-1
      const delta={yaw:3*yaw,pitch:3*pitch,zoom:count===4?yaw*pitch:zoom,x:yaw*pitch,y:-pitch}
      await page.evaluate(([name,delta])=>study.extreme(name,delta),[name,delta])
      await photograph(page,site+'-'+String(++i).padStart(2,'0')+'-'+name)
    }
  }
  assert.equal(i,24)
}

async function benchmark(page) {
  return page.evaluate(async()=>{
    const {renderer,route}=study,gl=renderer.getContext(),timer=gl.getExtension('EXT_disjoint_timer_query_webgl2')
    const next=()=>new Promise(resolve=>requestAnimationFrame(resolve))
    const timings=[],queries=[],gpu=[],shadowStart=study.shadows
    const initial=study.frames
    await new Promise(resolve=>setTimeout(resolve,450))
    const idleFrames=study.frames-initial
    let last
    for (let i=0;i<80;i++) {
      const now=await next()
      if (i>=16) timings.push(now-last)
      last=now
      const q=timer&&i>=16?gl.createQuery():null
      if (q) gl.beginQuery(timer.TIME_ELAPSED_EXT,q)
      study.extreme('hall',{yaw:.15*Math.sin(i/17),pitch:.04*Math.cos(i/15)})
      if (q) {gl.endQuery(timer.TIME_ELAPSED_EXT);queries.push(q)}
    }
    for (let i=0;queries.length&&i<60;i++) {
      await next()
      if (gl.getQueryParameter(queries.at(-1),gl.QUERY_RESULT_AVAILABLE)) break
    }
    const disjoint=timer&&gl.getParameter(timer.GPU_DISJOINT_EXT)
    for (const q of queries) {
      if (!disjoint&&gl.getQueryParameter(q,gl.QUERY_RESULT_AVAILABLE)) gpu.push(gl.getQueryParameter(q,gl.QUERY_RESULT)/1e6)
      gl.deleteQuery(q)
    }
    const stats=a=>{
      if (!a.length) return null
      a.sort((a,b)=>a-b)
      return {n:a.length,median:a[Math.floor(a.length*.5)],p95:a[Math.floor(a.length*.95)],max:a.at(-1)}
    }
    return {idleFrames,cameraShadowUpdates:study.shadows-shadowStart,displayIntervalMs:stats(timings),
      gpuTimeMs:stats(gpu),actionFrameMs:stats(study.times.slice()),qualityTier:study.quality.tier,
      drawingBuffer:[gl.drawingBufferWidth,gl.drawingBufferHeight],view:route.name}
  })
}
try {
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--disable-software-rasterizer','--force-high-performance-gpu']})
  const page=await browser.newPage({viewport:{width:1920,height:1080}})
  listen(page)
  report.sites.hall=await visit(page,'hall')
  await photograph(page,'start-1920x1080')
  await page.setViewportSize({width:1366,height:768})
  await page.waitForFunction(()=>study.camera.aspect===1366/768&&study.idle)
  await photograph(page,'start-1366x768')
  await page.setViewportSize({width:1920,height:1080})
  await page.waitForFunction(()=>study.camera.aspect===1920/1080&&study.idle)
  for (const name of hallViews.slice(1)) await photoAction(page,name)
  report.performance=await benchmark(page)
  await extremes(page,'hall')
  for (const site of ['yard','gate','stop']) {
    report.sites[site]=await visit(page,site)
    await extremes(page,site)
    if (site==='yard') {
      await page.click('[data-view="walk"]')
      await page.click('#weather')
      await page.waitForFunction(()=>study.state.wet&&document.querySelector('#world[data-ready]'))
      await photograph(page,'yard-rain')
    }
  }
  await page.close()
  const phone=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:2,isMobile:true,hasTouch:true})
  listen(phone)
  report.sites.phone=await visit(phone,'hall')
  await photograph(phone,'start-phone')
  await phone.tap('#find')
  await phone.getByRole('button',{name:'Pocket watch'}).tap()
  await phone.waitForFunction(()=>study.route.name==='pocketWatch'&&study.idle)
  const at=await phone.evaluate(()=>study.point('pocketWatch'))
  await phone.touchscreen.tap(...at)
  await phone.waitForFunction(()=>study.actors.get('pocketWatch').model.state.lid>.9&&study.idle)
  await photograph(phone,'phone-open')
  await phone.touchscreen.tap(22,Math.round(844*.45))
  await phone.waitForFunction(()=>study.route.name==='hall'&&study.idle)
  assert.equal(report.performance.idleFrames,0)
  assert.equal(report.performance.cameraShadowUpdates,0)
  assert.ok(report.sites.hall.transferBytes<12e6,'First transfer exceeds 12 MB')
  assert.deepEqual(report.errors,[])
  console.log(report.screens.length+' photographs and report.json in test-results/hall-photos/')
  console.log(report.sites.hall.renderer,report.performance)
} catch (error) {
  report.failure=String(error)
  throw error
} finally {
  await writeFile(new URL('report.json',folder),JSON.stringify(report,null,2))
  await browser?.close()
  await server.close()
}
