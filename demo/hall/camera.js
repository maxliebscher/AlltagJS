import { fixtures, lastShot, props } from './plan.js'
import { along, flight, impact, orbit, pose, show, solid, space } from '../camera.js'

const rad=Math.PI/180
// The trailer's horizontal gate is 36 mm. Only the tall and ultra-wide ends
// of the viewport range crop the plate, keeping the benches within reach.
const lenses={
  hall:[lastShot.eye,lastShot.aim,lastShot.mm,[.205,.074,.792,1.08,.063]],
  pocketWatch:[[-.642,1.206,1.524],[-.647,1.035,1.338],49,[.34,.19,.81,1.36,.052]],
  gearPair:[[-.744,1.45,11.178],[-1.088,1.292,9.975],43,[.285,.12,.805,1.24,.058]],
  typewriter:[[-1.46,1.544,11.021],[-1.644,1.179,10.3],40,[.286,.202,.805,1.24,.048]],
  balanceScale:[[.904,2.139,11.959],[1.304,1.242,10.14],42,[.26,.152,.79,1.27,.048]]
}
export const views=Object.keys(lenses)
export function hallRoom() {
  const scenery=fixtures.map(([id,x,y,z,w,h,d,yaw,roll])=>solid(id,[x,y,z],[w,h,d],[0,yaw,roll,'YXZ']))
  const stock=props.map(([id,x,y,z,yaw,w,h,d])=>solid(id,[x,y+h/2,z],[w,h,d],[0,yaw*rad,0]))
  // There is no interactive path through the loading doors. Retain the
  // floor, trusses and room shell for visibility and collision checks.
  return space([-2.84,.77,1.23,3.14,4.12,16.96],stock.concat(scenery))
}

export function hallView(name,aspect,room) {
  const [eye,target,mm,limits]=lenses[name]
  const horizontal=36/(2*mm)
  const fov=2*Math.atan(horizontal/Math.min(2.12,aspect))/rad
  const base=pose(eye,target,Math.min(name==='hall'?66:90,fov))
  if (name==='hall') {
    // The tall gate needs one short step back to keep both benches in
    // reach. Ease into this crop continuously across tablet widths.
    const tall=Math.min(1,Math.max(0,(.78-aspect)/.3))
    base.eye.x-=.15*tall
    base.eye.y+=.161*tall
    base.eye.z+=.802*tall
    base.target.x-=.11*tall
    base.target.y-=.039*tall
  }
  const hidden=({eye,target})=>name!=='hall'&&room.obstacles.some(box=>box.id!==name&&impact(eye,target,box,.003)<1)
  return orbit(base,limits,room,.035,hidden)
}

export function tour(camera,room=hallRoom()) {
  let name='hall',rig,path
  function resize(aspect,offset) {
    camera.aspect=aspect
    path=null
    rig=hallView(name,aspect,room)
    show(camera,offset?rig.move(offset):rig.base)
  }
  function focus(next,now,instant=false,offset) {
    if (!views.includes(next)||next===name||name!=='hall'&&next!=='hall') return false
    const to=hallView(next,camera.aspect,room)
    const start=path?path.current:rig.current
    const end=offset?to.move(offset):to.base
    const keys=flight(start,end,room,to.r,true)
    if (!keys&&!instant) return false
    const desk=next==='pocketWatch'||name==='pocketWatch'
    path=instant?null:{keys,now,current:start,duration:desk?1780:1120,shape:desk?1.84:.93,back:next==='hall'}
    name=next
    rig=to
    if (!path) show(camera,end)
    return true
  }
  function tick(now) {
    if (!path) return
    const {keys,duration,shape,back}=path
    const u=Math.max(0,Math.min(1,(now-path.now)/duration))
    const smooth=u*u*(3-2*u)
    const approach=t=>-Math.expm1(-shape*t)/-Math.expm1(-shape)
    path.current=along(keys,back?1-approach(1-smooth):approach(smooth))
    show(camera,path.current)
    if (u===1) path=null
  }
  function move(delta) {
    if (!path) show(camera,rig.move(delta))
  }
  resize(camera.aspect)
  return {resize,focus,move,tick,get name(){return name},get moving(){return !!path},get rig(){return rig}}
}
