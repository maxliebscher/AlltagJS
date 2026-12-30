import { Box3, Group, InstancedMesh, Matrix4, Vector3 } from 'three'
import { kinds, planObject } from 'alltagjs/plan'
import { createMaterials } from 'alltagjs/materials'
import * as garden from 'alltagjs/garden'
import * as market from 'alltagjs/market'
import * as street from 'alltagjs/street'
import { actions, controlAt, film } from './camera.mjs'

const families = { garden, market, street }
const paint = ['pine','oxblood','sea','butter','sage','ivory','ink']
const colours = {
  wheelbarrow:'#15895a', wateringCan:'#4897ad', crate:'oxblood', handcart:'sea', bucket:'ivory',
  handPump:'#165f8b', newsKiosk:'#23745e', rowingBoat:'#146593', roadsterBicycle:'ivory',
  handDrill:'#c03622', blockPlane:'#12667a', hacksaw:'#b6291b', barClamp:'#185f97',
  coffeePot:'#c92f21', kettle:'#e9ae22', enamelPot:'#17878d', milkPot:'#ebe9de',
  lunchPail:'#2564a3', teaPot:'#9c2021', measuringJug:'#f2f1e8', colander:'sage',
  enamelBowl:'#eeeee9', mug:'#f0f1ee', mailbox:'oxblood', phoneBooth:'butter',
  compactCar:'#375350', parcelVan:'#596d65', cityCar:'#7d2623', deliveryVan:'#ac803e'
}
const poses = {
  wheelbarrow:{load:.23}, wateringCan:{fill:.39}, bucket:{handle:.83}, crate:{bottles:11},
  ladderWagon:{load:.67}, drayCart:{load:.84}, handDray:{load:.58}, newsKiosk:{open:.76},
  riverBarge:{mast:0,load:.36}, cargoPunt:{load:.65}, tramMotorCar:{pole:.38},
  grandPiano:{lid:.8}, travellingCoach:{open:.29}, mailbox:{flap:.24},
  phoneBooth:{door:.45}, wheelChandelier:{light:1},
  wickerHamper:{lid:.38}, bailJar:{open:.42},
  displayCase:{lid:.34}, secateurs:{open:.7}, foldingSaw:{open:.8}, seedSower:{lid:.25},
  breadBox:{lid:.4}, dungCart:{load:.61}, handLantern:{bail:1}, digBucket:{fill:.49,finds:1},
  drawerCabinet:{open:.23}, violinCase:{lid:.77}, ashBin:{lid:.15},
  dungFork:{stand:1}, hayRake:{stand:1}, tineHarrow:{stand:1}, awningCrank:{lean:1}
}
const measures = {
  ladderWagon:{bar:2.45}, suitcase:{cane:1}, teaService:{tray:1},
  foldedTowels:{towels:4}, foldedNewspaper:{copies:3}, washLine:{span:4.7}, newsKiosk:{words:0}
}
// No sign graphics. On paper goods and dials the library's simpler
// editions omit moulded lettering.
const plain = new Set(['messagePad','letterSet','foldedNewspaper','openNewspaper','paperBoard',
  'magazineSteps','logBoard','openBook','tobaccoPipe','timetableFrames','dialClock','cigarBoxes'])
const unlabelled = new Set(['newsKiosk','bookRow','boundBook','bookPile','typewriter',
  'sextant','chartSet','openSpanner','playingCards'])

function seedOf(kind) {
  if (kind === 'tramMotorCar') return 0 // oxblood body
  if (kind === 'tramTrailer') return 7 // indigo
  if (kind === 'pocketWatch') return 5 // gilt case
  let n = 1907
  for (const c of kind) n = Math.imul(n, 31) + c.charCodeAt(0) >>> 0
  return n
}

export const rad = angle => angle * Math.PI / 180
export const frame = (x=0, z=0, yaw=0) => ({x, z, yaw})
export function offset(parent, x, z, angle=0) {
  const {yaw} = parent, a = rad(yaw), c = Math.cos(a), s = Math.sin(a)
  return frame(parent.x+c*x+s*z, parent.z-s*x+c*z, yaw+angle)
}

export function transform({x,z,yaw}, y) {
  return new Matrix4().makeRotationY(rad(yaw)).setPosition(x,y,z)
}

// The nominal plan size excludes many handles, poles and moving parts.
// Measure rendered vertices in the prop's own axes, including nested
// instances (bottles) and the draw range of partially filled vessels.
export function measure(model, basis = new Matrix4()) {
  const box = new Box3(), p = new Vector3(), rigid = new Matrix4(), pose = new Matrix4()
  for (const mesh of model.group.children) {
    if (!mesh.visible) continue
    const {index, drawRange, attributes:{position}} = mesh.geometry
    rigid.multiplyMatrices(basis, mesh.matrix)
    for (let j = 0; j < (mesh.isInstancedMesh ? mesh.count : 1); j++) {
      if (mesh.isInstancedMesh) {
        mesh.getMatrixAt(j, pose)
        pose.premultiply(rigid)
      } else pose.copy(rigid)
      if (index && drawRange.count < index.count) {
        for (let i=drawRange.start; i<drawRange.start+drawRange.count; i++)
          box.expandByPoint(p.fromBufferAttribute(position,index.getX(i)).applyMatrix4(pose))
      } else {
        for (let i=0; i<position.count; i++)
          box.expandByPoint(p.fromBufferAttribute(position,i).applyMatrix4(pose))
      }
    }
  }
  if (box.isEmpty()) throw Error('Empty model ' + model.plan.kind)
  return box
}

