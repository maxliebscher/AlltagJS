import { X, Y, Z, O, hinge } from '../math.js'

// Village workshop furniture, from smith to weaver. +Z faces the worker.
const signs=[-1,1]

export const specs = {
  // Forged anvil spiked to an oak block. Horn towards +X.
  anvilBlock: {family:'garden',size:[.686,.80,.51],
    measures:{block:[.235,.53],face:.80,faceX:[-.22,.16],faceWidth:.105,horn:.43,hardy:[-.17,.80,0]}},
  // Raised field-stone hearth with a charcoal bed. The tuyere enters at -X.
  forgeHearth: {family:'garden',size:[1.204,.864,.82],measures:{top:.74,rim:.86,pit:[.27,.20],bed:.79,tuyere:[-.58,.80,0]}},
  // Hand bellows. open 0 is squeezed, 1 is drawn full.
  handBellows: {family:'garden',size:[.70,.22,.27],state:{open:.6},
    measures:{hinge:[.13,.052,0],board:[.30,.13],thick:.018,reach:.36,closed:.06,travel:.44,nozzle:.36,capacity:6}},
  // Upright loom. Clay rings keep the warp taut.
  weightedLoom: {family:'garden',size:[1.52,1.91,.584],measures:{width:1.2,beamY:1.86,rodY:1.02,shedY:.72,lean:.24,cloth:.55}},
  // Pole frame on two props with a hide laced in.
  hideFrame: {family:'garden',size:[1.34,1.604,.69],measures:{width:1.24,height:1.6,lean:.34,hide:[.42,.52]}},
  choppingBlock: {family:'garden',size:[.52,.44,.534],measures:{radius:.235,top:.44}},
  // Domed clay oven on a stone ring. The mouth opens towards +Z.
  clayOven: {family:'garden',size:[1.19,1.006,1.275],measures:{base:.30,radius:.55,height:.70,mouth:[.34,.30],mouthZ:.65,sole:.31}},
}
const round=(contact,r)=>{for (let i=0;i<4;i++) contact('foot.'+i,[r*Math.cos(i*Math.PI/2),0,r*Math.sin(i*Math.PI/2)],'fixed',.03)}
const poses = {
  anvilBlock(m,s,{anchor,contact,surface,box,access}) {
    round(contact,m.block[0]-.03)
    const x=(m.faceX[0]+m.faceX[1])/2,w=m.faceX[1]-m.faceX[0]
    anchor('face','support',[x,m.face,0],'fixed',Z,Y)
    anchor('horn','edge',[m.horn,m.face-.03,0],'fixed',X,Y)
    anchor('hardy','mount',m.hardy,'fixed',Y,Z)
    surface('face',[x,m.face,0],[w,m.faceWidth])
    box('block',[0,m.block[1]/2,0],[2*m.block[0],m.block[1],2*m.block[0]])
    box('anvil',[.08,(m.block[1]+m.face)/2,0],[.70,m.face-m.block[1],.22])
    access(.7,1)
  },
  forgeHearth(m,s,{anchor,four,surface,box,access,spaces}) {
    four(.48,.30)
    anchor('fire','cargo',[0,m.bed,0],'fixed',Y,Z)
    anchor('tuyere','mount',m.tuyere,'fixed',[-1,0,0],Y)
    surface('ledge',[.43,m.rim-.01,0],[.18,.6])
    box('hearth',[0,m.rim/2,0],[1.18,m.rim,.82])
    box('flame',[0,m.rim+.45,0],[.7,.9,.6],'fixed',spaces)
    access(.8,1.2)
  },
  handBellows(m,s,{rigs,anchor,contact,box,access,result}) {
    const angle=-(m.closed+s.open*m.travel)
    rigs.top=hinge(Z,angle,O,m.hinge)
    rigs.leather=rigs.fixed
    contact('board.rear',[-.32,0,0],'fixed',.02)
    for (const z of signs) contact('board.'+z,[-.1,0,z*.08],'fixed',.02)
    anchor('nozzle','outlet',[m.nozzle,.026,0],'fixed',X,Y)
    anchor('lower','hand',[-.32,.012,0],'fixed',Z,Y)
    anchor('upper','hand',[-.42,.014,0],'top',Z,Y)
    box('bellows',[-.02,.13,0],[.70,.26,.27])
    access(.5,.7)
    result.litres=m.capacity*s.open
    result.openAngle=-angle
  },
  weightedLoom(m,s,{anchor,contact,box,access}) {
    for (const x of signs) {
      contact('post.'+x,[x*(m.width/2+.06),0,.24],'fixed',.03)
      contact('prop.'+x,[x*(m.width/2+.06),0,-.26],'fixed',.03)
      box('post.'+x,[x*(m.width/2+.06),.95,0],[.10,1.9,.55])
    }
    anchor('beam','mount',[0,m.beamY,-.01],'fixed',X,Y)
    anchor('heddle','hand',[0,m.rodY,.16],'fixed',X,Y)
    anchor('work','support',[0,1.4,.09],'fixed',Z,Y)
    box('warp',[0,1,.1],[m.width,1.8,.2])
    access(.7,1.4)
  },
  hideFrame(m,s,{anchor,contact,box,access}) {
    for (const x of signs) {
      contact('frame.'+x,[x*(m.width/2-.03),0,.30],'fixed',.03)
      contact('prop.'+x,[x*(m.width/2-.03),0,-.34],'fixed',.03)
      anchor('side.'+x,'hand',[x*(m.width/2-.03),.9,.10],'fixed',Y,Z)
    }
    anchor('hide','support',[0,.86,.11],'fixed',Z,Y)
    box('frame',[0,.8,.13],[1.36,1.6,.42])
    access(.7,1.3)
  },
  choppingBlock(m,s,{anchor,contact,surface,box,access,spaces}) {
    round(contact,m.radius-.03)
    anchor('top','support',[0,m.top,0],'fixed',Z,Y)
    surface('top',[0,m.top,0],[.30,.30])
    box('block',[0,m.top/2,0],[2*m.radius,m.top,2*m.radius])
    box('swing',[0,1.2,.2],[1,1.5,1.4],'fixed',spaces)
    access(.8,.8)
  },
  clayOven(m,s,{anchor,contact,surface,box,access}) {
    round(contact,.5)
    anchor('mouth','fill',[0,m.sole+.12,m.mouthZ],'fixed',Z,Y)
    anchor('vent','outlet',[0,m.base+m.height,-.05],'fixed',Y,Z)
    surface('sill',[0,m.sole,m.mouthZ-.05],[.3,.08])
    box('base',[0,m.base/2,0],[1.18,m.base,1.18])
    box('dome',[0,m.base+m.height/2,0],[1.08,m.height,1.08])
    access(.9,1)
  },
}
export function pose(plan,state,api) {
  const describe=Object.hasOwn(poses,plan.kind)&&poses[plan.kind]
  if (!describe) throw new RangeError('Unknown craft object '+plan.kind)
  describe(plan.measures,state,api)
  return api.result
}
