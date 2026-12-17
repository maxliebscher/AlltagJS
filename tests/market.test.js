import assert from 'node:assert/strict'
import test from 'node:test'
import { Box3 } from 'three'
import { Builder } from '../src/geometry.js'
import { buildObject, emitMarket, planObject } from '../src/market.js'
import { fruit } from '../src/market/fruit.js'
import { marketPose, marketSpecs } from '../src/market/plans.js'
import { createMaterials } from '../src/materials.js'
import { X, Y, Z, O, compose, hinge, point, dir, checkFrame, identity } from '../src/math.js'

const kinds=['foldingTable','stool','mug','basket','fruitCrate','sack','scale','handcart','gloves','milkCan']
const slots=new Set(['wood','zinc','steel','enamel','paint','rubber','cloth','brass','clay','glass','water','paper'])

function planFor(kind,state={}) {
  const spec=marketSpecs[kind]
  return {revision:1,kind,family:'market',id:kind+'-study',seed:1981,size:[...spec.size],
    measures:structuredClone(spec.measures),state:{...spec.state,...state,up:[0,1,0]},
    style:{region:'Südliche Weinstraße',year:1981,finish:'pine',construction:'riveted',wear:.34,repaired:false}}
}

function poseFor(plan,state=plan.state) {
  const rigs={fixed:identity},result={state,rigs,anchors:[],contacts:[],surfaces:[],collision:[],spaces:[]}
  const at=(p,rig='fixed')=>point(rigs[rig],p)
  const anchor=(id,role,p,rig='fixed',direction=Z,up=Y)=>result.anchors.push({id,role,rig,
    position:at(p,rig),direction:dir(rigs[rig],direction),up:dir(rigs[rig],up)})
  const contact=(id,p,rig='fixed',radius=.018,active=true)=>result.contacts.push({id,rig,position:at(p,rig),radius,active})
  const four=(x,z,rig='fixed',y=0)=>{
    for (const i of [-1,1]) for (const j of [-1,1]) contact('foot.'+i+'.'+j,[i*x,y,j*z],rig)
  }
  const box=(id,center,size,rig='fixed')=>result.collision.push({id,rig,position:at(center,rig),size:[...size]})
  const surface=(id,center,size,rig='fixed')=>result.surfaces.push({id,rig,position:at(center,rig),size:[...size]})
  const access=(depth=.66,width=Math.max(.56,plan.size[0]),rig='fixed')=>
    result.spaces.push({id:'operate',rig,position:at([0,.52,(plan.size[2]+depth)/2],rig),size:[width,1.04,depth]})
  marketPose(plan,state,{result,rigs,anchor,contact,four,box,surface,access,spaces:result.spaces})
  return result
}

test('market specs keep the nominal family and dimensions',()=>{
  assert.deepEqual(Object.keys(marketSpecs),kinds)
  for (const kind of kinds) {
    const spec=marketSpecs[kind]
    assert.equal(spec.family,'market')
    assert.equal(spec.size.length,3)
    assert.ok(spec.size.every(n=>Number.isFinite(n)&&n>0),kind)
  }
  assert.deepEqual(marketSpecs.fruitCrate.size,[.6,.17,.4])
  assert.deepEqual(marketSpecs.handcart.state,{distance:0,steer:0})
  assert.equal(marketSpecs.stool.measures.stackYaw,Math.PI/3)
})

