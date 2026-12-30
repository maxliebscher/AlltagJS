import { Vector3 } from 'three'
import { frame, offset, rad } from './stage.mjs'
import { carpentry, hall } from './hall.mjs'

// All dimensions in metres. Yaw is in degrees, towards +X from +Z.
// Coordinates on a work surface are relative to its centre.
export function dress(stage) {
  const { get, put } = stage
  const wood = carpentry(stage)
  const { block, beam, bench, rack } = wood
  const floor = hall(wood)
  const stand = (kind,x,z,yaw=0,pitch=0) => put(floor,kind,x-floor.x,z-floor.z,yaw,pitch)
  const place = rows => rows.forEach(row => stand(...row))

  function surface(prop, name='top') {
    const {model,local} = get(prop.kind)
    const {size:[w,d],position:[x,y,z]} = model.surfaces.find(s => s.id === name)
    const t = local.elements
    return { ...offset(prop,x+t[12],z+t[14]), w,d, top:name === 'top' ? prop.top : prop.bottom+y+t[13], parent:prop,
      id:prop.id+'/'+name }
  }

  // Group by use, break runs where a prop master would leave a handhold.
  function row(deck, list, z=0, x=0, gap=.055) {
    const items = list.split(' ').map((word,i) => {
      if (word === '|') return {width:.14}
      const [kind,degrees] = word.split(':')
      const a = Number(degrees ?? [-5,9,-12,4,0,13,-8][i%7])
      const {w,d} = get(kind)
      return { kind, a, width:Math.abs(w*Math.cos(rad(a))) + Math.abs(d*Math.sin(rad(a))) }
    })
    let start = x - (items.reduce((sum,p) => sum+p.width,0) + gap*(items.length-1))/2
    for (const [i,{kind,a,width}] of items.entries()) {
      if (kind) put(deck,kind,start+width/2,z+[0,.011,-.013,.018,-.015][i%5],a)
      start += width+gap
    }
  }

  function shelves(x,z,angle,w,d,stock,closed=false) {
    const decks = rack(frame(x,z,angle),w,d,stock.map(r => r[0]),closed)
    stock.forEach(([,list,...details],i) => row(decks[i],list,...details))
    return decks
  }

  // A board of tools on individual shallow ledges. Flat tools turn up
  // around X so that their faces and moving jaws can be seen from the aisle.
  function board(at,w,h,rows,finish='board') {
    block(offset(at,0,-.037),w,.074,0,h,finish,.004)
    for (const s of [-1,1]) {
      block(offset(at,s*(w/2-.055),-.128),.094,.12,0,h+.075,'pine')
      block(offset(at,s*(w/2-.055),-.36),.098,.39,0,.088,'joist')
    }
    block(offset(at,0,-.061),w+.08,.19,h,h+.047,'shelf',.004)
    for (const [y,list,pitch=90,gap=.054,shift=0] of rows) {
      const tools = list.split(' ').map(kind => get(kind,pitch))
      const length = tools.reduce((a,t) => a+t.w,0)+gap*(tools.length-1)
      if (length>w) throw Error('Board too short for ' + list + ' by ' + (length-w).toFixed(3))
      let x = -length/2+shift
      for (const tool of tools) {
        const d = tool.d+.017, holder = offset(at,x+tool.w/2,d/2)
        const shelf = block(holder,tool.w+.012,d,y-.026,y,'pine')
        put(shelf,tool.kind,0,-.0085,0,pitch)
        block(offset(holder,0,d/2-.005),tool.w+.012,.01,y,y+.018,'brass')
        if (pitch===90 || pitch<0) {
          const high=y+tool.h*.62
          for (const s of [-1,1])
            block(offset(holder,s*(tool.w/2+.006),0),.009,d,high,high+.012,'brass')
          block(offset(holder,0,d/2-.004),tool.w+.02,.008,high,high+.012,'brass')
        }
        x += tool.w+gap
      }
    }
  }

  // One uninterrupted centre aisle between the two sorting benches.
  const left = bench(frame(-1.611,10.318,20),2.18,.934,1.052,'shelf',['oak','chestnut','oak','ash','stained'])
  put(left,'gearPair',.613,-.151,-11)
  put(left,'typewriter',-.025,-.054,-8)
  put(left,'handLantern',-.452,-.026,15)
  put(left,'secateurs',.666,.249,-76)
  put(left,'spectacles',.327,.174,19)
  put(left,'foldedNewspaper',-.689,.255,-12)
  put(left,'letterSet',-.208,.307,8)
  put(left,'bookPile',-.914,-.162,8)
  put(left,'lunchPail',-.658,-.031,12)
  put(left,'boundBook',-.931,.16,7)
  put(left,'paperBag',-.555,-.288,-8)
  put(left,'roomKey',.125,.349,-23,180)
  const right = bench(frame(1.992,10.544,-28),2.436,1.086,.917,'beech',['ash','oak','ash','chestnut','oak','stained'])
  put(right,'balanceScale',-.817,-.072,7)
  put(right,'appleBasket',-.181,-.244,4)
  put(right,'coffeePot',.125,.192,217)
  put(right,'kettle',.462,-.119,32)
  put(right,'mug',-.154,.32,48)
  put(right,'apple',-.762,.122)
  put(right,'apple',-.866,.155)
  put(right,'apple',-.799,.209)
  put(right,'apple',-.621,.274)
  put(right,'stonewareCrock',.947,-.275)
  put(right,'enamelBowl',.794,.208,-4)
  put(right,'butterDish',.411,.327,19)
  put(right,'teaCan',.139,-.293,21)
  put(right,'honeyPot',-.398,.211,11)
  put(right,'bailJar',-.529,.355,-19)
  put(right,'measuringJug',1.076,.108,-32)
  put(right,'tastingCup',-.137,.079,-8)

  // Keep the pipe and the room key apart behind the spinning top.
  const desk = bench(frame(-1.036,1.111,18),2.08,1.17,1.018,'shelf')
  put(desk,'pocketWatch',.3175,.3384,-30)
  put(desk,'telegraphKey',.317,.14,-7)
  put(desk,'deskLamp',.108,-.338,0)
  put(desk,'chessBoard',.719,-.107,-6)
  put(desk,'playingCards',.741,.249,-12)
  put(desk,'spinningTop',.094,.289)
  put(desk,'messagePad',-.167,.217,14)
  put(desk,'tobaccoPipe',-.041,.004,12)
  put(desk,'bookPile',-.721,-.196,7)
  put(desk,'openBook',-.659,.179,-15)
  put(desk,'deskBell',-.326,-.077)
  put(desk,'roomKey',.324,-.063,7,180)

  // The two saddles meet the continuous flat keel. No bounding box of
  // either trestle extends up into the strakes.
  const boat = frame(-.448,-1.49,-14)
  const saddles = [-1.34,1.24].map(x => {
    const t = offset(boat,x,0)
    for (const s of [-1,1]) {
      block(offset(t,0,s*.47),.136,.119,0,.56,'joist',.004)
      block(offset(t,0,s*.47),.37,.158,0,.065,'pine')
    }
    block(t,.093,1.03,.22,.33,'pine')
    return block(t,.194,1.32,.56,.683,'pine',.004)
  })
  put({...boat, id:'trestles', pieces:saddles, top:saddles[0].top},'rowingBoat')

  place([
    ['tramMotorCar',-5.798,-6.217,55], ['travellingCoach',2.564,-5.654,-65],
    ['postClock',-1.11,-4.86,17], ['gasLantern',-6.83,-.625,18],
    ['parkLantern',6.37,-2.61], ['postcardStand',.797,.484,13],
    ['newsKiosk',.148,-10.98,-13], ['motorLandaulet',-4.1,-10.46,63],
    ['handPump',-1.43,3.422,62], ['dripCan',-1.48,2.52,10],
    ['roadsterBicycle',-4.207,.397,-104], ['luggageTrolley',-3.72,7.63,19],
    ['travelTrunk',-2.13,7.79,-13], ['suitcase',-2.53,7.21,17],
    ['gladstoneBag',-1.52,7.17,-17], ['hatBox',-1.3,8.17],
    ['steamerRug',-1.99,8.41,12], ['clothBundle',-2.91,8.64,-11],
    ['iceCart',3.698,3.453,-51], ['handcart',3.103,7.01,17],
    ['foldingChair',2.362,7.628,-48], ['wickerHamper',3.099,8.682,17],
    ['picnicBasket',1.189,5.379,21], ['canvasDeckchair',3.9,7.83,-23],
    ['rockingChair',-7.004,12.875,29], ['footStool',-6.467,13.349,-12],
    ['coatStand',-3.346,9.23], ['umbrellaStand',-3.856,8.786,-8]
  ])
  const lamp = get('wheelChandelier')
  const drop = block(frame(1.32,-5),.031,.031,5.76,6.93,'iron')
  put({...drop,top:drop.bottom-lamp.h,ceiling:drop},'wheelChandelier')

  // Street furniture, the two market awnings and a cafe between carts.
  const counter = surface(stand('marketStall',4.925,1.266,-30),'counter')
  put(counter,'scale',-.579,-.003,5)
  put(counter,'appleBasket',-.068,.01,8)
  put(counter,'sack',.565,-.053,-5)
  put(counter,'apple',.307,.223)
  put(counter,'apple',.185,.247)
  place([
    ['fruitStall',6.85,-.393,-17], ['chalkboard',5.778,2.733,31],
    ['milkCan',3.122,1.571], ['basket',2.856,.836,12], ['fruitCrate',1.34,1.646,18],
    ['handDray',7.9,2.292,8], ['wireBin',8.93,-1.97],
    ['bistroChair',4.59,4.54,35], ['bentwoodChair',5.879,5.248,-103],
    ['foldingArmchair',4.183,5.685,52], ['drinksTrolley',3.264,5.419,-13],
    ['rushChair',6.088,3.455,-22], ['childHighChair',7.147,3.776,-29],
    ['foldingTrayStand',6.758,4.68,-17], ['iceBucket',7.444,4.588], ['spittoon',8.069,4.631]
  ])
  const cafe = surface(stand('cafeTable',5.065,5.194,27),'tabletop')
  put(cafe,'mug',.101,.067,-15)
  put(cafe,'sodaSiphon',-.096,-.071,-9)
  const serving = surface(stand('trestleTable',3.478,-.698,-11))
  row(serving,'menuHolder:4 clocheTray:0 teaService:-4 cigarAshtray')

  // Workshop wall, trestle and the potter's bench at the aisle end.
  board(frame(7.86,5.882,0),3.49,2.224,[
    [1.124,'clawHammer engineersHammer clubHammer tackHammer ballPeenHammer pincers combinationPliers sideCutters needlePliers adjustableSpanner pipeWrench',90,.095,-.182],
    [1.585,'braceDrill copingSaw hacksaw barClamp screwClamp',90,.125,-.238]
  ],'toolboard')
  const work = bench(frame(7.9,6.699,-2),3.306,.987,.923,'shelf')
  put(work,'benchPlane',-.144,.151,-24)
  put(work,'blockPlane',.083,-.152,-21)
  put(work,'handBellows',.917,-.234,13)
  put(work,'foldingRule',-.478,.286,21)
  put(work,'gouge',.645,.181,-72)
  put(work,'woodChisel',-.099,.369,-78)
  put(work,'markingGauge',-.58,-.203,-12)
  put(work,'spiritLevel',.179,-.391,4)
  put(work,'oilCan',-.807,-.059,13)
  put(work,'cottonWaste',-1.252,.082,7)
  put(work,'handDrill',.224,.117,-14)
  put(work,'woodenMallet',-.437,.013,-24)
  put(work,'trySquare',-.216,-.236,9)
  put(work,'handVice',.302,-.146,-29)
  put(work,'logBoard',1.412,.116,21)
  const potter = surface(stand('dryingBench',5.315,7.028,26))
  put(potter,'turningBoard',0,.015,8)
  put(potter,'clayJug',-.507,-.061,34)
  put(potter,'potterTools',.467,.031,-8)
  place([
    ['grindstone',5.551,8.607,35], ['anvilBlock',6.707,8.696,-18],
    ['stool',9.185,7.846,34], ['choppingBlock',9.419,8.83], ['forgeHearth',9.004,10.531,-10],
    ['storageUrn',4.672,8.053], ['stonewareCrock',4.535,8.591,16]
  ])
  board(frame(5.78,10.19,-40),2.66,1.95,[
    [.222,'axe hatchet splittingMaul hedgeShears loppers billhook pruningSaw',90,.112],
    [1.245,'grassShears foldingSaw graftingKnife buddingKnife pruningKnife',90,.106]
  ])

  // Enamel, glass preserving jars and the kitchen range.
  const kitchen = bench(frame(-6.467,8.272,12),2.76,.942,.936)
  put(kitchen,'enamelPot',-.149,-.111,-6)
  put(kitchen,'kettle',.249,.013,12)
  put(kitchen,'teaPot',-.543,.058,218)
  put(kitchen,'measuringJug',.61,-.04,31)
  put(kitchen,'mug',.132,.307,29)
  put(kitchen,'eggCarton',.667,.28,-9)
  put(kitchen,'flourTin',-.452,-.261,13)
  put(kitchen,'milkPot',-.998,-.116,13)
  put(kitchen,'butterDish',-1.045,.24,-16)
  put(kitchen,'ladle',-.356,.307,82)
  put(kitchen,'bailJar',.416,-.279,18)
  put(kitchen,'honeyPot',.984,-.184,32)
  put(kitchen,'preservingJar',1.183,-.115)
  shelves(-9.33,8.49,71,3.236,.62,[
    [.212,'preservingPan:75 washBasin | pickingBasket:0 fermenter'],
    [.776,'colander saucepan:83 fryingPan:85 ladle:80 enamelBowl lunchPail'],
    [1.232,'breadBox:0 flourTin teaPot | peaSheller jamFunnel pickleWeight fruitMill'],
    [1.955,'bailJar preservingJar preservingJar | stonewareCrock honeyPot flourTin | kettle']
  ])
  const range = frame(-6.091,6.41,0)
  stand('kitchenRange',range.x,range.z)
  const lip = block(offset(range,0,-.664),2.59,.102,1.83,1.91,'iron')
  const rails = [-1,1].map(s => {
    const foot = offset(range,s*1.196,-.55)
    block(foot,.069,.069,0,1.91,'iron')
    return block(offset(range,s*1.196,0),.108,1.39,1.83,1.91,'iron')
  })
  put({...range,id:'hood rails',pieces:rails,top:lip.top},'rangeHood')
  place([
    ['stoneSink',-8.726,5.968,24], ['sectionalBoiler',-9.569,10.893,63],
    ['coalSack',-8.354,11.046], ['coalBarrow',-7.249,11.345,69],
    ['washBoiler',-9.561,12.338], ['splitLogs',-8.753,11.718,21]
  ])
  const stove = bench(frame(-5.029,11.871,73),2.48,.734)
  row(stove,'cabbageCutter:90 fruitMill | lunchPail clothBrush pottingScoop:68')

  // Garden and smallholding, on the window side of the tram.
  place([
    ['wheelbarrow',-5.379,3.022,-14], ['wateringCan',-6.353,2.633,-6],
    ['stepLadder',-7.221,.537,21], ['treeTub',-6.186,.565],
    ['hoseReel',-7.475,3.879,5], ['hose',-6.631,4.501,4],
    ['bucket',-4.409,2.035,8], ['potatoSack',-4.112,3.678,17],
    ['gardenRoller',-5.241,4.937,72], ['seedSower',-8.243,2.71,34],
    ['rainBarrel',-9.346,4.681], ['impactSprinkler',-8.25,4.585],
    ['fieldSprayer',-7.58,4.543,20], ['caneTeepee',-6.089,1.196],
    ['sheafStook',-7.142,1.729,4], ['strawBale',-8.542,1.494,82],
    ['terracottaPot',-6.073,1.746], ['terracottaPot',-5.731,1.79],
    ['strawberryPot',-5.779,1.454], ['orchidPot',-4.702,2.417],
    ['plantSaucer',-4.451,2.482], ['gloves',-4.25,3.277,18]
  ])
  shelves(-9.435,1.357,87,4.438,.708,[
    [.19,'compressionSprayer pottingTray:0 | gardenCloche:0 wellBucket strawberryPot terracottaPot'],
    [.875,'windowBox:0 orchidPot pressedFibrePot | rootTrainer transplantBoard seedPan plantSaucer'],
    [1.366,'terracottaPot twineSpool hangingBowl | fanSprinkler:90 rotarySprinkler footValve seedPacket']
  ])
  board(frame(-7.87,-.867,74),3.392,2.221,[
    [.082,'spade rake shovel hoe broom',-8,.172],
    [1.841,'toolRack',0]
  ])
  shelves(12.342,-14.056,-7,2.951,.56,[
    [.226,'clayJug storageUrn terracottaPot | clayJug wickerTray:0'],
    [.759,'handLantern handLantern | pillarCandlestick pillarCandlestick'],
    [1.451,'coveredJar | mountedVase clayJug clayJug | handLantern']
  ])

  stores({ place, stand, floor, get, put, block, bench, shelves, board, surface, row })
  fittings(get,block)
  wood.draw()
}

