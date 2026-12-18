// Item links frame the supplemental model through open air. For every showcase
// kind on every supported slope and three viewport ratios, sampled sight lines
// from the chosen eye to the item stay outside the yard walls, the façades and
// every placed row; the eye stays in the yard or high above the walls, and the
// whole swept item still fills the window. A clear authored view is kept as is.
import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { buildObject, createMaterials } from '../src/index.js'
import { locationPlan, ITEM } from '../demo/locations.js'
import { showcase, itemInfo, sweep, frame, sway } from '../demo/showcase.js'
import items from '../demo/items.js'

// Camera settings as demo/studio.js derives them: aspect, fov and the window
// above the dock in full-frame NDC.
const screens={desktop:[1312/824,36,.88,-.7],mobile:[390/844,58,.87,-.66],wide:[1920/1080,36,.9,-.75]}
const slopes=[-8,-5,0,6,12],near=.012
const inside=({x,z,w,g},p,pad)=>p.x>x[0]-pad&&p.x<x[1]+pad&&p.z>z[0]-pad&&p.z<z[1]+pad&&
  p.y+g*p.z>w[0]-pad&&p.y+g*p.z<w[1]+pad
const overlaps=({x,z,w,g},b)=>x[0]<b.max.x&&x[1]>b.min.x&&z[0]<b.max.z&&z[1]>b.min.z&&
  w[0]<b.max.y+Math.max(g*b.min.z,g*b.max.z)&&w[1]>b.min.y+Math.min(g*b.min.z,g*b.max.z)

function corners(bounds,matrix,shrink=0) {
  const center=bounds.getCenter(new T.Vector3())
  return Array.from({length:8},(_,i)=>new T.Vector3(i&1?bounds.max.x:bounds.min.x,i&2?bounds.max.y:bounds.min.y,
    i&4?bounds.max.z:bounds.min.z).lerp(center,shrink).applyMatrix4(matrix))
}
// Independent check by dense sampling, 1 cm apart along each sight line, against
// blocks grown by pad. Returns the reasons a shot fails.
function inspect(shot,{bounds,matrix,room,spin},[aspect,fov,top,bottom],pad=0) {
  const faults=[],target=new T.Vector3(...shot.target),own=bounds.clone().applyMatrix4(matrix).expandByScalar(.02)
  const blocks=room.blocks.filter(b=>!overlaps(b,own))
  const points=[target,...corners(bounds,matrix,.15)],p=new T.Vector3()
  for (const turn of spin?[-spin,-spin/2,0,spin/2,spin]:[0]) {
    const eye=new T.Vector3(...shot.eye).sub(target).applyAxisAngle(new T.Vector3(0,1,0),turn).add(target)
    const [x0,z0,x1,z1]=room.yard
    // With a margin the eye must also stand in the yard, as the framing prefers.
    if (!(eye.x>x0&&eye.x<x1&&eye.z>z0&&eye.z<z1)&&(pad||eye.y+room.grade*eye.z<room.over)) faults.push('eye outside the yard')
    for (const q of points) {
      // Only blocks whose plan rectangle meets the segment's can stop it.
      const near=blocks.filter(({x,z})=>x[0]-pad<Math.max(eye.x,q.x)&&x[1]+pad>Math.min(eye.x,q.x)&&
        z[0]-pad<Math.max(eye.z,q.z)&&z[1]+pad>Math.min(eye.z,q.z))
      const steps=Math.ceil(eye.distanceTo(q)/.01)
      for (let i=0;near.length&&i<=steps;i++) {
        p.lerpVectors(eye,q,i/steps*.985)
        if (near.some(b=>inside(b,p,pad))) {faults.push('sight line blocked at '+p.toArray().map(v=>v.toFixed(2)));break}
      }
    }
  }
  // Every swept corner lies inside the window and the item is not a dot.
  const camera=new T.PerspectiveCamera(fov,aspect,near,110)
  camera.position.fromArray(shot.eye)
  camera.lookAt(target)
  camera.updateMatrixWorld()
  let reach=0
  for (const c of corners(bounds,matrix)) {
    const {x,y}=c.project(camera)
    if (Math.abs(x)>1.001||y>top+.001||y<bottom-.001) faults.push('corner outside the window')
    // Bottom and projected y are both negative below the centre.
    reach=Math.max(reach,Math.abs(x),y>0?y/top:y/bottom)
  }
  if (reach<.45) faults.push('item drawn too small ('+reach.toFixed(2)+')')
  return [...new Set(faults)]
}

test('every item link has a clear, filled view on all slopes and viewport ratios',()=>{
  const materials=createMaterials({size:0}),failures=[]
  let kept=0
  try {
    for (const kind of showcase) {
      const {view,moving}=itemInfo(kind)
      assert.deepEqual(view,items[kind].view)
      let bounds=null
      for (const slope of slopes) {
        const row=locationPlan({site:'gate',seed:1993,stage:'work',slope,item:kind}).placed.find(r=>r.id===ITEM)
        assert.ok(row?.room,kind+' at '+slope+'° has a placement and a sight room')
        if (!bounds) {
          const model=buildObject(row.plan,{lod:'far',materials})
          bounds=sweep(model)
          model.dispose()
        }
        const matrix=new T.Matrix4().fromArray(row.matrix),spin=moving?0:sway
        for (const [screen,settings] of Object.entries(screens)) {
          const [aspect,fov,top,bottom]=settings,options={aspect,fov,top,bottom,near,spin}
          const shot=frame(bounds,matrix,view,{...options,room:row.room})
          const faults=inspect(shot,{bounds,matrix,room:row.room,spin},settings)
          if (faults.length) failures.push(kind+' · '+slope+'° · '+screen+': '+faults.join(', '))
          // The authored view stays untouched wherever it was already clear with
          // a margin wider than the 4 cm the framing keeps from any block.
          const plain=frame(bounds,matrix,view,options)
          if (!inspect(plain,{bounds,matrix,room:row.room,spin},settings,.06).length) {
            assert.deepEqual(shot.eye,plain.eye,kind+' · '+slope+'° · '+screen)
            kept++
          }
        }
      }
    }
  } finally {
    materials.dispose()
  }
  assert.deepEqual(failures,[])
  assert.ok(kept>0)
})

test('the stirrup hoe link no longer looks into the east wall at 0°',()=>{
  if (!showcase.includes('stirrupHoe')) return
  const row=locationPlan({site:'gate',seed:1993,stage:'work',slope:0,item:'stirrupHoe'}).placed.find(r=>r.id===ITEM)
  const materials=createMaterials({size:0}),model=buildObject(row.plan,{lod:'far',materials})
  try {
    const bounds=sweep(model),matrix=new T.Matrix4().fromArray(row.matrix)
    const [aspect,fov,top,bottom]=screens.desktop
    const shot=frame(bounds,matrix,itemInfo('stirrupHoe').view,{aspect,fov,top,bottom,near,spin:0,room:row.room})
    assert.ok(shot.eye[0]<4.13,'eye at x '+shot.eye[0].toFixed(2)+' reaches the east wing wall')
  } finally {
    model.dispose()
    materials.dispose()
  }
})
