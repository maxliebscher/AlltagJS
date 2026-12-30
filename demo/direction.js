import * as T from 'three'
import { describeObject } from '../src/plan.js'
import { locations } from './locations.js'

// Orbit targets are authored in metres. Object views follow their placement
// matrix, so a change of yaw or grade never makes the detail camera miss.
export const views=['walk','cycle','rear','overhead']
const subject={
  barrow:[[0,.402,.026],[2.133,.634,-.139],42],wheel:[[0,.219,.55],[.66,.214,.381],47],can:[[.106,.198,0],[.345,.652,.551],48],
  chair:[[0,.456,0],[.887,.383,1.131],51],crate:[[0,.175,0],[.427,.391,.595],49],
  tools:[[.212,.653,0],[.335,.065,1.684],64],bucket:[[0,.187,0],[.349,.38,.55],45],reel:[[0,.291,0],[.744,.358,.638],48],
  cart:[[0,.374,0],[1.08,.67,1.306],53],fruit:[[0,.138,0],[.415,.397,.569],49],
  board:[[0,.558,0],[.089,.227,1.578],51],scale:[[0,.263,0],[-.253,.27,.745],47],
  gloves:[[0,.049,0],[.295,.491,.454],47],milk:[[0,.343,0],[-.408,.267,.858],48],
  basket:[[0,.271,0],[.093,.326,.729],53],stool:[[0,.228,0],[-.52,.493,.696],46],
  stock:[[0,.243,0],[.498,.391,.747],51],cup:[[0,.048,0],[-.116,.167,.246],44],
  wine:[[0,.15,0],[-.147,.167,.434],51],cases:[[0,.169,0],[.391,.412,.655],49],
  tub:[[0,.1,0],[.44,.652,.51],53],stand:[[0,1.27,0],[.66,.35,3.54],53],
  mail:[[0,.94,.156],[-.262,.053,.981],57],hoop:[[0,.42,0],[.64,.52,1.133],47],
  rail:[[0,-.62,.1],[-.184,.079,2.07],54],rake:[[0,.172,.07],[.463,.325,.66],45],
  hoe:[[0,.142,.06],[-.257,.18,.557],48],shovel:[[0,.227,0],[.271,.158,.717],47],
  broom:[[0,.129,0],[-.312,.207,.582],49],ladder:[[0,.814,0],[1.013,.42,2.116],51],
  hose:[[.974,.031,.311],[.245,1.424,1.175],54],table:[[0,.417,0],[-.997,.34,1.547],47],
  pump:[[0,.962,.03],[1.726,1.012,2.434],48],dustbin:[[0,.624,0],[.683,.545,1.581],55],
  ash:[[0,.851,0],[-.413,.42,1.276],54],placard:[[0,1.12,.148],[.218,.238,2.239],54],
  guard:[[0,.41,0],[.633,.33,1.02],49],
  rack:[[0,.46,.437],[1.91,.775,1.59],55],phone:[[0,1.3,-.127],[.259,.069,2.13],58],
  sign:[[0,1.469,.156],[.376,.149,1.267],49],schedule:[[0,1.536,.22],[.058,.061,1.213],51],
  news:[[0,.976,.231],[.498,.266,1.361],51],bin:[[0,.43,.099],[.86,.431,1.247],52],poster:[[0,1.633,.277],[.154,.18,2.104],51]
}
const shots={
  yard:{
    walk:[[.52,1.54,4.18],[.045,.395,-.328],39],
    cycle:[[-1.85,1.71,4.31],[.068,.482,-.36],41],
    rear:[[-.56,1.078,-1.16],[-.271,.314,.412],63],
    overhead:[[.016,5.092,1.061],[0,.076,.25],49]},
  gate:{
    walk:[[.962,1.55,4.36],[-.376,.688,-.294],47],
    cycle:[[-1.983,1.725,4.206],[-.202,.787,-.406],49],
    rear:[[.626,1.39,-2.61],[.143,.686,.155],70],
    overhead:[[.11,4.676,2.038],[-.36,.448,.126],54]},
  stop:{
    walk:[[3.856,1.54,5.462],[-.164,.743,-1.336],38],
    cycle:[[-2.625,1.77,5.25],[-.078,.744,-1.523],43],
    rear:[[3.318,1.467,-2.354],[2.242,.799,-.59],64],
    overhead:[[-.393,5.484,2.974],[0,.421,-1.387],59]}
}

