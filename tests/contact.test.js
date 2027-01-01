import test from 'node:test'
import assert from 'node:assert/strict'
import { BoxGeometry, BufferGeometry, Float32BufferAttribute, Group, InstancedMesh, Matrix4,
  Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, Scene } from 'three'
import { WebGLPrograms } from 'three/src/renderers/webgl/WebGLPrograms.js'
import StandardNodeLibrary from 'three/src/renderers/webgpu/nodes/StandardNodeLibrary.js'
import { createMaterials } from '../src/materials.js'
import { loadObject } from '../src/lazy.js'
import { planObject } from '../src/plan.js'
import { contactField, grounded, shade } from '../demo/contact.js'
import { occlusion } from '../demo/surfaces.js'
import { measure } from '../demo/hall/measure.js'
import { broadContact, layContact, padContact } from '../demo/hall/contact.js'
import { propMark } from '../demo/hall/marks.js'
import { props } from '../demo/hall/plan.js'
import { buildHall } from '../demo/hall/scene.js'
import { unpack } from '../demo/hall/load.js'
import { hallStock } from '../tools/pack-hall.mjs'

const bank=createMaterials({size:0})
test.after(()=>bank.dispose())
const build=(kind,lod='near')=>loadObject(planObject(kind),{materials:bank,lod})
const onFloor={id:'item',mode:'resting'}

function at({area,pixels,size},x,z) {
  const u=Math.floor((x-area.left)*size/area.width),v=Math.floor((z-area.back)*size/area.depth)
  return u<0||u>=size||v<0||v>=size?0:255-pixels[u+v*size]
}

// Check distance to the occupied samples, including gaps inside the outline.
function checkReach({mark:{size,pixels},heights},label) {
  for (let i=0;i<pixels.length;i++) {
    if (pixels[i]===255||Number.isFinite(heights[i])) continue
    const x=i%size,z=(i-x)/size
    let nearest=Infinity
    for (let u=-5;u<=5;u++) for (let v=-5;v<=5;v++) {
      if (x+u<0||x+u>=size||z+v<0||z+v>=size) continue
      if (Number.isFinite(heights[i+u+size*v])) nearest=Math.min(nearest,u*u+v*v)
    }
    assert.ok(nearest<=5.5**2,label+' spreads past the outline at '+x+', '+z)
  }
}

test('no contact sample reaches more than 5.5 texels past the footprint',()=>{
  const size=41,heights=new Float32Array(size**2).fill(Infinity),pixels=new Uint8Array(size**2)
  heights[20*size+20]=.008
  shade(heights,pixels,size,.001,.025)
  assert.ok(pixels[20*size+24]<255,'a raised edge has a penumbra')
  checkReach({mark:{size,pixels},heights},'single sample')
})

test('darkness falls with height and a raised edge softens',()=>{
  const size=31,c=15*size+15
  const gap=new Float32Array(size**2).fill(Infinity),pixels=new Uint8Array(size**2)
  let previous=256
  const widths=[]
  for (const y of [0,.001,.003,.006,.010,.016,.02]) {
    gap[c]=y
    shade(gap,pixels,size,.001,.020)
    const darkness=255-pixels[c]
    assert.ok(darkness<previous,'darkness at '+y+' m')
    previous=darkness
    widths.push(pixels.subarray(c,c+15).findIndex(p=>p===255)-1)
    if (!y) assert.equal(darkness,102)
  }
  assert.equal(previous,0)
  assert.equal(widths[0],1)
  assert.ok(widths[3]>=4)
})

test('a folded sheet follows the lower triangles and leaves clear space outside them',()=>{
  const g=new BufferGeometry()
  // The left edge lies flush. Only the far right corner rises.
  g.setAttribute('position',new Float32BufferAttribute([
    -.15,0,-.10, .15,0,-.10, -.15,0,.10, .15,.010,.10,
    1,0,1, 2,0,2, 1,0,2
  ],3))
  g.setIndex([0,2,1,1,2,3,4,5,6])
  g.setDrawRange(0,6)
  const model=new Mesh(g,new MeshBasicMaterial())
  const bounds=measure(model),field=contactField(model,bounds),m=field.mark
  assert.ok(Math.abs(bounds.width-.30)<1e-6)
  assert.ok(at(m,-.13,.098)>at(m,.13,.098)&&at(m,.13,.098)>0)
  assert.equal(at(m,-.13,.104),0)
  assert.ok(at(m,.13,.104)>0)
  checkReach(field,'fold')
  g.dispose();model.material.dispose()
})

