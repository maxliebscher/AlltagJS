import * as T from 'three'
import { builder,compile } from './surfaces.js'
import { signs,bend } from '../src/geometry.js'
import { sample,clamp } from '../src/math.js'
import { roof } from './roof.js'
import { toolPegs,tap } from './yard.js'

const wall=-1.55
const timber=0x59402a,shutter=0x426451,iron=0x413c32,stone=0xaf7351
const offset=(color,k)=>new T.Color(color).multiplyScalar(k)
export function inscription(text,{color='#ead9ae',base='#254a42',width=512,height=192,weight='bold',border=true,sub=''}={}) {
  const c=document.createElement('canvas')
  c.width=width;c.height=height
  const g=c.getContext('2d')
  g.fillStyle=base;g.fillRect(0,0,width,height)
  g.fillStyle=g.strokeStyle=color
  if (border) {g.lineWidth=height*.022;g.strokeRect(height*.05,height*.05,width-height*.1,height*.9)}
  g.textAlign='center';g.textBaseline='middle'
  g.font=weight+' '+height*(sub?.44:.64)+'px Georgia, serif'
  g.fillText(text,width/2,height*(sub?.406:.537),width*.86)
  if (sub) {
    g.font='600 '+height*.15+'px Arial, sans-serif'
    g.fillText(sub,width/2,height*.77,width*.82)
  }
  const map=new T.CanvasTexture(c)
  map.colorSpace=T.SRGBColorSpace
  map.anisotropy=4
  const mat=new T.MeshStandardMaterial({map,roughness:.65})
  mat.userData={local:true,ownMap:true}
  return mat
}
function plaque(parent,text,at,w,h,options={}) {
  const mesh=new T.Mesh(new T.PlaneGeometry(w,h),inscription(text,options))
  mesh.position.set(...at)
  mesh.receiveShadow=true
  parent.add(mesh)
}
function quoin(b,x,w,base,height,n=5) {
  const dy=height/n
  for (let j=0;j<n;j++) {
    const k=sample(b.plan.seed,x,j,'lintel')
    b.box('jamb.'+x+'.'+j,'stone',[x,base+(j+.5)*dy,wall+.045],[w,.995*dy,.232+.012*k],
      {color:offset(stone,.76+k*.44),radius:.006})
  }
}
function windowBay(b,x,y) {
  const z=wall+.028,w=1.02,h=1.21
  b.box('window.recess','paint',[x,y,wall-.045],[w,h,.035],{color:0x151d1d})
  for (const s of signs) {
    quoin(b,x+s*.568,.137,y-h/2,1.21,4)
    for (let j=-1;j<2;j++) {
      b.box('window.glass.'+s+j,'glass',[x+s*.248,y+j*.375,z-.03],[.456,.358,.02],
        {color:j<0?0x2b322d:0x3c514d,radius:0})
    }
    // The downpipe and the tool rail flank this opening. Turn the leaves
    // out into the yard on their pintles, keeping the jambs clear.
    const a=x+s*.632,angle=-s*(s<0?1.503:1.524),rot=[0,angle,0]
    const leaf=(u,v,d)=>[a+s*u*Math.cos(angle)+d*Math.sin(angle),y+v,
      z+.154-s*u*Math.sin(angle)+d*Math.cos(angle)]
    for (let j=0;j<5;j++) {
      const col=offset(shutter,.68+.48*sample(a,j))
      b.box('shutter.board.'+s+j,'wood',leaf(.057+j*.098,0,-.031),[.096,1.186,.042],{color:col,rot})
    }
    for (const j of signs) {
      b.box('shutter.rail.'+s+j,'wood',leaf(.253,j*.396,0),[.498,.078,.024],{color:shutter,rot})
      b.box('shutter.strap.'+s+j,'steel',leaf(.157,j*.396,.016),[.32,.031,.009],{color:iron,rot})
      b.rod('shutter.lag.'+s+j,'steel',[a,y+j*.396,wall+.084],leaf(0,j*.396,0),.012,{color:iron})
      b.rod('shutter.hinge.'+s+j,'steel',leaf(0,j*.396-.07,.014),leaf(0,j*.396+.07,.014),.014,{color:iron})
    }
  }
  for (let j=-1;j<2;j++) b.box('window.stile.'+j,'wood',[x+j*.484,y,z],[j===0?.054:.035,h,.048],{color:0xe9d7ad})
  for (const j of [-1.5,-.5,.5,1.5]) b.box('window.rail.'+j,'wood',[x,y+j*.378,z],[1.01,.035,.045],{color:0xe9d7ad})
  b.box('window.sill','stone',[x,y-.633,z+.047],[1.43,.107,.323],{color:0xc78760,radius:.008})
  b.box('window.head','stone',[x,y+.671,z+.04],[1.323,.146,.19],{color:stone,radius:.008})
}
function barn(b,x,width) {
  const base=.027,h=2.38
  const pitch=width/16
  b.box('gate.shadow','wood',[x,base+h/2,wall-.08],[width+.04,h+.045,.069],{color:0x2a2119})
  for (let i=0;i<16;i++) {
    const X=x+(i-7.5)*pitch
    b.box('gate.board.'+i,'wood',[X,base+h/2,wall-.006],[pitch-.005,h,.06],
      {color:offset(0x743c2e,.67+sample(X,5)*.51),dirt:(x,y)=>clamp((.55-y)*1.6),radius:.002})
  }
  for (const s of signs) {
    const col=x+s*width*.25
    quoin(b,x+s*(width*.5+.105),.219,0,h+.075,7)
    for (const j of [-1,1]) {
      const y=1.21+j*.881
      b.box('gate.rail.'+s+j,'wood',[col,y,wall+.045],[width/2-.012,.116,.048],{color:0x663428})
      b.box('gate.iron.'+s+j,'steel',[col+s*.159,y,wall+.075],[width/2-.269,.041,.013],{color:iron})
      b.rod('gate.pin.'+s+j,'steel',[x+s*(width*.5+.013),y-.09,wall+.087],
        [x+s*(width*.5+.013),y+.08,wall+.087],.023,{color:iron})
      for (let i=0;i<4;i++) b.ball('gate.bolt.'+s+j+i,'steel',[col+s*(i*.161-.104),y,wall+.084],[.012,.012,.008],{color:0x625441,n:8})
    }
    b.box('gate.brace.'+s,'wood',[col,1.21,wall+.045],[.104,1.975,.045],
      {color:0x613326,rot:[0,0,s*.508]})
    b.box('gate.border.'+s,'wood',[x+s*.035,h/2+.03,wall+.047],[.059,h,.052],{color:0x56291e})
  }
  b.box('gate.head','stone',[x,h+.169,wall+.053],[width+.51,.232,.264],{color:0xac6d4b})
  b.box('gate.threshold','stone',[x,0,wall+.056],[width,.071,.232],{color:0x766758})
  b.box('gate.latch','steel',[x+.02,1.015,wall+.081],[.395,.064,.013],{color:iron})
  b.rod('gate.bolt','steel',[x-.167,1.03,wall+.103],[x+.22,1.03,wall+.103],.017,{color:0x84795d})
  b.ring('gate.pull','steel',[x+.166,.926,wall+.133],.047,.008,{axis:[0,0,1],color:0x857253})
  b.rod('gate.stem','steel',[x+.166,.974,wall+.055],[x+.166,.974,wall+.137],.014,{color:iron})
}
function construction(b) {
  const parts=[[-7,-3.872,0,3.55],[-1.385,1.657,0,3.55],[2.683,7,0,3.55],[1.657,2.683,0,.78],
    [1.657,2.683,1.988,3.55],[-3.872,-1.385,2.41,3.55]]
  for (const [a,c,l,h] of parts) {
    b.box('house.plaster.'+a+'.'+l,'plaster',[(a+c)/2,(l+h)/2,wall-.144],[c-a+.004,h-l,.284],
      {color:0xdfcfaf,dirt:(x,y)=>clamp((.87-y)*.83),radius:0})
  }
  for (const [a,c,n] of [[-7,-3.875,6],[-1.385,7,15]]) {
    const pitch=(c-a)/n
    for (let k=0;k<2;k++) for (let i=0;i<n;i++) {
      const x=a+pitch*(i+.5)
      b.box('plinth.'+k+'.'+x,'stone',[x,k*.184+.072,wall+.033],[pitch-.005,.181,.122+sample(k,i)*.02],
        {color:offset(0x9d7158,.7+sample(x,k)*.52),radius:.004})
    }
    b.box('plinth.cap.'+a,'stone',[(a+c)/2,.362,wall+.042],[c-a,.036,.16],{color:0xb0805a})
  }
  // A low sandstone return is wide enough for a pair of field gloves.
  b.box('wash.ledge','stone',[.341,.502,wall+.201],[.602,.094,.465],{color:0xb48060,radius:.008})
  b.box('wash.base','stone',[.341,.219,wall+.212],[.538,.472,.365],{color:0x94684c,radius:.006})
  b.box('wash.course','stone',[.341,.106,wall+.212],[.555,.203,.379],{color:0xa17455,radius:.006})
  barn(b,-2.628,2.48)
  windowBay(b,2.17,1.385)
  // The working bay opens towards the yard. A short tile canopy throws a
  // continuous shadow at the lintel without tilting the wall with the grade.
  for (let i=0;i<11;i++) {
    const x=-4.22+i*.542
    b.box('awning.rafter.'+i,'wood',[x,2.717,wall+.58],[.095,.128,1.47],{rot:[.227,0,0],color:timber})
  }
  b.box('awning.plate','wood',[-1.48,2.497,wall+1.178],[5.814,.158,.145],{color:timber})
  b.box('awning.soffit','wood',[-1.48,2.8,wall+.599],[5.814,.047,1.53],{rot:[.227,0,0],color:0x805038})
  for (let i=0;i<29;i++) {
    const x=-4.27+i*.198
    b.rod('awning.tile.'+i,'clay',[x,3.015,wall-.114],[x,2.665,wall+1.347],.106,
      {n:12,color:offset(0xa34b2c,.73+.42*sample(i))})
  }
  b.rod('gutter.trough','zinc',[-4.53,2.52,wall+1.42],[1.5,2.52,wall+1.42],.063,{color:0x837d6f,n:16})
  b.tube('downpipe','zinc',bend([[1.19,2.53,wall+1.42],[1.19,2.19,wall+.13],[1.19,.175,wall+.13],[1.19,.075,wall+.26]],.082),.048,
    {steps:46,color:0x696759})
  for (const y of [.431,1.99]) b.ring('pipe.band.'+y,'steel',[1.19,y,wall+.13],.05,.006,{color:iron})
  for (const [i,[x,y,z]] of toolPegs.entries()) {
    b.box('peg.block.'+i,'wood',[x,y,wall+.038],[.147,.117,.081],{color:0x714b2d})
    b.rod('peg.shaft.'+i,'steel',[x,y,wall+.046],[x,y,z+.038],.005,{color:0x594f41})
    b.rod('peg.tip.'+i,'steel',[x,y,z+.038],[x,y+.02,z+.039],.005,{color:0x594f41})
  }
  const [x,y,z]=tap
  b.rod('tap.plate','brass',[x,y,wall],[x,y,wall+.042],.077,{color:0x735836})
  b.rod('tap.neck','brass',[x,y,wall+.026],[x,y,z-.063],.022,{color:0x9c743d})
  b.tube('tap.nose','brass',bend([[x,y,z-.124],[x,y,z],[x,y-.091,z]],.061),.018,{color:0xb89154})
  b.rod('tap.valve','brass',[x,y,z-.104],[x,y+.084,z-.104],.018,{color:0x947642})
  b.ring('tap.wheel','paint',[x,y+.086,z-.104],.051,.008,{color:0x9f4430})
  for (let i=0;i<3;i++) {
    const a=2*Math.PI*i/3
    b.rod('tap.spoke.'+i,'paint',[x,y+.086,z-.104],[x+.051*Math.sin(a),y+.086,z-.104+.051*Math.cos(a)],.005,{color:0x873a29})
  }
  b.ring('tap.lip','brass',[x,y-.082,z],.019,.003,{color:0xa78a59})
  b.rod('tap.bore','steel',[x,y-.092,z],[x,y-.09,z],.014,{color:0x302b22})
}
export function courtyard(scene,bank,patterns,seed) {
  const b=builder(seed,'near')
  construction(b)
  const rafters=builder(seed)
  roof(rafters,0,3.55,wall,14,seed)
  rafters.box('barn.back','plaster',[0,1.42,wall-4.82],[14,4.26,.224],{color:0xba9c79})
  for(const s of signs) {
    const x=s*7
    rafters.box('barn.end','plaster',[x-s*.112,1.41,wall-2.48],[.224,4.28,4.92],{color:0xbba17d})
    rafters.box('return.wall','plaster',[x,1.428,1.61],[.269,4.27,6.687],{color:s<0?0xc2a582:0xcfa975})
    for(let i=0;i<5;i++){
      const z=-.87+i*1.25
      rafters.box('return.tie','wood',[x-s*.19,1.78,z],[.114,3.57,.108],{color:0x68442d})
    }
    for (const z of [.38,2.88]) {
      rafters.box('wing.brace','wood',[x-s*.19,.797,z+.49],[.107,1.83,.106],
        {rot:[s*.59,0,0],color:timber})
      rafters.box('wing.recess','wood',[x-s*.163,2.38,z+.51],[.065,.714,.812],{color:0x382d24})
      for (let j=-3;j<=3;j++) rafters.box('wing.louvre','wood',[x-s*.216,2.38+j*.092,z+.51],
        [.086,.074,.826],{color:j%2?0x476953:0x3e5b46,rot:[0,0,s*.21]})
    }
    for (let k=0;k<2;k++) rafters.box('return.plate','wood',[x-s*.18,1.58+1.79*k,1.62],[.145,.198,6.718],{color:0x67452c})
  }
  // High vents and a lintel stop the roof line reading as a flat screen.
  for (const x of [-3.88,-1.11,1.53,4.23]) {
    rafters.box('vent.reveal','wood',[x,3.221,wall+.017],[.613,.319,.035],{color:0x37291b})
    for (let k=-2;k<=2;k++) rafters.box('vent.louvre','wood',[x,3.22+k*.054,wall+.05],
      [.598,.04,.05],{color:k%2?0x634429:0x745939,rot:[.42,0,0]})
    rafters.box('vent.sill','stone',[x,3.045,wall+.048],[.686,.057,.14],{color:stone})
  }
  const house=compile(b,bank,patterns,scene)
  compile(rafters,bank,patterns,house)
  plaque(house,'17',[.139,1.792,wall+.015],.195,.168,{width:256,height:224,base:'#25424c'})
  plaque(house,'WEINVERKAUF',[-2.616,1.695,wall+.084],.761,.218,
    {base:'#f0ddb4',color:'#542c20',width:768,height:208,sub:'AB HOF'})
  return house
}
