import { X, Y, Z, add, sub, mul, unit } from '../math.js'
import { signs, circle, bend, profileGrid } from '../geometry.js'

function strap(b,name,path) {
  const section=[[.002,0],[.002,.008],[.0005,.011],[-.001,.011],[-.002,.009],
    [-.002,-.009],[-.001,-.011],[.0005,-.011],[.002,-.008]]
  const rows=path.map((p,i)=>{
    const [dx,dy]=unit(sub(path[Math.min(path.length-1,i+1)],path[Math.max(0,i-1)]))
    return section.map(([r,z])=>add(p,[-dy*r,dx*r,z]))
  })
  b.add(name+'.loop','zinc',profileGrid(rows),{color:0xbcc0b7,wear:(x,y)=>y>.37?.62:.18})
  if (b.near) for (const side of signs) {
    b.tube(name+'.hem.'+side,'zinc',path.map(p=>add(p,[0,0,.0095*side])),.0017,
      {sides:5,steps:44,color:0xdfdbca,wear:.56})
  }
}
function sleeve(b,name,pivot,axis,half,color) {
  const profile=[[.0101,-half],[.0126,-half],[.0138,.002-half],[.0138,.005-half],
    [.0129,.007-half],[.0129,half-.007],[.0138,half-.005],[.0138,half-.002],
    [.0126,half],[.0101,half],[.0101,-half]]
  b.lathe(name,'zinc',profile,{axis,at:pivot,color,n:b.detail(32,18,10),wear:.87})
  if(b.near) for (const s of signs) for (let i=0;i<2;i++) {
    b.ring(name+'.crease.'+s+'.'+i,'zinc',add(pivot,mul(axis,(half-.012-i*.004)*s)),
      .01285,.00065,{axis,n:24,sides:4,color:0x9b9d91})
  }
}

