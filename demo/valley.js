import * as T from 'three'
import { sample,clamp } from '../src/math.js'
import { builder,compile } from './surfaces.js'

const tau=Math.PI*2
const wallColor=[0x9d8b73,0x897761,0xa9977e,0x786c5d,0xb09d82]
const plasterColor=[0xe0d4b8,0xcbbd9e,0xd7c9ae,0xc5c7aa,0xe5d6ba,0xbdb9a5]
const roofColor=[0x98513b,0xa15a40,0x824638,0xab6449,0x8c4a34]
const smooth=t=>{t=clamp(t);return t*t*(3-2*t)}
const rotatePoint=([x,y,z],a)=>[Math.cos(a)*x+Math.sin(a)*z,y,-Math.sin(a)*x+Math.cos(a)*z]

function rawGround(x,z,seed) {
  const d=Math.max(0,z-4.9),fade=smooth(d/14)
  const phase=sample(seed,1)*tau,side=smooth((Math.abs(x)-5)/24)
  const broad=1.15*Math.sin(x*.048+z*.019+phase)+.72*Math.cos(x*.096-z*.028+phase*.6)+
    .34*Math.sin(z*.11+x*.033)
  const horizon=14*smooth((z-48)/62)
  return d*(.086+.074*side)+fade*broad+horizon
}

function housesFor(seed) {
  return [
    {x:-9.1,z:22.5,w:4.7,d:4.15,floors:1,seed:seed+11,shutters:'sage',balcony:false,roof:0},
    {x:7.6,z:24.7,w:5.25,d:4.55,floors:1,seed:seed+29,shutters:'blue',balcony:false,roof:2},
    {x:-14.8,z:28.2,w:5.6,d:4.7,floors:2,seed:seed+43,shutters:'brown',balcony:false,roof:3},
    {x:13.9,z:30.4,w:4.55,d:4.0,floors:1,seed:seed+61,shutters:'none',balcony:false,roof:1},
    {x:-6.6,z:37.5,w:4.25,d:3.85,floors:2,seed:seed+79,shutters:'olive',balcony:true,roof:4},
    {x:7.7,z:40.2,w:5.45,d:4.65,floors:2,seed:seed+97,shutters:'sage',balcony:false,roof:2},
    {x:19.2,z:45.7,w:5.1,d:4.35,floors:1,seed:seed+113,shutters:'brown',balcony:false,roof:0},
    {x:-20.1,z:47.2,w:5.8,d:4.6,floors:2,seed:seed+131,shutters:'blue',balcony:false,roof:3},
    {x:-27.4,z:32.7,w:4.1,d:3.85,floors:1,seed:seed+149,shutters:'olive',balcony:false,roof:1},
    {x:27.6,z:36.4,w:4.55,d:4.1,floors:2,seed:seed+167,shutters:'sage',balcony:true,roof:4},
    {x:-31.8,z:52.1,w:4.3,d:4.0,floors:1,seed:seed+181,shutters:'brown',balcony:false,roof:2},
    {x:32.2,z:55.6,w:4.65,d:4.2,floors:2,seed:seed+199,shutters:'blue',balcony:false,roof:3}
  ].map((h,i)=>({...h,yaw:(sample(seed,i,'orientation')-.5)*.11,
    plaster:plasterColor[Math.floor(sample(seed,i,'plaster')*plasterColor.length)],
    roofColor:roofColor[Math.floor(sample(seed,i,'roof')*roofColor.length)]}))
}

function groundY(x,z,seed,houses) {
  let y=rawGround(x,z,seed)
  for (const h of houses) {
    const [u,,v]=rotatePoint([x-h.x,0,z-h.z],-h.yaw)
    const dx=Math.abs(u)-h.w/2-.34,dz=Math.abs(v)-h.d/2-.34
    if (dx<1.1&&dz<1.1) {
      const pad=rawGround(h.x,h.z,seed),distance=Math.hypot(Math.max(0,dx),Math.max(0,dz))
      const weight=1-smooth(distance/1.1)
      y=y*(1-weight)+pad*weight
    }
  }
  return y
}

