import test from 'node:test'
import assert from 'node:assert/strict'
import { Box3, Ray, Triangle, Vector3 } from 'three'
import { buildObject, createMaterials, planObject } from 'alltagjs'
import { lettering } from '../src/still.js'

// Read the indexed, posed vertices, including bevels. A nominal anchor
// does not say where the painted surface of a stop or a tooth is.
function mechanism(t,kind,options={}) {
  const materials=createMaterials({size:0})
  const model=buildObject(planObject(kind,options),{materials,lod:'near'})
  t.after(()=>{model.dispose();materials.dispose()})
  function partOf(id) {
    const part=model.parts.find(p=>p.id===id)
    assert.ok(part,id)
    const mesh=model.group.children.find(m=>m.userData.rig===part.rig&&m.userData.slot===part.slot)
    const {index,attributes}=mesh.geometry
    return {indices:index.array.subarray(part.first,part.first+part.count),position:attributes.position,
      attributes,matrix:mesh.matrix,slot:part.slot,rig:part.rig}
  }
  function points(id) {
    const {indices,position,matrix}=partOf(id)
    const ids=new Set(indices)
    return [...ids].map(i=>new Vector3().fromBufferAttribute(position,i).applyMatrix4(matrix))
  }
  function cuts(id,bounds) {
    const {indices,position,matrix}=partOf(id),tri=new Triangle()
    for(let i=0;i<indices.length;i+=3) {
      tri.setFromAttributeAndIndices(position,indices[i],indices[i+1],indices[i+2])
      for(const v of [tri.a,tri.b,tri.c]) v.applyMatrix4(matrix)
      if(bounds.intersectsTriangle(tri)) return true
    }
    return false
  }
  function heightAt(id,x,z) {
    const {indices,position,matrix}=partOf(id),tri=new Triangle(),hit=new Vector3()
    const ray=new Ray(new Vector3(x,4,z),new Vector3(0,-1,0))
    let height=-Infinity
    for(let i=0;i<indices.length;i+=3) {
      tri.setFromAttributeAndIndices(position,indices[i],indices[i+1],indices[i+2])
      for (const v of [tri.a,tri.b,tri.c]) v.applyMatrix4(matrix)
      if (ray.intersectTriangle(tri.a,tri.b,tri.c,false,hit)) height=Math.max(height,hit.y)
    }
    return height
  }
  return {state:s=>model.setState(s),points,box:id=>new Box3().setFromPoints(points(id)),cuts,model,partOf,heightAt}
}

const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,a+' differs from '+b)

// Trace the assembly, including fixed details hidden by other parts.
// Allow 0.18 mm for painted surfaces and running fits. Check triangles
// in both directions so an axle through a hole cannot support itself
// on the empty centre of a bounding box.
function connected({model,partOf},bases) {
  const tol=.00018,ray=new Ray(),hit=new Vector3()
  function meets(a,b) {
    for (const [p,q] of [[a.a,a.b],[a.b,a.c],[a.c,a.a]]) {
      if (p.distanceTo(b.closestPointToPoint(p,hit))<=tol) return true
      ray.origin.copy(p)
      ray.direction.subVectors(q,p).normalize()
      if (ray.intersectTriangle(b.a,b.b,b.c,false,hit) && p.distanceTo(hit)<=p.distanceTo(q)) return true
    }
    return false
  }
  const parts=model.parts.map(({id})=>{
    const {indices,position,matrix}=partOf(id),faces=[],box=new Box3()
    for(let i=0;i<indices.length;i+=3) {
      const t=new Triangle().setFromAttributeAndIndices(position,indices[i],indices[i+1],indices[i+2])
      for (const v of [t.a,t.b,t.c]) v.applyMatrix4(matrix)
      const bounds=new Box3().setFromPoints([t.a,t.b,t.c])
      box.union(bounds)
      faces.push({t,bounds,near:bounds.clone().expandByScalar(tol)})
    }
    return {id,faces,box,near:box.clone().expandByScalar(tol)}
  })
  const queue=bases?parts.filter(p=>bases.includes(p.id)):[parts[0]]
  const pending=new Set(parts.filter(p=>!queue.includes(p)))
  if (bases) {
    assert.equal(queue.length,bases.length)
    for (const p of queue) close(p.box.min.y,0)
  }
  for (const a of queue) for(const b of pending) {
    if (!a.near.intersectsBox(b.box)) continue
    if (a.faces.some(p=>p.near.intersectsBox(b.box) &&
      b.faces.some(q=>p.near.intersectsBox(q.bounds)&&(meets(p.t,q.t)||meets(q.t,p.t))))) {
      queue.push(b)
      pending.delete(b)
    }
  }
  assert.deepEqual([...pending].map(p=>p.id),[],model.plan.kind+' has detached parts')
}

