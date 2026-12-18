import { ITEM, showcase, itemInfo, itemReading } from './showcase.js'

// The same list drives selection, keyboard traversal, captions and the small
// studio portraits. Entries point to an existing row in the host scene.
export const subjects={
  yard:[
    ['barrow','Wheelbarrow','Move the barrow','wheelbarrow'],
    ['can','Watering can','Water the yard','wateringCan'],
    ['chair','Folding chair','Fold the chair','foldingChair'],
    ['crate','Return crate','Fill the crate','crate'],
    ['tools','Spade & rake','Inspect the tools','spade'],
    ['gloves','Work gloves','Inspect the pair','gloves'],
    ['reel','Hose reel','Wind the hose','hoseReel'],
    ['bucket','Bucket','Lift the handle','bucket'],
    ['wheel','Axle & tyre','Roll the wheel','wheelbarrow'],
    ['hose','Garden hose','Follow the line','hose'],
    ['rake','Iron rake','Inspect the tines','rake'],
    ['rail','Tool rack','Check the hooks','toolRack'],
    ['shovel','Shovel','See the socket','shovel'],
    ['hoe','Field hoe','Inspect the blade','hoe'],
    ['broom','Yard broom','See the bristles','broom'],
    ['ladder','Stepladder','Fold the ladder','stepLadder']
  ],
  gate:[
    ['cart','Handcart','Bring in the cart','handcart'],
    ['scale','Market scale','Weigh the fruit','scale'],
    ['fruit','Orchard crate','Inspect the fruit','fruitCrate'],
    ['board','Chalkboard','Fold the board','chalkboard'],
    ['gloves','Work gloves','Inspect the pair','gloves'],
    ['milk','Milk can','Inspect the can','milkCan'],
    ['basket','Wicker basket','See the weave','basket'],
    ['stool','Stacking stool','Inspect the stool','stool'],
    ['stock','Produce sack','Study the seams','sack'],
    ['cup','Enamel mug','See the enamel','mug'],
    ['wine','Wine bottle','Inspect the bottle','bottle'],
    ['cases','Return crate','Fill the crate','crate'],
    ['tub','Fruit crate','Check the harvest','fruitCrate'],
    ['stand','Market stall','See the canopy','marketStall'],
    ['table','Folding table','Inspect the joints','foldingTable'],
    ['pump','Hand pump','Work the lever','handPump'],
    ['dustbin','Zinc dustbin','Lift the lid','dustbin']
  ],
  stop:[
    ['rack','Bicycle stand','Park a bicycle','bikeRack'],
    ['phone','Telephone booth','Open the door','phoneBooth'],
    ['schedule','Timetable','Read the times','timetable'],
    ['sign','Stop sign','Read the sign','stopSign'],
    ['bin','Wire basket','Pull out the bin','wireBin'],
    ['news','Newspaper box','Collect a paper','newsBox'],
    ['poster','Poster column','Read the posters','posterColumn'],
    ['mail','Mailbox','Open the flap','mailbox'],
    ['hoop','Bicycle hoop','See the rail','bikeHoop'],
    ['guard','Bollard','Inspect the base','bollard'],
    ['placard','Poster stand','Read the notice','posterStand'],
    ['ash','Ash bin','Open the lid','ashBin']
  ]
}
export const portraits=[...new Set(Object.values(subjects).flat().map(x=>x[3]))]
// An item link steps through the showcase instead of the site's own subjects.
// Its entries carry the kind in the fourth slot, never a view of the scene.
let items
function itemSelection(kind) {
  const info=itemInfo(kind)
  items??=showcase.map(k=>['table',itemInfo(k).name,itemInfo(k).action,k])
  const index=Math.max(0,showcase.indexOf(kind))
  return {view:'table',label:info.name,action:info.action,kind,index,
    values:items.length?items:[['table',info.name,info.action,kind]],focused:true,item:info}
}
export function selection(state) {
  if (state.item) return itemSelection(state.item)
  const values=subjects[state.site]
  const index=Math.max(0,values.findIndex(a=>a[0]===state.view))
  const [view,label,verb,kind]=values[index]
  let action=verb
  if (state.stage==='tidy') action=({ladder:'Open the ladder',chair:'Open the chair',crate:'Empty the crate',board:'Open the board',phone:'Close the door',bin:'Refit the bin'})[view]??verb
  return {view,label,action,kind,index,values,focused:state.view===view}
}
export const inspection=new Set(['tools','gloves','fruit','milk','schedule','sign','poster','basket','stool','stock','cup','wine','tub','stand','hoop','guard','rail','rake','shovel','hoe','broom','hose','table','placard'])
const percent=n=>Math.round(100*n)+'%'
const degrees=n=>Math.round(n)+'°'
const third=(t,a,b,c)=>t<2.32?a:t<5.68?b:c
export function reading(key,rows,t,state) {
  if (state?.item) return itemReading(rows.get(ITEM)?.model,t)
  const get=id=>rows.get(id).model
  switch (key) {
    case 'barrow': case 'wheel': {
      const o=get('cart'),d=o.state.distance
      const grip=o.anchors.find(x=>x.id==='grip.1')
      const phase=t<1.46?'Lift':t<5.79?'Roll':t<7.2?'Set down':'Parked'
      return [phase,key==='wheel'?degrees(-o.pose.wheelAngle):t>1.46&&t<5.79?Math.abs(d).toFixed(2)+' m':Math.round(grip.position[1]*100)+' cm']
    }
    case 'can': return [third(t,'Tilt','Pour','Return'),get('water').pose.water.litres.toFixed(1)+' L']
    case 'ladder': return ['Fold',percent(get('ladder').state.fold)]
    case 'pump': return ['In the pail',get('catch').pose.water.litres.toFixed(1)+' L']
    case 'dustbin':case 'ash': return ['Lid',percent(get(key).state.lid)]
    case 'chair': return ['Fold',percent(get('seat').state.fold)]
    case 'crate': return ['Returns',get('returns').state.bottles+' / 15']
    case 'reel': return ['Drum rotation',degrees(get('reel').state.turn*360)]
    case 'bucket': return ['Handle',degrees((1-get('pail').state.handle)*153.55)]
    case 'cases': return ['Returns',get('cases').state.bottles+' / 15']
    case 'cart': return [third(t,'Through the gate','Into the yard','Park'),(1.85+get('wagon').state.distance).toFixed(2)+' m']
    case 'scale': return [third(t,'Lower','Weigh','Lift'),get('scales').state.load.toFixed(2)+' kg']
    case 'board': return ['Fold',percent(get('prices').state.fold)]
    case 'rack': return [third(t,'Approach','Guide the wheel','Park'),t>6.8||(!t&&state.stage!=='break')?'2 / 2':'1 / 2']
    case 'mail': return ['Letter flap',degrees(get('post').state.flap*54.43)]
    case 'phone': return ['Door',degrees(get('phone').state.door*65.89)]
    case 'bin': return ['Travel',Math.round(get('bin').pose.insertPullDistance*100)+' cm']
    case 'news': return ['Hatch',percent(get('paper').state.hatch)]
    default: return ['View',degrees(Math.sin(t/8.1*Math.PI*2)*(key==='poster'?105:28))]
  }
}
