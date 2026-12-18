import {chromium} from 'playwright'
import {mkdir,writeFile} from 'node:fs/promises'
import {serve} from './server.mjs'

// node tools/studies.mjs [kind ...] [--collection=<slug> ...]
// Kinds give the classic 2×2 study per kind in test-results/<kind>.jpg.
// --collection=<slug> renders every member of that collection on compact sheets
// test-results/collection-<slug>[-NN].jpg, twelve kinds per sheet. Each row
// shows rest and posed state from a low three-quarter view and a high front
// view at one scale. A kind without controls shows four views at rest.
const usage='usage: node tools/studies.mjs [kind ...] [--collection=<slug> ...]'
const slugs=[],named=[]
for (const arg of process.argv.slice(2)) {
  const slug=arg.match(/^--collection=([a-z][a-z0-9-]{0,39})$/)?.[1]
  if (slug) slugs.push(slug)
  else if (arg.startsWith('-')) {console.error(usage);process.exit(2)}
  else named.push(arg)
}
const legacy=named.length?named:slugs.length?[]:['wheelbarrow','wateringCan','crate','foldingChair','spade','rake']
const rowsPerSheet=12

// Runs in the page. Self-contained, so Playwright can serialise it.
async function collectionSheet({slug,list,first,total,sheetIndex,sheetCount}) {
  const T=await import('three')
  const {planObject,buildObject,createMaterials}=await import('alltagjs')
  const {RoomEnvironment}=await import('three/addons/environments/RoomEnvironment.js')
  const tileW=300,tileH=225,captionH=34,headH=28,cols=4,supersample=2
  const renderer=new T.WebGLRenderer({antialias:true,preserveDrawingBuffer:true})
  renderer.setPixelRatio(1)
  renderer.setSize(tileW*supersample,tileH*supersample,false)
  renderer.toneMapping=T.ACESFilmicToneMapping
  renderer.toneMappingExposure=1.19
  renderer.shadowMap.enabled=true
  renderer.shadowMap.type=T.PCFShadowMap
  const pmrem=new T.PMREMGenerator(renderer),room=new RoomEnvironment()
  const envMap=pmrem.fromScene(room).texture
  const scene=new T.Scene()
  scene.environment=envMap
  scene.environmentIntensity=.75
  scene.background=new T.Color(0xe4ddca)
  // One light rig for every tile. Only its placement follows the object's
  // bounds, so a 40 mm tool and a booth get the same direction and intensity.
  const sun=new T.DirectionalLight(0xffedc4,2.4)
  const sunDirection=new T.Vector3(-2.2,3,3.8).normalize()
  sun.castShadow=true
  sun.shadow.mapSize.set(2048,2048)
  sun.shadow.bias=-.0002
  const floor=new T.Mesh(new T.PlaneGeometry(1,1),new T.ShadowMaterial({opacity:.33}))
  floor.rotation.x=-Math.PI/2
  floor.receiveShadow=true
  scene.add(sun,sun.target,new T.HemisphereLight(0xecf5ff,0xd39872,.69),floor)
  const camera=new T.PerspectiveCamera(30,tileW/tileH)
  const materials=createMaterials()
  const sheet=document.createElement('canvas'),ctx=sheet.getContext('2d')
  sheet.width=tileW*cols
  sheet.height=headH+list.length*(tileH+captionH)
  ctx.fillStyle='#e4ddca'
  ctx.fillRect(0,0,sheet.width,sheet.height)

  const toward=(azimuth,elevation)=>{
    const a=azimuth*Math.PI/180,e=elevation*Math.PI/180
    return new T.Vector3(Math.sin(a)*Math.cos(e),Math.sin(e),Math.cos(a)*Math.cos(e))
  }
  // Front is local +Z. Low views show thickness, contact and profile; the high
  // front view shows the layout of flat hand tools and table props.
  const views={low:['low ¾',toward(35,12)],high:['high front',toward(0,55)],
    rear:['rear low ¾',toward(215,12)],side:['side, low',toward(90,5)]}
  function bounds(group) {
    group.updateMatrixWorld(true)
    const box=new T.Box3()
    group.traverseVisible(o=>{if(o.isMesh||o.isLine||o.isPoints)box.expandByObject(o,true)})
    return box
  }
  // Fit all eight box corners inside 84% of the field, then bracket the box
  // with near and far planes so small objects keep their depth precision.
  function frame(box,direction) {
    const center=box.getCenter(new T.Vector3()),size=box.getSize(new T.Vector3())
    camera.position.copy(center).add(direction)
    camera.lookAt(center)
    camera.updateMatrixWorld()
    const right=new T.Vector3().setFromMatrixColumn(camera.matrixWorld,0)
    const up=new T.Vector3().setFromMatrixColumn(camera.matrixWorld,1)
    const back=new T.Vector3().setFromMatrixColumn(camera.matrixWorld,2)
    const tanV=Math.tan(T.MathUtils.degToRad(camera.fov/2))*.84,tanH=tanV*camera.aspect
    const corner=new T.Vector3(),span=Math.max(size.x,size.y,size.z,1e-4)
    let distance=0,front=-Infinity,rear=Infinity
    for (let i=0;i<8;i++) {
      corner.set(i&1?box.max.x:box.min.x,i&2?box.max.y:box.min.y,i&4?box.max.z:box.min.z).sub(center)
      const z=corner.dot(back)
      distance=Math.max(distance,z+Math.abs(corner.dot(right))/tanH,z+Math.abs(corner.dot(up))/tanV)
      front=Math.max(front,z)
      rear=Math.min(rear,z)
    }
    distance=Math.max(distance,front+span*.25)
    camera.near=Math.max(1e-5,(distance-front)*.5)
    camera.far=(distance-rear)*2+span
    camera.position.copy(center).addScaledVector(back,distance)
    camera.updateProjectionMatrix()
  }
  function light(box) {
    const center=box.getCenter(new T.Vector3())
    const radius=Math.max(box.getSize(new T.Vector3()).length()/2,.01)
    sun.target.position.copy(center)
    sun.target.updateMatrixWorld()
    sun.position.copy(center).addScaledVector(sunDirection,radius*4)
    const reach=radius*2.6
    Object.assign(sun.shadow.camera,{left:-reach,right:reach,top:reach,bottom:-reach,near:radius,far:radius*8})
    sun.shadow.camera.updateProjectionMatrix()
    sun.shadow.normalBias=Math.min(.001,radius*.004)
    floor.position.set(center.x,0,center.z)
    floor.scale.setScalar(radius*16)
  }
  function fit(text,width) {
    if (ctx.measureText(text).width<=width) return text
    while (text.length>1&&ctx.measureText(text+'…').width>width) text=text.slice(0,-1)
    return text+'…'
  }
  function caption(x,y,kind,size,detail) {
    ctx.fillStyle='#2f2c25'
    ctx.fillRect(x,y,tileW,captionH)
    ctx.fillStyle='#f3efe2'
    ctx.font='12px monospace'
    const dims=size.map(v=>+v.toFixed(3)).join(' × ')+' m'
    const room=ctx.measureText(dims).width
    ctx.fillText(dims,x+tileW-8-room,y+14)
    ctx.font='bold 13px sans-serif'
    ctx.fillText(fit(kind,tileW-24-room),x+8,y+14)
    ctx.font='12px sans-serif'
    ctx.fillStyle='#d9cfb4'
    ctx.fillText(fit(detail,tileW-16),x+8,y+29)
  }

  ctx.fillStyle='#203a29'
  ctx.fillRect(0,0,sheet.width,headH)
  ctx.fillStyle='#f6f7ed'
  ctx.font='bold 14px sans-serif'
  ctx.fillText('Collection '+slug+'  ·  sheet '+(sheetIndex+1)+'/'+sheetCount+'  ·  kinds '+(first+1)+'–'+(first+list.length)+
    ' of '+total+'  ·  seed 1981  ·  posed = each control at its opposite extreme',10,19)
  try {
    for (const [row,kind] of list.entries()) {
      const plan=planObject(kind,{seed:1981})
      const controls=Object.keys(plan.state).filter(k=>k!=='up')
      const rest=Object.fromEntries(controls.map(k=>[k,plan.state[k]]))
      const posed=Object.fromEntries(controls.map(k=>[k,plan.state[k]<.5?1:0]))
      const label=state=>controls.map(k=>k+' '+(+state[k].toFixed(2))).join(', ')
      const model=buildObject(plan,{materials})
      try {
        scene.add(model.group)
        // One box per row covers both states, so rest and posed share a scale.
        const box=bounds(model.group)
        if (controls.length) {
          model.setState(posed)
          box.union(bounds(model.group))
          model.setState(rest)
        }
        if (box.isEmpty()) throw Error(kind+' has no visible geometry')
        light(box)
        const tiles=controls.length?[[rest,'rest','low'],[posed,'posed','low'],[rest,'rest','high'],[posed,'posed','high']]:
          [[rest,'rest','low'],[rest,'rest','high'],[rest,'rest','rear'],[rest,'rest','side']]
        let current=rest
        for (const [col,[state,name,view]] of tiles.entries()) {
          if (state!==current) {model.setState(state);current=state}
          model.group.updateMatrixWorld(true)
          frame(box,views[view][1])
          renderer.render(scene,camera)
          const x=col*tileW,y=headH+row*(tileH+captionH)
          ctx.drawImage(renderer.domElement,x,y,tileW,tileH)
          caption(x,y+tileH,kind,plan.size,name+(controls.length?' ('+label(state)+')':'')+'  ·  '+views[view][0])
        }
      } finally {
        model.dispose()
      }
    }
    const url=sheet.toDataURL('image/jpeg',.9)
    if (!url.startsWith('data:image/jpeg;base64,')) throw Error('JPEG encoding failed for '+slug+' sheet '+(sheetIndex+1))
    return url.slice(url.indexOf(',')+1)
  } finally {
    sheet.width=sheet.height=0
    materials.dispose()
    envMap.dispose()
    pmrem.dispose()
    floor.geometry.dispose()
    floor.material.dispose()
    sun.shadow.dispose()
    renderer.dispose()
  }
}