test('market poses expose finite frames, actual supports and relevant anchors',()=>{
  for (const kind of kinds) {
    const plan=planFor(kind),pose=poseFor(plan)
    for (const [name,frame] of Object.entries(pose.rigs)) assert.doesNotThrow(()=>checkFrame(frame),kind+'.'+name)
    for (const row of [...pose.anchors,...pose.contacts,...pose.surfaces,...pose.collision,...pose.spaces]) {
      assert.ok(row.position.every(Number.isFinite),kind+'.'+row.id)
    }
    assert.ok(pose.contacts.length>0,kind+' needs supports')
  }
  const openTable=poseFor(planFor('foldingTable'))
  assert.ok(openTable.contacts.filter(c=>c.id.startsWith('foot.')).every(c=>c.active&&Math.abs(c.position[1])<1e-8))
  const tableFeet=[...openTable.contacts.filter(c=>c.id.startsWith('foot.'))].map(c=>c.position[2]).sort((a,b)=>a-b)
  assert.ok(tableFeet.every((z,i)=>Math.abs(z-[-.3,-.23,.23,.3][i])<1e-10))
  assert.ok(openTable.anchors.filter(a=>a.id.startsWith('hinge.')).every(a=>a.direction[2]>.999))
  const closedTable=poseFor(planFor('foldingTable',{fold:1}))
  assert.ok(closedTable.contacts.filter(c=>c.id.startsWith('foot.')).every(c=>!c.active))
  for (const [side,offset] of [['left',-.035],['right',.035]]) {
    for (const s of [-1,1]) {
      const rig=closedTable.rigs[side==='left'?'tableLeft':'tableRight'],x=side==='left'?-.43:.43
      const foot=point(rig,[x,0,s*.265]),adjusted=point(rig,[x,0,s*.265+offset])
      assert.ok(Math.hypot(foot[0]-adjusted[0],foot[2]-adjusted[2])>.03,
        'frame side offset is part of the actual foot position')
      assert.ok(adjusted[1]>.40&&adjusted[1]<.55,'folded table feet should tuck below the top')
      assert.ok(Math.abs(adjusted[0])<.6,'folded frame feet stay under the tabletop')
    }
  }
  const stool=planFor('stool'),stack=poseFor(stool).anchors.find(a=>a.id==='stack')
  assert.equal(stack.position[1],stool.measures.stackPitch)
  const mugHandle=poseFor(planFor('mug')).anchors.find(a=>a.id==='handle')
  assert.ok(mugHandle.position[0]<0&&mugHandle.direction[0]<0,'the hand anchor meets the negative-X handle')
  const scale=poseFor(planFor('scale',{load:15}))
  assert.ok(Number.isFinite(scale.needleAngle))
  assert.deepEqual(marketSpecs.scale.measures.panels,[{id:'weight',at:[0,.429,-.118],width:.168,height:.168,yaw:0}])
  assert.equal(marketSpecs.scale.measures.dialCenter[1],.429)
  const scaleSpec=marketSpecs.scale.measures,panel=scaleSpec.panels[0]
  const pearTop=scaleSpec.platformY+.001+.052+.034*2.16*.5+.034*.28
  assert.ok(panel.at[1]-panel.height*.5>pearTop+.028,'the dial remains clear above loaded fruit')
  const cart=poseFor(planFor('handcart',{distance:1.55,steer:.35}))
  assert.ok(Number.isFinite(cart.wheelAngle)&&cart.wheelAngle>0)
  assert.ok(cart.turnRadius>0&&Number.isFinite(cart.turnRadius))
  assert.equal(cart.handleHeight,.74)
  assert.ok(cart.rigs['frontWheel.-1']&&cart.rigs['rearWheel.1'])
})

test('procedural orchard fruit have distinct apple and pear silhouettes at every LOD',()=>{
  const plan=planFor('fruitCrate')
  assert.deepEqual(marketSpecs.fruitCrate.measures.grid,[5,4])
  assert.equal(marketSpecs.fruitCrate.measures.capacity,40)
  for (const lod of ['near','mid','far']) {
    const b=new Builder(plan,lod)
    fruit(b,'study.apple',[0,.04,0],.033,1981,false)
    fruit(b,'study.pear',[.2,.04,0],.033,1981,true)
    const apple=b.parts.find(p=>p.id==='study.apple.body')
    const pear=b.parts.find(p=>p.id==='study.pear.body')
    assert.ok(apple&&pear)
    assert.ok(pear.max[1]-pear.min[1]>(apple.max[1]-apple.min[1])*1.08)
    assert.equal(b.parts.some(p=>p.id==='study.apple.leaf'),lod!=='far')
    for (const batch of b.compile()) {
      for (const attr of Object.values(batch.geometry.attributes)) {
        for (const value of attr.array) assert.ok(Number.isFinite(value),'fruit finite vertices')
      }
      batch.geometry.dispose()
    }
  }
})

test('three stools nest on real stack lugs with the alternating sixty degree yaw',()=>{
  const m=marketSpecs.stool.measures,p=poseFor(planFor('stool')),stack=p.anchors.find(a=>a.id==='stack')
  assert.equal(stack.position[1],m.stackPitch)
  const upper=hinge(Y,m.stackYaw,O,[0,m.stackPitch,0])
  const footAngles=[0,2*Math.PI/3,4*Math.PI/3]
  const upperFeet=footAngles.map(a=>point(upper,[m.footRadius*Math.cos(a),0,m.footRadius*Math.sin(a)]))
  const lowerPads=[]
  for (let i=0;i<3;i++) {
    const mid=i*2*Math.PI/3+Math.PI/3
    lowerPads.push(point(p.rigs['stackArm.'+i],[m.footRadius-.003,m.stackPitch-.002,0]))
  }
  for (const foot of upperFeet) {
    const nearest=Math.min(...lowerPads.map(pad=>Math.hypot(foot[0]-pad[0],foot[2]-pad[2])))
    assert.ok(nearest<.005,'upper stool feet should land on the lower stool lugs')
    assert.ok(foot[1]<lowerPads[0][1]+.006&&foot[1]>lowerPads[0][1]-.006)
  }
  const seatClearance=m.footRadius-m.seatRadius-m.legRadius
  assert.ok(seatClearance>.04,'the rotated legs clear the smaller seat and interleave')
  assert.ok(3*m.stackPitch>m.seatHeight,'the third stool clears the first stool legs vertically')
})

