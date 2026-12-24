import * as T from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { createMaterials } from '../src/materials.js'
import { createGraphics } from '../src/signs.js'
import { loadObject } from '../src/lazy.js'
import { coreBuilder } from '../src/lazy-builders.js'
import { patterns,drop,sky,paving,occlusion } from './surfaces.js'
import { courtyard } from './court.js'
import { gate,stopStreet,asphalt } from './village.js'
import { courtyardVine,flowers } from './growth.js'
import { film } from './rain.js'
import { valley } from './valley.js'
import { grades } from './yard.js'
import { locations,locationPlan,stageIndex } from './locations.js'
import { shot,views,actuate,duration,ease } from './direction.js'
import { grit,tyrePrint } from './traces.js'
import { bicycles } from './cycles.js'
import { shower,weighPan,pumpJet } from './detail.js'
import { panel,picking } from './panel.js'
import { inspection,selection } from './subjects.js'
import { ITEM,itemFrom,itemInfo,itemPose,turnAt,sway,sweep,frame,lens,clearance,miniature } from './showcase.js'

const el=id=>document.getElementById(id)
const UP=new T.Vector3(0,1,0)
const query=new URLSearchParams(location.search)
const param=(key,values)=>values.includes(query.get(key))?query.get(key):values[0]
const site=param('site',Array.from(el('sites').children,b=>b.dataset.site))
const clamp=(n,lo,hi)=>Math.max(lo,Math.min(hi,n))
const int=(key,fallback,min,max)=>query.has(key)&&Number.isFinite(Number(query.get(key)))?clamp(Math.round(Number(query.get(key))),min,max):fallback
// A supplemental item opens on the market table view under its own key.
const requested=itemFrom(query,site)
const state={site,stage:param('stage',['work','break','tidy']),slope:int('slope',site==='yard'?4:0,-8,12),seed:int('seed',1981,0,4294967295),
  wet:query.get('weather')==='wet',view:requested?'table':param('view',[...views,...Object.keys(locations[site].details)]),item:requested,
  lod:param('lod',['near','mid','far']),debug:param('debug',['beauty','slots','wear','wire'])}
const clean=query.has('clean'),inspect=query.has('inspect')
const moment=query.has('time')?clamp(Number(query.get('time'))||0,0,duration):null
const cinematic=!inspect&&!clean&&!matchMedia('(prefers-reduced-motion: reduce)').matches&&query.get('motion')!=='off'
const autoPlay=moment===null&&cinematic
document.body.classList.toggle('clean',clean)
const canvas=el('world')
const renderer=(()=>{
  try {return new T.WebGLRenderer({canvas,antialias:true,alpha:false})}
  catch (error) {
    el('status').textContent='The interactive scene requires WebGL 2. Enable hardware acceleration or try a different browser.'
    el('play').hidden=true
    throw error
  }
})()
renderer.setPixelRatio(Math.min(1.5,devicePixelRatio))
renderer.shadowMap.enabled=true
renderer.shadowMap.type=T.PCFShadowMap
renderer.shadowMap.autoUpdate=false
renderer.toneMapping=T.ACESFilmicToneMapping
renderer.toneMappingExposure=1.09
const scene=new T.Scene()
const camera=new T.PerspectiveCamera(39,1,.012,110)
const controls=new OrbitControls(camera,canvas)
controls.minDistance=.18
controls.maxDistance=8
controls.maxPolarAngle=1.565
controls.enableDamping=false
controls.zoomSpeed=.72
const surfaces=patterns(),ao=occlusion(),graphics=createGraphics()
const palette=createMaterials({size:256,debug:state.debug})
const rows=new Map(),factories=new Map()
let deck,house,distance,lights,cycles,action,jet,landing,dirty=false,raf=0,last=-Infinity,playing=false,time=0,start=0,frames=0
// The item's strip plate and the part of the frame left above the dock.
let picture=null,gap={top:1,bottom:-1}
const ui=panel(state,rows,{view:go,seek,commit:()=>{clearTimeout(writeTimer);play(false)},item:showItem,
  picture:()=>picture?.kind===state.item?picture.url:null})
