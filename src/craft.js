import { Color } from 'three'
import { add, sub, mul, cross, dot, unit } from './math.js'
import { Writer, TAU, mix, rnd, path } from './skin.js'

// Shared joinery for the collections built from hewn timber, poles, cloth,
// rope and field stone. Every helper writes through a skin Writer.
const metres=.28/.64
const slots=Object.fromEntries(['wood','zinc','steel','enamel','paint','rubber','cloth','brass','clay','earth',
  'glass','window','paper','lacquer'].map(k=>[k,[k,metres]]))
/** Writer whose skins take UVs at .28 m per unit and gather grime near the ground. */
export const crafted=b=>Object.assign(new Writer(b,{slots,wear:.22,
  dirt:(x,y)=>.12+.5*Math.exp(-Math.max(0,y)/.06)}),{floor:0})
export const wobble=(seed,k,t,n=3)=>Math.sin(n*t*TAU+TAU*rnd(seed,k))*.6+Math.sin((2*n+1)*t*TAU+TAU*rnd(seed,k+1))*.4
/** One of the given tones, lightened or darkened a little, stable per seed and key. */
export function tone(w,k,tones) {
  const c=tones[Math.floor(rnd(w.seed,k)*tones.length)],f=.9+.2*rnd(w.seed,k+911)
  return [16,8,0].reduce((n,s)=>n|Math.min(255,Math.round((c>>s&255)*f))<<s,0)
}
export const oak=[0x8d6c47,0x7d5e3f,0x97764e],pine=[0xb08a5a,0xa67f50,0xbb9566],bark=[0x5f4c3a,0x6a5644,0x544334]
export const linen=0xcfc3a6,iron=0x4a4742,hemp=0xa68a5c

/**
 * Hewn or sawn timber from a to b. size is [across side, across the third
 * axis]. The chamfered section keeps crisp arrises and closed end grain.
 */
export function beam(w,id,a,b,[p,q],{side=[0,0,1],color=0x8d6c47,name='wood',cut=.004,rough=.0012,taper=1,key=1,...o}={}) {
  const d=sub(b,a),L=Math.hypot(...d),t=unit(d)
  const u=unit(sub(side,mul(t,dot(side,t)))),v=cross(t,u),c=Math.min(cut,.4*Math.min(p,q))
  const X=p/2,Y=q/2,corners=[[X,-Y+c],[X,Y-c],[X-c,Y],[-X+c,Y],[-X,Y-c],[-X,-Y+c],[-X+c,-Y],[X-c,-Y]]
  const run=[0]
  for (let i=1;i<=8;i++) run.push(run[i-1]+Math.hypot(corners[i%8][0]-corners[i-1][0],corners[i%8][1]-corners[i-1][1]))
  const at=(k,s)=>{
    const [x,y]=corners[k%8],e=rough*wobble(w.seed,key*31+k%8,s,2+k%3)*4*s*(1-s),f=mix(1,taper,s)
    return add(add(a,mul(d,s)),add(mul(u,x*f+Math.sign(x)*e),mul(v,y*f+Math.sign(y)*e)))
  }
  const off=rnd(w.seed,key+77),n=rough?w.detail(Math.min(10,2+Math.round(L*5)),3,1):1
  w.skin(id,name,color,15,n,(_,s,i)=>{
    const k=(i>>1)+(i&1)
    return [...at(k,s),off+s*L/.28,off*3+run[k]/.28,.97+.05*wobble(w.seed,key+k,s,4)]
  },o)
  for (const s of [0,1]) w.skin(id+(s?'.end':'.start'),name,color,8,1,(_,r,i)=>{
    const m=add(a,mul(d,s))
    return [...m.map((x,k)=>mix(x,at(i,s)[k],r)),off+r*corners[i%8][0]/.28,r*corners[i%8][1]/.28,.8+.1*r]
  },{centre:true,seam:true,reverse:s===1,...o})
}

