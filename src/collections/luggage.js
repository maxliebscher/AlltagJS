import { Color } from 'three'
import { signs } from '../geometry.js'
import { TAU, mix, path, limit, smooth, rnd, noise } from '../skin.js'
import { tone, sheet, wobble } from '../craft.js'
import { arc, crispCuts, dressed, spun, loft, slab, pad, band, quads, stitches, rod, wire, ring, placed, lettering } from '../still.js'

const {sin,cos,abs,PI,hypot,exp}=Math,brass=0xb8934e,thread=0xc9b184,ink=0x24262a,paper=0xe9dfc4
const hide=[0x6b3f22,0x774a27,0x4f3220,0x86592f,0x43281d],dark=0x3b2517
const cloths=[[0x34485c,0xcfc6b2],[0x7c3a34,0xd9ceb4],[0x4a5c4a,0xd4cbb0]]
const plaids=[[0x3c4c3c,0x2a3048,0x9c4238],[0x6e5a42,0x3a3028,0xb58a50],[0x384a66,0x23293a,0xb9b29c]]
const leather={wear:(x,y,z)=>.16,dirt:.12}

/** Buckled strap end: tongue, frame, pin and keeper in the plane of right and up. */
function buckle(w,id,at,right,up,s=.022) {
  const n=[right[1]*up[2]-right[2]*up[1],right[2]*up[0]-right[0]*up[2],right[0]*up[1]-right[1]*up[0]]
  const p=(x,y,z)=>at.map((v,i)=>v+right[i]*x+up[i]*y+n[i]*z),h=s*.62
  w.sweep(id+'.frame','brass',brass,[[-h,-s*.5,.003],[h,-s*.5,.003],[h,s*.5,.003],[-h,s*.5,.003],[-h,-s*.5,.003]].flatMap((a,i,l)=>
    i<l.length-1?[a,a.map((v,k)=>mix(v,l[i+1][k],.5))]:[a]).map(a=>p(...a)),.0014,{closed:true,normal:n,n:w.detail(6,4,3)})
  w.sweep(id+'.pin','brass',brass,[p(-h*.9,0,.004),p(h*1.1,0,.005)],.0011,{n:w.detail(6,4,3)})
}
/** Pasted destination label with a border and stamped capitals. */
function label(w,id,at,right,up,[x,y],words,color) {
  const n=[right[1]*up[2]-right[2]*up[1],right[2]*up[0]-right[0]*up[2],right[0]*up[1]-right[1]*up[0]]
  const p=(k=0)=>(a,b)=>at.map((v,i)=>v+right[i]*a+up[i]*b+n[i]*(.0006+k))
  const q=(a,b,c,d,k)=>[p(k)(a,b),p(k)(c,b),p(k)(c,d),p(k)(a,d)]
  quads(w,id,'paper',paper,[q(-x,-y,x,y,0)])
  if (w.lod==='far') return
  const f=.0035,g=f+.0018
  quads(w,id+'.border','paint',color,[q(-x+f,-y+f,x-f,-y+g,.0003),q(-x+f,y-g,x-f,y-f,.0003),q(-x+f,-y+g,-x+g,y-g,.0003),q(x-g,-y+g,x-f,y-g,.0003),
    ...lettering(words[0],y*.60,{map:p(.0003)}).map(l=>l.map(v=>v.map((c,i)=>c-up[i]*y*.20)))])
  if (w.lod==='near') quads(w,id+'.text','paint',ink,[...lettering(words[1],y*.22,{map:(a,b)=>p(.0003)(a,b+y*.53)}),
    q(-x*.72,-y*.42,x*.72,-y*.39,.0003),q(-x*.72,-y*.68,x*.30,-y*.65,.0003)])
}

