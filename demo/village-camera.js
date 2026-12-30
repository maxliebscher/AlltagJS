import { Matrix4, Vector3 } from 'three'
import { describeObject } from '../src/plan.js'
import { fitBicycle } from '../src/use.js'
import { angles, impact, orbit, solid, space } from './camera.js'
import { locations } from './locations.js'
import { inspection } from './subjects.js'

// Measured in the same world frame as court.js, village.js and valley.js.
// The grade affects the paving and the side wings, not the plumb façades.
const volumes={
  yard:[-4.14,.045,-1.43,4.14,5.75,4.53],
  gate:[-5.9,.045,-3.14,6,6.1,4.545],
  stop:[-6.86,.045,-2.68,6.72,6.35,7.44]
}
function buildings(site,slope) {
  const g=Math.tan(slope*Math.PI/180),z={yard:-1.55,gate:-1.97,stop:-2.867}[site],h=-g*z
  const boxes=[]
  const block=(id,x0,x1,y0,y1,z0,z1)=>boxes.push(solid(id,[(x0+x1)/2,(y0+y1)/2,(z0+z1)/2],[x1-x0,y1-y0,z1-z0]))
  const wall=(a,b)=>block('facade',a,b,-3,h+({yard:3.55,gate:4.2,stop:4.95})[site],z-5,z+.126)
  const eave=({yard:3.55,gate:4.2,stop:4.9})[site]+h
  block('roof',-16,16,eave-.15,eave+2.3,z-5.1,z+.487)
  if (site!=='stop') {
    for (const x of [-4.53,4.53]) {
      const t=slope*Math.PI/180
      boxes.push(solid('coping',[x,-4.88*g+.24*Math.cos(t)+3.18*Math.sin(t),4.88+.24*Math.sin(t)-3.18*Math.cos(t)],
        [.72,1.66,6.52],[t,0,0]))
    }
    block('gate',-4.97,4.97,-2,1.32-g*4.88,4.545,5.215)
  }
  if (site==='yard') {
    wall(-7,7)
    for (const x of [-7,7]) block('wing',x-.26,x+.26,h-.8,h+3.6,z,5)
    block('awning',-4.55,1.58,h+2.39,h+3.14,z,.01)
    block('wash',.03,.65,h-.1,h+.553,z,-1.11)
    block('flowers',1.45,2.9,h+.62,h+1.12,z,-1.148)
    for (const x of [1.53,2.8]) block('shutter',x-.095,x+.095,h+.75,h+2.02,z,-.816)
    block('pipe',1.11,1.27,h+.08,h+2.46,z,-1.05)
    block('tap',.63,.88,h+.715,h+1,z,-1.2)
  } else if (site==='gate') {
    wall(-14,-.207)
    wall(1.5,14)
    block('arch',-.286,1.59,h+1.88,eave,z-2.85,z+.18)
    block('jamb',-.5,-.105,h-.2,h+2.31,z-2.85,z+.17)
    block('jamb',1.402,1.81,h-.2,h+2.31,z-2.85,z+.17)
    block('ledge',1.59,2.69,h-.05,h+.94,z,-1.36)
    block('barn',-6.99,-6.29,-3,h+4.1,z,5.53)
    block('courtyard',-4.3,5.7,-3,h+3.79,-7,-6.4)
  } else {
    wall(-15,15)
    block('opposite',-15,15,-3,5-8.26*g,7.79,13.4)
    block('cafe',-1.74,1.74,h+2.04,h+2.84,z,z+1.09)
    block('sill',-1.44,1.44,h+.39,h+.63,z,z+.364)
  }
  return boxes
}

