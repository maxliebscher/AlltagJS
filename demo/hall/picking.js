import { Raycaster, Vector2, Vector3 } from 'three'
import { props } from './plan.js'
import { navigation } from '../camera.js'
import { names } from './actions.js'

// Exact mesh picking on the workpieces, plus a small screen-space allowance
// for slender chains, spaces between spokes and the watch on the distant desk.
export function targets(actors,camera,work,size) {
  const ray=new Raycaster(),meshes=[],centres=new Map()
  for (const [kind,{group,fruit=[]}] of actors) {
    for (const root of [group,...fruit.map(f=>f.group)]) root.traverseVisible(mesh=>{
      if (mesh.isMesh) meshes.push(mesh)
    })
    const [,x,y,z,,w,h]=props.find(row=>row[0]===kind)
    centres.set(kind,{x,y:y+h/2,z,w,h})
  }
  function project(point) {
    const {width:w,height:h}=size()
    const {x,y}=point.clone().project(camera)
    return new Vector2((1+x)*w/2,(1-y)*h/2)
  }
  function pick(p,view,touch=false) {
    const {width:w,height:h}=size(),home=view==='hall'
    ray.setFromCamera(new Vector2(2*p.x/w-1,1-2*p.y/h),camera)
    const hit=ray.intersectObjects(meshes,false).find(h=>home||h.object.userData.actor===view)
    if (hit) return {name:hit.object.userData.actor,hit}
    let best,distance=Infinity
    for (const [id,c] of centres) {
      if (!home&&(id!==view||id==='pocketWatch'||id==='balanceScale')) continue
      const centre=new Vector3(c.x,c.y,c.z)
      const reach=h*.5/Math.tan(camera.fov*Math.PI/360)/centre.distanceTo(camera.position)
      const at=project(centre)
      const margin=touch?23:home?15:6
      const length=home?.5:id==='balanceScale'?.34:.41
      const x=Math.max(0,Math.abs(p.x-at.x)-c.w*length*reach)
      const y=Math.max(0,Math.abs(p.y-at.y)-c.h*length*reach)
      const gap=Math.hypot(x,y)
      if (gap<margin&&gap<distance) {best=id;distance=gap}
    }
    if (!home&&view==='balanceScale') {
      for (const id of ['left','right']) {
        if (p.distanceTo(project(work.point(view,id)))<(touch?32:20)) return {name:view}
      }
    }
    return best?{name:best}:null
  }
  return {project,pick}
}

export function mouseAndTouch({canvas,actors,camera,tour,work,request,select,sound,closeSearch,signal}) {
  const hint=document.getElementById('hint')
  const {project,pick}=targets(actors,camera,work,()=>({width:canvas.clientWidth,height:canvas.clientHeight}))
  const nav=navigation(canvas,delta=>{
    if (tour.moving) return
    clear()
    tour.move(delta)
    request()
  })
  let over,down
  function highlight(kind) {
    if (kind===over) return
    actors.get(over)?.highlight(false)
    over=kind
    actors.get(kind)?.highlight(true)
    request()
  }
  function clear() {
    highlight(null)
    hint.hidden=true
    canvas.style.cursor=''
  }
  const pointer=e=>new Vector2(e.clientX,e.clientY)
  const on=(name,fn)=>canvas.addEventListener(name,fn,{capture:true,signal})
  on('pointerdown',e=>{
    clear()
    if (closeSearch()||tour.moving) return
    if (!e.isPrimary||e.button!==0||e.ctrlKey||e.shiftKey) {cancel();return}
    const p=pointer(e),item=pick(p,tour.name,e.pointerType!=='mouse')
    const action=item&&tour.name!=='hall'?work.begin(item.name,item.hit,p,project):null
    down={p,item,action,id:e.pointerId}
    if (action) {
      nav.enabled=false
      canvas.setPointerCapture(e.pointerId)
    }
  })
  on('pointermove',e=>{
    if (tour.moving) return
    const p=pointer(e)
    if (down&&e.pointerId===down.id) {
      if (p.distanceTo(down.p)>5) down.moved=true
      if (down.moved&&down.action?.move) {
        down.action.move(p)
        sound.play(tour.name)
        request(true)
      }
      return
    }
    if (e.pointerType!=='mouse'||e.buttons) return
    const item=pick(p,tour.name)
    if (!item) {clear();return}
    canvas.style.cursor=tour.name==='hall'?'zoom-in':'pointer'
    if (tour.name!=='hall') return
    highlight(item.name)
    hint.textContent=names[item.name]
    hint.hidden=false
    hint.style.left=Math.min(innerWidth-hint.offsetWidth-12,p.x+15)+'px'
    hint.style.top=Math.max(12,p.y-43)+'px'
  })
  on('pointerup',e=>{
    if (!down||e.pointerId!==down.id) return
    const {action,item,moved,p}=down
    down=null
    nav.enabled=true
    if (moved||p.distanceTo(pointer(e))>5) {
      action?.end?.(false)
      request(!!action)
    } else if (action) {
      if (action.tap()!==false) {sound.play(tour.name);request(true)}
    } else if (tour.name!=='hall') select('hall')
    else if (item) select(item.name)
  })
  function cancel() {
    if (down?.action) {
      down.action.end?.(true)
      request(true)
    }
    down=null
    nav.enabled=true
  }
  on('pointercancel',cancel)
  on('lostpointercapture',cancel)
  on('pointerleave',clear)
  signal.addEventListener('abort',()=>nav.dispose())
  return {clear,project,cancel}
}
