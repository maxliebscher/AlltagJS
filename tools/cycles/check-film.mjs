import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Box3, Matrix4, Raycaster, Triangle, Vector3 } from 'three'
import { describeObject } from 'alltagjs/plan'
import { actions, film, shot, shots, stateAt } from './camera.mjs'
import { openings, room } from './hall.mjs'
import { transform } from './stage.mjs'

// The bounding prism of a coach also contains the empty space between
// its wheels. Test the actual triangles for single props in the way.
function obstacles(stage) {
  return [...stage.props,...stage.fixtures].filter(p=>p.finish!=='pane').map(prop=>{
    const {w,d,bottom,top}=prop, stock=stage.stock.get(prop.kind)
    const box=new Box3(new Vector3(-w/2,bottom,-d/2),new Vector3(w/2,top,d/2))
      .applyMatrix4(transform(prop,0))
    const meshes=stock&&!stock.batch ? stock.model.group.children.filter(m=>m.userData.slot!=='window') : null
    return {prop,box,meshes}
  })
}

const sky = openings.flatMap(({position,size})=>[0,.21,-.21,.39,-.39].map(u=>
  new Vector3(...position).add(new Vector3(size[0]*u,0,0))))
for (let z=room.back+2.5;z<room.front;z+=5)
  for(const height of [3,5.46,7.94]) sky.push(new Vector3(room.west-.6,height,z+.31))

// Aim through broad faces of each moving mesh. A wheel, for example,
// has open space between its spokes.
function targets(mesh,part) {
  const {attributes:{position},index,drawRange}=mesh.geometry
  const tri=new Triangle(), faces=[]
  const start=part?.first ?? drawRange.start
  for (let i=start;i<Math.min(index.count,start+(part?.count ?? drawRange.count));i+=3) {
    tri.setFromAttributeAndIndices(position,index.getX(i),index.getX(i+1),index.getX(i+2))
    faces.push({area:tri.getArea(),point:tri.getMidpoint(new Vector3())})
  }
  faces.sort((a,b)=>b.area-a.area)
  return faces.slice(0,12).map(({area,point})=>({mesh,area,point}))
}

function visibleLight(group,moving,candidates,eye,blocks,globe) {
  const cast = new Raycaster(), ray=cast.ray, hit=new Vector3()
  function clear(a,b) {
    ray.origin.copy(a)
    ray.direction.subVectors(b,a).normalize()
    cast.near=.00001
    cast.far=a.distanceTo(b)-cast.near
    return !blocks.some(({box,meshes})=>ray.intersectBox(box,hit) && hit.distanceTo(a)<cast.far &&
      (!meshes || cast.intersectObjects(meshes,false).length>0))
  }
  for (const {mesh,point} of candidates) {
    const target=point.clone().applyMatrix4(mesh.matrixWorld)
    if (!clear(eye,target)) continue
    cast.far+=.00002
    const front=cast.intersectObjects(group.children,false)[0]
    if (!front || !moving.includes(front.object)) continue
    if (globe) {
      if (front.faceIndex*3>=globe.first && front.faceIndex*3<globe.first+globe.count) return true
      continue
    }
    const p=front.point
    const normal=front.face.normal.clone().transformDirection(front.object.matrixWorld)
    if (normal.dot(ray.direction)>0) normal.negate()
    for (const light of sky) {
      if (!clear(p,light) || ray.direction.dot(normal)<.05) continue
      if (!cast.intersectObjects(group.children,false).length) return true
    }
  }
  return false
}

// The close lenses can crop a base or the blank paper. Keep the actual
// mechanism inside the gate and check the scale of that moving detail.
const details={
  pocketWatch:['lid'], gearPair:['wheel','pinion'], telegraphKey:['lever'],
  violinCase:['lid'], typewriter:['bar','key'], balanceScale:['left','right','beam'],
  spinningTop:['top']
}

function frameBounds(meshes,camera) {
  const box=new Box3(),basis=new Matrix4(),point=new Vector3()
  for (const mesh of meshes) {
    const {attributes:{position},index,drawRange}=mesh.geometry
    basis.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse).multiply(mesh.matrixWorld)
    const end=Math.min(index.count,drawRange.start+drawRange.count)
    for (let i=drawRange.start;i<end;i++)
      box.expandByPoint(point.fromBufferAttribute(position,index.getX(i)).applyMatrix4(basis))
  }
  return box
}

function controlsMoving(channels,n) {
  const current=stateAt(channels,n)
  return [n-1,n+1].some(k=>{
    const other=stateAt(channels,k)
    return Object.keys(current).some(key=>current[key]!==other[key])
  })
}