export function villageRoom(state,rows) {
  const {site,slope,item}=state,cleared=rows.get('item')?.row.cleared,open=rows.get('item')?.row.alone
  const blocks=open?[]:buildings(site,slope)
  for (const [id,{row,model,bounds,root}] of rows) {
    if (cleared&&id!=='item') continue
    if (id==='item'&&bounds) {
      const c=bounds.getCenter(new Vector3()).applyMatrix4(root.matrix)
      blocks.push(solid(id,c.toArray(),bounds.getSize(new Vector3()).toArray(),root.matrix))
      continue
    }
    if (id==='bikes') {
      // The parking animation is host scenery, outside the rack model.
      for (let slot=0;slot<=1;slot++) {
        const {front,rear}=fitBicycle(row.plan,{slot,tyre:.037,occupied:slot?[0]:[]})
        const z0=front[2]-.37,z1=rear[2]+.37+slot*1.37
        const c=new Vector3(front[0],.55,(z0+z1)/2).applyMatrix4(root.matrix)
        blocks.push(solid(id,c.toArray(),[.62,1.1,z1-z0],root.matrix))
      }
    }
    const {collision}=describeObject(row.plan,model?.state??{},row.local)
    for (const {position,up,direction,size} of collision) {
      const y=new Vector3(...up),z=new Vector3(...direction)
      const axes=new Matrix4().makeBasis(new Vector3().crossVectors(y,z),y,z)
      blocks.push(solid(id,position,size,axes))
    }
  }
  // The separate item court has a larger set for tall loads. Oversize boats
  // are shown on the existing open-ground edition of the market.
  const bounds=open?[-62,.04,-62,86,86,62]:item?[-14,.04,-1.82,14,24,24]:volumes[site]
  return space(bounds,blocks,Math.tan(slope*Math.PI/180))
}

// [yaw, pitch, near and far as fractions of authored distance, pan]
// A rear shot is through the finished gateway. It has its own narrow arc.
const ranges={
  walk:[.234,.091,.68,1.085,.045],cycle:[.216,.091,.73,1.075,.04],
  overhead:[.18,.104,.75,1.078,.043],rear:[.098,.088,.78,1.04,.029],
  item:[.29,.19,.76,1.23,.045],detail:[.33,.2,.7,1.25,.055],
  inspect:[.494,.178,.72,1.21,.048],
  pump:[.158,.115,.73,1.075,.038],ladder:[.18,.15,.78,1.075,.046],
  wheel:[.19,.137,.84,1.22,.033],poster:[.98,.13,.8,1.2,.04],
  cup:[.23,.148,.8,1.19,.036],hose:[.28,.197,.72,1.16,.045]
}
export function viewLimit(state) {
  if (state.site==='stop'&&['walk','cycle'].includes(state.view)) return [.203,.06,.69,1.075,.032]
  return state.item?ranges.item:ranges[state.view]??(inspection.has(state.view)?ranges.inspect:ranges.detail)
}

// Resolve a shot before allowing user offsets. A pose, slope or neighbouring
// object can change between visits. Look for an unobstructed ray near the
// authored bearing, preferring the original distance and a higher eye.
export function villageView(state,room,base,r) {
  const owner=state.item?'item':locations[state.site].details[state.view]
  const architecture=new Set(['facade','roof','gate','opposite','wing','arch','jamb','awning','barn','cafe','coping'])
  const hidden=({eye,target})=>room.solids.some(b=>b.id!==owner&&(owner||architecture.has(b.id))&&
    impact(eye,target,b,.004)<.97&&impact(target,target,b,.01)===Infinity)
  const feasible=s=>!room.sweep(s.eye,s.eye,r)&&!hidden(s)
  if (!feasible(base)) {
    const [a,b,d]=angles(base)
    let best,cost=Infinity
    for (const da of [0,.16,-.16,.38,-.38,.67,-.67,1,-1,1.42,-1.42,2,-2,Math.PI])
      for (const db of [0,.14,.29,.49,.79,1.11,-.16,-.33])
        for (const f of [1,.85,1.21,.64,1.51,.44,2]) {
          const value=Math.abs(da)*.86+Math.abs(db)+Math.abs(Math.log(f))*1.07
          if (value>=cost) continue
          const pitch=Math.max(.045,Math.min(1.39,b+db)),yaw=a+da
          const eye=new Vector3(Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),Math.cos(yaw)*Math.cos(pitch))
            .multiplyScalar(f*d).add(base.target)
          const next={...base,eye}
          if (feasible(next)) {best=next;cost=value}
        }
    if (!best) throw Error('No safe camera for '+state.site+' '+(state.item??state.view))
    base=best
  }
  return orbit(base,viewLimit(state),room,r,hidden)
}

export function villageRows(plan) {
  return new Map(plan.placed.map(row=>[row.id,{row,root:{matrix:new Matrix4().fromArray(row.matrix)},model:{state:row.plan.state}}]))
}
