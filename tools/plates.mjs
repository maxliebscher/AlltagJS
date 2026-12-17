import { chromium } from 'playwright'
import { mkdir, writeFile } from 'node:fs/promises'
import { serve } from './server.mjs'
import { portraits } from '../demo/subjects.js'

const server=await serve()
let browser
try {
  browser=await chromium.launch({channel:'chrome',args:['--enable-gpu']})
  const page=await browser.newPage()
  await page.goto(server.url+'example.html?blank')
  const data=await page.evaluate(async list=>{
    const T=await import('three')
    const {planObject,buildObject,createMaterials,createGraphics}=await import('alltagjs')
    const w=384,h=232,cols=5
    const sheet=document.createElement('canvas'),ink=sheet.getContext('2d')
    sheet.width=w*cols;sheet.height=h*Math.ceil(list.length/cols)
    const renderer=new T.WebGLRenderer({antialias:true,alpha:true,preserveDrawingBuffer:true})
    renderer.setSize(w*2,h*2)
    renderer.toneMapping=T.ACESFilmicToneMapping
    renderer.toneMappingExposure=1.2
    const scene=new T.Scene()
    const sun=new T.DirectionalLight(0xffedce,3.8)
    sun.position.set(1,4,3)
    const fill=new T.DirectionalLight(0xdaefff,2)
    fill.position.set(-2,3,-4)
    scene.add(sun,fill,new T.HemisphereLight(0xfff7dc,0xc0ad9b,2.1))
    const materials=createMaterials({size:128}),graphics=createGraphics({resolution:256})
    for(const [index,kind] of list.entries()) {
      const settings={seed:1993,wear:.58,finish:kind==='handcart'?'oxblood':'pine'}
      if(kind==='crate') settings.state={bottles:13}
      if(kind==='bucket') settings.state={handle:.87}
      const object=buildObject(planObject(kind,settings),{materials,graphics})
      scene.add(object.group)
      object.group.updateMatrixWorld()
      const box=new T.Box3()
      for(const m of object.group.children) if(m.visible)box.expandByObject(m,true)
      const centre=box.getCenter(new T.Vector3())
      const camera=new T.OrthographicCamera(-1,1,1,-1,.03,32)
      const side=kind==='wheelbarrow'||kind==='handcart'
      const longTool=['spade','rake','shovel','broom','hoe'].includes(kind)
      camera.position.copy(centre).add(new T.Vector3(...(side?[4.4,1.77,kind==='wheelbarrow'?-2.16:2.68]:
        longTool?[.36,1.4,4]:[2.26,1.92,4.52])))
      camera.lookAt(centre)
      if(longTool) camera.rotateZ(-.93)
      camera.updateMatrixWorld()
      const project=new T.Box3()
      const point=new T.Vector3(),m=new T.Matrix4(),instance=new T.Matrix4()
      for(const item of object.group.children) if(item.visible) {
        const positions=item.geometry.attributes.position
        const n=item.isInstancedMesh?item.count:1
        for(let i=0;i<n;i++) {
          m.multiplyMatrices(camera.matrixWorldInverse,item.matrixWorld)
          if(item.isInstancedMesh) {item.getMatrixAt(i,instance);m.multiply(instance)}
          for(let j=0;j<positions.count;j++) project.expandByPoint(point.fromBufferAttribute(positions,j).applyMatrix4(m))
        }
      }
      const c=project.getCenter(new T.Vector3()),d=project.getSize(new T.Vector3())
      const f=Math.max(d.x/w,d.y/h)*.53
      Object.assign(camera,{left:c.x-w*f,right:c.x+w*f,top:c.y+h*f,bottom:c.y-h*f})
      camera.updateProjectionMatrix()
      renderer.render(scene,camera)
      const x=(index%cols)*w,y=Math.floor(index/cols)*h
      ink.drawImage(renderer.domElement,x,y,w,h)
      object.dispose()
    }
    graphics.dispose();materials.dispose();renderer.dispose()
    return sheet.toDataURL('image/webp',.94).split(',')[1]
  },portraits)
  await mkdir('docs/media',{recursive:true})
  await writeFile('docs/media/objects.webp',Buffer.from(data,'base64'))
  console.log('Rendered '+portraits.length+' catalogue portraits')
} finally {
  await browser?.close()
  await server.close()
}
