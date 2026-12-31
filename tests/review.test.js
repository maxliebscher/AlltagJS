// Regressions for surface winding, placement of parts, surveys and updates.
import test from 'node:test'
import assert from 'node:assert/strict'
import { Vector3, Ray, Box3 } from 'three'
import { buildObject, planObject, describeObject, createMaterials, createGraphics, placeSet, fromKonstrukt } from '../src/index.js'
import { checkFrame } from '../src/math.js'

function open(t,kind,options={},lod='near') {
  const materials=createMaterials({size:0})
  const model=buildObject(planObject(kind,options),{materials,lod})
  t.after(()=>{model.dispose();materials.dispose()})
  const ids=re=>model.parts.map(p=>p.id).filter(id=>re.test(id))
  function partOf(id) {
    const part=model.parts.find(p=>p.id===id)
    assert.ok(part,id)
    const mesh=model.group.children.find(m=>m.userData.rig===part.rig&&m.userData.slot===part.slot)
    return {mesh,part,index:mesh.geometry.index.array.subarray(part.first,part.first+part.count),
      position:mesh.geometry.attributes.position,normal:mesh.geometry.attributes.normal}
  }
  const points=id=>{
    const {index,position,mesh}=partOf(id)
    return [...new Set(index)].map(i=>new Vector3().fromBufferAttribute(position,i).applyMatrix4(mesh.matrix))
  }
  function triangles(id) {
    const {index,position,mesh}=partOf(id),list=[]
    for (let i=0;i<index.length;i+=3) {
      const [a,b,c]=[0,1,2].map(k=>new Vector3().fromBufferAttribute(position,index[i+k]).applyMatrix4(mesh.matrix))
      const n=b.clone().sub(a).cross(c.clone().sub(a))
      list.push({a,b,c,n,m:a.clone().add(b).add(c).divideScalar(3)})
    }
    return list
  }
  const box=id=>new Box3().setFromPoints(points(id))
  /** Area weighted mean of the face normals. */
  const facing=id=>triangles(id).reduce((s,f)=>s.add(f.n),new Vector3()).normalize()
  /** Positive when the faces look away from the middle of the part. */
  function outward(id) {
    const list=triangles(id),centre=new Vector3()
    let area=0
    for (const f of list) {centre.addScaledVector(f.m,f.n.length());area+=f.n.length()}
    centre.divideScalar(area)
    return list.reduce((s,f)=>s+f.n.dot(f.m.clone().sub(centre)),0)/area
  }
  return {model,ids,partOf,points,triangles,box,facing,outward}
}

test('the harp sound box and the spiral stretchers face outwards',t=>{
  const harp=open(t,'concertHarp')
  // Away from the strings, up the inclined sound box.
  const along=new Vector3(0,1.30,.44).normalize(),away=new Vector3(0,-along.z,along.y)
  assert.ok(harp.facing('box').dot(away)>.9)
  assert.ok(harp.facing('board').dot(away)<-.9)
  assert.ok(harp.facing('box.end.0').dot(along)<-.9&&harp.facing('box.end.1').dot(along)>.9)
  const chair=open(t,'spiralChair')
  for (const id of chair.ids(/^stretcher/)) assert.ok(chair.outward(id)>0,id)
})

test('coach door posts face into the doorway',t=>{
  const coach=open(t,'berlinCoach',{state:{open:1}})
  for (const x of [-1,1]) for (const z of [-1,1]) assert.ok(coach.facing('post.'+x+'.'+z).z*z<-.9,x+'.'+z)
})

test('oar blades face outwards and are closed at their edges and tip',t=>{
  for (const [kind,faces] of [['oarPair',['blade.1.1','blade.1.-1','blade.edge.1.0','blade.edge.1.1','blade.-1.1','blade.tip.1']],
    ['sweepOar',['blade.1','blade.-1','blade.edge.0','blade.edge.1','blade.tip']]]) {
    const oar=open(t,kind)
    for (const id of faces.filter(id=>!id.includes('tip'))) assert.ok(oar.outward(id)>0,kind+' '+id)
    assert.ok(oar.facing(faces.at(-1)).x>.9,kind)
  }
})

