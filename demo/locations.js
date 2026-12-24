import { placeSet } from '../src/placement.js'
import { planObject,describeObject } from '../src/plan.js'
import { Y,X,O,hash,hinge,compose,inverseDir,toMatrix,cross,dir,sample } from '../src/math.js'
import { yardPlan,grades,hoseRoute } from './yard.js'

// Placement id of a requested showcase item. No core row or view uses it.
export const ITEM='item'

export const locations={
  yard:{name:'Hanghof',actions:['Work','Break','Tidied'],titles:['After watering','The midday break','Tools put away'],
    play:'Move the barrow',details:{barrow:'cart',wheel:'cart',can:'water',chair:'seat',tools:'spade',crate:'returns',bucket:'pail',reel:'reel',gloves:'gloves',
      rake:'rake',rail:'pegboard',hoe:'hoe',shovel:'shovel',broom:'broom',ladder:'ladder',hose:'hose'}},
  gate:{name:'Market gate',actions:['Open','Delivery','Closing'],titles:['At the farm gate','Fresh from the field','Last orders'],
    play:'Bring the cart',details:{cart:'wagon',fruit:'produce',scale:'scales',board:'prices',gloves:'gloves',milk:'churn',basket:'shopping',
      stool:'stool',stock:'stock',cup:'cup',wine:'wine',cases:'cases',tub:'tub',stand:'stand',table:'table',pump:'pump',dustbin:'dustbin'}},
  stop:{name:'Bus stop',actions:['Rush hour','Quiet','Pickup'],titles:['The morning bus','Between buses','Collection time'],
    play:'Park a bicycle',details:{rack:'bikes',phone:'phone',sign:'sign',schedule:'times',news:'paper',bin:'bin',poster:'ads',mail:'post',hoop:'rail',guard:'guard',ash:'ash',placard:'placard'}}
}
export const stageIndex=stage=>['work','break','tidy'].indexOf(stage)
const gradeFrame=slope=>hinge(X,slope*Math.PI/180)
function fixed(state,id,kind,at,yaw=0,options={},frame=gradeFrame(state.slope),mode='ground') {
  const local=compose(frame,hinge(Y,yaw,O,at))
  const plan=planObject(kind,{...options,id,seed:hash(state.seed,state.site,id),state:{...options.state,up:inverseDir(local,Y)}})
  return {id,plan,siteId:state.site,local,matrix:toMatrix(local),mode,occupied:[],clearance:[]}
}
// The steel pegs here come from the rail's posed anchors. Their positions
// also drive the hanging eyes, even if the offset of the wall changes.
function workshop(state) {
  const site={id:'hanghof',heightAt:(x,z)=>grades(state.slope)*z,
    walls:[{id:'east',a:[2.78,-1.552],b:[4.23,-1.552],height:2.39}]}
  const {seed}=state
  const mount=placeSet(site,{seed,items:[{id:'pegboard',kind:'toolRack',candidates:[{wall:'east',height:1.817}]}]})
  const rail=mount.placed[0]
  if (!rail) return mount
  const sockets=describeObject(rail.plan,{},rail.local).anchors.filter(a=>a.role==='mount')
    .map(({id,position,direction})=>({id,role:'hook',position,direction}))
  const tools=placeSet({...site,sockets},{seed,items:['shovel','hoe','broom'].map((kind,i)=>({
    id:kind,kind,candidates:[{socket:sockets[i].id}],options:{finish:i===1?'pine':'oxblood'}}))})
  return {placed:[rail,...tools.placed],rejected:tools.rejected}
}
function nearWater(state) {
  const result=yardPlan(state)
  const p=stageIndex(state.stage)
  const at=[[-1.42,0,-.933],[.083,0,-.837],[1.167,0,-.77]][p]
  result.placed.push(fixed(state,'gloves','gloves',[.341,.549,-1.318],.074,{},
    hinge(Y,0,O,[0,grades(state.slope)*-1.55,0]),'resting'))
  result.placed.push(fixed(state,'pail','bucket',at,-.61,{state:{handle:[.31,1,.04][p],fill:[.1,.38,0][p]}}))
  result.placed.push(fixed(state,'reel','hoseReel',[[2.885,0,-.648],[2.978,0,-.432],[2.202,0,-.646]][p],-.51))
  const rack=workshop(state)
  result.placed.push(...rack.placed)
  result.rejected.push(...rack.rejected)
  result.placed.push(fixed(state,'ladder','stepLadder',[3.67,0,1.18],-1.42,{state:{fold:p===2?1:0}}))
  result.placed.push(fixed(state,'hose','hose',O,0,{path:hoseRoute(state)}))
  return result
}
function market(state) {
  const {slope,seed}=state,p=stageIndex(state.stage)
  const site={id:'gate',heightAt:(x,z)=>grades(slope)*z,bounds:[-5,-2.14,5,3.8],
    paths:[[-.06,-2.13,1.36,3.73]],occupied:[[-4.7,-2.12,-.2,-1.935],[1.55,-2.12,4.7,-1.935]]}
  const pos=(id,kind,x,z,yaw=0,options)=>({id,kind,candidates:[{at:[x,z],yaw}],options})
  const result=placeSet(site,{seed,items:[
    pos('stand','marketStall',-1.715,-.474,0),
    pos('prices','chalkboard',-.59,1.43,-.11,{state:{fold:p===2?1:0}}),
    pos('churn','milkCan',1.784,-.648,-.18),
    pos('stock','sack',2.386,-.687,.292),
    pos('tub','fruitCrate',-2.285,1.51,.19),
    pos('stool','stool',-3.201,-.16,.19),
    pos('table','foldingTable',3.518,-.914,-.071),
    pos('pump','handPump',-3.661,1.731,.083,{finish:'pine',state:{stroke:1}}),
    pos('dustbin','dustbin',-3.75,-1.454,0)
  ]})
  const pump=result.placed.find(r=>r.id==='pump')
  if (pump) {
    // Drop the receiving vessel below the nozzle in world gravity. A local
    // vertical through a sloping footplate would miss the pail at 12 degrees.
    const [x,y,z]=pump.plan.state.up
    const at=[-.615*x/y,0,.54-.615*z/y]
    result.placed.push(fixed(state,'catch','bucket',at,0,{state:{handle:.134,fill:.18}},pump.local))
  }
  const stall=result.placed.find(r=>r.id==='stand')
  if (stall) {
    const onCounter=(id,kind,x,z,a,options)=>result.placed.push(fixed(state,id,kind,
      [x,stall.plan.measures.counterHeight,z],a,options,stall.local,'resting'))
    onCounter('scales','scale',.449,.102,.056,{state:{load:0}})
    onCounter('produce','fruitCrate',-.074,.058,.024)
    onCounter('shopping','basket',-.628,.018,-.22)
    onCounter('wine','bottle',.705,-.19,0)
    onCounter('cup','mug',.734,.145,-.31)
  }
  result.placed.push(fixed(state,'wagon','handcart',[.61,0,-.19],.04,{finish:'oxblood',state:{distance:[.2,-.91,.54][p]}}))
  result.placed.push(fixed(state,'gloves','gloves',[2.142,.934,-1.571],-.3,{},hinge(Y,0,O,[0,grades(slope)*-1.97,0]),'resting'))
  result.placed.push(fixed(state,'cases','crate',[2.76,0,.305],-.51,{state:{bottles:p===2?1:11}}))
  if (state.item) showcase(state,site,result)
  return result
}