test('close-up mechanisms have no detached subassemblies',t=>{
  for(const [kind,state] of Object.entries({
    pocketWatch:{lid:.6},gearPair:{turn:.2},telegraphKey:{press:.5},violinCase:{lid:.85},
    typewriter:{key:.68,carriage:.75},balanceScale:{tilt:.35},spinningTop:{spin:.3}
  })) {
    const m=mechanism(t,kind)
    m.state(state)
    connected(m)
  }
})

test('telegraph lever closes on the anvil and returns to a separate stop',t=>{
  const {state,box}=mechanism(t,'telegraphKey')
  const down=box('anvil').max.y,up=box('stop').max.y
  for (let i=0;i<=32;i++) {
    state({press:i/32})
    const a=box('contact').min.y-down,b=box('back.stop').min.y-up
    if (i===32) close(a,0)
    else assert.ok(a>0)
    if (i===0) close(b,0)
    else assert.ok(b>0)
  }
})

test('type slug clears the split bridge and stops at the ribbon, in front of the paper',t=>{
  const {state,box,points,model}=mechanism(t,'typewriter')
  const rails=[-1,1].map(s=>box('name.plate.'+s))
  const ribbon=box('ribbon.1.end'),[x,y,z]=model.plan.measures.platen
  for (let i=0;i<=60;i++) {
    state({key:i/60,carriage:i/60})
    const head=box('type.head'),bar=box('type.bar')
    assert.ok(rails.every(r=>!r.intersectsBox(head)&&!r.intersectsBox(bar)))
    assert.ok(head.max.z<box('key.rim.6').min.z)
    assert.ok(box('lever.H').min.y>=box('bed').max.y)
    close(box('carriage.bar').min.y,box('rail').max.y)
    assert.ok(head.min.z>=ribbon.max.z-1e-6 && bar.min.z>ribbon.max.z)
    if (i===60) {
      close(head.min.z,ribbon.max.z)
      assert.ok(head.containsPoint(new Vector3(x,y,head.min.z)))
      close(ribbon.min.z,box('paper.back').max.z)
    }
  }
  for(const id of ['paper.face','paper.back'])
    for(const v of points(id)) assert.ok(Math.hypot(v.y-y,v.z-z)>.020)
  state({key:0,carriage:0})
  const origin=box('paper.face').min.x,up=box('key.H').max.y
  const centre=box('key.H').getCenter(new Vector3())
  for (const [i,v] of [centre.x,up,centre.z].entries()) close(v,model.plan.measures.letter[i])
  for (const side of [-1,1]) for (const lever of ['space','shift']) {
    const post=box(lever+'.post.'+side)
    close(post.min.y,box('bed').max.y)
    assert.ok(post.intersectsBox(box(lever+'.arm.'+side)))
  }
  state({key:1,carriage:1})
  close(origin-box('paper.face').min.x,model.plan.measures.travel)
  close(up-box('key.H').max.y,.011)
})

test('watch pointer edges have thickness and the case, chain and fob share the table',t=>{
  const {box}=mechanism(t,'pocketWatch')
  const hour=box('hour.hand'),minute=box('minute.hand'),bed=box('case').min.y
  assert.ok(hour.max.y>hour.min.y && minute.max.y>minute.min.y && hour.max.y<minute.min.y)
  assert.ok(hour.min.y>box('dial').max.y && box('arbor').min.y<=box('dial').max.y)
  for(const id of ['link.0','link.32','link.83','bar']) assert.ok(Math.abs(box(id).min.y-bed)<.0001)
  assert.ok(box('swivel').intersectsBox(box('bow')) && box('swivel').intersectsBox(box('link.0')))
})

