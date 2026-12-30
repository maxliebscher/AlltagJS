import { BoxGeometry, InstancedMesh, Matrix4, MeshStandardMaterial } from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { frame, offset, rad, transform } from './stage.mjs'

// The fly loft at the far end takes the coaster's two standing masts.
export const room = { west:-10.8, east:33.2, back:-35, front:20, loft:-20, eaves:10.45, high:22 }
const finishes = {
  joist:   [0x634733, 'timber', .8],
  pine:    [0x896344, 'timber', .71],
  beech:   [0xb78859, 'timber', .61],
  shelf:   [0x906846, 'timber', .7],
  board:   [0x41554c, 'timber', .78],
  iron:    [0x363732, 'standard', .56, .57],
  brass:   [0xa67946, 'standard', .46, .71],
  stone:   [0x918675, 'plaster', .9],
  brick:   [0x99624a, 'brick', .9],
  pane:    [0xd1dad8, 'pane', .08],
  boards:  [0x946749, 'boards', .57]
}

export function carpentry(stage) {
  const batches = new Map(), materials = new Map()
  // The actual blocks double as the collision and support data. Like the
  // props, identical timbers share geometry in the exported archive.
  function block(at, w, d, bottom, top, finish='pine', bevel=0, roll=0) {
    const h = top-bottom, id = finish + '.' + stage.fixtures.length
    if (!(w>0 && d>0 && h>0)) throw Error('Bad dimensions for ' + id)
    const axis = w >= h && w >= d ? 0 : h >= d ? 1 : 2
    const key = [finish,w,h,d,bevel].join('/')
    if (!batches.has(key)) batches.set(key,{ w,h,d,bevel,finish,axis,matrices:[] })
    const matrix = transform(at,bottom+h/2)
    if (roll) matrix.multiply(new Matrix4().makeRotationZ(roll))
    batches.get(key).matrices.push(matrix)
    let width=w, height=h
    if (roll) {
      // Enclose a diagonal knee brace conservatively in the truss frame.
      const a = Math.abs(Math.cos(roll)), b = Math.abs(Math.sin(roll))
      width = w*a+h*b
      height = w*b+h*a
    }
    const mid = bottom+h/2
    const piece = { ...at, id, finish, w:width, d, top:mid+height/2, bottom:mid-height/2, bevel }
    stage.fixtures.push(piece)
    return piece
  }
  function draw() {
    for (const {w,h,d,bevel,finish,axis,matrices} of batches.values()) {
      const [color,kind,roughness,metalness=0] = finishes[finish]
      const name = kind === 'timber' ? finish + '.' + axis : finish
      if (!materials.has(name)) {
        const mat = new MeshStandardMaterial({name,color,roughness,metalness})
        mat.userData = {kind,grainAxis:axis}
        materials.set(name,mat)
      }
      const g = bevel ? new RoundedBoxGeometry(w,h,d,1,bevel) : new BoxGeometry(w,h,d)
      const mesh = new InstancedMesh(g,materials.get(name),matrices.length)
      mesh.userData.part = 'hall/' + finish
      matrices.forEach((m,i) => mesh.setMatrixAt(i,m))
      stage.root.add(mesh)
    }
  }
  function beam(at, x0,y0, x1,y1, depth, width, finish='joist') {
    const length = Math.hypot(x1-x0,y1-y0), y = (y1+y0)/2
    return block(offset(at,(x1+x0)/2,0),length,depth,y-width/2,y+width/2,finish,0,Math.atan2(y1-y0,x1-x0))
  }

  function bench(at, w, d, h=.91, finish='beech') {
    const top = block(at,w,d,h-.058,h,finish,.004)
    for (const s of [-1,1]) {
      const x = s*(w/2-.16)
      for (const side of [-1,1]) {
        const leg = offset(at,x,side*(d/2-.1))
        block(leg,.084,.085,0,h-.058,'pine',.003)
        block(offset(leg,0,side*.044),.064,.004,h-.161,h-.08,'iron')
      }
      block(offset(at,x,0),.078,d-.14,.14,.208,'pine',.002)
      block(offset(at,0,s*(d/2-.105)),w-.22,.048,h-.171,h-.058,'pine',.003)
    }
    block(at,w-.26,.065,.185,.262,'joist',.003)
    return top
  }

  // Open-backed shelf bays keep light and silhouettes between the groups.
  function rack(at, w, d, levels, closed=false) {
    const h = levels.at(-1)+.09
    for (const s of [-1,1]) for (const t of [-1,1])
      block(offset(at,s*(w/2+.033),t*(d/2-.035)),.066,.071,0,h,'joist',.002)
    if (closed) block(offset(at,0,-d/2-.021),w+.13,.042,.08,h,'board')
    else beam(offset(at,0,-d/2-.018),-w/2,.12,w/2,h-.12,.036,.065)
    return levels.map(y => block(at,w,d,y-.042,y,'shelf',.0025))
  }
  return { block, beam, bench, rack, draw }
}

