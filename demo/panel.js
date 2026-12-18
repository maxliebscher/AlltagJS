import * as T from 'three'
import { portraits, reading, selection, subjects, inspection } from './subjects.js'
import { locations } from './locations.js'
import { duration } from './direction.js'
import { ITEM, itemInfo } from './showcase.js'

const el=id=>document.getElementById(id)
export function panel(state,rows,handlers) {
  const {view,seek}=handlers
  const portrait=el('portrait'),pointer=el('pointer')
  function sync() {
    const {index,values,kind,label,action,focused,item}=selection(state)
    el('number').textContent=String(index+1).padStart(2,'0')
    el('number').title=(index+1)+' of '+values.length
    el('object').textContent=label
    el('action').textContent=action
    if (item) el('action').title=item.use
    else el('action').removeAttribute('title')
    const print=el('print'),picture=item&&handlers.picture?.()
    if (picture) {
      print.style.backgroundImage='url("'+picture+'")'
      print.style.backgroundSize='contain'
      print.style.backgroundPosition='50% 50%'
    } else {
      // An item waits on the plate of the table it is brought to.
      const cell=portraits.indexOf(item?'foldingTable':kind)
      const rows=Math.ceil(portraits.length/5)
      print.style.backgroundImage=''
      print.style.backgroundSize='500% '+rows*100+'%'
      print.style.backgroundPosition=(cell%5)*25+'% '+Math.floor(cell/5)*(100/(rows-1))+'%'
    }
    const text=focused?'Back to '+locations[state.site].name:'Look closer at '+label.toLowerCase()
    el('subject').title=portrait.title=text
    portrait.setAttribute('aria-label',text)
    el('slope').style.setProperty('--slope',((state.slope+8)*5)+'%')
    el('previous').title=values[(index+values.length-1)%values.length][1]
    el('next').title=values[(index+1)%values.length][1]
    pointer.hidden=true
  }
  function update(t) {
    const [phase,value]=reading(selection(state).view,rows,t,state)
    const input=el('time')
    input.value=t
    input.style.setProperty('--progress',t/duration*100+'%')
    if(el('phase').textContent!==phase)el('phase').textContent=phase
    if(el('value').textContent!==value)el('value').textContent=value
    input.setAttribute('aria-valuetext',phase+' · '+value)
  }
  function step(delta) {
    const {index,values,item}=selection(state)
    const next=values[(index+values.length+delta)%values.length]
    if (item) handlers.item(next[3])
    else view(next[0])
  }
  el('previous').onclick=()=>step(-1)
  el('next').onclick=()=>step(1)
  portrait.onclick=el('subject').onclick=()=>{
    const item=selection(state)
    view(item.focused?'walk':item.view)
  }
  el('headline').onclick=()=>el('play').click()
  el('time').oninput=e=>seek(Number(e.target.value))
  el('time').onchange=handlers.commit
  el('adjust').onclick=()=>{
    const shown=document.body.classList.toggle('adjust')
    el('adjust').setAttribute('aria-expanded',String(shown))
    el('adjust').title=shown?'Back to the action':'Scene controls'
  }
  return {sync,update,step}
}

export function picking(canvas,state,rows,camera,go,controls,seek) {
  const picker=new T.Raycaster(),pointer=el('pointer'),point=new T.Vector2()
  let down,drag,at=-Infinity
  // An item answers to its own key, so the table and cart beneath keep theirs.
  const subject=()=>state.item?ITEM:state.view
  const operable=()=>state.item?itemInfo(state.item).moving:!inspection.has(state.view)
  function find(e) {
    point.set(e.clientX/innerWidth*2-1,1-e.clientY/innerHeight*2)
    picker.setFromCamera(point,camera)
    const options=locations[state.site].details
    const meshes=[]
    for(const {root} of rows.values()) {
      root.traverseVisible(m=>{
        if (m.isMesh&&m.name!=='contact'&&m.name!=='wheelprint'&&!m.material.isShadowMaterial) meshes.push(m)
      })
    }
    const hit=picker.intersectObjects(meshes,false)[0]
    if(!hit) return
    let base=hit.object.parent
    while(base&&!base.name.startsWith('placement.'))base=base.parent
    const id=base?.name.slice('placement.'.length)
    if (id===ITEM) return ITEM
    if (id==='cart'&&hit.object.userData.rig==='wheel') return 'wheel'
    if (id==='catch') return 'pump'
    return Object.keys(options).find(k=>options[k]===id)
  }
  function hide() {pointer.hidden=true;canvas.style.cursor='grab'}
  canvas.addEventListener('pointermove',e=>{
    if(drag&&down) {
      const dx=e.clientX-down[0],dy=e.clientY-down[1]
      if(Math.hypot(dx,dy)>4) {
        drag.moved=true
        const delta=Math.abs(dx)>=Math.abs(dy)?dx:-dy
        seek(Math.max(0,Math.min(duration,drag.t+delta*duration/Math.min(400,innerWidth*.57))))
      }
      return
    }
    if(e.buttons||e.pointerType!=='mouse'||document.body.matches('.clean,.quiet')) {hide();return}
    if(e.timeStamp-at<32)return
    at=e.timeStamp
    const view=find(e)
    if(!view){hide();return}
    const item=subjects[state.site].find(v=>v[0]===view)
    const active=view===subject()
    const swipe=active&&operable()
    canvas.style.cursor=swipe?'ew-resize':active?'zoom-out':'zoom-in'
    pointer.textContent=swipe?'Drag to operate':active?'Back to '+locations[state.site].name:item?.[1]??''
    pointer.hidden=false
    pointer.style.left=Math.min(e.clientX+13,innerWidth-pointer.offsetWidth-18)+'px'
    pointer.style.top=Math.max(e.clientY-39,12)+'px'
  })
  canvas.addEventListener('pointerleave',hide)
  function release() {drag=null;controls.enabled=true}
  canvas.addEventListener('pointerdown',e=>{
    hide()
    if (!e.isPrimary||e.button!==0) {down=null;release();return}
    down=[e.clientX,e.clientY]
    if(operable()&&find(e)===subject()) {
      if(el('play').getAttribute('aria-pressed')==='true')el('play').click()
      const t=Number(el('time').value)
      drag={t:t===duration?0:t,moved:false}
      controls.enabled=false
      canvas.setPointerCapture(e.pointerId)
    }
  },{capture:true})
  canvas.addEventListener('pointercancel',()=>{down=null;release()})
  canvas.addEventListener('pointerup',e=>{
    const moved=drag?.moved
    release()
    if(moved||!down||Math.hypot(e.clientX-down[0],e.clientY-down[1])>4||e.button!==0)return
    const target=find(e)
    if(target)go(subject()===target?'walk':target)
  })
}
