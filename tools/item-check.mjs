// Real-renderer check of every supplemental item link: is the main item seen?
// node tools/item-check.mjs [--dist] [--slopes=-8,-5,0,6,12] [--kinds=stirrupHoe,gardenRoller]
// Per slope one inspect=1 page opens at time 0, then each viewport is set (a
// resize) and every item is swapped in. Three draws compare the scene with and
// without the item and the item alone on black and white, so coverage counts
// real pixels: an item mostly hidden by the scene or drawn as a dot fails.
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { serve } from './server.mjs'
import items from '../demo/items.js'

const arg=(name,fallback)=>process.argv.find(a=>a.startsWith('--'+name+'='))?.split('=')[1].split(',')??fallback
const slopes=arg('slopes',['-8','-5','0','6','12']).map(Number)
const kinds=arg('kinds',Object.keys(items))
const screens=[[1312,824],[390,844],[1920,1080]]
const server=await serve({dist:process.argv.includes('--dist')})
const errors=[],failures=[]
let browser,checked=0
try {
  browser=await chromium.launch({channel:'chrome',args:['--enable-gpu']})
  const page=await browser.newPage({viewport:{width:screens[0][0],height:screens[0][1]}})
  page.on('pageerror',error=>errors.push(error.message))
  page.on('console',message=>{if(message.type()==='error')errors.push(message.text().slice(0,200))})
  const settle=()=>page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(r)))))
  async function show(kind) {
    await page.evaluate(kind=>{if(study.state.item!==kind){study.state.item=kind;study.change()}},kind)
    await page.waitForFunction(kind=>study.rows.get('item')?.model.plan.kind===kind&&document.querySelector('#world[data-ready]'),kind)
    await settle()
  }
  // Fractions of the item's own pixels that the full scene shows, and of the frame it covers.
  const measure=()=>page.evaluate(()=>{
    const {renderer,scene,camera,rows,draw}=study
    const root=rows.get('item').root,gl=renderer.getContext()
    const w=gl.drawingBufferWidth,h=gl.drawingBufferHeight
    const read=()=>{const p=new Uint8Array(w*h*4);gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,p);return p}
    const shadows=renderer.shadowMap.needsUpdate,background=scene.background,hidden=[]
    try {
      // Contact shade planes belong to the placement, not to the item's pixels.
      root.traverse(o=>{if (o.name==='contact'&&o.visible) {o.visible=false;hidden.push(o)}})
      renderer.shadowMap.needsUpdate=false
      renderer.render(scene,camera)
      const full=read()
      root.visible=false
      renderer.render(scene,camera)
      const without=read()
      root.visible=true
      for (const child of scene.children) if (child!==root&&!child.isLight&&child.visible) {child.visible=false;hidden.push(child)}
      scene.background=null
      const alone=[]
      for (const color of [0x000000,0xffffff]) {
        renderer.setClearColor(color,1)
        renderer.render(scene,camera)
        alone.push(read())
      }
      const [black,white]=alone
      let own=0,seen=0
      for (let i=0;i<w*h*4;i+=4) {
        if (white[i]-black[i]+white[i+1]-black[i+1]+white[i+2]-black[i+2]>382) continue
        own++
        if (Math.abs(full[i]-without[i])+Math.abs(full[i+1]-without[i+1])+Math.abs(full[i+2]-without[i+2])>12) seen++
      }
      return {visible:own?seen/own:0,cover:own/(w*h)}
    } finally {
      root.visible=true
      for (const child of hidden) child.visible=true
      scene.background=background
      renderer.setClearColor(0x000000,1)
      renderer.shadowMap.needsUpdate=shadows
      draw()
    }
  })
  for (const slope of slopes) {
    const link='?inspect=1&site=gate&view=table&stage=work&seed=1993&slope='+slope+'&time=0&item='
    const result=await page.goto(server.url+link+kinds[0])
    assert.equal(result.status(),200)
    await page.waitForFunction(()=>window.study&&document.querySelector('#world[data-ready]'))
    for (const [width,height] of screens) {
      await page.setViewportSize({width,height})
      await settle()
      for (const kind of kinds) {
        await show(kind)
        const {visible,cover}=await measure()
        checked++
        const where=kind+' · '+slope+'° · '+width+'×'+height+' · '+Math.round(visible*100)+'% seen · '+(cover*100).toFixed(1)+'% of frame'
        if (visible<.7||cover<.004) failures.push(where)
      }
    }
    assert.deepEqual(errors,[])
  }
  console.log(checked+' item views checked'+(failures.length?', '+failures.length+' obscured or too small:\n'+failures.join('\n'):', all clear'))
  if (failures.length) process.exitCode=1
} finally {
  await browser?.close()
  await server.close()
}