/** Grown pole with a slight bow and knots. radius is one value or [start,end]. */
export function pole(w,id,a,b,radius,{color=0x8d6c47,name='wood',bow=.006,key=1,n=w.detail(10,7,5),steps,...o}={}) {
  const [r0,r1]=Array.isArray(radius)?radius:[radius,radius],L=Math.hypot(...sub(b,a)),t=unit(sub(b,a))
  const s=Math.abs(t[1])<.8?[0,1,0]:[1,0,0],u=unit(cross(t,s)),v=cross(t,u)
  const k=steps??w.detail(Math.max(3,Math.min(14,Math.round(L*7))),Math.max(2,Math.min(6,Math.round(L*3))),1)
  w.sweep(id,name,color,path(k,f=>add(add(a,mul(sub(b,a),f)),
    add(mul(u,bow*L*Math.sin(Math.PI*f)*wobble(w.seed,key*17,f,1)),mul(v,bow*L*Math.sin(Math.PI*f)*wobble(w.seed,key*19,f,1))))),
    f=>mix(r0,r1,f)*(1+(w.lod==='near'?.05*wobble(w.seed,key*23,f,5)*Math.sin(Math.PI*f):0)),
    {n,light:(f,a)=>.96+.05*Math.sin(TAU*a*2+9*f),...o})
}
/** Laid cord or rope. */
export const cord=(w,id,points,r,{color=hemp,n=w.detail(9,6,4),lay=r*8,...o}={})=>
  w.sweep(id,'cloth',color,points,r,{n,lay:w.lod==='near'?lay:0,...o})

/** Closed loft through level rectangles [y, half x, half z, centre x, centre z], crisp along every arris. */
export function block(w,id,name,color,rows,{cut=.004,...o}={}) {
  const ring=([y,x,z,cx=0,cz=0])=>{
    const c=Math.min(cut,.4*Math.min(x,z))
    return [[x,-z+c],[x,z-c],[x-c,z],[-x+c,z],[-x,z-c],[-x,-z+c],[-x+c,-z],[x-c,-z]].map(([p,q])=>[cx+p,y,cz+q])
  }
  const R=rows.map(ring),wall=2*(rows[0][1]+rows[0][2])/.28
  w.skin(id,name,color,15,rows.length-1,(_,v,i,j)=>{
    const k=(i>>1)+(i&1),p=R[j][k%8]
    return [...p,(i>>1)/8*wall+(i&1)*.6,p[1]/.28,1]
  },{reverse:true,...o})
  for (const e of [0,1]) {
    const [y,,,cx=0,cz=0]=rows[e?rows.length-1:0],r=R[e?rows.length-1:0]
    w.skin(id+(e?'.top':'.base'),name,color,8,1,(_,v,i)=>{
      const p=[cx,y,cz].map((c,k)=>mix(c,r[i%8][k],v))
      return [...p,p[0]/.28,p[2]/.28,1]
    },{centre:true,seam:true,reverse:e===0,...o})
  }
}

/** Rounded, uneven field stone, clod or coal. A smaller edge squares it for walling. */
export function stone(w,id,at,[x,y,z],{color=0x8b867a,name='clay',key=1,turn=0,rough=.12,edge=.8,n=w.detail(12,8,6),...o}={}) {
  const m=Math.max(4,Math.round(n*.6)),c=Math.cos(turn),s=Math.sin(turn)
  w.skin(id,name,color,n,m,(u,v)=>{
    const a=u*TAU,b=(v-.5)*Math.PI,k=Math.cos(b)
    const r=1+rough*(wobble(w.seed,key*41,u+v,2)*.6+.5*Math.sin(3*a+key)*k)
    const q=v=>Math.sign(v)*Math.abs(v)**edge
    const X=x*r*q(Math.cos(a))*k**edge,Z=-z*r*q(Math.sin(a))*k**edge
    const p=[at[0]+c*X+s*Z,at[1]+y*q(Math.sin(b)),at[2]-s*X+c*Z]
    return [...p,(p[0]+p[1]*.6)/.28,(p[2]+p[1]*.7)/.28,.72+.32*v]
  },{seam:true,poles:true,...o})
}

/** Woven sheet f(u,v) → [x,y,z]. Cloth is double sided, so one layer is enough. */
export const sheet=(w,id,color,nu,nv,f,{size=[1,1],light=()=>1,name='cloth',...o}={})=>
  w.skin(id,name,color,nu,nv,(u,v)=>[...f(u,v),u*size[0]/.28,v*size[1]/.28,light(u,v)],o)