test('sheaves, lamp panels, the saw kerf and still water face the eye',t=>{
  const stook=open(t,'sheafStook')
  assert.ok(stook.outward('sheaf.0.1')>0&&stook.facing('sheaf.0.1.top').y>.5)
  const sheaf=open(t,'strawSheaf')
  for (const i of [0,1,2]) assert.ok(sheaf.outward('sheaf.'+i)>0,'body '+i)
  assert.ok(sheaf.facing('sheaf.0.butt').x<-.9&&sheaf.facing('sheaf.0.heads').x>.8)
  assert.ok(open(t,'latticeLamp').facing('panel.0.1').z>.9)
  assert.ok(open(t,'sawBuck',{state:{cut:.5}}).outward('kerf')>0)
  assert.ok(open(t,'waterTrough',{state:{fill:.75}}).facing('water').y>.9)
  assert.ok(open(t,'drawWell').facing('bucket.water').y>.9)
})

test('washing stays between the ends of its line',t=>{
  const materials=createMaterials({size:0})
  t.after(()=>materials.dispose())
  for (let seed=360;seed<380;seed++) {
    const model=buildObject(planObject('washLine',{seed}),{materials,lod:'far'})
    const box=new Box3().setFromObject(model.group)
    assert.ok(Math.max(box.max.x,-box.min.x)<=model.plan.size[0]/2+.02,'seed '+seed+' '+box.min.x+' '+box.max.x)
    model.dispose()
  }
})

test('a thin book leans on its neighbour without passing through it',t=>{
  const materials=createMaterials({size:0})
  t.after(()=>materials.dispose())
  for (let seed=1;seed<=150;seed++) {
    const model=buildObject(planObject('bookRow',{seed}),{materials,lod:'far'})
    const ends=[]
    for (const part of model.parts) {
      const hit=/^book\.(\d+)$/.exec(part.id)
      if (hit) ends[+hit[1]]=part
    }
    for (let i=1;i<ends.length;i++) assert.ok(ends[i].min[0]>=ends[i-1].max[0]-.002,'seed '+seed+' book '+i)
    model.dispose()
  }
})

test('boats report their draught and split firewood is a switch',()=>{
  const plan=planObject('riverBoat')
  assert.equal(describeObject(plan).draught,plan.measures.draught)
  assert.throws(()=>planObject('logStack',{measures:{split:.4}}),RangeError)
})

test('reshaped hay keeps one normal along its closed seams',t=>{
  const rack=open(t,'hayRack',{state:{fill:.5}})
  const {index,position,normal}=rack.partOf('hay'),seen=new Map()
  let pairs=0
  for (const i of new Set(index)) {
    const key=[position.getX(i),position.getY(i),position.getZ(i)].join(),n=new Vector3().fromBufferAttribute(normal,i)
    if (!seen.has(key)) {seen.set(key,n);continue}
    pairs++
    assert.ok(n.distanceTo(seen.get(key))<1e-4,key)
  }
  assert.ok(pairs>20)
})

test('parts are only rewritten when their own control moves',t=>{
  const versions=(model,rig)=>model.group.children.filter(m=>m.userData.rig===rig).map(m=>m.geometry.attributes.position.version)
  for (const [kind,rig,first,second] of [['goodsLift','rope',{lift:.5},{gate:1}],['coalBarrow','coal',{load:.5},{tip:.5}],
    ['logBoard','sheet',{sheet:.4},{sheet:.4}],['openBook','leaf',{turn:.4},{turn:.4}],['rainBarrel','water',{fill:.4},{fill:.4}],
    ['bucket','fixed',{fill:.5},{handle:.5}]]) {
    const {model}=open(t,kind)
    model.setState(first)
    const before=versions(model,rig)
    model.setState(second)
    assert.deepEqual(versions(model,rig),before,kind)
  }
})