function siteGround(x,z,seed,houses,site) {
  const y=groundY(x,z,seed,houses)
  return site==='stop'?y*smooth((z-10)/8):y
}

function underHouse(x,z,houses,margin=.42) {
  return houses.some(h=>{
    const [u,,v]=rotatePoint([x-h.x,0,z-h.z],-h.yaw)
    return Math.abs(u)<h.w/2+margin&&Math.abs(v)<h.d/2+margin
  })
}

function terrainTexture(seed) {
  const size=256,data=new Uint8Array(size*size*4)
  for (let y=0;y<size;y++) for (let x=0;x<size;x++) {
    const broad=.5+.22*Math.sin(x*.071+Math.sin(y*.023)*2.1)+.14*Math.cos(y*.11-x*.037)
    const grain=(sample(seed,x,y)-.5)*.17+(sample(seed,x>>2,y>>2)-.5)*.22
    const f=clamp(broad+grain,.12,.92),i=(y*size+x)*4
    data[i]=Math.round(168*f+45)
    data[i+1]=Math.round(158*f+51)
    data[i+2]=Math.round(119*f+46)
    data[i+3]=255
  }
  const map=new T.DataTexture(data,size,size,T.RGBAFormat)
  map.colorSpace=T.SRGBColorSpace
  map.wrapS=map.wrapT=T.RepeatWrapping
  map.magFilter=T.LinearFilter
  map.minFilter=T.LinearMipmapLinearFilter
  map.generateMipmaps=true
  map.needsUpdate=true
  return map
}

function addTerrain(parent,seed,houses,site) {
  const zStart=site==='stop'?11.5:5.12
  const zLength=190,segmentsX=160,segmentsZ=80
  const geometry=new T.PlaneGeometry(440,zLength,segmentsX,segmentsZ)
  geometry.rotateX(-Math.PI/2)
  const p=geometry.attributes.position,uv=geometry.attributes.uv,colors=[]
  const tone=new T.Color()
  for (let i=0;i<p.count;i++) {
    const x=p.getX(i),z=p.getZ(i)+zStart+zLength/2
    const y=siteGround(x,z,seed,houses,site)
    p.setXYZ(i,x,y,z)
    uv.setXY(i,x*.15,z*.15)
    const stone=clamp((y-5)/25)*.37
    const light=.94+.055*Math.sin(x*.047+z*.026)+.035*sample(seed,Math.round(x/4),Math.round(z/4))
    tone.set(0x989455).lerp(new T.Color(0x82775b),stone).multiplyScalar(light)
    colors.push(tone.r,tone.g,tone.b)
  }
  geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  geometry.computeVertexNormals()
  const map=terrainTexture(seed)
  const material=new T.MeshStandardMaterial({map,vertexColors:true,roughness:1,metalness:0})
  material.userData.local=true
  material.userData.ownMap=true
  const mesh=new T.Mesh(geometry,material)
  mesh.name='vineyard.ground'
  mesh.receiveShadow=true
  mesh.castShadow=false
  parent.add(mesh)
}

function leafTexture(seed) {
  const size=128,data=new Uint8Array(size*size*4)
  for (let y=0;y<size;y++) for (let x=0;x<size;x++) {
    const vein=Math.exp(-Math.abs(y-size*(.5+.07*Math.sin(x*.04)))*.23)*.07
    const mottled=.88+.09*Math.sin(x*.36+Math.sin(y*.11)*1.8)+.07*Math.cos(y*.31-x*.17)+
      .045*Math.sin(x*.83+y*.62)+(sample(seed,x,y)-.5)*.2+vein
    const k=clamp(mottled,.44,1.14),i=(y*size+x)*4
    data[i]=Math.round(109*k);data[i+1]=Math.round(148*k);data[i+2]=Math.round(70*k);data[i+3]=255
  }
  const map=new T.DataTexture(data,size,size,T.RGBAFormat)
  map.colorSpace=T.SRGBColorSpace
  map.wrapS=map.wrapT=T.RepeatWrapping
  map.magFilter=T.LinearFilter
  map.minFilter=T.LinearMipmapLinearFilter
  map.generateMipmaps=true
  map.needsUpdate=true
  return map
}

