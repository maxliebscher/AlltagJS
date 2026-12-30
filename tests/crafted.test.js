import test from 'node:test'
import assert from 'node:assert/strict'
import { Box3, BufferGeometry, Color, Matrix4, Raycaster, Vector3 } from 'three'
import { planObject, checkPlan, describeObject, buildObject, createMaterials, kinds, familyOf, collectionOf } from 'alltagjs'
import { Writer } from '../src/skin.js'
import { gear } from '../src/collections/exhibition.js'
import { harnessOf, ringAt } from '../src/collections/carting-plans.js'

// Collections whose surfaces are written through the shared skin Writer.
const collections={
  festival:['street',['poleLantern','paperLantern','lanternString','pennantGarland','festivalFlag','festivalCart','festivalTub']],
  riverside:['street',['eelTrap','fykeNet','fishTrapStack','fishBasket','fishCrate','dryingNet','heapedNet','corkFloat','glassFloat','stockAnchor','grapnel','oarRack','washingPlank']],
  pottery:['market',['dryingBench','storageUrn','clayJug','turningBoard','wickerTray','potterTools']],
  excavation:['garden',['digBucket','trowel','dustBrush','findsTray','surveyStake','levelStaff','photoScale']],
  quay:['street',['appleBasket','apple','quayBollard','hempCoil','belayedLine']],
  handcraft:['garden',['anvilBlock','forgeHearth','handBellows','weightedLoom','hideFrame','choppingBlock','hewnBeam','beamStack','clayOven']],
  camp:['garden',['ridgeTent','roundTent','shadeSail','firePit','kettleTripod','logStack','poleRack','flagPole']],
  streettrade:['market',['ladderWagon','spokedWheel','rungLadder','balanceScale','trestleTable','clothStack','linenBooth','iceCart']],
  exhibition:['street',['displayCase','modelTable','gearPair','plateStand','parkLantern','festoonLights']],
  cabinetry:['street',['spiralChair','marquetryCupboard','drawerCabinet','casketStand','marbleCommode','inlaidTable','branchCandelabrum','pillarCandlestick','coveredJar','tripodTorchere','flutedStand','buttressTable','mountedVase','longStool']],
  carriages:['street',['travellingCoach','berlinCoach','postChaise','travellingGig']],
  traffic:['street',['cityCar','parcelVan','townBus','signalPost']],
  platform:['street',['platformBench','postClock','luggageTrolley','travelTrunk']],
  luggage:['street',['steamerRug','clothBundle','rolledUmbrella','walkingStick']],
  pastime:['market',['boundBook','openBook','bookPile','foldedNewspaper','openNewspaper','letterSet','playingCards','chessBoard','violin','violinCase','teddyBear','spinningTop']],
  toilette:['market',['spectacles','pocketWatch','brushSet','shavingSet','tobaccoPipe','bowlerHat','ladiesHat','lacedBoots','slippers','foldedBlanket','foldedTowels']],
  seafaring:['street',['corkJacket','ringBuoy','handLantern','binoculars','sextant','chartSet','speakingTrumpet','boatswainsCall','signalFlag','deckMop','holystone','tackleBlock','heavingLine']],
  stokehold:['garden',['stokerShovel','sliceBar','fireRake','coalBarrow','oilCan','cottonWaste','openSpanner','teaCan','logBoard']],
  service:['market',['typewriter','telegraphKey','headphones','messagePad','deskBell','roomKey','clocheTray','sodaSiphon','decanter','flowerVase','teaService']],
  watercraft:['street',['rowingBoat','cargoPunt','riverBarge','towBarge','coastalSailer']],
  carting:['market',['canvasBooth','barrowWood','handDray','drayCart','draughtHarness']],
  shopfront:['street',['signBoard','enamelSign','noticeCase','bellPull','bootScraper','roadsterBicycle','cartonPyramid','sugarLoaves']],
  antique:['market',['amphoraStand','amphoraRack','dolium','lampStand','curvedStool','marbleBench']],
  concert:['street',['musicStand','conductorStand','kettleDrum','doubleBass','cello','concertHarp','grandPiano']],
  boats:['street',['riverBoat','sweepOar','oarPair']],
  alley:['street',['washLine','pushCart','fruitStall']],
  croft:['garden',['hayRick','faggotStack','dungHeap','pigSty']],
  bailey:['garden',['fieldGun','shotPile','gabion','budgeBarrel','fireBasket','mountingBlock','stoneSledge','masonBanker','hitchingRail']],
  farmstead:['garden',['woodenBarrow','dungCart','swingPlough','plankPlough','pegHarrow','tineHarrow','dungFork','hayRake','scythe','flail','sawBuck','grindstone','waterTrough','drawWell','hayRack','chickenCoop','beeSkeps','sheafStook','strawSheaf','scarecrow','archerScarecrow','ragLine','dryingRack']],
  tramway:['street',['tramMotorCar','tramTrailer']],
  basement:['market',['sectionalBoiler','kitchenRange','stoneSink','beerFont','bottleRack','coalHeap','noticeStand','rangeHood']],
  motorcab:['street',['motorLandaulet']],
  mailroom:['market',['sortingFrame']],
  newsstand:['market',['bookRow','paperBoard','magazineSteps','postcardStand','cigarBoxes']],
  hall:['market',['ticketWindow','timetableFrames','ribRadiator','barCounter','wheelChandelier','ticketCupboard','goodsLift']],
  avenue:['street',['dialClock','arcLamp','newsKiosk']],
  lamplight:['street',['gasLantern','latticeLamp','deskLamp']],
  orangery:['garden',['treeTub','rainBarrel']],
  travel:['street',['openCab','closedCab','suitcase','hatBox','gladstoneBag','coinAutomat','personScale','coatStand']],
}
const controls={fishBasket:['lid'],washingPlank:['bail'],
  poleLantern:['light'],paperLantern:['light'],lanternString:['light'],
  pennantGarland:['wind'],festivalFlag:['wind'],festivalCart:['roll','turn','lift'],
  marquetryCupboard:['open'],drawerCabinet:['open'],casketStand:['lid'],marbleCommode:['open'],
  travellingCoach:['roll','turn','open'],berlinCoach:['roll','turn','open'],postChaise:['roll','turn','open'],travellingGig:['roll','hitched'],
  turningBoard:['turn'],digBucket:['fill','bail','finds'],findsTray:['fill','finds'],appleBasket:['fill','bail'],
  handBellows:['open'],ridgeTent:['open'],kettleTripod:['raise'],ladderWagon:['roll','load','turn'],balanceScale:['tilt'],displayCase:['lid'],gearPair:['turn'],
  postClock:['time'],luggageTrolley:['roll'],musicStand:['tilt'],grandPiano:['lid'],
  openBook:['turn'],playingCards:['fan'],violinCase:['lid'],
  spinningTop:['spin'],spectacles:['fold'],pocketWatch:['lid','time'],shavingSet:['razor'],handLantern:['bail'],binoculars:['focus'],
  sextant:['arm'],chartSet:['spread'],holystone:['handle'],tackleBlock:['turn'],coalBarrow:['tip','load'],oilCan:['press'],
  teaCan:['lid','bail'],logBoard:['sheet'],typewriter:['key','carriage'],telegraphKey:['press'],deskBell:['press'],clocheTray:['lift'],
  sodaSiphon:['press'],decanter:['stopper'],teaService:['lid'],
  cityCar:['roll','turn'],parcelVan:['roll','turn'],townBus:['roll','turn'],signalPost:['aspect','walk','side'],woodenBarrow:['lift','roll'],dungCart:['tip','load','roll','hitched'],swingPlough:['roll'],plankPlough:['roll'],tineHarrow:['stand'],dungFork:['stand'],hayRake:['stand'],scythe:['hang'],
  flail:['swing'],sawBuck:['cut'],grindstone:['turn'],waterTrough:['fill'],drawWell:['wind'],hayRack:['fill'],chickenCoop:['door'],dryingRack:['load'],
  cargoPunt:['load'],riverBarge:['mast','load'],towBarge:['load'],
  handDray:['load','roll','hitched'],drayCart:['roll','turn','load'],draughtHarness:['hitch'],
  noticeCase:['door'],bellPull:['pull'],roadsterBicycle:['roll','turn'],
  openCab:['roll','hood'],closedCab:['roll','open'],iceCart:['roll','lid'],coinAutomat:['pull'],personScale:['load'],rainBarrel:['fill'],
  sectionalBoiler:['open'],kitchenRange:['open'],beerFont:['pull'],tramMotorCar:['roll','pole'],tramTrailer:['roll'],postcardStand:['spin'],ticketWindow:['blind'],ribRadiator:['valve'],wheelChandelier:['light'],ticketCupboard:['open','date'],goodsLift:['lift','gate'],dialClock:['time'],arcLamp:['light'],newsKiosk:['open'],motorLandaulet:['roll','open','flag']}