test('flattened coal is shaded as a flat layer',t=>{
  const barrow=open(t,'coalBarrow',{state:{load:.1}})
  let sum=0,count=0
  for (const id of barrow.ids(/^lump\./)) {
    const {index,normal}=barrow.partOf(id)
    for (const i of new Set(index)) {sum+=Math.abs(normal.getY(i));count++}
  }
  assert.ok(sum/count>.8,String(sum/count))
})

test('wheel dishes and rims of road vehicles face away from the body',t=>{
  const car=open(t,'cityCar')
  for (const id of car.ids(/\.(dish|rim)$/)) {
    const side=Math.sign(car.box(id).getCenter(new Vector3()).x)
    assert.ok(car.facing(id).x*side>.5,id)
  }
})

test('the landaulet helm sits square on its column',t=>{
  const car=open(t,'motorLandaulet'),column=new Vector3(0,.56,-.39).normalize()
  const depth=car.points('helm').map(p=>p.dot(column))
  assert.ok(Math.max(...depth)-Math.min(...depth)<.04)
})

test('the saloon rear window lies on its sloping panel',t=>{
  const car=open(t,'prewarSaloon'),panel=car.triangles('screen.rear'),hit=new Vector3()
  for (const p of car.points('rear.pane')) {
    const ray=new Ray(new Vector3(p.x,p.y,-3),new Vector3(0,0,1))
    const z=Math.min(...panel.flatMap(f=>ray.intersectTriangle(f.a,f.b,f.c,false,hit)?[hit.z]:[]))
    assert.ok(z-p.z>0&&z-p.z<.015,p.x+' '+p.y+' gap '+(z-p.z))
  }
})

test('bicycle steering runs from left to right like the other vehicles',()=>{
  // It rides towards +Z, so the rider's right is -X.
  const plan=planObject('roadsterBicycle')
  assert.ok(describeObject(plan,{turn:1}).rigs.steer.z[0]<-.1)
  assert.ok(describeObject(plan,{turn:0}).rigs.steer.z[0]>.1)
})

test('sign boards need room for lettering and the enamel plate has no slot',t=>{
  assert.throws(()=>planObject('signBoard',{measures:{height:.3,crest:.22}}),RangeError)
  const plate=open(t,'enamelSign').points('plate').filter(p=>Math.abs(p.z-.016)<1e-6)
  assert.ok(plate.some(p=>Math.abs(p.y-.2)<1e-6),'the face closes on its middle line')
})

test('set down cups, stoppers and anchors meet the things they belong to',t=>{
  assert.ok(Math.abs(open(t,'teaCan',{state:{lid:1}}).box('cup').min.y)<.001)
  const decanter=open(t,'decanter',{state:{stopper:1}})
  const low=Math.min(...decanter.model.parts.filter(p=>p.rig==='stopper').map(p=>decanter.box(p.id).min.y))
  assert.ok(Math.abs(low)<.001,String(low))
  const tray=open(t,'clocheTray'),knob=tray.box('knob')
  const anchor=(kind,id)=>describeObject(planObject(kind)).anchors.find(a=>a.id===id).position
  assert.ok(Math.abs(anchor('clocheTray','knob')[1]-(knob.min.y+knob.max.y)/2)<.02)
  const slot=open(t,'coinAutomat').box('coin.slot').getCenter(new Vector3())
  assert.ok(Math.hypot(anchor('coinAutomat','slot')[0]-slot.x,anchor('coinAutomat','slot')[1]-slot.y)<.002)
})

