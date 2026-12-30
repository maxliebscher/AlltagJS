import * as T from 'three'
import { builder,compile } from './surfaces.js'
import { signs } from '../src/geometry.js'
import { sample } from '../src/math.js'
import { inscription } from './court.js'
import { roof } from './roof.js'

const timber=0x5d402c, red=0x8c4031, pine=0x305143
const stone=0xb8815e
const aged=(color,key)=>new T.Color(color).multiplyScalar(.79+.31*sample(key))
function door(b,x,z,h=2.31,w=1.25,paint=pine) {
  b.box('recess','wood',[x,h/2,z],[w+.03,h,.095],{color:0x302a1e})
  for (let j=0;j<10;j++) b.box('board.'+j,'wood',[x+w*(j-4.5)/10,h/2+.011,z+.069],
    [w/10-.004,h-.019,.05],{color:aged(paint,x+j)})
  for (const s of signs) {
    b.box('jamb.'+s,'stone',[x+s*(w/2+.07),h/2,z+.051],[.146,h+.039,.226],{color:stone})
    b.box('strap.'+s,'steel',[x-w*.23,h/2+s*h*.341,z+.107],[w*.566,.045,.02],{color:0x413b2e})
  }
  b.box('lintel','stone',[x,h+.081,z+.046],[w+.385,.181,.254],{color:stone})
  b.box('sill','stone',[x,.033,z+.071],[w+.058,.075,.28],{color:0x846857})
  b.rod('knob','brass',[x+w*.31,.967,z+.078],[x+w*.31,.967,z+.137],.028)
  b.ball('knob.tip','brass',[x+w*.31,.967,z+.138],.039)
}
function windowKit(b,x,y,z,w=1.04,h=1.15,finish=pine) {
  b.box('reveal','wood',[x,y,z+.031],[w+.053,h+.084,.087],{color:0x33291e})
  b.box('glass','glass',[x,y,z+.08],[w,h,.019],{color:0x394b48})
  for (const s of [-1,0,1]) {
    b.box('frame.upright','wood',[x+s*w*.49,y,z+.104],[.042,h,.027],{color:0xe6d7b6})
    b.box('frame.bar','wood',[x,y+s*h*.48,z+.104],[w,.039,.029],{color:0xe6d7b6})
  }
  for (const s of signs) {
    b.box('shutter','wood',[x+s*w*.753,y,z+.063],[w*.451,h,.082],{color:aged(finish,x+s)})
    for (let k=0;k<11;k++) b.box('louvre.'+k,'wood',[x+s*w*.753,y+(k-5)*h*.079,z+.105],[w*.36,.059,.03],{rot:[.32,0,0],color:finish})
    for (const j of signs) b.box('clamp','steel',[x+s*w*.651,y+j*h*.34,z+.132],[.16,.031,.012],{color:0x3e392e})
  }
  b.box('stone.sill','stone',[x,y-h*.5-.062,z+.123],[w+.221,.091,.284],{color:stone})
}
function base(b,x,z,w,h,col=0xd4bf96) {
  b.box('wash','plaster',[x,h/2-.17,z-.141],[w,h+.34,.282],{color:col})
  // Close the sides under the tiled gables and the rear of the roof. A
  // high camera in the court can see past the staggered street frontage.
  for (const sign of signs) {
    b.box('gable.return','plaster',[x+sign*(w/2-.078),h/2-.56,z-2.53],[.156,h+1.12,4.71],{color:col})
    b.box('gable.tie','wood',[x+sign*(w/2-.061),h-.132,z-2.55],[.17,.205,4.72],{color:timber})
  }
  b.box('back','plaster',[x,h/2-.56,z-4.836],[w,h+1.12,.19],{color:col})
  const count=Math.ceil(w/.6)
  for (let i=0;i<count;i++) for (let j=0;j<2;j++)
    b.box('stone.'+i+j,'stone',[x+(i-(count-1)*.5)*w/count,j*.182+.071,z+.024],
      [w/count-.006,.178,.104],{color:aged(stone,i+j*.48+x)})
  b.box('eave','wood',[x,2.846,z+.12],[w+.048,.189,.245],{color:timber})
  roof(b,x,h,z,w,b.plan.seed+Math.floor(x*19),{chimney:x!==.04})
}
function neighbours(b,z,left,right) {
  // Flank the immediate street with adjacent façades. A setback and return
  // wall leave the foreground doorway readable from an oblique camera.
  for(const s of signs) {
    const edge=s<0?left:right,x=edge+s*3.48,front=z-(s<0?.69:.36)
    const h=s>0?4.636:4.264
    base(b,x,front,6.99,h,s<0?0xc0ad8e:0xd9bf84)
    b.box('endwall','plaster',[edge+s*.059,h/2-.2,(z+front)*.5-.276],[.131,h+.4,z-front+.569],{color:0xab987c})
    door(b,x+s*1.72,front,2.214,1.37,s<0?red:pine)
    for (const i of [-1,1]) {
      windowKit(b,x+i*1.68,3.54,front,.838,1.008,s<0?red:pine)
    }
    windowKit(b,x-s*1.52,1.545,front,1.13,1.327,s<0?pine:red)
    b.rod('stack.pipe','zinc',[edge+s*.2,.04,front+.168],[edge+s*.2,h,front+.168],.052,{color:0x797267})
  }
}
function addSign(parent,label,at,width,height,options) {
  const mesh=new T.Mesh(new T.PlaneGeometry(width,height),inscription(label,options))
  mesh.position.set(...at)
  mesh.receiveShadow=true
  parent.add(mesh)
}