function leafCluster() {
  const geometry=new T.SphereGeometry(1,10,6),position=geometry.attributes.position,colors=[]
  for (let i=0;i<position.count;i++) {
    const x=position.getX(i),y=position.getY(i),z=position.getZ(i)
    const angle=Math.atan2(z,x),lobe=1+.15*Math.sin(angle*4+y*2.7)+.065*Math.cos(angle*7-y*4)
    position.setXYZ(i,x*lobe*.68,y*lobe*.49,z*lobe*.68)
    const shade=.91+.08*Math.sin(angle*3+y*5)+.035*Math.cos(angle*8-y*2)
    colors.push(shade,shade,shade)
  }
  geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  geometry.computeVertexNormals()
  return geometry
}

function addVineRows(parent,seed,site,houses) {
  const xMin=-36,xMax=36,rowStart=site==='stop'?13.8:9.2,rowStep=2.28,rowCount=22
  const postPositions=[],clusters=[]
  const postStep=4.05,leafStep=1.9
  const rowZ=row=>rowStart+row*rowStep
  for (let row=0;row<rowCount;row++) {
    const z=rowZ(row)
    for (let x=xMin;x<=xMax+.001;x+=postStep) {
      const gap=site!=='stop'&&z<10.5&&Math.abs(x)<2.7
      if (!gap&&!underHouse(x,z,houses)) postPositions.push([x,siteGround(x,z,seed,houses,site)+.82,z])
    }
    const spacing=Math.max(1,Math.floor((xMax-xMin)/leafStep))
    for (let i=0;i<=spacing;i++) {
      const x=xMin+(xMax-xMin)*i/spacing
      if (site!=='stop'&&z<10.5&&Math.abs(x)<2.7) continue
      if (underHouse(x,z,houses,.7)) continue
      const base=siteGround(x,z,seed,houses,site)
      const local=sample(seed,row,i)
      const wobble=(sample(seed,row,i,1)-.5)*.26
      clusters.push({position:[x+wobble,base+.98+(sample(seed,row,i,2)-.5)*.18,z+(sample(row,i,9)-.5)*.2],
        scale:[1.05+local*.12,.65+local*.06,.82+local*.09],
        yaw:(sample(seed,row,i,11)-.5)*.32,
        color:[0xe3edcf,0xdbe9c3,0xeaf0d2,0xd5e5bd][Math.floor(sample(seed,row,i,13)*4)]})
      if (i%4===0) clusters.push({position:[x-wobble*.5,base+1.35,z+(sample(row,i,19)-.5)*.14],
        scale:[.75,.58,.64],yaw:(sample(seed,row,i,21)-.5)*.5,color:0xd9e8c1})
    }
  }

  const woodMaterial=new T.MeshStandardMaterial({color:0x72583d,roughness:.96})
  woodMaterial.userData.local=true
  const leafMaterial=new T.MeshStandardMaterial({map:leafTexture(seed),vertexColors:true,roughness:.93,metalness:0})
  leafMaterial.userData.local=true
  leafMaterial.userData.ownMap=true
  const postGeometry=new T.CylinderGeometry(1,1,1,6,1)
  const postMesh=new T.InstancedMesh(postGeometry,woodMaterial,postPositions.length)
  const matrix=new T.Matrix4(),rotation=new T.Quaternion(),scale=new T.Vector3(.034,1.64,.034),position=new T.Vector3()
  postPositions.forEach((p,i)=>{position.set(...p);matrix.compose(position,rotation,scale);postMesh.setMatrixAt(i,matrix)})
  postMesh.name='vineyard.posts'
  postMesh.instanceMatrix.needsUpdate=true
  parent.add(postMesh)

  const geometry=leafCluster(),mesh=new T.InstancedMesh(geometry,leafMaterial,clusters.length)
  const color=new T.Color(),localRotation=new T.Quaternion(),localScale=new T.Vector3()
  clusters.forEach((leaf,i)=>{
    localRotation.setFromEuler(new T.Euler((sample(seed,i,3)-.5)*.3,leaf.yaw,(sample(seed,i,7)-.5)*.16))
    localScale.set(...leaf.scale)
    matrix.compose(position.set(...leaf.position),localRotation,localScale)
    mesh.setMatrixAt(i,matrix)
    mesh.setColorAt(i,color.set(leaf.color).multiplyScalar(.86+.24*sample(seed,i,5)))
  })
  mesh.name='vineyard.leaves'
  mesh.instanceMatrix.needsUpdate=true
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate=true
  mesh.castShadow=false
  mesh.receiveShadow=true
  parent.add(mesh)
}