test('the top turns on its point and the belly reaches the table at rest',t=>{
  const {state,box,model}=mechanism(t,'spinningTop')
  for (let i=0;i<=50;i++) {
    state({spin:i/50})
    close(box('peg').min.y,0)
    const all=new Box3().setFromObject(model.group,true)
    close(all.min.y,0)
    if (!i) close(box('body.3').min.y,0)
    else assert.ok(box('body.3').min.y>0)
  }
})

test('the scale pointer travels between the dial and the beam, clear of the standard',t=>{
  const {state,box,points}=mechanism(t,'balanceScale')
  const front=Math.max(...points('column').filter(p=>p.y>.5).map(p=>p.z))
  assert.ok(front<box('scale').min.z)
  for (let i=0;i<=16;i++) {
    state({tilt:i/16})
    assert.ok(box('pointer').min.z>box('scale').max.z)
    assert.ok(box('pointer').max.z<box('beam').min.z)
    assert.ok(box('pan.-1').min.y>box('base').max.y && box('pan.1').min.y>box('base').max.y)
  }
})

test('the violin case catches clear their plates and the lid lifts off a solid bridge',t=>{
  const {state,box,cuts,points}=mechanism(t,'violinCase')
  const front=box('bridge').min.x,back=box('bridge.rear').max.x
  assert.ok(back-front>.002)
  for (const part of ['bridge.edge.0','bridge.edge.1','bridge.end.0','bridge.end.1']) {
    close(box(part).min.x,front)
    close(box(part).max.x,back)
    for (const p of points(part)) assert.ok(box('bridge').containsPoint(p)||box('bridge.rear').containsPoint(p))
  }
  for (let i=0;i<=32;i++) {
    state({lid:i/32})
    for (const x of [-.17,.20]) assert.ok(!box('catch.'+x).intersectsBox(box('catch.plate.'+x)))
    assert.ok(!cuts('lid.lining.top',box('bridge')))
  }
})

test('the cut brass gear flanks clear each other through one complete tooth pitch',t=>{
  const {state,points,model}=mechanism(t,'gearPair')
  const {teeth,module,axisY,axisX,face}=model.plan.measures
  const mesh=axisX[0]+teeth[0]*module/2
  // At the two shoulders of the bevel the teeth are widest. Follow
  // each outline from root to tip, excluding spokes and axle holes.
  function outline(id,i) {
    const verts=new Map()
    for (const {x,y,z} of points(id+'.teeth')) {
      const dx=x-axisX[i],dy=y-axisY
      if (z<0||z>=face/2-1e-6||Math.hypot(dx,dy)<(teeth[i]/2-1.2)*module) continue
      verts.set(Math.atan2(dy,dx),{x,y})
    }
    assert.ok(verts.size>10*teeth[i])
    return [...verts].sort(([a],[b])=>a-b).map(([,p])=>p)
  }
  function inside(p,line) {
    let count=0
    for(let i=0,j=line.length-1;i<line.length;j=i++) {
      const a=line[i],b=line[j]
      if ((a.y>p.y)!==(b.y>p.y) && p.x<(b.x-a.x)*(p.y-a.y)/(b.y-a.y)+a.x) count++
    }
    return count%2
  }
  for(let i=0;i<=24;i++) {
    state({turn:i/(24*teeth[0])})
    const a=outline('wheel',0),b=outline('pinion',1)
    for (const [source,other] of [[a,b],[b,a]]) for(const p of source)
      if(Math.abs(p.x-mesh)<module) assert.equal(inside(p,other),0,'pitch step '+i)
  }
})

