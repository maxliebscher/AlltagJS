import { BufferGeometry, Float32BufferAttribute } from 'three'
import { X, add, sub, mul, unit, sample, clamp, cross } from '../math.js'
import { signs, bend, paintOf, profileGrid, circle } from '../geometry.js'

import { rim,cargoLevel } from './tray.js'
const tau=Math.PI*2
const iron=0x5c5142, ochre=0xc59133, edge=0x978266
function stationsFor(near) {
  return near?[.058,.092,.17,.285,.4,.515,.63,.745,.86,.956,.988,1]:[.058,.45,.91,1]
}
function bowl(b,paint) {
  const n=b.detail(88,44,20)
  const row=fn=>Array.from({length:n},(_,i)=>fn(i*tau/n))
  const floor=(y,k)=>row(a=>{const [x,,z]=rim(a,0);return [x*k,y,.006+(z-.006)*k]})
  const stations=stationsFor(b.near)
  const shell=[floor(.332,0),floor(.332,.86),floor(.334,.964),floor(.334,.964),
    ...stations.map(t=>row(a=>rim(a,t))),
    ...stations.slice().reverse().map(t=>row(a=>rim(a,t,.0022))),
    floor(.338,.956),floor(.338,.956),floor(.336,.86),floor(.336,0)]
  // Develop both sides against one fixed mid-height circumference. Using the
  // changing length of each station as U shears paint into diagonal streaks.
  const sheet=profileGrid(shell)
  const {uv,position,normal}=sheet.attributes
  const mid=row(a=>rim(a,.53))
  const s=[0]
  for (let i=1;i<=n;i++) s.push(s[i-1]+Math.hypot(...sub(mid[i%n],mid[i-1])))
  const total=s.at(-1), repeats=Math.round(total/.49)
  for (let j=0;j<shell.length;j++) for (let k=0;k<=n;k++) {
    const index=j*(n+1)+k,inside=j>=shell.length/2
    const station=(inside?shell.length-1-j:j)-4
    if (station>=0) {
      const t=stations[station], a=tau*k/n
      uv.setXY(index,s[k]/total*repeats,t*.745+(inside?.275:0))
      if (station>0) {
        const du=sub(rim(a+.0001,t),rim(a-.0001,t))
        const dv=sub(rim(a,t+.0001),rim(a,t-.0001))
        const outward=unit(cross(unit(du),unit(dv)))
        normal.setXYZ(index,...mul(outward,inside?-1:1))
      }
    } else if (station===-1) {
      uv.setXY(index,s[k]/total*repeats,inside?.275:0)
    } else {
      uv.setXY(index,position.getX(index)*2,position.getZ(index)*2)
      normal.setXYZ(index,0,inside?1:-1,0)
    }
  }
  b.add('tray.sheet','paint',sheet,{color:paint,
    wear:(x,y)=>clamp((.394-y)*12)+clamp((y-.599)*10),
    dirt:(x,y)=>clamp((.477-y)*5),shade:(x,y)=>.85+.17*clamp((y-.335)*6)})
  const lip=row(a=>rim(a,1))
  b.tube('tray.hem','paint',lip,.008,{color:paint,closed:true,wear:.82,steps:n,sides:b.detail(10,6,4)})
  if (!b.far) {
    b.tube('tray.fold','steel',row(a=>add(rim(a,.985,-.002),[0,-.003,0])),.0024,
      {color:edge,closed:true,steps:n,sides:5})
    if (b.plan.style.construction==='riveted') for (const s of signs) for (const f of signs) {
      const pin=[s*.146,.338,f*.181]
      b.ball('tray.rivet.'+s+'.'+f,'zinc',pin,[.009,.0038,.009],{color:0x9a9581})
    }
  }
  if (b.near) scars(b)
}

