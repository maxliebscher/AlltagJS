import assert from 'node:assert/strict'
import { parseArgs } from 'node:util'
import { copyFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join, resolve } from 'node:path'
import { MeshStandardMaterial, Vector3 } from 'three'
import { exportScene, sunlight } from './core/index.mjs'
import { checkArchive } from './core/check.mjs'
import { film, frameCount, views } from './camera.mjs'
import { bakeFilm, checkFilmArchive, lensAt } from './motion.mjs'
import { verify } from './check.mjs'
import { openings, room } from './hall.mjs'
import { dress } from './layout.mjs'
import { createStage } from './stage.mjs'

const output = fileURLToPath(new URL('../../test-results/cycles/', import.meta.url))
const names = [...Object.keys(views),'film','all']

export function options(argv, render=false) {
  const flags={time:{type:'string'},range:{type:'string'},samples:{type:'string'}}
  if (render) flags.output={type:'string'}
  const {positionals,values} = parseArgs({args:argv,allowPositionals:true,options:flags})
  const [view,end] = positionals
  const sequence=values.range!==undefined
  if (!names.includes(view)) throw Error('Choose a view: '+names.join(', '))
  if (positionals.length!==(sequence ? 2 : 1)) throw Error('Use one view and two frame numbers for --range')
  if (sequence && (view!=='film' || values.time!==undefined))
    throw Error('Use film --range FIRST LAST without --time')
  const range=sequence ? [values.range,end].map(Number) : undefined
  if (sequence && (![values.range,end].every(n=>/^\d+$/.test(n)) || range[0]>range[1] || range[1]>=frameCount))
    throw Error('Expected an inclusive range from 0 to '+(frameCount-1))
  const samples=values.samples===undefined ? undefined : Number(values.samples)
  if (samples!==undefined && (!Number.isSafeInteger(samples) || samples<1))
    throw Error('Expected a positive integer for --samples')
  if (!render && samples!==undefined && !sequence) throw Error('Use --samples with --range when exporting')
  if (values.output!==undefined && (!sequence || !values.output.trim()))
    throw Error('--output needs a frame directory and --range')
  const time = values.time===undefined ? undefined : Number(values.time)
  if (time!==undefined && (!values.time.trim() || !Number.isFinite(time) || time<0 || time>film.duration))
    throw Error('Expected --time in seconds from 0 to 30')
  if (view==='all' && time!==undefined) throw Error('Choose a single view for --time')
  return {view,time,range,samples,frames:sequence ? resolve(values.output ?? join(output,'trailer-frames')) : undefined}
}

function surface(mesh) {
  const {material:m, userData:{slot}} = mesh
  if (!slot || m.userData.kind) return m.userData
  if (slot==='window') return {kind:'pane'}
  if (slot==='glass') return {kind:'bottleGlass'}
  if (slot==='water') return {kind:'liquid'}
  if (slot==='cloth') return {kind:'cloth',translucency:.085}
  if (slot==='glow') return {kind:'practical'}
  return {kind:'standard'}
}

// The desk lamp shares paint with its foot and enamel with its lining.
// Split only these draw groups, keeping the library's geometry and rigs.
function lightLamp(stage,finishes) {
  const {model}=stage.stock.get('deskLamp')
  const {height,width}=model.plan.measures
  for (const [prefix,kind] of [['shade','greenGlass'],['bulb.','practical']]) {
    const parts = model.parts.filter(p=>prefix==='shade' ? p.id==='shade' : p.id.startsWith(prefix))
    const {rig,slot,first} = parts[0]
    const mesh=model.group.children.find(m=>m.userData.rig===rig && m.userData.slot===slot)
    const g=mesh.geometry
    let end=first
    for (const p of parts) {
      assert.ok(p.first===end && p.slot===slot && p.rig===rig)
      end+=p.count
    }
    const mat=new MeshStandardMaterial({name:'desk.'+kind})
    mat.userData={kind,height,width}
    finishes.push(mat)
    mesh.material=[mesh.material,mat]
    g.clearGroups()
    if (first) g.addGroup(0,first,0)
    g.addGroup(first,end-first,1)
    if (end<g.index.count) g.addGroup(end,g.index.count-end,0)
  }
}