function fittings(get,block) {
  // The bicycles have tyres but no kickstands. Use the actual width and
  // axle position of the stationary rear wheel, not the handlebar width.
  const bikes=get('roadsterBicycle')
  const tyre=bikes.model.parts.find(p=>p.id==='rear.tyre')
  const [x,,z]=bikes.model.contacts.find(p=>p.id==='tyre.rear').position
  for (const bike of bikes.copies) {
    const hub=new Vector3(x,0,z).applyMatrix4(bike.matrix)
    for (const s of [-1,1]) {
      const side=s<0 ? tyre.min[0] : tyre.max[0]
      const at=offset(frame(hub.x,hub.z,bike.yaw),side+s*.027,0)
      const chock=block(at,.054,.435,0,.097,'pine',.002)
      chock.chockFor=bike.id
    }
  }
  // The loose traces rest on their swingletree. Catch the two brass
  // knobs above the empty collar from a batten between the trusses.
  const harness=get('draughtHarness'), [prop]=harness.copies
  const hooks=harness.model.parts.filter(p=>p.id.startsWith('hame.knob.')).map(p=>
    new Vector3().fromArray(p.min).lerp(new Vector3(...p.max),.5).applyMatrix4(prop.matrix))
  const batten=block(frame((hooks[0].x+hooks[1].x)/2,-7.5),.181,5,6.771,6.93,'joist')
  prop.drops=hooks.map(p=>block(frame(p.x,p.z),.018,.018,prop.top,batten.bottom,'iron'))
}

