import test,{after} from 'node:test'
import assert from 'node:assert/strict'
import { BufferGeometry, PerspectiveCamera, Vector2 } from 'three'
import { WebGLPrograms } from 'three/src/renderers/webgl/WebGLPrograms.js'
import { rehearse } from '../demo/hall/warm.js'
import { tour, views } from '../demo/hall/camera.js'
import { targets } from '../demo/hall/picking.js'
import { workings } from '../demo/hall/actions.js'
import { hallKeys } from '../demo/keys.js'
import { buildHall } from '../demo/hall/scene.js'

// Exercise the same live meshes, raycaster, projection and clock without GL.
const set=await buildHall({textureSize:0,load:()=>[]})
const {actors}=set,work=workings(actors)
after(()=>{work.dispose();set.dispose()})
const step=n=>{for(let i=0;i<n;i++)work.tick(1/120);set.scene.updateMatrixWorld(true)}
function viewer(width=1920,height=1080) {
  const camera=new PerspectiveCamera(35,width/height,.008,96)
  const route=tour(camera)
  const {project,pick}=targets(actors,camera,work,()=>({width,height}))
  return {camera,route,project,pick,point:(id,part)=>project(work.point(id,part))}
}

test('the loader draws real lettering, reuses the first-strike program and restores the hall',()=>{
  const models=[...actors.values()].map(a=>a.model)
  const ink=actors.get('typewriter').group.getObjectByName('typed line')
  const snapshot=JSON.stringify(models.map(m=>m.state))
  // Use the installed renderer's actual key builder, without a GPU context.
  const programs=WebGLPrograms({getRenderTarget:()=>null,state:{buffers:{depth:{getReversed:()=>false}}},
    shadowMap:{enabled:true}},{get:()=>null},{has:()=>false},{precision:'highp'},{},{})
  const lights={directional:[{}],point:[{},{}],spot:[],spotLightMap:[],rectArea:[],hemi:[],
    directionalShadowMap:[{}],spotShadowMap:[],pointShadowMap:[]}
  const cacheKey=object=>programs.getProgramCacheKey(programs.getParameters(
    ink.material,lights,[{}],set.scene,object,[]))
  const key=cacheKey(ink),geometry=ink.geometry
  const empty=new BufferGeometry()
  assert.notEqual(cacheKey({geometry:empty}),key,'an untyped empty buffer selects a different shader')
  empty.dispose()
  let draws=0
  rehearse(actors,work.writer,()=>{
    draws++
    assert.ok(ink.visible&&ink.geometry.drawRange.count>0)
    assert.equal(cacheKey(ink),key)
    assert.notEqual(JSON.stringify(models.map(m=>m.state)),snapshot)
  })
  assert.equal(draws,1)
  assert.equal(ink.geometry,geometry)
  assert.equal(ink.geometry.drawRange.count,0)
  assert.equal(ink.visible,false)
  assert.equal(work.writer.text,'')
  assert.equal(work.active,false)
  assert.equal(JSON.stringify(models.map(m=>m.state)),snapshot)
  const fail=()=>{throw Error('lost context')}
  assert.throws(()=>rehearse(actors,work.writer,fail),/lost context/)
  assert.equal(ink.visible,false)
  assert.equal(JSON.stringify(models.map(m=>m.state)),snapshot)
})

test('the first shot picks every mechanism and every approach returns to the same eye',()=>{
  const {camera,route,pick,point}=viewer()
  const origin=camera.position.clone()
  for (const id of views.slice(1)) {
    assert.equal(pick(point(id),'hall')?.name,id)
    for (const [view,start] of [[id,0],['hall',2000]]) {
      assert.ok(route.focus(view,start))
      for (let t=start;t<=start+2000;t+=20) {
        route.tick(t)
        assert.equal(route.rig.room.sweep(camera.position,camera.position,.035),undefined)
      }
      assert.equal(route.moving,false)
    }
    assert.ok(camera.position.distanceTo(origin)<1e-8)
  }
})

test('touch-sized hit areas work at each phone close-up and Escape can interrupt the watch ride',()=>{
  const {route,point,pick}=viewer(390,844)
  for (const id of views.slice(1)) {
    assert.ok(route.focus(id,0,true))
    const pt=point(id)
    assert.ok(pt.x>0&&pt.y>0&&pt.x<390&&pt.y<844)
    assert.equal(pick(pt,id,true)?.name,id)
    assert.ok(route.focus('hall',0,true))
  }
  for (let t=0;t<1780;t+=45) {
    route.focus('pocketWatch',0)
    route.tick(t)
    assert.ok(route.focus('hall',t),'interrupted at '+t)
    route.tick(t+2000)
    assert.equal(route.name,'hall')
  }
})

test('the watch follows a drag, latches, shuts and releases the render clock',()=>{
  const id='pocketWatch',{route,point,pick,project}=viewer()
  route.focus(id,0,true)
  const p=point(id),gesture=work.begin(id,pick(p,id).hit,p,project)
  gesture.move(new Vector2(p.x-244,p.y-276))
  assert.ok(actors.get(id).model.state.lid>.5)
  gesture.end(false)
  step(85)
  assert.equal(actors.get(id).model.state.lid,1)
  assert.ok(!work.active)
  work.press(id,' ')
  step(85)
  assert.equal(actors.get(id).model.state.lid,0)
  assert.ok(!work.active)
})