test('a triangular sheet leaves the empty half of its bounds clear',()=>{
  const g=new BufferGeometry()
  g.setAttribute('position',new Float32BufferAttribute([0,0,0, 0,0,.2, .2,0,0],3))
  const model=new Mesh(g,new MeshBasicMaterial())
  const field=contactField(model,measure(model))
  assert.ok(at(field.mark,.04,.04)>0)
  assert.equal(at(field.mark,.15,.15),0)
  checkReach(field,'triangle')
  g.dispose();model.material.dispose()
})

test('a strip narrower than a texel still has continuous contact',()=>{
  const g=new BoxGeometry(.3,.002,.00005).translate(0,.001,0)
  const model=new Mesh(g,new MeshBasicMaterial())
  const field=contactField(model,measure(model))
  for (let i=-14;i<=14;i++) assert.ok(at(field.mark,i*.01,0)>0)
  checkReach(field,'thin strip')
  g.dispose();model.material.dispose()
})

test('only visible solid instances project, and the space between them stays clear',()=>{
  const group=new Group(),g=new BoxGeometry(.04,.002,.025),mat=new MeshBasicMaterial()
  const copies=new InstancedMesh(g,mat,3)
  for (let i=0;i<3;i++) copies.setMatrixAt(i,new Matrix4().makeTranslation(i*.08,.001,0))
  copies.count=2
  const clear=new Mesh(g,new MeshBasicMaterial({transparent:true,opacity:.2}))
  clear.position.set(.04,.001,0)
  const hidden=new Mesh(g,mat)
  hidden.position.set(.04,.001,0)
  hidden.visible=false
  group.add(copies,clear,hidden)
  group.position.set(.15,.31,-.13)
  const field=contactField(group,measure(group)),m=field.mark
  assert.ok(at(m,.15,-.13)>90&&at(m,.23,-.13)>90)
  assert.equal(at(m,.19,-.13),0)
  assert.equal(at(m,.31,-.13),0)
  checkReach(field,'instances')
  copies.dispose();mat.dispose();clear.material.dispose();g.dispose()
})

test('a glass base in contact casts a weaker mark than an opaque support',async()=>{
  for (const kind of ['preservingJar','bailJar']) {
    const model=await build(kind)
    try {
      const field=contactField(model.group,measure(model.group))
      const darkness=at(field.mark,0,0)
      assert.ok(darkness>=15&&darkness<=25,kind)
      checkReach(field,kind)
    } finally {model.dispose()}
  }
})

test('thin catalogue meshes stay within the same reach at each detail level',async()=>{
  for (const kind of ['letterSet','foldedNewspaper','openNewspaper','messagePad','chartSet','spectacles','boatswainsCall','sweepOar']) {
    for (const lod of ['near','mid','far']) {
      const model=await build(kind,lod)
      try {
        const bounds=measure(model.group),field=contactField(model.group,bounds),m=field.mark
        assert.deepEqual(padContact(model,bounds).pixels,m.pixels,kind)
        assert.ok(m.pixels.some(p=>p<210),kind+' needs contact at '+lod)
        assert.ok(m.pixels.every(p=>p>=153),kind+' is too dark')
        checkReach(field,kind+'/'+lod)
        if (kind==='spectacles') {
          assert.ok(m.pixels.filter(p=>p<255).length<m.pixels.length*.04)
          assert.equal(at(m,0,-.064),0)
          for (const s of [-1,1]) {
            assert.ok(at(m,s*.0322,.0045)>0,'rim')
            assert.ok(at(m,s*.0615,-.14)>0,'rear support')
          }
        }
        if (kind==='boatswainsCall') assert.equal(at(m,0,.055),0,'inside the loop')
      } finally {model.dispose()}
    }
  }
})

