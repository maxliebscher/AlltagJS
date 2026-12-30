import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { PerspectiveCamera, Vector3 } from 'three'
import { kinds, planObject } from '../src/plan.js'
import { catalogue, collections, findObjects, recipe } from '../demo/hall/catalogue.js'
import { tour } from '../demo/hall/camera.js'
import { buildHall } from '../demo/hall/scene.js'
import { bench, benchCamera, benchOffset, fit, workbench } from '../demo/hall/table.js'
import { props } from '../demo/hall/plan.js'

test('all drawer names, group choices, portraits and copy snippets reach the registered kinds',()=>{
  const sheet=readFileSync(new URL('../demo/hall/portraits.png',import.meta.url))
  assert.ok(sheet.includes('Kinds\0'+kinds.join(',')),'Regenerate the portraits after catalogue changes')
  assert.equal(sheet.readUInt32BE(16),25*120)
  assert.equal(sheet.readUInt32BE(20),Math.ceil(kinds.length/25)*88)
  assert.equal(new Set(catalogue.map(row=>row.label)).size,kinds.length)
  assert.deepEqual(new Set(collections.flatMap(([section])=>findObjects('',section).map(r=>r.kind))),new Set(kinds))
  for (const row of catalogue) {
    const {kind,index,slug,label,family}=row
    assert.equal(kinds[index],kind)
    assert.equal(findObjects(kind)[0]?.kind,kind)
    assert.ok(findObjects(label,slug).includes(row),kind)
    assert.ok(findObjects('',family).includes(row))
    const {plan,code}=recipe(kind)
    const args=code.match(/planObject\('([^']+)', (\{.*\})\)/)
    assert.deepEqual(planObject(args[1],JSON.parse(args[2])),plan,kind)
    assert.match(code,/loadObject\(plan, \{ lod: 'near' \}\)/)
  }
  assert.ok(findObjects('cafe').some(row=>row.slug==='cafe'))
  assert.deepEqual(findObjects('unknown object zqx'),[])
})

test('the stand fits the writing bench with clearance to papers, the lamp and all neighbouring props',()=>{
  for (const [kind,x,y,z,yaw,w,,d] of props) {
    if (kind==='typewriter'||y!==bench.y) continue
    const a=yaw*Math.PI/180,u=bench.x-x,v=bench.z-z
    const dx=Math.max(0,Math.abs(Math.cos(a)*u-Math.sin(a)*v)-w/2)
    const dz=Math.max(0,Math.abs(Math.sin(a)*u+Math.cos(a)*v)-d/2)
    assert.ok(Math.hypot(dx,dz)>bench.radius+.01,kind)
  }
})

test('the portrait inspection dolly uses the approved desk limits and returns along a clear path',()=>{
  const camera=new PerspectiveCamera(35,16/9,.008,96)
  const route=tour(camera)
  for (const aspect of [390/844,1,16/9]) {
    route.resize(aspect)
    const home=camera.position.clone(),previous=home.clone()
    const offset=benchOffset(aspect)
    assert.ok(route.focus('typewriter',0,false,offset))
    for (const start of [0,1400]) {
      if (start) assert.ok(route.focus('hall',start))
      for (let t=start;t<=start+1200;t+=15) {
        route.tick(t)
        assert.equal(route.rig.room.sweep(previous,camera.position,.035),undefined)
        assert.ok(Math.hypot(camera.position.x-bench.x,camera.position.z-bench.z)>bench.radius+.035)
        previous.copy(camera.position)
      }
      assert.equal(route.moving,false)
      if (!start) {
        const view=benchCamera(aspect,route.rig.room)
        assert.ok(camera.position.distanceTo(view.position)<1e-8)
        assert.ok(Math.exp(route.rig.offset.zoom)>=route.rig.limits[2])
      }
    }
    assert.ok(camera.position.distanceTo(home)<1e-8)
  }
})

test('turns stay in frame, sit on the pad and leave the installed typewriter unchanged',async()=>{
  const set=await buildHall({textureSize:0,load:()=>[]})
  const camera=new PerspectiveCamera(35,16/9,.008,96),route=tour(camera)
  const table=workbench(set,route)
  const writer=set.actors.get('typewriter')
  const original=writer.model.state
  try {
    for (const id of ['tramMotorCar','levelStaff','pocketWatch','wheelbarrow','crate','dryingNet']) {
      const row=catalogue.find(r=>r.kind===id)
      assert.ok(await table.display(row,camera.aspect))
      const {bounds,model,mark}=table.current
      assert.equal(model.lod,'near')
      assert.equal(writer.group.visible,false)
      assert.ok(mark.pixels.some(v=>v<255),id)
      const before=table.angle
      table.turn(.74)
      assert.equal(table.angle,before+.74)
      for (const aspect of [16/9,390/844,1,2.4]) {
        table.resize(aspect)
        const view=benchCamera(aspect,route.rig.room)
        const {scale,radius,rise}=fit(bounds,view)
        assert.ok(radius<=bench.radius&&bounds.radius*scale<radius)
        const bottom=bounds.base.clone().applyMatrix4(model.group.matrixWorld)
        assert.ok(Math.abs(bottom.y-bench.y-rise)<1e-6,id)
        for (let i=0;i<32;i++) for (const y of [0,bounds.height]) {
          const a=i*Math.PI/16,r=bounds.radius*scale
          const v=new Vector3(bench.x+r*Math.sin(a),bottom.y+y*scale,bench.z+r*Math.cos(a)).project(view)
          assert.ok(Math.abs(v.x)<.871&&v.y>-.593&&v.y<.856&&Math.abs(v.z)<1,id)
        }
      }
    }
    const first=table.display(catalogue[2],camera.aspect),last=table.display(catalogue[4],camera.aspect)
    assert.deepEqual(await Promise.all([first,last]),[false,true])
    assert.equal(table.current.row,catalogue[4])
    const cancelled=table.display(catalogue[5],camera.aspect)
    table.clear()
    assert.equal(await cancelled,false)
    assert.equal(table.root.parent,null)
    assert.equal(writer.group.visible,true)
    assert.deepEqual(writer.model.state,original)
  } finally {table.dispose();set.dispose()}
})