function stores({place, stand, floor, get, put, block, bench, shelves, board, surface, row}) {
  // The deep bay. Even the spars are inside the walls, with the river
  // barge's mast lowered clear of the lower roof at the loading end.
  place([
    ['coastalSailer',4.38,-31.364,1.3], ['towBarge',-.73,-24.86,-2],
    ['riverBarge',24.58,-24.36,90], ['cargoPunt',13.938,-24.419,-4],
    ['riverBoat',20.343,-30.45,88], ['latticeLamp',20.632,-23.51],
    ['arcLamp',-8.557,-21.529,8], ['quayBollard',2.93,-22.12,12],
    ['belayedLine',4.279,-22.351,-9], ['hempCoil',5.42,-22.19,7],
    ['deckMop',6.184,-22.31], ['holystone',6.699,-22.12,12],
    ['goodsLift',-6.426,-20.408,5]
  ])
  shelves(-4.59,-21.968,0,4.259,.766,[
    [.226,'oarPair:0'], [.583,'sweepOar:0'],
    [.941,'ringBuoy:0 corkJacket:0 | heavingLine tackleBlock:90'],
    [1.451,'chartSet:7 sextant binoculars | speakingTrumpet boatswainsCall signalFlag']
  ])

  // Ticket hall, cab rank, lamp standards and the detached tram trailer.
  place([
    ['tramTrailer',-5.715,-16.674,63], ['berlinCoach',2.528,-17.624,12],
    ['postChaise',6.63,-16.822,-22], ['travellingGig',5.15,-11.823,-48],
    ['openCab',8.552,-10.633,-8], ['closedCab',-8.723,-12.237,8],
    ['ticketWindow',-1.024,-19.528,15], ['timetableFrames',-3.105,-19.666,-3],
    ['ticketCupboard',-.82,-17.452,-5], ['ribRadiator',-.684,-16.677,-7],
    ['platformBench',-.181,-14.877,-4], ['posterColumn',2.711,-11.301],
    ['postClock',4.696,-18.942,42], ['timetable',2.111,-8.746,8],
    ['newsBox',-.937,-8.32,21], ['mailbox',.049,-8.207,31],
    ['posterStand',.975,-8.456,-17], ['phoneBooth',7.737,-5.885,-34],
    ['coinAutomat',8.79,-4.554,-27], ['personScale',8.918,-3.589,-42],
    ['stopSign',-9.665,-3.94,28], ['bollard',-9.742,-1.86],
    ['ashBin',-9.725,-3.102], ['dustbin',-9.603,-5.062],
    ['bikeRack',-8.24,-3.196,39], ['bikeHoop',-8.919,-1.526,34],
    ['roadsterBicycle',-8.564,-5.156,19], ['motorScooter',-6.28,-2.342,46],
    ['noticeStand',8.62,-15.99,13], ['bootScraper',-2.082,-19.061,15]
  ])
  const signs = frame(6.047,-8.244,-16)
  board(signs,3.35,2.638,[
    [.282,'signBoard noticeCase enamelSign bellPull',0,.142],
    [1.468,'dialClock',0,.05,.875]
  ])
  shelves(4.404,-2.099,-4,2.699,.765,[
    [.164,'paperBoard:0 cigarBoxes:0'], [.66,'cartonPyramid sugarLoaves bookRow:0'],
    [1.369,'stationBell boundBook | openNewspaper:0 bookPile']
  ])
  place([['magazineSteps',1.893,-7.77,18], ['mailBag',-.532,-3.303], ['sortingFrame',8.504,-20.218,-12]])

  // Linen and laundry. The line ends at two posts on the wash floor.
  const line = get('washLine'), poles = frame(-7.397,18.915,1)
  const ends = [-1,1].map(s => {
    const at = offset(poles,s*(line.w/2+.043),0)
    block(at,.247,.392,0,.094,'joist')
    return block(at,.086,.14,.094,2.6,'pine')
  })
  put({...poles,id:'clothes posts',ends,top:.571},'washLine')
  const laundry = bench(frame(-7.593,16.477,7),3.369,.918)
  row(laundry,'wringer:0 washBoard:80 flatIron pegBasket | clothBrush soapDish',-.14)
  row(laundry,'clothesPeg:75 clothesPeg:57 sleeveBoard:0 carpetBeater:86',.228,.137)
  place([
    ['collapsibleAirer',-9.475,14.61,14], ['laundryTub',-8.292,14.67,-12],
    ['ironingBoard',-6.485,14.484,24], ['weightedLoom',-4.935,16.492,-28],
    ['linenBooth',-3.335,18.341,-11], ['refuseSack',-9.517,13.704]
  ])
  shelves(-3.421,13.411,72,3.285,.735,[
    [.18,'lacedBoots slippers bathSandals foldedBlanket | rolledUmbrella:0'],
    [.718,'brushSet shavingSet oilFlask bronzeBasin strigilSet | gloves'],
    [1.187,'bowlerHat ladiesHat foldedTowels | clothStack'],
    [1.781,'walkingStick:0 boundBook teddyBear basket flowerBasket']
  ])
  // Salons and music. The instruments are kept together for quick changes.
  place([
    ['grandPiano',5.338,16.007,-39], ['musicStand',4.529,14.299,-27],
    ['conductorStand',6.29,13.724,19], ['kettleDrum',7.625,14.113,-17],
    ['doubleBass',6.981,15.705,-13], ['cello',7.772,15.836,12],
    ['concertHarp',8.687,16.15,-52], ['longStool',3.537,16.384,-75],
    ['marquetryCupboard',8.221,18.825,184], ['drawerCabinet',6.194,18.709,163],
    ['casketStand',4.666,18.663,189], ['marbleCommode',2.843,18.766,176],
    ['spiralChair',3.184,14.097,31], ['flutedStand',3.527,15.176,13],
    ['branchCandelabrum',1.151,18.76], ['tripodTorchere',.365,18.631],
    ['lampStand',-.385,18.837], ['displayCase',-1.203,17.245,14],
    ['croquetSet',-2.194,16.716,7], ['hoopToy',-2.994,16.81],
    ['curvedStool',8.633,13.298], ['marbleBench',9.072,12.156,-13]
  ])
  const inlay=surface(stand('inlaidTable',3.539,12.617,-14))
  put(inlay,'violinCase',-.268,-.026,4)
  put(inlay,'violin',.394,.103,-98)
  const lamps = surface(stand('buttressTable',1.285,17.294,176))
  row(lamps,'pillarCandlestick coveredJar mountedVase | flowerVase lampStand handLantern',-.247)
  put(lamps,'headphones',-.816,.214,9)
  put(lamps,'plateStand',.019,.08,-10)
  put(lamps,'teaService',.826,.245,-6)
  place([['amphoraRack',8.472,11.38,-5], ['amphoraStand',7.012,11.65], ['dolium',5.351,11.903]])

  // East loading bays. Period vehicles are turned as if backed in from
  // the yard, with room for a trolley down the middle.
  place([
    ['townBus',16.609,-18.399,87], ['signalPost',12.398,-15.358],
    ['parcelVan',24.471,-10.906,-32], ['cityCar',20.892,-12.197,-17],
    ['compactCar',16.653,-12.532,39], ['deliveryVan',12.766,-10.506,18],
    ['prewarSaloon',18.771,-7.398,-57], ['dropsideLorry',23.518,-5.372,-62],
    ['drayCart',14.225,-4.447,6], ['draughtHarness',14.554,-6.69,-13],
    ['saddleRack',16.582,-6.92,-16], ['barrowWood',11.992,-6.522,7],
    ['hitchingRail',19.291,-3.807,-4], ['mountingBlock',19.781,-2.965,-13],
    ['ladderWagon',12.408,-.978,23], ['pushCart',15.797,-1.621,-37],
    ['festoonLights',21.961,-2.099,0], ['canvasBooth',24.81,-.576,1]
  ])
  const bar = surface(stand('barCounter',20.941,-.868,-5))
  row(bar,'beerFont:0 bottle bottle bottle | tastingCup corkscrew decanter')
  place([
    ['bottleRack',17.823,-1.026,26], ['wineBarrel',18.696,.048,-11],
    ['caskStand',18.447,1.151,6], ['woodenTub',19.596,1.168],
    ['grapeHotte',16.813,.468,33], ['harvestHod',16.731,1.485,-7],
    ['crate',20.616,.301,-8], ['demijohn',21.522,.412], ['sackScale',25.668,1.394,13]
  ])
  const cellar = bench(frame(23.099,1.921,-8),3.727,.901)
  row(cellar,'bottleWasher cooperMallet:75 bungPuller barrelTap:60 fillingFunnel:0 | bottle bottle bottle',-.19)
  row(cellar,'wineThief:88 tastingCup corkscrew boxStrap:0 | paperBag butterPaperRoll flourSack',.206)
  const pack = surface(stand('foldingTable',20.264,1.993,9),'table')
  put(pack,'burlapRoll',0,0,5)

  // Full-size rural sets share a broad cross lane with the camping stock.
  place([
    ['ridgeTent',24.088,6.583,-3], ['roundTent',23.121,15.131,10],
    ['shadeSail',16.181,16.997,-4], ['poleRack',25.383,10.867,-9],
    ['flagPole',20.846,10.704,11], ['firePit',18.41,12.288],
    ['kettleTripod',16.418,12.717,9], ['fireBasket',14.644,12.614],
    ['logStack',12.555,13.075,21], ['hayRick',17.998,5.396,10],
    ['pigSty',12.636,4.06,-6], ['chickenCoop',14.539,6.129,9],
    ['dungHeap',18.983,8.969,7], ['beeSkeps',12.592,7.157,7],
    ['faggotStack',11.772,17.857,3], ['clayOven',12.635,15.666,15],
    ['strawSheaf',14.188,8.664,-8],
    ['strawBale',15.141,4.049,8], ['hayRack',14.984,2.776,-6],
    ['waterTrough',12.282,9.132,12], ['drawWell',13.879,10.869,-6],
    ['scarecrow',16.38,10.688,12], ['archerScarecrow',18.599,10.884,-15],
    ['ragLine',22.711,19.453,2]
  ])

  // The wall by the loading door holds the large and awkward pieces.
  place([
    ['fieldGun',29.693,-28.747,18], ['shotPile',28.909,-26.383],
    ['gabion',31.668,-28.249], ['budgeBarrel',31.535,-26.985],
    ['masonBanker',28.634,-23.222,24], ['stoneSledge',30.635,-23.713,46],
    ['beamStack',29.781,-19.406,7], ['hewnBeam',30.507,-18.403,10],
    ['sawBuck',28.565,-17.593,-16], ['rungLadder',30.403,-16.537,13],
    ['coalHeap',31.041,-13.68], ['spokedWheel',29.182,-13.152],
    ['dungCart',29.217,.566,12], ['swingPlough',31.059,2.139,-10],
    ['plankPlough',31.237,6.426,23], ['pegHarrow',29.306,6.671,13],
    ['woodenBarrow',28.534,3.985,16], ['dryingRack',29.098,13.722,23],
    ['hideFrame',31.104,15.711,-28]
  ])
  shelves(31.637,-10.433,-76,3.352,.602,[
    [.146,'sliceBar:0'], [.572,'fireRake:0'], [.956,'stokerShovel:3 openSpanner teaCan']
  ])
  board(frame(32.411,10.855,-90),4.455,2.239,[
    [.064,'tineHarrow dungFork hayRake awningCrank',0,.198],
  ])
  board(frame(32.162,17.989,-93),2.956,2.224,[
    [.051,'scythe flail transplantingSpade stirrupHoe gardenClaw edgingIron lawnAerator',90,.105]
  ])
  const gardenTools = bench(frame(29.435,9.491,28),2.671,.778)
  row(gardenTools,'handTrowel handFork daisyGrubber handCultivator seedDibber bulbPlanter soilSieve brassNozzle hoseGun',-.132)
  row(gardenTools,'hoseSplitter tapKey:90 wateringLance:90 hoseCoupling:90',.26)
  const dig = surface(stand('modelTable',29.99,-5.529,38),'bed')
  row(dig,'findsTray dustBrush trowel photoScale',.249)
  row(dig,'surveyStake:0 digBucket:0 wickerTray:0',-.224)
  const cases = frame(29.523,-7.276,22)
  board(cases,1.48,1.5,[[.064,'levelStaff',0]])
  stand('displayRiser',28.734,-5.108,11)
}
