import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {MeshBasicMaterial} from 'three'
import {buildObject,createMaterials,describeObject,planObject} from '../src/index.js'
import {fitBicycle} from '../src/use.js'
import {streetSpecs} from '../src/street/plans.js'

const kinds=Object.keys(streetSpecs)
const palette=createMaterials({size:0})

function finiteGeometry(object){
  let triangles=0
  for(const mesh of object.group.children){
    const position=mesh.geometry.attributes.position
    assert.ok(position?.count>0,mesh.name+' has no vertices')
    for(let i=0;i<position.array.length;i++)assert.ok(Number.isFinite(position.array[i]),mesh.name+' has a non-finite vertex')
    assert.ok(mesh.geometry.index?.count>0,mesh.name+' has no triangles')
    assert.equal(mesh.geometry.index.count%3,0,mesh.name+' has an incomplete triangle')
    triangles+=mesh.geometry.index.count/3
  }
  assert.ok(triangles>0)
  return triangles
}

function transformBounds(min,max,frame){
  const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity]
  for(const x of [min[0],max[0]])for(const y of [min[1],max[1]])for(const z of [min[2],max[2]]){
    for(let i=0;i<3;i++){
      const value=frame.x[i]*x+frame.y[i]*y+frame.z[i]*z+frame.origin[i]
      lo[i]=Math.min(lo[i],value)
      hi[i]=Math.max(hi[i],value)
    }
  }
  return [lo,hi]
}

function unionBounds(bounds){
  return [0,1].map(side=>[0,1,2].map(axis=>side
    ?Math.max(...bounds.map(bound=>bound[1][axis]))
    :Math.min(...bounds.map(bound=>bound[0][axis]))))
}

function posedCollisionBounds(boxes,pose){
  return boxes.map(box=>{
    const half=box.size.map(value=>value/2)
    return transformBounds(half.map(value=>-value),half,{...pose.rigs[box.rig??'fixed'],origin:box.position})
  })
}

test('street catalogue contains the complete 1981 street furniture family',()=>{
  assert.deepEqual(kinds,[
    'wireBin','ashBin','dustbin','mailbox','bikeRack','bikeHoop','bollard',
    'posterStand','posterColumn','timetable','stopSign','newsBox','phoneBooth','handPump'
  ])
  for(const kind of kinds){
    assert.equal(streetSpecs[kind].family,'street')
    assert.ok(streetSpecs[kind].size.every(value=>value>0))
    assert.ok(Array.isArray(streetSpecs[kind].measures.panels))
  }
})

test('all street plans describe grounded contacts and exact front-facing panels',()=>{
  for(const kind of kinds){
    const plan=planObject(kind,{seed:1981,finish:'pine'})
    const pose=describeObject(plan)
    assert.ok(pose.collision.length>0,kind+' lacks collision bounds')
    assert.ok(pose.spaces.length>0,kind+' lacks an operating clearance')
    const collisionIds=pose.collision.map(box=>box.id)
    assert.equal(new Set(collisionIds).size,collisionIds.length,kind+' repeats a collision id')
    for(const contact of pose.contacts)assert.equal(contact.position[1],0,kind+' contact '+contact.id+' is below or above the floor')
    for(const panel of plan.measures.panels){
      assert.equal(panel.at.length,3)
      assert.ok(panel.width>0&&panel.height>0)
      assert.ok(Number.isFinite(panel.yaw))
      if(panel.arcRadius){
        const radial=Math.hypot(panel.at[0],panel.at[2])
        assert.ok(Math.abs(radial-panel.arcRadius-.001)<.0002,kind+' panel '+panel.id+' is not 1 mm off its curved surface')
      }
    }
  }
})

test('all 14 models compile, accept graphic overlays and dispose their geometry',()=>{
  const overlayMaterials=[]
  for(const kind of kinds){
    const plan=planObject(kind,{seed:1981,finish:'pine'})
    const graphics={get(_plan,panel){
      const material=new MeshBasicMaterial({color:0xffffff})
      overlayMaterials.push(material)
      return material
    }}
    const object=buildObject(plan,{lod:'near',materials:palette,graphics})
    const panels=plan.measures.panels
    assert.equal(object.group.children.filter(mesh=>mesh.name.startsWith('graphic/')).length,panels.length,kind+' panel count')
    assert.ok(object.stats.drawCalls>0,kind+' has no draw calls')
    assert.ok(object.stats.triangles>0,kind+' has no triangles')
    assert.ok(object.stats.bytes>0,kind+' has no vertex storage')
    assert.ok(finiteGeometry(object)>0)
    object.dispose()
    assert.equal(object.group.children.length,0,kind+' did not release its meshes')
    object.dispose()
  }
  for(const material of overlayMaterials)material.dispose()
})