let transition,explicitTime=moment!==null,noticeTimer,noticeUntil=0,loading=0,version=0,dead=false
function notice(text) {
  clearTimeout(noticeTimer)
  el('status').textContent=text
  noticeUntil=performance.now()+1800
  noticeTimer=setTimeout(()=>{el('status').textContent=''},1800)
}
function writeURL(at=time) {
  const q=new URLSearchParams()
  for (const key of ['site','seed','stage','slope','view']) q.set(key,state[key])
  if (state.item) q.set('item',state.item)
  if (at>0||explicitTime) q.set('time',Number(at.toFixed(2)))
  if (state.wet) q.set('weather','wet')
  if (state.lod!=='near') q.set('lod',state.lod)
  if (state.debug!=='beauty') q.set('debug',state.debug)
  if (clean) q.set('clean','1')
  if (query.get('motion')==='off') q.set('motion','off')
  history.replaceState(null,'','?'+q)
}
let lastWrite=-Infinity,writeTimer
function updateAddress() {
  const now=performance.now()
  clearTimeout(writeTimer)
  if (now-lastWrite>135) {writeURL();lastWrite=now}
  else writeTimer=setTimeout(()=>writeURL(),145)
}
function sync() {
  const loc=locations[state.site]
  document.title='AlltagJS · '+loc.name
  el('slope').value=state.slope
  el('degrees').value=state.slope+'°'
  el('seed').value=state.seed
  for (const button of el('view').querySelectorAll('button')) {
    button.setAttribute('aria-pressed',String(button.dataset.view===(views.includes(state.view)?state.view:'detail')))
  }
  el('weather-text').textContent=state.wet?'Wet':'Sun'
  el('weather-icon').innerHTML=state.wet?'<svg viewBox="0 0 24 24"><path d="M5 15a4.5 4.5 0 010-9 6 6 0 0111.5 1 4 4 0 012 8M8 16l-2 4m7-4-2 4m7-4-2 4"/></svg>':'<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4.3"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2"/></svg>'
  ui.sync()
  for (const button of document.querySelectorAll('[data-stage],[data-site]')) {
    if (button.dataset.stage) button.textContent=loc.actions[stageIndex(button.dataset.stage)]
    button.setAttribute('aria-pressed',String(button.dataset.stage===state.stage||button.dataset.site===state.site))
  }
  writeURL()
}
// Leave the item view rather than fail the whole scene.
function abandon(text) {
  state.item=null
  notice(text)
  sync()
  return locationPlan(state)
}
function scenePlan() {
  const plan=locationPlan(state)
  return state.item&&plan.rejected.some(r=>r.id===ITEM)?abandon('No room for this object at the gate'):plan
}
// Only the requested collection's emitter loads for an item.
async function itemModel(plan) {
  const row=plan.placed.find(r=>r.id===ITEM)
  if (!row) return {plan,built:null}
  try {return {plan,built:await loadObject(row.plan,{materials:palette,lod:state.lod,graphics})}}
  catch (e) {
    console.error(e)
    return {plan:abandon('This object could not be loaded'),built:null}
  }
}
function forget(id) {
  const rec=rows.get(id)
  rec.print?.dispose()
  rec.model.dispose()
  rec.root.removeFromParent()
  rows.delete(id)
  if (id===ITEM) {picture=null;limits()}
}
function place(plan=scenePlan(),built=null) {
  if (plan.rejected.length) throw Error('No safe place for '+JSON.stringify(plan.rejected))
  const ids=new Set(),cleared=plan.placed.some(r=>r.cleared),alone=plan.placed.find(r=>r.alone)
  for (const row of plan.placed) {
    const {id,plan:p}=row
    ids.add(id)
    let rec=rows.get(id)
    // Another kind, a prepared item model or a rerouted hose replaces the record.
    if (rec&&(rec.model.plan.kind!==p.kind||id===ITEM&&built||
      p.kind==='hose'&&JSON.stringify(p.measures.path)!==JSON.stringify(rec.model.plan.measures.path))) {
      forget(id)
      rec=null
    }
    if (!rec) {
      const model=id===ITEM?built:factories.get(p.family)(p,{materials:palette,lod:state.lod,graphics})
      if (!model) continue
      if (id===ITEM) built=null
      const root=new T.Group()
      root.name='placement.'+id
      root.add(model.group)
      scene.add(root)
      const [x,,z]=p.size,lift=row.base??0
      const [cx,cz,w,d]=row.shade??[0,0,x*1.72,z*1.23]
      const shadow=ao.add(root,cx,cz,w,d,id==='cart'?.32:.46)
      shadow.position.y+=lift
      const feet=model.pose.contacts.map(c=>ao.add(root,0,0,Math.max(.09,c.radius*5),Math.max(.09,c.radius*5),.64))
      rec={root,model,shadow,feet,lift,shadowZ:cz}
      if (id==='cart') rec.print=tyrePrint(root,p.seed)
      rows.set(id,rec)
    }
    rec.row=row
    rec.root.visible=!cleared||id===ITEM
    rec.root.matrixAutoUpdate=false
    rec.root.matrix.fromArray(row.matrix)
    rec.root.matrixWorldNeedsUpdate=true
    rec.model.setState(p.state)
    if (id===ITEM) rec.bounds??=sweep(rec.model)
    rec.print?.draw(0,0)
    contact(rec)
  }
  // A record the plan no longer lists, such as a closed item, leaves the scene.
  for (const id of [...rows.keys()]) if (!ids.has(id)) forget(id)
  built?.dispose()
  house.visible=distance.visible=!alone
  deck.userData.open(!!alone)
  lights.reach(alone?Math.max(...alone.plan.size)*.75:undefined)
  house.position.y=grades(state.slope)*({yard:-1.55,gate:-1.97,stop:-2.867})[state.site]
  if (house.userData.opposite) house.userData.opposite.position.y=grades(state.slope)*(8.26+2.867)
  distance.position.y=grades(state.slope)*4.88
  distance.userData.updateSlope?.(state.slope)
  deck.rotation.x=state.slope*Math.PI/180
  action?.reset()
  if (state.site==='gate') {
    action??=weighPan(rows.get('scales'),palette,surfaces,state.seed)
    jet??=pumpJet(rows.get('pump'),rows.get('catch'),state.seed)
    jet.reset()
  }
  if (state.site==='yard') {
    action??=shower(rows.get('water'),state.seed,deck,landing)
  }
  if (state.site==='stop') {
    cycles??=bicycles(rows.get('bikes'),palette,surfaces)
    cycles.b.root.visible=state.stage!=='break'
    cycles.b.park(0)
  }
  renderer.shadowMap.needsUpdate=true
  ui.update(0)
}
function contact(rec) {
  const {model,feet,shadow,row,lift=0}=rec
  const onFloor=row.mode!=='hung'&&row.mode!=='mounted'
  shadow.visible=onFloor&&row.id!=='hose'
  if (row.id==='water') shadow.scale.y=1-model.state.tilt*.54
  shadow.position.z=(rec.shadowZ??0)+(model.state.distance??0)
  model.pose.contacts.forEach(({active,role,position:p},i)=>{
    const foot=feet[i]
    if (!foot) return
    foot.visible=active&&onFloor&&role==='ground'
    foot.position.set(p[0],lift+.0012,p[2])
  })
}
function clear() {
  action?.dispose()
  action=null
  jet?.dispose()
  jet=null
  cycles?.dispose()
  cycles=null
  for (const {model,root,print} of rows.values()) {
    print?.dispose()
    model.dispose()
    root.removeFromParent()
  }
  rows.clear()
  picture=null
  if (house) {drop(house);drop(deck);drop(distance);lights.dispose()}
}
async function world(playOnce=false) {
  const ticket=++version
  loading=ticket
  const draft=scenePlan()
  // Scene rows are core kinds: load each family's core emitters only, from the
  // cache that loadObject shares, so no supplemental geometry is fetched here.
  const required=new Set(draft.placed.filter(r=>r.id!==ITEM).map(r=>r.plan.family))
  await Promise.all([...required].filter(family=>!factories.has(family))
    .map(async family=>factories.set(family,await coreBuilder(family))))
  const {plan,built}=await itemModel(draft)
  if (ticket!==version||dead) {built?.dispose();return}
  clear()
  palette.setWetness(state.wet?.89:0)
  lights=sky(scene,state.wet)
  deck=paving(scene,surfaces,state.seed,state.wet,state.site)
  landing=state.wet||state.site==='yard'?film(deck,state.wet,state.site):null
  distance=valley(scene,palette,surfaces,state.seed,state.site)
  const buildHouse={yard:courtyard,gate,stop:stopStreet}[state.site]
  house=buildHouse(scene,palette,surfaces,state.seed)
  if (state.site==='yard') {
    courtyardVine(house,palette,surfaces,state.seed)
    flowers(house,palette,surfaces,state.seed)
  }
  if (state.site==='gate') {
    flowers(house,palette,surfaces,state.seed,[2.229,1.209,-1.837],2)
    flowers(house,palette,surfaces,state.seed,[.103,1.018,-6.387])
  }
  if (state.site==='stop') {
    asphalt(deck,palette,surfaces,state.seed)
    flowers(house,palette,surfaces,state.seed,[3.507,.963,-2.712])
    flowers(house,palette,surfaces,state.seed,[-3.215,3.263,-2.712],2)
  }
  grit(deck,palette,surfaces,state.seed)
  place(plan,built)
  loading=0
  dirty=false
  const run=playOnce&&autoPlay&&state.view==='walk'
  size()
  if (run) animate(0)
  else if (ticket===1&&moment!==null) {
    time=moment
    animate(time)
    writeURL()
  }
  draw()
  portrait()
  if (performance.now()>=noticeUntil) el('status').textContent=''
  if (run) play(true)
}
// Switch the item on the table without rebuilding the yard.
async function swap(from) {
  const ticket=++version
  loading=ticket
  const {plan,built}=await itemModel(scenePlan())
  if (ticket!==version||dead) {built?.dispose();return}
  loading=0
  dirty=false
  place(plan,built)
  focus()
  if (from&&cinematic) {
    fly(from)
    transition?.(performance.now())
  }
  draw()
  portrait()
}
// Paint the strip plate from the item's own posed model, then restore the frame.
function portrait() {
  const rec=rows.get(ITEM)
  if (!rec?.bounds||clean) return
  const kind=rec.model.plan.kind
  try {
    const url=miniature(renderer,scene,rec.root,rec.bounds,itemInfo(kind).view)
    picture=url?{kind,url}:null
  } catch (e) {
    console.error(e)
    picture=null
  }
  ui.sync()
  draw()
}
function look(position,target,fov) {
  camera.position.fromArray(position)
  controls.target.fromArray(target)
  camera.fov=fov
  camera.updateProjectionMatrix()
  camera.lookAt(controls.target)
  controls.update()
}
function limits(near=.18,far=8) {
  controls.minDistance=near
  controls.maxDistance=far
}
// Frame the item's swept bounds with the real camera and the window above the
// dock. The orbit floor then follows the signed distance to those bounds.
// A static item's view turns about the target at a fixed distance; the lens
// widens only as far as the turned item needs.
function itemShot(turn=0) {
  const rec=rows.get(ITEM)
  if (!rec?.bounds) return null
  const {view,moving}=itemInfo(rec.model.plan.kind)
  const aspect=camera.aspect,fov=aspect<1?Math.min(58,36/Math.max(.62,aspect)):36
  const options={aspect,fov,...gap,near:camera.near,spin:moving?0:sway,room:rec.row.room}
  const s=frame(rec.bounds,rec.root.matrix,view,options)
  limits(.02,Math.max(8,s.distance*2))
  if (!turn) return [s.eye,s.target,fov]
  const center=new T.Vector3(...s.target)
  const eye=new T.Vector3(...s.eye).sub(center).applyAxisAngle(UP,turn).add(center)
  return [eye.toArray(),s.target,lens(rec.bounds,rec.root.matrix,s,turn,options)]
}
function focus(moment=time) {
  if (loading) return
  const detail=!views.includes(state.view)
  gap={top:1,bottom:-1}
  if (!clean&&!document.body.classList.contains('quiet')) {
    const edge=el('dock').getBoundingClientRect().top
    const offset=Math.min(.18*innerHeight,(innerHeight-edge)*(detail?.476:.28))
    camera.setViewOffset(innerWidth,innerHeight,0,offset,innerWidth,innerHeight)
    gap={top:1-2*offset/innerHeight,bottom:Math.min(-.15,1-2*(edge+offset)/innerHeight)}
  } else camera.clearViewOffset()
  if (state.item) {
    const s=itemShot()
    if (s) look(...s)
    return
  }
  limits()
  look(...shot(state,camera.aspect,rows,moment))
}
// Interpolate the orbit target, distance and direction separately. A straight
// line between opposite camera positions would travel through the subject.
function fly(from) {
  const end=camera.position.clone().sub(controls.target)
  const target=controls.target.clone(),fov=camera.fov
  const gap=target.distanceTo(from.target)
  const reach=from.eye.length(),near=end.length()
  if(gap>3.9||reach<.1||near<.1)return
  const rotate=new T.Quaternion().setFromUnitVectors(from.eye.normalize(),end.normalize())
  const turn=new T.Quaternion(),eye=new T.Vector3(),at=new T.Vector3()
  const start=performance.now(),lift=Math.min(.59,gap*.21)
  transition=t=>{
    const f=ease((t-start)/510),arc=4*f*(1-f)
    turn.identity().slerp(rotate,f)
    at.lerpVectors(from.target,target,f)
    eye.copy(from.eye).applyQuaternion(turn).multiplyScalar(reach+(near-reach)*f+arc*lift).add(at)
    eye.y+=arc*lift*.52
    look(eye.toArray(),at.toArray(),from.fov+(fov-from.fov)*f)
    if(f===1)transition=null
    else request()
  }
  request()
}
const snapshot=()=>({eye:camera.position.clone().sub(controls.target),target:controls.target.clone(),fov:camera.fov})
function animate(t) {
  if (state.item) {
    // A moving item works its controls on the ruler; a static one turns the view.
    const rec=rows.get(ITEM)
    if (rec&&itemInfo(rec.model.plan.kind).moving) {
      rec.model.setState(itemPose(rec.row.plan,t))
      contact(rec)
      renderer.shadowMap.needsUpdate=true
    } else if (rec) {
      const s=itemShot(turnAt(t))
      if (s) look(...s)
    }
    ui.update(t)
    return
  }
  if (inspection.has(state.view)) {
    const [eye,at,fov]=shot(state,camera.aspect,rows),center=new T.Vector3(...at)
    const turn=Math.sin(t/duration*Math.PI*2)*(state.view==='poster'?105:28)*Math.PI/180
    const orbit=new T.Vector3(...eye).sub(center).applyAxisAngle(new T.Vector3(0,1,0),turn).add(center)
    look(orbit.toArray(),at,fov)
  } else actuate(state,rows,cycles,t)
  if (state.view==='scale'||state.view==='can') action.update(t)
  if (state.view==='pump') jet.update(t)
  ui.update(t)
  if (['wheel','barrow','cart','can','chair','pump'].includes(state.view)) focus(t)
  for (const rec of rows.values()) contact(rec)
  renderer.shadowMap.needsUpdate=true
}
function play(on) {
  if (loading&&on) return
  if (on&&transition) {transition=null;focus()}
  playing=on
  if (on) {
    if (time>=duration) time=0
    clearTimeout(writeTimer)
    start=performance.now()-time*1000
  }
  el('play').setAttribute('aria-pressed',String(on))
  const verb=on?'Pause':time>0&&time<duration?'Continue':'Play'
  el('play').setAttribute('aria-label',verb+' · '+selection(state).action)
  el('play').title=verb+' · Space'
  if (!on&&(time>0||explicitTime)) writeURL()
  request()
}
function seek(value) {
  if (loading||!rows.size) return
  transition=null
  explicitTime=true
  time=value
  if (playing) play(false)
  animate(time)
  updateAddress()
  request()
}
function go(name) {
  if(loading)return
  const from=snapshot()
  // Any scene view closes an item view, including the table under it.
  const leaving=!!state.item
  const wasMoving=playing||time>0||explicitTime
  const previous=state.view
  const retain=!leaving&&wasMoving&&selection(state).view===selection({...state,view:name}).view
  state.item=null
  state.view=name
  transition=null
  if(document.body.classList.contains('adjust'))el('adjust').click()
  if(!retain){time=0;explicitTime=false}
  play(false)
  if(leaving||!retain&&wasMoving)place()
  sync()
  focus()
  ui.update(time)
  if(cinematic&&(name!==previous||leaving))fly(from)
}
// Step to another item. Only its model is built; the yard stays as it is.
function showItem(kind) {
  if (loading||!kind||kind===state.item&&rows.get(ITEM)?.model.plan.kind===kind) return
  const from=snapshot()
  if (document.body.classList.contains('adjust')) el('adjust').click()
  state.item=kind
  state.view='table'
  transition=null
  time=0
  explicitTime=false
  play(false)
  sync()
  swap(from).catch(error)
}
function draw() {
  renderer.render(scene,camera)
  frames++
  canvas.dataset.ready='true'
  el('still')?.remove()
}
function request() {
  if (!raf&&!loading&&!dead) raf=requestAnimationFrame(tick)
}
function tick(t) {
  raf=0
  if (loading||dead) return
  if (t-last<1000/30-.45) {request();return}
  last=t
  if (dirty) {place();dirty=false;focus()}
  if (transition) transition(t)
  if (playing) {
    time=clamp((t-start)*.001,0,duration)
    animate(time)
    if (time>=duration) play(false)
    else request()
  }
  draw()
}
function error(e) {
  loading=0
  el('play').hidden=true
  el('status').textContent=e.message
  console.error(e)
}
function change(full=false,playOnce=false) {
  transition=null
  explicitTime=false
  time=0
  play(false)
  sync()
  if (full||loading) {
    delete canvas.dataset.ready
    world(playOnce).catch(error)
  } else if (state.item&&rows.get(ITEM)?.model.plan.kind!==state.item) swap().catch(error)
  else {
    dirty=true
    request()
  }
}
function size() {
  transition=null
  renderer.setSize(innerWidth,innerHeight,false)
  camera.aspect=innerWidth/innerHeight
  focus()
  request()
}
controls.addEventListener('change',request)
controls.addEventListener('change',()=>{
  const rec=state.item&&rows.get(ITEM)
  if (rec?.bounds) controls.minDistance=clearance(rec.bounds,rec.root.matrix,controls.target,camera.position,camera.near)
})
controls.addEventListener('start',()=>{transition=null})
el('sites').onclick=e=>{
  const site=e.target.closest('button')?.dataset.site
  if (!site) return
  const next=state.site!==site
  if(next) {
    state.site=site
    state.stage='work'
    state.slope=site==='yard'?4:0
  }
  state.view='walk'
  state.item=null
  change(next,true)
}
el('stage').onclick=e=>{if(e.target.dataset.stage){state.stage=e.target.dataset.stage;change()}}
el('slope').oninput=e=>{state.slope=Number(e.target.value);change()}
el('weather').onclick=()=>{state.wet=!state.wet;change(true)}
el('view').onclick=e=>{
  const option=e.target.closest('button')?.dataset.view
  if (!option) return
  if(option==='detail'&&!views.includes(state.view))ui.step(1)
  else go(option==='detail'?selection(state).view:option)
}
el('seed').onchange=e=>{state.seed=clamp(Math.round(Number(e.target.value)||0),0,4294967295);change(true)}
el('shuffle').onclick=()=>{state.seed=(state.seed+1)>>>0;change(true)}
el('play').onclick=()=>play(!playing)
picking(canvas,state,rows,camera,go,controls,seek)
el('toggle').onclick=()=>{
  document.body.classList.toggle('quiet')
  focus();request()
}
el('share').onclick=async()=>{writeURL();try{await navigator.clipboard.writeText(location.href);notice('Scene link copied')}catch{notice('Copy the address from your browser')}}
addEventListener('keydown',e=>{
  // Escape has no native use on these controls, so it always returns to the
  // site view, even with #next or a slider still focused. Held keys act once.
  if (e.key==='Escape') {if (!e.repeat) go('walk');return}
  if (/INPUT|SELECT|BUTTON/.test(e.target.tagName)) return
  if (e.key==='ArrowRight') ui.step(1)
  if (e.key==='ArrowLeft') ui.step(-1)
  if (e.key.toLowerCase()==='h') el('toggle').click()
  if (e.key===' ') {e.preventDefault();play(!playing)}
})
addEventListener('resize',size)
function dispose() {
  dead=true
  cancelAnimationFrame(raf)
  controls.dispose()
  clear()
  ao.dispose();surfaces.dispose();graphics.dispose();palette.dispose()
  renderer.dispose()
}
addEventListener('pagehide',e=>{if(!e.persisted)dispose()})
try {
  sync()
  play(false)
  await world(true)
  if (inspect) window.study={state,rows,scene,renderer,camera,controls,draw,focus,animate,play,look,change,
    get frames(){return frames}}
} catch(e) {error(e)}
