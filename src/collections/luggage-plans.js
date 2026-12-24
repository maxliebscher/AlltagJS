import { X, Y, Z, O, hinge } from '../math.js'

// Hand luggage about 1900 to 1914. Pieces stand or lie on the ground and face +Z.
const signs=[-1,1]
export const specs = {
  // Lies on its broad side. lid opens it on the rear hinges.
  suitcase: {family:'street',size:[0.614,0.2,0.426],state:{lid:0},measures:{half:[.305,.195],split:.142,top:.196,swing:1.86,grip:.219}},
  // Hide bag on a brass frame. handle 0 lets the grip lie on the flank.
  gladstoneBag: {family:'street',size:[0.461,0.349,0.244],state:{handle:1},measures:{ridge:.262,pivot:.262,rise:.078,frame:.178}},
  // Pasteboard box. lid lifts it clear and tips it.
  hatBox: {family:'street',size:[0.359,0.258,0.359],state:{lid:0},measures:{radius:.176,height:.236,rim:.066,lift:.16}},
  steamerRug: {family:'street',size:[0.587,0.216,0.174],measures:{radius:.081,straps:[-.155,.155],grip:.205}},
  clothBundle: {family:'street',size:[0.37,0.3,0.372],measures:{knot:.255}},
  // Rolled umbrella and stick, laid down along X with the crook at -X.
  rolledUmbrella: {family:'street',size:[0.921,0.051,0.136],measures:{shaft:.0055,axis:.026,tip:.455}},
  walkingStick: {family:'street',size:[0.91,0.037,0.034],measures:{radius:.0105,knob:.017,tip:.455}},
}
const poses = {
  suitcase(m,s,{rigs,anchor,contact,surface,box,access,result}) {
    const a=-s.lid*m.swing,[x,z]=m.half
    rigs.lid=hinge(X,a,O,[0,m.split,-z])
    for (const i of signs) for (const j of signs) contact('foot.'+i+'.'+j,[i*(x-.03),0,j*(z-.03)],'fixed',.02)
    anchor('grip','hand',[0,.078,m.grip],'fixed',X,Z)
    anchor('lid','hand',[0,.028,2*z],'lid',Z,Y)
    anchor('load','cargo',[0,.09,0],'fixed',Y,Z)
    if (!s.lid) surface('top',[0,m.top,0],[2*x-.06,2*z-.06])
    box('case',[0,m.split/2,0],[2*x,m.split,2*z])
    box('lid',[0,.027,z],[2*x,.054,2*z],'lid')
    access(.6,.8)
    result.lidAngle=-a
  },
  gladstoneBag(m,s,{rigs,anchor,contact,box,access}) {
    rigs.handle=hinge(X,(1-s.handle)*1.75,O,[0,m.pivot,.012])
    for (const i of signs) for (const j of signs) contact('foot.'+i+'.'+j,[i*.18,0,j*.085],'fixed',.008)
    anchor('grip','hand',[0,m.rise,0],'handle',X,Y)
    anchor('mouth','fill',[0,m.ridge,0],'fixed',Y,Z)
    box('bag',[0,.13,0],[.46,.26,.25])
    access(.6,.7)
  },
  hatBox(m,s,{rigs,anchor,contact,surface,box,access}) {
    const t=s.lid,tip=.5*Math.max(0,t-.4)/.6
    rigs.lid=hinge(X,-tip,O,[0,m.height+m.lift*t,-.05*t])
    for (const i of signs) {contact('x.'+i,[i*.155,0,0],'fixed',.02);contact('z.'+i,[0,0,i*.155],'fixed',.02)}
    anchor('grip','hand',[0,.012,0],'lid',X,Y)
    anchor('load','cargo',[0,.012,0],'fixed',Y,Z)
    if (!t) surface('top',[0,m.height+.006,0],[.20,.20])
    box('box',[0,.12,0],[.36,.24,.36])
    access(.5,.5)
  },
  steamerRug(m,s,{anchor,contact,box,access}) {
    for (const x of [-.24,...m.straps,.24]) contact('lie.'+x,[x,0,0],'fixed',.02)
    anchor('grip','hand',[0,m.grip,0],'fixed',X,Y)
    box('roll',[0,m.radius,0],[.60,2*m.radius,2*m.radius])
    access(.5,.7)
  },
  clothBundle(m,s,{anchor,contact,box,access}) {
    for (const i of signs) {contact('x.'+i,[i*.12,0,0],'fixed',.03);contact('z.'+i,[0,0,i*.11],'fixed',.03)}
    anchor('knot','hand',[0,m.knot,0],'fixed',Y,Z)
    box('bundle',[0,.125,0],[.38,.25,.35])
    access(.5,.6)
  },
  rolledUmbrella(m,s,{anchor,contact,box,access}) {
    contact('tip',[m.tip-.01,0,0],'fixed',.005)
    contact('cover',[-.14,0,0],'fixed',.02)
    contact('crook',[-.405,0,.1],'fixed',.01)
    anchor('grip','hand',[-.40,m.axis,.0],'fixed',X,Y)
    anchor('crook','mount',[-.452,.016,.06],'fixed',X,Y)
    anchor('tip','edge',[m.tip,m.axis*.5,0],'fixed',X,Y)
    box('umbrella',[0,.026,.03],[.92,.052,.12])
    access(.5,.9)
  },
  walkingStick(m,s,{anchor,contact,box,access}) {
    contact('tip',[m.tip-.01,0,0],'fixed',.005)
    contact('knob',[-m.tip+m.knob,0,0],'fixed',.006)
    anchor('grip','hand',[-.41,m.knob,0],'fixed',X,Y)
    anchor('tip','edge',[m.tip,m.radius,0],'fixed',X,Y)
    box('stick',[0,m.knob,0],[.91,.034,.034])
    access(.4,.9)
  },
}
export function pose(plan,state,api) {
  const describe=Object.hasOwn(poses,plan.kind)&&poses[plan.kind]
  if (!describe) throw new RangeError('Unknown luggage object '+plan.kind)
  describe(plan.measures,state,api)
  return api.result
}