function checkClose(subject,group,camera,framing,mm,n) {
  const named=details[subject]
  const meshes=group.children.filter(m=>m.visible && named.includes(m.userData.rig))
  const {min:a,max:b}=frameBounds(meshes,camera)
  const edge=Math.max(-a.x,b.x,-a.y,b.y)
  const size=Math.max((b.x-a.x)*640,(b.y-a.y)*360)
  assert.ok(a.z>-1 && b.z<1 && edge<=.94,subject+' needs a 3% margin at '+n+' ('+edge+')')
  assert.ok(size>110,subject+' too small at '+n)
  if (subject==='pocketWatch'||subject==='telegraphKey') {
    const point=(subject==='pocketWatch'?new Vector3(0,.01,0):new Vector3(.030,.0281,0))
      .applyMatrix4(group.matrixWorld).applyMatrix4(camera.matrixWorldInverse)
    const {focus,aperture}=framing, f=mm/1000
    const blur=Math.abs((point.z+focus)/point.z)*2*aperture*f/(focus-f)*film.size[0]/.036
    assert.ok(blur<1.6,subject+' out of focus at '+n+' ('+blur+' px)')
  }
}

function checkSounds(stage) {
  const {fps,events}=JSON.parse(readFileSync(new URL('./film-sounds.json',import.meta.url)))
  assert.equal(fps,film.fps)
  assert.deepEqual(new Set(events.map(e=>e.object)),new Set(actions.keys()))
  const cues=(object,kind)=>events.filter(e=>e.object===object&&e.kind===kind).map(e=>e.frame)
  for(const [i,{frame,time,object,kind,contact,until,pitchFrames}] of events.entries()) {
    assert.ok(Number.isInteger(frame) && frame>=0 && (!i||frame>=events[i-1].frame))
    assert.ok((until??frame)<film.hold && Math.abs(time-frame/fps)<1e-6 && kind && contact)
    const channels=actions.get(object)
    assert.ok(controlsMoving(channels,frame),object+' has no motion at sound frame '+frame)
    if(until!==undefined) assert.ok(until>frame && controlsMoving(channels,until))
    if(pitchFrames) {
      const count=stage.stock.get(object).model.plan.measures.teeth[0]
      const tooth=n=>Math.floor(count*stateAt(channels,n).turn)
      const crossings=[]
      for(let n=frame+1;n<=until;n++) if(tooth(n)!==tooth(n-1)) crossings.push(n)
      assert.deepEqual(pitchFrames,crossings)
    }
  }
  // GO in international Morse. Three frames per dot, one unit
  // between elements and three between the letters.
  const down=cues('telegraphKey','tap'),up=cues('telegraphKey','tick')
  assert.deepEqual(down.map((n,i)=>up[i]-n),[9,9,3,9,9,9])
  assert.deepEqual(down.slice(1).map((n,i)=>n-up[i]),[3,3,9,3,3])
  for(const n of down) assert.equal(stateAt(actions.get('telegraphKey'),n).press,1)
  for(const n of up) assert.equal(stateAt(actions.get('telegraphKey'),n).press,0)
  const writer=actions.get('typewriter'), plan=stage.stock.get('typewriter').model.plan
  const strikes=writer.find(c=>c.control==='key').keys.filter(([,v])=>v===1).map(([n])=>n)
  const stops=cues('typewriter','clack'), advances=cues('typewriter','tick')
  assert.deepEqual(stops.slice(0,-1),strikes)
  const column=n=>describeObject(plan,stateAt(writer,n)).column
  assert.equal(advances.length,strikes.length)
  for (const [i,n] of advances.entries()) {
    assert.ok(n>strikes[i] && n<stops[i+1])
    assert.equal(column(n),column(strikes[i])+1)
  }
  assert.ok(column(stops.at(-1))<column(strikes[0]))
  const switches=[], lamps=stage.stock.get('wheelChandelier').model.plan.measures.lamps
  const lit=n=>Math.round(stateAt(actions.get('wheelChandelier'),n).light*lamps)
  for(let n=1;n<film.hold;n++) if (lit(n)!==lit(n-1)) switches.push(n)
  assert.deepEqual(cues('wheelChandelier','click'),switches)
  console.log(events.length+' sound cues aligned to the public controls.')
}

// A large panel can be in view even when its prop's origin is outside
// the picture. Test a point on the moving surface in screen space, then
// trace the actual sightline through the case and the surrounding props.
function inFrame({mesh,point},camera) {
  const q=point.clone().applyMatrix4(mesh.matrixWorld).project(camera)
  return Math.abs(q.z)<1 && Math.abs(q.x)<.985 && Math.abs(q.y)<.985
}

