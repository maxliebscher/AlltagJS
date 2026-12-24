import test from 'node:test'
import assert from 'node:assert/strict'
import { Box3 } from 'three'
import { planObject, describeObject, buildObject, createMaterials, kinds, collectionOf } from 'alltagjs'

// Joints of the luggage, pastime, toilette, seafaring, stokehold and service collections.
const slugs=['luggage','pastime','toilette','seafaring','stokehold','service']
const mine=kinds.filter(k=>slugs.includes(collectionOf(k)))
const close=(a,b,eps=1e-6,note='')=>assert.ok(Math.abs(a-b)<=eps,`${note} ${a} differs from ${b}`)
const find=(pose,list,id)=>{
  const row=pose[list].find(r=>r.id===id)
  assert.ok(row,'missing '+list+' '+id)
  return row
}
function withModel(kind,options,use) {
  const materials=createMaterials({size:0}),object=buildObject(planObject(kind,options),{materials})
  try { return use(object) } finally { object.dispose(); materials.dispose() }
}
test('portable things can be picked up at a hand anchor',()=>{
  for (const kind of mine) assert.ok(describeObject(planObject(kind)).anchors.some(a=>a.role==='hand'),kind+' has a hand anchor')
})

test('nothing sinks into the table while two controls move together',()=>{
  for (const kind of mine) {
    const keys=Object.keys(planObject(kind).state).filter(k=>k!=='up')
    if (keys.length<2) continue
    withModel(kind,{},object=>{
      for (const a of [0,.5,1]) for (const b of [0,.5,1]) {
        object.setState({[keys[0]]:a,[keys[1]]:b})
        object.group.updateMatrixWorld(true)
        assert.ok(new Box3().setFromObject(object.group,true).min.y>=-.0015,`${kind} ${keys[0]}=${a} ${keys[1]}=${b}`)
      }
    })
  }
})

test('the pocket watch runs clockwise with twelve at the pendant',()=>{
  const pose=describeObject(planObject('pocketWatch'),{time:4.5/12})
  close(pose.hours,4.5)
  for (const [hand,turns] of [['hour',4.5/12],['minute',.5]]) {
    // Hands point to -Z at twelve and are read from above.
    const z=pose.rigs[hand].z,a=turns*2*Math.PI
    close(-z[0],Math.sin(a),1e-9,hand)
    close(z[2],Math.cos(a),1e-9,hand)
  }
})

test('the sextant sweeps its arm over the graduated arc',()=>{
  const plan=planObject('sextant'),at=t=>describeObject(plan,{arm:t})
  close(at(1).degrees-at(0).degrees,120)
  const p=find(at(0),'anchors','clamp').position,q=find(at(1),'anchors','clamp').position,c=plan.measures.pivot
  const angle=v=>Math.atan2(v[0]-c[0],v[2]-c[2])
  // Double reflection: the arm travels about half of the marked angle.
  close(Math.abs(angle(p)-angle(q)),plan.measures.sweep[0]-plan.measures.sweep[1],1e-9)
})

test('the parallel ruler keeps its direction and its link length',()=>{
  const plan=planObject('chartSet'),origin=t=>describeObject(plan,{spread:t}).rigs.ruler
  for (const t of [0,.3,1]) {
    const r=origin(t),d=r.origin.map((v,i)=>v-plan.measures.ruler[i])
    assert.deepEqual(r.x,[1,0,0])
    close(Math.hypot(...d),plan.measures.link,1e-9)
  }
  assert.ok(describeObject(plan,{spread:1}).ruled>describeObject(plan,{spread:0}).ruled+.02)
})

test('the barrow tips over its wheel and drops its load level',()=>{
  const plan=planObject('coalBarrow'),rest=describeObject(plan,{tip:0}),tip=describeObject(plan,{tip:1})
  assert.ok(rest.contacts.filter(c=>c.active).length===3)
  assert.deepEqual(tip.contacts.filter(c=>c.active).map(c=>c.id),['wheel'])
  assert.ok(find(tip,'anchors','handle.left').position[1]>find(rest,'anchors','handle.left').position[1]+.5)
  close(tip.rigs.body.origin[1],plan.measures.axle[1])
  withModel('coalBarrow',{state:{load:1}},object=>{
    const top=()=>{object.group.updateMatrixWorld(true);return new Box3().setFromObject(object.group,true).max.y},full=top()
    object.setState({load:.2})
    assert.ok(top()<full-.02,'a full load is heaped above the tray')
  })
})

test('the tea can lid clears the bail and stands on its base as a cup',()=>{
  const plan=planObject('teaCan')
  for (let t=0;t<=1;t+=.05) {
    const pose=describeObject(plan,{lid:t,bail:1})
    if (pose.rigs.lid.origin[1]>.150) assert.ok(pose.rigs.bail.y[1]<.75,'the bail lies aside before the cup rises')
  }
  const cup=describeObject(plan,{lid:1}).rigs.lid
  close(cup.y[1],-1,1e-9)
  assert.ok(cup.origin[0]>.1)
  assert.ok(find(describeObject(plan,{lid:1}),'anchors','mouth'))
})

test('one type bar strikes the printing point of the platen',()=>{
  const plan=planObject('typewriter'),m=plan.measures,bar=describeObject(plan,{key:1}).rigs.bar
  // Rest direction of the middle bar in its own frame, taken from the open fan.
  const rest=[0,-.034,.0721],tip=[0,1,2].map(i=>bar.origin[i]+rest[1]*bar.y[i]+rest[2]*bar.z[i])
  const gap=Math.hypot(tip[1]-m.platen[1],tip[2]-m.platen[2])
  assert.ok(gap>.019&&gap<.030,'type head stops at the platen: '+gap)
  const left=describeObject(plan,{carriage:1}).rigs.carriage.origin[0],right=describeObject(plan,{carriage:0}).rigs.carriage.origin[0]
  close(right-left,m.travel)
})

test('lids, domes and stoppers rise before they travel',()=>{
  for (const [kind,key,rig] of [['clocheTray','lift','dome'],['decanter','stopper','stopper'],['teaService','lid','lid'],['hatBox','lid','lid']]) {
    const plan=planObject(kind),a=describeObject(plan,{[key]:0}).rigs[rig],b=describeObject(plan,{[key]:.2}).rigs[rig]
    assert.ok(b.origin[1]>a.origin[1]+.015,kind+' lifts')
    close(b.y[1],1,1e-6,kind+' stays upright at first')
  }
})

test('a chess board names all sixty-four squares',()=>{
  const plan=planObject('chessBoard'),pose=describeObject(plan),squares=pose.anchors.filter(a=>a.id.startsWith('square.'))
  assert.equal(squares.length,64)
  const a1=find(pose,'anchors','square.a1').position,h8=find(pose,'anchors','square.h8').position
  assert.ok(a1[0]<0&&a1[2]>0&&h8[0]>0&&h8[2]<0)
})

test('the book leaf and the log sheet turn over without tearing',()=>{
  for (const [kind,key] of [['openBook','turn'],['logBoard','sheet']]) withModel(kind,{},object=>{
    const span=()=>{const b=new Box3().setFromObject(object.group,true);return b.max.y}
    const flat=span();object.setState({[key]:.5})
    assert.ok(span()>flat+.06,kind+' stands up half way')
    object.setState({[key]:1})
    assert.ok(span()<flat+.06,kind+' lies down again')
  })
})
