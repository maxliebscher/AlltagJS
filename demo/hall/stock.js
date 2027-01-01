import { Box3, Matrix4, Vector3 } from 'three'
import { planObject } from '../../src/plan.js'
import { loadObject } from '../../src/lazy.js'
import { props } from './plan.js'
import { views } from './camera.js'
import { grounded } from '../contact.js'
import { propMark } from './marks.js'

const rad=Math.PI/180
export const mechanisms=views.slice(1)
export const looseFruit=([kind,,y])=>kind==='apple'&&y>.9

export function propDetail([kind,x,,z]) {
  if (mechanisms.includes(kind)||['postcardStand','postClock','deskLamp'].includes(kind)) return 'near'
  return (Math.abs(x)<2.78&&z>0&&z<11.6)||
    ['tramMotorCar','clothBundle','newsKiosk','travellingCoach','roadsterBicycle'].includes(kind)?'mid':'far'
}

export async function makeProp(row,materials,lod) {
  const [kind,,bottom,,yaw,,,,x,y,z,pitch,options]=row
  const plan=planObject(kind,{...options,id:kind})
  const model=await loadObject(plan,{materials,lod})
  const {group}=model
  group.name=kind
  group.rotation.set(pitch*rad,yaw*rad,0,'YXZ')
  group.position.set(x,y,z)
  group.updateMatrixWorld(true)
  // Low-detail turnings can lose a fraction of a millimetre at their feet.
  if (lod!=='near') {
    group.position.y+=bottom-new Box3().setFromObject(group,true).min.y
    group.updateMatrixWorld(true)
  }
  return model
}

// Static parts are merged by finish within a depth band. This preserves the
// public builders' vertex colours, transforms, nested instances and draw ranges.
// The four working objects keep their original rigs and full material maps.
export async function staticStock(materials,yieldToPage,recordPiece) {
  const groups=new Map(),marks=[]
  const matrix=new Matrix4(),cell=new Matrix4(),p=new Vector3()
  let slice=performance.now()
  for (const [placement,row] of props.entries()) {
    const [kind,,y,z]=row
    if (mechanisms.includes(kind)||looseFruit(row)) continue
    const band=z>6?'bench':z< -3?'back':'aisle'
    const model=await makeProp(row,materials,propDetail(row))
    const mark=propMark(row,model)
    if (mark) marks.push(mark)
    const floor=y<.01&&!mark&&grounded(model.contacts)
    for (const mesh of model.group.children) {
      if (!mesh.visible) continue
      const {geometry:g,userData:{rig,slot}}=mesh
      let {start,count}=g.drawRange
      count=Math.min(count,g.index.count-start)
      if (!count) continue
      // The lamp's opal bulbs and green glass are separate in the film too.
      const runs=[]
      if (kind==='deskLamp'||kind==='playingCards') {
        for (const part of model.parts) if (part.slot===slot&&part.rig===rig&&!part.id.includes('.court.')) {
          const finish=kind!=='deskLamp'?slot:part.id==='shade'?'greenGlass':part.id.startsWith('bulb.')?'glow':slot
          runs.push([finish,part.first,part.count])
        }
      } else runs.push([slot,start,count])
      for (let i=0;i<(mesh.isInstancedMesh?mesh.count:1);i++) {
        matrix.copy(mesh.matrixWorld)
        if (mesh.isInstancedMesh) {mesh.getMatrixAt(i,cell);matrix.multiply(cell)}
        for (const [finish,first,length] of runs) {
          const key=band+'/'+finish
          if (!groups.has(key)) groups.set(key,{band,finish,pieces:[],points:0,indices:0})
          const batch=groups.get(key)
          batch.pieces.push({g,m:matrix.clone(),first,length,placement,floor})
          batch.indices+=length
          batch.points+=g.attributes.position.count
        }
      }
    }
    model.dispose()
    if (yieldToPage&&performance.now()-slice>16) {await yieldToPage();slice=performance.now()}
  }
  const batches=[]
  batches.marks=marks
  for (const {band,finish,pieces,points,indices} of groups.values()) {
    const positions=new Float32Array(points*3),normals=new Int8Array(points*3),colors=new Uint8Array(points*3)
    const index=new Uint32Array(indices),floorRanges=[]
    let vertex=0,offset=0
    for (const {g,m,first,length,placement,floor} of pieces) {
      if (floor) floorRanges.push([offset,offset+length])
      const start=vertex
      const {position,normal,color}=g.attributes
      const remap=new Uint32Array(position.count)
      for (let i=first;i<first+length;i++) {
        const k=g.index.array[i]
        if (!remap[k]) {
          const j=3*vertex
          p.fromBufferAttribute(position,k).applyMatrix4(m).toArray(positions,j)
          p.fromBufferAttribute(normal,k).transformDirection(m).multiplyScalar(127)
          normals[j]=Math.round(p.x);normals[j+1]=Math.round(p.y);normals[j+2]=Math.round(p.z)
          for (let a=0;a<3;a++) colors[j+a]=Math.round(255*Math.min(1,color.getComponent(k,a)))
          remap[k]=++vertex
        }
        index[offset++]=remap[k]-1
      }
      // Keep attribution for the offline light audit only, outside stock.bin.
      recordPiece?.({placement,batch:band+'/'+finish,start,count:vertex-start,first:offset-length,length})
    }
    batches.push({band,finish,position:positions.subarray(0,vertex*3),normal:normals.subarray(0,vertex*3),
      color:colors.subarray(0,vertex*3),index,floorRanges})
    if (yieldToPage) await yieldToPage()
  }
  return batches
}