function faded(b,id,at,size,color,slot='plaster',options={}) {
  const pad=options.pad??0
  b.box(id,slot,at,size,{color,
    wear:(x,y,z,ny)=>clamp(.08+(1-Math.max(0,ny))*.18+Math.max(0,Math.sin((x+z)*.7))*.035),
    dirt:(x,y,z)=>clamp((pad+1.35-y)*.16),...options})
}

function house(b,h,seed,houses,site) {
  const pad=siteGround(h.x,h.z,seed,houses,site),base=pad+.025,wallBase=base+.39,wallHeight=h.floors*2.18,top=wallBase+wallHeight
  const d=h.d,w=h.w,yaw=h.yaw
  const p=(x,y,z)=>{const [rx,ry,rz]=rotatePoint([x,y,z],yaw);return [h.x+rx,y, h.z+rz]}
  const box=(id,slot,xyz,size,color,extra={})=>b.box(id,slot,xyz,size,{color,rot:[0,yaw,0],...extra})
  const bodyColor=h.plaster
  faded(b,`house.foundation.${h.seed}`,[h.x,base+.18,h.z],[w+.12,.42,d+.13],0x8f785f,'stone',{pad:base})
  faded(b,`house.plaster.${h.seed}`,[h.x,wallBase+wallHeight/2,h.z],[w,wallHeight,d],bodyColor,'plaster',{pad:base})
  for (const side of [-1,1]) for (const floor of [0,1,2].slice(0,h.floors)) {
    const floorY=wallBase+floor*2.18
    const centerY=floorY+1.23
    const winX=side*w*.255
    const z=-d/2-.075
    const [wx,wy,wz]=p(winX,centerY,z)
    box(`house.window.surround.${h.seed}.${floor}.${side}`,'stone',[wx,wy,wz],[.82,1.16,.11],0xc1aa83)
    box(`house.window.recess.${h.seed}.${floor}.${side}`,'paint',p(winX,centerY,z-.072),[.58,.91,.035],0x344c49)
    const frame=0x6e5138
    box(`house.window.frame.left.${h.seed}.${floor}.${side}`,'wood',p(winX-.325,centerY,z-.105),[.045,.98,.055],frame)
    box(`house.window.frame.right.${h.seed}.${floor}.${side}`,'wood',p(winX+.325,centerY,z-.105),[.045,.98,.055],frame)
    box(`house.window.frame.top.${h.seed}.${floor}.${side}`,'wood',p(winX,centerY+.47,z-.105),[.69,.048,.055],frame)
    box(`house.window.frame.bottom.${h.seed}.${floor}.${side}`,'wood',p(winX,centerY-.47,z-.105),[.69,.045,.055],frame)
    box(`house.window.mullion.${h.seed}.${floor}.${side}`,'wood',p(winX,centerY,z-.126),[.038,.89,.035],0x84613e)
    box(`house.window.crossbar.${h.seed}.${floor}.${side}`,'wood',p(winX,centerY,z-.128),[.55,.035,.035],0x84613e)
    box(`house.window.sill.${h.seed}.${floor}.${side}`,'stone',p(winX,centerY-.57,z-.13),[.94,.09,.22],0xb29b7a)
    if (h.shutters!=='none') {
      const shutterColor={sage:0x66765e,blue:0x5c6e71,brown:0x694b38,olive:0x6c704c}[h.shutters]??0x64745b
      for (const s of [-1,1]) {
        const [sx,sy,sz]=p(winX+s*.49,centerY,z-.115)
        box(`house.shutter.${h.seed}.${floor}.${side}.${s}`,'paint',[sx,sy,sz],[.22,.91,.075],shutterColor,
          {rot:[0,yaw+s*.17,0]})
        for (let row=0;row<4;row++) box(`house.shutter.slit.${h.seed}.${floor}.${side}.${s}.${row}`,'wood',
          p(winX+s*.49,centerY-.28+row*.18,z-.161),[.18,.025,.02],0x453e30)
      }
    }
    if (h.balcony&&floor===1&&side===1) {
      box(`house.balcony.slab.${h.seed}`,'stone',p(winX,centerY-.59,z-.3),[1.45,.14,.53],0x9b8266)
      for (let post=-2;post<=2;post++) {
        const bx=winX+post*.3
        box(`house.balcony.rail.${h.seed}.${post}`,'steel',p(bx,centerY-.23,z-.49),[.028,.66,.028],0x464d42)
      }
      box(`house.balcony.top.${h.seed}`,'steel',p(winX,centerY+.1,z-.49),[1.28,.045,.045],0x454c42)
    }
  }
  const doorW=.82,doorH=2.08,doorX=0,doorY=wallBase+doorH/2,z=-d/2-.11
  box(`house.door.frame.${h.seed}`,'stone',p(doorX,doorY,z),[1.1,2.38,.13],0xaf9771)
  box(`house.door.${h.seed}`,'wood',p(doorX,doorY,z-.085),[doorW,doorH,.07],0x593e2c)
  for (let plank=-2;plank<=2;plank++) box(`house.door.board.${h.seed}.${plank}`,'wood',
    p(doorX+plank*.145,doorY,z-.127),[.018,doorH-.12,.023],0x79553a)
  box(`house.door.cross.${h.seed}`,'wood',p(doorX,doorY-.45,z-.145),[doorW-.12,.085,.035],0x694a32)
  box(`house.door.cross.upper.${h.seed}`,'wood',p(doorX,doorY+.52,z-.145),[doorW-.12,.085,.035],0x694a32)
  b.ball(`house.door.handle.${h.seed}`,'brass',p(doorX+.27,doorY,z-.17),.035,{color:0x9b7941,n:8})
  const windowY=wallBase+wallHeight-.16
  box(`house.attic.surround.${h.seed}`,'stone',p(0,windowY,-d/2-.06),[.72,.59,.1],0xb69f7e)
  box(`house.attic.window.${h.seed}`,'paint',p(0,windowY,-d/2-.13),[.43,.34,.035],0x394d4b)

  const rise=Math.tan(.49)*w/2,roofLength=Math.hypot(w/2+.24,rise)
  for (const side of [-1,1]) {
    const center=p(side*w*.25,top+rise*.5,0)
    b.box(`house.roof.${h.seed}.${side}`,'clay',center,[roofLength,.16,d+.64],
      {color:h.roofColor,rot:[0,yaw,-side*.49],dirt:(x,y)=>clamp((top+rise-y)*.1)})
    for (let row=0;row<4;row++) {
      const along=-roofLength*.36+row*roofLength*.22
      const local=[side*w*.25+along*Math.cos(.49),top+rise*.5-along*side*Math.sin(.49),0]
      const [tx,ty,tz]=p(...local)
      b.box(`house.tile.course.${h.seed}.${side}.${row}`,'clay',[tx,ty+.075,tz],[roofLength*.22,.035,d+.67],
        {color:h.roofColor,rot:[0,yaw,-side*.49]})
    }
  }
  b.plate(`house.gable.front.${h.seed}`,'plaster',[[-w/2,0],[w/2,0],[0,rise]],d+.02,
    {at:[h.x,top,h.z],rot:[0,yaw,0],color:bodyColor,wear:.52})
  const chimneyX=w*.24,chimneyY=top+rise+.45,chimneyZ=d*.16
  box(`house.chimney.${h.seed}`,'stone',p(chimneyX,chimneyY,chimneyZ),[.42,1.05,.48],0x886e59)
  box(`house.chimney.cap.${h.seed}`,'stone',p(chimneyX,chimneyY+.56,chimneyZ),[.54,.12,.57],0x75604d)
  if (h.floors===3) {
    for (const side of [-1,1]) box(`house.corner.quoin.${h.seed}.${side}`,'stone',p(side*w*.47,wallBase+wallHeight*.5,-d*.29),
      [.15,wallHeight,.17],0xbba27e)
  }
  for (const side of [-1,1]) {
    const awningY=wallBase+1.34
    box(`house.door.step.${h.seed}.${side}`,'stone',p(side*.31,base+.055,-d/2-.25),[.46,.11,.44],0x9f896d)
  }
}