export function shot(state,aspect,rows,t=0) {
  const framing=aspect<1.6?1.6/Math.max(.54,aspect):1
  const portrait=state.site==='stop'&&['cycle','walk'].includes(state.view)?59:state.view==='pump'?63:76
  const field=(fov,k=1)=>Math.min(portrait,2*Math.atan(Math.min(1.11/aspect,Math.tan(fov*Math.PI/360)*(1+(framing-1)*k)))*180/Math.PI)
  const preset=shots[state.site][state.view]
  if (preset) {
    const [eye,target,fov]=preset
    const to=target.slice()
    if (state.site==='yard'&&state.view==='rear'&&state.stage!=='work') {
      const p=state.stage==='tidy'?[[-1.78,1.39,-1.265],[-1.49,.18,-.382],70]:[[-1.68,1.199,-1.183],[-1.21,.183,.365],65]
      return [p[0],p[1],field(p[2],.42)]
    }
    if (aspect<.9) {
      to[1]-=.466
      if (state.site==='yard') to[0]-=.182
    }
    if (state.site==='yard'&&state.stage==='break'&&state.view==='walk') to[0]-=.12
    const k=state.view==='rear'?.35:state.site==='gate'?.59:state.site==='yard'?.663:.844
    return [eye,to,field(fov,aspect<1?k:1)]
  }
  let [at,offset,fov]=subject[state.view]
  if (state.view==='pump') {
    // Follow the last two strokes down to the collecting pail.
    const blend=ease((t-2.95)/2.41)
    const mix=(src,dst)=>src.map((v,i)=>v+(dst[i]-v)*blend)
    at=mix(at,[0,.526,.49])
    offset=mix(offset,[1.22,.834,1.113])
    fov+=blend*4
  }
  if (state.view==='hose'&&state.stage==='tidy') return [[2.74,.827,.31],[2.614,0,-.211],field(43)]
  if (state.view==='hose'&&state.stage==='break') return [[1.155,.992,.438],[.796,.143,-.728],field(54)]
  const m=rows.get(locations[state.site].details[state.view]).root.matrix
  const c=new T.Vector3(...at)
  const tilt=state.view==='can'?rows.get('water').model.state.tilt:0
  if (state.view==='can') {
    c.y+=.179*Math.sin(tilt*Math.PI*.5)
    c.x+=.283*tilt
  }
  if (state.view==='chair') c.y+=.111*rows.get('seat').model.state.fold
  if (state.view==='cart'||state.view==='wheel'||state.view==='barrow') c.z+=rows.get(locations[state.site].details[state.view]).model.state.distance
  c.applyMatrix4(m)
  const eye=new T.Vector3(...offset).transformDirection(m).multiplyScalar(Math.hypot(...offset)).add(c)
  return [eye.toArray(),c.toArray(),field(fov+tilt*27+(state.view==='chair'?10:0),.58)]
}

