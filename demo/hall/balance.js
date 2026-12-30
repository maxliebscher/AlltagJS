import { Vector3 } from 'three'

const clamp=x=>Math.min(1,Math.max(0,x))
const sides=['left','right']

// One loose apple per pan. Both use the moving cargo anchors, including
// the small sideways motion of the hangers as the beam settles.
export function balance({model,group,fruit}) {
  const pans={left:null,right:null}
  const angle=group.rotation.y
  let velocity=0,transfer=null
  function spot(side,apple) {
    const {position}=model.anchors.find(a=>a.id==='pan.'+side)
    const p=new Vector3(...position)
    // The cargo datum is 6 mm up, the dish floor is 2.5 mm up.
    p.y-=.0035+(apple?.bottom??0)
    return p.applyMatrix4(group.matrixWorld)
  }
  function carry(apple,side,u) {
    const end=spot(side,apple)
    const position=apple.group.position
    position.lerpVectors(apple.home,end,u)
    // Lift above the rim before entering through the front gap in the chains.
    const arc=4*u*(1-u)
    position.y+=arc*.139
    position.x+=arc*.07*Math.sin(angle-.55)
    position.z+=arc*.07*Math.cos(angle-.55)
  }
  function settle(side,apple,from,to) {
    transfer={side,apple,from,to,u:from,elapsed:0}
  }
  function tap(side) {
    if (transfer||!sides.includes(side)) return false
    const apple=pans[side]
    if (apple) {
      pans[side]=null
      settle(side,apple,1,0)
    } else {
      const candidates=fruit.filter(f=>!Object.values(pans).includes(f))
      const pick=candidates.sort((a,b)=>(a.home.x-b.home.x)*(side==='left'?1:-1))[0]
      settle(side,pick,0,1)
    }
    return true
  }
  function drag(i,side,progress) {
    const apple=fruit[i]
    if (!apple||!sides.includes(side)||pans[side]||Object.values(pans).includes(apple)) return false
    if (transfer&&(!transfer.held||transfer.apple!==apple)) return false
    transfer={apple,side,u:clamp(progress),held:true}
    carry(apple,side,transfer.u)
    return true
  }
  function release(cancel=false) {
    if (!transfer?.held) return
    const {apple,side,u}=transfer
    settle(side,apple,u,!cancel&&u>.55?1:0)
  }
  function tick(dt) {
    if (transfer&&!transfer.held) {
      const f=transfer
      f.elapsed+=dt
      const t=clamp(f.elapsed/(.18+.36*Math.abs(f.from-f.to)))
      f.u=f.from+(f.to-f.from)*t*t*(3-2*t)
      if (t===1) {
        if (f.to) pans[f.side]=f.apple
        else f.apple.group.position.copy(f.apple.home)
        transfer=null
      }
    }
    const target=.5+.3*(Number(!!pans.right)-Number(!!pans.left))
    let tilt=model.state.tilt
    const steps=Math.ceil(dt*120)
    for (let k=0;k<steps;k++) {
      velocity+=((target-tilt)*121-9.6*velocity)*dt/steps
      tilt+=velocity*dt/steps
    }
    const moving=Math.abs(target-tilt)>.00008||Math.abs(velocity)>.0006
    if (!moving) {tilt=target;velocity=0}
    model.setState({tilt:clamp(tilt)})
    for (const side of sides) if (pans[side]) pans[side].group.position.copy(spot(side,pans[side]))
    if (transfer) carry(transfer.apple,transfer.side,transfer.u)
    return moving||!!transfer&&!transfer.held
  }
  return {pans,spot,tap,drag,release,tick}
}