export function checkCues(stage) {
  checkSounds(stage)
  stage.pose(film.duration)
  // Guard the film's choice of detail level and the end of each printed
  // draw range. The library may contain a mark that the export omits.
  for (const [kind,ids] of Object.entries({
    pocketWatch:['numerals','minute.track','seconds.track','seconds.hand','crystal'],
    typewriter:['letters','letter.h','ribbon.1','spool.cap.-1','spool.cap.1'],
    violinCase:['purfling.-1','purfling.1','back.inside','string.0','string.3'],
    balanceScale:['scale.divisions'], messagePad:['writing'], tobaccoPipe:['match.head.0'],
    playingCards:['face.0','face.6'], roomKey:['number.back'], postcardStand:['cards.0']
  })) {
    const {model}=stage.stock.get(kind)
    for (const id of ids) {
      const part=model.parts.find(p=>p.id===id)
      assert.ok(part?.count,kind+' lacks '+id)
      const mesh=model.group.children.find(m=>m.userData.rig===part.rig && m.userData.slot===part.slot)
      const {start,count}=mesh.geometry.drawRange
      assert.ok(mesh.visible && part.first>=start && part.first+part.count<=start+count,
        kind+' hides '+id)
    }
  }
  const solids=obstacles(stage)
  for (const [view,kind,name] of [
    ['garden','wheelbarrow','frame/paint'], ['kitchen','enamelPot','fixed/enamel'],
    ['workshop','handDrill','wheel/paint'], ['workshop','benchPlane','fixed/wood'],
    ['workshop','clawHammer','rest/steel'], ['workshop','combinationPliers','left/rubber']
  ]) {
    const {model,copies}=stage.stock.get(kind)
    const mesh=model.group.children.find(m=>m.name===name)
    const blocks=solids.filter(({prop})=>prop!==copies[0])
    assert.ok(visibleLight(model.group,[mesh],targets(mesh),shot(view).camera.position,blocks),
      view+' lacks a visible, sky-lit surface on '+kind)
  }
  const reveal=shots.at(-1), active=new Set()
  let checks=0
  for (const [kind,channels] of actions) {
    const {model,copies}=stage.stock.get(kind)
    const group=model.group, blocks=solids.filter(({prop})=>prop!==copies[0])
    const close=shots.find(s=>s.subject===kind)
    const moving=new Set()
    model.setState(stateAt(channels,0))
    const start=group.children.map(m=>m.matrix.clone())
    for(const {keys} of channels) for(const [n] of keys) {
      model.setState(stateAt(channels,n))
      group.children.forEach((m,i)=>{
        if (!m.matrix.equals(start[i]) || m.userData.rig==='lit') moving.add(m)
      })
    }
    const parts=[...moving]
    const lit=kind==='wheelChandelier'
    const candidates=lit ? [] : parts.flatMap(targets).sort((a,b)=>b.area-a.area)
    assert.ok(parts.length,kind+' has no moving faces')
    let revealed=0
    for(let n=0;n<film.hold;n++) {
      const isClose=close && n>=close.first && n<=close.last
      if(!isClose && (n<reveal.first || !controlsMoving(channels,n))) continue
      const {camera,framing,mm}=shot('film',n/film.fps)
      // Other actors can cross the same line of sight. Pose them too.
      stage.pose(n/film.fps)
      if (isClose) checkClose(kind,group,camera,framing,mm,n)
      let globe
      if (lit) {
        const lamps=model.parts.filter(p=>p.rig==='lit')
        const previous=Math.round(stateAt(channels,n-1).light*lamps.length)
        if (Math.round(stateAt(channels,n).light*lamps.length)===previous) continue
        globe=lamps[previous]
        assert.ok(parts[0].visible && parts[0].geometry.drawRange.count===globe.first+globe.count)
      }
      const inspect=isClose ? parts.filter(m=>details[kind].includes(m.userData.rig)) : parts
      const faces=(lit ? targets(parts[0],globe) : candidates).filter(p=>inspect.includes(p.mesh)&&inFrame(p,camera))
      const visible=visibleLight(group,inspect,faces,camera.position,blocks,globe)
      assert.ok(visible,kind+' lacks a visible lit face at frame '+n)
      if(!isClose) { active.add(n); revealed++ }
      checks++
    }
    if (channels.some(c=>c.keys.at(-1)[0]>reveal.first)) assert.ok(revealed>0,kind+' missing from reveal')
  }
  let still=0
  for(let n=reveal.first;n<film.hold;n++) {
    const a=shot('film',n/film.fps).camera,b=shot('film',(n+1)/film.fps).camera
    assert.ok(a.position.distanceTo(b.position)>0,'Stationary dolly at '+n)
    still=active.has(n) ? 0 : still+1
    assert.ok(still<=film.fps,'More than a second without visible prop motion at '+n)
  }
  console.log(checks+' checks of visible motion and lighting. '+active.size+' reveal frames with active props.')
}