export function ease(t) {const u=Math.max(0,Math.min(1,t));return u*u*(3-2*u)}
export function moveBarrow(t,stage) {
  const lift=ease((t-.18)/1.31)*(1-ease((t-5.77)/1.43))
  const travel=ease((t-1.42)/4.399)
  const run=({work:.745,break:.413,tidy:-.535})[stage]
  return {lift,distance:run*(1-travel),run}
}
export const duration=8.1
// Integrate once per placement on a fixed clock. Sampling a link or dragging
// backwards gives the same quantity and emission pose as uninterrupted play.
const pours=new WeakMap()
const holes=Math.PI*(.0017**2+60*.00155**2)
const rate=30
function pourSamples(plan) {
  const values=[]
  const capacity=plan.measures.capacity
  let quantity=plan.state.fill*capacity
  const poseAt=tilt=>describeObject(plan,{tilt,fill:quantity/capacity})
  // Stop short of the lower edge of the mouth, even on a cross slope.
  let lo=0,hi=.918
  for (let i=0;i<10;i++) {
    const mid=(lo+hi)/2
    if(poseAt(mid).water.overflow>.00001)hi=mid
    else lo=mid
  }
  for(let i=0;i<=Math.ceil(duration*rate);i++) {
    const t=i/rate
    const tilt=lo*ease((t-.39)/2.86)*(1-ease((t-4.556)/2.612))
    const pose=poseAt(tilt),rose=pose.anchors.find(a=>a.role==='outlet')
    const speed=.62*Math.sqrt(2*9.81*pose.water.outletHead)
    const flow=Math.min(1000*speed*holes,quantity*rate)
    values.push({tilt,fill:quantity/capacity,speed,flow,at:rose.position,dir:rose.direction})
    quantity=Math.max(0,quantity-flow/rate)
  }
  return values
}
export function pour(plan,t) {
  let values=pours.get(plan)
  if(!values) {
    values=pourSamples(plan)
    pours.set(plan,values)
  }
  const i=Math.max(0,Math.min(duration,t))*rate,k=Math.floor(i)
  const a=values[k],b=values[k+1]
  if(!b||i===k)return a
  const mix=(a,b)=>a+(b-a)*(i-k)
  // A sample straddling a dry outlet can lose head before the next tick.
  // Never emit a jet by extrapolating a wet endpoint past that boundary.
  const flowing=a.flow>0&&b.flow>0
  return {tilt:mix(a.tilt,b.tilt),fill:mix(a.fill,b.fill),speed:flowing?mix(a.speed,b.speed):0,flow:flowing?mix(a.flow,b.flow):0,
    at:a.at.map((x,j)=>mix(x,b.at[j])),dir:a.dir.map((x,j)=>mix(x,b.dir[j]))}
}
// A 1.65 L displacement stroke, then the return to the raised position.
// The emitted fraction and the lever share a curve and a fixed priming delay.
export function pumpAt(t) {
  let stroke=1,delivered=0,rate=0
  for (let i=0;i<4;i++) {
    const elapsed=t-.23-i*1.82
    const u=(elapsed-.09)/.823
    stroke-=ease(elapsed/.823)-ease((elapsed-.868)/.872)
    delivered+=1.65*ease(u)
    if(u>0&&u<1)rate=1.65*6*u*(1-u)/.823
  }
  return {stroke,delivered,rate}
}
export function actuate(state,objects,bicycles,t) {
  const pulse=ease((t-.39)/2.86)*(1-ease((t-4.556)/2.612))
  const control=state.view
  const from=(id,key)=>objects.get(id).row.plan.state[key]
  const operate=(id,change)=>objects.get(id).model.setState(change)
  if (state.site==='yard') {
    if (control==='chair') operate('seat',{fold:state.stage==='tidy'?1-pulse:pulse})
    else if (control==='ladder') operate('ladder',{fold:state.stage==='tidy'?1-pulse:pulse})
    else if (control==='can') {
      const {tilt,fill}=pour(objects.get('water').row.plan,t)
      operate('water',{tilt,fill})
    }
    else if (control==='crate') {
      const n=from('returns','bottles')
      operate('returns',{bottles:Math.round(n+((n===15?0:15)-n)*ease(t/7.5))})
    }
    else if (control==='bucket') {
      const n=from('pail','handle')
      operate('pail',{handle:n+((n===1?0:1)-n)*pulse})
    }
    else if (control==='reel') operate('reel',{turn:ease(t/7.6)})
    else {
      const {lift,distance,run}=moveBarrow(t,state.stage)
      const rec=objects.get('cart')
      operate('cart',{lift,distance})
      rec.print.draw(rec.model.plan.measures.axle[2]+run,rec.model.plan.measures.axle[2]+distance)
    }
  } else if (state.site==='gate') {
    if (control==='board') operate('prices',{fold:state.stage==='tidy'?1-pulse:pulse})
    else if (control==='pump') {
      operate('pump',{stroke:pumpAt(t).stroke})
      const {measures,state:initial}=objects.get('catch').row.plan
      operate('catch',{fill:initial.fill+pumpAt(t-.344).delivered/measures.capacity})
    }
    else if (control==='dustbin') operate('dustbin',{lid:pulse})
    else if (control==='cases') {
      const n=from('cases','bottles')
      operate('cases',{bottles:Math.round(n+(15-n)*ease(t/7.5))})
    }
    else if (control!=='scale') {
      const cart=objects.get('wagon')
      operate('wagon',{distance:-1.85+(cart.row.plan.state.distance+1.85)*ease((t-.23)/6.43),
        steer:.124*Math.sin(t*1.74)*pulse})
    }
  } else if (control==='phone') operate('phone',{door:state.stage==='tidy'?.91*(1-pulse):pulse})
  else if (control==='ash') operate('ash',{lid:pulse})
  else if (control==='bin') operate('bin',{pull:state.stage==='tidy'?.86*(1-pulse):pulse})
  else if (control==='mail') operate('post',{flap:pulse})
  else if (control==='news') operate('paper',{hatch:state.stage==='break'?.7*(1-pulse):pulse})
  else {
    bicycles.b.root.visible=true
    bicycles.b.park(1.37*(1-ease((t-.26)/6.69)))
  }
}
