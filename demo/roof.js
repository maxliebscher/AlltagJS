import * as T from 'three'
import { profileGrid } from '../src/geometry.js'
import { sample } from '../src/math.js'

// The foreground roofs are scenery. Rows of pan tiles overlap by 55 mm and
// share indices along their crests. No tile needs its own draw call.
export function roof(b,x,y,z,width,seed,{chimney=true,depth=2.69}={}) {
  const fall=.655,rise=fall*depth,front=z+.404,back=front-depth
  b.box('eaves','wood',[x,y-.053,z+.107],[width+.12,.149,.462],{color:0x68422b})
  b.box('soffit','wood',[x,y-.094,z+.055],[width+.15,.041,.59],{color:0x4d3023})
  b.rod('gutter','zinc',[x-width*.5,y-.029,front+.011],[x+width*.5,y-.029,front+.011],.055,
    {n:12,color:0x625e54})
  const n=Math.ceil(width/.195),pitch=width/n,layers=Math.ceil(depth/.313)
  const length=depth/layers
  const w=width/2
  for(const s of [-1,1]) {
    const at=x+s*(w-.036)
    b.plate('gable','plaster',[[front,y-.1],[back,y+rise-.025],[back-depth,y-.1]],.085,
      {at:[at,0,0],rot:[0,-Math.PI/2,0],bevel:0,color:0xd9bf99})
    for (const dir of [-1,1]) b.rod('verge','wood',[at,y,back+dir*depth],
      [at,y+rise,back],.044,{n:6,color:0x573525})
  }
  for(const side of [-1,1]) {
    b.box('deck','wood',[x,y+rise*.5,back+side*depth*.5],[width,.058,Math.hypot(depth,rise)],
      {rot:[side*Math.atan(fall),0,0],color:0x4d2e23})
    for(let i=0;i<layers;i++) {
      const strip=Array.from({length:3*n+1},(_,k)=>{
        const lift=[.009,.029,.08][k%3]
        return [x-w+k*pitch/3,lift]
      })
      const rows=[[0,.029],[.008,.061],[length+.055,.014]].map(([dy,r])=>{
        const d=i*length+dy
        return strip.map(([u,v])=>[u,y+d*fall+(r+v*.66),back+side*(depth-d)])
      })
      const tiles=profileGrid(rows,side<0,false)
      b.add('pantile.'+side+'.'+i,'clay',tiles,{color:0x9b4426,
        shade:(u,v)=>.69+.45*sample(i,seed,Math.round((u-x)/pitch))+.044*Math.cos(v*60)})
    }
  }
  b.rod('ridge','clay',[x-w-.042,y+rise+.12,back],[x+w+.042,y+rise+.12,back],.116,{n:12,color:0xae5030})
  if(chimney) {
    const sign=seed%2?1:-1
    const u=x+sign*width*.238,v=back+.789,top=y+rise+.825
    b.box('stack','plaster',[u,top-.796,v],[.389,1.598,.474],{color:0xb89576,dirt:.35})
    for(let k=0;k<4;k++) b.box('brick.course','stone',[u,top-.147+.092*k,v],[.407,.088,.487],
      {color:new T.Color(0x9a4f35).multiplyScalar(.87+.22*sample(seed,k))})
    b.box('flue.cap','stone',[u,top+.184,v],[.505,.071,.584],{color:0x7d6856})
    b.rod('cowl','clay',[u,top+.218,v],[u,top+.407,v],.128,{n:14,end:.099,color:0x74402e})
    b.rod('flue','steel',[u,top+.4,v],[u,top+.409,v],.078,{n:14,color:0x312c27})
  }
}