/** Round log with bark and pale, ringed end grain. flare swells the roots at its start. */
export function log(w,id,a,b,r,{key=1,n=w.detail(14,9,6),skinTone,flare=0,rings=w.detail(4,2,1),...o}={}) {
  const d=unit(sub(b,a)),s=Math.abs(d[1])<.8?[0,1,0]:[1,0,0],u=unit(cross(d,s)),v=cross(d,u)
  const rad=(f,t)=>r*(1+.05*Math.sin(TAU*f*2+key)+.03*Math.sin(TAU*f*5+key*2+t*4))*(1+flare*Math.exp(-t*5)*(.45+.55*Math.sin(TAU*f*5+key)))
  const at=(f,t,k=1)=>{
    const q=rad(f,t)*k
    return add(add(a,mul(sub(b,a),t)),add(mul(u,q*Math.cos(TAU*f)),mul(v,q*Math.sin(TAU*f))))
  }
  const L=Math.hypot(...sub(b,a)),m=flare?w.detail(10,6,4):w.detail(5,2,1)
  w.skin(id,'wood',skinTone??tone(w,key,bark),n,m,(f,t)=>[...at(f,t),t*L/.28,f*TAU*r/.12,.8+.25*Math.abs(Math.sin(TAU*f*n/2+t*7))],
    {seam:true,wear:.05,...o})
  for (const t of [0,1]) w.skin(id+(t?'.end':'.start'),'wood',tone(w,key+5,pine),n,rings,(f,k)=>
    [...at(f,t,k),k*Math.cos(TAU*f)*r/.28,k*Math.sin(TAU*f)*r/.28,k>.99?.6:.86+.14*Math.cos(k*(rings>4?44:26))],
    {seam:true,centre:true,reverse:t===1,...o})
}

/**
 * Turned part from a profile of [radius, height], listed upwards on the outside.
 * axis 'x' or 'z' lays the turning axis down. crisp keeps every profile corner.
 */
export function turned(w,id,name,color,profile,{at=[0,0,0],axis='y',crisp=true,n=w.detail(40,24,14),light=()=>1,own,...o}={}) {
  const rows=crisp?profile.flatMap((p,i)=>i&&i<profile.length-1?[p,p]:[p]):profile,run=[0]
  for (let i=1;i<rows.length;i++) run.push(run[i-1]+Math.hypot(rows[i][0]-rows[i-1][0],rows[i][1]-rows[i-1][1]))
  const R=Math.max(...profile.map(p=>p[0]))
  w.skin(id,name,color,n,rows.length-1,(u,v,i,j)=>{
    const [r,y]=rows[j],a=u*TAU,p=[r*Math.sin(a),y,r*Math.cos(a)]
    const q=axis==='y'?p:axis==='x'?[p[1],p[2],p[0]]:[p[2],p[0],p[1]]
    return [q[0]+at[0],q[1]+at[1],q[2]+at[2],u*TAU*R/.28,run[j]/.28,light(u,r,y),0,own?.(u,r,y)]
  },{seam:true,...o})
}

/** Spoked wheel with felloes, iron tyre and turned hub. Its axle runs along X. */
export function wheel(w,id,at,R,{width=.07,spokes=10,hub=.10,key=1,color}={}) {
  const c=color??tone(w,key,oak),h=width/2,f=.085*Math.sqrt(R/.5)
  const loop=(r0,r1,x)=>[[r1,-x],[r1,x],[r0,x],[r0,-x],[r1,-x]],joints=Math.max(5,Math.round(spokes/2))
  turned(w,id+'.felloe','wood',c,loop(R-f,R-.008,h),{at,axis:'x',n:w.detail(60,36,20),
    light:u=>Math.abs((u*joints+.25)%1-.5)>.485?.55:.95+.06*wobble(w.seed,key,u,3)})
  turned(w,id+'.tyre','steel',iron,loop(R-.010,R,h*.98),{at,axis:'x',n:w.detail(60,36,20),wear:.55})
  turned(w,id+'.hub','wood',tone(w,key+3,oak),[[0,-hub],[.045,-hub],[.058,-hub*.8],[.075,-.03],[.075,.03],[.058,hub*.8],[.045,hub],[0,hub]],{at,axis:'x',n:w.detail(24,16,10)})
  for (const s of [-1,1]) {
    turned(w,id+'.band.'+s,'steel',iron,[[.056,s*hub*.72-.010],[.064,s*hub*.72-.010],[.064,s*hub*.72+.010],[.056,s*hub*.72+.010]],{at,axis:'x',n:w.detail(24,16,10)})
  }
  for (let i=0;i<spokes;i++) {
    const a=(i+.5)*TAU/spokes,d=[0,Math.cos(a),Math.sin(a)]
    beam(w,id+'.spoke.'+i,add(at,mul(d,.06)),add(at,mul(d,R-f+.01)),[.030,.042],{side:[1,0,0],color:tone(w,key+i+7,oak),key:key+i,cut:.009,taper:.82,rough:.0006})
  }
}