const slots=new Set(['wood','zinc','steel','enamel','paint','rubber','cloth','brass','clay','earth','glass','window','water','paper','lacquer','iron','timber','endgrain','hay','wisp','glow'])
const useful=new Set(['hand','mount','cargo','fill','outlet','support','joint','edge'])
const all=Object.values(collections).flatMap(c=>c[1])
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2]
const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2])
const close=(a,b,eps=1e-6,note='')=>assert.ok(Math.abs(a-b)<=eps,`${note} ${a} differs from ${b}`)
const find=(pose,list,id)=>{
  const row=pose[list].find(r=>r.id===id)
  assert.ok(row,'missing '+list+' '+id)
  return row
}
function boundsOf(object) {
  object.group.updateMatrixWorld(true)
  const box=new Box3()
  object.group.traverseVisible(m=>{if (m.isMesh) box.expandByObject(m,true)})
  return [...box.min.toArray(),...box.max.toArray()]
}
function withModel(kind,options,use) {
  const materials=createMaterials({size:0}),object=buildObject(planObject(kind,options.plan),{materials,lod:options.lod})
  try { return use(object) } finally { object.dispose(); materials.dispose() }
}

test('crafted collections are catalogued with unit controls and plain plans',()=>{
  for (const [slug,[family,list]] of Object.entries(collections)) for (const kind of list) {
    assert.ok(kinds.includes(kind),kind+' is catalogued')
    assert.equal(familyOf(kind),family)
    assert.equal(collectionOf(kind),slug)
    const plan=planObject(kind,{seed:7})
    assert.deepEqual(Object.keys(plan.state).filter(k=>k!=='up'),controls[kind]??[],kind+' controls')
    assert.deepEqual(JSON.parse(JSON.stringify(plan)),plan)
    assert.equal(checkPlan(JSON.parse(JSON.stringify(plan))).kind,kind)
    for (const key of controls[kind]??[]) {
      assert.throws(()=>planObject(kind,{state:{[key]:1.01}}),RangeError)
      assert.throws(()=>planObject(kind,{state:{[key]:-.01}}),RangeError)
    }
  }
})

test('every kind has ground contacts, an oriented anchor, collision and a working space',()=>{
  for (const kind of all) {
    const pose=describeObject(planObject(kind)),active=pose.contacts.filter(c=>c.active)
    assert.ok(active.length>0,kind+' needs a support')
    for (const c of active) if (c.role==='wall') close(c.position[2],0,1e-6,kind+' contact '+c.id)
      else close(c.position[1],0,1e-6,kind+' contact '+c.id)
    assert.ok(pose.anchors.some(a=>useful.has(a.role)),kind+' needs a usable anchor')
    assert.ok(pose.collision.length>0&&pose.spaces.length>0,kind+' needs collision and clearance')
    for (const row of [...pose.contacts,...pose.anchors,...pose.collision,...pose.spaces,...pose.surfaces]) {
      assert.ok(row.position.every(Number.isFinite),kind+' / '+row.id)
      close(Math.hypot(...row.direction),1,1e-5,kind+' / '+row.id)
      close(dot(row.direction,row.up),0,1e-5,kind+' / '+row.id)
    }
    for (const row of [...pose.collision,...pose.spaces]) assert.ok(row.size.every(v=>v>0),kind+' / '+row.id+' has a volume')
    for (const list of ['anchors','contacts','collision']) assert.equal(new Set(pose[list].map(a=>a.id)).size,pose[list].length,kind+' '+list+' ids')
    for (const row of pose.collision.filter(r=>r.rig==='fixed')) assert.ok(row.position[1]-row.size[1]*.5>-.002,kind+' / '+row.id)
  }
})

for (const [slug,[,list]] of Object.entries(collections)) test(slug+' models match their survey in every level',()=>{
  const materials=createMaterials({size:0})
  try {
    for (const kind of list) {
      const plan=planObject(kind)
      let first,triangles=Infinity
      for (const lod of ['near','mid','far']) {
        const object=buildObject(plan,{lod,materials})
        try {
          const box=boundsOf(object)
          assert.ok(box.every(Number.isFinite),kind+'/'+lod)
          assert.ok(Math.abs(box[1])<=.0015,`${kind}/${lod} ground ${box[1]}`)
          // Grown and hewn parts vary a little with the seed.
          for (const i of [0,1,2]) assert.ok(Math.abs(box[i+3]-box[i]-plan.size[i])<=.02,`${kind}/${lod} size ${i}: ${box[i+3]-box[i]}`)
          first??=box
          box.forEach((v,i)=>assert.ok(Math.abs(v-first[i])<=.012,`${kind}/${lod} extent ${i}: ${v} vs ${first[i]}`))
          assert.ok(object.stats.triangles<=triangles&&object.stats.triangles<=80000,kind+'/'+lod+' triangle budget '+object.stats.triangles)
          triangles=object.stats.triangles
          for (const part of object.parts) {
            assert.ok(slots.has(part.slot),kind+' slot '+part.slot)
            assert.ok(object.pose.rigs[part.rig],kind+' rig '+part.rig)
          }
          assert.equal(new Set(object.parts.map(p=>p.id)).size,object.parts.length,kind+' part ids')
          for (const c of object.contacts.filter(c=>c.active)) assert.ok([0,2].every(i=>c.position[i]>=box[i]-.004&&c.position[i]<=box[i+3]+.004),
            `${kind}/${lod} contact ${c.id} leaves the footprint`)
          for (const a of object.anchors) assert.ok(a.position.every((v,i)=>v>=box[i]-.09&&v<=box[i+3]+.09),`${kind}/${lod} anchor ${a.id} is detached`)
        } finally { object.dispose() }
      }
    }
  } finally { materials.dispose() }
})

