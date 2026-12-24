import test from 'node:test'
import assert from 'node:assert/strict'
import { planObject, checkPlan, describeObject, buildObject, createMaterials, createGraphics } from 'alltagjs'
import { crestAt } from '../src/collections/shopfront-plans.js'

const near=(a,b,eps=1e-6)=>assert.ok(Math.abs(a-b)<=eps,a+' differs from '+b)

test('boards, plates, cases and pyramids take their own size within limits',()=>{
  const board=planObject('signBoard',{measures:{width:1.6,height:.5,crest:0}}),[face]=board.measures.panels
  assert.deepEqual(board.size,[1.6,.5,.04])
  assert.ok(face.width<1.6&&face.at[1]+face.height/2<.5,'lettering stays on the board')
  assert.equal(checkPlan(structuredClone(board)).kind,'signBoard')
  assert.equal(planObject('signBoard').measures.panels[0].width,.89,'the catalogue entry is not changed')
  assert.deepEqual(planObject('enamelSign',{measures:{width:.3,height:.2}}).size,[.3,.2,.021])
  near(planObject('cartonPyramid',{measures:{rows:4}}).size[1],.32)
  assert.throws(()=>planObject('cartonPyramid',{measures:{rows:2.5}}),/whole rows/)
  assert.throws(()=>planObject('signBoard',{measures:{width:9}}),RangeError)
  const m={height:1,crest:.2,arch:0}
  near(crestAt(m,0),1); near(crestAt(m,1),.8); near(crestAt(m,-.3),crestAt(m,.3))
  const a={...m,arch:1}
  near(crestAt(a,0),1); near(crestAt(a,1),.8); assert.ok(crestAt(a,.6)>crestAt(m,.6)+.05,'the arch is fuller than the crest')
  assert.throws(()=>planObject('signBoard',{measures:{height:.5,crest:.45}}),/no board/)
})

test('lettering is drawn only through a graphics provider',()=>{
  const materials=createMaterials({size:0}),seen=[]
  const graphics={get(plan,panel){seen.push(plan.kind+'/'+panel.id);return null}}
  for (const kind of ['signBoard','enamelSign']) buildObject(planObject(kind),{materials,graphics,lod:'far'}).dispose()
  assert.deepEqual(seen,['signBoard/lettering','enamelSign/enamel'])
  // The board's own paint shows through, so the panel has a clear ground.
  const calls=[],context=new Proxy({},{get:(_,key)=>(...a)=>calls.push([key,...a]),set:()=>true})
  const bank=createGraphics({labels:{board:['North','Tea'],plate:'SALT'},canvas:()=>({getContext:()=>context})})
  for (const kind of ['signBoard','enamelSign']) { const plan=planObject(kind); bank.get(plan,plan.measures.panels[0]) }
  assert.deepEqual(calls.filter(c=>c[0]==='fillText').map(c=>c[1]),['North','Tea','SALT'])
  assert.equal(calls.filter(c=>c[0]==='clearRect').length,2)
  bank.dispose(); materials.dispose()
})

test('the bicycle rolls without slipping, keeps its pedals level and steers about the head',()=>{
  const plan=planObject('roadsterBicycle'),m=plan.measures,rest=describeObject(plan),half=describeObject(plan,{roll:.5})
  near(half.travel,Math.PI*m.radius)
  for (const s of [-1,1]) for (const pose of [rest,half]) near(pose.rigs['pedal.'+s].y[1],1)
  const left=describeObject(plan,{turn:0}),right=describeObject(plan,{turn:1})
  const grip=pose=>pose.anchors.find(a=>a.id==='grip.1').position
  assert.ok((grip(left)[2]-grip(rest)[2])*(grip(right)[2]-grip(rest)[2])<0,'the bars swing both ways')
})
