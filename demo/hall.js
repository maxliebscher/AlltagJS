import * as T from 'three'
import { hallKeys } from './keys.js'
import { loadLight } from './hall/indirect.js'
import { prime, presented, rehearse } from './hall/warm.js'
import { exposure } from './hall/light.js'
import { buildHall } from './hall/scene.js'
import { tour } from './hall/camera.js'
import { drawer } from './hall/drawer.js'
import { hints, workings } from './hall/actions.js'
import { sounds } from './hall/sound.js'
import { mouseAndTouch } from './hall/picking.js'

const el=id=>document.getElementById(id)

// Resolution falls one step after sustained slow frames. A quiet visit and
// the initial shader compilation do not affect the ladder.
function display(renderer) {
  const scales=[1,.82,.67,.53],phone=matchMedia('(pointer:coarse)').matches
  let tier=0,samples=[],cooldown=10
  function resize() {
    const cap=Math.sqrt(2073600/(innerWidth*innerHeight))
    renderer.setPixelRatio(Math.min(phone?2:1.5,devicePixelRatio,cap)*scales[tier])
    renderer.setSize(innerWidth,innerHeight,false)
  }
  return {resize,get tier(){return tier},get hz(){return tier>1?30:60},sample(ms) {
    if (cooldown>0) {cooldown--;return}
    if (tier===scales.length-1||ms>175) return
    samples.push(ms)
    if (samples.length<24) return
    const median=samples.sort((a,b)=>a-b)[12]
    samples=[]
    if (median>(tier<2?21:37)) {tier++;cooldown=8;resize()}
  }}
}