test('moving kinds reuse their buffers and stay above the ground',()=>{
  for (const [kind,keys] of Object.entries(controls)) withModel(kind,{},object=>{
    const meshes=object.group.children.slice(),buffers=meshes.map(m=>m.geometry?.attributes.position.array)
    for (const key of keys) for (const t of [0,.25,.5,.75,1,planObject(kind).state[key]]) {
      assert.equal(object.setState({[key]:t}).state[key],t)
      const box=boundsOf(object)
      assert.ok(box.every(Number.isFinite)&&box[1]>=-.0015,`${kind} ${key}=${t} dips to ${box[1]}`)
      assert.ok(object.group.children.every((m,i)=>m===meshes[i]&&m.geometry?.attributes.position.array===buffers[i]),kind+' reuses its buffers')
    }
    assert.ok(object.parts.some(p=>p.rig!=='fixed'),kind+' has moving geometry')
  })
})

test('soft parts end where they would be built',()=>{
  // Reshaping through setState must agree with a model planned in that state.
  for (const [kind,key,from,to] of [['handBellows','open',.1,.9],['ridgeTent','open',0,1],['ladderWagon','load',.2,.8],
    ['tineHarrow','stand',0,1],['sawBuck','cut',.1,.9],['waterTrough','fill',.1,1],['drawWell','wind',0,1],['hayRack','fill',.2,1],['dryingRack','load',.2,1]]) {
    const read=object=>{
      const out=[]
      object.group.traverse(m=>{if (m.isMesh&&m.visible) out.push(...m.geometry.attributes.position.array)})
      return out
    }
    const target=withModel(kind,{plan:{state:{[key]:to}}},o=>{o.setState({[key]:to});return read(o)})
    const moved=withModel(kind,{plan:{state:{[key]:from}}},o=>{o.setState({[key]:to});return read(o)})
    assert.equal(moved.length,target.length)
    assert.ok(moved.every((v,i)=>Math.abs(v-target[i])<1e-5),kind+' settles on the same shape')
  }
})

test('a hewn beam is cut to any length and section',()=>{
  const measures={length:3.2,height:.24,width:.16,tenon:.12,mortise:.18}
  const plan=planObject('hewnBeam',{measures,wear:0})
  assert.deepEqual(plan.measures,measures)
  assert.deepEqual(plan.size,[3.2,.24,.16])
  assert.deepEqual(checkPlan(JSON.parse(JSON.stringify(plan))),plan)
  assert.deepEqual(planObject('hewnBeam').size,[2.4,.20,.18],'the catalogue entry keeps its defaults')
  for (const [bad,error] of [[{length:9},RangeError],[{width:'thick'},Error],[{depth:.2},TypeError],[{length:.4,tenon:.2},RangeError],
    [{tenon:.01},RangeError],[{length:.5,mortise:.4},RangeError]]) assert.throws(()=>planObject('hewnBeam',{measures:bad}),error,JSON.stringify(bad))
  assert.throws(()=>planObject('anvilBlock',{measures:{face:1}}),/adjustable/)
  assert.throws(()=>checkPlan({...plan,measures:{...measures,length:12}}),RangeError)
  assert.throws(()=>checkPlan({...plan,size:[2,.24,.16]}),/Size/)
  const pose=describeObject(plan),slot=find(pose,'anchors','mortise').position
  assert.equal(find(pose,'anchors','tenon').role,'joint')
  close(find(pose,'surfaces','top').size[0],3.2-.12)
  for (const lod of ['near','mid','far']) withModel('hewnBeam',{plan:{measures},lod},object=>{
    const box=boundsOf(object)
    for (const i of [0,1,2]) close(box[i+3]-box[i],plan.size[i],.003,lod+' extent '+i)
    const floor=object.parts.find(p=>p.id==='beam.mortise.floor'),tenon=object.parts.filter(p=>p.id.startsWith('beam.tenon.'))
    close(floor.min[1],slot[1],1e-5)
    assert.ok(slot[0]>floor.min[0]&&slot[0]<floor.max[0]&&floor.max[0]-floor.min[0]>.17)
    assert.ok(tenon.length&&Math.max(...tenon.map(p=>p.max[2]))<.16/4,'the tenon is a third of the width')
  })
  // Every surface faces outwards, and the slot faces its own opening.
  withModel('hewnBeam',{plan:{wear:1,measures}},object=>{
    const {index,attributes:{position}}=object.group.children[0].geometry
    const facing=id=>{
      const {first,count}=object.parts.find(p=>p.id===id),sum=[0,0,0]
      for (let i=first;i<first+count;i+=3) {
        const [a,b,c]=[0,1,2].map(j=>{const k=index?index.getX(i+j):i+j;return [position.getX(k),position.getY(k),position.getZ(k)]})
        const u=b.map((v,j)=>v-a[j]),w=c.map((v,j)=>v-a[j])
        for (const j of [0,1,2]) sum[j]+=u[(j+1)%3]*w[(j+2)%3]-u[(j+2)%3]*w[(j+1)%3]
      }
      const k=sum.findIndex(v=>Math.abs(v)===Math.max(...sum.map(Math.abs)))
      return (sum[k]>0?'+':'-')+'xyz'[k]
    }
    for (const [id,side] of Object.entries({'face.0':'+z','top.start':'+y','top.front':'+y','face.4':'-z','face.6':'-y','end.left':'-x','end.right':'+x',
      'tenon.0':'+z','tenon.2':'+y','tenon.end':'+x','mortise.front':'-z','mortise.back':'+z','mortise.left':'+x','mortise.right':'-x','mortise.floor':'+y',
      'check.0.0':'-x','split.0':'+z','split.1':'-z'})) assert.equal(facing('beam.'+id),side,id)
  })
  // Nothing covers the open slot from above.
  withModel('hewnBeam',{plan:{measures}},object=>{
    const hits=object.parts.filter(p=>/top|split/.test(p.id)&&p.min[0]<slot[0]&&p.max[0]>slot[0]&&p.min[2]<0&&p.max[2]>0&&p.min[1]>.1)
    assert.deepEqual(hits.map(p=>p.id),[])
  })
  const paint=wear=>withModel('hewnBeam',{plan:{wear}},object=>object.group.children[0].geometry.attributes.color??object.group.children[0].geometry.attributes.tint)
  const spread=a=>{let s=0;for (let i=0;i<a.count;i++) s+=a.getX(i)-a.getZ(i);return s/a.count}
  assert.ok(spread(paint(0))>spread(paint(1))*1.5,'fresh timber is warmer than weathered timber')
})

test('a wash line spans any lane and keeps its hems above the ground plane',()=>{
  for (const span of [2,4.3,9]) {
    const plan=planObject('washLine',{measures:{span}})
    assert.deepEqual(checkPlan(JSON.parse(JSON.stringify(plan))),plan)
    withModel('washLine',{plan:{measures:{span}}},object=>{
      const box=boundsOf(object)
      close(box[3]-box[0],span,.01)
      assert.ok(box[1]>-.003&&box[1]<.01,'lowest hem '+box[1])
    })
  }
  assert.throws(()=>planObject('washLine',{measures:{span:20}}),RangeError)
})

