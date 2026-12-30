import test from 'node:test'
import assert from 'node:assert/strict'
import { Matrix4, Vector3 } from 'three'
import { planObject, describeObject, createMaterials, buildObject, prepareObject } from 'alltagjs'
import { specs } from '../src/collections/festival-plans.js'
import { X, Y, O, point, sub, hinge, compose } from '../src/math.js'

const close=(a,b,tol=1e-6)=>assert.ok(Math.abs(a-b)<tol,a+' vs '+b)
const distance=(a,b)=>Math.hypot(...sub(a,b))
const anchor=(p,id)=>p.anchors.find(a=>a.id===id).position
function models(kind,fn){
  const materials=createMaterials({size:0})
  try {
    for(const lod of ['near','mid','far']){
      const m=buildObject(planObject(kind),{materials,lod})
      try {fn(m)} finally {m.dispose()}
    }
  } finally {materials.dispose()}
}
function vertices(m,part,fn) {
  const mesh=m.group.getObjectByName(part.rig+'/'+part.slot),g=mesh.geometry,v=new Vector3()
  for(let i=part.first;i<part.first+part.count;i++)
    fn(v.fromBufferAttribute(g.attributes.position,g.index.getX(i)).applyMatrix4(mesh.matrix))
}

test('each lantern reports its own flame in the host frame even when extinguished',()=>{
  const frame=compose(hinge(Y,.71,O,[-4,1,3]),hinge(X,.34))
  for(const kind of ['poleLantern','paperLantern','lanternString'])models(kind,m=>{
    const local=m.pose.flames,glow=m.group.getObjectByName('lit/glow')
    const parts=m.parts.filter(p=>p.rig==='lit')
    assert.equal(local.length,kind==='lanternString'?7:1)
    assert.equal(parts.length,local.length)
    assert.ok(!m.group.children.some(c=>c.isLight))
    for(const [i,{id,color,strength,position}] of local.entries()){
      assert.equal(id,kind==='lanternString'?'flame.'+i:'flame')
      assert.equal(color,0xffbc70)
      assert.ok(strength>0)
      assert.deepEqual(position,anchor(m.pose,id))
      assert.ok(position.every((v,k)=>parts[i].min[k]<v&&parts[i].max[k]>v))
    }
    const shade=m.group.getObjectByName('shade/paper')?.geometry.attributes.color
    const base=shade?.array.slice()
    for(const light of [0,.5,1]){
      m.setState({light})
      const pose=m.describe(frame)
      assert.equal(glow.visible,light>0)
      for(const [i,f] of pose.flames.entries()){
        close(f.strength,light*local[i].strength)
        close(distance(f.position,point(frame,local[i].position)),0)
        assert.deepEqual(f.position,anchor(pose,f.id))
      }
      if(shade)assert.equal(shade.array[0]===base[0],light===1)
    }
    if(shade)assert.deepEqual(shade.array,base)
  })
})

test('the line bends under seven equal loads with the largest drop in the middle',()=>{
  const p=planObject('lanternString'),m=p.measures,q=describeObject(p)
  const knots=[anchor(q,'tie.-1'),...q.flames.map((f,i)=>anchor(q,'hook.'+i)),anchor(q,'tie.1')]
  for(let i=1;i<=7;i++){
    const [x,y,z]=knots[i],f=q.flames[i-1].position
    close(f[0],x);close(f[1],y-m.drop);close(f[2],z)
    close(x-knots[i-1][0],m.span/8)
    close(knots[i-1][1]+knots[i+1][1]-2*y,8*m.sag/64)
    close(y,knots[8-i][1])
    assert.ok(y-m.drop-m.half>2)
  }
  close(knots[4][1],m.height-m.sag)
})

test('cloth lifts off a fixed seam, updating existing buffers, normals and bounds only on a change',()=>{
  for(const kind of ['pennantGarland','festivalFlag'])models(kind,m=>{
    const flag=kind==='festivalFlag'
    const g=m.group.getObjectByName('cloth/cloth').geometry
    const {position,normal}=g.attributes,original=position.array.slice()
    const fixed=anchor(m.pose,flag?'hoist':'seam.6'),tip=flag?'tip.1':'tip.6'
    const rest=m.state.wind
    let low
    for(const wind of [0,.17,.71,1,rest]){
      const pose=m.setState({wind}),p=anchor(pose,tip)
      assert.deepEqual(anchor(pose,flag?'hoist':'seam.6'),fixed)
      if(!wind)low=p
      if(wind===1)assert.ok(p[2]-low[2]>(flag?.89:.19)&&p[1]>low[1])
      const v=new Vector3(),target=new Vector3(...p)
      let best=Infinity
      for(const i of g.index.array) {
        best=Math.min(best,v.fromBufferAttribute(position,i).distanceTo(target))
        close(v.fromBufferAttribute(normal,i).length(),1,.0001)
      }
      assert.ok(best<.0001,kind+' tip on cloth '+best)
      assert.ok(g.boundingBox.distanceToPoint(target)<1e-5)
      assert.ok(g.boundingSphere.distanceToPoint(target)<1e-5)
      assert.equal(position,g.attributes.position)
      const version=position.version
      m.setState({wind})
      assert.equal(position.version,version)
    }
    assert.deepEqual(position.array,original)
  })
})