test('cab light, binocular lenses and the pump handle are the right way round',t=>{
  const cab=open(t,'closedCab')
  assert.ok(cab.facing('back.light').z<-.9&&cab.facing('back.ring').z<-.3)
  const glasses=open(t,'binoculars')
  for (const s of [-1,1]) assert.ok(glasses.facing('object.glass.'+s).y<-.9)
  assert.equal(open(t,'coastalSailer').partOf('pump.brake').part.slot,'wood')
})

test('printed lines and labels tilt with their paper',t=>{
  const tilted=(model,re)=>model.ids(re).some(id=>model.triangles(id).some(f=>{
    const n=f.n.clone().normalize()
    return Math.abs(n.y)>.9&&(Math.abs(n.x)>.005||Math.abs(n.z)>.005)
  }))
  assert.ok(tilted(open(t,'noticeCase'),/^print\./))
  assert.ok(tilted(open(t,'sugarLoaves'),/^label\./))
})

test('the violin lies with its bow beside it',t=>{
  const violin=open(t,'violin')
  assert.ok(violin.box('bow.hair').min.z>violin.box('top').max.z)
  assert.ok(violin.model.pose.anchors.some(a=>a.id==='frog'))
})

test('curved plates lie on the round body instead of inside it',t=>{
  for (const [kind,id,radius] of [['mailbox','service.plate',.211],['mailbox','slot.bezel',.211],['ashBin','nameplate',.15],['dustbin','municipal.badge',.271]]) {
    const object=open(t,kind)
    for (const part of object.ids(new RegExp('^'+id.replace('.','\\.')+'(#\\d+)?$'))) {
      for (const f of object.triangles(part)) {
        // Only the front faces, away from the edges of the sheet.
        if (f.n.z<=0||Math.abs(f.n.z)<Math.abs(f.n.y)*3) continue
        assert.ok(Math.hypot(f.m.x,f.m.z)>radius-.001,kind+' '+part+' '+Math.hypot(f.m.x,f.m.z))
      }
    }
  }
})

