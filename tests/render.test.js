import test from 'node:test'
import assert from 'node:assert/strict'
import { Box3, Vector3, Matrix4, Group, MeshStandardMaterial } from 'three'
import { planObject, buildObject, prepareObject, createMaterials, kinds, loadObject } from 'alltagjs'
import { buildObject as garden } from 'alltagjs/garden'
import { buildObject as market } from 'alltagjs/market'
import { buildObject as street } from 'alltagjs/street'
import { createGraphics } from 'alltagjs/signs'

const finite=a=>a.every(Number.isFinite)
const close=(a,b,epsilon=1e-6)=>assert.ok(Math.abs(a-b)<epsilon,a+' differs from '+b)
function verifyGeometry(mesh) {
  const geo=mesh.geometry
  const { position:p, normal, color, wear, uv }=geo.attributes
  assert.ok(p.count&&geo.index?.count)
  for(const attr of [p, normal, color, wear, uv]) {
    assert.equal(attr.count,p.count)
    assert.ok(finite(attr.array),mesh.name+' has a non-finite value')
  }
  assert.ok(geo.index.array.every(v=>v>=0&&v<p.count))
  const a=new Vector3(),b=new Vector3(),c=new Vector3()
  for(let i=0;i<Math.min(geo.index.count,geo.drawRange.count);i+=3) {
    a.fromBufferAttribute(p,geo.index.getX(i))
    b.fromBufferAttribute(p,geo.index.getX(i+1))
    c.fromBufferAttribute(p,geo.index.getX(i+2))
    if (b.sub(a).cross(c.sub(a)).lengthSq()<1e-24) assert.fail(mesh.name+' degenerate triangle '+i/3)
  }
}
function bounds(group) {
  group.updateMatrixWorld()
  const box=new Box3()
  for(const mesh of group.children) if(mesh.visible) box.expandByObject(mesh,true)
  return [...box.min.toArray(),...box.max.toArray()]
}
test('all levels have finite indexed buffers, unique part ranges, shared poses and matching silhouettes',()=>{
  const materials=createMaterials({size:0})
  for(const kind of kinds) {
    const plan=planObject(kind,{seed:1993})
    let envelope,pose,maximum=Infinity
    for(const lod of ['near','mid','far']) {
      const o=buildObject(plan,{lod,materials})
      const {parts,group,stats}=o
      assert.equal(new Set(parts.map(p=>p.id)).size,parts.length,kind)
      for(const p of parts) {
        const batch=group.getObjectByName(p.rig+'/'+p.slot)
        assert.ok(batch&&p.first+p.count<=batch.geometry.index.count,kind+' / '+p.id)
        assert.ok(finite(p.min)&&finite(p.max)&&p.count>0,kind+' / '+p.id)
      }
      group.children.forEach(verifyGeometry)
      assert.ok(stats.triangles<=maximum&&stats.bytes>0&&stats.drawCalls>0,kind+' / '+lod)
      maximum=stats.triangles
      const box=bounds(group)
      assert.ok(finite(box)&&box.every((v,i)=>Math.abs(v-(envelope??box)[i])<.016),kind+' / '+lod+' extents '+box)
      assert.ok(Math.abs(box[1])<.003,kind+' / '+lod+' ground offset '+box[1])
      envelope??=box
      pose??=o.pose
      assert.deepEqual(o.pose,pose)
      const meshes=group.children.slice(),buffers=meshes.map(m=>m.geometry)
      for (const t of [0,.5,1,0]) {
        const patch=Object.fromEntries(Object.keys(plan.state).filter(k=>k!=='up').map(k=>[k,k==='bottles'?Math.floor(15*t):k==='steer'?(t-.5)*1.6:t]))
        o.setState(patch)
        assert.ok(group.children.every((m,i)=>m===meshes[i]&&m.geometry===buffers[i]&&finite(m.matrix.elements)))
        assert.ok(finite(bounds(group)),kind+' in motion')
      }
      o.dispose()
      assert.equal(group.children.length,0)
    }
  }
  materials.dispose()
})

