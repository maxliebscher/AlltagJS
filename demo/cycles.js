import * as T from 'three'
import { fitBicycle } from '../src/use.js'
import { builder,compile,drop } from './surfaces.js'
import { signs,bend } from '../src/geometry.js'
import { X,add } from '../src/math.js'

const tau=2*Math.PI
const zinc={color:0xb0afa1},black={color:0x282b27}
function makeCycle(bank,patterns,parent,rack,index) {
  const match=fitBicycle(rack,{slot:index,tyre:.037,occupied:index?[0]:[]})
  if (!match.ok) throw Error(match.reason)
  const root=new T.Group()
  parent.add(root)
  const color=index?0x7d3634:0x345347
  const paint={color}
  const hub=match.front,rear=match.rear
  const r=hub[1],length=rear[2]-hub[2]
  const wheels=[]
  for (const z of [0,length]) {
    const b=builder(index,'mid')
    b.ring('tyre','rubber',[0,0,0],r-.0185,.0185,{...black,axis:X,n:60,sides:10})
    b.ring('rim','zinc',[0,0,0],r-.041,.009,{...zinc,axis:X,n:60,sides:7})
    b.rod('hub','steel',[-.057,0,0],[.057,0,0],.021,zinc)
    for (let i=0;i<32;i++) {
      const t=i*tau/32,a=t+(i%2?.39:-.39),s=i%4<2?1:-1
      b.rod('spoke.'+i,'steel',[s*.029,.017*Math.cos(a),.017*Math.sin(a)],
        [0,(r-.042)*Math.cos(t),(r-.042)*Math.sin(t)],.00125,{color:0x9a9d91,n:4})
    }
    b.rod('valve','steel',[0,r-.049,0],[0,r-.075,0],.0045,{n:6})
    const wheel=compile(b,bank,patterns,root)
    wheel.position.set(0,r,z)
    wheels.push(wheel)
  }
  const b=builder(index,'mid')
  const crank=[0,.298,.641],saddle=[0,.771,.759],neck=[0,.79,.18],fork=[0,.627,.128]
  b.rod('seat.tube','paint',crank,saddle,.016,paint)
  b.rod('down.tube','paint',crank,fork,.019,paint)
  if (index) b.tube('upper.loop','paint',[[0,.61,.718],[0,.476,.58],[0,.534,.369],[0,.758,.165]],.016,paint)
  else b.rod('top.tube','paint',saddle,neck,.015,paint)
  b.rod('head.tube','paint',fork,neck,.023,paint)
  b.rod('head.stem','zinc',neck,[0,.969,.221],.011,zinc)
  b.rod('post','zinc',saddle,[0,.882,.785],.013,zinc)
  b.ball('leather.seat','rubber',[0,.895,.782],[.105,.039,.127],{color:0x4c3322,n:16})
  b.ball('saddle.horn','rubber',[0,.895,.673],[.036,.022,.096],{color:0x4c3322})
  b.rod('bottom.bracket','steel',[-.106,.298,.641],[.106,.298,.641],.033)
  b.ring('chainring','zinc',[.092,.298,.641],.092,.008,{axis:X,n:40})
  for (const s of signs) {
    b.tube('fork.'+s,'paint',[[s*.048,.34,0],[s*.049,.413,.041],[s*.047,.597,.115],fork],.0125,paint)
    b.rod('seat.stay.'+s,'paint',[s*.047,.34,length],saddle,.009,paint)
    b.rod('chain.stay.'+s,'paint',[s*.047,.34,length],crank,.011,paint)
    b.rod('chain.'+s,'steel',[.09,.298+s*.084,.641],[.074,.34+s*.046,length],.004,{color:0x474137,n:6})
    b.rod('crank.'+s,'steel',[s*.096,.298,.641],[s*.112,.298+s*.155,.641-s*.063],.011)
    b.box('pedal.'+s,'rubber',[s*.159,.298+s*.155,.641-s*.063],[.104,.026,.072],black)
    b.tube('bars.'+s,'zinc',bend([[0,.969,.221],[s*.14,.981,.198],[s*.246,1.023,.21],[s*.268,1.016,.402]],.068),.012,zinc)
    b.rod('grip.'+s,'rubber',[s*.254,1.019,.303],[s*.268,1.016,.412],.018,black)
    b.rod('brake.'+s,'steel',[s*.253,1.021,.285],[s*.298,.995,.363],.006,zinc)
    b.tube('cable.'+s,'rubber',[[s*.242,1.01,.285],[s*.158,.928,.123],[s*.081,.795,.029],[s*.038,.664,.13]],.0028,black)
    b.rod('carrier.stay.'+s,'zinc',[s*.051,.34,length],[s*.084,.738,1.154],.005,zinc)
  }
  for (let i=0;i<5;i++) b.rod('carrier.'+i,'steel',[(i-2)*.042,.742,.785],[(i-2)*.042,.742,1.28],.0045,zinc)
  b.rod('carrier.end','steel',[-.084,.742,1.28],[.084,.742,1.28],.006,zinc)
  b.box('tail-light','enamel',[0,.703,1.27],[.067,.035,.038],{color:0xb02318})
  b.ball('bell','zinc',[.215,1.057,.272],[.032,.024,.032],zinc)
  b.rod('lamp.shell','steel',[0,.749,.103],[0,.75,-.007],.044,{color:0x47453a,end:.053})
  b.ball('lamp.lens','enamel',[0,.75,-.011],[.045,.045,.02],{color:0xfbf0c9})
  for (const z of [0,length]) {
    const arc=Array.from({length:24},(_,i)=>{
      const a=i/23*(z?3.11:2.37)-(z?1.32:1)
      return [0,r+.364*Math.cos(a),z+.364*Math.sin(a)]
    })
    for (const s of signs) b.tube('mudguard.'+z+'.'+s,'paint',arc.map(([x,y,d])=>[s*.011,y,d]),.012,{...paint,steps:24,sides:6})
    b.rod('stay.'+z,'zinc',[.05,r,z],arc.at(-1),.003,zinc)
  }
  if (index) {
    b.box('pannier','cloth',[-.121,.585,1.075],[.154,.298,.331],{color:0x856137,radius:.02})
    for (const z of [.986,1.15]) b.box('strap.'+z,'rubber',[-.204,.605,z],[.012,.29,.026],{color:0x4e3422})
  }
  compile(b,bank,patterns,root)
  function park(d=0) {
    root.position.set(hub[0],0,hub[2]+d)
    wheels.forEach(w=>{w.rotation.x=d/r})
  }
  park()
  return {root,park}
}
export function bicycles(row,bank,patterns) {
  const a=makeCycle(bank,patterns,row.root,row.model.plan,0)
  const b=makeCycle(bank,patterns,row.root,row.model.plan,1)
  return {a,b,dispose(){drop(a.root);drop(b.root)}}
}