// Small broken scratches live in the die's own angle/height coordinates.
// The chips cluster at the hem and at the two bottom shoulders.
function scars(b) {
  const seed=b.plan.seed, age=b.plan.style.wear
  const vertices=[],indices=[]
  const v=(a,t,d)=>rim(a,t,-d)
  const rand=(i,k)=>sample(seed,'chips',i,k)
  for (let i=0;i<age*1360;i++) {
    const a=rand(i,0)*tau,l=rand(i,1)
    const t=i%3===0?.978-l*.056:.067+.897*l*l
    const radius=.003+rand(i,2)**3*.022
    const h=.002+rand(i,3)**2*.012
    const skew=(rand(i,4)-.5)*.032
    const center=v(a,t,.0011)
    const outline=[]
    for (let j=0;j<7;j++) {
      const u=Math.cos(tau*j/7),f=.33+.76*rand(i,j+5)
      outline.push(v(a+radius*u*f,t+Math.sin(tau*j/7)*h*f+skew*u,.0011))
    }
    const first=vertices.length/3
    vertices.push(...center)
    for (let j=0;j<7;j++) {
      vertices.push(...outline[j])
      indices.push(first,first+1+j,first+1+(j+1)%7)
    }
  }
  if (!vertices.length) return
  const g=new BufferGeometry()
  g.setAttribute('position',new Float32BufferAttribute(vertices,3))
  g.setIndex(indices)
  g.computeVertexNormals()
  b.add('tray.paint-loss','steel',g,{color:0x8d5734,shade:(x,y,z)=>.4+sample(x.toFixed(2),z.toFixed(2))*.95})
}

