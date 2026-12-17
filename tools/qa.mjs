import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { chromium } from 'playwright'
import { serve } from './server.mjs'

const gallery=process.argv.includes('--gallery')
const live=process.argv.includes('--live')
const server=live?null:await serve({dist:true})
const url=server?.url??'https://maxliebscher.github.io/AlltagJS/'
const errors=[]
let browser
try {
  await mkdir('test-results',{recursive:true})
  if (gallery) await mkdir('docs/media',{recursive:true})
  browser=await chromium.launch({channel:'chrome',args:['--enable-gpu']})
  const page=await browser.newPage({viewport:{width:1440,height:900}})
  page.on('pageerror',error=>errors.push(error.message))
  page.on('console',message=>{if(message.type()==='error')errors.push(message.text().slice(0,200))})
  page.on('response',response=>{if(response.status()>=400)errors.push(response.status()+' '+response.url())})
  const check=()=>assert.deepEqual(errors,[])
  const shot=async(name,publish=false)=>{
    await page.screenshot({path:(publish?'docs/media/':'test-results/')+name+'.jpg',quality:publish?94:90})
  }
  async function ready() {
    await page.waitForFunction(()=>window.study&&document.querySelector('#world[data-ready]'))
    await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(r)))))
    check()
  }
  async function open(query) {
    const result=await page.goto(url+'?inspect=1&'+query)
    assert.equal(result.status(),200)
    await ready()
  }
  async function set(options,t) {
    await page.evaluate(([options])=>{
      const s=study.state
      const full=['seed','site','wet'].some(k=>k in options&&options[k]!==s[k])
      Object.assign(s,options)
      study.change(full)
    },[options])
    await ready()
    if(t!==undefined) {
      await page.evaluate(t=>{study.animate(t);study.draw()},t)
      await ready()
    }
  }
  async function imageTest() {
    const summary=await page.evaluate(()=>{
      const {renderer,scene,rows,draw}=study
      const gl=renderer.getContext()
      draw()
      const pixels=new Uint8Array(4),colors=new Set()
      for(let x=1;x<=7;x++)for(let y=1;y<=5;y++){
        gl.readPixels(Math.floor(x*gl.drawingBufferWidth/8),Math.floor(y*gl.drawingBufferHeight/6),1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixels)
        colors.add(pixels.slice(0,3).join('.'))
      }
      return {colorCount:colors.size,rows:rows.size,objects:scene.children.length,
        gl2:renderer.capabilities.isWebGL2,calls:renderer.info.render.calls,error:gl.getError()}
    })
    assert.ok(summary.gl2&&summary.colorCount>8&&summary.rows>=6&&summary.calls>5&&!summary.error,JSON.stringify(summary))
    console.log(page.url(),summary.rows+' placements · '+summary.calls+' draw calls')
  }
  async function layout() {
    const errors=await page.evaluate(()=>{
      const dock=document.querySelector('#dock').getBoundingClientRect()
      const visible=[...document.querySelectorAll('#dock :is(button,input,a)')].filter(el=>el.offsetWidth)
      const failures=[]
      for (const [i,el] of visible.entries()) {
        const a=el.getBoundingClientRect()
        const label=el.title||el.textContent||el.id
        if(a.left<dock.left-1||a.right>dock.right+1||a.bottom>innerHeight||a.top<0) failures.push('outside: '+label)
        for(const other of visible.slice(i+1)){
          const b=other.getBoundingClientRect()
          if(Math.min(a.right,b.right)-Math.max(a.left,b.left)>1&&Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>1)
            failures.push(label+' overlaps '+(other.title||other.textContent||other.id))
        }
      }
      return failures
    })
    assert.deepEqual(errors,[],'Control layout at '+JSON.stringify(page.viewportSize())+': '+errors.join(', '))
  }
  await open('site=yard&seed=1993&stage=work&slope=4&view=walk')
  await imageTest()
  await shot('studio')
  assert.equal(await page.locator('select').count(),0)
  assert.equal(await page.locator('#dock').count(),1)
  await layout()
  const idle=await page.evaluate(()=>study.frames)
  await page.waitForTimeout(300)
  assert.equal(await page.evaluate(()=>study.frames),idle,'the renderer must sleep at rest')
  await page.click('#play')
  await page.waitForFunction(()=>study.rows.get('cart').model.state.lift>.12)
  await page.click('#play')
  assert.equal(await page.locator('#play').getAttribute('aria-pressed'),'false')
  await page.click('[data-stage=break]')
  await page.locator('#slope').focus()
  await page.keyboard.press('End')
  await page.click('[data-view=cycle]')
  await page.click('#weather')
  await ready()
  assert.match(page.url(),/stage=break&slope=12&view=cycle&weather=wet/)
  await shot('ride')
  await page.click('[data-stage=tidy]')
  await page.click('[data-view=rear]')
  await ready()
  await shot('shelter')
  await page.click('#shuffle')
  await ready()
  assert.equal(await page.locator('#seed').inputValue(),'1994')
  await page.click('#toggle')
  assert.equal(await page.locator('#sites').isVisible(),false)
  await page.click('#toggle')
  await page.click('#weather')
  await ready()
  await page.click('[data-site=gate]')
  await ready()
  await imageTest()
  await shot('market')
  await page.click('[data-view=detail]')
  await ready()
  assert.equal(await page.evaluate(()=>study.state.view),'cart')
  await page.click('#next')
  await ready()
  await page.locator('#time').focus()
  await page.keyboard.press('Home')
  for(let i=0;i<4;i++)await page.keyboard.press('PageUp')
  await ready()
  await page.waitForURL(/view=scale&time=/)
  assert.equal(await page.locator('#value').textContent(),'1.38 kg')
  assert.ok(await page.evaluate(()=>study.rows.get('scales').model.state.load>1))
  await shot('weigh')
  await page.click('[data-site=stop]')
  await ready()
  await imageTest()
  await shot('bus')
  await set({view:'phone'},3.25)
  await shot('call')
  await set({view:'walk',stage:'tidy'})
  for (const [width,height] of [[1111,830],[1024,810],[865,420],[720,910],[390,844],[320,640]]) {
    await page.setViewportSize({width,height})
    await ready()
    await layout()
    if (width===390) await shot('controls-mobile')
    if(width<=790) {
      await page.click('#adjust')
      await layout()
      await page.click('#adjust')
    }
  }
  await page.setViewportSize({width:1440,height:900})
  await set({site:'yard',seed:1993,slope:4,stage:'work',view:'can'},3.55)
  await shot('pour')
  await set({view:'chair'},3.55)
  await shot('folded')
  await set({view:'barrow'})
  await page.mouse.move(722,354)
  await page.mouse.down()
  await page.mouse.move(946,353,{steps:10})
  await page.mouse.up()
  await ready()
  assert.ok(await page.evaluate(()=>study.rows.get('cart').model.state.lift>.65),'dragging the tray should lift the barrow')
  await page.waitForURL(/view=barrow&time=/)
  await set({view:'rear'})
  await shot('back-yard')
  await set({view:'wheel'},2.73)
  await shot('tread')
  await set({view:'walk'})
  await imageTest()
  await open('site=gate&seed=1981&stage=work&slope=0&view=scale&time=3.42')
  assert.equal(await page.locator('#value').textContent(),'1.38 kg')
  if(gallery) {
    await page.setViewportSize({width:1920,height:1080})
    await open('clean&site=yard&seed=1993&stage=work&slope=4&view=barrow')
    await shot('hanghof',true)
    await page.setViewportSize({width:1200,height:765})
    for(const [name,site,view,wet,stage,slope] of [
      ['wheel','yard','wheel',false,'work',4],
      ['returns','yard','rear',false,'break',4],
      ['water','yard','can',true,'work',4],
      ['market','gate','cycle',false,'work',0],
      ['stop','stop','walk',true,'work',0],
      ['bicycles','stop','rack',false,'work',0]
    ]) {
      await set({site,view,wet,stage,slope})
      await shot(name,true)
    }
  }
  if(!gallery) {
    await page.goto(url+'?site=gate&view=scale&time=3.42')
    await page.waitForSelector('canvas[data-ready]')
    await page.click('#next')
    await page.waitForURL(/view=fruit/)
    await page.waitForTimeout(620)
    await shot('market-transition')
  }
  await page.goto(url+'example.html')
  await page.waitForSelector('canvas')
  check()
  await shot('minimal')
  console.log('Passed WebGL 2 production scenes, motion, idle frames, controls, narrow layouts and standalone example.')
} finally {
  await browser?.close()
  await server?.close()
}
