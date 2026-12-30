import test from 'node:test'
import assert from 'node:assert/strict'
import { runInNewContext } from 'node:vm'
import * as T from 'three'
import { layout, dimensions, probeSites } from '../demo/hall/charts.js'
import { buildRoom } from '../demo/hall/room.js'
import { floorContact } from '../demo/hall/contact.js'
import { lightFinish } from '../demo/hall/light.js'
import { assignLight, decodeLight } from '../demo/hall/indirect.js'
import { prime } from '../demo/hall/warm.js'
import { measureProp, neighbours } from '../tools/hall-irradiance.mjs'
import { installTiming, timingReport } from '../tools/hall-timing.mjs'

test('the room light charts are disjoint, padded, and preserve the primary wood grain UVs',()=>{
  const [w,h]=dimensions.shell
  const pixels=new Uint8Array(w*h)
  for (const {x,y,w:dx,h:dy} of layout().flat()) {
    assert.ok(x>=1&&y>=1&&x+dx<w&&y+dy<h)
    for (let j=y-1;j<=y+dy;j++) {
      const row=pixels.subarray(j*w+x-1,j*w+x+dx+1)
      if (row.includes(1)) assert.fail('Overlapping light charts')
      row.fill(1)
    }
  }
  const scene=new T.Scene(),shell=buildRoom(scene,true)
  const {geometry,material}=scene.getObjectByName('room/boards')
  const {uv,bounceUv}=geometry.attributes
  assert.ok(uv.array.some(v=>Math.abs(v)>4))
  assert.ok(bounceUv.array.every(v=>v>=0&&v<=1))
  assert.ok(material.color.r>material.color.g&&material.color.g>material.color.b)
  assert.ok(scene.getObjectByName('room/pane').material.map.image.data[0]<230)
  for (const floor of scene.children) floor.geometry.dispose()
  shell.dispose()
})

test('the ground contact texture has a dark foot, a soft penumbra and an open aisle',()=>{
  const scene=new T.Scene(),foot=new T.Mesh(new T.BoxGeometry(.4,1,.4))
  foot.geometry.translate(.2,.5,0)
  foot.castShadow=true
  scene.add(foot)
  const {pixels,size}=floorContact(scene,256)
  const centre=(size+1)*size/2
  assert.ok(pixels[centre]<60)
  assert.ok(pixels[centre+3]>pixels[centre]&&pixels[centre+3]<255)
  assert.equal(pixels[centre+20],255)
  foot.geometry.dispose();foot.material.dispose()
})

test('packed probe deltas restart on every row and stale, incomplete and reordered returns fail',()=>{
  const sites=Object.keys(probeSites)
  const packet=names=>Buffer.concat([Buffer.from(JSON.stringify({
    version:1,stamp:'demo',part:'probes',size:[6,sites.length],sites:names
  })+'\n'),Buffer.alloc(sites.length*18,23)])
  const {pixels}=decodeLight(packet(sites),'probes','demo')
  assert.deepEqual([pixels[0],pixels[3],pixels[15],pixels[18]],[23,46,138,23])
  assert.throws(()=>decodeLight(packet(sites),'probes','previous'),/version/)
  assert.throws(()=>decodeLight(packet(sites).subarray(0,-1),'probes','demo'),/dimensions/)
  assert.throws(()=>decodeLight(packet(sites.slice().reverse()),'probes','demo'),/order/)
})

test('all shader paths keep the live sun separate from the indirect field',()=>{
  for (const light of [undefined,{mode:'props'},{mode:'legacy'},{mode:'sheets'},{mode:'surface'},{mode:'probe'}]) {
    const m=new T.MeshStandardMaterial()
    lightFinish(m,light)
    const shader={...T.ShaderLib.standard,uniforms:{}}
    m.onBeforeCompile(shader)
    assert.match(shader.fragmentShader,/directLight\.color \*= windowLight/)
    assert.equal(shader.fragmentShader.match(/iblIrradiance = PI/g).length,1)
    assert.equal(shader.vertexShader.includes('attribute vec2 bounceUv'),['props','surface','sheets','legacy'].includes(light?.mode))
    assert.equal('hallProbe' in shader.uniforms,light?.mode==='probe')
    assert.equal(shader.vertexShader.includes('attribute vec2 rearUv'),light?.mode==='sheets')
    assert.equal(shader.fragmentShader.includes('gl_FrontFacing ? vBounce : vRear'),light?.mode==='sheets')
    m.dispose()
  }
})

test('warmup visits hidden meshes, initializes each texture once and waits for compilation',async()=>{
  const scene=new T.Scene(),texture=new T.Texture(),uploads=[]
  const ink=new T.Mesh(new T.BufferGeometry(),new T.MeshStandardMaterial({map:texture,bumpMap:texture}))
  ink.visible=false
  scene.add(ink)
  let release,done=false
  const renderer={
    compileAsync(s) {assert.equal(s,scene);return new Promise(ok=>{release=ok})},
    initTexture(t) {uploads.push(t)}
  }
  const ready=prime(renderer,scene,{}).then(()=>{done=true})
  assert.deepEqual(uploads,[texture])
  assert.equal(done,false)
  release()
  await ready
  assert.ok(done)
  texture.dispose();ink.material.dispose();ink.geometry.dispose()
})