test('gears mesh at their pitch circles and turn against each other',()=>{
  const plan=planObject('gearPair'),m=plan.measures,[N,n]=m.teeth
  close(m.axisX[1]-m.axisX[0],m.module*(N+n)/2,1e-9,'centre distance')
  close(N/n,m.ratio)
  for (const t of [0,.1,.5,1]) {
    const pose=describeObject(plan,{turn:t})
    close(pose.pinionAngle,-m.ratio*pose.wheelAngle)
    close(dist(find(pose,'anchors','crank').position.slice(0,2).concat(0),[m.axisX[0],m.axisY,0]),m.crank,1e-9)
  }
  // No tooth corner of one wheel may enter the other's outline during a pitch.
  const inside=(p,poly)=>{
    let hit=false
    for (let i=0,j=poly.length-1;i<poly.length;j=i++) {
      const [a,b]=[poly[i],poly[j]]
      if ((a[1]>p[1])!==(b[1]>p[1])&&p[0]<(b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1])+a[0]) hit=!hit
    }
    return hit
  }
  const turn=(points,a,x)=>points.map(([p,q])=>[x+p*Math.cos(a)-q*Math.sin(a),p*Math.sin(a)+q*Math.cos(a)])
  const big=gear(N,m.module,4),small=gear(n,m.module,4)
  for (let i=0;i<12;i++) {
    const a=-i/12*2*Math.PI/N,A=turn(big,a,m.axisX[0]),B=turn(small,Math.PI+Math.PI/n-a*m.ratio,m.axisX[1])
    const depth=(P,Q)=>Math.max(0,...P.filter(p=>inside(p,Q)).map(p=>Math.min(...Q.map((q,k)=>{
      const r=Q[(k+1)%Q.length],d=[r[0]-q[0],r[1]-q[1]],t=Math.max(0,Math.min(1,((p[0]-q[0])*d[0]+(p[1]-q[1])*d[1])/(d[0]**2+d[1]**2)))
      return Math.hypot(p[0]-q[0]-t*d[0],p[1]-q[1]-t*d[1])
    }))))
    const worst=Math.max(depth(A,B),depth(B,A))
    assert.ok(worst<.0006,`step ${i}: teeth overlap by ${worst}`)
  }
})

test('the balance keeps its pans level and trades height between them',()=>{
  const plan=planObject('balanceScale'),level=describeObject(plan),right=describeObject(plan,{tilt:1})
  close(find(level,'anchors','pan.left').position[1],find(level,'anchors','pan.right').position[1])
  assert.ok(find(right,'anchors','pan.right').position[1]<find(right,'anchors','pan.left').position[1]-.05)
  for (const id of ['pan.left','pan.right']) assert.deepEqual(find(right,'anchors',id).direction.map(v=>Math.round(v*1e9)/1e9),[0,1,0])
  assert.ok(find(right,'anchors','pan.right').position[1]>.04,'the low pan clears the base')
})

test('wagon wheels roll without slipping and the hay shows only when loaded',()=>{
  const plan=planObject('ladderWagon'),m=plan.measures,a=describeObject(plan),b=describeObject(plan,{roll:.1})
  const angle=(p,q)=>Math.acos(Math.min(1,dot(p.y,q.y)))
  close(angle(a.rigs.rear,b.rigs.rear)*m.rear,b.travel,1e-6)
  close(angle(a.rigs.front,b.rigs.front)*m.front,b.travel,1e-6)
  withModel('ladderWagon',{},object=>{
    const empty=boundsOf(object)[4]
    object.setState({load:1})
    assert.ok(boundsOf(object)[4]>empty+.1,'a full load rises above the ladders')
    object.setState({load:0})
    close(boundsOf(object)[4],empty)
  })
})

test('the wagon pole swings with the fore-carriage and shortens to a hand bar',()=>{
  const plan=planObject('ladderWagon'),m=plan.measures,left=describeObject(plan,{turn:0}),right=describeObject(plan,{turn:1})
  const tip=o=>find(o,'anchors','drawbar').position
  assert.equal(tip(describeObject(plan))[0],0)
  close(tip(left)[0],-tip(right)[0],1e-9)
  assert.ok(Math.abs(tip(left)[0])>.5&&find(right,'contacts','front.1').position[2]!==m.axles[1])
  const hand=planObject('ladderWagon',{measures:{bar:2.45}})
  close(hand.size[2],4.07,1e-9)
  assert.throws(()=>planObject('ladderWagon',{measures:{bar:9}}),RangeError)
  const ids=options=>withModel('ladderWagon',{plan:options},o=>o.parts.map(p=>p.id))
  assert.ok(ids({}).includes('swingletree.1')&&!ids({}).includes('crossbar'))
  assert.ok(ids({measures:{bar:2.45}}).includes('crossbar')&&!ids({measures:{bar:2.45}}).includes('swingletree.1'))
})

test('farm wood and iron weather with wear and stay fresh without it',()=>{
  const slots=(kind,wear)=>withModel(kind,{plan:{wear}},o=>new Set(o.parts.map(p=>p.slot)))
  for (const kind of ['chickenCoop','ladderWagon']) {
    assert.ok(slots(kind,.7).has('timber')&&slots(kind,.7).has('iron'),kind+' is weathered')
    assert.ok(slots(kind,0).has('wood')&&!slots(kind,0).has('timber'),kind+' is fresh')
  }
  assert.ok(!slots('handPump',.9).has('enamel')&&slots('handPump',.5).has('enamel'))
})

test('split firewood and round logs share one footprint',()=>{
  const split=planObject('logStack'),round=planObject('logStack',{measures:{split:0}})
  assert.deepEqual(split.size,round.size)
  withModel('logStack',{plan:{measures:{split:0}}},object=>{
    const box=boundsOf(object)
    round.size.forEach((v,i)=>assert.ok(box[i+3]-box[i]<=v+.03))
  })
})

test('dray wheels roll forward without slipping and close their loop',()=>{
  const plan=planObject('drayCart'),m=plan.measures,a=describeObject(plan),b=describeObject(plan,{roll:.1})
  const angle=(p,q)=>Math.acos(Math.min(1,dot(p.y,q.y)))
  close(angle(a.rigs.rear,b.rigs.rear)*m.rear,b.travel,1e-6)
  close(angle(a.rigs.front,b.rigs.front)*m.front,b.travel,1e-6)
  assert.ok(b.rigs.rear.y[0]>0&&b.rigs.front.y[0]>0,'the top of each wheel moves towards the pole')
  close(Math.round(m.rear/m.front*10),m.rear/m.front*10,1e-9)
  const right=describeObject(plan,{turn:1}),eye=find(right,'anchors','pole').position,axle=m.axles[1]
  assert.ok(eye[2]>1&&find(a,'anchors','pole').position[2]===0,'turn 1 points the pole to the right')
  close(Math.hypot(eye[0]-axle,eye[2]),m.pole-.12-axle,1e-9)
  for (const s of [-1,1]) assert.ok(find(right,'contacts','front.'+s).position[0]!==axle,'the front wheels swing with it')
})

test('the kettle rises on its chain below the lashing',()=>{
  const kettle=planObject('kettleTripod'),m=kettle.measures
  close(find(describeObject(kettle,{raise:1}),'anchors','mouth').position[1]-find(describeObject(kettle),'anchors','mouth').position[1],m.travel)
  assert.ok(find(describeObject(kettle,{raise:1}),'anchors','mouth').position[1]<m.apex-.2,'the pot stays below the lashing')
})

