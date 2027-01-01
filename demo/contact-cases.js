// Shared inputs for the camera page and the numerical audit. Each pair uses
// the same model, pose, level of detail and support height on both sides.
import { Group } from 'three'
import { kinds } from '../src/plan.js'
import { loadObject } from '../src/lazy.js'
import { locationPlan } from './locations.js'
import { showcase } from './showcase.js'
import { occlusion } from './surfaces.js'
import { grounded, lowProfile } from './contact.js'
import { props } from './hall/plan.js'
import { recipe } from './hall/catalogue.js'
import { measure, surfaces } from './hall/measure.js'
import { looseFruit, makeProp, mechanisms, propDetail } from './hall/stock.js'
import { broadContact, hallFloor, padContact, projectContact } from './hall/contact.js'
import { contact, ellipse, propMark } from './hall/marks.js'

const settings={site:'gate',stage:'work',seed:1981,slope:0}
const core=['yard','gate','stop'].flatMap(site=>
  locationPlan({...settings,site,slope:site==='yard'?4:0}).placed.map(row=>
    ({kind:row.plan.kind,id:site+'-'+row.id,row})))
const fixed=props.map((row,i)=>({kind:row[0],id:String(i),row})).filter(({row})=>!looseFruit(row))
export const cases={
  studio:[...showcase.map(kind=>({kind,id:kind})),...core],
  pad:kinds.map(kind=>({kind,id:kind})),
  hall:fixed.filter(({row})=>ellipse(row)),
  floor:fixed.filter(({kind})=>!mechanisms.includes(kind))
}

// Keep the hall's texel spacing and grid origin when isolating a single
// contribution to the floor. A cropped grid also includes the filter margin.
function floorPatch(group,bounds) {
  const dx=hallFloor.width/1024,dz=hallFloor.depth/1024
  const w=Math.min(1024,Math.ceil(Math.max((bounds.width+2)/dx,(bounds.depth+2)/dz)))
  const start=(centre,origin,step)=>origin+step*Math.max(0,Math.min(1024-w,Math.floor((centre-origin)/step-w/2)))
  const area={left:start(bounds.base.x,hallFloor.left,dx),back:start(bounds.base.z,hallFloor.back,dz),
    width:w*dx,depth:w*dz}
  const map=projectContact(w,draw=>surfaces(group,(mesh,world,index,first,end)=>{
    if (mesh.castShadow) draw(mesh.geometry.attributes.position.clone().applyMatrix4(world),index,first,end)
  }),area)
  return {...map,area}
}

function overlay(group,marks) {
  if (!marks.length) return
  const batch=contact(group,marks)
  return {dispose(){batch.mesh.geometry.dispose();batch.dispose()}}
}

export async function compare(path,entry,materials) {
  const {kind}=entry
  let row=entry.row,model
  if (path==='studio') {
    row??=locationPlan({...settings,item:kind}).placed.find(r=>r.id==='item')
    model=await loadObject(row.plan,{materials,lod:'near'})
  } else if (path==='pad') model=await loadObject(recipe(kind).plan,{materials,lod:'near'})
  else {
    model=await makeProp(row,materials,propDetail(row))
    if (kind==='pocketWatch') model.setState({lid:0})
  }
  const bounds=measure(model.group),before=new Group(),after=new Group(),owned=[model]
  let base=0,mode='unchanged'
  const active=grounded(model.contacts)
  if (path==='studio') {
    base=row.base??0
    const ao=occlusion(),old=ao.stamps(before,model,row),next=ao.place(after,model,row)
    model.group.position.y+=next.clearance??0
    old.update(row)
    next.update(row)
    owned.push(old,next,ao)
    if (!active||row.mode==='hung'||row.mode==='mounted') mode='none'
    else if (lowProfile(bounds)) mode='outline'
  } else if (path==='pad') {
    base=bounds.base.y
    const side=2.2*bounds.radius
    const area={left:bounds.base.x-side/2,back:bounds.base.z-side/2,width:side,depth:side}
    before.ao={area,...broadContact(model.group,bounds)}
    after.ao={area,...padContact(model,bounds)}
    if (!active) mode='none'
    else if (lowProfile(bounds)) mode='outline'
  } else if (path==='hall') {
    base=row[2]
    const old=[ellipse(row)],next=propMark(row,model)
    // The hall reference includes a second circle under the watch case.
    if (kind==='pocketWatch') old.push({x:-.6588,y:1.0183,z:1.3327,w:.081,d:.081,yaw:0})
    owned.push(overlay(before,old),overlay(after,next?[next]:[]))
    if (!next) mode='none'
    else if (next.pixels) mode='outline'
  } else {
    before.ao=floorPatch(model.group,bounds)
    const next=row[2]<.01&&propMark(row,model)
    if (next) {
      owned.push(overlay(after,[next]))
      mode='outline'
    } else if (row[2]>=.01||!active) mode='none'
    else after.ao=before.ao
  }
  return {model,bounds,base,before,after,mode,dispose(){for (const part of owned) part?.dispose()}}
}