// Corners of a pose box in the frame it was described in.
function corners({position:p,direction:z,up:y,size:[a,b,c]}) {
  const x=cross(y,z),list=[]
  for (const i of [-.5,.5]) for (const j of [-.5,.5]) for (const k of [-.5,.5]) {
    list.push(p.map((v,n)=>v+i*a*x[n]+j*b*y[n]+k*c*z[n]))
  }
  return list
}
// Standing plane and plan-view rectangle of an object at rest, read from its
// active ground contacts and collision boxes rather than a nominal envelope.
function footing(plan) {
  const {contacts,collision}=describeObject(plan)
  const feet=contacts.filter(c=>c.active&&c.role==='ground')
  const points=collision.flatMap(corners)
  const base=feet.length?Math.min(...feet.map(c=>c.position[1])):Math.min(...points.map(p=>p[1]))
  for (const {position:[x,,z],radius} of feet) points.push([x-radius,0,z-radius],[x+radius,0,z+radius])
  const xs=points.map(p=>p[0]),zs=points.map(p=>p[2])
  const lo=[Math.min(...xs),Math.min(...zs)],hi=[Math.max(...xs),Math.max(...zs)]
  return {base,lo,hi,center:[(lo[0]+hi[0])/2,(lo[1]+hi[1])/2],size:[hi[0]-lo[0],hi[1]-lo[1]]}
}
// Leave bulky loads, sacks and tall equipment on the setts, even if their
// feet alone would fit between the edges of the folding table.
function onTable(state,probe,table,foot) {
  const [width,height,depth]=probe.size
  if (height>.52||width*height*depth>.09) return null
  const top=describeObject(table.plan,{},table.local).surfaces.find(s=>s.id==='table')
  if (!top) return null
  // The bearing plane follows the table's own fit to the grade.
  const frame={x:cross(top.up,top.direction),y:top.up,z:top.direction,origin:top.position}
  const half=top.size.map(v=>v/2),edge=.025
  const lean=(sample(probe.seed,'yaw')-.5)*.16
  // Lengthwise goods turn across the top before they fail to fit.
  for (const turn of [0,Math.PI/2]) for (const yaw of [turn+lean,turn]) {
    const spin=hinge(Y,yaw)
    const ring=[[foot.lo[0],foot.lo[1]],[foot.hi[0],foot.lo[1]],[foot.hi[0],foot.hi[1]],[foot.lo[0],foot.hi[1]]]
      .map(([x,z])=>dir(spin,[x,0,z]))
    const lo=[0,2].map(k=>Math.min(...ring.map(p=>p[k]))),hi=[0,2].map(k=>Math.max(...ring.map(p=>p[k])))
    const room=[0,1].map(i=>2*(half[i]-edge)-(hi[i]-lo[i]))
    if (room[0]<0||room[1]<0) continue
    // Centre the footprint, then set it down a little off the middle by hand.
    const at=[0,1].map(i=>-(lo[i]+hi[i])/2+(sample(probe.seed,'at',i)-.5)*room[i]*.45)
    const local=compose(frame,hinge(Y,yaw,O,[at[0],-foot.base,at[1]]))
    const plan=planObject(probe.kind,{id:ITEM,seed:probe.seed,state:{up:inverseDir(local,Y)}})
    // Keep the contact shade on the boards: reach from the footprint centre to
    // the nearest edge along each item axis.
    const c=dir(spin,[foot.center[0],0,foot.center[1]])
    const reach=a=>Math.min(...[0,2].flatMap((k,i)=>Math.abs(a[k])<1e-9?[]:[(half[i]-Math.abs(c[k]+at[i]))/Math.abs(a[k])]))
    const shade=[foot.center[0],foot.center[1],Math.min(foot.size[0]*1.5,2*reach(dir(spin,X))),
      Math.min(foot.size[1]*1.3,2*reach(dir(spin,[0,0,1])))]
    return {id:ITEM,plan,siteId:state.site,local,matrix:toMatrix(local),mode:'resting',fixture:'table',
      occupied:[],clearance:[],base:foot.base,shade}
  }
  return null
}
// Open setts east of the gateway route, then west of the chalkboard. Each spot
// is tried turned towards the gate approach, then square to the façades.
const setts=[[3.04,2.06],[3.56,2.74],[2.36,2.9],[-2.16,3.06],[-3.72,3.06],[4.06,1.34]]
const approach=[1,4.6]
const grid=Array.from({length:19*11},(_,i)=>[(i%19-9)/2,Math.floor(i/19)/2-1.5])
  .sort((a,b)=>Math.hypot(a[0]-setts[0][0],a[1]-setts[0][1])-Math.hypot(b[0]-setts[0][0],b[1]-setts[0][1]))
