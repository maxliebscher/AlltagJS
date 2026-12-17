import test from 'node:test'
import assert from 'node:assert/strict'
import { fromKonstrukt } from '../src/konstrukt.js'

const rotatePoint = ([x, y, z], angle, origin = [0, 0, 0]) => [
  origin[0] + Math.cos(angle) * x + Math.sin(angle) * z,
  origin[1] + y,
  origin[2] - Math.sin(angle) * x + Math.cos(angle) * z
]

function box(id, role, center, size, angle = 0) {
  const [sx, sy, sz] = size, c = Math.cos(angle), s = Math.sin(angle)
  return {
    id, role, material: 'wood', center: {x:center[0], y:center[1], z:center[2]},
    size: {x:sx, y:sy, z:sz},
    matrix: {elements:[
      c*sx, 0, -s*sx, 0,
      0, sy, 0, 0,
      s*sz, 0, c*sz, 0,
      center[0], center[1], center[2], 1
    ]}
  }
}

function tableFixture() {
  const angle = .61, origin = [5, 0, 7]
  const legs = []
  for (const x of [-.65, .65]) for (const z of [-.3, .3]) {
    const [wx, wy, wz] = rotatePoint([x, .11, z], angle, origin)
    legs.push(box(`leg-${legs.length + 1}`, 'splayed-leg', [wx, wy, wz], [.08, .26, .08], angle))
  }
  const slats = [-.25, 0, .25].map((z, i) => {
    const [wx, wy, wz] = rotatePoint([0, .26, z], angle, origin)
    return box(`table-slat-${i + 1}`, 'table-slat', [wx, wy, wz], [1.6, .04, .18], angle)
  })
  const top = [[-.8,.28,-.4],[.8,.28,-.4],[.8,.28,.4],[-.8,.28,.4]]
    .map(p => rotatePoint(p, angle, origin))
    .map(([x,y,z]) => ({x,y,z}))
  return {
    colliders:[...legs, ...slats],
    footings:legs.map(collider => ({position:{...collider.center}})),
    connectors:[], wallAnchors:[], passages:[], openings:[],
    surfaces:[{role:'tabletop', points:top}]
  }
}

function pointInPolygon(point, polygon) {
  let inside = false
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i], b = polygon[j]
    if ((a[1] > point[1]) !== (b[1] > point[1]) &&
      point[0] < (b[0] - a[0]) * (point[1] - a[1]) / (b[1] - a[1]) + a[0]) inside = !inside
  }
  return inside
}

test('tabletop support stays usable while rotated table legs occupy their real footprints', () => {
  const site = fromKonstrukt(tableFixture())
  assert.equal(site.id, 'structure')
  assert.equal(site.surfaces.length, 1)
  assert.equal(site.surfaces[0].role, 'tabletop')
  assert.ok(Math.abs(site.surfaces[0].y - .28) < 1e-8)
  assert.equal(site.surfaces[0].area.length, 4)
  assert.equal(site.occupied.length, 4)
  assert.ok(!site.occupied.some(area => pointInPolygon([5, 7], area)))
  assert.ok(site.occupied.every(area => Math.abs(area.reduce((sum, p, i) => {
    const q = area[(i + 1) % area.length]
    return sum + p[0] * q[1] - q[0] * p[1]
  }, 0) / 2) < .02))
})

test('maps rotated walls, passage and road paths, connectors, anchors, and reserved clearance', () => {
  const wall = box('wall-1', 'wall-panel', [2, .7, 1], [2, 1.4, .15], .45)
  const fixture = {
    colliders:[wall],
    footings:[{position:{x:2,y:0,z:1}}],
    connectors:[
      {id:'outlet', position:{x:0,y:.8,z:0}, direction:{x:0,y:-1,z:0}, width:.08, boreDiameter:.025},
      {id:'start', position:{x:0,y:0,z:1}, direction:{x:1,y:0,z:0}, width:1}
    ],
    wallAnchors:[{id:'ledger-bolt', position:{x:2,y:1,z:1}, direction:{x:0,y:0,z:1}, plate:'ledger'}],
    surfaces:[
      {id:'clear-1', role:'clearance', points:[{x:8,y:0,z:8},{x:9,y:0,z:8},{x:9,y:0,z:9},{x:8,y:0,z:9}]},
      {id:'bed-1', role:'planting', points:[{x:10,y:.4,z:0},{x:11,y:.4,z:0},{x:11,y:.4,z:1},{x:10,y:.4,z:1}]}
    ],
    passages:[{id:'gate', width:1, height:2, direction:{x:0,y:0,z:1}, points:[
      {x:4,y:0,z:0},{x:5,y:0,z:0},{x:5,y:2,z:0},{x:4,y:2,z:0}
    ]}],
    road:{overallWidth:2, sections:[
      {center:{x:0,y:0,z:0}, across:{x:1,y:0,z:0}},
      {center:{x:0,y:0,z:2}, across:{x:1,y:0,z:0}}
    ]}
  }
  const before = structuredClone(fixture)
  const site = fromKonstrukt(fixture, {id:'yard-17'})

  assert.equal(site.id, 'yard-17')
  assert.deepEqual(site.sockets.map(s => s.role), ['water', 'connector', 'anchor'])
  assert.deepEqual(site.sockets[0].position, [0, .8, 0])
  assert.equal(site.sockets[0].boreDiameter, .025)
  assert.equal(site.surfaces.length, 0)
  assert.equal(site.occupied.length, 2)
  assert.equal(site.paths.length, 2)
  assert.equal(site.walls.length, 1)
  assert.ok(Math.abs(Math.hypot(site.walls[0].b[0] - site.walls[0].a[0], site.walls[0].b[1] - site.walls[0].a[1]) - 2) < 1e-8)
  assert.ok(Math.abs(site.walls[0].height - 1.4) < 1e-8)
  assert.deepEqual(fixture, before)
})

test('supports matrixless axis-aligned colliders and validates its optional site id', () => {
  const site = fromKonstrukt({colliders:[{
    id:'barrel', role:'drum', center:{x:1,y:.5,z:2}, size:{x:.8,y:1,z:.8}
  }]})
  assert.equal(site.occupied.length, 1)
  assert.deepEqual(site.occupied[0], [[.6,1.6],[1.4,1.6],[1.4,2.4],[.6,2.4]])
  assert.throws(() => fromKonstrukt({}, {id:''}), /stable id/)
  assert.throws(() => fromKonstrukt(null), /placement data/)
})
