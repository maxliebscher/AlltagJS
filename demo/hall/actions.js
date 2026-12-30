import { Vector3 } from 'three'
import { typewriter } from './typewriter.js'
import { balance } from './balance.js'

const clamp=u=>Math.max(0,Math.min(1,u))
const tau=Math.PI*2
export const names={pocketWatch:'Pocket watch',gearPair:'Brass gears',typewriter:'Typewriter',balanceScale:'Balance scales'}
export const hints={
  pocketWatch:'Tap the case or drag the lid',
  gearPair:'Drag the crank in a circle',
  typewriter:'Type on your keyboard or tap the keys',
  balanceScale:'Drag an apple or tap a pan'
}

export function workings(actors) {
  const watch=actors.get('pocketWatch').model,gear=actors.get('gearPair').model
  const writer=typewriter(actors.get('typewriter')),scale=balance(actors.get('balanceScale'))
  let hinge,crank,weighing=false
  const turn=u=>gear.setState({turn:u-Math.floor(u)})
  function flip(open=watch.state.lid<.5) {
    hinge={from:watch.state.lid,to:Number(open),elapsed:0}
  }
  function wind() {
    crank={from:gear.state.turn,elapsed:0}
  }
  function load(side) {
    const ok=scale.tap(side)
    if (ok) weighing=true
    return ok
  }
  function press(name,key) {
    if (name==='typewriter') return writer.type(key)
    if (name==='balanceScale'&&['ArrowLeft','ArrowRight'].includes(key)) return load(key==='ArrowLeft'?'left':'right')
    if (!['Enter',' '].includes(key)) return false
    if (name==='pocketWatch') flip()
    else if (name==='gearPair') wind()
    else if (name==='balanceScale') return load('left')
    else return false
    return true
  }
  function tick(dt) {
    if (hinge) {
      const t=clamp((hinge.elapsed+=dt)/.64)
      watch.setState({lid:hinge.from+(hinge.to-hinge.from)*t*t*(3-2*t)})
      if (t===1) hinge=null
    }
    if (crank) {
      const t=clamp((crank.elapsed+=dt)/1.18)
      turn(crank.from+t*t*(3-2*t))
      if (t===1) crank=null
    }
    if (writer.active) writer.tick(dt)
    if (weighing) weighing=scale.tick(dt)
  }

  // The press coordinates, the hover hit targets and the proof photographer
  // all come from real anchors. No screen positions are hard-coded.
  function point(name,part) {
    const {group,model,fruit}=actors.get(name)
    if (name==='balanceScale') {
      if (typeof part==='number') return fruit[part].group.position.clone().add(new Vector3(0,.034,0))
      if (part==='left'||part==='right') return scale.spot(part)
    }
    if (name==='typewriter') return writer.keys.get(part??'H').at.clone().applyMatrix4(group.matrixWorld)
    if (part==='axle') {
      const {axisX,axisY}=model.plan.measures
      return new Vector3(axisX[0],axisY,.105).applyMatrix4(group.matrixWorld)
    }
    const id={pocketWatch:'case',gearPair:'crank',balanceScale:'pivot'}[name]
    return new Vector3(...model.anchors.find(a=>a.id===id).position).applyMatrix4(group.matrixWorld)
  }
  function begin(name,hit,p,project) {
    const {apple,rig}=hit?.object.userData??{}
    if (name==='gearPair') {
      crank=null
      const axis=project(point(name,'axle'))
      const angle=q=>Math.atan2(q.y-axis.y,q.x-axis.x)
      const start=angle(p),from=gear.state.turn
      return {move:q=>turn(from+(angle(q)-start)/tau),tap:wind}
    }
    if (name==='pocketWatch') {
      hinge=null
      const from=watch.state.lid
      const width=project(point(name,'case')).distanceTo(project(point(name).add(new Vector3(.055,0,0))))
      return {move:q=>watch.setState({lid:clamp(from+((p.x-q.x)*.8+p.y-q.y)/width)}),tap:()=>flip(),
        end:()=>flip(watch.state.lid>=.5)}
    }
    if (name==='balanceScale') {
      const left=project(point(name,'left')),right=project(point(name,'right'))
      const side=q=>q.distanceTo(left)<q.distanceTo(right)?'left':'right'
      const loaded=apple===undefined?undefined:['left','right'].find(id=>scale.pans[id]===actors.get(name).fruit[apple])
      const pan=loaded??(['left','right'].includes(rig)?rig:side(p))
      return {tap:()=>load(pan),move:q=>{
        if (apple===undefined||loaded) return
        const id=side(q),end=id==='left'?left:right
        const u=1-q.distanceTo(end)/Math.max(1,p.distanceTo(end))
        scale.drag(apple,id,u)
      },end:cancel=>{scale.release(cancel);weighing=true}}
    }
    if (name==='typewriter') {
      let nearest,gap=Infinity
      for (const key of writer.keys.keys()) {
        const d=project(point(name,key)).distanceTo(p)
        if (d<gap) {nearest=key;gap=d}
      }
      const pitch=project(point(name,'G')).distanceTo(project(point(name,'H')))
      if (rig==='carriage') nearest='Enter'
      else if (gap>pitch*1.12) return null
      return {tap:()=>writer.type(nearest)}
    }
  }
  return {writer,scale,begin,press,point,tick,get active(){return !!hinge||!!crank||writer.active||weighing},
    dispose(){writer.dispose()}}
}
