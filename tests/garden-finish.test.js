import test from 'node:test'
import assert from 'node:assert/strict'
import { createMaterials } from 'alltagjs'
import { buildObject, planObject } from 'alltagjs/garden'
import { describeObject } from 'alltagjs/plan'

const MARKS=/^tray\.(paint-loss|scour|rust)$/
function part(model,id) {
  const found=model.parts.find(p=>p.id===id)
  assert.ok(found,'missing part '+id+' on '+model.plan.kind)
  return found
}
function rows(model,id) {
  const p=part(model,id),mesh=model.group.getObjectByName(p.rig+'/'+p.slot)
  const g=mesh.geometry,index=g.index.array
  const {position:v,wear:w,color:c}=g.attributes
  return Array.from(new Set(index.slice(p.first,p.first+p.count)),i=>({x:v.getX(i),y:v.getY(i),z:v.getZ(i),
    wear:w.getX(i),light:c.getX(i)+c.getY(i)+c.getZ(i)}))
}
function triangles(model,id) {
  const p=part(model,id),g=model.group.getObjectByName(p.rig+'/'+p.slot).geometry,v=g.attributes.position
  const out=[]
  for (let i=p.first;i<p.first+p.count;i+=3) out.push([0,1,2].map(k=>{
    const j=g.index.getX(i+k)
    return [v.getX(j),v.getY(j),v.getZ(j)]
  }))
  return out
}
const centre=p=>p.min.map((v,i)=>(v+p.max[i])/2)
const lo=(list,key)=>Math.min(...list.map(v=>v[key]))
const hi=(list,key)=>Math.max(...list.map(v=>v[key]))
const mean=(list,key)=>list.reduce((s,v)=>s+v[key],0)/list.length

test('each barrow bearer stacks floor, saddle web, packing, rail and a two-fastener clamp',()=>{
  const materials=createMaterials({size:0})
  for (const construction of ['riveted','welded']) {
    const m=buildObject(planObject('wheelbarrow',{seed:1993,wear:.6,style:{construction}}),{lod:'near',materials})
    for (const s of [-1,1]) for (const j of [0,1]) {
      const key=s+'.'+j,strap=rows(m,'tray.yoke.'+key),rail=(lo(strap,'x')+hi(strap,'x'))/2
      const packing=part(m,(construction==='riveted'?'tray.bearing.':'tray.channel.')+key)
      const saddle=part(m,'tray.saddle.'+(j?.181:-.181))
      assert.ok(Math.abs(saddle.max[1]-.332)<.0006,'saddle web bears on the floor')
      assert.ok(Math.abs(packing.max[1]-saddle.min[1])<.0012,'packing meets the web '+key)
      assert.ok(Math.abs(hi(strap,'y')-packing.min[1])<.0012,'strap ears bear on the packing '+key)
      assert.ok(Math.abs(centre(packing)[0]-rail)<.0015,'packing centred on its rail '+key)
      for (const id of ['tray.bolt.','tray.lag.']) {
        const x=centre(part(m,id+key))[0]
        assert.ok(Math.abs(Math.abs(x-rail)-.0305)<.0015,id+key+' clears the tube')
      }
      // The nuts hang below the ears rather than passing through them.
      const ear=lo(strap.filter(v=>Math.abs(v.x-rail)>.03),'y')
      assert.ok(part(m,'tray.lock.'+key).max[1]<=ear+1e-5)
      assert.ok(part(m,'tray.lag.'+key).max[1]<=ear+1e-5)
      if (construction==='riveted') {
        const head=centre(part(m,'tray.rivet.'+s+'.'+(j?1:-1)))
        assert.ok(Math.abs(head[0]-centre(part(m,'tray.bolt.'+key))[0])<1e-4,'carriage head over its bolt')
      }
    }
    // Flanges run 3 mm into the wood packing or the narrower steel spacer.
    const reach=construction==='riveted'?.041:.034
    for (const z of [-.181,.181]) for (const f of [-1,1]) {
      const flange=part(m,'tray.flange.'+z+'.'+f)
      const rail=Math.abs(centre(part(m,'tray.yoke.1.'+(z>0?1:0)))[0])
      assert.ok(Math.abs(flange.max[0]-(rail-reach))<.001&&Math.abs(flange.min[0]+flange.max[0])<1e-6,
        'flange ends run into the packings')
    }
    if (construction==='welded') {
      assert.ok(m.parts.some(p=>p.id.startsWith('tray.weld.')))
      assert.ok(!m.parts.some(p=>/^(tray\.rivet|tray\.bearing|saddle\.rivet)\./.test(p.id)))
    } else assert.equal(m.parts.filter(p=>p.id.startsWith('saddle.rivet.')).length,4)
    m.dispose()
  }
  materials.dispose()
})