test('machined metals use separate millimetre-scale finishes at all material resolutions',t=>{
  for (const size of [64,256]) {
    const materials=createMaterials({size})
    t.after(()=>materials.dispose())
    const brass=materials.get('brass'),steel=materials.get('steel')
    for (const key of ['map','normalMap','roughnessMap']) {
      assert.notEqual(brass[key],steel[key])
      for (const m of [brass,steel]) {
        const {x,y}=m[key].repeat
        close(.64/x,.04)
        close(.64/y,.04)
      }
    }
    for (const m of [brass,steel]) {
      const normal=m.normalMap.image.data,albedo=m.map.image.data
      let min=255,max=0,sx=0,sy=0
      for (let i=0;i<normal.length;i+=4) {
        min=Math.min(min,albedo[i]);max=Math.max(max,albedo[i])
        sx+=((normal[i]/127.5-1)*m.normalScale.x)**2
        sy+=((normal[i+1]/127.5-1)*m.normalScale.y)**2
      }
      const rms=Math.sqrt((sx+sy)/(size*size))
      assert.ok(max-min>=2 && max-min<=8)
      assert.ok(rms>.0005 && rms<.012,m.name+' relief '+rms)
      if (size===256) assert.ok(m===brass ? sy>2*sx : Math.abs(1-sx/sy)<.2)
    }
  }
})

test('the gear pair has painted standards, greased roots and polished working flanks',t=>{
  const {partOf,model}=mechanism(t,'gearPair',{wear:.8})
  const {teeth,module,face}=model.plan.measures
  for (const [k,name] of ['wheel','pinion'].entries()) {
    assert.equal(partOf(name+'.standard.-1').slot,'paint')
    assert.equal(partOf(name+'.foot.-1').slot,'paint')
    assert.equal(partOf(name+'.arbor').slot,'steel')
    const {position,attributes:{wear},indices,slot}=partOf(name+'.teeth')
    assert.equal(slot,'brass')
    const r=teeth[k]*module/2
    let flanks=0,roots=0
    for (const i of new Set(indices)) {
      const depth=(Math.hypot(position.getX(i),position.getY(i))-r)/module
      if (Math.abs(position.getZ(i))>face/2-1e-6) {
        close(wear.getY(i),0)
        assert.ok(wear.getX(i)<.1)
      } else if (depth < -1.05 && depth > -1.22) {
        assert.ok(wear.getY(i)>.6)
        roots++
      } else if (depth>-.4 && depth<.8) {
        assert.ok(wear.getX(i)>.7 && wear.getY(i)<.1)
        flanks++
      }
    }
    assert.ok(flanks>teeth[k] && roots>teeth[k])
    assert.equal(partOf(name+'.finish.1').rig,name)
  }
})

test('QWERTY cap legends face the operator and stay inside their rims during a stroke',t=>{
  const {state,points,box,partOf,model}=mechanism(t,'typewriter')
  const rows=['1234567890','QWERTYUIOP','ASDFGHJKL;','ZXCVBNM,./']
  assert.equal(model.parts.filter(p=>/^key\..$/.test(p.id)).length,40)
  const fixed=points('letters')
  let start=0,z=-Infinity
  for (const row of rows) {
    let x=-Infinity
    for (const c of row) {
      const cap=box('key.'+c),rim=box('key.rim.'+c),centre=cap.getCenter(new Vector3())
      assert.ok(centre.x>x && centre.z>z && rim.max.y>cap.max.y)
      x=centre.x
      // Compare the actual projected paths, including asymmetric strokes
      // of the comma, R and semicolon. Reversing either axis fails.
      const expected=lettering(c,.0076,{at:[centre.x,cap.max.y+.00006,centre.z+.0038],
        weight:'.;,'.includes(c)?.21:.14}).flat()
      assert.ok(expected.length>0)
      const actual=c==='H'?points('letter.h'):fixed.slice(start,start+expected.length)
      if (c!=='H') start+=expected.length
      assert.equal(actual.length,expected.length)
      for (const [i,p] of actual.entries()) {
        assert.ok(p.distanceTo(new Vector3(...expected[i]))<1e-6,c)
        assert.ok(Math.hypot(p.x-centre.x,p.z-centre.z)<.007,c+' exceeds the rim')
        assert.ok(p.y<rim.max.y)
      }
    }
    z=box('key.'+row[0]).min.z
  }
  assert.equal(start,fixed.length)
  assert.equal(partOf('letter.h').rig,'key')
  for (const key of [0,.5,1]) {
    state({key})
    close(box('letter.h').min.y-box('key.H').max.y,.00006)
    assert.equal(points('shift.arrow.-1').length,8)
  }
})