test('construction changes fasteners, finish and use change buffers without changing the hinge map',async()=>{
  const materials=createMaterials({size:0})
  const plan=planObject('wheelbarrow',{seed:1993,wear:.92,finish:'pine',repaired:false})
  const saved=JSON.parse(JSON.stringify(plan))
  const a=buildObject(plan,{materials}),b=await loadObject(saved,{materials})
  for(const mesh of a.group.children) {
    const same=b.group.getObjectByName(mesh.name).geometry
    for (const [k,v] of Object.entries(mesh.geometry.attributes)) assert.deepEqual(v.array,same.attributes[k].array)
    assert.deepEqual(mesh.geometry.index.array,same.index.array)
  }
  const c=garden(planObject('wheelbarrow',{style:{construction:'welded'},repaired:true}),{materials})
  assert.ok(a.parts.some(p=>p.id.startsWith('tray.rivet.')))
  assert.ok(c.parts.some(p=>p.id.startsWith('tray.weld.')))
  assert.ok(!c.parts.some(p=>p.id.startsWith('tray.rivet.')))
  assert.equal(c.parts.find(p=>p.id==='frame.grip.1').slot,'wood')
  assert.deepEqual(c.anchors,a.anchors)
  a.setState({lift:1})
  assert.deepEqual(plan,saved)
  assert.throws(()=>street(plan),/street/)
  assert.throws(()=>market(plan),/market/)
  assert.throws(()=>garden(plan,{lod:'background'}),RangeError)
  for (const item of [a,b,c,materials]) item.dispose()
})