test('stay foot, leg brace and leg front end end on physical fixings',()=>{
  const materials=createMaterials({size:0})
  const m=buildObject(planObject('wheelbarrow',{seed:1993}),{lod:'near',materials})
  for (const s of [-1,1]) {
    const tab=part(m,'frame.prop-tab.'+s),bolt=part(m,'fork.bolt.'+s+'.0')
    assert.ok(tab.min[1]<.218&&tab.max[1]>.218,'the upper fork bolt passes the stay tab')
    assert.ok(s>0?bolt.max[0]>tab.max[0]:bolt.min[0]<tab.min[0])
    const prop=rows(m,'frame.prop.'+s)
    assert.ok(lo(prop.map(v=>({x:Math.abs(v.x)})),'x')>.095,'stay stays outside the drop-out')
    const brace=rows(m,'frame.cross-tie.'+s),plate=part(m,'frame.tie-tab.'+s)
    assert.ok(hi(brace,'y')>plate.max[1]&&hi(brace,'y')<plate.max[1]+.012,'brace passes through its tab')
    assert.ok(Math.abs(centre(plate)[0]-s*(Math.abs(centre(part(m,'tray.lag.'+s+'.0'))[0])+.0035))<1e-4,
      'the outer clamp screw holds the brace tab')
    for (const id of ['leg.pin.','leg.pin-head.','leg.pin-nut.','leg.braze.','leg.head.','leg.nut.',
      'frame.tie-clip.','fork.nut.'+s+'.1','fork.head.'+s+'.0']) part(m,id.endsWith('.')?id+s:id)
  }
  m.dispose()
  materials.dispose()
})

test('use marks follow age, stay metric and sit just proud of their surfaces',()=>{
  const materials=createMaterials({size:0})
  const make=wear=>buildObject(planObject('wheelbarrow',{seed:7,wear,repaired:false}),{lod:'near',materials})
  const fresh=make(0),light=make(.3),worn=make(.9)
  assert.ok(!fresh.parts.some(p=>MARKS.test(p.id)))
  const area=model=>model.parts.filter(p=>MARKS.test(p.id)).reduce((s,p)=>s+p.count,0)
  assert.ok(area(worn)>area(light)*2&&area(light)>0)
  for (const id of ['tray.paint-loss','tray.scour','tray.rust']) {
    for (const t of triangles(worn,id)) {
      for (let k=0;k<3;k++) assert.ok(Math.hypot(...t[k].map((v,i)=>v-t[(k+1)%3][i]))<.07,id+' stretched')
    }
    for (const v of rows(worn,id)) {
      assert.ok(v.y>.3363&&v.y<.67,id+' off the tray at '+v.y)
      if (v.y<.34) assert.ok(v.y-.336>=.0004&&v.y-.336<.001,'floor mark lift '+v.y)
    }
  }
  const again=make(.9)
  assert.deepEqual(rows(again,'tray.scour'),rows(worn,'tray.scour'))
  for (const model of [fresh,light,worn,again]) model.dispose()
  materials.dispose()
})

test('wear keeps paint topology and tint for every construction, only colour and masks move',()=>{
  const materials=createMaterials({size:0})
  for (const style of [{construction:'riveted'},{construction:'welded'}]) for (const lod of ['near','mid']) {
    const get=wear=>buildObject(planObject('wheelbarrow',{seed:1993,wear,finish:'sea',repaired:true,style}),{lod,materials})
    const a=get(0),b=get(1)
    const paint=m=>m.group.getObjectByName('frame/paint').geometry
    assert.deepEqual(paint(a).attributes.tint.array,paint(b).attributes.tint.array)
    assert.deepEqual(paint(a).attributes.position.array,paint(b).attributes.position.array)
    assert.deepEqual(paint(a).index.array,paint(b).index.array)
    assert.notDeepEqual(paint(a).attributes.color.array,paint(b).attributes.color.array)
    a.dispose();b.dispose()
  }
  materials.dispose()
})

test('contacts, axle, rated tray and rolling radius are unchanged; lugs stand clear of the carcass',()=>{
  const materials=createMaterials({size:0})
  const plan=planObject('wheelbarrow',{seed:1993,wear:.9})
  const pose=describeObject(plan)
  assert.equal(pose.contacts.filter(c=>c.active).length,3)
  const axle=pose.anchors.find(a=>a.id==='axle').position
  assert.ok([0,.19,.56].every((v,i)=>Math.abs(axle[i]-v)<1e-12))
  assert.deepEqual(pose.surfaces.find(s=>s.id==='tray').size,[.388,.482])
  assert.equal(plan.measures.capacity,75)
  const radius=v=>Math.hypot(v.y-.19,v.z-.56)
  const near=buildObject(plan,{lod:'near',materials}),mid=buildObject(plan,{lod:'mid',materials})
  const carcass=Math.max(...rows(near,'wheel.tyre').map(radius))
  const lugs=Math.max(...[0,13,26,51].flatMap(j=>rows(near,'wheel.tread.1.'+j).map(radius)))
  assert.ok(carcass<.1889&&lugs-carcass>.0006&&lugs<=.19026)
  assert.ok(Math.abs(Math.max(...rows(mid,'wheel.tyre').map(radius))-.19)<2e-4)
  // Pitch sequencing: the angular widths of neighbouring lugs differ.
  const span=j=>{const a=rows(near,'wheel.tread.1.'+j).map(v=>Math.atan2(v.z-.56,v.y-.19));return Math.max(...a)-Math.min(...a)}
  assert.ok(new Set([0,1,2,3,4,5].map(j=>span(j).toFixed(4))).size>=3)
  const crown=rows(near,'wheel.tread.1.7').filter(v=>v.x<.01),shoulder=rows(near,'wheel.tread.1.7').filter(v=>v.x>.035)
  assert.ok(mean(crown,'wear')>mean(shoulder,'wear')+.2)
  assert.ok(near.stats.triangles<50000&&mid.stats.triangles<near.stats.triangles)
  near.dispose();mid.dispose()
  materials.dispose()
})