test('inactive, wall, suspended and mounted objects leave no mark',async()=>{
  assert.equal(grounded([]),false)
  assert.equal(grounded([{role:'ground',active:false},{role:'wall',active:true}]),false)
  const ao=occlusion()
  for (const kind of ['toolRack','dialClock','spectacles','wateringCan']) {
    const model=await build(kind),root=new Group(),c=ao.place(root,model,onFloor)
    try {
      if (kind==='wateringCan') model.setState({tilt:1})
      if (kind==='spectacles') for (const p of model.contacts) p.active=false
      assert.equal(grounded(model.contacts),false,kind)
      c.update(onFloor)
      assert.ok(root.children.every(o=>!o.visible),kind)
      assert.ok(padContact(model,measure(model.group)).pixels.every(v=>v===255))
      assert.equal(propMark([kind,0,.7,0,0,.2,.04,.2],model),undefined)
      if (kind==='spectacles') {
        model.setState({fold:0})
        for (const mode of ['hung','mounted']) {
          c.update({mode})
          assert.ok(root.children.every(o=>!o.visible),mode)
        }
      }
    } finally {c.dispose();model.dispose()}
  }
  ao.dispose()
})

function budget(root,name) {
  let draws=0,triangles=0
  root.traverseVisible(m=>{
    if (!m.isMesh||!m.material.visible||name&&m.name!==name) return
    const g=m.geometry
    draws+=Array.isArray(m.material)?g.groups.length:1
    triangles+=Math.min(g.index?.count??g.attributes.position.count,g.drawRange.count)*m.count/3
  })
  return {draws,triangles}
}

test('one studio draw and two triangles replace all the small stamps, with stable storage through motion',async()=>{
  const ao=occlusion()
  for (const kind of ['letterSet','spectacles','foldingRule','chartSet','boatswainsCall']) {
    const model=await build(kind),root=new Group(),c=ao.place(root,model,onFloor)
    try {
      c.update(onFloor)
      assert.deepEqual(budget(root),{draws:1,triangles:2},kind)
      const plane=root.children[0],map=plane.material.map,bytes=map.image.data,v=map.version
      assert.equal(plane.name,'contact')
      assert.equal(map.generateMipmaps,false)
      for (let i=0;i<20;i++) c.update(onFloor)
      assert.equal(map.version,v,'idle update')
      const before=bytes.slice(),span=plane.scale.x
      if (kind==='spectacles') model.setState({fold:1})
      if (kind==='foldingRule') model.setState({open:1})
      c.update(onFloor)
      assert.equal(plane.material.map,map)
      assert.equal(map.image.data,bytes)
      if (kind==='spectacles') assert.notDeepEqual(before,bytes)
      if (kind==='foldingRule') {
        const now=measure(model.group)
        assert.ok(plane.scale.x>span&&Math.abs(plane.scale.x-now.width*1.1)<1e-6)
        assert.ok(Math.abs(plane.position.x-now.base.x)<1e-6)
      }
      const version=map.version
      c.update(onFloor)
      assert.equal(map.version,version)
    } finally {c.dispose();model.dispose()}
  }
  ao.dispose()
})

test('tall objects keep the previous pad and studio stamps',async()=>{
  const ao=occlusion(),model=await build('wheelbarrow'),bounds=measure(model.group)
  const root=new Group(),c=ao.place(root,model,onFloor)
  try {
    const pad=padContact(model,bounds),previous=broadContact(model.group,bounds)
    assert.equal(pad.size,previous.size)
    assert.deepEqual(pad,previous)
    c.update(onFloor)
    const draws=1+model.contacts.filter(p=>p.active).length
    assert.deepEqual(budget(root),{draws,triangles:draws*2})
    assert.equal(root.children[0].material.opacity,.46)
  } finally {c.dispose();ao.dispose();model.dispose()}
})

test('studio stamps and outlines stay below paper in either WebGPU draw order',async()=>{
  const plan=planObject('letterSet',{seed:173309068})
  const ao=occlusion(),model=await loadObject(plan,{materials:bank,lod:'near'})
  const legacy=new Group(),current=new Group()
  const old=ao.stamps(legacy,model,onFloor),next=ao.place(current,model,onFloor)
  try {
    old.update(onFloor)
    next.update(onFloor)
    assert.ok(legacy.children.some(m=>m.visible)&&current.children.some(m=>m.visible))
    assert.ok(model.stats.triangles<=6270&&model.stats.drawCalls<=4)
    const sheet=model.parts.find(p=>p.id==='sheet')
    const back=model.parts.find(p=>p.id==='sheet.back')
    const p=model.group.getObjectByName('fixed/paper').geometry.attributes.position
    // Both materials can use the same WebGPU pipeline. Its depth bias
    // must not depend on which mark was rendered first.
    for (const plane of [...legacy.children,...current.children]) {
      assert.equal(plane.material.polygonOffset,false)
      assert.ok(plane.position.y>0&&plane.position.y<back.min[1]+next.clearance)
    }
    const index=model.group.getObjectByName('fixed/paper').geometry.index.array
    assert.ok(sheet.count>0)
    assert.equal(sheet.count,back.count)
    for (let i=0;i<sheet.count;i+=3) {
      for (let j=0;j<3;j++) {
        const a=index[sheet.first+i+j],b=index[back.first+i+(3-j)%3]
        assert.equal(p.getX(a),p.getX(b))
        assert.equal(p.getZ(a),p.getZ(b))
        const gap=p.getY(a)-p.getY(b)
        assert.ok(gap>=.0001&&gap<=.0002)
      }
    }
  } finally {old.dispose();next.dispose();ao.dispose();model.dispose()}
})