test('four wheels roll on concentric paths and the drawbar pivots on the forecarriage',()=>{
  const p=planObject('festivalCart'),m=p.measures
  for(const turn of [0,.5,1]){
    const a=describeObject(p,{turn,roll:.01}),z=m.axles[1],angle=(2*turn-1)*m.lock
    close(a.travel,.02*Math.PI*m.rear)
    if(turn===.5)assert.equal(a.turnRadius,null)
    else close(a.turnRadius,(z-m.axles[0])/Math.tan(angle))
    for(const name of ['front','rear'])for(const s of [-1,1]){
      const id=name+'.'+s,hub=anchor(a,id+'.hub'),r=m[name]
      const contact=a.contacts.find(c=>c.id===id)
      close(distance(hub,contact.position),r)
      close(hub[1],r);close(contact.position[1],0)
      const spin=Math.acos(a.rigs[id].y[1])
      const ratio=a.turnRadius?Math.hypot(hub[0]-a.turnRadius,hub[2]-m.axles[0])/Math.abs(a.turnRadius):1
      close(spin*r,a.travel*ratio)
      assert.ok(point(a.rigs[id],[0,-r,0])[2]<hub[2])
    }
    for(const lift of [0,.5,1]){
      const q=describeObject(p,{turn,lift}),grip=anchor(q,'drawbar'),pin=anchor(q,'pin')
      close(distance(grip,pin),m.bar)
      close(distance(anchor(q,'grip.-1'),anchor(q,'grip.1')),.43)
      close(distance(pin,point(q.rigs.bar,O)),0)
      assert.deepEqual(pin,anchor(a,'pin'))
      const shoe=q.contacts.find(c=>c.id==='shoe')
      assert.equal(shoe.active,lift===0)
      close(grip[1]-shoe.position[1],m.shoe)
      if(!lift)close(shoe.position[1],0)
      if(lift===1)assert.ok(grip[1]>1.2)
    }
  }
})

test('tyres clear both sills at full lock and the shoe supports the dropped handle',()=>{
  models('festivalCart',m=>{
    for(const turn of [0,.5,1]){
      m.setState({turn,roll:.35,lift:0})
      const tyres=m.parts.filter(p=>p.id.endsWith('.tyre'))
      assert.equal(tyres.length,4)
      for(const p of tyres)vertices(m,p,v=>{
        assert.ok(v.y>=-.00001&&Math.abs(v.x)>.395,p.id)
        if(p.id.startsWith('front'))assert.ok(v.y<.83)
      })
      let low=Infinity
      vertices(m,m.parts.find(p=>p.id==='shoe'),v=>{low=Math.min(low,v.y)})
      close(low,0,.0001)
    }
    const leaves=m.parts.filter(p=>p.id.startsWith('side.')&&p.id.includes('.leaf.'))
    assert.ok(leaves.length&&leaves.every(p=>p.min[1]>1))
    assert.equal(m.parts.filter(p=>/^bow\.\d$/.test(p.id)).length,5)
  })
})

test('the decorated tub keeps the original carrying rings and secures the cut ends in the soil',()=>{
  const p=planObject('festivalTub'),ref=describeObject(planObject('treeTub'))
  models('festivalTub',m=>{
    assert.deepEqual(m.contacts,ref.contacts)
    for(const s of [-1,1])assert.deepEqual(anchor(m.pose,'ring.'+s),anchor(ref,'ring.'+s))
    const stems=m.parts.filter(q=>/^bough\.\d+$/.test(q.id))
    assert.ok(stems.length>1)
    for(const b of stems){
      assert.ok(b.min[1]<p.measures.soil&&b.max[1]>p.measures.tie)
    }
  })
})

test('a prepared festival pose serves multiple copies in the same draws',()=>{
  const materials=createMaterials({size:0})
  try {
    for(const kind of Object.keys(specs))for(const lod of ['near','far']){
      const prepared=prepareObject(planObject(kind,{seed:7}),{materials,lod})
      const copies=prepared.instantiate([{id:'first',matrix:new Matrix4()},{id:'next',matrix:new Matrix4().makeTranslation(7,0,0)}])
      try {
        assert.equal(copies.stats.triangles,prepared.stats.triangles*2,kind)
        assert.equal(copies.stats.drawCalls,prepared.stats.drawCalls,kind)
        if(lod==='far'){
          const limit=kind==='festivalCart'?6000:4000
          assert.ok(prepared.stats.triangles<=limit&&prepared.stats.drawCalls<=8,kind)
        }
        assert.ok(copies.group.children.every(mesh=>mesh.isInstancedMesh&&copies.idAt(mesh,1)==='next'))
      } finally {copies.dispose();prepared.dispose()}
    }
  } finally {materials.dispose()}
})