test('both slotted spools expose a continuous two-colour ribbon',t=>{
  const {heightAt,box,partOf}=mechanism(t,'typewriter')
  for (const s of [-1,1]) {
    const id='spool.cap.'+s
    for(let i=0;i<3;i++) {
      const a=i*Math.PI*2/3+s*.28,x=s*.108-.017*Math.sin(a),z=-.004-.017*Math.cos(a)
      assert.equal(heightAt(id,x,z),-Infinity,'open slot')
      close(heightAt('ribbon.roll.'+s,x,z),.14895)
    }
    close(heightAt(id,s*.108,-.004),.151)
    const {attributes:{color},indices}=partOf('ribbon.'+s)
    assert.ok(indices.some(i=>color.getX(i)>color.getZ(i)*2))
    assert.ok(indices.some(i=>color.getZ(i)>color.getX(i)))
    assert.ok(box('ribbon.'+s).intersectsBox(box('ribbon.roll.'+s)))
    close(box('ribbon.roll.lower.'+s).max.y,box('ribbon.roll.'+s).min.y)
    close(box('spool.slot.'+s).min.y,box('spool.nut.'+s).max.y)
  }
})

test('the milling flats of the telegraph bar are parallel from stop to knob',t=>{
  const {partOf}=mechanism(t,'telegraphKey')
  const {attributes:{normal},indices,position}=partOf('lever')
  for (const s of [-1,1]) {
    const flat=[...indices].filter(i=>s*normal.getY(i)>.99999)
    const x=flat.map(i=>position.getX(i))
    close(Math.max(...x)-Math.min(...x),.108-2*.00032)
    for (const i of flat) close(position.getY(i),.0008+s*.0024)
  }
})

test('the watch has twelve Roman hours, two complete tracks and three clockwise hands',t=>{
  const {box,points,state,heightAt,partOf}=mechanism(t,'pocketWatch')
  const strokes=Array(12).fill(0),numerals=points('numerals')
  for (let i=0;i<numerals.length;i+=4) {
    const p=new Box3().setFromPoints(numerals.slice(i,i+4)).getCenter(new Vector3())
    strokes[(12+Math.round(Math.atan2(p.x,-p.z)*6/Math.PI))%12]++
    assert.ok(Math.hypot(p.x,p.z)<.019)
  }
  // I has three strokes including serifs, V four, X six.
  assert.deepEqual(strokes,[12,3,6,9,12,4,7,10,13,9,6,9])
  const z=box('seconds.pin').getCenter(new Vector3()).z
  assert.ok(z>.009 && z<.011)
  assert.equal(heightAt('dial',0,z),-Infinity)
  assert.ok(heightAt('seconds.dial',0,z)<box('dial').max.y)
  for (const [id,centre] of [['minute.track',0],['seconds.track',z]]) {
    const marks=points(id)
    assert.equal(marks.length,240)
    for (let i=0;i<60;i++) {
      const centrePoint=new Box3().setFromPoints(marks.slice(4*i,4*i+4)).getCenter(new Vector3())
      const angle=Math.atan2(centrePoint.x,centre-centrePoint.z)-i*Math.PI/30
      close(Math.cos(angle),1)
    }
  }
  assert.equal(partOf('crystal').slot,'window')
  assert.ok(heightAt('crystal',0,0)>heightAt('crystal',.019,0))
  assert.ok(heightAt('crystal',.019,0)>.00022+box('minute.hand').max.y)
  assert.ok(box('seconds.hand').max.y<box('hour.hand').min.y)
  for (const [id,period,centre] of [['seconds',60,z],['minute',3600,0],['hour',43200,0]]) {
    for (const quarter of [0,1,2,3,4]) {
      state({time:period*quarter/4/43200})
      const angle=quarter*Math.PI/2,dir=new Vector3(Math.sin(angle),0,-Math.cos(angle))
      const hand=points(id+'.hand').map(p=>p.set(p.x,0,p.z-centre))
      const tip=hand.reduce((a,b)=>a.lengthSq()>b.lengthSq()?a:b)
      assert.ok(tip.normalize().dot(dir)>.999,id+' turn '+quarter)
    }
  }
})