test('the crank tracks the pointer, driving a 2:1 counter-rotation',()=>{
  const id='gearPair',{route,point,pick,project}=viewer()
  route.focus(id,0,true)
  const p=point(id),axis=point(id,'axle'),gesture=work.begin(id,pick(p,id).hit,p,project)
  gesture.move(p.clone().rotateAround(axis,Math.PI/4))
  const {model}=actors.get(id)
  assert.ok(Math.abs(model.state.turn-.125)<1e-6)
  assert.ok(Math.abs(model.pose.rigs.wheel.x[1]+Math.SQRT1_2)<1e-6)
  assert.ok(Math.abs(model.pose.rigs.pinion.x[1]-1)<1e-6)
  assert.equal(work.active,false)
})

test('typing prints actual input, depresses its key, moves the carriage and returns it',()=>{
  const id='typewriter',{route,point,pick,project}=viewer()
  route.focus(id,0,true)
  const {model}=actors.get(id)
  const ink=model.group.getObjectByName('typed line'),buffer=ink.geometry.attributes.position
  assert.equal(work.writer.keys.size,41)
  const a=work.writer.keys.get('A'),start=model.state.carriage
  const p=point(id,'A')
  work.begin(id,pick(p,id).hit,p,project).tap()
  step(9)
  assert.ok(model.state.key>.9)
  assert.ok(a.vertices.some(([v,i,y])=>v.getY(i)<y-.009))
  assert.equal(work.writer.text,'A')
  step(13)
  assert.ok(model.state.carriage>start)
  assert.ok(a.vertices.every(([v,i,y])=>v.getY(i)===y))
  for (const ch of ['B','C','Backspace','Enter','G','O']) assert.ok(work.press(id,ch))
  step(200)
  assert.equal(work.writer.text,'AB\nGO')
  assert.equal(model.state.key,0)
  assert.equal(ink.geometry.attributes.position,buffer)
  assert.ok(ink.geometry.drawRange.count>20&&ink.geometry.drawRange.count<=buffer.count)
  assert.ok(!work.active)
})

test('keydown on the focused CANVAS prints on paper, without intercepting controls',()=>{
  const canvas=new EventTarget()
  canvas.tagName='CANVAS'
  const {route}=viewer()
  const id='typewriter'
  route.focus(id,0,true)
  const listener=hallKeys({route,press:k=>work.press(route.name,k)})
  const send=(target,key,extra={})=>{
    const event=Object.assign(new Event('keydown',{cancelable:true}),{key,...extra})
    target.dispatchEvent(event)
    assert.equal(event.target,target)
    return event.defaultPrevented
  }
  canvas.addEventListener('keydown',listener)
  for (const tagName of ['A','INPUT','BUTTON','SELECT','TEXTAREA']) {
    const field=Object.assign(new EventTarget(),{tagName})
    field.addEventListener('keydown',listener)
    assert.equal(send(field,'z'),false)
  }
  for (const mod of ['metaKey','altKey','ctrlKey','isComposing']) assert.equal(send(canvas,'z',{[mod]:true}),false)
  const before=work.writer.text
  for (const letter of 'hall') assert.equal(send(canvas,letter),true)
  step(120)
  assert.equal(work.writer.text,before+'HALL')
  assert.equal(work.active,false)
})

test('loose fruit transfers onto moving pans, balances and goes back home',()=>{
  const id='balanceScale',{route,point,pick,project}=viewer()
  route.focus(id,0,true)
  const {model,fruit}=actors.get(id),p=point(id,0)
  const hit=pick(p,id)
  assert.equal(hit.hit.object.userData.apple,0)
  const gesture=work.begin(id,hit.hit,p,project)
  gesture.move(point(id,'left'))
  gesture.end(false)
  step(330)
  assert.ok(model.state.tilt<.3)
  assert.ok(fruit[0].group.position.distanceTo(work.scale.spot('left',fruit[0]))<1e-6)
  assert.ok(work.press(id,'ArrowRight'))
  step(330)
  assert.equal(model.state.tilt,.5)
  for (const dir of ['ArrowLeft','ArrowRight']) {
    assert.ok(work.press(id,dir))
    step(330)
  }
  assert.ok(fruit.every(f=>f.group.position.equals(f.home)))
  assert.equal(model.state.tilt,.5)
  assert.ok(!work.active)
})

test('finder rows keep the height of their pictures',async()=>{
  const {readFile}=await import('node:fs/promises')
  const css=await readFile(new URL('../demo/hall.css',import.meta.url),'utf8')
  const rule=css.match(/#matches\{([^}]*)\}/)[1]
  // Buttons have min-height:0, so automatic rows would collapse to fit the box.
  assert.match(rule,/grid-auto-rows:max-content/)
})
