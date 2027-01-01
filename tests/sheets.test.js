import test from 'node:test'
import assert from 'node:assert/strict'
import { BoxGeometry, BufferGeometry, Float32BufferAttribute, Group, Mesh } from 'three'
import { buildObject, createMaterials, kinds, planObject } from 'alltagjs'
import { inspectFaces } from './sheets.js'

test('opposite sheets need 0.05 mm even when their triangles do not match',()=>{
  const group=new Group(),g=new BufferGeometry()
  // The small triangle is inside the large one. The two share no vertices.
  g.setAttribute('position',new Float32BufferAttribute([
    0,0,0, 0,0,.2, .2,0,0,
    .01,0,.01, .06,0,.01, .01,0,.06
  ],3))
  g.setIndex([0,1,2,3,4,5])
  g.computeVertexNormals()
  const mesh=new Mesh(g)
  group.add(mesh)
  const check=()=>inspectFaces({group,parts:[],stats:{triangles:2}})
  for (const mm of [0,.049,.05,.051,.16]) {
    for (let i=0;i<3;i++) g.attributes.position.setY(i,mm/1000)
    assert.equal(check().sheets.length,mm<.05?1:0,mm+' mm')
  }
  for (let i=0;i<3;i++) g.attributes.position.setY(i,.00003)
  g.attributes.position.setY(4,.00002)
  assert.equal(check().sheets.length,0,'inclined surfaces have no common plane')
  g.attributes.position.setY(4,0)
  g.index.array.set([0,2,1])
  assert.equal(check().wrong.length,1,'reversed winding')
  g.index.array.set([0,1,2])
  g.attributes.normal.setXYZ(1,0,-1,0)
  assert.equal(check().wrong.length,1,'one reversed corner')
  mesh.material.dispose();g.dispose()
})

test('two stacked solids can meet at a common plane',()=>{
  const group=new Group(),g=new BoxGeometry(.1,.001,.1),bottom=new Mesh(g),top=bottom.clone()
  bottom.name='bottom';top.name='top'
  top.position.y=.001
  group.add(bottom,top)
  const result=inspectFaces({group,parts:[],stats:{triangles:24}})
  assert.ok(result.pairs>0)
  assert.deepEqual(result.sheets,[])
  assert.deepEqual(result.wrong,[])
  bottom.material.dispose();g.dispose()
})

test('every drawn face agrees with its normals and leaves space between sheet layers',()=>{
  const materials=createMaterials({size:0})
  try {
    for (const kind of kinds) for (const lod of ['near','mid','far']) {
      const o=buildObject(planObject(kind),{materials,lod})
      try {
        const {triangles,wrong,sheets}=inspectFaces(o)
        const label=kind+' '+lod
        assert.equal(triangles,o.stats.triangles,label+' scan coverage')
        assert.deepEqual(wrong,[],label+' normals')
        assert.deepEqual(sheets,[],label+' opposite layers below 0.05 mm')
      } finally {o.dispose()}
    }
  } finally {materials.dispose()}
})

test('folds and compressed loads keep their facing as they move',()=>{
  const materials=createMaterials({size:0})
  try {
    for (const [kind,key,value] of [
      ['ridgeTent','open',1],['sawBuck','cut',.9],['openBook','turn',.5],
      ['hayRack','fill',.02],['dryingRack','load',.9],['ladderWagon','load',.25],['coalBarrow','load',.02]
    ]) {
      const o=buildObject(planObject(kind,{seed:1993}),{materials})
      try {
        o.setState({[key]:value})
        const {wrong,sheets}=inspectFaces(o)
        assert.deepEqual(wrong,[],kind+' normals')
        assert.deepEqual(sheets,[],kind+' layers')
      } finally {o.dispose()}
    }
  } finally {materials.dispose()}
})