test('both violins have open sound holes, inlaid edges and strings seated at both ends',t=>{
  for (const kind of ['violin','violinCase']) {
    const {box,heightAt,partOf,points}=mechanism(t,kind)
    const dx=kind==='violin' ? 0 : .005
    for (const s of [-1,1]) {
      for (const [x,z] of [[-.162,.041],[-.121,.0424],[-.076,.0275]]) {
        const top=(q)=>Math.max(heightAt('top',x+dx,q*s),heightAt('top.wing.'+s,x+dx,q*s))
        const back=heightAt('back.inside',x+dx,z*s)
        assert.ok(Number.isFinite(back) && top(z)===-Infinity)
        assert.ok(top(z-.008)>back+.025 && top(z+.008)>back+.025)
        if (kind==='violinCase') assert.ok(back>heightAt('tray.bed',x+dx,z*s))
      }
      const {attributes:{tint},indices}=partOf('purfling.'+s)
      assert.ok(new Set([...indices].map(i=>tint.getX(i))).size>=3)
    }
    const pegs=[0,1,3,2]
    for (const [i,index] of pegs.entries()) {
      const peg=box('peg.'+index).getCenter(new Vector3()),id='string.'+i
      assert.ok(box(id+'.start').intersectsBox(box('eyelet.'+i)))
      const coil=points(id).filter(p=>Math.abs(p.x-peg.x)<.0045)
      const radii=coil.map(p=>Math.hypot(p.x-peg.x,p.y-peg.y))
      assert.ok(coil.length>100 && Math.abs(Math.min(...radii)-.0031)<.00015 && Math.max(...radii)<.004)
      const bridge=box('bridge.edge.1').getCenter(new Vector3())
      for (const [support,x,z] of [['bridge.edge.1',bridge.x,(i-1.5)*.00902],['nut',dx+.193,(i-1.5)*.0056/1.5]]) {
        const contact=points(id).filter(p=>Math.abs(p.x-x)<.00115 && Math.abs(p.z-z)<.0005)
        const gap=Math.min(...contact.map(p=>p.y-heightAt(support,p.x,p.z)))
        assert.ok(Math.abs(gap)<.00018,id+' at '+support+' gap '+gap)
      }
    }
  }
})

test('the balance has a fixed index arc and all six chain eyes follow the pans',t=>{
  const {partOf,points,state,box}=mechanism(t,'balanceScale')
  assert.equal(partOf('scale.divisions').rig,'fixed')
  assert.equal(points('scale.divisions').length,25*4)
  for (const tilt of [0,.5,1]) {
    state({tilt})
    for (const side of [-1,1]) for (let i=0;i<3;i++) {
      const suffix=side+'.'+i,lug=box('lug.'+suffix)
      assert.ok(lug.intersectsBox(box('pan.'+side)))
      assert.ok(lug.intersectsBox(box('chain.'+suffix)))
    }
  }
})

test('small desk groups have grounded bases and no loose hardware',t=>{
  for (const [kind,bases] of Object.entries({
    tobaccoPipe:['heel','mouthpiece','sleeve','burnt'], playingCards:['pack','card.0'],
    chessBoard:['foot.-1.-1'], messagePad:['card'], deskBell:['base'],
    roomKey:['tag.line.back'], deskLamp:['foot'], handLantern:['font'],
    letterSet:['sheet.back','envelope','pen.band.0.018','cap.band']
  })) connected(mechanism(t,kind),bases)
})