test('nominal sizes match the measured default near bounds without clipping',()=>{
  for(const kind of kinds){
    const plan=planObject(kind,{seed:1981,finish:'pine'})
    const object=buildObject(plan,{lod:'near',materials:palette})
    object.group.updateMatrixWorld(true)
    const size=new T.Box3().setFromObject(object.group).getSize(new T.Vector3()).toArray()
    for(let axis=0;axis<3;axis++){
      assert.ok(size[axis]<=plan.size[axis]+.001,kind+' clips its axis '+axis+' envelope')
      assert.ok(plan.size[axis]<=size[axis]*1.15,kind+' overstates its axis '+axis+' envelope')
    }
    object.dispose()
  }
})

test('collision bounds cover the rendered models at rest and at each control limit',()=>{
  const controls={
    wireBin:{pull:1},ashBin:{lid:1},dustbin:{lid:1},mailbox:{flap:1},
    newsBox:{hatch:1},phoneBooth:{door:1},handPump:{stroke:1}
  }
  for(const kind of kinds){
    const states=[{}]
    if(controls[kind])states.push(controls[kind])
    for(const state of states){
      const plan=planObject(kind,{seed:1981,finish:'pine',state})
      const object=buildObject(plan,{lod:'near',materials:palette})
      const pose=object.pose
      const actual=unionBounds(object.parts.map(part=>transformBounds(part.min,part.max,pose.rigs[part.rig])))
      const collision=unionBounds(posedCollisionBounds(object.collision,pose))
      for(let axis=0;axis<3;axis++){
        assert.ok(collision[0][axis]<=actual[0][axis]+.002,kind+' collision misses its low bound on axis '+axis)
        assert.ok(collision[1][axis]>=actual[1][axis]-.002,kind+' collision misses its high bound on axis '+axis)
      }
      object.dispose()
    }
  }
})

test('moving street parts have normalized, deterministic controls',()=>{
  const variants={
    wireBin:{pull:1},ashBin:{lid:1},dustbin:{lid:1},mailbox:{flap:1},
    newsBox:{hatch:1},phoneBooth:{door:1},handPump:{stroke:1}
  }
  for(const [kind,state] of Object.entries(variants)){
    const plan=planObject(kind,{seed:1981})
    const closed=describeObject(plan)
    const open=describeObject(plan,state)
    const rig=Object.keys(state)[0]
    const frameName=kind==='wireBin'?'insert':kind==='mailbox'?'flap':kind==='newsBox'?'hatch':kind==='phoneBooth'?'door':kind==='handPump'?'lever':'lid'
    assert.ok(open.rigs[frameName],kind+' has no '+frameName+' rig')
    assert.notDeepEqual(open.rigs[frameName],closed.rigs[frameName],kind+' control did not move its rig')
    const object=buildObject(plan,{materials:palette})
    object.setState(state)
    assert.deepEqual(object.pose.state[rig],state[rig])
    object.dispose()
  }
  const plan=planObject('wireBin',{seed:1981})
  const extended=describeObject(plan,{pull:1})
  assert.equal(extended.insertPullDistance,plan.measures.insertPull)
  assert.equal(extended.rigs.insert.origin[2],plan.measures.insertPull)
})

test('double bicycle rack has two measured channels and clear two metre approaches',()=>{
  const plan=planObject('bikeRack',{seed:1981})
  const pose=describeObject(plan)
  const approaches=pose.spaces.filter(space=>space.id.startsWith('bike.approach.'))
  assert.equal(approaches.length,2)
  for(const approach of approaches){
    assert.equal(approach.size[0],.70)
    assert.equal(approach.size[2],2)
    assert.ok(Math.abs(approach.position[2]-approach.size[2]/2-plan.measures.entryZ)<1e-12)
  }
  for(const slot of [0,1])assert.equal(fitBicycle(plan,{slot,tyre:plan.measures.wheelWidth}).ok,true)
  const rack=buildObject(plan,{materials:palette})
  for(const part of rack.parts)assert.ok(part.max[2]<plan.measures.entryZ,part.id+' obstructs the open +Z rack entrance')
  rack.dispose()
})

test.after(()=>palette.dispose())
