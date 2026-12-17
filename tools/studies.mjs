import {chromium} from 'playwright'
import {mkdir,writeFile} from 'node:fs/promises'
import {serve} from './server.mjs'

const server=await serve()
let browser
try {
  await mkdir('test-results',{recursive:true})
  browser=await chromium.launch({channel:'chrome',args:['--enable-gpu']})
  const page=await browser.newPage({viewport:{width:1280,height:800}})
  page.on('pageerror',e=>console.error(e.message))
  page.on('console',m=>{if(m.type()==='error')console.error(m.text())})
  await page.goto(server.url+'example.html?blank=1')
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
  },process.argv.length>2?process.argv.slice(2):['wheelbarrow','wateringCan','crate','foldingChair','spade','rake'])
  for (const [kind,source] of Object.entries(sources)) await writeFile('test-results/'+kind+'.jpg',Buffer.from(source,'base64'))
  console.log('Studies:',Object.keys(sources).join(', '))
} finally {await browser?.close();await server.close()}
