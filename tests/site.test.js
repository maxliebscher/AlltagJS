import test from 'node:test'
import assert from 'node:assert/strict'
import {placeSet,movePlacement} from 'alltagjs/placement'
import {describeObject,kinds,collectionOf} from 'alltagjs/plan'
import {X,Y,hinge,point,compose,unit,add,mul,sub,dot,cross} from '../src/math.js'
import {subjects,portraits} from '../demo/subjects.js'
import {pour,duration,pumpAt} from '../demo/direction.js'
import {locationPlan,locations,ITEM} from '../demo/locations.js'
import {showcase,itemFrom} from '../demo/showcase.js'
import items from '../demo/items.js'

const item=(kind,x=0,z=0)=>({kind,id:'fixture',candidates:[{at:[x,z],yaw:.31}]})
const one=(site,thing)=>placeSet({id:'lot',...site},{items:[thing]})
test('the three-point support samples a curved survey under a rotated local up',()=>{
  const frame=hinge(X,1.05,[0,0,0],[4,7,-9])
  const h=(x,z)=>.147*x-.068*z+.031*x*x+.023*z*z
  const site={frame,heightAt:h,normalAt:(x,z)=>unit([-.147-.062*x,1,.068-.046*z])}
  const {placed:[row]}=one(site,item('wheelbarrow',.53,.81))
  assert.ok(row)
  const contacts=describeObject(row.plan,{},row.local).contacts
  for(const {position:[x,y,z]} of contacts) assert.ok(Math.abs(y-h(x,z))<.00001)
  assert.deepEqual(row.matrix.slice(12,15),point(frame,row.local.origin))
  assert.deepEqual(one({heightAt:x=>2*x},item('wheelbarrow')).rejected.map(o=>o.reason),['unsuitable-ground'])
  assert.equal(one({heightAt:(x,z)=>x>0&&z>0?.2:0},item('crate')).placed.length,0)
})
test('clearances survive even when the object itself fits',()=>{
  for (const key of ['occupied','doors','paths','lanes','sightlines']) {
    const result=one({[key]:[[-.5,-.4,.51,.5]]},item('crate'))
    assert.deepEqual(result.placed,[])
    assert.equal(result.rejected[0].reason,'blocked')
  }
  assert.equal(one({doors:[{hinge:[-.45,-.47],radius:.8}]},item('crate')).placed.length,0)
  assert.equal(one({paths:[[-.2,.53,.42,.71]]},item('wireBin')).rejected[0].reason,'blocked')
  assert.equal(one({occupied:[[-.95,1.02,.92,1.12]]},item('bikeRack')).placed.length,0)
  assert.equal(one({bounds:[-.1,-.1,.1,.1]},item('crate')).placed.length,0)
})
test('watering, hanging and leaning require real site affordances',()=>{
  assert.equal(one({},item('wateringCan')).rejected[0].reason,'no-water')
  const site={sockets:[{id:'tap',role:'water',position:[.8,.7,0]}]}
  assert.equal(one(site,item('wateringCan',3)).rejected[0].reason,'out-of-reach')
  assert.equal(one(site,{id:'can',kind:'wateringCan'}).placed.length,1)
  assert.equal(one({},item('broom')).rejected[0].reason,'no-support')
  const peg={id:'hook',role:'hook',position:[1,1.76,-.22]}
  const hung=one({sockets:[peg]},{id:'r',kind:'rake'}).placed[0]
  assert.equal(hung.mode,'hung')
  const eye=describeObject(hung.plan,{},hung.local).anchors.find(a=>a.id==='eye')
  assert.deepEqual(eye.position,peg.position)
  const wall={id:'wall',a:[-1,0],b:[1,0],height:2}
  const broom=one({walls:[wall]},{id:'b',kind:'broom'}).placed[0]
  assert.equal(broom.mode,'leaning')
  assert.equal(one({walls:[{...wall,height:.91}]},{id:'b',kind:'broom'}).placed.length,0)
  const top={id:'counter',area:[-1,-1,1,1],y:.76}
  const mug=one({surfaces:[top]},{id:'cup',kind:'mug',candidates:[{at:[0,0],surface:'counter'}]}).placed[0]
  assert.equal(mug.local.origin[1],.76)
})
test('stable item random streams and manual preservation stay local to the parcel',()=>{
  const items=[item('crate',-2),{...item('foldingChair',2),id:'chair'}]
  const site={id:'lane',bounds:[-5,-3,5,4]}
  const baseline=placeSet(site,{items,seed:42})
  assert.deepEqual(baseline,placeSet(site,{items,seed:42}))
  assert.deepEqual(baseline.placed[1],placeSet(site,{items:items.slice(1),seed:42}).placed[0])
  const moved=movePlacement(baseline.placed[0],hinge(Y,.56,[0,0,0],[1,.24,1]))
  const restored=placeSet(site,{items,seed:907,preserve:[moved]})
  assert.deepEqual(restored.placed[0],moved)
  assert.equal(placeSet({id:'other'},{preserve:[moved]}).placed.length,0)
  assert.equal(placeSet(site,{items,density:0}).placed.length,0)
})
test('the yard, narrow gateway and stop survive preset, seed and grade changes',()=>{
  for (const site of ['yard','gate','stop']) for(const stage of ['work','break','tidy'])
    for(const slope of [-8,4,12]) for(const seed of [0,1981,1993,4294967295]){
      const config={seed,slope,site,stage}
      const {placed,rejected}=locationPlan(config)
      assert.deepEqual(rejected,[],JSON.stringify(config))
      assert.equal(new Set(placed.map(p=>p.id)).size,placed.length)
      assert.ok(placed.length>=6)
      assert.ok(placed.every(p=>p.matrix.every(Number.isFinite)))
    }
})
test('group defaults follow site equipment, while explicit requests and exclusions win',()=>{
  const site={id:'well',bounds:[-4,-3,4,4],
    sockets:[{id:'pump',role:'water',position:[-2,.72,-2]}],
    shelters:[{id:'lean-to',area:[.3,-1.7,3.8,2.4]}]}
  const yard=placeSet(site)
  assert.ok(yard.placed.some(p=>p.plan.kind==='wateringCan'))
  const cart=yard.placed.find(p=>p.plan.kind==='wheelbarrow')
  assert.ok(cart.local.origin[0]>.3)
  assert.deepEqual(placeSet(site,{items:[]}),{placed:[],rejected:[]})
  const stop=placeSet({...site,waiting:[2,2]})
  assert.ok(stop.placed.some(p=>p.plan.kind==='timetable'))
  assert.ok(stop.placed.every(p=>p.plan.family==='street'))
  assert.equal(one({edges:[[-.25,-.25,.25,.25]]},item('stool')).rejected[0].reason,'blocked')
  assert.equal(one({},item('timetable')).rejected[0].reason,'no-waiting-area')
})
test('attachments replace false ground patches and a tilted countertop is sampled at the requested point',()=>{
  const site={walls:[{id:'barn',a:[-1,0],b:[1,0],height:2.1}]}
  const [rack]=one(site,{id:'rack',kind:'toolRack'}).placed
  assert.equal(rack.mode,'mounted')
  const pegs=describeObject(rack.plan,{},rack.local).anchors.filter(a=>a.role==='mount')
  const [hung]=one({sockets:pegs.map(p=>({...p,role:'hook'}))},{id:'r',kind:'rake'}).placed
  assert.deepEqual(describeObject(hung.plan).contacts.filter(p=>p.active).map(p=>p.role),['hook'])
  const [lean]=one(site,{id:'b',kind:'broom'}).placed
  const contacts=describeObject(lean.plan,{},lean.local).contacts.filter(c=>c.active)
  assert.equal(contacts.length,2)
  assert.ok(Math.abs(contacts.find(c=>c.role==='wall').position[2])<1e-8)
  const top={id:'tray',y:.8,origin:[0,.8,0],normal:[-.1,1,0],area:[-1,-1,1,1]}
  const [mug]=one({surfaces:[top]},{id:'cup',kind:'mug',candidates:[{at:[.42,.3],surface:'tray'}]}).placed
  assert.ok(Math.abs(mug.local.origin[1]-.842)<1e-8)
  assert.throws(()=>placeSet(site,{seed:-6}),/stable id/)
  assert.throws(()=>placeSet({...site,id:'well'},{seed:-6}),/seed/)
})
test('a normal by itself describes a tangent, including on objects with three supports',()=>{
  const normal=unit([.083,1,.142])
  const [barrow]=one({normalAt:()=>normal},item('wheelbarrow')).placed
  assert.ok(barrow.local.y.every((v,i)=>Math.abs(v-normal[i])<1e-8))
  assert.equal(one({normalAt:()=>[1,1,1]},item('crate')).rejected[0].reason,'unsuitable-ground')
})
test('every catalogue object resolves to a posed model in a shareable view',()=>{
  assert.deepEqual([...portraits].sort(),kinds.filter(kind=>!collectionOf(kind)).sort())
  for(const [site,entries] of Object.entries(subjects)) {
    const {placed}=locationPlan({site,seed:1993,slope:4,stage:'work'})
    const rows=new Map(placed.map(p=>[p.id,p]))
    for(const [view,,,kind] of entries) {
      assert.equal(rows.get(locations[site].details[view]).plan.kind,kind,site+'/'+view)
    }
    if(site!=='yard')continue
    const rail=rows.get('pegboard')
    const hooks=describeObject(rail.plan,{},rail.local).anchors.filter(p=>p.role==='mount')
    for(const kind of ['shovel','hoe','broom']){
      const row=rows.get(kind)
      const eye=describeObject(row.plan,{},row.local).anchors.find(p=>p.id==='eye')
      assert.deepEqual(eye.position,hooks.find(a=>a.id===row.fixture).position)
    }
  }
})
// A requested item leaves every other placement as it was. It stands on the
// folding table's actual top or on the graded setts clear of the gateway route.
function showItem(config) {
  const {placed,rejected}=locationPlan(config)
  assert.deepEqual(rejected,[],JSON.stringify(config))
  assert.deepEqual(placed.filter(p=>p.id!==ITEM),locationPlan({...config,item:null}).placed)
  const row=placed.find(p=>p.id===ITEM)
  assert.equal(row.plan.kind,config.item)
  assert.ok(row.matrix.every(Number.isFinite))
  assert.ok(row.plan.state.up[1]>.97)
  const feet=describeObject(row.plan,{},row.local).contacts.filter(c=>c.active&&c.role==='ground')
  // No support goes below the bearing plane and the lowest ones touch it.
  const bearing=gaps=>{
    if (!gaps.length) return
    assert.ok(Math.min(...gaps)>-1e-6&&Math.min(...gaps)<1e-6,JSON.stringify(config))
  }
  if (row.mode==='resting') {
    const table=placed.find(p=>p.id==='table')
    const top=describeObject(table.plan,{},table.local).surfaces.find(s=>s.id==='table')
    const side=cross(top.up,top.direction)
    bearing(feet.map(({position})=>dot(sub(position,top.position),top.up)))
    for (const {position} of feet) {
      const d=sub(position,top.position)
      assert.ok(Math.abs(dot(d,side))<top.size[0]/2&&Math.abs(dot(d,top.direction))<top.size[1]/2)
    }
  } else {
    assert.equal(row.mode,'ground')
    const grade=-Math.tan(config.slope*Math.PI/180)
    bearing(feet.map(({position:[,y,z]})=>y-grade*z))
    // Only a piece too long for a yard bay takes the cleared court, inside its walls.
    // Longer than the court itself, it stands alone on open ground.
    assert.equal(!!row.cleared,Math.max(row.plan.size[0],row.plan.size[2])>4)
    assert.equal(!!row.alone,Math.max(row.plan.size[0],row.plan.size[2])>8.2)
    if (row.alone) assert.deepEqual(row.room.blocks,[])
    else if (row.cleared) for (const {position:[x,,z]} of feet) assert.ok(Math.abs(x)<4.17&&z>-1.83&&z<4.545,config.item+' stands inside the walls')
    else for (const shape of row.occupied) assert.ok(shape.every(([x])=>x>1.36)||shape.every(([x])=>x< -.06))
  }
  return row
}
test('every supplemental kind opens a shareable item view on the folding table or the open setts',()=>{
  const extra=kinds.filter(kind=>collectionOf(kind))
  assert.deepEqual(Object.keys(items),extra)
  assert.deepEqual(showcase,extra)
  for (const kind of extra) {
    const {name,use,view}=items[kind]
    assert.ok(name&&use&&view.length===3&&Math.hypot(...view)>0,kind)
    assert.equal(itemFrom(new URLSearchParams('site=gate&view=table&item='+kind+'&seed=1993')),kind)
    assert.equal(itemFrom(new URLSearchParams('site=yard&view=table&item='+kind+'&seed=1993')),null)
    for (const [slope,stage,seed] of [[-8,'work',0],[0,'break',1993],[12,'tidy',4294967295]]) {
      showItem({site:'gate',seed,slope,stage,item:kind})
    }
  }
  for (const link of ['site=gate&view=table','site=gate&view=table&item=foldingTable','site=gate&view=cart&item=constructor']) {
    assert.equal(itemFrom(new URLSearchParams(link)),null)
  }
  // Core stand-ins keep both supports covered before any collection exists.
  assert.equal(showItem({site:'gate',seed:1993,slope:12,stage:'work',item:'mug'}).mode,'resting')
  assert.equal(showItem({site:'gate',seed:1993,slope:-8,stage:'tidy',item:'marketStall'}).mode,'ground')
  for (const item of ['potatoSack','coalSack','refuseSack','grapeHotte','strawBale']) {
    if (showcase.includes(item)) assert.equal(showItem({site:'gate',seed:1993,slope:6,stage:'work',item}).mode,'ground',item)
  }
})
test('the demo pours against the actual head and scrubs without refilling on the return stroke',()=>{
  for(const stage of ['work','break','tidy'])for(const slope of [-8,4,12]){
    const {placed}=locationPlan({site:'yard',seed:1993,slope,stage})
    const {plan}=placed.find(p=>p.id==='water')
    const mid=pour(plan,3.55)
    let litres=plan.measures.capacity*plan.state.fill
    for(let i=0;i<=36;i++){
      const {tilt,fill,flow}=pour(plan,duration*i/36)
      const water=describeObject(plan,{tilt,fill}).water
      assert.ok(water.overflow<.0001)
      assert.ok(water.litres<=litres+1e-5)
      if(flow>.01)assert.ok(water.outletHead>0)
      litres=water.litres
    }
    assert.ok(litres<plan.measures.capacity*plan.state.fill-.75)
    assert.deepEqual(pour(plan,3.55),mid)
    assert.equal(pour(plan,0).fill,plan.state.fill)
  }
})
test('the hand pump discharges into the pail at both grade limits',()=>{
  assert.equal(pumpAt(0).delivered,0)
  assert.ok(Math.abs(pumpAt(duration).delivered-6.6)<1e-6)
  for (const slope of [-8,0,12]) {
    const rows=locationPlan({site:'gate',seed:1993,slope,stage:'work'}).placed
    const pump=rows.find(p=>p.id==='pump'),pail=rows.find(p=>p.id==='catch')
    const nozzle=describeObject(pump.plan,{},pump.local).anchors.find(a=>a.role==='outlet')
    assert.deepEqual(nozzle.position,point(pump.local,pump.plan.measures.spout))
    for (const amount of [0,1.65,3.3,4.95,6.6]){
      const fill=pail.plan.state.fill+amount/pail.plan.measures.capacity
      const {water}=describeObject(pail.plan,{fill})
      const head=sub(nozzle.position,pail.local.origin)
      const v=mul(nozzle.direction,1.243),vy=dot(v,Y)
      const h=dot(head,Y)-water.base*water.up[1]-water.level
      const flight=(vy+Math.sqrt(vy*vy+19.62*h))/9.81
      const hit=add(add(head,mul(v,flight)),mul(Y,-4.905*flight*flight))
      assert.ok(Math.hypot(dot(hit,pail.local.x),dot(hit,pail.local.z))<water.radius-.025)
      assert.equal(water.overflow,0)
    }
  }
})