const emitters={
  suitcase(w,b,m) {
    const [X,Z]=m.half,H=m.split,T=m.top-H,skin=tone(w,1,hide),trim=tone(w,2,[dark,0x4b2f1c]),R=.028,o={wear:.35,dirt:(x,y)=>.10+.35*exp(-y/.03)}
    const e=.007,wall=.006
    loft(w,'tray','paint',skin,[[0,X-e,Z-e,R-e],[.002,X-.002,Z-.002,R-.002],[e,X,Z,R],[H,X,Z,R],[H,X-wall,Z-wall,R-wall]],{caps:[true,false],...o})
    const [ground,stripe]=cloths[Math.floor(rnd(w.seed,5)*3)],lining={wear:0,dirt:.05}
    loft(w,'lining','cloth',stripe,[[H,X-wall,Z-wall,R-wall],[.007,X-wall,Z-wall,R-wall]],{caps:[false,true],...lining})
    for (const s of signs) for (const z of signs) {
      // Moulded corner pieces wrap the tray.
      w.skin('corner.'+s+'.'+z,'paint',trim,w.detail(12,6,3),w.detail(5,3,2),(u,v)=>{
        const a=mix(-.7,PI/2+.7,u),c=R+.0014,over=.026*abs(cos(2*a))**.5
        const px=a<0?-a*.055:0,pz=a>PI/2?(a-PI/2)*.055:0,k=limit(a/(PI/2))*PI/2
        const y=mix(-.0012,.052-over*.5,v),q=y<e?1-(1-y/e)**2:1,r=c-e*(1-Math.sqrt(limit(q)))
        return [s*(X-R+r*cos(k)-pz),Math.max(0,y),z*(Z-R+r*sin(k)-px),u*.3,v*.3,1]
      },{reverse:s*z>0,...leather})
      const edge=path(8,t=>{const a=t*PI/2;return [s*(X-R+(R+.0018)*cos(a)),.046,z*(Z-R+(R+.0018)*sin(a))]})
      if (w.lod==='near') for (let i=1;i<edge.length;i++) quads(w,'corner.stitch.'+s+'.'+z+'.'+i,'cloth',thread,
        stitches([edge[i-1],edge[i]],[s*(edge[i][0]*s-X+R),0,z*(edge[i][2]*z-Z+R)].map(v=>v/R),{pitch:.004}))
    }
    // Shut line welt and base seam.
    for (const [id,y] of [['welt',H-.006],['base.welt',.016]]) loft(w,id,'paint',trim,[[y-.004,X-.002,Z-.002,R],[y-.0025,X+.0018,Z+.0018,R],[y+.0025,X+.0018,Z+.0018,R],[y+.004,X-.002,Z-.002,R]],{caps:[false,false],...leather})
    // Packed clothes under a webbing strap.
    const tones=[0xe6e1d2,0x8c97a4,0xd8cdb4,0x5d5148]
    for (const s of signs) for (let i=0;i<3;i++) slab(w,'shirt.'+s+'.'+i,'cloth',tones[(i+(s>0?1:0))%4],[X*.44-i*.004,Z*.84-i*.006],[.010+i*.032,.041+i*.032],{r:.02,ease:.010,at:[s*X*.475,0],wear:0,dirt:0,
      light:p=>.9+.12*wobble(w.seed,i+s*3+5,p[0]*4+p[2]*3,2)})
    // Handle on the front, two ring lugs and a stitched grip.
    const zf=Z+.0015
    w.sweep('grip','paint',trim,path(w.detail(16,9,5),t=>{const x=mix(-.066,.066,t),k=(2*abs(t-.5))**4;return [x,.078,zf+.024-.017*k]}),(t)=>[.010-.003*(2*abs(t-.5))**2,.0055],{n:w.detail(12,7,5),normal:[0,1,0],...leather})
    for (const s of signs) {
      ring(w,'lug.ring.'+s,'brass',brass,[s*.066,.078,zf+.0065],.0085,.0016,{axis:'x',n:w.detail(18,10,6),sides:w.detail(6,4,3)})
      b.box('lug.'+s,'brass',[s*.066,.078,zf],[.020,.030,.004],{color:brass,radius:.0012})
      // Sprung latches: plate, hasp and thumb slide.
      b.box('latch.plate.'+s,'brass',[s*.185,H-.028,zf],[.042,.034,.0035],{color:brass,radius:.001})
      b.box('latch.slide.'+s,'brass',[s*.185+.008,H-.034,zf+.0030],[.014,.007,.003],{color:0x8f7038,radius:.001})
    }
    b.box('lock.plate','brass',[0,H-.022,zf],[.036,.030,.0035],{color:brass,radius:.001})
    b.rod('lock.key','brass',[0,H-.020,zf],[0,H-.020,zf+.0030],.0055,{color:0x8f7038,n:b.detail(16,9,6)})
    if (b.near) b.box('lock.slot','rubber',[0,H-.0215,zf+.0032],[.0016,.006,.0008],{color:0x14120f,radius:0})
    for (const s of signs) b.rod('hinge.'+s,'brass',[s*.18-.024,H,-Z-.0022],[s*.18+.024,H,-Z-.0022],.0028,{color:brass,n:b.detail(10,7,4)})
    // Everything on the lid is measured from its hinge line.
    w.rig='lid'
    const c={wear:.32,dirt:.08}
    loft(w,'lid','paint',skin,[[0,X-wall,Z-wall,R-wall,0,Z],[0,X,Z,R,0,Z],[T-e,X,Z,R,0,Z],[T-.002,X-.002,Z-.002,R-.002,0,Z],[T,X-e,Z-e,R-e,0,Z]],{caps:[false,true],...c})
    loft(w,'lid.lining','cloth',stripe,[[T-.008,X-wall,Z-wall,R-wall,0,Z],[0,X-wall,Z-wall,R-wall,0,Z]],{caps:[false,false],...lining})
    w.skin('lid.lining.top','cloth',stripe,1,1,(u,v)=>[mix(-X+wall,X-wall,u),T-.008,mix(wall,2*Z-wall,v),u*2,v*1.4,.92],lining)
    if (b.near) quads(w,'lid.lining.stripes','cloth',ground,path(17,t=>{const x=mix(-X+.03,X-.03,t);return [[x,T-.0085,.012],[x+.006,T-.0085,.012],[x+.006,T-.0085,2*Z-.012],[x,T-.0085,2*Z-.012]].reverse().map(p=>p)}))
    // Elastic pocket across the lid.
    band(w,'lid.pocket','cloth',ground,path(w.detail(24,8,2),t=>[mix(-X+.02,X-.02,t),T-.011-.0025*abs(sin(t*PI*14))]),.0016,[.05,.21],{wear:0,dirt:0})
    loft(w,'lid.welt','paint',trim,[[.004,X-.002,Z-.002,R,0,Z],[.0055,X+.0018,Z+.0018,R,0,Z],[.0100,X+.0018,Z+.0018,R,0,Z],[.0115,X-.002,Z-.002,R,0,Z]],{caps:[false,false],...leather})
    for (const s of signs) {
      b.box('latch.hasp.'+s,'brass',[s*.185,.009,2*Z+.0025],[.026,.030,.0035],{rig:'lid',color:brass,radius:.001})
      // Two stitched straps cross the lid.
      const x=s*.185
      band(w,'lid.strap.'+s,'paint',trim,[...arc(.012,T-.010,.0125,PI,PI/2,w.detail(4,3,2)),...arc(2*Z-.012,T-.010,.0125,PI/2,0,w.detail(4,3,2)),[2*Z+.0005,.012]],.0024,[x-.013,x+.013],{warp:([p,y,z])=>[z,y,p],reverse:true,...leather})
      if (b.near) for (const q of signs) quads(w,'lid.strap.stitch.'+s+'.'+q,'cloth',thread,stitches([[x+q*.0105,T+.0040,.02],[x+q*.0105,T+.0040,2*Z-.02]],[0,1,0]))
    }
    if (rnd(w.seed,9)>.25) label(w,'lid.label',[mix(-.06,.06,rnd(w.seed,10)),T+.0002,Z+.04],[1,0,0],[0,0,-1],[.058,.036],[rnd(w.seed,11)>.5?'CABIN':'HOLD','PASSENGER LUGGAGE'],[0x9c3b30,0x2c4a72][Math.floor(rnd(w.seed,12)*2)])
    w.rig='fixed'
  },
  gladstoneBag(w,b,m) {
    const skin=tone(w,1,hide),trim=tone(w,2,[dark,0x432a1a]),top=m.ridge-.006,L=.225,D=.118,seed=w.seed
    const se=(v,e)=>Math.sign(v)*abs(v)**e
    const at=(u,t)=>{
      // Hide hangs from the frame, folds in at both ends and bellies out below.
      const a=u*TAU,belly=sin(PI*limit(t*1.12))**.8,ez=mix(.34,.62,t)
      const x0=mix(L-.004,L-.047,smooth(.35,1,t))+.010*belly,z0=mix(D-.004,.0135,t**2.1)+.014*belly
      let x=x0*se(sin(a),.30),z=z0*se(cos(a),ez)
      const end=smooth(.80,1,abs(sin(a))),sg=Math.sign(x)
      x-=sg*end*(.040*smooth(.18,.85,t))*(1-abs(z)/z0)*1.0
      const crease=noise(u*1.0,t*.7+3.1,14,5,seed)*.012*smooth(.05,.3,t)*(1-t*.8)
      const drape=.0035*sin(a*7+seed)*sin(PI*t)
      const n=hypot(x/x0,z/z0)||1
      return [x+crease*x/x0/n,.010+t*(top-.010)+(.004*sin(a*2)**2)*(1-t),z+(crease+drape)*z/z0/n]
    }
    w.skin('hide','paint',skin,w.detail(96,48,20),w.detail(26,14,7),(u,v)=>{const p=at(u,v);return [...p,u*4.6,v*1.1,.94+.5*noise(u,v,24,9,seed)]},{seam:true,wear:(x,y,z,ny)=>.2+.5*exp(-y/.03),dirt:(x,y)=>.1+.4*exp(-y/.03)})
    loft(w,'sole','paint',trim,[[.004,L-.012,D-.010,.022],[.007,L+.001,D+.002,.026],[.013,L+.001,D+.002,.026],[.020,L-.003,D-.002,.024]],{...leather})
    for (const s of signs) for (const z of signs) b.lathe('stud.'+s+'.'+z,'brass',[[0,0],[.005,0],[.008,.004],[.008,.006]],{at:[s*.18,0,z*.085],color:brass,n:b.detail(14,8,5)})
    // Corner patches with their row of stitches, and side seams.
    if (w.lod!=='far') for (const s of signs) for (const z of signs) {
      const c=[s*(L-.006),.006,z*(D-.006)]
      pad(w,'patch.'+s+'.'+z,'paint',trim,[c[0]-s*.016,.030,c[2]-z*.012],[.028,.028,.022],{edge:.45,n:w.detail(14,8,6),...leather})
    }
    for (const z of signs) for (const s of signs) {
      const line=path(w.detail(12,6,2),t=>{const p=at((z>0?0:.5)+s*(z>0?1:-1)*.085,mix(.06,.95,t));return [p[0],p[1],p[2]+z*.0012]})
      w.sweep('piping.'+z+'.'+s,'paint',trim,line,.0022,{n:w.detail(6,4,3),...leather})
    }
    // Two frame halves lie shut along the ridge.
    const F=m.frame
    for (const z of signs) wire(w,'frame.'+z,'brass',brass,[[-F-.004,top-.016,z*.006],[-F,top-.002,z*.006],[-F+.012,top+.002,z*.006],[0,top+.0025,z*.006],[F-.012,top+.002,z*.006],[F,top-.002,z*.006],[F+.004,top-.016,z*.006]],[.0062,.0055],{steps:w.detail(30,16,9),normal:[0,1,0]})
    b.box('clasp.plate','brass',[0,top-.013,.0145],[.044,.030,.004],{color:brass,radius:.0015})
    b.box('clasp.bar','brass',[0,top+.004,.004],[.030,.007,.026],{color:0x9c7c42,radius:.002})
    b.rod('clasp.eye','brass',[0,top-.014,.016],[0,top-.014,.0192],.0055,{color:0x8f7038,n:b.detail(14,8,5)})
    for (const s of signs) {
      b.box('slide.'+s,'brass',[s*.115,top+.002,.004],[.020,.009,.024],{color:brass,radius:.002})
      b.box('lug.'+s,'brass',[s*.072,m.pivot-.004,.014],[.014,.016,.006],{color:brass,radius:.0015})
    }
    w.rig='handle'
    const y=m.rise
    wire(w,'handle.grip','paint',trim,[[-.060,y-.022,0],[-.048,y-.006,0],[0,y,0],[.048,y-.006,0],[.060,y-.022,0]],(t)=>mix(.0088,.0058,(2*abs(t-.5))**2),{steps:w.detail(20,11,6),n:w.detail(12,8,5),...leather})
    for (const s of signs) {
      wire(w,'handle.loop.'+s,'paint',trim,[[s*.060,y-.020,0],[s*.069,y-.040,0],[s*.072,.012,0]],[.0065,.0030],{steps:w.detail(8,5,3),normal:[0,0,1],...leather})
      ring(w,'handle.ring.'+s,'brass',brass,[s*.072,.003,0],.0092,.0017,{axis:'z',n:w.detail(18,10,6),sides:w.detail(6,4,3)})
    }
    w.rig='fixed'
  },
  hatBox(w,b,m) {
    const R=m.radius,H=m.height,[ground,stripe]=[[0xe4d9bf,0x55708a],[0xe9dcc6,0xa35a58],[0xddd6be,0x5f7a5c]][Math.floor(rnd(w.seed,1)*3)]
    const g=new Color(ground),s=new Color(stripe),trim=tone(w,3,[0x4c3222,0x3a3532]),N=w.detail(22,22,0),o={wear:.18,dirt:(x,y)=>.05+.3*exp(-Math.max(0,y)/.02)}
    // Printed stripes, a broad and two hairlines, with hard edges between them.
    const repeat=[0,.40,.48,.54,.62],edges=N?[...path(N-1,(_,i)=>repeat.map(q=>(i+q)/N)).flat(),1]:null
    const cuts=N?crispCuts(edges,1):undefined,own=N?(u,r,y,i)=>[s,g,s,g,g][(i>>1)%5]:()=>g.clone().lerp(s,.45),n=24
    spun(w,'wall','paper',ground,[[R-.001,.0015],[R-.001,H-.004]],{n,cuts,own,...o})
    spun(w,'wall.in','paper',0xe9e2cf,[[R-.004,H-.004],[R-.004,.004],[0,.004]],{n:w.detail(48,24,12),wear:0,dirt:0})
    spun(w,'wall.edge','paper',0xd8cfb8,[[R-.001,H-.004],[R-.004,H-.004]],{n:w.detail(48,24,12),wear:0,dirt:0})
    spun(w,'base','cloth',trim,[[0,0],[R,0],[R+.0008,.001],[R+.0008,.012],[R-.0005,.012]],{n:w.detail(48,28,24),...o})
    // Tissue paper left in the box.
    pad(w,'tissue','paper',0xf3efe4,[0,.030,0],[R-.012,.034,R-.012],{edge:1,n:w.detail(40,18,8),wear:0,dirt:0,shape:([x,y,z],u,v)=>[x,y+(y>0?.045:.0)*noise(u,v,17,9,w.seed),z],light:(p,u,v)=>.93+.35*noise(u,v,17,9,w.seed)})
    w.rig='lid'
    const Q=R+.0025,h=m.rim
    spun(w,'lid','paper',ground,[[Q,-h],[Q,.004],[Q-.002,.0055]],{n,cuts,own,...o})
    spun(w,'lid.top','paper',ground,[[Q-.002,.0055],[.02,.0058],[0,.0058]],{n:w.detail(48,28,24),...o})
    spun(w,'lid.in','paper',0xe9e2cf,[[0,.002],[Q-.003,.002],[Q-.003,-h]],{n:w.detail(48,24,12),wear:0,dirt:0,reverse:false})
    for (const [id,y] of [['rim',-h+.004],['edge',.001]]) spun(w,'lid.'+id,'cloth',trim,[[Q-.0022,y-.0055],[Q+.0010,y-.005],[Q+.0010,y+.005],[Q-.0022,y+.0055]],{n:w.detail(48,28,24),...o})
    // Carrying strap through two brass eyes.
    wire(w,'lid.handle','paint',trim,[[-.062,.0062,0],[-.050,.015,0],[0,.0205,0],[.050,.015,0],[.062,.0062,0]],[.0095,.0020],{normal:[0,0,1],steps:w.detail(18,10,6),...leather})
    for (const q of signs) spun(w,'lid.eye.'+q,'brass',brass,[[.0045,.0055],[.0085,.0066],[.0085,.0076],[.0040,.0090],[0,.0092]],{at:[q*.062,0,0],n:w.detail(16,9,6)})
    label(w,'lid.label',[0,.0060,.092],[1,0,0],[0,0,-1],[.044,.026],['HATS','WITH CARE'],0x7c2f2c)
    w.rig='fixed'
  },
  steamerRug(w,b,m) {
    const R=m.radius,[ground,line,accent]=plaids[Math.floor(rnd(w.seed,1)*3)].map(c=>new Color(c)),Q=.292
    const inner=w.detail(100,52,26),outer=w.detail(64,40,20),turns=4.2,r0=.012,r1=R-.004
    const at=t=>{const a=-PI/2+TAU*turns*(t-1),r=mix(r0,r1,t);return [r*cos(a),R+r*sin(a)]},cut=1-1.05/turns
    const core=path(inner,t=>at(cut*t)),roll=path(outer,t=>at(mix(cut,1,t)))
    // The free end lies flat on the ground beside the roll.
    const tail=roll.at(-1),full=[...roll,...path(3,t=>[tail[0]+(.004+.022*t),.0050+.0005*sin(9*t)]).slice(1)]
    const stripe=(v,p)=>{const a=((v/p)%1+1)%1;return a<.13?1:a>.30&&a<.36?2:a>.42&&a<.48?2:a>.62&&a<.66?3:0}
    const pick=k=>k===1?line:k===2?ground.clone().lerp(line,.6):k===3?accent:ground
    const far=ground.clone().lerp(line,.32)
    const bend=([x,y,z],s,q)=>[z+.0016*sin(9*s+5*q),y,-x],wool={wear:.05,dirt:.1,light:(s,q,e)=>e===0?.70+.2*sin(s*90)**2:.96+.05*sin(s*400)}
    band(w,'rug.core','cloth',far.getHex(),core,.0078,[-Q,Q],{...wool,warp:bend,own:()=>far})
    // Tartan sett with hard stripe edges along the roll.
    const sett=[0,.13,.30,.36,.42,.48,.62,.66],edges=[0]
    for (let z=-Q-.02;z<Q;z+=.088) for (const e of sett) if (z+e*.088>-Q+.001&&z+e*.088<Q-.001) edges.push((z+e*.088+Q)/(2*Q))
    edges.push(1)
    const cuts=w.lod==='far'?undefined:crispCuts(edges)
    band(w,'rug','cloth',ground.getHex(),full,.0078,[-Q,Q],{cuts,warp:bend,...wool,
      own:w.lod==='far'?()=>far:(s,z,e,i,j)=>pick(stripe(s,.088)).clone().lerp(pick(j===undefined?0:stripe(z+(j%2?-1:1)*.0004+Q+.02,.088)),.5)})
    // Twisted wool fringe along both cut ends of the cloth.
    if (w.lod==='near') for (let i=0;i<64;i++) {
      const x=mix(-Q+.004,Q-.004,i/63),z=-full.at(-1)[0],j=rnd(w.seed,i+30)
      w.sweep('fringe.'+i,'cloth',(i%7<2?line:ground).getHex(),[[x,.0045,z],[x+.004*(j-.5),.0035,z-.013],[x+.010*(j-.5),.0014,z-.022]],t=>.0011*(1-.4*t),{n:4,wear:0,dirt:.1})
    }
    const strap=tone(w,4,hide),r=R+.0018,cy=R
    for (const [i,x] of m.straps.entries()) {
      const wrap=path(w.detail(48,26,16),t=>{const a=t*TAU+.9;return [r*cos(a),Math.max(.0014,cy+r*sin(a))]})
      band(w,'strap.'+i,'paint',strap,[...wrap].reverse(),.0028,[x-.011,x+.011],{ends:false,warp:([p,y,z])=>[z,y,-p],...leather})
      const a=.55,n=[0,sin(a),cos(a)]
      buckle(w,'buckle.'+i,[x,cy+(r+.0012)*sin(a),(r+.0012)*cos(a)],[0,cos(a),-sin(a)],[1,0,0],.030)
      if (b.near) band(w,'strap.end.'+i,'paint',strap,path(8,t=>{const q=a-.15-t*.62,k=r+.0032+.0045*t*t;return [k*cos(q),cy+k*sin(q)]}).reverse(),.0024,[x-.0095,x+.0095],{warp:([p,y,z])=>[z,y,p],reverse:true,...leather})
      w.sweep('keeper.'+i,'paint',dark,[-.013,-.013,.013,.013,-.013].map((dx,k)=>[x+dx,cy+(r+(k===1||k===2?.0052:.0004))*sin(.25),(r+(k===1||k===2?.0052:.0004))*cos(.25)]),[.0042,.0010],{normal:[0,cos(.25),-sin(.25)],n:4,...leather})
    }
    // Leather bridge and handle above the roll.
    const [p,q]=m.straps,y=cy+r+.0022
    w.sweep('bridge','paint',strap,path(w.detail(8,4,2),t=>[mix(p-.012,q+.012,t),y,0]),[.011,.0017],{normal:[0,0,1],n:w.detail(8,6,4),...leather})
    wire(w,'handle','paint',strap,[[-.074,y+.002,0],[-.060,y+.022,0],[-.030,m.grip,0],[.030,m.grip,0],[.060,y+.022,0],[.074,y+.002,0]],t=>[mix(.0092,.0070,(2*abs(t-.5))**3),mix(.0075,.0030,(2*abs(t-.5))**3)],{normal:[0,0,1],steps:w.detail(26,14,8),n:w.detail(12,8,5),...leather})
    for (const s of signs) b.box('handle.plate.'+s,'brass',[s*.076,y+.003,0],[.020,.005,.018],{color:brass,radius:.0015})
  },
  clothBundle(w,b,m) {
    const K=m.knot,seed=w.seed,[ground,line]=[[0x9c4238,0xe0d4ba],[0x3f5876,0xdcd4c0],[0x67503a,0xc9ae7c]][Math.floor(rnd(seed,1)*3)].map(c=>new Color(c))
    const n=w.detail(144,56,22),v0=w.detail(52,22,10)
    // Checks follow the flat square of cloth that is gathered into the knot.
    const check=(x,z)=>{
      const f=v=>((v/.075)%1+1)%1<.42?1:0,k=f(x)+f(z)
      return w.lod==='far'?ground.clone().lerp(line,.4):ground.clone().lerp(line,k*.42)
    }
    const at=(u,t)=>{
      const a=u*TAU,g=smooth(.42,1,t),q=1+.055*sin(2*a+1.1)+.035*sin(3*a+seed)
      const prof=t<.12?mix(0,.150,(t/.12)**.7):t<.42?.150+.030*sin((t-.12)/.30*PI/2):mix(.180,.017,smooth(.42,1,t)**.85)
      const y=t<.12?0:t<.42?.118*((t-.12)/.30)**1.5:.118+(K-.018-.118)*((t-.42)/.58)**.80
      const pleats=(.020*sin(11*a+1.7*sin(2*a+seed))+.011*sin(23*a+seed+2.2*sin(3*a)))*g*(1-g*.55)
      const sag=.012*noise(u,t,9,6,seed)*sin(PI*t)
      const r=Math.max(.004,prof*q+pleats*prof/.09+sag)
      return [r*1.06*sin(a),y+(t>.12&&t<.5?.010*sin(4*a+seed)*sin(PI*(t-.12)/.38):0),r*cos(a)*.98,pleats]
    }
    w.skin('bundle','cloth',ground.getHex(),n,v0,(u,v)=>{
      const [x,y,z,p]=at(u,v),a=u*TAU,s=v*.40
      return [x,y,z,s*sin(a)/.28,s*cos(a)/.28,(1+9*p)*(1-.25*smooth(.85,1,v)),0,check(s*sin(a),s*cos(a))]
    },{seam:true,poles:false,centre:true,wear:.08,dirt:(x,y)=>.1+.5*exp(-y/.03)})
    // Two ends cross in the knot, four corners stand out.
    for (const s of signs) wire(w,'knot.'+s,'cloth',ground.getHex(),[[s*.034,K-.022,.012],[s*.030,K+.004,.022],[0,K+.016,.018*s],[-s*.030,K+.004,-.020],[-s*.034,K-.020,-.010]],t=>[.0145,.0115],{steps:w.detail(16,10,8),n:w.detail(12,8,8),light:(t,u)=>.86+.18*sin(u*TAU*3)})
    for (let i=0;i<4;i++) {
      const a=[.30,PI-.35,PI+.25,-.45][i]+.25*(rnd(seed,i+40)-.5),L=.115+.045*rnd(seed,i+50),droop=.03+.05*rnd(seed,i+60)
      sheet(w,'ear.'+i,ground.getHex(),w.detail(10,6,4),w.detail(14,8,6),(u,v)=>{
        const q=(u-.5),wd=.012+.115*v**.8*(1-smooth(.80,1.02,v)*.96),r=.018+L*v,lift=.045*sin(v*2.0)-droop*v*v*1.5
        const fold=.016*cos(q*TAU*1.5)*sin(PI*Math.min(1,v*1.1+.08))
        return [r*cos(a)-q*wd*sin(a),K+.004+lift+fold,-r*sin(a)-q*wd*cos(a)]
      },{size:[.1,.14],light:(u)=>.92+.12*cos((u-.5)*TAU*1.5),reverse:false,wear:.05,dirt:.05})
    }
  },
  rolledUmbrella(w,b,m) {
    const A=0,wood=tone(w,1,[0x6b4527,0x8a6236,0x4b2f1f]),silk=tone(w,2,[0x1d1e22,0x23262c,0x2b2320]),r=m.shaft,steel=0x8d9091
    // Tip, cover and crook bear on the ground, so the shaft slopes a little.
    placed(w,[-.0055,m.axis-.0047,0],[0,0,-.0335],()=>{
    // Malacca crook, turned down beside the shaft.
    const crook=[[-.300,0,0],[-.36,0,0],[-.415,-.001,.002],[-.449,-.007,.022],[-.457,-.015,.055],[-.440,-.0225,.088],[-.405,-.0226,.103],[-.372,-.0216,.096]]
    wire(w,'crook','wood',wood,crook,t=>.0092+.0009*sin(t*40)*(w.lod==='near'?1:0),{steps:w.detail(40,20,11),n:w.detail(14,8,5),wear:.3})
    spun(w,'collar','brass',brass,[[.0095,-.334],[.0102,-.333],[.0106,-.320],[.0102,-.307],[.0095,-.306]],{axis:'x',at:[0,A,0],n:w.detail(18,10,6)})
    rod(w,'shaft','steel',steel,[-.31,A,0],[.42,A,0],r)
    // Eight silk gores wound in one direction around the ribs.
    const L0=-.225,L1=.400,rad=s=>s<.10?mix(.0075,.0235,(s/.10)**.7):mix(.0245,.0070,((s-.10)/.90)**.92)
    w.skin('cover','cloth',silk,w.detail(64,32,12),w.detail(40,18,5),(u,v)=>{
      const k=8,f=((u*k+v*1.7)%1+1)%1,a=u*TAU,ridge=w.lod==='far'?.9:.80+.20*f**.6
      const q=rad(v)*ridge*(1+.03*sin(v*50+a*3)*(w.lod==='near'?1:0))
      return [mix(L0,L1,v),A+q*cos(a),-q*sin(a),v*2.2,u*.5,(w.lod==='far'?.95:.62+.55*f)]
    },{seam:true,reverse:true,wear:.1,dirt:.05})
    w.skin('cover.mouth','cloth',0x15161a,w.detail(24,12,8),1,(u,v)=>{const a=u*TAU,q=mix(.0055,rad(0)*.92,v);return [L0+.001,A+q*cos(a),-q*sin(a),u,v,.8]},{seam:true,wear:0})
    // Rib tips stand out of the hem.
    if (w.lod!=='far') for (let i=0;i<8;i++) {const a=(i+.5)/8*TAU;rod(w,'rib.'+i,'steel',steel,[L0-.010,A+.0078*cos(a),.0078*sin(a)],[L0+.012,A+.0086*cos(a),.0086*sin(a)],.0010,{n:4});pad(w,'rib.tip.'+i,'brass',brass,[L0-.011,A+.0078*cos(a),.0078*sin(a)],[.0019,.0019,.0019],{edge:1,n:6})}
    band(w,'tie','cloth',silk,path(w.detail(28,16,10),t=>{const a=-t*TAU+1;return [.0247*cos(a),.0247*sin(a)]}),.0010,[-.150,-.134],{warp:([p,y,z])=>[z,A+y,-p],wear:0,dirt:0})
    pad(w,'tie.button','rubber',0x101010,[-.142,A+.018,.0185],[.0045,.0045,.003],{edge:1,n:w.detail(10,6,5)})
    spun(w,'ferrule','brass',brass,[[.0072,.396],[.0080,.400],[.0062,.415],[.0050,.440],[.0052,.452],[.0040,m.tip],[0,m.tip]],{axis:'x',at:[0,A,0],n:w.detail(16,9,6)})
    })
  },
  walkingStick(w,b,m) {
    const T=m.tip,R=m.knob,cane=tone(w,1,[0x5a341d,0x7d5230,0x3a2519]),silver=0xc9c8c0
    const tilt=(R-.0058)/(2*T-R)
    placed(w,[0,R-tilt*(T-R)+.0021,0],[0,0,-tilt],()=>{
      w.sweep('cane','wood',cane,path(w.detail(46,18,4),t=>[mix(-T+.050,T-.028,t),0,0]),t=>mix(m.radius,.0075,t)*(1+(w.lod==='near'?.035*exp(-(((((t*6.3)%1)-.5)/.045)**2)):0)),{n:w.detail(16,9,6),wear:.25,light:(t)=>.92+.12*sin(t*31+1)**2})
      spun(w,'collar','brass',silver,[[.0108,-T+.056],[.0116,-T+.054],[.0110,-T+.046],[.0118,-T+.040],[.0100,-T+.034],[.0098,-T+.030]].reverse(),{axis:'x',n:w.detail(24,14,8),reverse:false,wear:.1})
      spun(w,'knob','brass',silver,[...arc(0,0,1,-PI/2,1.0,w.detail(14,8,5)).map(([r,y])=>[r*R,-T+R+y*R])],{axis:'x',n:w.detail(28,16,8),wear:.12})
      if (w.lod==='near') for (let i=0;i<14;i++) {const a=i/14*TAU;w.sweep('flute.'+i,'brass',0x9a998f,arc(0,0,1,-1.1,.75,8).map(([r,y])=>[-T+R+y*R*1.003,r*R*1.003*cos(a),r*R*1.003*sin(a)]),.0005,{n:4})}
      spun(w,'ferrule','brass',brass,[[.0078,T-.034],[.0084,T-.033],[.0066,T-.004],[.0058,T],[0,T]],{axis:'x',n:w.detail(16,9,6)})
    })
  },
}
export function emit(b,plan) {
  emitters[plan.kind](dressed(b),b,plan.measures)
}
