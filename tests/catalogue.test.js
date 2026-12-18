// Public collection index: docs/collections.md stays current, covers every
// supplemental kind once and rejects metadata that no longer matches the registry.
import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { kinds, collectionOf } from 'alltagjs/plan'
import items from '../demo/items.js'
import { collect, render, titleOf, hosted, query } from '../tools/catalogue.mjs'

const root=fileURLToPath(new URL('..',import.meta.url))
const extra=kinds.filter(kind=>collectionOf(kind))

// A small registry with one core kind and two collections, one without a heading.
const fake={
  kinds:['barrow','jar','lid','gong'],
  familyOf:kind=>({barrow:'garden',jar:'garden',lid:'garden',gong:'street'})[kind],
  collectionOf:kind=>({jar:'preserve',lid:'preserve',gong:'night-market'})[kind],
  planObject:kind=>({size:kind==='gong'?[.4,1.2,.0004]:[.1,.2,.3],state:kind==='lid'?{up:[0,1,0],lift:0,turn:.5}:{up:[0,1,0]}})
}
const meta={
  jar:{name:'Jar',use:'Holds | pickles *and* <brine>.',view:[1,1,1]},
  lid:{name:'Lid',use:'Screws down.',view:[1,1,1]},
  gong:{name:'Gong',use:'Calls the market.',view:[1,1,1]}
}

test('docs/collections.md matches demo/items.js and the registered collections',()=>{
  const run=spawnSync(process.execPath,[join(root,'tools','catalogue.mjs'),'--check'],{cwd:root,encoding:'utf8'})
  assert.equal(run.status,0,run.stderr||run.stdout)
})

test('the index lists every supplemental kind once with a demo link',()=>{
  const data=collect(items),text=render(data)
  assert.equal(data.total,kinds.length)
  assert.equal(data.total-data.core,extra.length)
  assert.deepEqual(data.groups.flatMap(g=>g.rows.map(r=>r.kind)),extra)
  for (const kind of extra) {
    assert.equal(text.split('| `'+kind+'` |').length,2,kind)
    assert.ok(text.includes('('+hosted+query(kind)+')'),kind)
  }
  for (const g of data.groups) for (const r of g.rows) assert.ok(!r.controls.includes('up'),r.kind)
})

test('stale, core, unknown and malformed metadata fail with every problem named',()=>{
  assert.throws(()=>collect({...meta,ghost:{name:'Ghost',use:'Gone.',view:[1,0,0]}},fake),/ghost is not a registered kind/)
  assert.throws(()=>collect({...meta,barrow:{name:'Barrow',use:'Core.',view:[1,0,0]}},fake),/barrow is a core kind/)
  assert.throws(()=>collect({...meta,jar:{...meta.jar,price:3}},fake),/jar has unsupported field price/)
  assert.throws(()=>collect({...meta,lid:{...meta.lid,name:' '}},fake),/lid\.name needs/)
  const {gong,...rest}=meta
  assert.throws(()=>collect(rest,fake),/no metadata for night-market\/gong/)
  assert.throws(()=>collect([],fake),/one object keyed by kind/)
  assert.throws(()=>collect({...meta,ghost:{},barrow:{}},fake),e=>/ghost/.test(e.message)&&/barrow/.test(e.message))
})

test('unknown slugs, escaping, tiny sizes and an empty registry render cleanly',()=>{
  assert.equal(titleOf('night-market'),'Night market')
  assert.equal(titleOf('cafe'),'Café terrace')
  const text=render(collect(meta,fake))
  assert.match(text,/\*\*4 models\*\* · 1 core kind in .* · 3 supplemental kinds in 2 collections/)
  assert.match(text,/- \[Preserving and storing food\]\(#preserving-and-storing-food\) · `preserve` · garden · 2/)
  assert.match(text,/- \[Night market\]\(#night-market\) · `night-market` · street · 1/)
  assert.ok(text.includes('Holds \\| pickles \\*and\\* \\<brine\\>.'))
  assert.ok(text.includes('| 0.1 × 0.2 × 0.3 | lift, turn |'))
  assert.ok(text.includes('| 0.4 × 1.2 × <0.001 | — |'))
  for (const line of text.split('\n').filter(l=>l.startsWith('| ['))) assert.equal(line.split(/(?<!\\)\|/).length,7,line)

  const none={...fake,kinds:['barrow'],collectionOf:()=>undefined}
  const empty=render(collect({},none))
  assert.match(empty,/\*\*1 model\*\* · 1 core kind/)
  assert.match(empty,/No supplemental collections are registered/)
  assert.ok(!empty.includes('## Contents'))
  assert.equal(render(collect({},none)),empty)
})
