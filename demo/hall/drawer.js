import { Raycaster, Vector2 } from 'three'
import { catalogue, collections, findObjects } from './catalogue.js'
import { prime } from './warm.js'
import { workbench } from './table.js'
import { names } from './actions.js'

const el=id=>document.getElementById(id)
const focus=node=>node.focus({preventScroll:true})

export function drawer({set,renderer,camera,route,select,request,signal}) {
  const box=el('find-box'),button=el('find'),input=el('find-query'),groups=el('group-filter')
  const results=el('matches'),status=el('find-status'),turn=el('turn'),code=el('piece-code')
  const copy=el('copy-piece'),copyLabel=copy.querySelector('span')
  const table=workbench(set,route)
  const cards=new Map()
  let pending,afterHall,drag,previous
  function statusText(text) {
    status.hidden=!text
    status.textContent=text
  }
  function card(row) {
    if (cards.has(row.kind)) return cards.get(row.kind)
    const b=document.createElement('button'),icon=document.createElement('span')
    const rows=Math.ceil(catalogue.length/25)
    b.dataset.kind=row.kind
    b.title=row.label+' · '+row.group
    icon.className='portrait'
    icon.setAttribute('aria-hidden','true')
    icon.style.backgroundSize='2500% '+100*rows+'%'
    icon.style.backgroundPosition=(row.index%25)*100/24+'% '+Math.floor(row.index/25)*100/(rows-1)+'%'
    b.append(icon,document.createTextNode(row.label))
    cards.set(row.kind,b)
    return b
  }
  function filter() {
    if (pending) {table.clear();pending=null}
    const matches=findObjects(input.value,groups.value)
    results.replaceChildren(...matches.map(card))
    results.scrollTop=0
    statusText(matches.length?'':'No match. Try another name or group.')
  }
  function close() {
    afterHall=null
    if (!code.hidden) {code.hidden=true;focus(turn);return true}
    if (box.hidden) return false
    if (pending) {table.clear();pending=null}
    box.hidden=true
    button.hidden=false
    button.setAttribute('aria-expanded','false')
    el('store').removeAttribute('data-browsing')
    return true
  }
  function open(again=false) {
    if (!groups.length) {
      groups.add(new Option('All groups',''))
      const family=document.createElement('optgroup'),list=document.createElement('optgroup')
      family.label='Families'
      list.label='Groups'
      for (const key of ['garden','market','street']) family.append(new Option(key[0].toUpperCase()+key.slice(1),key))
      for (const [slug,name] of collections) list.append(new Option(name,slug))
      groups.append(family,list)
    }
    button.hidden=true
    box.hidden=false
    button.setAttribute('aria-expanded','true')
    el('store').toggleAttribute('data-browsing',true)
    if (!again) {
      input.value=''
      groups.value=''
      filter()
      if (!matchMedia('(pointer:coarse)').matches) focus(input)
    } else {
      statusText('')
      if (previous) {focus(previous);previous.scrollIntoView({block:'nearest'})}
    }
  }
  async function choose(row) {
    if (pending===row) return
    pending=row
    statusText('Setting out '+row.label.toLowerCase()+'…')
    try {
      const aspect=camera.aspect
      if (!await table.display(row,aspect,group=>prime(renderer,set.scene,camera,group))) return
      if (aspect!==camera.aspect) table.resize(camera.aspect)
    } catch (e) {
      if (pending===row) {
        pending=null
        statusText('Could not load this object. Try again.')
        console.error(e)
      }
      return
    }
    pending=null
    previous=cards.get(row.kind)
    close()
    el('piece-name').textContent=row.label
    el('piece-label').textContent='Drag to turn · Full size in code'
    el('operate').hidden=!names[row.kind]
    copyLabel.textContent='Copy code'
    code.value=table.current.code
    select('typewriter')
    focus(turn)
    request(true)
  }

  button.onclick=()=>open()
  el('close-find').onclick=()=>{close();focus(button)}
  input.oninput=groups.onchange=filter
  input.onkeydown=e=>{
    if (e.isComposing) return
    if (e.key==='Enter') {e.preventDefault();results.firstElementChild?.click()}
    if (e.key==='ArrowDown') {e.preventDefault();results.firstElementChild?.focus()}
  }
  results.onclick=e=>{
    const kind=e.target.closest('button')?.dataset.kind
    if (kind) choose(catalogue.find(row=>row.kind===kind))
  }
  el('objects').onclick=()=>{select('hall');open(true)}
  el('operate').onclick=()=>{
    const kind=table.current.row.kind
    if (kind==='typewriter') {
      table.clear()
      route.resize(camera.aspect)
      select(kind)
    } else {
      select('hall')
      if (route.moving) afterHall=kind
      else select(kind)
    }
    request(true)
  }
  copy.onclick=async()=>{
    const current=table.current
    if (!current) return
    try {
      await navigator.clipboard.writeText(current.code)
      if (table.current===current) copyLabel.textContent='Copied'
    } catch {
      if (table.current!==current) return
      code.hidden=false
      code.focus();code.select()
    }
  }
  function rotate(angle) {
    if (!table.current) return
    table.turn(angle)
    request(true)
  }
  turn.onkeydown=e=>{
    if (e.key==='ArrowLeft'||e.key==='ArrowRight') {
      e.preventDefault()
      rotate((e.key==='ArrowRight'?1:-1)*Math.PI/12)
    }
  }
  turn.onpointerdown=e=>{
    if (!e.isPrimary||e.button!==0||route.moving) return
    drag={id:e.pointerId,x:e.clientX,y:e.clientY,last:e.clientX}
    turn.setPointerCapture(e.pointerId)
  }
  turn.onpointermove=e=>{
    if (e.pointerId!==drag?.id) return
    if (Math.hypot(e.clientX-drag.x,e.clientY-drag.y)>4) drag.moved=true
    if (drag.moved) rotate((e.clientX-drag.last)*Math.PI*2/Math.min(innerWidth,850))
    drag.last=e.clientX
  }
  turn.onpointerup=e=>{
    if (e.pointerId!==drag?.id) return
    if (!drag.moved) {
      const ray=new Raycaster()
      ray.setFromCamera(new Vector2(2*e.clientX/innerWidth-1,1-2*e.clientY/innerHeight),camera)
      if (ray.intersectObject(table.root,true).length) rotate(Math.PI/8)
      else select('hall')
    }
    drag=null
  }
  turn.onlostpointercapture=turn.onpointercancel=()=>{drag=null}
  signal.addEventListener('abort',()=>{pending=null;table.dispose()})
  return {open,close,table,
    get showing(){return !!table.current},
    leave() {drag=null;code.hidden=true;table.clear();request(true)},
    arrived() {if (afterHall) {const kind=afterHall;afterHall=null;select(kind)}}
  }
}