test('the glass lid lifts clear of the case',()=>{
  const box=planObject('displayCase'),open=describeObject(box,{lid:1})
  assert.ok(find(open,'anchors','lid').position[1]>box.measures.top+.4)
  close(open.lidAngle,box.measures.travel)
})

test('fill controls move the soil and count the apples',()=>{
  const bucket=planObject('digBucket')
  assert.ok(describeObject(bucket,{fill:1}).level>describeObject(bucket,{fill:.2}).level)
  assert.equal(describeObject(planObject('appleBasket'),{fill:.5}).count,10)
  withModel('appleBasket',{},object=>{
    const mesh=object.group.children.find(c=>c.isMesh&&c.geometry.drawRange.count!==Infinity)
    object.setState({fill:.5})
    const half=object.group.children.map(c=>c.geometry?.drawRange.count)
    object.setState({fill:0})
    assert.ok(object.group.children.some((c,i)=>c.geometry?.drawRange.count<half[i]||!c.visible),'an empty basket draws no apples')
    assert.ok(mesh||half.some(Number.isFinite))
  })
})

test('lights offer one mount for every bulb',()=>{
  const plan=planObject('festoonLights'),pose=describeObject(plan)
  assert.equal(pose.anchors.filter(a=>a.id.startsWith('bulb.')).length,plan.measures.bulbs)
  withModel('festoonLights',{},object=>{
    for (let i=0;i<plan.measures.bulbs;i++) {
      const p=object.parts.find(p=>p.id==='bulb.'+i),a=find(pose,'anchors','bulb.'+i).position
      assert.ok(a.every((v,k)=>v>=p.min[k]&&v<=p.max[k]),'the anchor sits inside bulb '+i)
    }
  })
})

test('both dials of the post clock show the same time clockwise',()=>{
  const plan=planObject('postClock')
  // Half past four, read by someone who faces the dial.
  const pose=describeObject(plan,{time:4.5/12})
  close(pose.hours,4.5)
  for (const [side,s] of [['front',1],['rear',-1]]) for (const [hand,turns] of [['Hour',4.5/12],['Minute',.5]]) {
    const tip=pose.rigs[side+hand].y,a=turns*2*Math.PI
    close(tip[0]*s,Math.sin(a),1e-9,side+hand)
    close(tip[1],Math.cos(a),1e-9,side+hand)
  }
})

test('trunk lid and clock dials face outwards',()=>{
  // Area-weighted normal of one part, from its triangles.
  const facing=(object,id)=>{
    const part=object.parts.find(p=>p.id===id),n=[0,0,0]
    object.group.traverse(mesh=>{
      if (!mesh.isMesh||!mesh.geometry.index) return
      const {position}=mesh.geometry.attributes,index=mesh.geometry.index
      if (part.first+part.count>index.count) return
      const at=i=>[0,1,2].map(k=>position.getComponent(index.getX(i),k)),sum=[0,0,0]
      const low=[Infinity,Infinity,Infinity],high=[-Infinity,-Infinity,-Infinity]
      for (let i=part.first;i<part.first+part.count;i+=3) {
        const [a,b,c]=[at(i),at(i+1),at(i+2)],u=b.map((v,k)=>v-a[k]),v=c.map((v,k)=>v-a[k])
        for (const p of [a,b,c]) p.forEach((q,k)=>{low[k]=Math.min(low[k],q);high[k]=Math.max(high[k],q)})
        for (let k=0;k<3;k++) sum[k]+=u[(k+1)%3]*v[(k+2)%3]-u[(k+2)%3]*v[(k+1)%3]
      }
      if (low.every((v,k)=>Math.abs(v-part.min[k])<1e-6)&&high.every((v,k)=>Math.abs(v-part.max[k])<1e-6)) sum.forEach((v,k)=>{n[k]=v})
    })
    return n
  }
  withModel('travelTrunk',{},object=>{
    assert.ok(facing(object,'lid')[1]>.1)
    assert.ok(facing(object,'lid.end.1')[0]>.01)
    assert.ok(facing(object,'lid.end.-1')[0]<-.01)
  })
  withModel('postClock',{},object=>{
    assert.ok(facing(object,'dial.front')[2]>.1)
    assert.ok(facing(object,'dial.rear')[2]<-.1)
  })
})

test('the trolley rolls without slipping and bench seats sit on the slats',()=>{
  const cart=planObject('luggageTrolley'),m=cart.measures,q=describeObject(cart,{roll:.25})
  close(q.travel,Math.PI/2*m.radius)
  // Rolling towards +X carries the top of the wheel forwards.
  close(q.rigs.front.y[0],1,1e-9)
  withModel('platformBench',{},object=>{
    const seats=object.anchors.filter(a=>a.role==='seat')
    assert.equal(seats.length,6)
    for (const a of seats) assert.ok(object.parts.some(p=>p.id.startsWith('seat.')&&a.position[2]>=p.min[2]-.02&&a.position[2]<=p.max[2]+.02&&Math.abs(p.max[1]-a.position[1])<.003),a.id)
  })
})

test('the open cab rolls without slipping and its hood rises over the seat',()=>{
  const cab=planObject('openCab'),m=cab.measures,q=describeObject(cab,{roll:.25})
  close(q.travel,Math.PI/2*m.rear)
  // Rolling towards +Z carries the top of every wheel forwards.
  close(q.rigs.rear.y[2],1,1e-9)
  assert.ok(q.rigs.front.z[1]<0)
  const top=state=>withModel('openCab',{plan:{state}},object=>boundsOf(object)[4])
  assert.ok(top({hood:0})<1.3,'folded hood stays low')
  const high=top({hood:1})
  assert.ok(high>m.seat+.9&&high<2,'raised hood clears a seated passenger')
  // Neighbouring shells overlap at every opening, so no gap appears.
  assert.ok(m.spread<m.fold[1]-m.fold[0])
  for (const s of ['-1','1']) close(find(describeObject(cab),'anchors','seat.'+s).position[1],m.seat)
})

test('the closed cab opens its door forwards and shares the undercarriage',()=>{
  const cab=planObject('closedCab'),m=cab.measures,open=planObject('openCab').measures
  for (const k of ['rear','front','axles','track','shaft']) assert.deepEqual(m[k],open[k],k)
  close(describeObject(cab,{roll:.5}).travel,Math.PI*m.rear)
  const handle=o=>find(describeObject(cab,{open:o}),'anchors','door').position
  close(handle(0)[0],m.width+.03,1e-9)
  assert.ok(handle(1)[0]>m.width+.4,'the door swings outwards')
  assert.ok(handle(1)[2]>handle(0)[2],'and towards the box')
  // Upholstery and seat stay inside the panels.
  withModel('closedCab',{},object=>{
    for (const part of object.parts.filter(p=>/^(seat|lining|back.lining|ceiling)/.test(p.id))) {
      assert.ok(part.min[2]>=m.body[0]&&part.max[2]<=m.body[1],part.id+' z')
      assert.ok(part.max[0]<m.width&&part.min[0]>-m.width,part.id+' x')
    }
  })
})

