import assert from 'node:assert/strict'
import { parseArgs } from 'node:util'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { Vector3 } from 'three'
import { exportScene, lensFor, sunlight } from './core/index.mjs'
import { checkArchive } from './core/check.mjs'
import { film, shot, views } from './camera.mjs'
import { verify } from './check.mjs'
import { room } from './hall.mjs'
import { dress } from './layout.mjs'
import { createStage } from './stage.mjs'

const output = fileURLToPath(new URL('../../test-results/cycles/', import.meta.url))
const names = [...Object.keys(views),'film','all']

export function options(argv) {
  const { positionals, values } = parseArgs({args:argv,allowPositionals:true,options:{time:{type:'string'}}})
  const [view] = positionals
  if (positionals.length!==1 || !names.includes(view)) throw Error('Choose a view: '+names.join(', '))
  const time = values.time===undefined ? undefined : Number(values.time)
  if (time!==undefined && (!values.time.trim() || !Number.isFinite(time) || time<0 || time>film.duration))
    throw Error('Expected --time in seconds from 0 to 30')
  if (view==='all' && time!==undefined) throw Error('Choose a single view for --time')
  return {view, time:view==='film' ? time ?? 0 : time}
}

function surface(mesh) {
  const {material:m, userData:{slot}} = mesh
  if (!slot) return m.userData
  if (slot==='window') return {kind:'pane'}
  if (slot==='glass') return {kind:'bottleGlass'}
  if (slot==='water') return {kind:'liquid'}
  if (slot==='cloth') return {kind:'cloth',translucency:.085}
  if (slot==='glow') return {kind:'practical'}
  return {kind:'standard'}
}

function daylight(stage) {
  const desk = stage.stock.get('deskLamp')
  const bulb = desk.model.anchors.find(a=>a.id==='light')
  // Just below the two opal bulbs, clear of the solid central stem.
  const position = new Vector3(...bulb.position).add(new Vector3(0,-.055,-.035))
    .applyMatrix4(desk.copies[0].matrix)
  return sunlight([-1,.397,-.213],{
    color:[1,.756,.48], energy:10.4, angularDiameter:.042, clouds:.16,
    turbidity:2.9, clear:.235, skyStrength:.96,
    interior:{
      min:[room.west,0,room.back], max:[room.east,room.high,room.front],
      scatter:.009, anisotropy:.31, desk:position.toArray()
    }
  })
}

function picture(view,time) {
  const {camera,framing} = shot(view,time)
  const file = time!==undefined ? view+'-'+time+'.png'
    : view==='share' ? 'share.jpg' : view==='overview' ? 'overview.webp' : 'gallery-'+view+'.webp'
  return {view,file,lens:{...lensFor(camera,framing),sensorHeight:camera.getFilmHeight()}}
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

export function exportView({view,time}) {
  const directory = join(output,view)
  const shots = (view==='all' ? Object.keys(views) : [view]).map(name=>picture(name,time))
  const stage = createStage()
  try {
    dress(stage)
    stage.assemble()
    verify(stage,time)
    exportScene(directory,{
      root:stage.root, view:shots[0].view, lens:shots[0].lens,
      batch:view==='all' ? shots : undefined, time:time ?? film.duration,
      material:surface, light:daylight(stage), grade:{exposure:1.04,kelvin:6150,haze:0},
      weather:{rain:0,moss:0}, inventory:stage.props.map(({id,kind,surface})=>({id,kind,support:surface.id}))
    })
  } finally { stage.dispose() }

  // Read back every compressed block, texture and instance transform.
  const scene=checkArchive(directory)
  assert.deepEqual(scene.lens,shots[0].lens)
  if (view==='all') assert.deepEqual(scene.batch,shots)
  assert.equal(scene.time,time ?? film.duration)
  assert.equal(scene.materials.pane.kind,'pane')
  assert.equal(scene.materials['alltag.window'].kind,'pane')
  assert.equal(scene.materials['alltag.glass'].kind,'bottleGlass')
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