test('actual water vertices lie in a gravity plane after clipping against a tilted can',()=>{
  const o=buildObject(planObject('wateringCan'),{lod:'near'})
  const water=o.group.getObjectByName('vessel/water')
  const up=new Vector3(.018,1,.074).normalize()
  for(const tilt of [0,.36,.91,1]) {
    const {water:profile}=o.setState({up:up.toArray(),tilt,fill:.62})
    const g=water.geometry,heights=[]
    assert.ok(profile.litres>0&&g.drawRange.count>0)
    for (let i=0;i<g.drawRange.count;i++) {
      const p=new Vector3().fromBufferAttribute(g.attributes.position,g.index.getX(i))
      assert.ok(p.y>=profile.base-.000001&&p.y<=o.plan.measures.lip+.000001)
      heights.push(p.applyMatrix4(water.matrix).dot(up))
    }
    close(Math.max(...heights),Math.min(...heights))
  }
  o.setState({fill:0})
  assert.equal(water.visible,false)
  assert.equal(water.geometry.drawRange.count,0)
  o.dispose()
})
test('materials are released once by their owners, including texture maps and overrides',()=>{
  const plan=planObject('spade')
  const scene=new Group(),a=garden(plan),b=garden(plan)
  scene.add(a.group,b.group)
  const mat=a.group.children.find(m=>m.material.map).material
  assert.ok(b.group.children.some(m=>m.material===mat))
  let releases=0,maps=0,geometries=0
  mat.addEventListener('dispose',()=>releases++)
  mat.map.addEventListener('dispose',()=>maps++)
  a.group.children.forEach(mesh=>mesh.geometry.addEventListener('dispose',()=>geometries++))
  const count=a.group.children.length
  a.dispose();a.dispose()
  assert.equal(releases+maps,0)
  assert.equal(geometries,count)
  assert.throws(()=>a.setState({}),/disposed/)
  b.dispose()
  assert.equal(scene.children.length,0)
  assert.equal(releases,1)
  assert.equal(maps,1)
  const wood=new MeshStandardMaterial()
  let custom=0
  wood.addEventListener('dispose',()=>custom++)
  const shared=createMaterials({size:64,overrides:{wood}})
  const steel=shared.get('steel'),dry=steel.roughness
  shared.setWetness(.8)
  assert.ok(dry>steel.roughness)
  garden(plan,{materials:shared}).dispose()
  garden(plan,{materials:{wood}}).dispose()
  assert.equal(shared.get('wood'),wood)
  shared.dispose();shared.dispose()
  assert.equal(custom,0)
  assert.throws(()=>shared.get('steel'),/disposed/)
  wood.dispose()
  assert.equal(custom,1)
  const graphics=createGraphics()
  graphics.dispose()
  assert.throws(()=>graphics.get(plan,{}),/disposed/)
})
test('prepared nested bottles retain their buffers until the final batch is disposed',()=>{
  const crate=prepareObject(planObject('crate',{state:{bottles:12}}))
  const rows=[{id:'one',matrix:new Matrix4()},{id:'two',matrix:new Matrix4().makeTranslation(3,0,1)}]
  assert.throws(()=>crate.instantiate([rows[0],rows[0]]),/unique/)
  assert.throws(()=>crate.instantiate([{id:'stretched',matrix:new Matrix4().makeScale(2,1,1)}]),/rigid/)
  const a=crate.instantiate(rows),b=crate.instantiate(rows)
  const bottles=a.group.children.find(m=>m.userData.rig==='returns')
  assert.equal(bottles.count,24)
  assert.equal(a.idAt(bottles,11),'one')
  assert.equal(a.idAt(bottles,12),'two')
  assert.equal(a.idAt(bottles,24),undefined)
  assert.equal(a.stats.triangles,crate.stats.triangles*2)
  assert.equal(a.stats.drawCalls,crate.stats.drawCalls)
  let releases=0,instances=0
  bottles.geometry.addEventListener('dispose',()=>releases++)
  bottles.addEventListener('dispose',()=>instances++)
  crate.dispose()
  assert.throws(()=>crate.instantiate(rows),/disposed/)
  a.dispose();a.dispose()
  assert.equal(releases,0)
  assert.equal(instances,1)
  b.dispose()
  assert.equal(releases,1)
})
test('soil matches the requested litres and keeps its geometry while the barrow moves',()=>{
  const barrow=garden(planObject('wheelbarrow'))
  const earth=barrow.group.getObjectByName('cargo/earth')
  const p=earth.geometry.attributes.position
  let previous=0
  for(const load of [.01,.23,.5,.75,1]) {
    const {cargo}=barrow.setState({load})
    close(cargo.litres,75*load)
    assert.ok(cargo.depth>previous&&cargo.depth<.25)
    previous=cargo.depth
    assert.ok(earth.visible&&finite(p.array)&&earth.geometry.boundingBox.min.y>=.335)
    const v=p.version
    barrow.setState({lift:.78,distance:.72})
    assert.equal(p.version,v)
  }
  const full=p.array.slice()
  barrow.setState({load:.41})
  barrow.setState({load:1})
  full.forEach((v,i)=>close(v,p.array[i],1e-6))
  barrow.setState({load:0})
  assert.equal(earth.visible,false)
  barrow.dispose()
})
test('finish and exposure masks remain separate from visual wear',()=>{
  const a=garden(planObject('wheelbarrow',{wear:0,finish:'pine'}))
  const b=garden(planObject('wheelbarrow',{wear:1,finish:'pine'}))
  const get=m=>m.group.getObjectByName('frame/paint').geometry.attributes
  assert.deepEqual(get(a).tint.array,get(b).tint.array)
  assert.notDeepEqual(get(a).color.array,get(b).color.array)
  assert.notDeepEqual(get(a).wear.array,get(b).wear.array)
  a.dispose()
  b.dispose()
})
test('the pail surface matches the tapered wall, stays level and conserves litres',()=>{
  const plan=planObject('bucket')
  const pail=garden(plan,{lod:'mid'})
  const water=pail.group.getObjectByName('fixed/water')
  const {radius,topRadius,base,lip,capacity}=plan.measures
  const slope=(topRadius-radius)/(lip-base)
  for (const fill of [.01,.23,.49,.95,1]){
    const pose=pail.setState({fill})
    const h=pose.water.level,bottom=radius-.001
    const v=Math.PI*h*(bottom*bottom+h*slope*(bottom+slope*h/3))
    close(v*1000,fill*capacity,.00002)
  }
  for(const up of [new Vector3(.1,1,-.13).normalize(),new Vector3(.6,1,.46).normalize()]) {
    const pose=pail.setState({up:up.toArray(),fill:1})
    const {index,attributes,drawRange}=water.geometry
    close(pose.water.litres+pose.water.overflow,capacity)
    for(let i=0;i<drawRange.count;i++){
      const p=new Vector3().fromBufferAttribute(attributes.position,index.getX(i))
      close(p.dot(up),pose.water.level+base*up.y)
      assert.ok(Math.hypot(p.x,p.z)<=radius-.00099+slope*(p.y-base))
      assert.ok(p.y<lip+.00001)
    }
  }
  const position=water.geometry.attributes.position
  pail.setState({fill:0})
  assert.equal(water.visible,false)
  pail.setState({fill:.78})
  assert.equal(water.geometry.attributes.position,position)
  pail.dispose()
})