test('paper gets independent front and rear charts and legacy data stays readable',()=>{
  const key='bench/paper',ranges={[key]:[0,3]}
  const packet=rear=>Buffer.concat([Buffer.from(JSON.stringify({
    version:1,stamp:'demo',part:'props',size:[1024,1],ranges,rear
  })+'\n'),Buffer.alloc(1024*3)])
  const decode=rear=>decodeLight(packet(rear),'props','demo')
  assert.throws(()=>decode({[key]:[2,3]}),/reverse/)
  assert.throws(()=>decode({'other/paper':[3,3]}),/reverse/)
  for (const [rear,mode] of [[undefined,'legacy'],[{[key]:[3,3]},'sheets']]) {
    const scene=new T.Scene(),g=new T.BufferGeometry()
    g.setAttribute('position',new T.BufferAttribute(new Float32Array(9),3))
    const sheet=new T.Mesh(g,new T.MeshStandardMaterial({side:T.DoubleSide}))
    sheet.name=key
    scene.add(sheet)
    const light=assignLight(scene,{props:decode(rear)})
    assert.equal(light.forMesh(sheet).mode,mode)
    assert.equal(g.attributes.bounceUv.getX(1),1.5/1024)
    if (rear) assert.equal(g.attributes.rearUv.getX(1),4.5/1024)
    else assert.equal(g.attributes.rearUv,undefined)
    light.dispose();g.dispose();sheet.material.dispose()
  }
})

test('the irradiance audit weights true surface area and flags an isolated dark prop',()=>{
  const batch='aisle/paper',mesh={position:[0,0,0, 3,0,0, 0,1,0, 0,0,0, 1,0,0, 0,1,0],index:[0,1,2,3,4,5]}
  const piece={batch,first:0,length:6,start:0,count:6}
  const map={pixels:new Uint8Array(36),ranges:{[batch]:[0,6]}}
  map.pixels.fill(255,9,18)
  const front=measureProp(mesh,piece,map)
  assert.equal(front.area,2)
  assert.equal(front.dark,1.5)
  assert.ok(Math.abs(front.flux/front.area-.75)<1e-6)
  map.rear={[batch]:[6,6]}
  map.pixels.fill(255,18,27)
  const two=measureProp(mesh,piece,map)
  assert.ok(Math.abs(two.flux/two.area-3)<1e-6)
  const rows=neighbours(Array.from({length:10},(_,id)=>({
    id,source:'props',finishes:{},mean:id===0?.01:id===9?2:.1,at:[id,0,0]
  })))
  assert.deepEqual(rows[0].neighbours,[1,2,3,4,5,6,7,8])
  assert.deepEqual(rows[0].outliers,['dark'])
  assert.deepEqual(rows[9].outliers,['bright'])
})

test('a late callback is distinct from CPU, upload, shader, shadow and GPU time',async()=>{
  let t=0,ready=false,deleted=0
  const gl={
    getExtension:()=>({TIME_ELAPSED_EXT:1,GPU_DISJOINT_EXT:2}),getParameter:()=>false,
    QUERY_RESULT_AVAILABLE:3,QUERY_RESULT:4,createQuery:()=>({}),beginQuery(){},endQuery(){},
    getQueryParameter(q,k){return k===3?ready:3000000},deleteQuery(){deleted++},
    texImage2D(){t+=2},linkProgram(){t++}
  }
  const renderer={getContext:()=>gl,shadowMap:{needsUpdate:true,render(){t++}},info:{programs:[]}}
  const env={window:{},AbortController,performance:{now:()=>t},addEventListener(){},
    PerformanceObserver:class {static supportedEntryTypes=[];disconnect(){}},
    requestAnimationFrame(fn){ready=true;fn()}}
  runInNewContext('('+installTiming.toString()+')()',env)
  const original=gl.texImage2D
  const recorder=env.window.traceHall(renderer)
  recorder.phase('first/open')
  t=11
  const first=recorder.begin({start:10,raf:10,interval:0},'pocketWatch')
  renderer.shadowMap.render()
  t+=3
  first()
  t=528
  const next=recorder.begin({start:526,raf:525,interval:515},'pocketWatch')
  gl.linkProgram()
  renderer.info.programs.push({})
  gl.texImage2D()
  t+=2
  next()
  assert.deepEqual(Array.from(await recorder.gpuTimes('first/open')),[3,3])
  const trace=recorder.finish()
  assert.equal(deleted,2)
  assert.equal(gl.texImage2D,original)
  trace.inputs.push({phase:'first/open',type:'pointerup',start:8})
  const report=timingReport(trace)
  assert.equal(report.gaps[0].waitMs,511)
  assert.equal(report.gaps[0].previous.gpuMs,3)
  const phase=report.phases['first/open']
  assert.equal(phase.max.renderMs,5)
  assert.equal(phase.max.shadowMs,1)
  assert.equal(phase.max.textureMs,2)
  assert.equal(phase.max.programMs,1)
  assert.equal(phase.newPrograms,1)
  assert.equal(report.inputs[0].submittedMs,7)
})