test('every dedicated market emitter compiles non-degenerate meshes and supported slots',()=>{
  for (const kind of kinds) {
    const plan=planFor(kind),builder=new Builder(plan,'near')
    emitMarket(builder,plan)
    assert.ok(builder.parts.length>0,kind+' has named parts')
    const compiled=builder.compile()
    assert.ok(compiled.length>0,kind+' compiles')
    for (const batch of compiled) {
      assert.ok(slots.has(batch.slot),kind+' unsupported material '+batch.slot)
      assert.ok(batch.geometry.index.count>0,kind+'/'+batch.slot+' has triangles')
      for (const attr of Object.values(batch.geometry.attributes)) {
        for (const value of attr.array) assert.ok(Number.isFinite(value),kind+'/'+batch.slot+' finite vertices')
      }
      batch.geometry.dispose()
    }
    const partNames=builder.parts.map(p=>p.id)
    assert.equal(new Set(partNames).size,partNames.length,kind+' unique part IDs')
  }
  const partsFor=kind=>{
    const p=planFor(kind),b=new Builder(p,'near')
    emitMarket(b,p)
    return b.parts.map(part=>part.id)
  }
  assert.ok(partsFor('mug').includes('body.open'))
  assert.ok(partsFor('basket').some(id=>id.startsWith('weave.course.')))
  assert.ok(partsFor('fruitCrate').includes('fruit.9.body'))
  assert.ok(partsFor('fruitCrate').includes('fruit.39.leaf'))
  assert.ok(partsFor('scale').includes('dial.needle'))
  assert.ok(partsFor('gloves').some(id=>id.includes('finger.')))
  assert.ok(partsFor('milkCan').includes('body.sheet'))
})

test('folding table hinge plates stay below the top and the safety latch fixes to the underside',()=>{
  const plan=planFor('foldingTable'),b=new Builder(plan,'near')
  emitMarket(b,plan)
  const underside=plan.measures.height-plan.measures.top
  for (const s of [-1,1]) {
    const plate=b.parts.find(p=>p.id==='hinge.plate.'+s)
    const saddle=b.parts.find(p=>p.id==='latch.saddle.'+s)
    const bar=b.parts.find(p=>p.id==='latch')
    assert.ok(plate&&plate.max[1]<=plan.measures.height,'hinge plates do not break through the tabletop')
    assert.ok(plate.max[1]>underside,'hinge plates are embedded in the tabletop')
    assert.ok(saddle&&Math.abs(saddle.max[1]-underside)<1e-6,'latch saddles meet the tabletop underside')
    assert.ok(bar.min[1]<saddle.max[1]&&bar.max[1]>saddle.min[1],'the latch bar is held by its saddles')
  }
})

test('integrated market plans rest on the ground within one millimetre in near, mid and far LOD',()=>{
  const materials=createMaterials({size:0})
  try {
    for (const kind of kinds) for (const lod of ['near','mid','far']) {
      const plan=planObject(kind),object=buildObject(plan,{lod,materials})
      try {
        object.group.updateMatrixWorld(true)
        const bounds=new Box3().setFromObject(object.group,true)
        assert.ok(bounds.min.y>=-.001&&bounds.min.y<=.001001,`${kind}/${lod} ground Y ${bounds.min.y}`)
        assert.ok(bounds.max.y<=plan.size[1]+.02,`${kind}/${lod} exceeds nominal height`)
        if (kind==='handcart') {
          assert.ok(Math.abs(object.pose.handleHeight-.74)<1e-8)
          assert.ok(object.pose.rigs['frontWheel.-1']&&object.pose.rigs['rearWheel.1'])
        }
        if (kind==='foldingTable'&&lod==='near') {
          object.setState({fold:1})
          assert.equal(object.pose.state.fold,1)
          object.setState({fold:0})
          assert.ok(object.pose.contacts.filter(c=>c.id.startsWith('foot.')).every(c=>c.active))
        }
        if (kind==='scale'&&lod==='near') {
          object.setState({load:15})
          assert.equal(object.pose.state.load,15)
          assert.ok(Number.isFinite(object.pose.needleAngle))
        }
      } finally { object.dispose() }
    }
  } finally { materials.dispose() }
})

test('market-owned extension kinds reach the delegated stand emitter',()=>{
  const materials=createMaterials({size:0})
  try {
    for (const kind of ['chalkboard','marketStall','bottle']) {
      const object=buildObject(planObject(kind),{materials})
      try {
        assert.ok(object.parts.length>0,kind+' emits parts')
        assert.ok(object.stats.drawCalls>0,kind+' has visible geometry')
      } finally { object.dispose() }
    }
  } finally { materials.dispose() }
})