function village(seed,bank,surfaces,parent,houses,site) {
  const b=builder(seed,'far')
  for (const h of houses) house(b,h,seed,houses,site)
  const chapelX=-.65,chapelZ=57,base=siteGround(chapelX,chapelZ,seed,houses,site),yaw=.06
  b.box('chapel.body','plaster',[chapelX,base+2.35,chapelZ],[4.4,4.7,3.8],{color:0xd9cfb8})
  b.box('chapel.foundation','stone',[chapelX,base+.24,chapelZ],[4.55,.48,3.95],{color:0x8e7b66})
  b.box('chapel.roof.front','clay',[chapelX,base+5.25,chapelZ-.94],[2.67,.17,4.35],{rot:[0,yaw,.48],color:0x934d38})
  b.box('chapel.roof.back','clay',[chapelX,base+5.25,chapelZ+.94],[2.67,.17,4.35],{rot:[0,yaw,-.48],color:0x934d38})
  const tx=chapelX+1.15,tz=chapelZ+.38
  b.box('chapel.tower','plaster',[tx,base+8.05,tz],[1.75,5.5,1.75],{color:0xd8cbb1})
  b.box('chapel.belfry','stone',[tx,base+10.55,tz],[1.98,.72,1.98],{color:0xb49b77})
  b.box('chapel.spire.base','clay',[tx,base+11.1,tz],[2.15,.22,2.15],{color:0x934d38})
  b.rod('chapel.finial','steel',[tx,base+11.15,tz],[tx,base+13.55,tz],.052,{n:8,end:.004,color:0x55574a})
  b.rod('chapel.crossbar','steel',[tx-.34,base+13.05,tz],[tx+.34,base+13.05,tz],.036,{n:6,end:.028,color:0x55574a})
  for (const side of [-1,1]) {
    b.box(`chapel.bell.opening.${side}`,'paint',[tx+side*.4,base+10.58,tz-.896],[.28,.39,.035],{color:0x3b4a43})
  }
  const compiled=compile(b,bank,surfaces,parent)
  compiled.name='village.architecture'
}

