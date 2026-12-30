import assert from 'node:assert/strict'
import { lensFor } from './core/index.mjs'
import { actions, film, frameCount, shot, stateAt } from './camera.mjs'

export function lensAt(view, time) {
  const {camera,framing} = shot(view,time)
  return {...lensFor(camera,framing),sensorHeight:camera.getFilmHeight()}
}

// The public light control draws a growing prefix of a batch. Split
// that batch at the authored part boundaries and record the precise
// frame each globe appears. The unlit opal globes stay in place.
function chandelier(model,channels,tracks,finishes) {
  const mesh=model.group.children.find(m=>m.userData.rig==='lit')
  const g=mesh.geometry, lamps=model.parts.filter(p=>p.rig==='lit')
  assert.equal(lamps.length,model.plan.measures.lamps)
  const {keys}=channels[0], frames=[]
  for(let n=keys[0][0];n<=keys.at(-1)[0];n++) {
    model.setState(stateAt(channels,n))
    const count=mesh.visible ? g.drawRange.count : 0
    const lit=lamps.filter(p=>p.first+p.count<=count)
    assert.equal(lit.reduce((a,p)=>a+p.count,0),count)
    assert.ok(lit.length>=frames.length)
    while(frames.length<lit.length) frames.push(n)
  }
  assert.equal(frames.length,lamps.length)
  g.clearGroups()
  mesh.material=lamps.map(({id,first,count},i)=>{
    const mat=mesh.material.clone()
    const motion=model.plan.kind+'/'+id
    mat.name=motion
    mat.userData={kind:'practical',motion}
    g.addGroup(first,count,i)
    tracks[motion]={visibleFrom:frames[i]}
    finishes.push(mat)
    return mat
  })
}

// Sample the public controls together. Each moving rig gets one
// absolute track shared by all material batches, with no simulation
// history to recover on a machine that starts halfway through a cut.
export function bakeFilm(stage, restoreTime, finishes) {
  const {fps,size} = film
  const cameras = Array.from({length:frameCount},(_,i)=>lensAt('film',i/fps))
  const tracks = {}
  for (const [kind,channels] of actions) {
    if (kind==='wheelChandelier') continue
    const {model} = stage.stock.get(kind)
    const {group}=model
    const first=Math.min(...channels.map(c=>c.keys[0][0]))
    const last=Math.max(...channels.map(c=>c.keys.at(-1)[0]))
    const rigs = Object.groupBy(group.children,m=>m.userData.rig)
    const entries = Object.entries(rigs).map(([name,meshes])=>({
      id:kind+'/'+name, meshes, poses:[],
      shapes:meshes.map(m=>[m.visible,m.count,m.geometry.drawRange.start,m.geometry.drawRange.count])
    }))
    for (let n=first; n<=last; n++) {
      model.setState(stateAt(channels,n))
      group.updateMatrixWorld(true)
      for (const {id,meshes,poses,shapes} of entries) {
        const pose=meshes[0].matrixWorld
        for (const [i,m] of meshes.entries()) {
          const {start,count}=m.geometry.drawRange
          assert.deepEqual([m.visible,m.count,start,count],shapes[i],id+' needs a geometry change')
          assert.ok(pose.equals(m.matrixWorld),id+' has inconsistent transforms')
        }
        poses.push(pose.toArray())
      }
    }
    let moving=false
    for (const {id,meshes,poses} of entries) {
      if (!poses.some(p=>p.some((v,i)=>Math.abs(v-poses[0][i])>1e-8))) continue
      assert.ok(meshes.some(m=>m.visible),id+' is hidden')
      for (const mesh of meshes) mesh.userData.motion=id
      tracks[id]={first,poses}
      moving=true
    }
    assert.ok(moving,'Missing motion for '+kind)
  }
  stage.pose(restoreTime)
  // Archive every overlay even when the start frame has the lamps off.
  chandelier(stage.stock.get('wheelChandelier').model,actions.get('wheelChandelier'),tracks,finishes)
  return {fps,size,cameras,tracks,hold:film.hold}
}

export function checkFilmArchive(scene) {
  const {fps,size,cameras,tracks,hold} = scene.animation
  assert.equal(fps,30)
  assert.deepEqual(size,[1280,720])
  assert.equal(cameras.length,frameCount)
  assert.equal(hold,frameCount-90)
  for (const [i,camera] of cameras.entries())
    assert.deepEqual(camera,lensAt('film',i/fps),'Camera at frame '+i)
  assert.deepEqual(cameras.at(-1),{...lensAt('overview'),size})
  const animated = scene.meshes.filter(m=>m.motion)
  assert.deepEqual(new Set(animated.map(m=>m.motion)),new Set(Object.keys(tracks)))
  assert.deepEqual(new Set(animated.map(m=>m.part)),new Set(actions.keys()))
  for (const {motion,world} of animated) {
    const {first,poses,visibleFrom}=tracks[motion]
    if (visibleFrom!==undefined) {
      assert.ok(Number.isInteger(visibleFrom)&&visibleFrom>0&&visibleFrom<hold)
      continue
    }
    assert.ok(first>=0 && first+poses.length<=hold+1)
    assert.deepEqual(world,scene.time===0 ? poses[0] : poses.at(-1),motion)
    for (const pose of poses)
      assert.ok(pose.length===16 && pose.every(Number.isFinite),motion)
  }
}