test('the ice cart rolls without slipping and its lid comes to rest beside the can',()=>{
  const cart=planObject('iceCart'),m=cart.measures,lid=state=>describeObject(cart,{lid:state}).rigs.lid.origin
  close(describeObject(cart,{roll:.25}).travel,Math.PI/2*m.radius)
  assert.ok(lid(.5)[1]>lid(0)[1]+.05,'the lid clears the collar')
  close(lid(1)[1],m.top+.040)
  const cans=[0,1,2].map(i=>find(describeObject(cart),'anchors','can.'+i).position)
  for (const [x,,z] of cans) assert.ok(Math.hypot(lid(1)[0]-x,lid(1)[2]-z)>2*m.can+.04,'the open lid covers no can')
  assert.ok(lid(1)[0]+m.can<m.box[0],'the open lid stays on the board')
})

test('the automat drawer and the weighing hand follow their controls',()=>{
  const box=planObject('coinAutomat')
  close(describeObject(box,{pull:1}).rigs.drawer.origin[2]-describeObject(box,{pull:0}).rigs.drawer.origin[2],box.measures.travel)
  const scale=planObject('personScale'),q=describeObject(scale,{load:.25})
  close(q.kilograms,30)
  // A quarter turn clockwise, seen from the front, points the hand to +X.
  close(q.rigs.hand.y[0],1,1e-9)
  const stand=find(q,'anchors','stand')
  withModel('personScale',{},object=>close(object.parts.find(p=>p.id==='plate').max[1],stand.position[1],.003))
})

test('boats report their waterline and keep their floors above it',()=>{
  for (const kind of collections.watercraft[1]) {
    const plan=planObject(kind),loads=controls[kind]?.includes('load')?[0,.5,1]:[undefined]
    let last=0
    for (const load of loads) {
      const pose=describeObject(plan,load===undefined?{}:{load}),line=find(pose,'anchors','waterline')
      assert.deepEqual(line.position,[0,pose.draught,0],kind)
      assert.ok(pose.draught>last,kind+' sinks with its load')
      last=pose.draught
      for (const deck of pose.surfaces) assert.ok(deck.position[1]>pose.draught+.01,kind+' / '+deck.id+' stays dry')
      withModel(kind,{lod:'near'},object=>{
        for (const part of object.parts.filter(p=>/^(floor|footing|deck)/.test(p.id))) assert.ok(part.min[1]>pose.draught,kind+' / '+part.id)
      })
    }
  }
})

test('hull skins of the river boat face the right way',()=>{
  withModel('riverBoat',{},({group})=>{
    group.updateMatrixWorld(true)
    const hit=(from,to)=>Math.abs(new Raycaster(new Vector3(-.7,.45,from),new Vector3(0,0,to)).intersectObject(group,true)[0].point.z)
    for (const z of [-1,1]) assert.ok(hit(2*z,-z)-hit(0,z)>.015,'the planking lies outside of the lining')
  })
})

test('the barge lowers its mast between shelter and rails with taut stays',()=>{
  withModel('riverBarge',{},object=>{
    const top=()=>find(object,'anchors','masthead').position
    assert.ok(top()[1]>9.5)
    for (const mast of [1,.7,.35,0]) {
      object.setState({mast})
      object.group.updateMatrixWorld(true)
      const {rigs,stay}=object.pose,mesh=object.group.getObjectByName('stay/'+object.parts.find(p=>p.rig==='stay').slot)
      // The rope mesh spans one metre and ends at the hounds.
      const end=[0,1,2].map(k=>rigs.stay.origin[k]+rigs.stay.y[k]*stay),hounds=[0,1,2].map(k=>rigs.mast.origin[k]+rigs.mast.y[k]*7.9)
      assert.ok(dist(end,hounds)<1e-6,'stay reaches the hounds at '+mast)
      const box=new Box3().setFromObject(mesh,true)
      close(box.max.y,Math.max(end[1],rigs.stay.origin[1]),.05,'drawn stay')
    }
    const down=top()
    assert.ok(down[0]<-3&&down[0]>-4.5&&down[1]>1.5&&down[1]<2.4,'the tip rests short of the shelter '+down)
  })
})

test('cargo appears in steps without rebuilding the vehicle',()=>{
  for (const kind of ['cargoPunt','riverBarge','towBarge','handDray','drayCart']) withModel(kind,{lod:'mid'},object=>{
    const count=()=>object.group.children.filter(m=>m.name.startsWith('load/')&&m.visible).reduce((n,m)=>n+Math.min(m.geometry.index.count,m.geometry.drawRange.count),0)
    const steps=[0,.25,.5,.75,1].map(load=>{object.setState({load});return count()})
    assert.equal(steps[0],0,kind+' starts empty')
    steps.slice(1).forEach((n,i)=>assert.ok(n>steps[i],kind+' gains cargo '+steps))
  })
})

test('the harness clears the documented horse and hooks onto the dray',()=>{
  for (const build of [0,.5,1]) for (const lod of ['near','far']) withModel('draughtHarness',{lod,plan:{measures:{build}}},object=>{
    const {body}=harnessOf(object.plan.measures),part=id=>find(object,'parts',id)
    const under=Math.min(...[2.9,Math.PI].map(a=>ringAt(body.girth,a)[1]))
    assert.ok(part('girth').min[1]<under,'girth passes below the barrel')
    assert.ok(part('girth').min[1]>under-.03,'girth lies close')
    assert.ok(part('pad').max[1]>ringAt(body.girth,0)[1]+.01,'pad lies on the back')
    assert.ok(part('breeching').min[0]<body.seat.at[0]-body.seat.ring[0],'breeching runs behind the quarters')
    // Taut or dropped, the traces keep their length and reach the ground or the hitch.
    for (const hitch of [0,.5,1]) {
      object.setState({hitch})
      const h=find(object.pose,'anchors','hitch').position,{loop}=harnessOf(object.plan.measures)
      close(Math.hypot(h[0]-loop[0],h[1]-loop[1]),object.plan.measures.trace+.05,1e-6,'trace length')
      assert.equal(object.pose.contacts.some(c=>c.active),hitch===0,'swingletree lies down only when dropped')
    }
    const cart=describeObject(planObject('drayCart')),eye=find(cart,'anchors','hitch.1').position
    close(find(object.pose,'anchors','hitch').position[1],eye[1],1e-6,'hitch height')
    assert.ok(Math.abs(eye[2])>object.plan.size[2]/2,'both horses clear the pole')
  })
  assert.throws(()=>planObject('draughtHarness',{measures:{build:1.1}}),RangeError)
})

test('farm carts tip and roll about their axles',()=>{
  const barrow=planObject('woodenBarrow'),b=barrow.measures,lifted=describeObject(barrow,{lift:1,roll:.25})
  close(lifted.travel,Math.PI/2*b.radius)
  close(find(lifted,'anchors','axle').position[1],b.radius)
  assert.ok(find(lifted,'anchors','grip.1').position[1]>b.grip[1]+.3)
  assert.ok(lifted.contacts.filter(c=>c.id.startsWith('leg.')).every(c=>!c.active&&c.position[1]>.1))
  const cart=planObject('dungCart'),flat=describeObject(cart),tipped=describeObject(cart,{tip:1})
  assert.ok(find(tipped,'anchors','tail').position[1]<find(flat,'anchors','tail').position[1]-.4)
  assert.deepEqual(tipped.rigs.tail.y,[0,1,0],'the tailboard hangs plumb')
  assert.deepEqual(find(tipped,'anchors','shaft.1'),find(flat,'anchors','shaft.1'))
})