function masonry(builder,id,x,z,length,alongZ,seed) {
  const base=-.52,top=.88,thickness=.46,courses=6,courseH=(top-base)/courses
  if (alongZ) builder.box(`${id}.mortar`,'stone',[x,(base+top)/2,z],[thickness,top-base,length],{color:0x716753})
  else builder.box(`${id}.mortar`,'stone',[x,(base+top)/2,z],[length,top-base,thickness],{color:0x716753})
  for (let row=0;row<courses;row++) {
    const offset=(row%2)*.39+(sample(seed,id,row)-.5)*.18
    let station=-length/2-offset,block=0
    while (station<length/2) {
      const width=.48+sample(seed,id,row,block)*.48
      const start=Math.max(-length/2,station),end=Math.min(length/2,station+width),visible=end-start
      if (visible>.1) {
        const along=(start+end)/2,at=alongZ?[x,base+courseH*(row+.5),z+along]:[x+along,base+courseH*(row+.5),z]
        const size=alongZ?[thickness+.035,courseH-.016,visible-.016]:[visible-.016,courseH-.016,thickness+.035]
        const color=wallColor[Math.floor(sample(seed,id,row,block,4)*wallColor.length)]
        builder.box(`${id}.stone.${row}.${block}`,'stone',at,size,{color,
          dirt:(px,py)=>clamp((top-py)*.055),wear:(px,py,pz,ny)=>.08+.11*(1-Math.max(0,ny))})
      }
      station+=width
      block++
    }
  }
  const capCount=Math.ceil(length/.9)
  for (let i=0;i<capCount;i++) {
    const width=length/capCount+.018,along=-length/2+(i+.5)*length/capCount
    const at=alongZ?[x,top+.085,z+along]:[x+along,top+.085,z]
    const size=alongZ?[thickness+.19,.17,width]:[width,.17,thickness+.19]
    builder.box(`${id}.coping.${i}`,'stone',at,size,{color:0xb29876})
  }
}