// A neighbouring barn closes the west side of the farmyard behind the pump.
function barnReturn(b) {
  const x=-6.791
  b.box('return.plinth','stone',[x,.052,1.63],[.41,1.94,7.263],{color:0x9c7658})
  b.box('return.plaster','plaster',[x,2.39,1.63],[.34,2.94,7.263],{color:0xd9c298})
  for(const height of [.98,2.84,3.8])b.box('return.plate','wood',[x+.152,height,1.63],[.123,.125,7.263],{color:timber})
  for(let i=0;i<6;i++)b.box('return.post.'+i,'wood',[x+.152,2.4,-1.932+i*1.424],[.117,2.84,.119],{color:timber})
  for (const z of [-1.22,3.047,4.462]) {
    b.box('return.recess','wood',[x+.177,1.918,z],[.028,.938,.726],{color:0x2a2921})
    for(let i=0;i<7;i++) b.box('return.louvre','wood',[x+.206,1.532+i*.126,z],[.071,.109,.723],{rot:[0,0,.24],color:aged(pine,i)})
    for(const s of signs)b.box('return.sill','stone',[x+.185,1.918+s*.498,z],[.221,.105,.862],{color:stone})
  }
  for(let i=0;i<21;i++) b.box('return.door','wood',[x+.239,1.038,-.385+i*.128],[.055,3.396,.123],{color:aged(0x754c35,i)})
  for(const s of signs) {
    b.box('return.brace','wood',[x+.281,1.44,.893+s*.661],[.055,2.58,.116],{rot:[s*.471,0,0],color:timber})
    b.box('return.strap','steel',[x+.321,1.524+s*.843,.893],[.029,.056,2.68],{color:0x403931})
  }
  b.box('return.eaves','wood',[x+.136,3.783,1.63],[.712,.136,7.696],{color:timber})
  b.box('return.roof','clay',[x-1.11,4.64,1.63],[3.6,.137,7.696],{rot:[0,0,-.496],color:0x8e482e})
  b.rod('return.gutter','zinc',[x+.487,3.811,-2.14],[x+.487,3.811,5.455],.061,{n:12})
}
export function gate(scene,bank,surfaces,seed) {
  const b=builder(seed)
  const center=.647,r=.874,z=-1.97,head=1.95
  neighbours(b,z,-6.894,7)
  barnReturn(b)
  base(b,-3.56,z,6.677,4.2,0xe5c493)
  base(b,4.26,z,5.48,4.2,0xddc5a6)
  roof(b,center,4.217,z,1.805,seed,{chimney:false})
  for (const x of [-5.62,-3.24,-1.21,2.822,5.55]) windowKit(b,x,3.529,z,.907,.902,x<0?pine:red)
  door(b,-5.62,z)
  door(b,5.55,z,2.19,1.04,red)
  windowKit(b,-3.74,1.96,z,.748,.636)
  // Recessed serving hatch above the folding table, closed for storage.
  for (let i=0;i<8;i++) {
    b.box('hatch.slats.'+i,'wood',[3.59+(i-3.5)*.136,1.63,z+.035],[.132,1.07,.064],{color:aged(red,i)})
  }
  for(const s of signs){
    b.box('hatch.jamb.'+s,'stone',[3.59+s*.6,1.625,z+.031],[.11,1.12,.18],{color:stone})
    b.box('hatch.rail.'+s,'wood',[3.59,1.63+s*.396,z+.079],[1.046,.078,.035],{color:red})
    b.box('hatch.sill.'+s,'stone',[3.59,1.63+s*.59,z+.079],[1.332,.115,.267],{color:stone})
  }
  windowKit(b,2.229,1.716,z,.771,.98)
  windowKit(b,-1.7,1.812,z,.98,1.08,red)
  // Two matching intrados edges keep the plaster fill out of the passage.
  const contour=[[-r,2.32],[r,2.32]]
  for (let i=0;i<=28;i++) {
    const a=i/28*Math.PI
    contour.push([r*Math.cos(a),r*Math.sin(a)])
  }
  b.plate('arch.fill','plaster',contour,.32,{at:[center,head,z-.16],color:0xe1c8a4,bevel:0})
  for (let i=0;i<15;i++) {
    const at=(a,k)=>[k*Math.cos(a),k*Math.sin(a)]
    const a=i/15*Math.PI+.002,d=(i+1)/15*Math.PI-.002
    const radius=i===7?r+.287:r+.215
    b.plate('arch.stone.'+i,'stone',[at(a,r),at(a,radius),at(d,radius),at(d,r)],.375,
      {at:[center,head,z-.054],color:aged(stone,i+.071),bevel:.003})
  }
  for (const s of signs) {
    const x=center+s*(r+.099)
    for (let k=0;k<6;k++) b.box('arch.pier.'+s+'.'+k,'stone',[x,(k+.5)*head/6,z-.057],
      [.216,head/6-.006,.38],{color:aged(stone,k+s*.38)})
    b.box('springer.'+s,'stone',[x,head-.054,z-.045],[.29,.109,.424],{color:0xca936d})
    b.box('door.open.'+s,'wood',[center+s*.857,1.021,z-.761],[.072,2.058,1.32],{color:0x64392d})
    for (let i=0;i<10;i++) b.box('door.slat.'+s+'.'+i,'wood',[center+s*.81,1.031,z-.18-i*.129],
      [.018,2.015,.124],{color:aged(0x754231,s+i)})
    b.box('passage.flank.'+s,'plaster',[center+s*1.039,1.094,z-1.383],[.294,2.788,2.73],{color:0xad936f})
  }
  // The return of the arch is seen in the reverse shot. Carry the
  // plaster intrados through to the far opening of the passage.
  for (let i=0;i<18;i++) {
    const a=(i+.5)*Math.PI/18
    b.box('vault','plaster',[center+(r+.045)*Math.cos(a),head+(r+.045)*Math.sin(a),z-1.54],
      [.105,.175,2.526],{color:0xc2a984,rot:[0,0,a]})
  }
  b.box('ledge','stone',[2.142,.858,-1.678],[1.089,.152,.625],{color:stone})
  b.box('ledge.apron','stone',[2.142,.413,-1.739],[1.011,.818,.459],{color:0x91694c})
  for (let j=0;j<13;j++) b.rod('ridge.tile.'+j,'clay',[-.275+j*.151,3.211,z-.24],[-.275+j*.151,3.081,z+.359],
    .087,{n:8,color:aged(0x98472a,j)})
  base(b,.7,-6.52,10,3.79,0xd7b47e)
  windowKit(b,.103,1.61,-6.52)
  door(b,2.151,-6.52,2.151,1.14)
  const root=compile(b,bank,surfaces,scene)
  addSign(root,'1981',[center,2.948,z+.142],.218,.108,{base:'#b3815b',color:'#5c382c',border:false})
  return root
}
export function stopStreet(scene,bank,surfaces,seed) {
  const b=builder(seed)
  const z=-2.867
  neighbours(b,z,-7.43,8.13)
  base(b,-4.59,z,5.68,4.95,0xcb9e70)
  base(b,.04,z,3.58,4.87,0xe3d5b9)
  base(b,4.98,z,6.3,4.88,0xcdab83)
  b.box('cafe.frame','wood',[.024,1.328,z+.042],[2.614,1.711,.124],{color:pine})
  for (let i=0;i<4;i++) {
    const x=(i-1.5)*.62
    b.box('cafe.pane.'+i,'glass',[x,1.34,z+.113],[.58,1.48,.02],{color:0x31443f})
    b.box('cafe.sash.'+i,'wood',[x,1.69,z+.125],[.598,.039,.037],{color:0xd9c699})
    b.box('cafe.curtain.'+i,'cloth',[x,.912,z+.137],[.566,.571,.021],{color:0xf0d6a5})
    for (let j=0;j<10;j++) b.rod('drape.'+i+'.'+j,'cloth',[x+(j-4.5)*.053,.629,z+.145],
      [x+(j-4.5)*.051,1.188,z+.145],.026,{color:j%2?0xd4b387:0xdac29b,n:6})
  }
  b.box('cafe.sill','stone',[.024,.49,z+.167],[2.817,.117,.342],{color:0xb18466})
  door(b,6.603,z,2.28,1.25,red)
  door(b,-6.911,z,2.31,.89)
  for (const x of [-3.23,3.507]) windowKit(b,x,1.58,z,1.156,1.2,x<0?pine:red)
  for (const x of [-5.788,-3.215,-.122,3.525,5.77]) windowKit(b,x,3.851,z,1,1.142)
  for (const x of [-1.816,1.79]) {
    b.rod('pipe','zinc',[x,.087,z+.137],[x,4.802,z+.137],.055,{color:0x615d4d})
    for (const y of [.512,1.944,3.861]) b.ring('pipe.clasp','steel',[x,y,z+.137],.057,.008)
  }
  for (let i=0;i<20;i++) {
    const x=-1.65+i*.171
    const color=i%2?0x48664a:0xdfd5b0
    b.box('shop.awning.'+i,'cloth',[x,2.604,z+.496],[.171,.036,1.052],{color,rot:[.312,0,0]})
    b.box('shop.valance.'+i,'cloth',[x,2.383,z+.996],[.171,.159,.026],{color})
  }
  for (const x of [-1.69,1.697]) {
    b.rod('strut','steel',[x,2.088,z+.07],[x,2.428,z+.989],.014,{color:pine})
    b.rod('awning.bar','steel',[x,2.723,z+.05],[x,2.428,z+.989],.016,{color:pine})
  }
  const opposite=builder(seed+1)
  for(const [x,w,h,tone] of [[-11.4,8.2,4.76,0xc0ad8e],[-4.5,5.6,4.18,0xe5c393],[1.35,6.1,4.66,0xe6d6ad],[9.65,10.5,4.27,0xd4a573]]) {
    const z=-8.26
    base(opposite,x,z,w,h,tone)
    door(opposite,x-1.518,z,2.14,1.368,x<0?red:pine)
    for (const [j,u] of [-1.4,1.39].entries()) windowKit(opposite,x+u,3.456,z,.88,1,j?red:pine)
    windowKit(opposite,x+1.132,1.49,z,.966,1.158,x<0?pine:red)
  }
  const main=compile(b,bank,surfaces,scene)
  // End the street with occupied cross-street façades on both sides.
  // Shallow steps cover the grade all the way to the opposite frontage.
  for (const s of signs) {
    const end=builder(seed+9+s,'far')
    base(end,0,0,11.36,4.66,s<0?0xcbb58d:0xddcdb3)
    end.box('footing','stone',[0,-.96,-.145],[11.36,1.96,.29],{color:0x9d846c})
    door(end,0,0)
    for (const side of signs) {
      windowKit(end,3.21*side,1.54,0)
      for (const x of [1.32,3.98]) windowKit(end,x*side,3.53,0,.85,1.06,red)
    }
    const corner=compile(end,bank,surfaces,main)
    corner.rotation.y=-s*Math.PI/2
    corner.position.set(12.13*s,0,2.7)
  }
  const farSide=compile(opposite,bank,surfaces,main)
  farSide.rotation.y=Math.PI
  main.userData.opposite=farSide
  addSign(main,'ZUM REBSTOCK',[.039,2.823,z+.255],1.863,.335,{color:'#ecd7a8',base:'#333c2a',width:1024})
  addSign(main,'Hauptstraße',[2.352,2.416,z+.06],.691,.158,{color:'#f9eeda',base:'#243556'})
  return main
}
export function asphalt(deck,bank,surfaces,seed) {
  const b=builder(seed)
  b.box('road.surface','stone',[0,-.106,5.931],[24,.058,9.382],{color:0x514f48})
  for(let i=0;i<31;i++) b.box('kerb.'+i,'stone',[(i-15)*.522,-.036,1.346],[.518,.085,.133],
    {color:aged(0x999687,i+seed)})
  for(let i=0;i<8;i++) b.box('road.line.'+i,'paint',[(i-3.5)*2.73,-.075,3.91],[1.56,.002,.071],
    {color:0xd9cfaf})
  compile(b,bank,surfaces,deck)
}