test('leaned and hung tools change from ground to wall contacts',()=>{
  for (const kind of ['tineHarrow','dungFork','hayRake']) {
    const pose=describeObject(planObject(kind),{stand:1}),active=pose.contacts.filter(c=>c.active)
    const wall=active.filter(c=>c.role==='wall'),ground=active.filter(c=>c.role==='ground')
    assert.ok(wall.length&&ground.length,kind)
    for (const c of ground) close(c.position[1],0,.004,kind+' '+c.id)
    assert.ok(wall.every(w=>w.position[1]>.9&&ground.every(g=>w.position[2]<g.position[2]-.1)),kind+' leans towards -Z')
    // Nothing reaches through the wall it leans on.
    withModel(kind,{},object=>{object.setState({stand:1});assert.ok(boundsOf(object)[2]>wall[0].position[2]-.012,kind)})
  }
  const hung=describeObject(planObject('scythe'),{hang:1}).contacts.filter(c=>c.active)
  assert.deepEqual(hung.map(c=>c.role),['hook'])
  assert.ok(hung[0].position[1]>1.4)
})

test('the well crank pays out as much rope as the bucket travels',()=>{
  const plan=planObject('drawWell'),m=plan.measures,a=describeObject(plan,{wind:0}),b=describeObject(plan,{wind:1})
  close((b.crankAngle-a.crankAngle)*(m.drumRadius+m.rope),m.travel)
  close(b.ropeEnd-a.ropeEnd,m.travel)
  close(find(b,'anchors','bail').position[1],b.ropeEnd)
  assert.ok(b.rigs.bucket.origin[1]>m.rim,'the bucket clears the coping')
  // Raising turns the side with the rope upwards.
  assert.ok(describeObject(plan,{wind:.1}).rigs.drum.z[1]>a.rigs.drum.z[1])
})

test('the saw follows its kerf and the trough holds its level',()=>{
  const buck=planObject('sawBuck'),m=buck.measures
  close(describeObject(buck,{cut:0}).cutY,m.logY+m.radius)
  assert.ok(describeObject(buck,{cut:1}).cutY>m.logY-m.radius,'a sliver holds the last cut')
  withModel('waterTrough',{},object=>{
    const water=object.group.children.find(c=>c.userData.rig==='water')
    for (const fill of [.2,1]) {
      const pose=object.setState({fill}),box=water.geometry.boundingBox
      close(box.max.y,pose.level,1e-6);close(box.min.y,pose.level,1e-6)
      assert.ok(pose.level<object.plan.measures.rim)
    }
    object.setState({fill:0})
    assert.equal(water.visible,false)
  })
})

test('the skin writer closes seams, places frames and trims at the floor',()=>{
  const added=[]
  const b={plan:{seed:3,style:{wear:.5}},batches:new Map(),lod:'near',detail:n=>n,add:(id,slot,geometry,o)=>added.push({id,slot,geometry,o})}
  const w=new Writer(b,{slots:{wood:['wood',1]}})
  w.frame=new Matrix4().makeTranslation(0,1,0)
  w.sweep('pole','wood',0x8d6c47,[[0,0,0],[0,.5,0],[0,1,0]],.1,{n:12})
  assert.equal(added[0].id,'pole')
  for (const {geometry} of added) {
    assert.ok(geometry instanceof BufferGeometry)
    geometry.computeBoundingBox()
    assert.ok(geometry.boundingBox.min.y>=1-1e-6&&geometry.boundingBox.max.y<=2+1e-6)
    const n=geometry.attributes.normal
    for (let i=0;i<n.count;i++) close(Math.hypot(n.getX(i),n.getY(i),n.getZ(i)),1,1e-4,'unit normal')
  }
  w.frame=null
  w.floor=0
  added.length=0
  w.skin('slab','wood',0xffffff,1,1,(u,v)=>[u,v-.5,0,u,v,1])
  added[0].geometry.computeBoundingBox()
  close(added[0].geometry.boundingBox.min.y,0)
  assert.ok(new Color(0xffffff).r===1&&added[0].geometry.attributes.color,'colours travel with the skin')
})

test('a hitched cart folds its prop away and rolls on its wheels',()=>{
  for (const [kind,radius,forward] of [['handDray',.52,0],['dungCart',.60,2],['travellingGig',.66,2]]) {
    const plan=planObject(kind),parked=describeObject(plan),road=describeObject(plan,{hitched:1,roll:.01})
    const prop=pose=>pose.contacts.find(c=>c.id==='prop').active
    assert.ok(prop(parked)&&!prop(road),kind)
    assert.ok(Math.abs(road.travel-.01*2*Math.PI*radius)<1e-9,kind)
    // The lowest point of the wheel moves backwards while the cart goes forward.
    const f=road.rigs.wheels,foot=f.origin[forward]-(kind==='travellingGig'?radius:0)*f.y[forward]
    assert.ok(foot<0,kind+' rolls the wrong way')
    withModel(kind,{lod:'mid'},object=>{
      object.setState({hitched:1});object.group.updateMatrixWorld(true)
      const low=new Box3()
      object.group.traverse(mesh=>{if (mesh.isMesh&&mesh.name.startsWith('prop/')) low.expandByObject(mesh,true)})
      assert.ok(low.min.y>.4,kind+' prop hangs at '+low.min.y)
    })
  }
})

test('hall fittings take their measures and reject what cannot be built',()=>{
  const sizes=[['timetableFrames',{leaves:2,leaf:.9,angle:1.1}],['timetableFrames',{leaves:3,leaf:.5,angle:.1}],['ribRadiator',{sections:4,height:.5,hood:0}],['ribRadiator',{sections:30,height:1.2}],
    ['barCounter',{length:1.2}],['barCounter',{length:7}],['wheelChandelier',{radius:.3,lamps:3,drop:1.3}],['wheelChandelier',{radius:1.1,lamps:16,drop:6}],['ticketCupboard',{press:0}],['goodsLift',{rise:2.4}],['goodsLift',{rise:7}]]
  for (const [kind,measures] of sizes) for (const lod of ['near','far']) withModel(kind,{lod,measures},object=>{
    const size=new Box3().setFromObject(object.group,true).getSize(new Vector3()).toArray()
    size.forEach((v,i)=>assert.ok(Math.abs(v-object.plan.size[i])<.03,kind+' '+JSON.stringify(measures)+' '+lod+' axis '+i+': '+v+' for '+object.plan.size[i]))
  })
  for (const [kind,measures] of [['timetableFrames',{leaves:2.5}],['ribRadiator',{sections:3}],['barCounter',{length:9}],['wheelChandelier',{lamps:16,radius:.3}],['goodsLift',{rise:1}]])
    assert.throws(()=>planObject(kind,{measures}),RangeError,kind+' '+JSON.stringify(measures))
})

test('the goods lift keeps its gates locked away from the platform',()=>{
  const plan=planObject('goodsLift'),m=plan.measures,at=state=>describeObject(plan,state)
  const [low,high]=[at({lift:0,gate:1}),at({lift:1,gate:1})]
  assert.ok(low.gates[0]>1.5&&low.gates[1]===0,'only the lower gate opens below')
  assert.ok(high.gates[1]>1.5&&high.gates[0]===0,'only the upper gate opens above')
  assert.deepEqual(at({lift:.5,gate:1}).gates,[0,0])
  close(high.height-low.height,m.rise)
  close(high.rigs.car.origin[1]+high.rigs.weight.origin[1],0,1e-9,'the counterweight balances the platform')
})

