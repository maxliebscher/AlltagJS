// Owner-operated GPU check. Build and photograph the actual Pages bundle.
import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { serve } from './server.mjs'
import { installTiming, timingReport } from './hall-timing.mjs'
import { kinds } from '../src/plan.js'
import { views as hallViews } from '../demo/hall/camera.js'
import { views as streetViews } from '../demo/direction.js'
import { auditBuild } from './hall-irradiance.mjs'
import { hallPieces, light } from './build.mjs'

const fallback=process.argv.includes('--fallback')
const destination='test-results/hall-photos/'+(fallback?'fallback/':'')
const folder=new URL('../'+destination,import.meta.url)
const report={screens:[],messages:[],errors:[],actions:{},sites:{}}
await mkdir(folder,{recursive:true})
if (!fallback&&light?.available.includes('props')) report.irradiance=await auditBuild(hallPieces,light.stamp)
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
  if (site==='hall') await page.addInitScript(()=>{
    if (!PerformanceObserver.supportedEntryTypes.includes('element')) return
    const pictures=new PerformanceObserver(entries=>{
      for (const e of entries.getEntries()) if (e.identifier==='hall-picture') {
        window.hallPictureTime=e.renderTime||e.startTime
        pictures.disconnect()
      }
    })
    pictures.observe({type:'element',buffered:true})
  })
  await page.goto(server.url+'?inspect=1&site='+site+(fallback&&site==='hall'?'&lighting=fallback':''),{waitUntil:'load'})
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
      pictureMs:window.hallPictureTime||performance.getEntriesByName('hall-picture')[0]?.startTime,
      phasesMs:Object.fromEntries(performance.getEntriesByType('mark').filter(e=>e.name.startsWith('hall-')).map(e=>[e.name,e.startTime])),
      programs:renderer.info.programs.length,lighting:study.lighting,
      drawCalls:renderer.info.render.calls,triangles:renderer.info.render.triangles,
      resources:resources.map(r=>[r.name,r.transferSize])
    }
  })
  assert.doesNotMatch(stats.renderer,/swiftshader|llvmpipe|software rasterizer|basic render driver/i,'A hardware GPU is required')
  return stats
}
const idle=page=>page.waitForFunction(()=>study.idle&&!study.route.moving)
const phase=(page,label)=>page.evaluate(name=>study.profile.phase(name),label)

// An uninterrupted first interaction, before any screenshots, viewport
// changes or manually advanced poses. Return to the exact opening state.
async function firstAction(page) {
  const click=async label=>{
    await phase(page,'first/'+label)
    const p=await page.evaluate(()=>study.point('pocketWatch'))
    await page.mouse.click(...p)
    await idle(page)
  }
  await click('approach')
  assert.equal(await page.evaluate(()=>study.route.name),'pocketWatch')
  await click('open')
  assert.equal(await page.evaluate(()=>study.actors.get('pocketWatch').model.state.lid),1)
  await click('close')
  assert.equal(await page.evaluate(()=>study.actors.get('pocketWatch').model.state.lid),0)
  await phase(page,'first/return')
  await page.keyboard.press('Escape')
  await page.waitForFunction(()=>study.route.name==='hall'&&study.idle)
  await phase(page,'opening photos')
}