export function daylight(stage) {
  const desk = stage.stock.get('deskLamp')
  // Place the practicals below the two opal bulbs, clear of the stem.
  const bulbs=desk.model.parts.filter(p=>p.id.startsWith('bulb.')).map(p=>
    new Vector3((p.min[0]+p.max[0])/2,p.min[1]-.016,(p.min[2]+p.max[2])/2)
      .applyMatrix4(desk.copies[0].matrix).toArray())
  assert.equal(bulbs.length,2)
  const lamp=stage.stock.get('handLantern')
  const wick=lamp.model.parts.find(p=>p.id==='wick.char')
  const lantern=new Vector3(0,wick.max[1]+.017,0).applyMatrix4(lamp.copies[0].matrix).toArray()
  return sunlight([-1,.397,-.213],{
    color:[1,.846,.665], energy:10.8, angularDiameter:.054, clouds:.16,
    turbidity:2.65, clear:.355, skyStrength:1.28,
    interior:{
      min:[room.west,0,room.back], max:[room.east,room.high,room.front],
      scatter:.0011, anisotropy:.31, openings, skyColor:[.9,.95,1], bulbs, lantern
    }
  })
}

function picture(view,time) {
  const file = time!==undefined ? view+'-'+time+'.png'
    : view==='share' ? 'share.jpg' : view==='overview' ? 'overview.webp' : 'gallery-'+view+'.webp'
  return {view,file,lens:lensAt(view,time)}
}

// Allowance, not a measurement. Include vertex streams, split corners,
// acceleration structures, render/denoise buffers and driver headroom.
export function budget({counts:c,lens,materials}) {
  const textures = new Map()
  for (const m of Object.values(materials)) for (const key of ['map','normalMap','roughnessMap','alphaMap']) {
    const t=m[key]
    if (t) textures.set(t.file,t.width*t.height*16)
  }
  const bytes = 2*1024**3 + c.vertices*160 + c.placedTriangles*256 + c.instances*2048 +
    lens.size[0]*lens.size[1]*240 + [...textures.values()].reduce((sum,n)=>sum+n,0)
  return bytes/1024**3
}

export function exportView({view,time,range,samples}) {
  const animate=(view==='film' || view==='all') && time===undefined
  // Keep the portable sequence intact when checking an individual shot.
  const directory = join(output,view==='film' && !animate ? 'film-frame' : view)
  if (view==='film') time ??= 0
  const shots = (view==='all' ? Object.keys(views) : [view]).map(name=>picture(name,time))
  const stage = createStage(), finishes=[]
  try {
    dress(stage)
    stage.assemble()
    verify(stage,time)
    const animation=animate ? bakeFilm(stage,time ?? film.duration,finishes) : undefined
    if (range) animation.request={range,samples}
    lightLamp(stage,finishes)
    exportScene(directory,{
      root:stage.root, view:shots[0].view, lens:shots[0].lens, animation,
      batch:view==='all' ? shots : undefined, time:time ?? film.duration,
      material:surface, light:daylight(stage), grade:{exposure:.86,kelvin:5450,haze:0},
      weather:{rain:0,moss:0}, inventory:stage.props.map(({id,kind,surface})=>({id,kind,support:surface.id}))
    })
  } finally {
    for (const m of finishes) m.dispose()
    stage.dispose()
  }

  // Read back every compressed block, texture and instance transform.
  const scene=checkArchive(directory)
  assert.deepEqual(scene.lens,shots[0].lens)
  if (view==='all') assert.deepEqual(scene.batch,shots)
  if (animate) {
    checkFilmArchive(scene)
    for (const name of ['film.json','film-sounds.json'])
      copyFileSync(new URL(name,import.meta.url),join(directory,name))
  }
  assert.equal(scene.time,time ?? film.duration)
  assert.equal(scene.materials.pane.kind,'pane')
  assert.equal(scene.materials['alltag.window'].kind,'pane')
  assert.equal(scene.materials['alltag.glass'].kind,'bottleGlass')
  assert.equal(scene.materials['desk.greenGlass'].kind,'greenGlass')
  for (const {kind} of scene.inventory)
    if (!scene.counts.parts[kind]) throw Error('No exported triangles for '+kind)
  const allowance=budget(scene)
  console.log(scene.counts.triangles+' unique triangles, '+scene.counts.instances+' mesh instances, '+
    allowance.toFixed(2)+' GiB planning estimate.')
  if (allowance>=12) throw Error('Over the 12 GiB planning limit')
  console.log('Checked archive: '+directory)
  return {directory, file:join(output,'pictures',shots[0].file)}
}

if (import.meta.main) exportView(options(process.argv.slice(2)))
