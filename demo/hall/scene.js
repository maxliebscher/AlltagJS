import { Scene } from 'three'
import { createMaterials } from '../../src/materials.js'
import { props } from './plan.js'
import { makeProp, mechanisms, looseFruit } from './stock.js'
import { furnish, loadStock } from './load.js'
import { buildRoom, contact } from './room.js'
import { daylight } from './light.js'

export async function buildHall({shadowSize=3072,textureSize=128,load=loadStock}={}) {
  const scene=new Scene()
  const plain=createMaterials({size:0}),detail=createMaterials({size:textureSize})
  const batches=load(plain)
  const lights=daylight(scene,shadowSize)
  const shell=buildRoom(scene),shadows=contact(scene)
  const actors=new Map(),finishes=new Set()
  await Promise.all(mechanisms.map(async kind=>{
    const row=props.find(p=>p[0]===kind)
    const model=await makeProp(row,detail,'near')
    const {group}=model
    // Keep the lid shut for the visitor. The film leaves it open at wrap.
    if (kind==='pocketWatch') model.setState({lid:0})
    const slots=new Map()
    for (const mesh of group.children) {
      const {slot,rig}=mesh.userData
      if (!slots.has(slot)) {
        const mat=mesh.material.clone()
        if (kind==='pocketWatch'&&slot==='window') {
          mat.opacity=.065
          mat.envMapIntensity=1.5
        }
        slots.set(slot,mat)
        finishes.add(mat)
      }
      mesh.material=slots.get(slot)
      mesh.userData.actor=kind
      if (kind==='typewriter'&&rig==='carriage'&&slot==='paper') {
        const typing=model.parts.find(p=>p.id==='typing')
        if (typing) mesh.geometry.setDrawRange(0,typing.first)
      }
    }
    const actor={model,group,highlight(on){
      for (const m of slots.values()) m.emissive.setHex(on?0x48331a:0)
    }}
    actors.set(kind,actor)
    scene.add(group)
  }))
  const fruit=[]
  for (const row of props.filter(looseFruit)) {
    const model=await makeProp(row,detail,'near')
    const {group}=model
    for (const mesh of group.children) {
      mesh.userData.actor='balanceScale'
      mesh.userData.apple=fruit.length
    }
    fruit.push({model,group,home:group.position.clone(),bottom:row[2]-row[9]})
    scene.add(group)
  }
  actors.get('balanceScale').fruit=fruit
  furnish(scene,await batches,plain,lights.glass)
  scene.updateMatrixWorld(true)
  return {scene,actors,lights,dispose(){
    for (const {model} of actors.values()) model.dispose()
    for (const {model} of fruit) model.dispose()
    for (const material of finishes) material.dispose()
    scene.traverse(m=>m.geometry?.dispose())
    plain.dispose();detail.dispose();lights.dispose();shell.dispose();shadows.dispose()
  }}
}