async function photoAction(page,name) {
  await phase(page,name+'/approach')
  const before=await page.evaluate(()=>[study.times.length,study.renderer.info.programs.length])
  const centre=await page.evaluate(id=>study.point(id),name)
  await page.mouse.click(...centre)
  await page.waitForFunction(id=>study.route.name===id&&study.idle,name)
  await page.mouse.move(8,8)
  await idle(page)
  const arrived=await page.evaluate(()=>study.times.length)
  await phase(page,name+'/before photo')
  await photograph(page,name+'-before')
  // Hold a contact for the shutter. Use real pointer/keyboard events and
  // advance the same controller at 120 Hz, independent of GPU latency.
  await phase(page,name+'/action')
  await page.evaluate(()=>study.hold(true))
  const part=name==='balanceScale'?'left':undefined
  const p=await page.evaluate(([id,part])=>study.point(id,part),[name,part])
  if (name==='typewriter') {
    assert.ok(await page.evaluate(()=>document.activeElement===document.querySelector('#world')),
      'The hall canvas must receive the keyboard events')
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
  await phase(page,name+'/during photo')
  await photograph(page,name+'-during')
  if (name==='pocketWatch') assert.ok(pose.state.lid>.7)
  if (name==='gearPair') assert.ok(pose.state.turn>.05&&pose.state.turn<.97)
  if (name==='balanceScale') assert.ok(pose.state.tilt<.45)
  if (name==='typewriter') assert.ok(pose.text.startsWith('HAL')&&pose.state.key>.4)
  await phase(page,name+'/settle')
  await page.evaluate(()=>study.hold(false))
  await idle(page)
  const timing=await page.evaluate(([i,n,j])=>({
    maxFrameMs:Math.max(0,...study.times.slice(i)),newPrograms:study.renderer.info.programs.length-n,
    approachMaxMs:Math.max(0,...study.times.slice(i,j)),motionMaxMs:Math.max(0,...study.times.slice(j))
  }),[...before,arrived])
  Object.assign(report.actions[name],timing)
  await phase(page,name+'/return')
  await page.keyboard.press('Escape')
  await page.waitForFunction(()=>study.route.name==='hall'&&study.idle)
}

async function collection(page) {
  await page.click('#find')
  const ids=await page.locator('#matches button').evaluateAll(nodes=>nodes.map(n=>n.dataset.kind))
  assert.deepEqual(ids.sort(),[...kinds].sort())
  await page.waitForFunction(()=>performance.getEntriesByType('resource').some(e=>e.name.endsWith('portraits.png')))
  await photograph(page,'collection')
  await page.selectOption('#group-filter','tramway')
  await page.fill('#find-query','tram')
  await photograph(page,'collection-trams')
  await page.click('[data-kind="tramMotorCar"]')
  await page.waitForFunction(()=>study.table.current?.row.kind==='tramMotorCar'&&study.idle)
  await photograph(page,'table-tram')
  const angle=await page.evaluate(()=>study.table.angle)
  await page.mouse.move(840,510)
  await page.mouse.down()
  await page.mouse.move(1140,510,{steps:18})
  await page.mouse.up()
  await idle(page)
  assert.ok(Math.abs(await page.evaluate(()=>study.table.angle)-angle)>1)
  await photograph(page,'table-turned')
  const code=await page.locator('#piece-code').inputValue()
  assert.match(code,/planObject\('tramMotorCar'/)
  const frames=await page.evaluate(()=>study.frames)
  await page.waitForTimeout(300)
  assert.equal(await page.evaluate(()=>study.frames),frames)
  await page.click('#objects')
  assert.equal(await page.inputValue('#group-filter'),'tramway')
  await page.selectOption('#group-filter','')
  await page.fill('#find-query','dryingNet')
  await page.press('#find-query','Enter')
  await page.waitForFunction(()=>study.table.current?.row.kind==='dryingNet'&&study.idle)
  await photograph(page,'table-net')
  await page.keyboard.press('Escape')
  await page.waitForFunction(()=>study.route.name==='hall'&&study.idle&&!study.table.current)
  return page.evaluate(()=>({
    transferBytes:['navigation','resource'].flatMap(type=>performance.getEntriesByType(type)).reduce((n,r)=>n+(r.transferSize||0),0),
    restored:study.actors.get('typewriter').group.visible
  }))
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
    const {renderer,route}=study,gl=renderer.getContext()
    const next=()=>new Promise(resolve=>requestAnimationFrame(resolve))
    const timings=[],shadowStart=study.shadows
    const initial=study.frames
    await new Promise(resolve=>setTimeout(resolve,450))
    const idleFrames=study.frames-initial
    const control=[]
    let last=await next()
    for (let i=0;i<64;i++) {
      const now=await next()
      control.push(now-last)
      last=now
    }
    for (let i=0;i<80;i++) {
      const now=await next()
      const frame={raf:now,start:performance.now(),interval:i?now-last:0}
      if (i>=16) timings.push(now-last)
      last=now
      study.extreme('hall',{yaw:.15*Math.sin(i/17),pitch:.04*Math.cos(i/15)},frame)
    }
    const gpu=(await study.profile.gpuTimes('camera')).slice(16).filter(Number.isFinite)
    const stats=a=>{
      if (!a.length) return null
      a.sort((a,b)=>a-b)
      return {n:a.length,median:a[Math.floor(a.length*.5)],p95:a[Math.floor(a.length*.95)],max:a.at(-1)}
    }
    return {idleFrames,cameraShadowUpdates:study.shadows-shadowStart,displayIntervalMs:stats(timings),noDrawIntervalMs:stats(control),
      gpuTimeMs:stats(gpu),actionFrameMs:stats(study.times.slice()),qualityTier:study.quality.tier,
      drawingBuffer:[gl.drawingBufferWidth,gl.drawingBufferHeight],view:route.name}
  })
}
try {
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--disable-software-rasterizer','--force-high-performance-gpu']})
  const page=await browser.newPage({viewport:{width:1920,height:1080}})
  await page.addInitScript(installTiming)
  listen(page)
  report.sites.hall=await visit(page,'hall')
  await firstAction(page)
  await photograph(page,'start-1920x1080')
  await page.setViewportSize({width:1366,height:768})
  await page.waitForFunction(()=>study.camera.aspect===1366/768&&study.idle)
  await photograph(page,'start-1366x768')
  await page.setViewportSize({width:1920,height:1080})
  await page.waitForFunction(()=>study.camera.aspect===1920/1080&&study.idle)
  for (const name of hallViews.slice(1)) await photoAction(page,name)
  await phase(page,'camera')
  report.performance=await benchmark(page)
  report.timing=timingReport(await page.evaluate(()=>study.profile.finish()))
  report.collection=await collection(page)
  assert.ok(report.collection.restored)
  assert.ok(report.collection.transferBytes<14e6)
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
  await phone.waitForFunction(()=>performance.getEntriesByType('resource').some(e=>e.name.endsWith('portraits.png')))
  await photograph(phone,'collection-phone')
  await phone.getByRole('button',{name:'Pocket watch',exact:true}).tap()
  await phone.waitForFunction(()=>study.table.current?.row.kind==='pocketWatch'&&study.idle)
  await photograph(phone,'table-phone')
  await phone.tap('#operate')
  await phone.waitForFunction(()=>study.route.name==='pocketWatch'&&study.idle)
  const at=await phone.evaluate(()=>study.point('pocketWatch'))
  await phone.touchscreen.tap(...at)
  await phone.waitForFunction(()=>study.actors.get('pocketWatch').model.state.lid>.9&&study.idle)
  await photograph(phone,'phone-open')
  await phone.touchscreen.tap(22,Math.round(844*.45))
  await phone.waitForFunction(()=>study.route.name==='hall'&&study.idle)
  if (report.irradiance) assert.ok(report.sites.hall.lighting.includes('props'),'The packed prop atlas did not load')
  assert.equal(report.performance.idleFrames,0)
  assert.equal(report.performance.cameraShadowUpdates,0)
  assert.ok(report.sites.hall.transferBytes<12e6,'First transfer exceeds 12 MB')
  assert.deepEqual(report.errors,[])
  console.log(report.screens.length+' photographs and report.json in '+destination)
  const {pictureMs,readyMs,transferBytes,lighting}=report.sites.hall
  console.log({pictureMs,readyMs,transferBytes,lighting,actions:report.actions})
  console.log(report.sites.hall.renderer,report.performance)
  console.log('First watch opening',report.timing.phases['first/open'])
  for (const {phase,frame,interval,waitMs,previous} of report.timing.gaps) {
    console.log('Slow interval',{phase,frame,interval,waitMs,renderMs:previous.renderMs,gpuMs:previous.gpuMs})
  }
} catch (error) {
  report.failure=String(error)
  throw error
} finally {
  await writeFile(new URL('report.json',folder),JSON.stringify(report,null,2))
  await browser?.close()
  await server.close()
}
