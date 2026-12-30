import assert from 'node:assert/strict'
import { Box3, Matrix4, Raycaster, Triangle, Vector3 } from 'three'
import { actions, controlAt, film, shot } from './camera.mjs'
import { openings } from './hall.mjs'
import { transform } from './stage.mjs'

// A clear segment through these enclosing boxes is also clear of the
// actual geometry. The moving prop is tested against its triangles,
// including any stationary case or mounting that could conceal a hinge.
function obstacles(stage) {
  return [...stage.props,...stage.fixtures].filter(p=>p.finish!=='pane').map(p=>({
    prop:p, box:new Box3(new Vector3(-p.w/2,p.bottom,-p.d/2),new Vector3(p.w/2,p.top,p.d/2))
      .applyMatrix4(transform(p,0))
  }))
}

const sky = openings.flatMap(({position,size})=>[0,.21,-.21,.39,-.39].map(u=>
  new Vector3(...position).add(new Vector3(size[0]*u,0,0))))

// Aim through broad faces of each moving mesh. A wheel, for example,
// has open space between its spokes.
function targets(mesh) {
  const {attributes:{position},index,drawRange}=mesh.geometry
  const tri=new Triangle(), faces=[]
  for (let i=drawRange.start;i<Math.min(index.count,drawRange.start+drawRange.count);i+=3) {
    tri.setFromAttributeAndIndices(position,index.getX(i),index.getX(i+1),index.getX(i+2))
    faces.push({area:tri.getArea(),point:tri.getMidpoint(new Vector3())})
  }
  faces.sort((a,b)=>b.area-a.area)
  return faces.slice(0,12).map(({area,point})=>({mesh,area,point}))
}

function visibleLight(group,moving,candidates,eye,blocks) {
  const cast = new Raycaster(), ray=cast.ray, hit=new Vector3()
  function clear(a,b) {
    ray.origin.copy(a)
    ray.direction.subVectors(b,a).normalize()
    cast.near=.00001
    cast.far=a.distanceTo(b)-cast.near
    return !blocks.some(({box})=>ray.intersectBox(box,hit) && hit.distanceTo(a)<cast.far)
  }
  for (const {mesh,point} of candidates) {
    const target=point.clone().applyMatrix4(mesh.matrixWorld)
    if (!clear(eye,target)) continue
    cast.far+=.00002
    const front=cast.intersectObjects(group.children,false)[0]
    if (!front || !moving.includes(front.object)) continue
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

// Project all drawn vertices, including stationary parts, for every
// exposed frame of the cue. A bounding-sphere centre can hide a clipped
// handle. The first three seconds also keep the watch dial in focus.
export function checkCues(stage) {
  const solids=obstacles(stage), basis=new Matrix4(), point=new Vector3()
  // These were the darkest surfaces in the first gallery. Test the
  // tray, drill wheel and actual tools, not just the wall behind them.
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
  let frames=0, edge=0, blur=0
  for (const [kind,action] of actions) {
    const {model,copies}=stage.stock.get(kind)
    const group=model.group, blocks=solids.filter(({prop})=>prop!==copies[0])
    const meshes=group.children.filter(m=>m.visible)
    const {keys,control}=action
    model.setState({[control]:keys[0][1]})
    const start=meshes.map(m=>m.matrix.clone())
    model.setState({[control]:keys[1][1]})
    const moving=meshes.filter((m,i)=>!m.matrix.equals(start[i]))
    const candidates=moving.flatMap(targets).sort((a,b)=>b.area-a.area)
    assert.ok(candidates.length,kind+' has no moving faces')
    const lo=Math.floor(keys[0][0]*film.fps)
    const hi=Math.ceil(Math.max(keys.at(-1)[0],kind==='pocketWatch'?3:0)*film.fps)
    for (let n=lo;n<=hi;n++) {
      const t=n/film.fps
      const {camera,framing,mm}=shot('film',t)
      model.setState({[control]:controlAt(action,t)})
      group.updateMatrixWorld(true)
      const where=kind+' at '+t.toFixed(3)+'s'
      for (const mesh of meshes) {
        const {attributes:{position},index,drawRange}=mesh.geometry
        basis.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse).multiply(mesh.matrixWorld)
        const end=Math.min(index.count,drawRange.start+drawRange.count)
        for (let i=drawRange.start;i<end;i++) {
          point.fromBufferAttribute(position,index.getX(i)).applyMatrix4(basis)
          edge=Math.max(edge,Math.abs(point.x),Math.abs(point.y))
          if (Math.abs(point.z)>=1 || edge>.96) throw Error(where+' is clipped or too close to the edge')
        }
      }
      if (kind==='pocketWatch') {
        const dial=model.parts.find(p=>p.id==='dial')
        point.fromArray(dial.min).lerp(new Vector3(...dial.max),.5)
          .applyMatrix4(group.matrixWorld).applyMatrix4(camera.matrixWorldInverse)
        const {focus,aperture}=framing, f=mm/1000
        blur=Math.max(blur,Math.abs((point.z+focus)/point.z)*2*aperture*f/(focus-f)*film.size[0]/.036)
        assert.ok(blur<1,where+' dial out of focus')
      }
      assert.ok(visibleLight(group,moving,candidates,camera.position,blocks),where+' lacks a visible, sky-lit face')
      frames++
    }
  }
  console.log(frames+' checks across overlapping cues. Smallest frame margin '+((1-edge)*50).toFixed(1)+'%. '+
    'Maximum opening dial blur '+blur.toFixed(2)+' px. Sight and daylight paths passed.')
}