test('nothing but rivet tails and burrs reaches into the open can',()=>{
  const materials=createMaterials({size:0})
  for (const construction of ['riveted','welded']) {
    const can=buildObject(planObject('wateringCan',{seed:1993,wear:.7,style:{construction}}),{lod:'near',materials})
    const r=can.plan.measures.radius
    for (const id of ['spout.taper','spout.tie','spout.ear','handle.loop','bail.loop','bail.strap.1','bail.strap.-1',
      'handle.ear.0.069','handle.ear.0.249','spout.saddle']) {
      for (const v of rows(can,id)) if (v.y>.012&&v.y<.29) assert.ok(Math.hypot(v.x,v.z)>=r-.0006,id+' enters the can')
    }
    for (const s of [-1,1]) for (const [j,y] of [.069,.249].entries()) {
      const burr=centre(part(can,'handle.washer.'+s+'.'+j)),eye=centre(part(can,'handle.eye.'+y+'.'+s))
      assert.ok(Math.abs(burr[1]-eye[1])<1e-6&&Math.abs(burr[2]-eye[2])<1e-6,'burr centred on its rivet')
    }
    const ear=part(can,'spout.ear'),bail=part(can,'bail.strap.1')
    assert.ok(ear.max[1]<bail.min[1],'stay ear clears the bail ear')
    assert.ok(Math.abs(lo(rows(can,'spout.tie'),'x')-ear.max[0])<.0012,'stay starts on its ear')
    can.dispose()
  }
  materials.dispose()
})

test('can marks sit at the joints that make them, and the rose, gauge and controls still work',()=>{
  const materials=createMaterials({size:0})
  const can=buildObject(planObject('wateringCan',{seed:1993,wear:.9}),{lod:'near',materials})
  const foot=rows(can,'shell.foot')
  assert.ok(mean(foot.filter(v=>v.x>.1),'light')>mean(foot.filter(v=>v.x<-.1),'light')*1.25,'front foot scraped bright')
  const inside=rows(can,'shell.sheet').filter(v=>Math.hypot(v.x,v.z)<.1205&&v.y>.18&&v.y<.205)
  assert.ok(mean(inside.filter(v=>Math.abs(v.y-.193)<1e-4),'light')>mean(inside.filter(v=>Math.abs(v.y-.199)<1e-4),'light'),'lime line')
  const grip=rows(can,'bail.handle')
  assert.ok(mean(grip.filter(v=>Math.abs(v.x)<.01),'wear')>mean(grip.filter(v=>Math.abs(v.x)>.055),'wear')+.3)
  for (const id of ['shell.bottom-bead','spout.seam','spout.inlet','spout.inlet-rim','handle.ear-solder.0.069',
    'bail.ear-solder.1','spout.tie-solder','rose.recess']) part(can,id)
  assert.ok(lo(rows(can,'shell.bottom-bead'),'y')>0)
  // New details stay clear of the gauge decal band on the barrel.
  const gauge=can.plan.measures.panels.find(p=>p.id==='gauge')
  for (const p of can.parts) if (!/^shell\.(rib\.|sheet$)/.test(p.id)) for (const v of rows(can,p.id)) {
    const a=Math.atan2(v.x,v.z)
    assert.ok(!(a>.1&&a<.525&&v.y>.036&&v.y<.257&&Math.hypot(v.x,v.z)>gauge.arcRadius-.0001),p.id+' crosses the gauge')
  }
  assert.ok(part(can,'rose.disc').count/3>900)
  const mid=buildObject(can.plan,{lod:'mid',materials})
  assert.ok(part(mid,'rose.disc').count/3<400&&mid.stats.triangles<can.stats.triangles&&can.stats.triangles<24500)
  const water=can.group.getObjectByName('vessel/water')
  const pose=can.setState({tilt:.6,fill:.4})
  assert.ok(water.visible&&pose.water.litres>0)
  assert.ok(['rose','mouth','bail','side'].every(id=>pose.anchors.some(a=>a.id===id)))
  can.setState({fill:0})
  assert.equal(water.visible,false)
  can.dispose();mid.dispose()
  materials.dispose()
})
