import { signs } from '../geometry.js'
import { TAU, mix, rnd, path, smooth } from '../skin.js'
import { crafted, beam, pole, cord, block, stone, sheet, log, tone, oak, pine, iron, linen } from '../craft.js'

const {sin,cos}=Math,coal=[0x1f1c1a,0x2b2724,0x171514],rock=[0x8b867a,0x7b7568,0x99917f,0x6f6a60]
// Flat top of a sawn or hewn stump with growth rings and axe marks.
function stump(w,r,h,cuts,flare=0) {
  log(w,'stump',[0,0,0],[0,h,0],r,{key:3,n:w.detail(40,24,16),flare,rings:w.detail(22,6,2)})
  for (let i=0;i<cuts;i++) {
    const a=TAU*rnd(w.seed,50+i),q=r*.6*rnd(w.seed,70+i),x=q*cos(a),z=q*sin(a),t=(rnd(w.seed,90+i)-.5)*1.4,l=.03+.05*rnd(w.seed,30+i)
    w.skin('cut.'+i,'wood',i%3?0x3f2c1d:0xd0ad7c,1,w.detail(4,2,1),(u,v)=>{
      const s=(v-.5)*2,k=(u-.5)*.007*(1-s*s*.96)
      return [x+cos(t)*s*l-sin(t)*k,h+.0006,z+sin(t)*s*l+cos(t)*k,u,v,1]
    })
  }
}
// Field stones laid in broken courses around a rounded rectangle or ring.
function masonry(w,id,outline,length,courses,depth,o={}) {
  let y=0
  courses.forEach((h,j)=>{
    const n=Math.round(length/o.pitch),shift=j%2*.5+.2*rnd(w.seed,j+5)
    for (let i=0;i<n;i++) {
      const k=j*97+i,[x,z,a]=outline((i+shift)/n)
      stone(w,id+'.'+j+'.'+i,[x,y+h*(j?.5:.505),z],[length/n*(.485+.03*rnd(w.seed,k)),h*.51,depth],
        {key:k+2,turn:a,color:tone(w,k,rock),rough:.06,edge:.42,n:w.detail(16,8,8)})
    }
    y+=h
  })
}
const rectangle=(hx,hz)=>t=>{
  const p=(t%1)*4*(hx+hz)
  if (p<2*hx) return [p-hx,hz,0]
  if (p<2*hx+2*hz) return [hx,hz-(p-2*hx),Math.PI/2]
  if (p<4*hx+2*hz) return [hx-(p-2*hx-2*hz),-hz,0]
  return [-hx,-hz+(p-4*hx-2*hz),Math.PI/2]
}
function embers(w,id,rx,rz,y,n) {
  for (let i=0;i<n;i++) {
    const a=i*2.39996,q=Math.sqrt((i+.5)/n),r=.030+.022*rnd(w.seed,200+i)
    stone(w,id+'.'+i,[rx*q*cos(a),y+.05*(1-q*q)+.01*rnd(w.seed,i),rz*q*sin(a)],[r,r*.7,r*.8],
      {name:'earth',key:300+i,turn:a,color:q<.55&&i%3===0?0xc4501c:q>.8?0x8f8880:tone(w,400+i,coal),rough:.2,n:w.detail(7,6,4),dirt:0})
  }
}