function prototype(kind, materials, pitch) {
  const seed = seedOf(kind), state = poses[kind]
  const plan = planObject(kind, {
    id:kind, seed, finish:colours[kind] ?? paint[seed%paint.length], state, measures:measures[kind],
    wear:kind==='handPump' ? .31 : undefined
  })
  const lod = plain.has(kind) ? 'far' : unlabelled.has(kind) ? 'mid' : 'near'
  const model = families[plan.family].buildObject(plan, {materials, lod})
  if (kind==='pocketWatch') {
    // Keep the engraved lid and fine chain for the opening close-up.
    // In the public dial range the last 60 quads are the minute ticks.
    const dial = model.parts.find(p=>p.id==='numerals')
    const face = model.group.children.find(m=>m.userData.rig===dial.rig && m.userData.slot===dial.slot)
    const ticks = 60*6
    if (dial.first!==0 || dial.count!==face.geometry.index.count || dial.count<ticks)
      throw Error('Changed pocket watch dial layout')
    face.geometry.setDrawRange(dial.count-ticks,ticks)
  }
  if (kind==='typewriter' || kind==='playingCards') {
    // Keep the sheet and card pips, omit the typing and the two court
    // portraits. These runs come last in their public part ranges.
    for (const mesh of model.group.children) {
      const {rig,slot}=mesh.userData
      const batch=model.parts.filter(p=>p.rig===rig && p.slot===slot)
      const omit=p=>p.id==='typing' || p.id.includes('.court.')
      const start=batch.findIndex(omit)
      if (start<0) continue
      if (!batch.slice(start).every(omit)) throw Error('Changed print layout on '+kind)
      mesh.geometry.setDrawRange(0,batch[start].first)
    }
  }
  const tilt = new Matrix4().makeRotationX(rad(pitch)), action = actions.get(kind)
  const bounds = new Box3()
  if (action) {
    const values = action.keys.map(key => key[1])
    const lo = Math.min(...values), hi = Math.max(...values)
    for (let i=0; i<=64; i++) {
      model.setState({[action.control]:lo+(hi-lo)*i/64})
      bounds.union(measure(model,tilt))
    }
  } else bounds.copy(measure(model,tilt))
  const centre = bounds.getCenter(new Vector3())
  const local = new Matrix4().makeTranslation(-centre.x,-bounds.min.y,-centre.z).multiply(tilt)
  const {x:w, y:h, z:d} = bounds.getSize(new Vector3())
  return { kind, model, pitch, w,h,d, local, action, copies:[] }
}

export function createStage({ textureSize=256 }={}) {
  const materials = createMaterials({size:textureSize})
  const root = new Group(), stock = new Map(), props = [], fixtures = []
  function get(kind, pitch=0) {
    if (!stock.has(kind)) stock.set(kind, prototype(kind, materials, pitch))
    const result = stock.get(kind)
    if (pitch !== result.pitch) throw Error('Inconsistent mounting for ' + kind)
    return result
  }

  // Local X/Z origins are footprint centres. A prop is always carried by
  // a specific piece of scenery or a measured surface of another prop.
  function put(surface, kind, x=0, z=0, angle=0, pitch=0) {
    const proto = get(kind,pitch)
    const { w,h,d,local,copies } = proto, at = offset(surface,x,z,angle)
    const bottom = surface.top
    const matrix = transform(at,bottom).multiply(local)
    const prop = { ...at, w,h,d, bottom, top:bottom+h, matrix, kind, surface, id:kind + '.' + copies.length }
    copies.push(prop)
    props.push(prop)
    return prop
  }

  function pose(time) {
    for (const {model,action} of stock.values()) if (action)
      model.setState({[action.control]:controlAt(action,time)})
    root.updateMatrixWorld(true)
  }

  function assemble(time=film.duration) {
    for (const {model,kind,copies,action} of stock.values()) {
      if (!copies.length) continue
      if (copies.length === 1) {
        const {group} = model
        group.matrixAutoUpdate = false
        group.matrix.copy(copies[0].matrix)
        for (const mesh of group.children) mesh.userData.part = kind
        root.add(group)
      } else {
        if (action) throw Error('Moving props require a single placement: ' + kind)
        // Keep one family-built geometry per batch, even for an entire
        // shelf of bottles. The public instancer also handles nested copies.
        const family = families[model.plan.family]
        const handle = family.prepareObject(model.plan, {materials, lod:model.lod})
        const batch = handle.instantiate(copies)
        handle.dispose()
        for (const mesh of batch.group.children) mesh.userData.part = kind
        root.add(batch.group)
        stock.get(kind).batch = batch
      }
    }
    pose(time)
  }

  function dispose() {
    for (const {model,batch} of stock.values()) {
      batch?.dispose()
      model.dispose()
    }
    materials.dispose()
    const finishes = new Set()
    root.traverse(node => {
      if (node instanceof InstancedMesh) node.dispose()
      node.geometry?.dispose()
      if (node.material) finishes.add(node.material)
    })
    for (const finish of finishes) finish.dispose()
    root.clear()
  }
  const missing = () => kinds.filter(kind => !stock.get(kind)?.copies.length)
  return { root, stock, props, fixtures, get, put, assemble, pose, missing, dispose }
}