const facing=([x,z])=>[{at:[x,z],yaw:Math.atan2(approach[0]-x,approach[1]-z)},{at:[x,z],yaw:0}]
// The wide search runs only when no authored spot fits, so remember it per scene.
const pavement=new Map()
function onSetts(state,site,result,foot) {
  const key=[state.item,state.seed,state.slope,state.stage].join()
  if (!pavement.has(key)) {
    let row=null
    // Every placed volume and clearance stays respected before only the site's own
    // walls, bounds and route are.
    for (const [preserve,spots] of [[result.placed,setts],[result.placed,grid],[[],[...setts,...grid]]]) {
      const candidates=spots.flatMap(facing).map((c,i)=>({...c,priority:-i}))
      row=placeSet(site,{seed:state.seed,preserve,items:[{id:ITEM,kind:state.item,candidates}]}).placed.find(r=>r.id===ITEM)
      if (row) break
    }
    if (pavement.size>23) pavement.delete(pavement.keys().next().value)
    pavement.set(key,row&&{...row,base:foot.base,shade:[...foot.center,foot.size[0]*1.6,foot.size[1]*1.25]})
  }
  return pavement.get(key)
}
// Solid volumes that can stand between the item camera and the item: the yard
// walls of demo/valley.js, the façade line of demo/village.js and the collision
// boxes of every placed row. A block holds x and z ranges and bounds y+g*z, so
// g=tan(slope) follows the grade and g=0 is level. yard is the open footprint
// for a ground-level eye; outside it the eye must clear the walls by over.
function sightRoom(state,placed) {
  const a=state.slope*Math.PI/180,g=Math.tan(a),top=1.07/Math.cos(a)
  const blocks=[
    {x:[-4.89,-4.17],z:[-1.56,5.02],w:[-2,top],g},
    {x:[4.17,4.89],z:[-1.56,5.02],w:[-2,top],g},
    {x:[-4.96,4.96],z:[4.545,5.215],w:[-2,1.4],g},
    {x:[-12,12],z:[-12,-1.83],w:[-5,12],g},
    {x:[1.59,2.69],z:[-2,-1.36],w:[-5,1.97*g+.94],g:0}
  ]
  for (const row of placed) if (row.id!==ITEM) for (const box of describeObject(row.plan,{},row.local).collision) {
    const c=corners(box),span=k=>[Math.min(...c.map(p=>p[k])),Math.max(...c.map(p=>p[k]))]
    blocks.push({x:span(0),z:span(2),w:span(1),g:0})
  }
  return {key:[state.item,state.seed,state.slope,state.stage].join(),grade:g,yard:[-4.17,-1.83,4.17,4.545],over:1.5,blocks}
}
// Tents, wagons and other pieces longer than a yard bay need the whole court.
// The market keeps its placements and hides them while such a piece is shown.
function onCourt(state,site,probe) {
  const [width,,depth]=probe.size,turned=depth>5.6&&width<depth
  const [across,along]=turned?[depth,width]:[width,depth]
  if (Math.max(width,depth)<=4||across>8.2||along>6.3) return null
  const foot=footing(probe),yaw=turned?Math.PI/2:0,c=dir(hinge(Y,yaw),[foot.center[0],0,foot.center[1]])
  const court={id:site.id,heightAt:site.heightAt}
  const row=placeSet(court,{seed:state.seed,items:[{id:ITEM,kind:state.item,candidates:[{at:[-c[0],1.36-c[2]],yaw}]}]}).placed[0]
  return row?{...row,cleared:true,base:foot.base,shade:[...foot.center,foot.size[0]*1.3,foot.size[1]*1.2]}:null
}
// Boats and other hulls outgrow the court. They stand alone on open ground and
// the demo leaves out the walls and houses around them.
function onOpenGround(state,site,probe) {
  if (Math.max(probe.size[0],probe.size[2])<=8.2) return null
  const foot=footing(probe),[x,z]=foot.center
  const row=placeSet({id:site.id,heightAt:site.heightAt},
    {seed:state.seed,items:[{id:ITEM,kind:state.item,candidates:[{at:[-x,-z],yaw:0}]}]}).placed[0]
  if (!row) return null
  const grade=Math.tan(state.slope*Math.PI/180),key=['open',state.item,state.seed,state.slope,state.stage].join()
  return {...row,cleared:true,alone:true,base:foot.base,shade:[x,z,foot.size[0]*1.1,foot.size[1]*1.3],
    room:{key,grade,yard:[-60,-60,60,60],over:1.5,blocks:[]}}
}
// A requested item becomes its own independent placement. It shares the stream
// placeSet would give it, so table and setts produce the same finish and wear.
function showcase(state,site,result) {
  const seed=hash(state.seed,site.id,ITEM)
  const probe=planObject(state.item,{id:ITEM,seed})
  const foot=footing(probe)
  const table=result.placed.find(r=>r.id==='table')
  const row=onCourt(state,site,probe)||onOpenGround(state,site,probe)||(table&&onTable(state,probe,table,foot))||onSetts(state,site,result,foot)
  if (row) result.placed.push({...row,room:row.room??sightRoom(state,row.cleared?[]:result.placed)})
  else result.rejected.push({id:ITEM,kind:state.item,reason:'no-area'})
}
function stop(state) {
  const {slope,seed}=state,p=stageIndex(state.stage)
  const site={id:'stop',heightAt:(x,z)=>grades(slope)*z,bounds:[-6.5,-2.83,6.6,2.7],waiting:[-.285,.94],
    paths:[[-5.85,1.026,5.86,1.58]],lanes:[[-6.3,1.69,6.4,2.68]]}
  const pos=(id,kind,x,z,yaw=0,options)=>({id,kind,candidates:[{at:[x,z],yaw}],options})
  const result=placeSet(site,{seed,items:[
    pos('phone','phoneBooth',-3.221,-1.662,.135,{state:{door:p===2?.91:0}}),
    pos('times','timetable',-.818,-1.544),
    pos('sign','stopSign',.074,-1.316),
    pos('bin','wireBin',.968,-1.296,.116,{state:{pull:p===2?.86:0}}),
    pos('bikes','bikeRack',2.405,-1.803,-.155),
    pos('paper','newsBox',-1.74,-1.476,.046,{finish:'oxblood',state:{hatch:p===1?.7:0}}),
    pos('ads','posterColumn',-4.768,-1.65,.3),
    pos('post','mailbox',3.938,-1.61,-.32,{finish:'butter'}),
    pos('guard','bollard',-4.32,.36,0),
    pos('rail','bikeHoop',5.166,-1.59,.1),
    pos('ash','ashBin',4.39,-.96,0),
    pos('placard','posterStand',-5.97,-1.684,.05)
  ]})
  return result
}
export function locationPlan(state) {
  return ({yard:nearWater,gate:market,stop})[state.site](state)
}
