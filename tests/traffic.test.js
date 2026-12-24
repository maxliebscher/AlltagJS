import test from 'node:test'
import assert from 'node:assert/strict'
import { Box3, Raycaster, Vector3 } from 'three'
import { planObject, describeObject, buildObject, createMaterials } from 'alltagjs'

const kinds=['cityCar','parcelVan','townBus']
const near=(a,b,eps,note)=>assert.ok(Math.abs(a-b)<=eps,`${note}: ${a} differs from ${b}`)
function using(kind,options,use) {
  const materials=createMaterials({size:0}),object=buildObject(planObject(kind,options),{materials})
  object.group.updateMatrixWorld(true)
  try { return use(object) } finally { object.dispose(); materials.dispose() }
}

test('vehicles roll forward without slipping and turn only the front wheels',()=>{
  for (const kind of kinds) {
    const {radius}=planObject(kind).measures,pose=describeObject(planObject(kind),{roll:.25,turn:1}),straight=describeObject(planObject(kind),{roll:.25})
    near(pose.travel,Math.PI/2*radius,1e-9,kind+' travel')
    // A quarter turn brings the top of the wheel to the front.
    near(straight.rigs.rear.y[2],1,1e-9,kind+' rear');near(straight.rigs['front.1'].y[2],1,1e-9,kind+' front')
    near(pose.rigs.rear.x[0],1,1e-9,kind+' rear axle stays square')
    assert.ok(pose.rigs['front.1'].x[0]<.95,kind+' front wheels turn')
  }
})

test('bodies are closed towards the outside and leave the wheels free',()=>{
  const ray=(o,from,to)=>new Raycaster(new Vector3(...from),new Vector3(...to)).intersectObject(o.group,true)[0]
  for (const kind of kinds) using(kind,{},o=>{
    const {half,ends,roof,belt,axles,radius,track,tread}=planObject(kind).measures
    // Faces only answer rays from outside, so a shell turned inside out lets them pass.
    for (const s of [-1,1]) {
      near(ray(o,[s*4,belt-.25,0],[-s,0,0]).point.x*s,half,.08,kind+' side')
      near(ray(o,[s*4,radius,axles[0]],[-s,0,0]).point.x*s,track+tread/2,.09,kind+' wheel')
    }
    near(ray(o,[0,belt-.35,9],[0,0,-1]).point.z,ends[1],.08,kind+' nose')
    near(ray(o,[0,belt-.35,-9],[0,0,1]).point.z,ends[0],.08,kind+' back')
    near(ray(o,[.1,9,-.5],[0,-1,0]).point.y,roof,.05,kind+' roof')
  })
})

test('turned front wheels stay inside the body width',()=>{
  for (const kind of kinds) using(kind,{state:{turn:1}},o=>{
    const box=new Box3()
    o.group.traverse(m=>{if (m.isMesh&&m.name.startsWith('front.')) box.expandByObject(m,true)})
    assert.ok(box.max.x<planObject(kind).measures.half+.16,kind+' wheel sticks out to '+box.max.x)
  })
})

test('the signal shows one lamp and one figure, and turns the figures to either kerb',()=>{
  using('signalPost',{},o=>{
    const seen=(from,to)=>new Raycaster(new Vector3(...from),new Vector3(...to)).intersectObject(o.group,true)[0]
    const {lamps,figures}=planObject('signalPost').measures,front=state=>{o.setState(state);o.group.updateMatrixWorld(true);return lamps.map(y=>seen([.01,y,3],[0,0,-1]).point.z)}
    for (const [k,aspect] of [0,.5,1].entries()) {const z=front({aspect});assert.equal(z.indexOf(Math.max(...z)),k,'lamp '+k)}
    for (const side of [0,1]) for (const walk of [0,1]) {
      o.setState({side,walk});o.group.updateMatrixWorld(true);const s=side?1:-1,x=figures.map(y=>seen([s*3,y,0],[-s,0,0]).point.x*s)
      assert.equal(x[walk]>x[1-walk],true,`figure ${walk} towards ${s}`)
    }
  })
})
