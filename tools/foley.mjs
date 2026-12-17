import { moveBarrow } from '../demo/direction.js'

// Original stereo effects, synthesized at 48 kHz. There are no samples,
// external assets or real-time audio APIs in the render.
export function soundtrack(seconds,rate=48000) {
  const size=Math.round(seconds*rate)
  const l=new Float32Array(size),r=new Float32Array(size)
  let seed=1981
  const noise=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/2147483648-1}
  const angle=Math.PI*2
  function note(start,duration,pan,fn){
    const from=Math.round(start*rate),end=Math.min(size,Math.ceil((start+duration)*rate))
    const left=Math.sqrt(.5-pan*.5),right=Math.sqrt(.5+pan*.5)
    for(let i=from;i<end;i++) {
      const t=(i-from)/rate
      const v=fn(t,t/duration,i/rate)
      l[i]+=v*left
      r[i]+=v*right
    }
  }
  function impact(at,pan,volume,frequencies) {
    const soft=frequencies[0]<100
    let thump=0
    note(at,.62,pan,t=>{
      thump+=(noise()-thump)*(soft?.082:.20)
      let v=thump*1.12*Math.exp(-t*(soft?39:56))+noise()*(soft?.031:.141)*Math.exp(-t*194)
      for (const [j,f] of frequencies.entries()) {
        const damp=f<180?48:f<400?28:19
        const wave=angle*f*t
        v+=(Math.sin(wave)+.356*Math.sin(wave*1.097+.681)+.208*Math.sin(wave*.934+2.14))*
          Math.exp(-t*(damp+j*3.1))*.24/(1+j*.63)
      }
      return v*volume*Math.min(1,t*(soft?178:1250))
    })
  }
  function grit(at,pan,gain,span){
    let high=0,low=0
    note(at,span,pan,(t,f)=>{
      high+=(noise()-high)*.6
      low+=(high-low)*.11
      return (high-low)*gain*(.6+.4*Math.sin(47*t)**2)*Math.sin(f*Math.PI)**.76
    })
    for(let k=0;k<34;k++) {
      const freq=1050+1100*noise()
      note(at+span*(.5+.5*noise()),.021,pan,t=>gain*.41*Math.exp(-335*t)*Math.sin(t*angle*freq))
    }
  }
  // Low air and high leaf noise decorrelate over the two channels.
  for(const pan of [-.78,.78]){
    let wind=0,low=0,high=0
    note(0,seconds,pan,t=>{
      wind+=(noise()-wind)*.014
      low+=(wind-low)*.024
      high+=(noise()-high)*.37
      return ((wind-low)*.268+high*.013)*(.75+.19*Math.sin(1.7*t+pan)+.08*Math.sin(9*t))
    })
  }
  for(const [at,p] of [[.031,-.63],[3.61,.71],[7.648,-.58]]){
    for(let k=0;k<3;k++){
      const len=.084+.041*noise(),freq=2280+575*noise()
      let phase=0
      note(at+k*.149,len,p,(t,f)=>{
        phase+=(freq+760*Math.sin(f*3.1+k*.56)+125*Math.sin(129*t))*angle/rate
        return .018*(Math.sin(phase)+.215*Math.sin(phase*2))*Math.sin(f*Math.PI)**2
      })
    }
  }
  for(const [at,p] of [[.726,.64],[5.92,.76],[8.51,.64]]) {
    // Residual drops strike hard paving, well behind the action.
    note(at,.058,p,t=>(.021*noise()+.011*Math.sin(angle*(1521*t+18960*t*t)))*Math.exp(-116*t))
  }
  grit(.108,.27,.085,.179)
  impact(.244,.2,.52,[257,738,1103,2238,2921])
  impact(.289,.17,.22,[517,829,1620])
  let oscillator=0
  note(.308,.816,.15,(t,f)=>{
    oscillator+=angle*(411+163*f+11*Math.sin(48*t))/rate
    return .014*(Math.sin(oscillator)+.33*Math.sin(2.07*oscillator)+.76*noise())*
      Math.sin(Math.PI*f)**2*(.68+.19*Math.sin(98*t)+.13*noise())
  })
  // Tread hiss follows velocity. Crossings of the paver joints generate
  // separate tyre impacts and delayed, lighter ringing of the tray.
  let low=0,mid=0
  note(1.42,4.399,-.23,(t,f)=>{
    low+=(noise()-low)*.022;mid+=(noise()-mid)*.185
    const speed=f*(1-f)*4
    const path=moveBarrow(1.42+t,'work')
    const tread=Math.sin(path.distance/.19*52)
    return (low*.31+mid*.039+noise()*.0045)*speed*(.82+.17*tread)
  })
  let last
  for(let i=0;i<600;i++){
    const t=1.42+4.399*i/600
    const {distance}=moveBarrow(t,'work')
    const joint=Math.floor((distance*.926+.107)/.27)
    if (last!==undefined&&last!==joint) {
      impact(t,-.28,.315,[73,112,376])
      impact(t+.028,.08,.134,[376,690,1460,1990])
      grit(t-.017,-.26,.092,.146)
    }
    last=joint
  }
  for(const [at,volume] of [[1.27,.41],[2.655,.32],[4.15,.42],[5.41,.331],[6.275,.245]]){
    const d=.087+.012*noise()
    grit(at-.019,.54,.044,.123)
    impact(at,.55,volume*.66,[61,119,166])
    impact(at+d,.5,volume*.36,[88,164,335])
    grit(at+d,.48,.052,.109)
  }
  grit(7.122,.25,.078,.152)
  impact(7.164,.11,.773,[137,251,584,1223,2516])
  impact(7.19,-.178,.515,[139,457,719,1557,2413])
  impact(7.254,-.19,.151,[427,935,1391,1846])
  impact(7.371,.17,.12,[788,1421,1803])
  // Early reflections off the gate and the rendered wall.
  for (const [delay,gain] of [[.014,.14],[.028,.105],[.051,.078],[.075,.061],[.116,.034]]) {
    const d=Math.round(delay*rate)
    for(let i=size-1;i>=d;i--) {l[i]+=r[i-d]*gain;r[i]+=l[i-d]*gain}
  }
  let peak=0
  for(let i=0;i<size;i++)peak=Math.max(peak,Math.abs(l[i]),Math.abs(r[i]))
  const pcm=Buffer.alloc(size*4)
  for(let i=0;i<size;i++) {
    const env=Math.min(1,i/(.06*rate),(size-i)/(.54*rate))
    const quantize=v=>Math.round(28600*Math.tanh(v*2.15/peak)*env)
    pcm.writeInt16LE(quantize(l[i]),i*4)
    pcm.writeInt16LE(quantize(r[i]),i*4+2)
  }
  return pcm
}