const emitters={
  anvilBlock(w,b,m) {
    const [r,h]=m.block,H=m.face
    stump(w,r,h,0)
    for (const y of [.09,.43]) b.lathe('band.'+y,'steel',[[r*1.03,y],[r*1.085,y],[r*1.085,y+.035],[r*1.03,y+.035]],{color:iron,wear:.3,n:b.detail(48,28,18)})
    const o={cut:.006,wear:.35,dirt:.12},c=0x55534e
    block(w,'foot','steel',c,[[h,.155,.115],[h+.03,.155,.115],[h+.055,.12,.085]],o)
    block(w,'waist','steel',c,[[h+.05,.105,.07],[h+.09,.078,.048],[h+.125,.082,.047],[h+.16,.125,.050,-.01]],o)
    block(w,'body','steel',c,[[h+.155,.13,.049,-.015],[h+.185,.185,.0515,-.025],[H-.018,.190,.0525,-.03]],o)
    block(w,'face','steel',0x9a968c,[[H-.018,.190,.0525,-.03],[H,.1895,.052,-.03]],{cut:.002,wear:.6})
    // The horn swells from the table and rises to a blunt tip.
    w.sweep('horn','steel',0x6d6a63,path(w.detail(16,10,6),t=>[mix(.13,m.horn,t),H-.062+.036*t*t,0]),
      t=>[.046*(1-t**2.2)+.006,.048*(1-t**2)+.006],{n:w.detail(22,14,9),wear:.5,dirt:.05})
    b.box('hardy','steel',[m.hardy[0],H+.0002,0],[.024,.0012,.024],{color:0x15120f,radius:0})
    b.rod('pritchel','steel',[m.hardy[0]+.045,H-.001,.02],[m.hardy[0]+.045,H+.0008,.02],.0065,{color:0x15120f})
    for (const x of signs) for (const z of signs) {
      w.sweep('spike.'+x+'.'+z,'steel',iron,[[x*.172,h-.004,z*.07],[x*.172,h+.045,z*.07],[x*.160,h+.052,z*.07],[x*.135,h+.044,z*.07]],.006,{n:w.detail(7,5,4)})
    }
  },
  forgeHearth(w,b,m) {
    block(w,'core','clay',0x5c564c,[[0,.50,.32],[m.top,.50,.32]],{cut:.02})
    masonry(w,'wall',rectangle(.49,.31),3.2,[.17,.15,.16,.14,.12],.095,{pitch:.235})
    block(w,'bed','earth',0x2c2622,[[m.top-.02,.50,.32],[m.top+.012,.49,.31]],{cut:.03})
    const cap=rectangle(.475,.297)
    const n=w.detail(15,15,15)
    for (let i=0;i<n;i++) {
      const [x,z,a]=cap(i/n+.01)
      stone(w,'rim.'+i,[x,m.rim-.065,z],[.108,.063,.10],{key:600+i,turn:a,color:tone(w,650+i,rock),rough:.05,edge:.42,n:w.detail(16,8,8)})
    }
    embers(w,'coal',m.pit[0],m.pit[1],m.top+.035,w.detail(64,38,20))
    w.sweep('tuyere','steel',iron,[[m.tuyere[0]-.01,.80,0],[-.40,.80,0],[-.28,.785,0]],t=>mix(.034,.026,t),{n:w.detail(16,10,7)})
  },
  handBellows(w,b,m) {
    const [L,W]=m.board,[hx,hy]=m.hinge
    const outline=n=>path(n,t=>{                       // pear shape, narrow at the nozzle
      const a=t*TAU,x=-L*(.5-.5*cos(a)),q=(-x)/L
      return [x,W*Math.sin(a)**1*(.55+.62*q*(1-.35*q))/.92]
    })
    const board=(id,y,dir,rig)=>{
      const pts=outline(b.detail(40,24,14)).slice(0,-1).map(([x,z])=>[x*1.32+.02,-z])
      b.plate(id,'wood',pts,m.thick,{rig,rot:[-Math.PI/2,0,0],at:[rig==='fixed'?hx:0,y,0],color:tone(w,dir,oak),bevel:.003,wear:.35})
      const o=rig==='fixed'?hx:0
      w.rig=rig
      w.sweep(id+'.handle','wood',tone(w,dir,oak),[[o-.37,y,0],[o-.42,y,0],[o-.47,y,0]],t=>[.009,.022+.004*sin(t*TAU)],{n:w.detail(12,8,6),normal:[0,1,0]})
      w.rig='fixed'
    }
    board('lower',m.thick/2,1,'fixed')
    board('upper',m.thick/2,2,'top')
    b.ring('valve','brass',[-.20,m.thick,0],.026,.004,{rig:'top',color:0xa8854a})
    b.rod('valve.leather','rubber',[-.20,m.thick-.002,0],[-.20,m.thick+.0015,0],.024,{rig:'top',color:0x3a2418})
    block(w,'cheek','wood',tone(w,4,oak),[[0,.052,.045,hx+.035],[.052,.052,.045,hx+.035]],{cut:.008})
    w.sweep('nozzle','brass',0x9b7a42,[[hx+.08,.026,0],[hx+.10,.026,0],[hx+.12,.026,0],[m.nozzle,.026,0]],t=>t<.3?.022:mix(.019,.009,t),{n:w.detail(16,10,7),wear:.4})
    // Leather pleats are the same grid in every pose, only their fold changes.
    const n=w.detail(48,32,18),rows=w.detail(12,8,6),line=outline(n)
    const fold=open=>{
      const angle=m.closed+open*m.travel,c=cos(angle),s=sin(angle)
      return (i,j)=>{
        const [x,z]=line[i],v=j/rows,X=x*1.29,lo=[hx+X,m.thick-.003],hi=[hx+X*c,hy-X*s]
        const pleat=(1-Math.abs(((v*3)%1)*2-1))*(.030-.012*open)*Math.min(1,-x*9),k=1+(pleat/Math.max(.05,Math.hypot(x+L/2,z)))
        return [hx-L*.62+(mix(lo[0],hi[0],v)-hx+L*.62)*k,mix(lo[1],hi[1],v),z*k*.97]
      }
    }
    const rest=fold(w.plan.state.open)
    w.rig='leather'
    w.skin('pleats','rubber',0x6b4027,n,rows,(u,v,i,j)=>[...rest(i,j),u*4,v,.75+.4*(1-Math.abs(((v*3)%1)*2-1))],{seam:true,reverse:true,wear:.4})
    w.rig='fixed'
    b.bindings.set('leather',mesh=>{
      let last=w.plan.state.open
      const g=mesh.geometry,p=g.attributes.position
      return ({state})=>{
        if (state.open===last) return
        last=state.open
        const f=fold(last)
        for (let j=0;j<=rows;j++) for (let i=0;i<=n;i++) p.setXYZ(j*(n+1)+i,...f(i,j))
        p.needsUpdate=true
        g.computeVertexNormals();g.computeBoundingBox();g.computeBoundingSphere()
      }
    })
  },
  weightedLoom(w,b,m) {
    const X=m.width/2+.06,at=y=>mix(.24,0,y/1.9)
    for (const s of signs) {
      const c=tone(w,s+3,oak)
      beam(w,'post.'+s,[s*X,.004,at(0)],[s*X,1.9,at(1.9)],[.075,.06],{side:[1,0,0],color:c,key:s+4,cut:.008})
      pole(w,'prop.'+s,[s*X,.022,-.26],[s*X,1.55,at(1.55)-.03],.022,{color:tone(w,s+8,pine),key:s+9})
      pole(w,'crotch.'+s,[s*X,1.84,at(1.84)+.02],[s*X,1.90,at(1.9)+.085],[.02,.014],{color:c,key:s+20,steps:2})
      pole(w,'peg.'+s,[s*X,m.rodY-.03,at(m.rodY)+.02],[s*X,m.rodY-.005,at(m.rodY)+.17],[.016,.012],{color:c,key:s+30,steps:2})
    }
    pole(w,'beam',[-.76,m.beamY,.045],[.76,m.beamY,.045],.036,{color:tone(w,1,oak),key:40,bow:.001,n:w.detail(14,9,6)})
    pole(w,'shed',[-X,m.shedY,at(m.shedY)+.02],[X,m.shedY,at(m.shedY)+.02],.02,{color:tone(w,2,pine),key:41,bow:.002})
    pole(w,'heddle',[-X-.05,m.rodY+.02,at(m.rodY)+.115],[X+.05,m.rodY+.02,at(m.rodY)+.115],.014,{color:tone(w,6,pine),key:42,bow:.002})
    const half=m.width/2-.06,front=y=>at(y)+.085-.045*smooth(1.2,1.86,y),low=1.86-m.cloth
    sheet(w,'cloth',linen,w.detail(24,14,6),w.detail(12,8,3),(u,v)=>{
      const y=mix(1.87,low,v)
      return [mix(-half,half,u)*(1-.02*sin(v*Math.PI)),y,front(y)+.004*sin(u*17+v*5)]
    },{size:[1.1,m.cloth],light:(u,v)=>.9+.09*(Math.floor(v*11)%4===0?-3:1)*.5})
    // Two layers of warp part at the shed rod and end in clay rings.
    const count=w.detail(56,34,20),weights=14
    for (let i=0;i<count;i++) {
      const x=mix(-half,half,(i+.5)/count),back=i%2,end=.30+.02*rnd(w.seed,60+i)
      const z=back?at(m.shedY)-.02:at(m.shedY)+.05,p=[[x,low+.01,front(low)],[x,m.shedY,z],[x,end,back?.12:.24]]
      w.sweep('warp.'+i,'cloth',i%5?0xd9cfb4:0xb9ab88,p,w.detail(.0016,.0021,.003),{n:w.detail(4,3,3),cap:false})
    }
    for (let i=0;i<weights;i++) {
      const x=mix(-half,half,(i+.5)/weights),z=i%2?.12:.24,y=.255+.014*rnd(w.seed,80+i)
      b.ring('weight.'+i,'clay',[x,y,z],.034,.019,{axis:[1,.2*(rnd(w.seed,i)-.5),.25],color:tone(w,100+i,[0x9b6a4a,0x85583e,0xa97b58]),n:b.detail(20,12,8),sides:b.detail(10,7,5),dirt:.3})
      cord(w,'knot.'+i,[[x,y+.033,z],[x,.34,z]],.004,{n:w.detail(6,4,3)})
    }
  },
  hideFrame(w,b,m) {
    const q=m.width/2-.03,at=y=>mix(.30,-.04,y/m.height),P=(x,y,z=0)=>[x,y,at(y)+z]
    for (const s of signs) {
      pole(w,'side.'+s,P(s*q,.004),P(s*q,m.height),[.028,.022],{color:tone(w,s+2,oak),key:s+3,bow:.004})
      pole(w,'prop.'+s,[s*q,.006,-.34],[s*q,1.42,at(1.42)-.04],[.022,.018],{color:tone(w,s+5,pine),key:s+7,bow:.004})
      const y=s>0?1.46:.24
      pole(w,'rail.'+s,P(-.67,y,.045),P(.67,y,.045),.023,{color:tone(w,s+11,oak),key:s+13,bow:.003})
      for (const x of signs) cord(w,'lash.'+s+'.'+x,path(w.detail(60,36,18),t=>{
        const a=t*TAU*4,k=a%(2*TAU)<TAU?1:-1
        return P(x*q+.038*cos(a),y+.038*k*cos(a)+.012*(t-.5),.022+.052*sin(a))
      }),.004,{n:w.detail(6,4,3)})
    }
    // The skin keeps four stretched legs and a scalloped edge between lacings.
    const [hx,hy]=m.hide,mid=.85,edge=a=>{
      const leg=Math.max(0,Math.abs(sin(2*a)))**6
      return .80+.27*leg+.022*cos(20*a)
    }
    const n=w.detail(80,40,24),shape=(a,k)=>[hx*edge(a)*cos(a)*k*1.15,mid+hy*edge(a)*sin(a)*k]
    w.skin('hide','cloth',0xc9ab82,n,w.detail(10,6,3),(u,v)=>{
      const a=TAU*u,[x,y]=shape(a,v)
      return [...P(x,y,.03+.012*sin(7*x+3*y)*v*(1-v)*4),x/.28,y/.28,.94-.25*Math.max(0,v-.8)*5*.6+.09*sin(5*a+v*6)*v]
    },{seam:true,centre:true,wear:.1,dirt:.05})
    for (let i=0;i<20;i++) {
      const a=TAU*i/20,[x,y]=shape(a,.98),far=Math.abs(cos(a))*1.1>Math.abs(sin(a))
      const end=far?P(Math.sign(cos(a))*q,y+.05*sin(a)):P(x*1.12,sin(a)>0?1.46:.24,.045)
      cord(w,'lace.'+i,[P(x,y,.03),end],.0032,{n:w.detail(5,4,3)})
    }
  },
  choppingBlock(w,b,m) {
    stump(w,m.radius,m.top,w.detail(22,12,6),.2)
  },
  clayOven(w,b,m) {
    const R=m.radius,H=m.height,[mw,mh]=m.mouth
    b.rod('fill','clay',[0,.002,0],[0,m.base-.02,0],.50,{color:0x6b6254,n:b.detail(28,18,12)})
    masonry(w,'base',t=>[.505*cos(t*TAU),.505*sin(t*TAU),-t*TAU+Math.PI/2],TAU*.505,[.16,.15],.09,{pitch:.24})
    const y0=m.base-.005,n=w.detail(56,32,20),rows=w.detail(20,12,8)
    w.skin('dome','clay',0xa9835c,n,rows,(u,v)=>{
      const a=u*TAU,e=v*Math.PI/2,r=R*Math.max(0,cos(e))**.82*(1+.014*sin(3*a+1)+.010*sin(7*a+5*v))
      const soot=smooth(.55,1,sin(a))*smooth(.2,.55,v)*smooth(1,.7,v)
      return [r*cos(a),y0+H*sin(e)*(1+.008*sin(5*a)),r*sin(a),u*7,v*3,(.92+.10*sin(9*a+13*v)*sin(5*v+a))*(1-.62*soot)]
    },{seam:true,poles:true,reverse:true,dirt:.2})
    // Arched mouth: a thick lip around a dark throat.
    const arch=(k,n)=>path(n,t=>{const a=Math.PI*t;return [(mw/2+k)*cos(a),m.sole+(mh-mw/2)+(mw/2+k)*sin(a)]})
    const steps=w.detail(20,12,8),line=[[mw/2+.035,m.sole-.005],...arch(.035,steps),[-mw/2-.035,m.sole-.005]]
    w.sweep('lip','clay',0x9b7450,line.map(([x,y])=>[x,y,m.mouthZ-.075]),[.045,.105],{n:w.detail(14,9,6),normal:[1,0,0]})
    b.plate('throat','clay',[[mw/2+.02,m.sole-.005],...arch(.02,steps),[-mw/2-.02,m.sole-.005]],.02,{at:[0,0,m.mouthZ-.10],color:0x1d1613,bevel:0})
    block(w,'sill','clay',tone(w,9,rock),[[m.base-.07,.24,.12,0,.535],[m.sole,.235,.115,0,.535]],{cut:.015})
    b.ring('vent','clay',[0,m.base+H-.012,0],.045,.018,{color:0x8d6a4a,n:b.detail(24,14,10)})
    b.rod('vent.throat','clay',[0,m.base+H-.03,0],[0,m.base+H-.008,0],.036,{color:0x1d1613})
  },
}
export function emit(b,plan) {
  emitters[plan.kind](crafted(b),b,plan.measures)
}
