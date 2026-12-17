import { placeSet } from '../src/placement.js'
import { X,hinge,inverseDir,sample } from '../src/math.js'

export const toolPegs=[[-.62,1.41,-1.37],[-.17,1.74,-1.37]]
export const tap=[.76,.86,-1.24]
export const grades=angle=>-Math.tan(angle*Math.PI/180)
export function yardPlan({seed=1981,slope=4,stage='work'}={}) {
  const heightAt=(x,z)=>grades(slope)*z
  const p=stage==='break'?1:stage==='tidy'?2:0
  const site={id:'hanghof',heightAt,bounds:[-4,-1.61,4.8,4.5],
    sockets:[{id:'tap',role:'water',position:[tap[0],tap[1]-.092+heightAt(tap[0],-1.55),tap[2]]},
      ...toolPegs.map(([x,y,z],i)=>({id:'peg.'+i,role:'hook',position:[x,y+heightAt(x,-1.55),z],direction:[0,0,1]}))],
    paths:[[-3.72,-1.52,-2.61,4.2]],doors:[{hinge:[-3.66,-1.55],radius:1.04}]}
  const angle=id=>(sample(seed,id)-.5)*.09
  const item=(id,kind,options,sites)=>{
    const [x,z,yaw]=sites[p]
    return {id,kind,options,candidates:[{at:[x,z],yaw:yaw+angle(id)}]}
  }
  const items=[
    item('cart','wheelbarrow',{finish:'pine',wear:.81,repaired:false,state:{load:[0,.95,0][p]}},
      [[-.61,.24,-1.97],[-1.31,.26,-2.39],[-1.68,-.52,-1.76]]),
    item('water','wateringCan',{state:{fill:[.5,.32,.12][p]}},
      [[1.13,-.104,-.43],[.57,-.62,-.51],[.65,-1.01,-.12]]),
    item('seat','foldingChair',{finish:'pine',state:{fold:[0,0,1][p]}},
      [[2.12,-.77,-.23],[1.77,.57,-.72],[1.77,-1.07,-.12]]),
    item('returns','crate',{state:{bottles:[11,8,15][p]}},
      [[-2.13,-.74,.19],[2.28,-.85,.23],[2.66,-.81,.1]]),
    ...['spade','rake'].map((kind,i)=>({id:kind,kind,candidates:[{socket:'peg.'+i}],options:{finish:'oxblood'}}))
  ]
  return placeSet(site,{items,seed})
}
// The tap stays plumb while the paving carries the rest of the line.
export function hoseRoute({stage,slope}) {
  if (stage==='tidy') return Array.from({length:44},(_,i)=>{
    const a=i*.295,r=.136+.00194*i
    return [2.614+r*Math.cos(a),i===0||i===43?.017:.012,-.2+r*Math.sin(a)]
  })
  const frame=hinge(X,slope*Math.PI/180)
  const top=inverseDir(frame,[tap[0],tap[1]-.092-1.55*grades(slope),tap[2]])
  const path=[top,[top[0],top[1]-.12,top[2]],[.77,.16,-1.06]]
  return path.concat(stage==='break'?[
    [.76,.014,-.952],[1.08,.012,-.83],[1.245,.012,-.573],
    [1.1,.012,-.37],[.79,.012,-.257],[.54,.012,-.302],[.337,.019,-.45]
  ]:[
    [.77,.018,-.94],[.699,.012,-.69],[.566,.012,-.38],[.53,.012,-.14],[.686,.012,.123],[.96,.012,.259],
    [1.32,.012,.4],[1.44,.012,.61],[1.304,.012,.89],[.997,.012,.954],[.815,.017,.842]
  ])
}