test('the chandelier lights lamp after lamp',()=>{
  const plan=planObject('wheelChandelier')
  assert.deepEqual([0,.5,1].map(light=>describeObject(plan,{light}).burning),[0,4,8])
  for (const lod of ['near','mid','far']) withModel('wheelChandelier',{lod},object=>{
    const glowing=light=>{
      object.setState({light})
      let n=0
      object.group.traverse(c=>{if (c.isMesh&&c.userData.rig==='lit'&&c.visible) {const g=c.geometry,r=g.drawRange.count;n+=Math.min(r,g.index?g.index.count:g.attributes.position.count)}})
      return n
    }
    const full=glowing(1)
    assert.ok(full>0);assert.equal(glowing(0),0,lod+' is dark');close(glowing(.5),full/2,1e-9,lod)
  })
})

test('town square pieces take their measures and reject what cannot be built',()=>{
  const sizes=[['dialClock',{radius:.15}],['dialClock',{mount:1,faces:2,numerals:1}],['dialClock',{mount:1,radius:1.2,reach:1.5}],['dialClock',{mount:2,faces:2,drop:4}],
    ['arcLamp',{height:5,reach:2.2,arms:2}],['arcLamp',{height:16,reach:.7}],['newsKiosk',{sides:6}],['newsKiosk',{sides:7,roof:.5}],['newsKiosk',{sides:16,diameter:4,height:5}],['newsKiosk',{diameter:1.9,height:3.4,roof:0,stock:0,words:0}]]
  for (const [kind,measures] of sizes) for (const lod of ['near','far']) withModel(kind,{lod,plan:{measures}},object=>{
    const box=boundsOf(object)
    assert.ok(Math.abs(box[1])<.0015,kind+' '+JSON.stringify(measures)+' stands on its lowest point')
    object.plan.size.forEach((v,i)=>close(box[i+3]-box[i],v,.02,kind+' '+JSON.stringify(measures)+' '+lod+' axis '+i))
  })
  for (const [kind,measures] of [['dialClock',{faces:2}],['dialClock',{mount:.5}],['dialClock',{radius:2}],['arcLamp',{arms:3}],['newsKiosk',{sides:7.5}],['newsKiosk',{sides:16,diameter:1.9}]])
    assert.throws(()=>planObject(kind,{measures}),RangeError,kind+' '+JSON.stringify(measures))
})

test('dial clocks read clockwise on every mount and face',()=>{
  // Half past four, read by someone who faces the dial.
  for (const measures of [{},{mount:1,faces:2},{mount:2,faces:2}]) {
    const plan=planObject('dialClock',{measures}),pose=describeObject(plan,{time:4.5/12})
    close(pose.hours,4.5)
    for (const side of ['front','rear'].slice(0,plan.measures.faces)) {
      const {direction:n}=find(pose,'anchors','dial.'+side),right=[n[2],0,-n[0]]
      if (measures.mount===1) close(Math.abs(n[0]),1,1e-9,'a projecting dial faces along the wall')
      for (const [hand,turns] of [['Hour',4.5/12],['Minute',.5]]) {
        const tip=pose.rigs[side+hand].y,a=turns*2*Math.PI
        close(dot(tip,right),Math.sin(a),1e-9,side+hand);close(tip[1],Math.cos(a),1e-9,side+hand)
      }
    }
  }
})

test('the arc lamp fills its globes with light and names their centres',()=>{
  for (const arms of [1,2]) {
    const plan=planObject('arcLamp',{measures:{arms}}),pose=describeObject(plan,{light:.5})
    close(pose.brightness,.5);assert.equal(pose.anchors.filter(a=>a.id.startsWith('lamp.')).length,arms)
    for (const lod of ['near','mid','far']) withModel('arcLamp',{lod,plan:{measures:{arms}}},object=>{
      const lit=light=>{object.setState({light});return object.group.children.filter(c=>c.isMesh&&c.visible&&c.userData.rig?.startsWith('lit.')).map(c=>Math.min(c.geometry.drawRange.count,c.geometry.index.count))}
      assert.deepEqual(lit(0),[],lod+' is dark')
      const full=lit(1),half=lit(.5);assert.equal(full.length,arms)
      full.forEach((n,i)=>assert.ok(Math.abs(half[i]/n-.5)<.08,lod+' half light'))
      for (let i=0;i<arms;i++) {const globe=object.parts.find(p=>p.id==='globe.'+i),a=find(pose,'anchors','lamp.'+i).position;assert.ok(a.every((v,k)=>v>globe.min[k]&&v<globe.max[k]),'the anchor sits inside globe '+i)}
    })
  }
})

test('kiosk stays keep their length and slide on the rails',()=>{
  for (const sides of [6,8,12]) {
    const plan=planObject('newsKiosk',{measures:{sides}}),wall=plan.measures.diameter/2*Math.cos(Math.PI/sides)
    let rod
    for (const open of [0,.3,.7,1]) {
      const pose=describeObject(plan,{open}),{y,origin}=pose.rigs['stay.0'],free=find(pose,'anchors','shutter.0').position
      // The lower end returns to the plane of the rail, whatever the angle of the shutter.
      const length=(origin[2]-(wall-.004))/(y[2]||1)
      if (open) {rod??=length;close(length,rod,1e-9,'open '+open)}
      assert.ok(free[1]>plan.measures.counter-.001,'the shutter clears the counter')
      if (open===1) assert.ok(free[1]>1.8,'people pass below the raised shutter')
    }
  }
})

test('period lamps take their measures and carry a light anchor inside every lamp',()=>{
  for (const [kind,measures] of [['gasLantern',{height:2.8}],['gasLantern',{height:5.5}],['latticeLamp',{height:30,plinth:1.6,reach:2.4}],['latticeLamp',{height:12.6,plinth:.15,reach:1.2}],['deskLamp',{height:.75,width:.9,depth:.7}],['deskLamp',{height:.42,width:.32,depth:.28}]])
    for (const lod of ['near','mid','far']) withModel(kind,{lod,plan:{measures}},object=>{
      const box=boundsOf(object);assert.ok(Math.abs(box[1])<.0015)
      object.plan.size.forEach((v,i)=>close(box[i+3]-box[i],v,.02,kind+' '+JSON.stringify(measures)+' '+lod+' axis '+i))
    })
  assert.throws(()=>planObject('latticeLamp',{measures:{height:12.6,plinth:1.6}}),RangeError,'the mast must clear the cage')
  assert.throws(()=>planObject('gasLantern',{measures:{height:9}}),RangeError)
  const pose=describeObject(planObject('latticeLamp')),lights=pose.anchors.filter(a=>a.id.startsWith('light.'))
  assert.equal(lights.length,4)
  withModel('latticeLamp',{},object=>{
    const bulbs=object.parts.filter(p=>p.id.startsWith('bulb.'));assert.equal(bulbs.length,4)
    for (const a of lights) assert.ok(bulbs.some(p=>a.position.every((v,k)=>v>p.min[k]&&v<p.max[k])),a.id+' sits inside a bulb')
  })
})
