import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { layout, dimensions, probeSites } from '../demo/hall/charts.js'
import { buildRoom } from '../demo/hall/room.js'
import { floorContact } from '../demo/hall/contact.js'
import { lightFinish } from '../demo/hall/light.js'
import { decodeLight } from '../demo/hall/indirect.js'
import { prime } from '../demo/hall/warm.js'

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

test('all four shader paths keep the live sun separate from the indirect field',()=>{
  for (const light of [undefined,{mode:'props'},{mode:'surface'},{mode:'probe'}]) {
    const m=new T.MeshStandardMaterial()
    lightFinish(m,light)
    const shader={...T.ShaderLib.standard,uniforms:{}}
    m.onBeforeCompile(shader)
    assert.match(shader.fragmentShader,/directLight\.color \*= windowLight/)
    assert.equal(shader.fragmentShader.match(/iblIrradiance = PI/g).length,1)
    assert.equal(shader.vertexShader.includes('attribute vec2 bounceUv'),['props','surface'].includes(light?.mode))
    assert.equal('hallProbe' in shader.uniforms,light?.mode==='probe')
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
