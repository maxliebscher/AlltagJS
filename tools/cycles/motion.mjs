import assert from 'node:assert/strict'
import { lensFor } from './core/index.mjs'
import { actions, controlAt, film, shot } from './camera.mjs'

export const frameCount = film.duration * film.fps

export function lensAt(view, time, size) {
  const {camera,framing} = shot(view,time)
  if (size) framing.size=size
  return {...lensFor(camera,framing),sensorHeight:camera.getFilmHeight()}
}

// Only the public controls know the linkage geometry. Sample them in
// Three.js once, then let Cycles set absolute transforms in any order.
// Store one track per moving rig, shared by its material batches.
export function bakeFilm(stage, restoreTime) {
  const {fps,size} = film
  const cameras = Array.from({length:frameCount},(_,i)=>lensAt('film',i/fps,size))
  const tracks = {}
  for (const [kind,action] of actions) {
    const {model} = stage.stock.get(kind)
    const {group}=model
    const first=Math.floor(action.keys[0][0]*fps)
    const last=Math.min(frameCount-1,Math.ceil(action.keys.at(-1)[0]*fps))
    const rigs = Object.groupBy(group.children,m=>m.userData.rig)
    const entries = Object.entries(rigs).map(([name,meshes])=>({
      id:kind+'/'+name, meshes, poses:[],
      shapes:meshes.map(m=>[m.visible,m.count,m.geometry.drawRange.start,m.geometry.drawRange.count])
    }))
    for (let n=first; n<=last; n++) {
      model.setState({[action.control]:controlAt(action,n/fps)})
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
  return {fps,size,cameras,tracks}
}

export function checkFilmArchive(scene) {
  const {fps,size,cameras,tracks} = scene.animation
  assert.equal(fps,30)
  assert.deepEqual(size,[1280,720])
  assert.equal(cameras.length,900)
  for (const [i,camera] of cameras.entries())
    assert.deepEqual(camera,lensAt('film',i/fps,size),'Camera at frame '+i)
  assert.deepEqual(cameras.at(-1),lensAt('overview',undefined,size))
  const animated = scene.meshes.filter(m=>m.motion)
  assert.deepEqual(new Set(animated.map(m=>m.motion)),new Set(Object.keys(tracks)))
  assert.deepEqual(new Set(animated.map(m=>m.part)),new Set(actions.keys()))
  for (const {motion,world} of animated) {
    const {first,poses}=tracks[motion]
    assert.ok(first>=0 && first+poses.length<=frameCount)
    assert.deepEqual(world,scene.time===0 ? poses[0] : poses.at(-1),motion)
    for (const pose of poses)
      assert.ok(pose.length===16 && pose.every(Number.isFinite),motion)
  }
}