/** Hooped cask lying or standing on the given axis, R at the bilge, L long. */
export function cask(w,id,at,R,L,{axis='z',tone=0x8a6844,n=w.detail(11,7,5)}={}) {
  const place=p=>{const q=axis==='y'?p:axis==='x'?[p[1],p[2],p[0]]:[p[2],p[0],p[1]];return add(at,q)}
  const near=w.lod==='near',hoop=new Color(iron),wood=new Color(tone),r=y=>R*(1-.17*y*y)
  const rows=near?[[-1,1],[-.84,1],[-.84,0],[-.56,0],[-.56,1],[-.42,1],[-.42,0],[0,0],[.42,0],[.42,1],[.56,1],[.56,0],[.84,0],[.84,1],[1,1]]:
    w.lod==='mid'?[[-1,0],[0,0],[1,0]]:[[-1,0],[1,0]]
  w.skin(id,'wood',tone,n,rows.length-1,(u,_,i,j)=>{
    const [y,h]=rows[j],a=u*TAU,q=(w.lod==='far'?R*.95:r(y))+(near&&h?.006:0)
    return [...place([q*Math.sin(a),y*L/2,q*Math.cos(a)]),y*L/2/.28,u*TAU*R/.28,h?1:.86+.24*rnd(w.seed,i*5+3),0,h?hoop:wood]
  },{seam:true,wear:.2,dirt:.1})
  for (const s of [-1,1]) w.skin(id+'.head.'+s,'wood',tone,n,1,(u,v)=>{
    const a=u*TAU,q=r(1)*v
    return [...place([q*Math.sin(a),s*(L/2-(near?.02*(1-v):0)),q*Math.cos(a)]),q*Math.sin(a)/.28,q*Math.cos(a)/.28,.72+.2*v]
  },{centre:true,seam:true,reverse:s>0})
}
/** Rounded filled sack. */
export function sack(w,id,[x,y,z],[a,b,c],key) {
  const n=w.detail(11,6,5),m=w.detail(6,3,3),f=(v,e)=>Math.sign(v)*Math.abs(v)**e,turn=(rnd(w.seed,key)-.5)*.22
  w.skin(id,'cloth',[0xb8a67e,0xa8946c,0xc4b48e][key%3],n,m,(u,v)=>{
    const t=u*TAU,k=(v-.5)*Math.PI,q=Math.max(0,Math.cos(k))**.55,X=a*f(Math.cos(t),.6)*q,Z=-c*f(Math.sin(t),.6)*q
    return [x+X*Math.cos(turn)+Z*Math.sin(turn),y+b*f(Math.sin(k),.75)*(1+.06*q*Math.sin(3*t+key)),z-X*Math.sin(turn)+Z*Math.cos(turn),(x+X)/.28,(z+Z+v*b*2)/.28,.62+.4*v]
  },{seam:true,poles:true,wear:0,dirt:.12})
}

/**
 * Cargo in equal steps. Each item writes one group of goods to the load rig
 * and the load control reveals the groups in order from fixed buffers.
 */
export function cargo(w,b,items) {
  const cuts=[]
  w.rig='load'
  items.forEach((item,i)=>{
    item(i)
    cuts.push(new Map([...b.batches].filter(([key])=>key.startsWith('load/')).map(([key,q])=>[key.slice(5),q.i.length])))
  })
  w.rig='fixed'
  b.bindings.set('load',mesh=>({state})=>{
    const k=Math.round(state.load*items.length),count=k?cuts[k-1].get(mesh.userData.slot)??0:0
    mesh.visible=count>0
    mesh.geometry.setDrawRange(0,count)
  })
}

/** One flat tapered lock of hay or straw that hangs down the slope from p on a surface with normal n. */
export function lock(w,id,p,n,{name='paper',color,length:l,width:W,angle:a=0,lift=.02,root=lift,shade=1,key=0,sag=.12,bound=q=>q,...o}) {
  const t=unit(cross(n,Math.abs(n[1])<.95?[0,1,0]:[Math.cos(key),0,Math.sin(key)])),down=cross(n,t),k=down[1]>0?-1:1
  const go=add(mul(down,k*Math.cos(a)),mul(t,Math.sin(a))),side=cross(n,go)
  w.skin(id,name,color,2,3,(x,y)=>{
    const h=-root*.35+lift*Math.sin(Math.PI*Math.min(1,y*.9+.08))+root*.18*(1-(2*x-1)**2),r=(x-.5)*W*(.35+1.5*y*(1-y)+.3*(1-y))
    const q=add(add(p,mul(go,l*(y-.35))),add(mul(side,r),mul(n,h)))
    return [...bound([q[0],q[1]-sag*l*y*y,q[2]]),x+key,y*3,shade*mix(.72,1.08,y)*(.86+.28*((x*2)%2))]
  },{dirt:0,wear:0,...o})
}