export function wateringCan(b,plan) {
  b.rig='vessel'
  const {radius:r,base,lip:h,outlet}=plan.measures
  const zinc={color:0xb3b6aa,dirt:(x,y,z)=>{
    const toe=.63*Math.max(0,1-y/.058)
    const run=.21*Math.max(0,1-Math.abs(x+.031)/.037)*Math.max(0,1-y/.244)
    return Math.min(1,.058+toe+run+(z<-.114?.14:0))
  }}
  const wall=[[0,.01],[r-.006,.01],[r-.003,.005],[r,.003],[r+.001,.008],[r+.001,.018],
    [r,.021],[r,.064],[r+.0014,.067],[r+.0014,.07],[r,.073],[r,.225],
    [r+.0014,.228],[r+.0014,.232],[r,.235],[r,h-.009],[r+.001,h-.002],
    [r+.001,h],[r-.001,h],[r-.001,h-.012],[r-.001,base+.003],[r-.004,base],[0,base]]
  b.lathe('shell.sheet','zinc',wall,{...zinc,n:b.detail(72,40,20)})
  b.ring('shell.beading','zinc',[0,h-.001,0],r,.0036,{color:0xd9d8c6,wear:.46})
  b.ring('shell.foot','steel',[0,.004,0],r+.001,.004,{color:0x7d7f71,dirt:.77})
  if (!b.far) {
    if(b.near) {
      // The lap is on the back of the sheet. Two uneven solder fillets
      // meet the heel, where condensate sits after watering.
      b.box('shell.lap','zinc',[.0046,.149,-.1212],[.0126,.259,.0012],{color:0xa1a094,radius:.0004,dirt:.32})
      b.rod('shell.solder','zinc',[.011,.019,-r],[.011,h-.006,-r],.0011,{n:6,color:0x9d9884,dirt:.31})
      for(const s of signs) for(let j=0;j<2;j++) {
        const ay=j?.252:.075
        b.ring('handle.washer.'+s+'.'+j,'zinc',[-.1183,ay,s*.013],.0042,.001,
          {axis:X,n:12,sides:5,color:0xa9997d})
      }
    }
    b.rod('shell.joint','zinc',[0,.015,-r],[0,h,-r],.0023,{color:0x85887e,n:6})
    for (const y of [.0685,.23]) b.ring('shell.rib.'+y,'zinc',[0,y,0],r+.001,.0019,{color:0xd7d8cb})
  }
  // The bail and the rear grip use folded strip stock, paired with riveted ears.
  const path=bend([[-.125,.246,0],[-.133,.405,0],[.133,.405,0],[.125,.246,0]],.069,8)
  strap(b,'bail',path)
  sleeve(b,'bail.handle',[0,.405,0],X,.064,0xd0cec0)
  strap(b,'handle',bend([[-.115,.25,0],[-.21,.258,0],[-.21,.065,0],[-.119,.069,0]],.046,8))
  sleeve(b,'handle.bar',[-.21,.164,0],Y,.052,0xc7c5b7)
  if (!b.far) {
    for(const y of [.069,.249]) {
      b.box('handle.ear.'+y,'zinc',[-.122,y,0],[.007,.035,.038],{color:0x999d91,radius:.003})
      for(const s of signs) b.rod('handle.eye.'+y+'.'+s,'steel',[-.118,y,.013*s],
        [-.128,y,.013*s],.0035,{color:0x847d6b,n:8})
    }
    const contour=circle(.043,28).map(([v,z])=>[Math.sqrt(r*r-z*z)+.0018,.073+v*1.24,z])
    b.tube('spout.saddle','zinc',contour,.0029,{closed:true,steps:36,sides:6,color:0xa7a798,dirt:.32})
  }
  for (const s of signs) {
    b.box('bail.strap.'+s,'zinc',[s*.123,.259,0],[.006,.052,.033],{color:0x9ea094})
    if (plan.style.construction==='welded') {
      for (const z of [-.016,.016]) b.rod('ear.seam.'+s+'.'+z,'steel',[s*.122,.234,z],[s*.122,.283,z],.0018,{n:6})
    } else {
      for (const z of [-.01,.01]) b.ball('bail.rivet.'+s+'.'+z,'steel',[s*.128,.247,z],[.003,.004,.004],{n:8})
    }
  }
  const root=[.093,.052,0],axis=unit([.8,.6,0])
  const throat=sub(outlet,mul(axis,.054)), tubeAxis=unit(sub(throat,root)), L=Math.hypot(...sub(throat,root))
  b.lathe('spout.taper','zinc',[[.032,0],[.035,.035],[.033,.049],[.014,L-.021],
    [.014,L],[.0125,L],[.0125,L-.021],[.031,.049],[.033,.036],[.03,0]],{at:root,axis:tubeAxis,...zinc,n:b.detail(32,18,10)})
  b.ring('spout.solder','steel',add(root,mul(tubeAxis,.045)),.033,.0026,{axis:tubeAxis,color:0x929689})
  const tie=add(root,mul(tubeAxis,.225))
  b.rod('spout.tie','zinc',[.117,.23,0],tie,.0049,zinc)
  b.ring('spout.clamp','zinc',tie,.0233,.0021,{axis:tubeAxis,color:0xd8d7c8})
  b.box('spout.ear','steel',[.123,.23,0],[.009,.023,.024],{color:0x928e7d,radius:.004})
  b.lathe('rose.funnel','brass',[[.016,-.065],[.017,-.057],[.017,-.046],[.042,-.018],[.047,-.01],
    [.048,0],[.045,0],[.045,-.009],[.04,-.015],[.014,-.044],[.014,-.065]],{axis,at:outlet,n:b.detail(44,24,12),color:0xa7814d})
  if(!b.far){
    b.rod('rose.socket','brass',sub(outlet,mul(axis,.071)),sub(outlet,mul(axis,.051)),.0179,
      {n:12,open:true,axis,color:0xa88845})
    for(let i=0;i<3;i++) b.ring('rose.thread.'+i,'brass',sub(outlet,mul(axis,.052+i*.006)),
      .0174,.00145,{axis,color:0xe1b566,n:24,sides:5})
    b.ring('rose.seal','rubber',sub(outlet,mul(axis,.071)),.0153,.0019,{axis,color:0x3c3020})
  }
  const holes=[]
  if (b.near) {
    holes.push(circle(.0017,7))
    for (let row=1;row<=4;row++) for (let i=0;i<row*6;i++) {
      const t=2*Math.PI*i/(row*6)+row*.24
      holes.push(circle(.00155,6,.0094*row*Math.cos(t),.0094*row*Math.sin(t)))
    }
  }
  b.plate('rose.disc','brass',circle(.046,b.detail(48,24,12)),.0016,
    {holes,at:outlet,rot:[0,Math.PI/2,Math.atan2(.6,.8),'ZXY'],color:0xdab270,bevel:0,wear:.37})
  b.ring('rose.hem','brass',outlet,.046,.0026,{axis,color:0xc2985b})
  if (b.near) b.rod('rose.recess','steel',sub(outlet,mul(axis,.012)),sub(outlet,mul(axis,.011)),.039,
    {color:0x231e14,n:24})
}
