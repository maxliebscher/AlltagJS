import { kinds, collectionOf, familyOf, planObject } from '../../src/plan.js'
import { titleOf } from '../groups.js'
import items from '../items.js'
import { names } from './actions.js'
import { props } from './plan.js'

const labels={
  parcelVan:'Parcel van',canvasBooth:'Canvas market booth',
  hose:'Garden hose',stepLadder:'Stepladder',mug:'Enamel mug',basket:'Wicker basket',
  scale:'Market scale',gloves:'Work gloves',bottle:'Wine bottle',crate:'Return crate',
  bikeRack:'Bicycle rack',bikeHoop:'Bicycle hoop',newsBox:'Newspaper box'
}
const groups={garden:'Garden and yard',market:'Market and home',street:'Street furniture'}
const featured=['pocketWatch','gearPair','typewriter','balanceScale','tramMotorCar','handPump',
  'postcardStand','spinningTop','fruitStall','violin','wheelbarrow','newsKiosk']
const words=s=>s.replace(/([a-z0-9])([A-Z])/g,'$1 $2')
const clean=s=>s.normalize('NFD').replace(/\p{Mark}/gu,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim()
const variants=new Map()
for (const [kind,,,,,,,,,,,,options] of props) if (!variants.has(kind)) variants.set(kind,options)

export const catalogue=kinds.map((kind,index)=>{
  const family=familyOf(kind),slug=collectionOf(kind)??'core-'+family
  const group=collectionOf(kind)?titleOf(slug):groups[family]
  const label=names[kind]??labels[kind]??items[kind]?.name??kind[0].toUpperCase()+words(kind).slice(1).toLowerCase()
  const view=items[kind]?.view??[.6,.47,1]
  const title=clean(label)
  const terms=clean([kind,words(kind),label,items[kind]?.name,slug,group,family].join(' '))
  return {kind,index,family,group,slug,label,view,title,terms}
}).sort((a,b)=>{
  const rank=kind=>featured.includes(kind)?featured.indexOf(kind):featured.length
  return rank(a.kind)-rank(b.kind)||a.label.localeCompare(b.label,'en')
})
export const collections=[...new Map(catalogue.map(item=>[item.slug,item.group]))]
  .sort((a,b)=>a[1].localeCompare(b[1],'en'))

export function findObjects(query='',section='') {
  const match=clean(query),tokens=match.split(' ')
  const rows=catalogue.filter(row=>(!section||section===row.slug||section===row.family)&&
    tokens.every(word=>row.terms.includes(word)))
  if (!match) return rows
  const priority=row=>row.kind.toLowerCase()===match||row.title===match?0:row.title.startsWith(match)?1:2
  return rows.sort((a,b)=>priority(a)-priority(b))
}

// The card, the full-detail turntable and the copy button share one recipe.
// Only the demo's display stand scales the instance. The plan stays in metres.
export function recipe(kind) {
  const options={...(variants.get(kind)??{seed:1993})}
  if (kind==='pocketWatch') options.state={...options.state,lid:1}
  return {plan:planObject(kind,options),code:
    "import { planObject } from 'alltagjs/plan'\n"+
    "import { loadObject } from 'alltagjs/lazy'\n\n"+
    "const plan = planObject('"+kind+"', "+JSON.stringify(options)+")\n"+
    "const model = await loadObject(plan, { lod: 'near' })\n"+
    "scene.add(model.group)"}
}
