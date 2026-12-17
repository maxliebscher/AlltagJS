import { placeSet } from '../src/placement.js'
import { planObject,describeObject } from '../src/plan.js'
import { Y,X,O,hash,hinge,compose,inverseDir,toMatrix } from '../src/math.js'
import { yardPlan,grades,hoseRoute } from './yard.js'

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
  return result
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
