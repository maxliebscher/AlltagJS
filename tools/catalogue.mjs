// Generates docs/collections.md, the public index of every supplemental kind,
// from demo/items.js and the registered collections.
//
//   Name and use sentence   demo/items.js (written by tools/showcase.mjs)
//   Kind, slug, family      kinds, collectionOf and familyOf of src/plan.js
//   Size and controls       planObject(kind) at the rest pose
//
// node tools/catalogue.mjs          rewrites docs/collections.md when it is stale
// node tools/catalogue.mjs --check  writes nothing and exits with 1 when it is stale
// Run after node tools/collections.mjs and node tools/showcase.mjs.
// The output is a pure function of demo/items.js and the registered collections.
import { readFile, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import * as registered from '../src/plan.js'

const root=resolve(dirname(fileURLToPath(import.meta.url)),'..')
const target=join(root,'docs','collections.md'),source=join(root,'demo','items.js')
const fail=message=>{throw new Error(message)}
const missing=e=>e.code==='ENOENT'?null:Promise.reject(e)
const plain=v=>v!==null&&typeof v==='object'&&[Object.prototype,null].includes(Object.getPrototypeOf(v))
const fields=['name','use','view']

// Demo links. The hosted query only resolves once the published demo carries the kind.
// Kind names are plain identifiers, so they need no URL encoding.
export const hosted='https://maxliebscher.github.io/AlltagJS/'
export const local='http://127.0.0.1:4892/'
export const seed=1993
export const query=kind=>'?site=gate&view=table&item='+kind+'&seed='+seed

// Short English headings by slug. A slug without one falls back to its own words.
const headings={
  riverside:'Fishing and landing gear',festival:'Village festival',
  period:'Station, street, garden and bath',
  cutting:'Cutting and pruning',hardware:'Hammers, pliers and spanners',tillage:'Soil and hand cultivation',
  enamel:'Enamelware',cellar:'Cellar and harvest',workshop:'Measuring and woodworking',
  preserve:'Preserving and storing food',laundry:'Laundry and ironing',potting:'Pots and propagation',
  irrigation:'Watering and spraying',carrying:'Carrying and transport',cookware:'Cookware',
  luggage:'Travelling luggage',pastime:'Reading, games and music',toilette:'Clothing, linen and toilet',seafaring:'Boat, bridge and deck gear',stokehold:'Boiler and engine room gear',service:'Office, table and pantry',
  packing:'Sacks, bales and packing',yardcare:'Yard care',waterworks:'Water supply',cafe:'Café terrace',
  joinery:'Joinery',maintenance:'Maintenance and repair',roadwork:'Roadwork',streettrade:'Street trade',
  cyclekit:'Cycle kit',storage:'Storage',cleaning:'Cleaning',orchard:'Orchard',fieldmeal:'Meals in the field',
  pottery:'Pottery workshop',excavation:'Excavation and survey',quay:'Quay and mooring',
  handcraft:'Traditional crafts',camp:'Camp and shelter',exhibition:'Exhibition and evening garden',platform:'Railway platform',cabinetry:'Cabinet furniture and candlelight',
  carriages:'Horse-drawn carriages',traffic:'Motor traffic',
  antique:'Classical antiquity',concert:'Concert platform',boats:'River boats',
  farmstead:'Farmyard around 1900',alley:'Old town lane',watercraft:'Working watercraft',carting:'Carts, drays and market booth',shopfront:'Shop front and entrance',travel:'Travelling about 1900',croft:'Crofts and smallholdings',bailey:'Castle yard and battery',orangery:'Tubs and rainwater',basement:'Kitchen, cellar and boiler room',tramway:'Electric tramway',motorcab:'Motor cab',mailroom:'Post room',newsstand:'News and book stall',hall:'Station hall and ticket office',avenue:'Clock, arc lamp and kiosk',lamplight:'Gas and electric lamps'
}
export const named=slug=>Object.hasOwn(headings,slug)
export const titleOf=slug=>named(slug)?headings[slug]:
  slug.charAt(0).toUpperCase()+slug.slice(1).replaceAll('-',' ')

function words(value,at,limit,problems) {
  const text=typeof value==='string'?value.replace(/\s+/g,' ').trim():''
  if (!text||text.length>limit||/[\u0000-\u001f\u007f]/.test(text)) {
    problems.push(at+' needs 1 to '+limit+' printable characters')
  }
  return text
}

/**
 * Checks the showcase metadata against the registered kinds and returns the
 * index data in catalogue order. Every problem is reported in one error.
 */
export function collect(items,{kinds,collectionOf,familyOf,planObject}=registered) {
  if (!plain(items)) fail('demo/items.js must export one object keyed by kind. Run node tools/showcase.mjs.')
  const extra=kinds.filter(kind=>collectionOf(kind)),problems=[],meta=new Map()
  for (const [kind,item] of Object.entries(items)) {
    if (!familyOf(kind)) {problems.push(kind+' is not a registered kind');continue}
    if (!collectionOf(kind)) {problems.push(kind+' is a core kind, listed in docs/catalog.md');continue}
    if (!plain(item)) {problems.push(kind+' must be an object with name, use and view');continue}
    const other=Object.keys(item).filter(key=>!fields.includes(key))
    if (other.length) problems.push(kind+' has unsupported field '+other.join(', '))
    meta.set(kind,{name:words(item.name,kind+'.name',48,problems),use:words(item.use,kind+'.use',160,problems)})
  }
  const absent=extra.filter(kind=>!meta.has(kind))
  if (absent.length) problems.push('no metadata for '+absent.map(k=>collectionOf(k)+'/'+k).join(', '))
  if (problems.length) {
    fail('demo/items.js does not match the registered collections.\n  - '+problems.join('\n  - ')+
      '\nRun node tools/collections.mjs and node tools/showcase.mjs, then try again.')
  }
  const groups=new Map()
  for (const kind of extra) {
    const slug=collectionOf(kind)
    if (!groups.has(slug)) groups.set(slug,{slug,title:titleOf(slug),family:familyOf(kind),rows:[]})
    let plan
    try {plan=planObject(kind,{seed})} catch (e) {fail(slug+'/'+kind+' does not plan: '+(e?.message??e))}
    const {size,state}=plan
    if (!Array.isArray(size)||size.length!==3||!size.every(v=>Number.isFinite(v)&&v>0)) {
      fail(slug+'/'+kind+' has no positive size in metres.')
    }
    groups.get(slug).rows.push({kind,...meta.get(kind),size:[...size],
      controls:Object.keys(state??{}).filter(key=>key!=='up')})
  }
  return {total:kinds.length,core:kinds.length-extra.length,groups:[...groups.values()]}
}

// Table cells and link text must not open code, emphasis, links, HTML or a new column.
const cell=text=>text.replace(/[\\`*_[\]<>|]/g,'\\$&')
const metres=v=>{
  const r=Math.round(v*1000)/1000
  return r>0?String(r):'<0.001'
}
const count=(n,one,many=one+'s')=>n+' '+(n===1?one:many)
// GitHub heading anchors. Repeated headings receive -1, -2 and so on.
function anchors() {
  const used=new Map()
  return title=>{
    const base=title.toLowerCase().replace(/[^\p{L}\p{M}\p{N} _-]/gu,'').replace(/ /g,'-')
    const n=used.get(base)??0
    used.set(base,n+1)
    return n?base+'-'+n:base
  }
}

/** Renders the index as Markdown. */
export function render({total,core,groups}) {
  const extra=groups.reduce((n,g)=>n+g.rows.length,0),anchor=anchors()
  const fixed=['Collection index','Loading and coordinates','Demo links','Contents']
  fixed.forEach(anchor)
  const first=groups[0]?.rows[0]?.kind
  const out=[
    '<!-- Generated by tools/catalogue.mjs from demo/items.js and the registered collections. Do not edit. -->',
    '# Collection index','',
    '**'+count(total,'model')+'** · '+count(core,'core kind')+' in the [object catalogue](catalog.md) · '+
      count(extra,'supplemental kind')+' in '+count(groups.length,'collection')+' below','',
    'This index lists the supplemental kinds registered in this build. Names and use sentences come from the demo metadata. '+
      'Sizes and controls come from `planObject`. The published v0.3.0 release contains the core kinds only.','',
    '## Loading and coordinates','',
    'Each supplemental kind is a native kind of its family. Plan it with `planObject(kind)` from `alltagjs/plan`. '+
      '`collectionOf(kind)` returns the slug shown under each heading and `undefined` for a core kind. '+
      '`await loadObject(plan)` from `alltagjs/lazy` imports the renderer and only the geometry of that collection. '+
      'The synchronous `buildObject` of the family entry listed under each heading includes every collection of that family. '+
      'Models then pose, describe and dispose like the core kinds.','',
    'Sizes are nominal rest envelopes X × Y × Z in metres with local +Y up, rounded to millimetres. '+
      'Controls run from 0 to 1 and start at their rest value. Handles, moving parts and loads can extend past the envelope. '+
      'Call `describeObject(plan, patch)` for contacts, anchors and occupied volumes in a given pose. '+
      'Dimensions describe the generated objects and are illustrative.','',
    '## Demo links','',
    'Each model name opens its item at the market gate with seed '+seed+'. Hand tools rest on the table and bulky loads stand on the paving. '+
      'Use the arrows beside the portrait to move between models. '+
      'For a local preview, start `npm run dev` and open the same query on the local server'+
      (first?', for example [`'+local+query(first)+'`]('+local+query(first)+').':
        ' at `'+local+query('<kind>')+'`.')
  ]
  if (!groups.length) {
    out.push('','No supplemental collections are registered in this build.')
  } else {
    const ids=groups.map(g=>anchor(g.title))
    out.push('','## Contents','',...groups.map((g,i)=>
      '- ['+cell(g.title)+'](#'+ids[i]+') · `'+g.slug+'` · '+g.family+' · '+g.rows.length))
    for (const g of groups) {
      out.push('','## '+cell(g.title),'',
        '`'+g.slug+'` · `alltagjs/'+g.family+'` · '+count(g.rows.length,'model'),'',
        '| Model | Kind | Size X × Y × Z (m) | Controls | Use |','| --- | --- | --- | --- | --- |',
        ...g.rows.map(r=>'| ['+cell(r.name)+']('+hosted+query(r.kind)+') | `'+r.kind+'` | '+
          r.size.map(metres).join(' × ')+' | '+(r.controls.join(', ')||'—')+' | '+cell(r.use)+' |'))
    }
  }
  out.push('','[Object catalogue](catalog.md) · [Quick start and API](../README.md#quick-start)','')
  return out.join('\n')
}

async function main(args) {
  if (args.some(arg=>arg!=='--check')) {
    console.error('usage: node tools/catalogue.mjs [--check]')
    process.exitCode=2
    return
  }
  const check=args.includes('--check')
  // Line endings and the final newline never make the file stale.
  const same=(old,text)=>old!==null&&old.replace(/\r\n/g,'\n').trimEnd()===text.trimEnd()
  try {
    const items=(await import(pathToFileURL(source).href).catch(e=>
      fail('demo/items.js does not load: '+e.message+'. Run node tools/showcase.mjs.'))).default
    const data=collect(items),text=render(data)
    for (const {slug,title} of data.groups) {
      if (!named(slug)) console.log('catalogue: no heading for '+slug+', using "'+title+'"')
    }
    const stale=!same(await readFile(target,'utf8').catch(missing),text)
    const summary=count(data.total,'model')+', '+count(data.total-data.core,'supplemental kind')+
      ' in '+count(data.groups.length,'collection')
    if (check) {
      if (stale) {
        console.error('catalogue: stale docs/collections.md. Run node tools/catalogue.mjs.')
        process.exitCode=1
      } else console.log('catalogue: up to date · '+summary)
    } else {
      if (stale) await writeFile(target,text)
      console.log('catalogue: '+(stale?'wrote docs/collections.md':'up to date')+' · '+summary)
    }
  } catch (e) {
    console.error('catalogue: '+(e?.message??e))
    process.exitCode=1
  }
}

if (process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url) await main(process.argv.slice(2))
