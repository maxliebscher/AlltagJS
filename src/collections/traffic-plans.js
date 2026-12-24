import { X, Y, Z, O, hinge } from '../math.js'

// Motor vehicles of the present day. They travel along +Z on axles along X.
// roll is one turn of the wheels, turn moves the front wheels, .5 is straight on.
const signs=[-1,1]

export const specs={
  // Small five-door hatchback, 4 m long.
  cityCar: {family:'street',size:[2.02,1.468,4.09],state:{roll:0,turn:.5},
    measures:{radius:.31,tread:.19,track:.735,axles:[-1.27,1.27],half:.87,ends:[-2.0,2.05],sill:.21,belt:.92,roof:1.47,seat:.52}},
  // High-roofed delivery van without rear windows.
  parcelVan: {family:'street',size:[2.34,2.36,5.486],state:{roll:0,turn:.5},
    measures:{radius:.34,tread:.21,track:.86,axles:[-1.62,1.68],half:1.0,ends:[-2.75,2.70],sill:.26,belt:1.18,roof:2.36,seat:.95}},
  // Low-floor town bus with three doors on the -X side, for traffic on the right.
  townBus: {family:'street',size:[2.86,3.045,12.046],state:{roll:0,turn:.5},
    measures:{radius:.48,tread:.28,track:1.08,axles:[-2.75,3.15],half:1.275,ends:[-6,6],sill:.29,belt:1.02,roof:2.95,seat:.80}},
}
export function pose(plan,state,{rigs,anchor,contact,surface,box,spaces,result}) {
  const m=plan.measures,R=m.radius,spin=state.roll*2*Math.PI,[z0,z1]=m.ends,car=plan.kind==='cityCar',bus=plan.kind==='townBus'
  if (!Object.hasOwn(specs,plan.kind)) throw new RangeError('traffic: unknown kind '+plan.kind)
  rigs.rear=hinge(X,spin,O,[0,R,m.axles[0]])
  for (const s of signs) {
    // The front wheels roll about an axle that turns with the steering.
    const a=(state.turn-.5)*.9,yaw=v=>[v[0]*Math.cos(a)+v[2]*Math.sin(a),v[1],v[2]*Math.cos(a)-v[0]*Math.sin(a)],f=hinge(X,spin,O,O)
    rigs['front.'+s]={x:yaw(f.x),y:yaw(f.y),z:yaw(f.z),origin:[s*m.track,R,m.axles[1]]}
    for (const [i,z] of m.axles.entries()) {
      contact('wheel.'+i+'.'+s,[s*m.track,0,z],'fixed',m.tread/2)
      box('wheel.'+i+'.'+s,[s*m.track,R,z],[m.tread+.02,2*R,2*R])
    }
    anchor('headlamp.'+s,'mount',[s*m.half*.72,car?.66:bus?.62:.86,z1-.06],'fixed',Z,Y)
  }
  // Seat of the driver, left of the middle.
  anchor('driver','seat',[m.half*.45,m.seat,bus?4.75:car?.02:.86],'fixed',Z,Y)
  surface('roof',[0,m.roof,bus?0:car?-.6:-.9],[m.half*1.3,(z1-z0)*(car?.3:.55)])
  box('body',[0,(m.sill+m.roof)/2,(z0+z1)/2],[2*m.half,m.roof-m.sill,z1-z0])
  if (bus) for (const [i,z] of [4.75,.55,-4.35].entries()) box('door.'+i,[-m.half-.45,1,z],[.9,2,1.2],'fixed',spaces)
  box('travel',[0,m.roof/2,z1+1],[2*m.half,m.roof,2],'fixed',spaces)
  result.travel=spin*R
}
