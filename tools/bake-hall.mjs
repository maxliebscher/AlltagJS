// Prepare the same quantized, merged meshes as Pages. No GL or Blender here.
import assert from 'node:assert/strict'
import { copyFile, mkdir, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { BoxGeometry, BufferAttribute, DoubleSide, Mesh, MeshStandardMaterial, Scene } from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { createMaterials } from '../src/materials.js'
import { buildRoom } from '../demo/hall/room.js'
import { daylight, sunDirection, sunColour, sunPower } from '../demo/hall/light.js'
import { dimensions, parts, probeSites, propWidth, probeTile } from '../demo/hall/charts.js'
import { unpack, furnish } from '../demo/hall/load.js'
import { exportScene, sunlight } from './cycles/core/index.mjs'
import { triangles } from './cycles/core/geometry.mjs'
import { hallStock } from './pack-hall.mjs'

const propsOnly=process.argv.includes('--props')
const destination='test-results/hall-bake'+(propsOnly?'-props':'')
const folder=new URL('../'+destination+'/',import.meta.url)
const scene=new Scene()
const {raw,stamp}=await hallStock()
const stock=unpack(raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.byteLength))
const lights=daylight(scene,1)
const materials=createMaterials({size:0})
const shell=buildRoom(scene,true)
furnish(scene,stock,materials,lights.glass)
let vertices=0
const ranges={},rear={},pieces={shell:[],props:[],floor:[]}
for (const mesh of scene.children) {
  if (!mesh.isMesh) continue
  const g=mesh.geometry,mat=mesh.material
  if (mesh.name==='room/pane'||mat.transparent) {mesh.visible=false;continue}
  const room=mesh.name.startsWith('room/')
  const part=room?(mesh.name==='room/boards'?'floor':'shell'):'props'
  pieces[part].push(g)
  const colour=g.attributes.color
  const pigment=new Float32Array(3*colour.count)
  const gain=(mat.map ? .738 : 1)*(1-.55*mat.metalness)
  const base=mat.color.toArray()
  for (let i=0;i<colour.count;i++) for (let k=0;k<3;k++) {
    pigment[3*i+k]=base[k]*gain*(mat.vertexColors?colour.getComponent(i,k):1)
  }
  g.setAttribute('color',new BufferAttribute(pigment,3))
  if (room) {
    // The diffuse proxy uses the mean reflectance of each wood/brick map.
    // The export's only UV layer is therefore free to carry the charts.
    g.setAttribute('uv',g.attributes.bounceUv)
    g.deleteAttribute('bounceUv')
    if (mesh.name==='room/boards') g.setDrawRange(12,6) // only the walking surface
  } else {
    ranges[mesh.name]=[vertices,g.attributes.position.count]
    if (mat.side===DoubleSide) rear[mesh.name]=[0,g.attributes.position.count]
    vertices+=g.attributes.position.count
  }
}

// A single active target per invocation avoids clearing a shared atlas
// between material passes. Merging preserves original packed vertex order.
const receivers=new Scene(),omitted=[]
for (const [part,geometries] of Object.entries(pieces)) {
  const g=geometries.length===1?geometries[0]:mergeGeometries(geometries)
  if (part==='props') {
    // The film writer culls coincident faces, including reverse windings.
    // Keep their original corner addresses for sampling, never for shadows.
    const all=g.index.array,kept=triangles(g,g.attributes.position.array,{duplicates:0,degenerate:0})
    const used=new Uint8Array(vertices)
    for (const i of kept) used[i]=1
    for (let i=0;i<all.length;i+=3) {
      if (!used[all[i]]||!used[all[i+1]]||!used[all[i+2]]) omitted.push([all[i],all[i+1],all[i+2]])
    }
  }
  const mesh=new Mesh(g,new MeshStandardMaterial({vertexColors:true}))
  mesh.name=part
  receivers.add(mesh)
}

// Six outward-looking diffuse patches per probe. These tiny boxes are
// present only for the probes job. Row zero is at the bottom in both APIs.
const patches=[],sites=Object.entries(probeSites)
for (const [row,[,p]] of sites.entries()) {
  const box=new BoxGeometry(.016,.016,.016).translate(...p)
  const uv=box.attributes.uv
  for (let k=0;k<uv.count;k++) {
    const column=Math.floor(k/4)
    uv.setXY(k,(column+.125+.75*uv.getX(k))/6,(row+.125+.75*uv.getY(k))/sites.length)
  }
  patches.push(box)
}
const probeMesh=new Mesh(mergeGeometries(patches),new MeshStandardMaterial())
probeMesh.name='probes'
receivers.add(probeMesh)
// Append a distinct reverse hemisphere only for double-sided batches. The
// original front offsets remain identical to stock.bin, including instances.
let samples=vertices
for (const range of Object.values(rear)) {range[0]=samples;samples+=range[1]}
const sizes={...dimensions,props:[propWidth,Math.ceil(samples/propWidth)],probes:[6*probeTile,sites.length*probeTile]}
const bake={stamp,sizes,ranges,rear,omitted,sites:sites.map(([name])=>name),probeTile}
const saved=exportScene(fileURLToPath(folder),{
  root:receivers,view:'indirect',lens:{},bake,
  light:sunlight(sunDirection,{energy:sunPower,color:sunColour,angularDiameter:.042,sky:[.96,1.12,1.41]})
})
const fixed=saved.meshes.find(m=>m.part==='props')
assert.equal(saved.geometries[fixed.geometry].position.count,vertices)
await mkdir(new URL('output/',folder),{recursive:true})
await copyFile(new URL('./cycles/bake.py',import.meta.url),new URL('bake.py',folder))
const commands=(propsOnly?['props']:parts).map(part=>'blender --background --factory-startup --python-exit-code 1 --python bake.py -- '+part)
await writeFile(new URL('README.txt',folder),[
  'AlltagJS prop hall · Blender 5.2 · '+stamp,
  'Copy this entire folder. Run each line once from this directory.',
  'Each job loads its own copy of the same hall and uses the GPU.',
  '',...commands,'',
  propsOnly?'Return output/props.bin to '+destination+'/output/. Keep the existing floor, shell and probes.':
    'Return the four .bin files in output/. No other files need to come back.',
  'The prop lighting is a vertex atlas. The room and floor use UV charts.',
  'The sun and the two desk lights remain live. No camera grade is baked.'
].join('\n')+'\n')
console.log(destination+' · '+saved.counts.triangles+' triangles · '+samples+' prop samples · '+stamp)
console.log(commands.join('\n'))
shell.dispose();materials.dispose();lights.dispose()