test('WebGL and WebGPU material paths retain the studio map and the pad UV channel',async()=>{
  const model=await build('openNewspaper'),root=new Group(),ao=occlusion()
  const c=ao.place(root,model,onFloor),quad=root.children[0]
  const pad=new Mesh(new PlaneGeometry(1,1).rotateX(-Math.PI/2),new MeshStandardMaterial())
  const mark=padContact(model,measure(model.group)),map=layContact(pad,mark,mark.area)
  const gl=WebGLPrograms({getRenderTarget:()=>null,state:{buffers:{depth:{getReversed:()=>false}}},
    shadowMap:{enabled:false}},{get:()=>null},{has:()=>false},{precision:'highp'},{},{})
  const lights={directional:[],point:[],spot:[],spotLightMap:[],rectArea:[],hemi:[],
    directionalShadowMap:[],spotShadowMap:[],pointShadowMap:[]}
  const library=new StandardNodeLibrary(),scene=new Scene()
  try {
    for (const [mesh,slot,channel] of [[quad,'map','uv'],[pad,'aoMap','uv1']]) {
      const params=gl.getParameters(mesh.material,lights,[],scene,mesh,[])
      assert.equal(params[slot+'Uv'],channel)
      const node=library.fromMaterial(mesh.material)
      assert.ok(node?.isNodeMaterial)
      assert.equal(node[slot],mesh.material[slot])
      assert.ok(node[slot].isDataTexture)
      assert.ok(mesh.geometry.hasAttribute(channel))
      node.dispose()
    }
    assert.equal(map.channel,1)
    assert.equal(map.generateMipmaps,false)
    assert.equal(pad.geometry.index.count,6)
    assert.ok(c.clearance<=.00008&&measure(model.group).base.y+c.clearance>quad.position.y)
  } finally {map.dispose();pad.geometry.dispose();pad.material.dispose();c.dispose();ao.dispose();model.dispose()}
})

test('packed hall marks fit one draw and at most 216 triangles including the floor',async()=>{
  const {raw}=await hallStock()
  const batches=unpack(raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.length))
  const set=await buildHall({textureSize:0,load:()=>batches})
  try {
    const mesh=set.scene.getObjectByName('contact')
    const total=budget(set.scene,'contact')
    assert.equal(total.draws,1)
    assert.ok(total.triangles<=216)
    assert.equal(mesh.material.map.generateMipmaps,false)
    const {data,width}=mesh.material.map.image
    const uv=mesh.geometry.attributes.uv
    for (const kind of ['letterSet','spectacles','foldedNewspaper']) {
      const [,x,,z]=props.find(row=>row[0]===kind)
      const j=batches.marks.findIndex(m=>m.pixels&&Math.hypot(m.x-x,m.z-z)<.05)
      assert.ok(j>=0,kind)
      const {pixels,size}=batches.marks[j]
      const u=Math.round(uv.getX(j*4)*width),v=Math.round(uv.getY(j*4)*mesh.material.map.image.height)
      for (let k=0;k<pixels.length;k+=31) {
        const a=data[((v+Math.floor(k/size))*width+u+k%size)*4+3]
        assert.ok(Math.abs(.56*a-(255-pixels[k]))<.51,kind)
      }
    }
    const original=mesh.geometry.index.array.slice()
    const writer=set.actors.get('typewriter')
    writer.show(false)
    assert.notDeepEqual(mesh.geometry.index.array,original)
    writer.show(true)
    assert.deepEqual(mesh.geometry.index.array,original)
  } finally {set.dispose()}
})