test('street fixtures take custom colours and the dustbin stands on four feet',t=>{
  for (const kind of ['ashBin','dustbin','posterStand','newsBox']) {
    const tints=object=>object.model.group.children.map(m=>m.geometry.attributes.tint)
    const blue=tints(open(t,kind,{finish:'#3366cc'})).some(a=>{
      for (let i=0;i<a.count;i++) if (a.getZ(i)>a.getX(i)*4&&a.getZ(i)>.4) return true
      return false
    })
    assert.ok(blue,kind)
  }
  assert.equal(open(t,'dustbin').ids(/^foot(#\d+)?$/).length,4)
})

const wall={role:'wall',matrix:{elements:[3,0,0,0,0,2,0,0,0,0,.2,0,0,1,0,1]}}

test('tools lean on the face of an adapted wall, also one given by centre and size',()=>{
  for (const collider of [wall,{role:'wall',center:{x:0,y:1,z:0},size:{x:3,y:2,z:.2}}]) {
    const site=fromKonstrukt({colliders:[collider]})
    assert.equal(site.walls.length,1)
    const {placed,rejected}=placeSet(site,{items:[{id:'r',kind:'rake'}]})
    assert.deepEqual(rejected,[])
    assert.equal(placed.length,1)
  }
})

test('adapted outlines keep their notches and bends',()=>{
  const flat=(points,y)=>points.map(([x,z])=>({x,y,z}))
  const inside=(p,poly)=>{
    let yes=false
    for (let i=0,j=poly.length-1;i<poly.length;j=i++) {
      const a=poly[i],b=poly[j]
      if ((a[1]>p[1])!==(b[1]>p[1])&&p[0]<(b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1])+a[0]) yes=!yes
    }
    return yes
  }
  const site=fromKonstrukt({
    surfaces:[{role:'tabletop',points:flat([[0,0],[2,0],[2,1],[1,1],[1,2],[0,2]],.7)}],
    road:{width:1,sections:[[0,0,1,0],[0,4,.707,-.707],[4,4,0,1]].map(([x,z,u,v])=>({center:{x,y:0,z},across:{x:u,y:0,z:v}}))},
    plaza:{outline:[[10,0],[14,0],[14,4],[12,1],[10,4]]}
  })
  assert.ok(!inside([1.5,1.5],site.surfaces[0].area))
  assert.ok(!site.paths.some(area=>inside([3,1],area)),'inside the bend')
  assert.ok(site.paths.some(area=>inside([0,2],area)))
  assert.ok(!site.paths.some(area=>inside([12,3],area)),'the notch of the plaza')
})

test('a connector role does not hide a water fitting',()=>{
  const at={x:0,y:.8,z:0}
  const site=fromKonstrukt({connectors:[{id:'c1',role:'tap',position:at},{id:'hose-hook',role:'hook',position:at}]})
  assert.deepEqual(site.sockets.map(s=>s.role),['water','hook'])
})

test('custom artwork is cached per plan',()=>{
  let drawn=0
  const graphics=createGraphics({draw:()=>{drawn++},canvas:()=>({getContext:()=>({setTransform(){}})})})
  const panel={id:'p',width:1,height:1}
  for (const finish of ['pine','sea','pine']) graphics.get(planObject('timetable',{finish}),panel)
  assert.equal(drawn,2)
  graphics.dispose()
})

test('a long price list stays on the chalkboard above its footer',()=>{
  const rows=new Map()
  // Each line of text is placed by a translation just before it is written.
  let at=0
  const context=new Proxy({canvas:{width:1,height:1},translate:(x,y)=>{at=y},fillText:text=>rows.set(text,at)},
    {get:(o,k)=>o[k]??(()=>{}),set:(o,k,v)=>{o[k]=v;return true}})
  const prices=['a','b','c','d','e','f']
  const graphics=createGraphics({labels:{prices},canvas:()=>({getContext:()=>Object.assign(context,{canvas:{width:1,height:1}})})})
  graphics.get(planObject('chalkboard'),{id:'chalk',width:1,height:1})
  for (const p of prices) assert.ok(rows.get(p)<=.828,p+' at '+rows.get(p))
  graphics.dispose()
})

test('rounded rigid frames pass and sheared ones do not',()=>{
  const frame={origin:[0,0,0],x:[.866025,0,-.5],y:[0,1,0],z:[.5,0,.866025]}
  assert.doesNotThrow(()=>checkFrame(frame))
  assert.throws(()=>checkFrame({...frame,x:[1,0,0],y:[.002,1,0],z:[0,0,1]}),RangeError)
})

test('glazing and water cast no shadow',t=>{
  const booth=open(t,'phoneBooth').model
  for (const mesh of booth.group.children) assert.equal(mesh.castShadow,mesh.userData.slot!=='window',mesh.name)
})

test('the telephone anchor is at the telephone',t=>{
  const booth=open(t,'phoneBooth'),face=booth.box('telephone.face').getCenter(new Vector3())
  const anchor=describeObject(booth.model.plan).anchors.find(a=>a.id==='telephone').position
  assert.ok(face.distanceTo(new Vector3(...anchor))<.03)
})

test('tub clods lie on the soil',t=>{
  const tub=open(t,'treeTub'),soil=tub.triangles('soil'),hit=new Vector3()
  for (const id of tub.ids(/^clod\./)) {
    const box=tub.box(id),centre=box.getCenter(new Vector3())
    const ray=new Ray(new Vector3(centre.x,2,centre.z),new Vector3(0,-1,0))
    const ground=Math.max(...soil.flatMap(f=>ray.intersectTriangle(f.a,f.b,f.c,false,hit)?[hit.y]:[]))
    assert.ok(box.min.y<ground+.001,id+' floats '+(box.min.y-ground))
  }
})

test('a folded table offers no table top',()=>{
  const plan=planObject('foldingTable',{state:{fold:1}})
  assert.ok(!describeObject(plan).surfaces.some(s=>s.id==='table'))
})
