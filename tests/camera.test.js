import test from 'node:test'
import assert from 'node:assert/strict'
import { Vector3 } from 'three'
import { angles, flight, impact, orbit, pose, solid, space } from '../demo/camera.js'
import { hallRoom, hallView, views } from '../demo/hall/camera.js'
import { replayOld, stress } from '../tools/camera-check.mjs'
import { shot } from '../tools/cycles/camera.mjs'

test('the previous studio camera crosses a façade in two level drags',()=>{
  for (const site of ['yard','gate','stop']) assert.throws(()=>replayOld(site),/crossed facade/)
})

test('swept spheres catch a thin leaf between clear endpoints and round box corners',()=>{
  const slab=solid('leaf',[0,0,0],[.01,2,2])
  const cast=(y,z,r=.1)=>impact(new Vector3(-5,y,z),new Vector3(5,y,z),slab,r)
  assert.ok(Math.abs(cast(0,0)-.4895)<1e-8)
  assert.equal(cast(1.09,1.09),Infinity)
  assert.ok(Math.abs(cast(1.06,1.06)-(4.995-Math.sqrt(.01-2*.06**2))/10)<1e-8)
  const rail=solid('rail',[0,0,0],[5,.025,.02],[0,.78,.2])
  assert.ok(impact(new Vector3(0,2,0),new Vector3(0,-2,0),rail,.035)<.5)
  assert.equal(impact(new Vector3(0,2,0),new Vector3(0,1.9,0),rail,.035),Infinity)
})

test('the orbit resists at the limit and reverses immediately',()=>{
  const room=space([-8,0,-8,8,8,8],[])
  const rig=orbit(pose([0,2,4],[0,1,0],39),[.25,.25,.6,1.5,.04],room,.04)
  rig.move({yaw:.2})
  assert.ok(rig.offset.yaw<.2)
  rig.move({yaw:100})
  rig.move({yaw:-.01})
  assert.ok(rig.offset.yaw<.241)
  assert.ok(angles(rig.current)[2]>4)
})

test('a shot that follows the action keeps the look within its limits and off the walls',()=>{
  const limits=[.25,.25,.6,1.5,.04],still={yaw:0,pitch:0,zoom:0,x:0,y:0}
  const open=space([-8,0,-8,8,8,8],[])
  const rig=orbit(pose([0,2,4],[0,1,0],39),limits,open,.04)
  const plain=rig.current
  assert.ok(rig.carry(still).eye.distanceTo(plain.eye)<1e-9)
  rig.carry({...still,yaw:.1})
  assert.ok(Math.abs(rig.offset.yaw-.1)<1e-9)
  rig.carry({...still,yaw:9})
  assert.equal(rig.offset.yaw,.25)
  const tight=space([-8,0,-8,.4,8,8],[])
  const near=orbit(pose([0,2,4],[0,1,0],39),limits,tight,.04)
  near.carry({...still,yaw:.25})
  assert.ok(near.offset.yaw>.05&&near.offset.yaw<.25)
  assert.ok(near.current.eye.x<.4)
})

test('the starting camera matches the final trailer frame, with continuous rides to the workpieces',()=>{
  const room=hallRoom(),home=hallView('hall',16/9,room),film=shot('film',899/30).camera
  assert.ok(home.base.eye.distanceTo(film.position)<1e-8)
  assert.ok(Math.abs(home.base.fov-film.fov)<1e-8)
  const axis=home.base.target.clone().sub(home.base.eye).normalize()
  assert.ok(axis.distanceTo(film.getWorldDirection(new Vector3()))<1e-8)
  for (const name of views.slice(1)) {
    const end=hallView(name,16/9,room)
    for (const sign of [-1,1]) {
      const start=home.move({yaw:sign,pitch:-sign,x:sign,y:sign,zoom:sign})
      const goal=end.move({yaw:-sign,pitch:sign,zoom:-sign})
      assert.ok(flight(start,end.base,room,.035,true),name+' approach')
      assert.ok(flight(goal,home.base,room,.035,true),name+' return')
    }
  }
})

for (const site of ['yard','gate','stop','hall']) test(site+' contains 20,000 mixed camera inputs',()=>{
  const result=stress(site)
  const {drag,wheel,pan,pinch,view,rail}=result
  assert.equal(drag+wheel+pan+pinch+view,20000)
  assert.ok(Math.min(drag,wheel,pan,pinch,view)>1000)
  assert.ok(rail>0)
  assert.ok(result.minClearance>=.035)
})
