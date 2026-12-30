import { BufferAttribute } from 'three'
import { fixtures } from './plan.js'

// The bake and the browser derive the same charts from the hall's dimensions.
// UV0 stays in metres for grain and brick. One chart per face, two texels
// between charts, and samples at texel centres avoid light leaking at seams.
export const dimensions={floor:[864,1080],shell:[1152,1152]}
export const probeSites={
  pocketWatch:[-.656,1.093,1.33],gearPair:[-1.10,1.295,9.98],
  typewriter:[-1.64,1.226,10.32],balanceScale:[1.32,1.22,10.12],
  table:[-1.668,1.175,10.206]
}
export const propWidth=1024
export const probeTile=12
export const parts=['floor','shell','props','probes']

function pack(charts,density) {
  const [width,height]=dimensions.shell
  for (const c of charts) {
    c.w=Math.max(2,Math.ceil(c.u*density))
    c.h=Math.max(2,Math.ceil(c.v*density))
  }
  charts.sort((a,b)=>b.h-a.h||b.w-a.w||a.order-b.order)
  let x=1,y=1,next=1
  for (const c of charts) {
    if (c.w+2>width) return false
    if (x+c.w>=width) {y=next;x=1}
    if (y+c.h>=height) return false
    c.x=x;c.y=y
    x+=c.w+2
    next=Math.max(next,y+c.h+2)
  }
  return true
}

export function layout() {
  const charts=[],faces=[]
  for (const [i,[name,x,y,z,w,h,d]] of fixtures.entries()) {
    if (name==='boards'||name==='pane') continue
    const weight=y>10||z< -17||x>11?.58:z>0&&Math.abs(x)<4&&y<2?3.6:1
    faces[i]=[]
    for (const [u,v] of [[d,h],[d,h],[w,d],[w,d],[w,h],[w,h]]) {
      const c={u:u*weight,v:v*weight,order:charts.length}
      faces[i].push(c)
      charts.push(c)
    }
  }
  for (let density=14;density>=3;density-=.25) if (pack(charts,density)) return faces
  throw Error('Hall lightmap does not fit')
}

export function chartUV(g,i,faces) {
  const kind=fixtures[i][0]
  if (kind==='pane') return
  const uv=g.attributes.uv
  const attr=new BufferAttribute(new Float32Array(2*uv.count),2)
  const [w,h]=dimensions[kind==='boards'?'floor':'shell']
  for (let k=0;k<uv.count;k++) {
    // BoxGeometry and RoundedBoxGeometry both use +X -X +Y -Y +Z -Z.
    const side=Math.floor(k*6/uv.count)
    if (kind==='boards') {
      if (side===2) attr.setXY(k,(.5+(w-1)*uv.getX(k))/w,(.5+(h-1)*uv.getY(k))/h)
    } else {
      const c=faces[i][side]
      attr.setXY(k,(c.x+.5+(c.w-1)*uv.getX(k))/w,(c.y+.5+(c.h-1)*uv.getY(k))/h)
    }
  }
  g.setAttribute('bounceUv',attr)
}
