import * as T from 'three'
import { sample } from '../src/math.js'
import { builder, compile, drop } from './surfaces.js'
import { fruit } from '../src/market/fruit.js'
import { ease,pour,pumpAt } from './direction.js'

// The demo is the host. It owns time, the free flight after the rose,
// transport of a weighed load, and the lifetime of those transient meshes.
export function shower(record,seed,deck,landing) {
  const count=244,root=new T.Group()
  record.root.add(root)
  const geometry=new T.SphereGeometry(1,6,4)
  const material=new T.MeshStandardMaterial({color:0xb4e3eb,transparent:true,opacity:.77,roughness:.13,
    depthWrite:false,emissive:0x182b31,metalness:.27})
  const stream=new T.InstancedMesh(geometry,material,count)
  stream.frustumCulled=false
  const stamp=new T.Object3D(),axis=new T.Vector3(0,1,0),flow=new T.Vector3()
  const gravity=new T.Vector3(),impact=new T.Vector3(),spread=new T.Vector3()
  root.add(stream)
  function reset() {root.visible=false;landing.set(0,0,0)}
  reset()
  const drops=Array.from({length:count},(_,i)=>{
    const j=i%61
    let row=0
    while (3*row*(row+1)<j) row++
    const a=2*Math.PI*(j-1-3*row*(row-1))/(6*row||1)+row*.24
    return {u:.0094*row*Math.cos(a),v:.0094*row*Math.sin(a),phase:sample(i,'phase',seed),
      gate:sample(i,'thin',seed),speed:.9+.2*sample(i,'v',seed),width:.00091+.00088*sample(i,'size')}
  })
  function update(time) {
    const {plan}=record.row
    gravity.fromArray(plan.state.up).multiplyScalar(-9.81)
    // Project the centre jet onto the paving in its local frame. Both the
    // footprint and its reflected light survive the return to upright.
    const main=pour(plan,3.8)
    flow.fromArray(main.dir).multiplyScalar(main.speed)
    const g=-gravity.y,flight=(flow.y+Math.sqrt(flow.y**2+2*g*main.at[1]))/g
    impact.fromArray(main.at).addScaledVector(flow,flight).addScaledVector(gravity,.5*flight**2)
    impact.applyMatrix4(record.root.matrix).applyQuaternion(deck.quaternion.clone().invert())
    const litres=(plan.state.fill-pour(plan,time-flight).fill)*plan.measures.capacity
    landing.set(impact.x,impact.z,.278*Math.sqrt(Math.max(0,litres)))
    let n=0
    for(const d of drops) {
      const t=((time*2.7+d.phase)%1)/2.7
      const jet=pour(plan,time-t)
      if(jet.flow<=.001||d.gate>jet.flow*2.64)continue
      const [x,y]=jet.dir
      spread.set(d.u*y,-d.u*x,d.v)
      flow.fromArray(jet.dir).multiplyScalar(jet.speed*d.speed).addScaledVector(spread,4.6)
      stamp.position.fromArray(jet.at).add(spread).addScaledVector(flow,t).addScaledVector(gravity,.5*t*t)
      if (stamp.position.y<.002) continue
      stamp.scale.set(d.width,.004+t*.047,d.width)
      stamp.quaternion.setFromUnitVectors(axis,flow.addScaledVector(gravity,t).normalize())
      stamp.updateMatrix()
      stream.setMatrixAt(n++,stamp.matrix)
    }
    root.visible=n>0
    stream.count=n
    stream.instanceMatrix.needsUpdate=true
  }
  return {update,reset,dispose(){root.removeFromParent();stream.dispose();material.dispose();geometry.dispose()}}
}