export function hall({block,beam}) {
  const {west,east,back,front,loft,eaves,high} = room
  const centre = (west+east)/2, span = east-west
  const floor = block(frame(centre,(back+front)/2),span,front-back,-.18,0,'boards')
  const box = (x,z,...args) => block(frame(x,z),...args)
  for (const [a,b,height] of [[back,loft,high],[loft,front,eaves]]) {
    box(east+.22,(a+b)/2,.44,b-a,0,height,'brick')
    box(centre,(a+b)/2,span,b-a,height,height+.3,'joist')
  }
  box(centre,back-.23,span,.46,0,high,'brick')
  box(centre,front+.23,span,.46,0,eaves,'brick')
  box(centre,loft,span,.24,eaves,high,'brick')

  // Recessed industrial sashes. Only this long wall admits daylight.
  const sill = 1.74, head = 9.18, opening = 3.78
  for (let z=back; z<front; z+=5) {
    const mid = z+2.5
    box(west-.24,mid,.48,5,0,sill,'brick')
    box(west-.24,mid,.48,5,head,z<loft ? high : eaves,'brick')
    for (const s of [-1,1])
      box(west-.24,mid+s*(2.5+opening/2)/2,.48,(5-opening)/2,sill,head,'brick')
    box(west-.13,mid,.82,opening+.34,sill-.19,sill,'stone')
    box(west-.19,mid,.71,opening+.5,head,head+.31,'stone')
    box(west-.29,mid,.009,opening,sill,head,'pane')
    for (let i=0;i<=6;i++)
      box(west-.22,mid+opening*(i/6-.5),.115,i%3 ? .039 : .093,sill,head,'iron')
    for (let i=0;i<=9;i++) {
      const y = sill+(head-sill)*i/9
      box(west-.215,mid,.12,opening,y-.025,y+(i%3 ? .02 : .064),'iron')
    }
    if (z<loft) continue
    // A row of timber posts carries the roof between the nave and the
    // narrower loading bays. The space above the middle aisle stays clear.
    for (const x of [west+.26, 10.1, east-.26]) {
      box(x,z,.51,.5,0,.68,'stone')
      box(x,z,.34,.36,.68,eaves,'joist')
      for (const y of [.8,6.45,7.23]) box(x,z,.37,.391,y,y+.12,'iron')
    }
    for (const [l,r] of [[west+.26,10.1],[10.1,east-.26]]) {
      const origin=frame(0,z), m=(l+r)/2
      box(m,z,r-l,.32,6.93,7.39,'joist')
      box(m,z,.22,.23,7.39,eaves,'pine')
      for (const s of [-1,1]) {
        const x = s<0 ? l : r
        beam(origin,x,5.28,x-s*2.35,7.14,.28,.27)
        beam(origin,x,7.25,m,10.33,.25,.32)
        beam(origin,m,7.23,m+s*3.48,9.24,.19,.19,'pine')
        box(x-s*1.57,z,.043,.043,7.39,eaves,'iron')
      }
    }
  }
  for (const x of [west+.26,10.1,east-.26]) {
    box(x,0,.39,front-loft,6.85,7.25,'joist')
    box(x,0,.46,front-loft,9.93,eaves,'pine')
  }
  for (let x=west+.8; x<east; x+=1.35) box(x,0,.14,front-loft,10.15,eaves,'joist')
  for (let x=west+1;x<east;x+=5) box(x,back+.19,.41,.38,0,high,'joist')
  return floor
}