test('the pencil lies clear of the curl and the opened drawer supports the matches',t=>{
  const pad=mechanism(t,'messagePad'),pipe=mechanism(t,'tobaccoPipe')
  const letter=mechanism(t,'letterSet')
  close(letter.box('sheet').min.y-letter.box('sheet.back').min.y,.00016)
  const sheet=pad.box('form')
  assert.ok(pad.partOf('writing').indices.length>300)
  assert.ok(sheet.max.y>sheet.min.y+.005)
  for (const name of ['pencil','pencil.cap']) {
    close(pad.box(name).min.y,sheet.min.y)
    for (const p of pad.points(name)) {
      const y=pad.heightAt('form',p.x,p.z)
      assert.ok(Number.isFinite(y) && y<=p.y+1e-6,'pencil cuts the page')
    }
  }
  for (let i=0;i<9;i++) for (const part of ['match.','match.head.']) {
    close(pipe.box(part+i).min.y,pipe.box('drawer.top').max.y)
    assert.ok(pipe.box(part+i).max.y<pipe.box('drawer').max.y)
  }
  close(pipe.box('mouthpiece').min.y,pipe.box('heel').min.y)
})

test('each side of the postcard rack carries upright colour prints on real shelves',t=>{
  const rack=mechanism(t,'postcardStand')
  const {model,partOf,box}=rack
  const {rows,columns,top,bottom}=model.plan.measures
  connected(rack)
  for (let f=0;f<4;f++) {
    const groups=new Map()
    for (const p of model.parts.filter(p=>p.id.startsWith('card.'))) {
      const [,number,color]=p.id.split('.').map(Number)
      if (Math.floor(number/100)!==3+f) continue
      const row=Math.floor(number%100/10),shelf=bottom+row*(top-bottom)/rows+.01
      assert.equal(p.rig,'rack')
      assert.equal(p.slot,'paper')
      assert.ok(p.min[1]>shelf && p.max[1]<shelf+.142)
      if (!groups.has(number)) groups.set(number,[])
      groups.get(number).push(color)
    }
    assert.equal(groups.size,rows*columns)
    const subjects=[...groups.values()].map(colors=>colors.sort().join(','))
    assert.ok(new Set(subjects).size>=6)
    assert.ok([...groups.values()].every(colors=>colors.length>=5))
    assert.equal(partOf('cards.'+f).indices.length,rows*columns*36)
    close(box('cards.'+f).min.y,bottom+.01)
    close(box('holders.'+f).min.y,bottom+.008)
  }
})

test('cast fittings, wickerwork and coach luggage have physical supports',t=>{
  for (const kind of ['handPump','picnicBasket','travellingCoach']) {
    const m=mechanism(t,kind)
    connected(m)
    if (kind==='handPump') {
      assert.equal(m.partOf('lever.grip').rig,'lever')
      for (const id of ['grip.band','grip.band#1','grip.ferrule']) {
        assert.equal(m.partOf(id).rig,'lever')
        assert.ok(m.box(id).intersectsBox(m.box('lever.grip')))
      }
    } else if (kind==='travellingCoach') {
      const rack=m.box('rack.slat.0')
      assert.ok(m.box('roof').max.y<rack.min.y)
      for (const end of ['front','rear']) close(m.box('imperial.'+end).min.y,rack.max.y)
    } else {
      for (const [index,sign] of [[0,-1],[1,1]]) {
        const {attributes:{normal},indices,rig}=m.partOf('lid.face.'+index)
        assert.equal(rig,'lid')
        assert.ok(indices.every(i=>normal.getY(i)*sign>.99))
      }
    }
  }
  const kiosk=mechanism(t,'newsKiosk',{measures:{words:0}})
  assert.equal(kiosk.model.parts.filter(p=>p.id.startsWith('gilding.')).length,kiosk.model.plan.measures.sides)
  assert.ok(!kiosk.model.parts.some(p=>p.id.startsWith('word.')))
})

test('the apples in the scale shot sit on the weave or on the fruit below',t=>{
  const basket=mechanism(t,'appleBasket',{seed:2702024813})
  connected(basket)
  // Seed selection only changes the number of leaves. Budget the rare
  // case in which every apple has one, without relying on a lucky seed.
  const {parts,stats,plan}=basket.model
  const leaves=parts.filter(p=>p.id.endsWith('.midrib')).length
  const details=parts.filter(p=>p.id.includes('.leaf.')||p.id.includes('.midrib'))
  const triangles=details.reduce((n,p)=>n+p.count/3,0)
  assert.ok(leaves>0 && leaves<=plan.measures.capacity)
  assert.ok(stats.triangles-triangles+plan.measures.capacity*triangles/leaves<=80000)
})