function rearWall(root,bank,surfaces,seed) {
  const b=builder(seed+901,'far')
  for (const side of [-1,1]) {
    const length=3.92,x=side*2.996
    masonry(b,`rear-wall.${side}`,x,4.88,length,false,seed)
    b.box(`gatepost.${side}.shaft`,'stone',[side*1.073,.28,4.88],[.34,1.44,.52],{color:0x997d60})
    b.box(`gatepost.${side}.base`,'stone',[side*1.073,-.38,4.88],[.46,.27,.64],{color:0xb19773})
    b.box(`gatepost.${side}.cap`,'stone',[side*1.073,1.075,4.88],[.48,.2,.67],{color:0xb99b73})
  }
  for (let i=0;i<24;i++) {
    const x=(i-11.5)*.081
    b.rod(`gate.bar.${i}`,'steel',[x,.04,4.86],[x,1.0+.12*Math.cos(x*1.8),4.86],.014,{n:6,end:.009,color:0x343b31})
    b.rod(`gate.spear.${i}`,'steel',[x,1.0+.12*Math.cos(x*1.8),4.86],[x,1.18+.12*Math.cos(x*1.8),4.86],.023,{n:6,end:.002,color:0x343b31})
  }
  for (const y of [.15,.91]) b.box(`gate.cross.${y}`,'steel',[0,y,4.86],[1.97,.047,.03],{color:0x373d31})
  compile(b,bank,surfaces,root)
}

function sideWalls(root,bank,surfaces,seed) {
  const wings=[]
  for (const side of [-1,1]) {
    const wing=new T.Group()
    wing.name=`courtyard.wall-wing.${side}`
    wing.position.set(side*4.53,0,4.88)
    root.add(wing)
    wings.push(wing)
    const b=builder(seed+1000+side,'far')
    masonry(b,`wing.${side}`,0,-3.18,6.36,true,seed+side)
    for (const end of [-1,1]) {
      const z=end<0?-6.08:-.22
      b.box(`wing.endpost.${side}.${end}`,'stone',[0,.12,z],[.62,1.15,.62],{color:0x9c8466})
      b.box(`wing.endcap.${side}.${end}`,'stone',[0,.76,z],[.72,.14,.72],{color:0xb49a76})
    }
    compile(b,bank,surfaces,wing)
  }
  let last=NaN
  root.userData.updateSlope=angleInDegrees=>{
    if (!Number.isFinite(angleInDegrees)) return false
    const angle=T.MathUtils.degToRad(clamp(angleInDegrees,-8,12))
    if (Number.isFinite(last)&&Math.abs(angle-last)<1e-5) return false
    last=angle
    for (const wing of wings) wing.rotation.x=angle
    return true
  }
  root.userData.updateSlope(4)
}

export function valley(parent,bank,surfaces,seed,site) {
  const root=new T.Group()
  root.name='valley'
  parent.add(root)
  root.userData.updateSlope=()=>false
  const houses=housesFor(seed)
  addTerrain(root,seed,houses,site)
  addVineRows(root,seed,site,houses)
  village(seed,bank,surfaces,root,houses,site)
  if (site!=='stop') {
    rearWall(root,bank,surfaces,seed)
    sideWalls(root,bank,surfaces,seed)
  }
  return root
}
