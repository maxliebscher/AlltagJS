import * as T from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { createMaterials } from '../src/materials.js'
import { createGraphics } from '../src/signs.js'
import { loadFamily } from '../src/lazy.js'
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

const el=id=>document.getElementById(id)
const query=new URLSearchParams(location.search)
const param=(key,values)=>values.includes(query.get(key))?query.get(key):values[0]
const site=param('site',Array.from(el('sites').children,b=>b.dataset.site))
const clamp=(n,lo,hi)=>Math.max(lo,Math.min(hi,n))
const int=(key,fallback,min,max)=>query.has(key)&&Number.isFinite(Number(query.get(key)))?clamp(Math.round(Number(query.get(key))),min,max):fallback
const state={site,stage:param('stage',['work','break','tidy']),slope:int('slope',site==='yard'?4:0,-8,12),seed:int('seed',1981,0,4294967295),
  wet:query.get('weather')==='wet',view:param('view',[...views,...Object.keys(locations[site].details)]),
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
const ui=panel(state,rows,{view:go,seek,commit:()=>{clearTimeout(writeTimer);play(false)}})
let transition,explicitTime=moment!==null,noticeTimer,loading=0,version=0,dead=false
function notice(text) {
  clearTimeout(noticeTimer)
  el('status').textContent=text
  noticeTimer=setTimeout(()=>{el('status').textContent=''},1800)
}
function writeURL(at=time) {
  const q=new URLSearchParams()
  for (const key of ['site','seed','stage','slope','view']) q.set(key,state[key])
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
function place(plan=locationPlan(state)) {
  if (plan.rejected.length) throw Error('No safe place for '+JSON.stringify(plan.rejected))
  for (const row of plan.placed) {
    const {id,plan:p}=row
    let rec=rows.get(id)
    if (p.kind==='hose'&&rec&&JSON.stringify(p.measures.path)!==JSON.stringify(rec.model.plan.measures.path)) {
      rec.model.dispose()
      rec.root.removeFromParent()
      rec=null
    }
    if (!rec) {
      const model=factories.get(p.family)(p,{materials:palette,lod:state.lod,graphics})
      const root=new T.Group()
      root.name='placement.'+id
      root.add(model.group)
      scene.add(root)
      const [x,,z]=p.size
      const shadow=ao.add(root,0,0,x*1.72,z*1.23,id==='cart'?.32:.46)
      const feet=model.pose.contacts.map(c=>ao.add(root,0,0,Math.max(.09,c.radius*5),Math.max(.09,c.radius*5),.64))
      rec={root,model,shadow,feet}
      if (id==='cart') rec.print=tyrePrint(root,p.seed)
      rows.set(id,rec)
    }
    rec.row=row
    rec.root.matrixAutoUpdate=false
    rec.root.matrix.fromArray(row.matrix)
    rec.root.matrixWorldNeedsUpdate=true
    rec.model.setState(p.state)
    rec.print?.draw(0,0)
    contact(rec)
  }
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
  const {model,feet,shadow,row}=rec
  const onFloor=row.mode!=='hung'&&row.mode!=='mounted'
  shadow.visible=onFloor&&row.id!=='hose'
  if (row.id==='water') shadow.scale.y=1-model.state.tilt*.54
  shadow.position.z=model.state.distance??0
  model.pose.contacts.forEach(({active,role,position:p},i)=>{
    const foot=feet[i]
    foot.visible=active&&onFloor&&role==='ground'
    foot.position.set(p[0],.0012,p[2])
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
  if (house) {drop(house);drop(deck);drop(distance);lights.dispose()}
}
async function world(playOnce=false) {
  const ticket=++version
  loading=ticket
  const plan=locationPlan(state)
  const required=new Map(plan.placed.map(r=>[r.plan.family,r.plan.kind]))
  for (const [family,kind] of required) {
    if (!factories.has(family)) factories.set(family,(await loadFamily(kind)).buildObject)
  }
  if (ticket!==version||dead) return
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
  place(plan)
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
  el('status').textContent=''
  if (run) play(true)
}
function look(position,target,fov) {
  camera.position.fromArray(position)
  controls.target.fromArray(target)
  camera.fov=fov
  camera.updateProjectionMatrix()
  camera.lookAt(controls.target)
  controls.update()
}
function focus(moment=time) {
  if (loading) return
  const detail=!views.includes(state.view)
  if (!clean&&!document.body.classList.contains('quiet')) {
    const offset=Math.min(.18*innerHeight,(innerHeight-el('dock').getBoundingClientRect().top)*(detail?.476:.28))
    camera.setViewOffset(innerWidth,innerHeight,0,offset,innerWidth,innerHeight)
  } else camera.clearViewOffset()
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
function animate(t) {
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
  const from={eye:camera.position.clone().sub(controls.target),target:controls.target.clone(),fov:camera.fov}
  const wasMoving=playing||time>0||explicitTime
  const previous=state.view
  const retain=wasMoving&&selection(state).view===selection({...state,view:name}).view
  state.view=name
  transition=null
  if(document.body.classList.contains('adjust'))el('adjust').click()
  if(!retain){time=0;explicitTime=false}
  play(false)
  if(!retain&&wasMoving)place()
  sync()
  focus()
  ui.update(time)
  if(cinematic&&name!==previous)fly(from)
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
  } else {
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
  if (/INPUT|SELECT|BUTTON/.test(e.target.tagName)) return
  if (e.key==='ArrowRight') ui.step(1)
  if (e.key==='ArrowLeft') ui.step(-1)
  if (e.key==='Escape') go('walk')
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