function chassis(b,m,paint) {
  const enamel={color:ochre,wear:(x,y,z)=>.23+.46*clamp((-z-.41)*6),dirt:(x,y)=>clamp((.14-y)*6)}
  const ax=m.axle
  for (const s of signs) {
    const p=(x,y,z)=>[x*s,y,z],grip=p(...m.grip),foot=p(...m.feet)
    const rail=[p(.265,.543,-.713),p(.264,.536,-.676),p(.218,.341,-.401),
      p(.189,.296,-.274),p(.151,.296,.203),p(.108,.24,.425),p(.088,ax[1],ax[2]),p(.082,.181,.702)]
    b.tube('frame.rail.'+s,'paint',rail,.0175,{...enamel,steps:b.detail(50,27,17)})
    const axis=unit(sub(grip,rail[1]))
    const gripColor=b.plan.style.repaired&&s>0?0x876441:0x302e28
    const sleeve=b.plan.style.repaired&&s>0?'wood':'rubber'
    b.lathe('frame.grip.'+s,sleeve,[[.016,-.079],[.022,-.079],[.024,-.075],[.024,-.068],
      [.021,-.064],[.021,.061],[.024,.066],[.024,.074],[.022,.079],[0,.079]],
      {at:grip,axis,color:gripColor,n:b.detail(24,12,8),wear:.51})
    if (b.near) for (let i=-5;i<=5;i++) {
      b.ring('grip.rib.'+s+'.'+i,sleeve,add(grip,mul(axis,i*.011)),.0209,.00075,
        {color:gripColor,axis,n:20,sides:4})
    }
    const leg=bend([p(.205,.325,-.37),p(.231,.015,-.399),p(.219,.015,-.258),p(.165,.295,.042)],.083)
    b.tube('frame.skid.'+s,'paint',leg,.013,{...enamel,steps:b.detail(52,30,18)})
    b.box('frame.sole.'+s,'steel',add(foot,[0,.004,0]),[.034,.008,.083],{color:iron,radius:.003,wear:.77})
    const bearing=rim(.56*s,.645)
    const normal=unit([s*.092,-.661,.75])
    const anchor=add(bearing,mul(normal,.016))
    b.rod('frame.prop.'+s,'paint',p(.094,.205,.525),anchor,.0114,enamel)
    b.rod('frame.gusset.'+s,'steel',add(bearing,mul(normal,.0005)),anchor,.021,{color:iron,end:.014})
    if (b.plan.style.construction==='riveted') {
      b.rod('frame.boss.'+s,'steel',anchor,add(anchor,mul(normal,.007)),.012,{color:edge,n:6})
      b.ball('tray.front-rivet.'+s,'zinc',add(bearing,mul(normal,-.0017)),[.009,.006,.009],{color:edge,n:10})
    } else {
      b.ring('gusset.weld.'+s,'steel',add(bearing,mul(normal,.001)),.021,.0029,{axis:normal,color:iron})
    }
    b.rod('frame.socket.'+s,'steel',p(.063,.19,.56),p(.108,.19,.56),.028,{color:iron})
    b.rod('frame.nut.'+s,'zinc',p(.113,.19,.56),p(.124,.19,.56),.015,{n:6,color:0x918777,dirt:.24})
    if (!b.far) {
      // The drop-out is steel plate. Its two fixings reach the tubular rail,
      // and the unthreaded shoulder passes through a clearance hole.
      const lug=[[-.049,-.004],[-.046,-.024],[-.022,-.032],[.019,-.032],[.039,-.013],
        [.086,.024],[.079,.054],[.053,.052],[-.032,.023]]
      b.plate('fork.plate.'+s,'paint',lug,.006,{at:p(.102,.19,.56),rot:[0,Math.PI/2,0],
        holes:[circle(.012,16)],bevel:.0012,color:ochre,wear:.53})
      for (const [j,[y,z]] of [[.218,.497],[.188,.594]].entries()) {
        b.rod('fork.bolt.'+s+'.'+j,'zinc',p(.084,y,z),p(.11,y,z),.006,
          {n:6,color:0x958366,wear:.68})
        b.ring('fork.washer.'+s+'.'+j,'steel',p(.106,y,z),.0076,.0019,{axis:X,n:12,sides:4,color:iron})
      }
      b.rod('fork.thrust.'+s,'steel',p(.108,.19,.56),p(.113,.19,.56),.019,{n:18,color:edge})
      b.rod('fork.bush.'+s,'zinc',p(.058,.19,.56),p(.064,.19,.56),.021,{n:18,color:0x817864})
      const rest=p(.207,.321,-.373)
      b.rod('leg.clamp.'+s,'steel',p(.183,.321,-.373),p(.231,.321,-.373),.0075,{n:6,color:iron})
      b.ring('leg.seam.'+s,'paint',rest,.0133,.002,{axis:[.18,.68,-.712],n:12,sides:5,...enamel})
      b.rod('frame.cross-tie.'+s,'paint',p(.22,.112,-.384),p(.184,.296,-.172),.008,enamel)
      for (let j=0;j<2;j++) {
        const z=j?.181:-.181
        const axisX=.189-(z+.274)/.477*.038
        const bolt=p(.146,.281,z)
        b.box('tray.yoke.'+s+'.'+j,'steel',p((.146+axisX)/2,.277,z),[.064,.005,.033],
          {color:0x736552,radius:.0015,dirt:.64})
        b.rod('tray.lock.'+s+'.'+j,'steel',add(bolt,[0,-.013,0]),bolt,.0095,
          {n:6,color:0x827259,wear:.6})
        b.ring('tray.washer.'+s+'.'+j,'zinc',add(bolt,[0,-.007,0]),.009,.0016,
          {n:12,sides:4,color:0xa8a28f})
        if (b.plan.style.construction==='riveted') {
          b.box('tray.bearing.'+s+'.'+j,'wood',p(.149,.321,z),[.073,.024,.12],{color:0x81613e,dirt:.5})
          b.rod('tray.bolt.'+s+'.'+j,'steel',p(.146,.27,z),p(.146,.336,z),.005,{color:iron,n:8})
        } else {
          b.box('tray.channel.'+s+'.'+j,'steel',p(.149,.321,z),[.047,.024,.078],{color:0x756f5b})
          for (const h of signs) b.rod('tray.weld.'+s+'.'+j+'.'+h,'steel',p(.149+.024*h,.331,z-.038),
            p(.149+.024*h,.331,z+.038),.0025,{color:0x6a5950,n:6})
        }
      }
    }
  }
  b.tube('frame.guard','paint',[[-.082,.181,.696],[-.074,.179,.769],[-.05,.179,.789],[0,.179,.794],
    [.05,.179,.789],[.074,.179,.769],[.082,.181,.696]],.0175,{...enamel,steps:b.detail(38,18,10)})
  b.rod('frame.axle','steel',[-.125,.19,.56],[.125,.19,.56],.0096,{color:iron})
  for (const z of [-.181,.181]) b.box('tray.saddle.'+z,'paint',[0,.321,z],[.398,.022,.038],{color:paint})
}
function wheel(b,m,paint) {
  b.rig='wheel'
  const axis=X,at=m.axle,N=b.detail(72,40,20)
  const tyre=[[.108,-.028],[.114,-.035],[.139,-.047],[.158,-.048],[.173,-.042],[.185,-.029],
    [.189,-.02],[.19,0],[.189,.02],[.185,.029],[.173,.042],[.158,.048],[.139,.047],[.114,.035],[.108,.028],[.108,-.028]]
  b.lathe('wheel.tyre','rubber',tyre,{at,axis,n:N,color:0x262625,
    dirt:(x,y,z)=>clamp((Math.hypot(y-at[1],z-at[2])-.15)*8)})
  b.lathe('wheel.dish','paint',[[.018,-.042],[.033,-.04],[.053,-.021],[.079,-.014],[.092,-.018],[.101,-.035],
    [.114,-.035],[.114,.035],[.101,.035],[.092,.018],[.079,.014],[.053,.021],[.033,.04],[.018,.042],[.018,-.042]],
    {at,axis,n:N,color:paint,wear:.56,dirt:.46,projectFace:true})
  b.rod('wheel.hub','steel',[-.059,.19,.56],[.059,.19,.56],.023,{color:iron})
  if (b.far) return
  for (const s of signs) {
    b.ring('hub.seal.'+s,'rubber',add(at,[s*.055,0,0]),.0225,.0029,{axis,color:0x242724,n:24})
    b.ring('hub.rolled.'+s,'paint',add(at,[s*.032,0,0]),.041,.0031,{axis,color:paint,wear:.66})
    if (b.near) for(let j=0;j<5;j++) {
      const t=j*tau/5+.215
      const center=add(at,[s*.018,.067*Math.sin(t),.067*Math.cos(t)])
      b.rod('hub.press.'+s+'.'+j,'zinc',add(center,[-s*.003,0,0]),add(center,[s*.004,0,0]),.006,
        {color:0x857a63,n:6,wear:.68})
      b.ring('hub.washer.'+s+'.'+j,'paint',center,.0078,.0018,{axis,n:12,sides:5,color:paint})
    }
    b.ring('wheel.bead.'+s,'steel',add(at,[s*.035,0,0]),.107,.0038,{axis,color:edge})
    b.ring('wheel.casting.'+s,'rubber',add(at,[s*.0474,0,0]),.15,.00145,{axis,color:0x33312c})
    b.ring('wheel.rim.'+s,'paint',add(at,[s*.019,0,0]),.087,.0023,{axis,color:paint,wear:.8})
  }
  const stem=unit([1,.205,0])
  for(const s of signs) if(b.near) {
    b.ring('tyre.sidebead.'+s,'rubber',add(at,[s*.0423,0,0]),.171,.0014,{axis,n:72,sides:4,color:0x403d35})
  }
  b.rod('wheel.valve','rubber',add(at,[.015,.071,0]),add(at,[.049,.078,0]),.005)
  b.rod('wheel.valve.nut','brass',add(at,[.017,.0715,0]),add(at,[.022,.0725,0]),.007,{n:6})
  if (b.near) for(let i=0;i<4;i++) b.ring('valve.knurl.'+i,'rubber',add(add(at,[.041,.076,0]),mul(stem,.002*i)),
    .0049,.0006,{axis:stem,n:12,sides:4,color:0x3e3a32})
  if (b.near) {
    for (const s of signs) for (let j=0;j<52;j++) {
      const a=j*tau/52
      const row=(x,r,k)=>[x*s,at[1]+r*Math.cos(a+k),at[2]+r*Math.sin(a+k)]
      const rows=[[.003,.19025,0],[.018,.1896,.024],[.032,.183,.041],[.043,.171,.061]]
      const g=profileGrid(rows.map(([x,r,k])=>[row(x,r-.0015,k),row(x,r,k+.006),row(x,r,k+.067),row(x,r-.0015,k+.071)]),s<0,false)
      b.add('wheel.tread.'+s+'.'+j,'rubber',g,{color:0x353330,dirt:.3})
    }
  }
}
function load(b) {
  b.rig='cargo'
  const n=b.detail(88,44,20),seed=b.plan.seed,rings=b.detail(16,8,5)
  const full=cargoLevel(b.plan.measures.capacity)
  const stations=stationsFor(b.near)
  // Match the exact corner fillet and the linear spans of this LOD.
  function inside(a,h) {
    const y=.336+h,top=rim(a,1),t=h/(top[1]-.336)
    const i=stations.findIndex(k=>k>=t)
    const hi=rim(a,stations[i],.00175)
    const base=rim(a,0)
    const lo=i?rim(a,stations[i-1],.00175):[.957*base[0],.338,.006+(base[2]-.006)*.957]
    return add(lo,mul(sub(hi,lo),(y-lo[1])/(hi[1]-lo[1])))
  }
  // Evaluate the loose earth in metre coordinates. Angular noise would
  // collapse to a pinched rosette at the centre of a radial mesh.
  const phase=sample(seed,'earth')*tau
  const field=(x,z)=>Math.sin(17*x+phase)*Math.cos(22*z-7*x)
    +.54*Math.sin(44*z+28*x-phase)*Math.cos(38*x-phase)
    +.24*Math.sin(91*x+79*z+phase)*Math.cos(73*z-22*x)
  function positionAt(level,a,k,noise=0) {
    const [x,y,z]=inside(a,.003+level.depth)
    const center=.006+level.depth*.224
    const lobe=1-k*k
    const u=x*k,v=center+(z-center)*k
    const bumps=field(u,v)*.064+noise
    return [u,y+(level.heap+bumps*level.depth)*lobe,v]
  }
  const ringsAt=(level,j,i)=>positionAt(level,i*tau/n,j/rings)
  const shape=Array.from({length:rings+1},(_,j)=>Array.from({length:n},(_,i)=>ringsAt(full,j,i)))
  const earth=profileGrid(shape,true)
  const {uv,position}=earth.attributes
  for (let i=0;i<position.count;i++) uv.setXY(i,position.getX(i)*3,position.getZ(i)*3)
  b.add('load.earth','earth',earth,{color:0x543721,shade:(x,y,z)=>.9+.15*field(x,z)})
  const bits=[]
  for(let i=0;i<b.detail(131,27,0);i++) {
    const a=sample(seed,i,'angle')*tau,k=Math.sqrt(sample(seed,i,'distance'))*.88
    const noise=-.014*sample(seed,i,'rise')
    const at=positionAt(full,a,k,noise),v=sample(seed,i,'size')
    const r=.003+.015*v**3
    const first=b.batches.get('cargo/earth').p.length/3
    b.ball('load.clod.'+i,'earth',at,[r,r*(.5+.45*k),r*1.24],
      {color:[0x49301e,0x684524,0x725031,0x382718][i%4],n:6,rot:[.68*v,a,0]})
    bits.push({a,k,noise,at,first,end:b.batches.get('cargo/earth').p.length/3})
  }
  // Update existing positions only when the quantity changes. Rolling and
  // lifting are rigid transforms, even for a loaded barrow.
  b.bindings.set('cargo',mesh=>{
    const g=mesh.geometry,p=g.attributes.position
    const start=(n+1)*(rings+1)
    const rest=p.array.slice(start*3)
    let previous=full.litres
    return ({cargo})=>{
      mesh.visible=cargo.litres>0
      if(!mesh.visible||previous===cargo.litres)return
      previous=cargo.litres
      for(let j=0;j<=rings;j++) for(let i=0;i<=n;i++) {
        p.setXYZ(j*(n+1)+i,...ringsAt(cargo,j,i%n))
      }
      const scale=Math.min(1,cargo.depth/.052)
      for(const {a,k,noise,at,first,end} of bits) {
        const center=positionAt(cargo,a,k,noise)
        for(let i=first;i<end;i++) for(let axis=0;axis<3;axis++) {
          p.array[i*3+axis]=center[axis]+(rest[(i-start)*3+axis]-at[axis])*scale
        }
      }
      p.needsUpdate=true
      g.computeVertexNormals()
      g.computeBoundingSphere()
      g.computeBoundingBox()
    }
  })
}
export function wheelbarrow(b,plan) {
  b.rig='frame'
  const paint=paintOf(plan)
  bowl(b,paint)
  chassis(b,plan.measures,paint)
  wheel(b,plan.measures,paint)
  load(b)
}
