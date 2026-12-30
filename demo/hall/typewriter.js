import { BufferAttribute, BufferGeometry, DoubleSide, DynamicDrawUsage, Mesh, MeshStandardMaterial, Vector3 } from 'three'
import { lightFinish } from './light.js'
import { lettering } from '../../src/still.js'

const centre=p=>new Vector3(...p.min).lerp(new Vector3(...p.max),.5)
const ease=u=>u*u*(3-2*u)

// The library animates H as its specimen key. Route that displacement to
// the chosen cap, legend, rim and lever while keeping the real striking bar.
function keyboard(model) {
  const keys=new Map(),sample=[]
  const {parts,group}=model
  for (const p of parts) {
    if (/^key\..$/.test(p.id)||p.id==='space') {
      const key=p.id==='space'?' ':p.id.at(-1)
      keys.set(key,{at:centre(p),vertices:[]})
    }
  }
  for (const mesh of group.children) {
    const {rig,slot}=mesh.userData
    if (rig==='key') sample.push(mesh)
    if (rig!=='fixed') continue
    const {index,attributes:{position}}=mesh.geometry
    for (const part of parts) {
      if (part.slot!==slot||part.rig!==rig) continue
      const {id,first,count}=part
      if (!/^(key(\.rim)?|lever)\..$/.test(id)&&id!=='letters'&&id!=='space') continue
      const vertices=new Set(index.array.subarray(first,first+count))
      for (const i of vertices) {
        const p=new Vector3().fromBufferAttribute(position,i)
        const key=id==='letters'?nearest(keys,p):keys.get(id==='space'?' ':id.at(-1))
        if (key) key.vertices.push([position,i,p.y])
      }
    }
  }
  function nearest(keys,p) {
    let best,d=.012
    for (const key of keys.values()) {
      const gap=p.distanceTo(key.at)
      if (gap<d) {d=gap;best=key}
    }
    return best
  }
  function depress(symbol,travel) {
    if (symbol==='H') return
    for (const mesh of sample) {
      mesh.matrix.identity()
      mesh.matrixWorldNeedsUpdate=true
    }
    const changed=new Set()
    for (const [position,i,y] of keys.get(symbol)?.vertices??[]) {
      position.setY(i,y+travel)
      changed.add(position)
    }
    for (const a of changed) a.needsUpdate=true
  }
  return {keys,depress}
}

export function typewriter({model,group,probe}) {
  const {keys,depress}=keyboard(model)
  const {platen,travel}=model.plan.measures
  const queue=[],lines=['']
  const start=model.state.carriage,step=.005,columns=Math.floor((1-start)*travel/step+1e-4)
  const ink=new Mesh(new BufferGeometry(),new MeshStandardMaterial({color:0x1f2330,roughness:.9,side:DoubleSide}))
  lightFinish(ink.material,probe)
  ink.name='typed line'
  ink.userData.actor='typewriter'
  // Use one page buffer from the very first compile. With empty geometry
  // Three selects flat shading and links a different program at first strike.
  const angle=.61,[,py,pz]=platen
  const strokes=Math.max(...Array.from(keys.keys(),s=>lettering(s,.005).length))
  const capacity=8*columns*strokes*6
  const position=new BufferAttribute(new Float32Array(3*capacity),3).setUsage(DynamicDrawUsage)
  const normal=new BufferAttribute(new Float32Array(3*capacity),3)
  for (let i=0;i<capacity;i++) normal.setXYZ(i,0,Math.sin(angle),Math.cos(angle))
  ink.geometry.setAttribute('position',position)
  ink.geometry.setAttribute('normal',normal)
  ink.geometry.setDrawRange(0,0)
  ink.frustumCulled=false
  ink.visible=false
  ink.receiveShadow=true
  group.add(ink)
  let stroke
  function redraw(rows=lines) {
    // Letters follow the flat tangent of the paper leaving the platen.
    let count=0
    for (let j=0;j<rows.length;j++) {
      const line=rows[rows.length-1-j]
      for (let i=0;i<line.length;i++) {
        const x=travel*(start-.5)+i*step
        const quads=lettering(line[i],.005,{weight:.147,map:(u,v)=>{
          const y=.202+j*.009+v
          return [x+u,y,pz+(.02096-(y-py)*Math.sin(angle))/Math.cos(angle)]
        }})
        for (const [a,b,c,d] of quads) {
          for (const p of [a,b,c,a,c,d]) position.setXYZ(count++,...p)
        }
      }
    }
    ink.geometry.setDrawRange(0,count)
    ink.visible=count>0
    if (count) {
      position.clearUpdateRanges()
      position.addUpdateRange(0,count*3)
      position.needsUpdate=true
    }
  }
  function type(key) {
    const symbol=key.length===1?key.toUpperCase():key
    if (!keys.has(symbol)&&symbol!=='Enter'&&symbol!=='Backspace') return false
    if (queue.length<64) queue.push(symbol)
    return true
  }
  function tick(dt) {
    if (!stroke) {
      if (!queue.length) return false
      const key=lines.at(-1).length>=columns&&keys.has(queue[0])?'Enter':queue.shift()
      stroke={key,elapsed:0,from:model.state.carriage,hit:false}
    }
    const {key,from}=stroke
    stroke.elapsed+=dt
    const u=Math.min(1,stroke.elapsed/(key==='Enter'?.32:.158))
    const strike=key!=='Enter'&&key!=='Backspace'&&key!==' '
    const press=key==='Enter'||key==='Backspace'?0:ease(u<.46?u/.46:(1-u)/.54)
    if (u>=.46&&!stroke.hit) {
      stroke.hit=true
      if (key==='Enter') {
        lines.push('')
        if (lines.length>8) lines.shift()
      } else if (key==='Backspace') lines[lines.length-1]=lines.at(-1).slice(0,-1)
      else lines[lines.length-1]+=key
      redraw()
    }
    const column=key==='Enter'?0:lines.at(-1).length
    const to=Math.min(1,start+column*step/travel)
    const carriage=from+(to-from)*ease(key==='Enter'?u:Math.max(0,(u-.46)/.54))
    const {rigs}=model.setState({key:strike?press:0,carriage})
    depress(key,key===' '?-.006*press:rigs.key.origin[1])
    ink.position.x=rigs.carriage.origin[0]
    if (u===1) stroke=null
    return true
  }
  return {keys,type,tick,proof(on){redraw(on?['H']:lines)},get text(){return lines.join('\n')},get active(){return !!stroke||queue.length>0},
    dispose(){ink.geometry.dispose();ink.material.dispose();ink.removeFromParent()}}
}