export function weighPan(record,bank,surfaces,seed) {
  const b=builder(seed,'near')
  b.lathe('dish','enamel',[[.001,.007],[.069,.007],[.076,.001],[.08,.001],[.085,.009],
    [.114,.036],[.121,.056],[.118,.059],[.112,.046],[.076,.016],[.001,.013]],
    {color:0xe6d6b3,n:40})
  b.ring('rim','paint',[0,.057,0],.119,.0024,{color:0x304c47})
  for (let i=0;i<6;i++) {
    const a=6.283*i/5,r=i===5?0:.061
    const [x,y,z]=[r*Math.cos(a),i===5?.106:.052,r*Math.sin(a)]
    fruit(b,'fruit.'+i,[x,y,z],i===5?.031:.034,seed,i===2)
  }
  const group=compile(b,bank,surfaces,record.root)
  const top=record.model.plan.measures.platformY
  const reset=()=>{group.visible=false}
  reset()
  return {reset,dispose(){drop(group)},update(t) {
    const approach=ease((t-.3)/2.02),leave=ease((t-5.31)/1.98)
    const d=1-approach+leave
    group.visible=d<.994
    group.position.set(d*.22,top+.001+d*.488,.009+d*.55)
    const mass=1.38*ease((t-2.27)/.22)*(1-ease((t-5.22)/.17))
    const damped=t>2.31?Math.sin((t-2.31)*19)*Math.exp(-(t-2.31)*3.2):0
    record.model.setState({load:mass*(1+.064*damped)})
  }}
}
// The hand pump ejects a continuous stream. Narrowing follows the increasing
// velocity under gravity. Stop it at the changing liquid surface in the pail.
export function pumpJet(pump,pail,seed) {
  const count=82,sides=12,geometry=new T.BufferGeometry(),indices=[]
  const positions=new T.Float32BufferAttribute(new Float32Array(count*sides*3),3)
  const normals=new T.Float32BufferAttribute(new Float32Array(count*sides*3),3)
  for(let i=1;i<count;i++)for(let j=0;j<sides;j++) {
    const a=(i-1)*sides+j,b=(i-1)*sides+(j+1)%sides
    indices.push(a,b,b+sides,a,b+sides,a+sides)
  }
  geometry.setAttribute('position',positions)
  geometry.setAttribute('normal',normals)
  geometry.setIndex(indices)
  const material=new T.MeshStandardMaterial({color:0x8db9be,roughness:.065,metalness:.31,transparent:true,
    opacity:.53,depthWrite:false,envMapIntensity:1.75,side:T.DoubleSide})
  material.forceSinglePass=true
  const mesh=new T.Mesh(geometry,material)
  mesh.frustumCulled=false
  pump.root.add(mesh)
  const source=new T.Vector3(),v=new T.Vector3(),up=new T.Vector3(),tangent=new T.Vector3()
  const local=new T.Matrix4(),center=new T.Vector3(),p=new T.Vector3(),u=new T.Vector3(),w=new T.Vector3()
  const reset=()=>{mesh.visible=false}
  const angle0=sample(seed,'jet')*6.28
  reset()
  return {reset,dispose(){mesh.removeFromParent();geometry.dispose();material.dispose()},update(t){
    const outlet=pump.model.anchors.find(a=>a.role==='outlet')
    source.fromArray(outlet.position)
    v.fromArray(outlet.direction).multiplyScalar(1.243)
    up.fromArray(pump.model.state.up)
    const water=pail.model.pose.water
    local.copy(pump.root.matrix).invert().multiply(pail.root.matrix)
    center.setFromMatrixPosition(local)
    const surface=center.dot(up)+water.base*up.y+water.level
    let n=0
    for(let i=0;i<count;i++){
      const age=i/185,rate=pumpAt(t-age).rate
      if(rate<.008)continue
      p.copy(source).addScaledVector(v,age).addScaledVector(up,-4.905*age*age)
      tangent.copy(v).addScaledVector(up,-9.81*age)
      const speed=tangent.length()
      const r=Math.sqrt(rate/(1000*Math.PI*speed))
      const phase=age*113-t*26+angle0
      p.x+=r*.144*Math.sin(phase)
      tangent.normalize()
      u.set(1,0,0).cross(tangent).normalize()
      w.crossVectors(tangent,u)
      for (let j=0;j<sides;j++){
        const a=j*2*Math.PI/sides+.15*Math.sin(phase)
        const c=Math.cos(a),s=Math.sin(a)
        const radius=r*(.91+.076*Math.sin(phase+a*3)+.054*Math.sin(1.8*phase-a))
        const x=u.x*c+w.x*s,y=u.y*c+w.y*s,z=u.z*c+w.z*s
        const k=n*sides+j
        positions.setXYZ(k,p.x+radius*x,p.y+radius*y,p.z+radius*z)
        normals.setXYZ(k,x,y+.126*Math.sin(phase+2*a),z)
      }
      n++
      if(p.dot(up)<surface)break
    }
    mesh.visible=n>=2
    geometry.setDrawRange(0,Math.max(0,n-1)*sides*6)
    positions.needsUpdate=normals.needsUpdate=true
  }}
}