export async function start(canvas,gl) {
  performance.mark('hall-module')
  const renderer=new T.WebGLRenderer({canvas,context:gl,antialias:true})
  const camera=new T.PerspectiveCamera(35,innerWidth/innerHeight,.008,96)
  const quality=display(renderer)
  quality.resize()
  renderer.toneMapping=T.AgXToneMapping
  renderer.toneMappingExposure=exposure
  renderer.shadowMap.enabled=true
  renderer.shadowMap.type=T.PCFShadowMap
  renderer.shadowMap.autoUpdate=false
  const size=gl.getParameter(gl.MAX_TEXTURE_SIZE)
  const compact=matchMedia('(pointer:coarse)').matches
  const set=await buildHall({maps:loadLight(),shadowSize:Math.min(size,compact?1536:3072),textureSize:compact?128:256})
  const {scene,actors,lights}=set
  performance.mark('hall-geometry')
  const route=tour(camera),work=workings(actors)
  const params=new URLSearchParams(location.search)
  const brief=matchMedia('(prefers-reduced-motion: reduce)').matches||params.get('motion')==='off'
  const store=el('store'),caption=el('instruction'),type=el('touch-type')
  const events=new AbortController(),{signal}=events
  const sound=sounds(el('mute'))
  const search=drawer({set,renderer,camera,route,select,request,signal})
  let raf=0,frames=0,shadows=0,previous=0,due=0,dirty=false,dead=false,frozen=false
  const times=[]
  const inspect=params.has('inspect')
  const profile=inspect?window.traceHall?.(renderer):null
  const picking=mouseAndTouch({canvas,actors,camera,tour:route,work,request,select,sound,closeSearch:search.close,signal})
  function draw(frame) {
    if (search.showing&&!route.moving&&set.focus.capture(renderer,scene,camera,search.table.root)) {dirty=true;shadows++}
    if (dirty) {renderer.shadowMap.needsUpdate=true;dirty=false;shadows++}
    const finish=profile?.begin(frame,route.name)
    renderer.render(scene,camera)
    finish?.()
    frames++
  }
  function request(geometry=false) {
    if (dead) return
    dirty||=geometry
    if (!raf) raf=requestAnimationFrame(tick)
  }
  function tick(now) {
    raf=0
    if (dead) return
    if (now+.65<due) {request();return}
    const elapsed=previous?now-previous:0
    const frame=profile?{raf:now,start:performance.now(),interval:elapsed,travel:route.moving,active:work.active}:null
    const busy=route.moving||work.active
    if (previous&&busy) quality.sample(elapsed)
    previous=now
    const step=1000/quality.hz
    due=(now-due>step?now:due)+step
    if (route.moving) {
      route.tick(now)
      if (!route.moving) {store.removeAttribute('data-moving');search.arrived()}
    }
    if (work.active&&!frozen) {
      work.tick(Math.min(.05,elapsed*.001))
      dirty=true
    }
    draw(frame)
    if (inspect&&elapsed>0&&busy) {
      times.push(elapsed)
      if (times.length>1800) times.shift()
    }
    if (route.moving||work.active&&!frozen) request()
    else previous=0
  }
  function sync() {
    const focused=route.name!=='hall',displaying=search.showing
    store.toggleAttribute('data-table',displaying)
    el('objects').hidden=el('specimen').hidden=!displaying
    store.toggleAttribute('data-focus',focused)
    store.toggleAttribute('data-moving',route.moving)
    el('leave').hidden=!focused
    el('finder').hidden=focused
    type.hidden=displaying||!compact||route.name!=='typewriter'
    caption.hidden=displaying||!focused||!type.hidden
    caption.textContent=focused?hints[route.name]:''
    canvas.dataset.view=displaying?'table':route.name
  }
  function select(kind) {
    if (kind==='hall'&&search.showing) search.leave()
    search.close()
    picking.clear()
    picking.cancel()
    const offset=search.showing?search.table.offset(camera.aspect):undefined
    if (route.name!==kind&&!route.focus(kind,performance.now(),brief,offset)) return
    sync()
    canvas.focus({preventScroll:true})
    request()
  }
  el('leave').onclick=()=>select('hall')
  function key(value) {
    if (search.showing||!work.press(route.name,value)) return false
    sound.play(route.name)
    request()
    return true
  }
  // Many phone keyboards deliver text instead of keydown events. Treat
  // this field as an input method only. The visitor's text lives on paper.
  type.oninput=e=>{
    if (e.inputType==='deleteContentBackward') key('Backspace')
    else for (const letter of type.value) key(letter)
    type.value=''
  }
  type.onkeydown=e=>{
    if (e.key==='Enter'||e.key==='Backspace') {e.preventDefault();key(e.key)}
  }
  addEventListener('keydown',hallKeys({route,press:key,find:search.open,escape() {
    if (!search.close()&&route.name!=='hall') select('hall')
    if (!search.showing) canvas.focus({preventScroll:true})
  }}),{signal})
  addEventListener('resize',()=>{
    quality.resize()
    const aspect=innerWidth/innerHeight
    route.resize(aspect,search.showing?search.table.offset(aspect):undefined)
    search.table.resize(aspect)
    search.arrived()
    sync()
    request()
  },{signal})
  canvas.addEventListener('webglcontextlost',e=>{
    e.preventDefault()
    if (!el('still')) {
      const poster=new Image()
      poster.id='still'
      poster.alt='The prop hall'
      poster.src='./docs/media/overview.webp'
      canvas.before(poster)
    }
    search.close()
    search.table.clear()
    delete canvas.dataset.ready
    el('finder').hidden=el('mute').hidden=el('leave').hidden=caption.hidden=true
    el('specimen').hidden=el('objects').hidden=type.hidden=true
    for (const key of ['data-focus','data-moving','data-browsing','data-table']) store.removeAttribute(key)
  },{signal})
  canvas.addEventListener('webglcontextrestored',()=>location.reload(),{signal})
  addEventListener('pagehide',e=>{
    if (e.persisted) return
    dead=true
    events.abort()
    cancelAnimationFrame(raf)
    sound.dispose()
    work.dispose()
    set.dispose()
    renderer.dispose()
  },{signal})

  lights.reflect(renderer)
  performance.mark('hall-reflection')
  await prime(renderer,scene,camera)
  performance.mark('hall-programs')
  rehearse(actors,work.writer,()=>{dirty=true;draw()})
  performance.mark('hall-motion-pass')
  dirty=true
  draw()
  performance.mark('hall-opening-pass')
  await presented(gl)
  if (dead||gl.isContextLost()) return
  sync()
  el('still')?.remove()
  draw()
  performance.mark('hall-ready')
  canvas.dataset.ready='true'
  if (inspect) window.study={
    renderer,scene,camera,route,actors,work,times,profile,quality,select,table:search.table,lighting:set.bounce.parts,
    get frames(){return frames},get shadows(){return shadows},get idle(){return !raf&&!route.moving&&!work.active},
    hold(on) {frozen=on;if (!on&&work.active) request()},
    advance(steps) {
      if (!frozen) throw Error('Hold the action before advancing it')
      for (let i=0;i<steps;i++) work.tick(1/120)
      dirty=true
      draw()
    },
    point:(kind,part)=>picking.project(work.point(kind,part)).toArray(),
    extreme(kind,change,frame) {
      if (route.name!=='hall') route.focus('hall',0,true)
      if (kind!=='hall') route.focus(kind,0,true)
      route.resize(camera.aspect)
      route.move(change)
      sync();draw(frame)
    }
  }
}