const server=await serve()
let browser
try {
  await mkdir('test-results',{recursive:true})
  browser=await chromium.launch({channel:'chrome',args:['--enable-gpu']})
  const page=await browser.newPage({viewport:{width:1280,height:800}})
  page.on('pageerror',e=>console.error(e.message))
  page.on('console',m=>{if(m.type()==='error')console.error(m.text())})
  await page.goto(server.url+'example.html?blank=1')
  if (legacy.length) {
  const sources=await page.evaluate(async list=>{
    const T=await import('three')
    const {planObject,buildObject,createMaterials}=await import('alltagjs')
    const {RoomEnvironment}=await import('three/addons/environments/RoomEnvironment.js')
    const renderer=new T.WebGLRenderer({antialias:true,preserveDrawingBuffer:true})
    renderer.setSize(840,640)
    renderer.toneMapping=T.ACESFilmicToneMapping
    renderer.toneMappingExposure=1.19
    renderer.shadowMap.enabled=true
    renderer.shadowMap.type=T.PCFShadowMap
    const env=new T.PMREMGenerator(renderer), room=new RoomEnvironment()
    const scene=new T.Scene()
    scene.environment=env.fromScene(room).texture
    scene.environmentIntensity=.75
    scene.background=new T.Color(0xe4ddca)
    const sun=new T.DirectionalLight(0xffedc4,2.4)
    sun.position.set(-2.2,3,3.8)
    sun.castShadow=true
    sun.shadow.mapSize.set(1536,1536)
    Object.assign(sun.shadow.camera,{left:-1.6,right:1.6,top:1.6,bottom:-1.6,near:.1,far:12})
    sun.shadow.normalBias=.001
    sun.shadow.bias=-.0002
    const floor=new T.Mesh(new T.PlaneGeometry(12,12),new T.ShadowMaterial({opacity:.33}))
    floor.rotation.x=-Math.PI/2
    floor.receiveShadow=true
    scene.add(sun,new T.HemisphereLight(0xecf5ff,0xd39872,.69),floor)
    const camera=new T.PerspectiveCamera(33,840/640,.005,60)
    const mats=new Map(),output={}
    const sheet=document.createElement('canvas'),ctx=sheet.getContext('2d')
    for (const kind of list) {
      sheet.width=1680
      sheet.height=1280
      for (let i=0;i<4;i++) {
        const state=kind==='crate'?{bottles:i?13:0}:kind==='wheelbarrow'?{lift:i===2?.8:0,load:i===3?1:0}:
          kind==='foldingChair'?{fold:[0,.48,1,0][i]}:kind==='wateringCan'?{tilt:i===2?.5:0}:{}
        const plan=planObject(kind,{state,finish:'pine',wear:.72})
        const debug=i===3&&kind==='spade'?'wear':'beauty'
        if (!mats.has(debug)) mats.set(debug,createMaterials({debug}))
        const obj=buildObject(plan,{materials:mats.get(debug)})
        scene.add(obj.group)
        const box=new T.Box3()
        obj.group.updateMatrixWorld(true)
        obj.group.traverseVisible(m=>{if(m.isMesh)box.union(new T.Box3().setFromObject(m,true))})
        const c=box.getCenter(new T.Vector3()),d=box.getSize(new T.Vector3())
        const dir=new T.Vector3(...[[1,.56,.67],[-.64,.36,-1],[1,.11,.08],[.16,1,.42]][i]).normalize()
        const distance=Math.max(d.y*1.08,d.x*.89,d.z*.89,.24)/(2*Math.tan(camera.fov*Math.PI/360))*1.13
        camera.position.copy(c).addScaledVector(dir,distance)
        camera.lookAt(c)
        renderer.render(scene,camera)
        ctx.drawImage(renderer.domElement,i%2*840,Math.floor(i/2)*640)
        obj.dispose()
      }
      output[kind]=sheet.toDataURL('image/jpeg',.92).split(',')[1]
    }
    mats.forEach(m=>m.dispose())
    renderer.dispose()
    return output
  },legacy)
  for (const [kind,source] of Object.entries(sources)) await writeFile('test-results/'+kind+'.jpg',Buffer.from(source,'base64'))
  console.log('Studies:',Object.keys(sources).join(', '))
  }
  for (const slug of slugs) {
    const {members,present}=await page.evaluate(async slug=>{
      const {kinds,collectionOf}=await import('alltagjs')
      return {members:kinds.filter(kind=>collectionOf(kind)===slug),present:[...new Set(kinds.map(collectionOf).filter(Boolean))]}
    },slug)
    if (!members.length) throw Error('Unknown or empty collection '+slug+'. '+(present.length?'Present: '+present.join(', '):'No collections are present.'))
    const sheetCount=Math.ceil(members.length/rowsPerSheet),written=[]
    for (let sheetIndex=0;sheetIndex<sheetCount;sheetIndex++) {
      const first=sheetIndex*rowsPerSheet,list=members.slice(first,first+rowsPerSheet)
      const source=await page.evaluate(collectionSheet,{slug,list,first,total:members.length,sheetIndex,sheetCount})
      const path='test-results/collection-'+slug+(sheetCount>1?'-'+String(sheetIndex+1).padStart(2,'0'):'')+'.jpg'
      await writeFile(path,Buffer.from(source,'base64'))
      written.push(path)
    }
    console.log('Collection '+slug+': '+members.length+' kinds in '+written.join(', '))
  }
} finally {await browser?.close();await server.close()}
