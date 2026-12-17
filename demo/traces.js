import * as T from 'three'
import { sample } from '../src/math.js'
import { builder,compile } from './surfaces.js'

// One short run of tread, projected in the wheel's own XZ frame. The host
// changes just the strip length when the barrow moves.
export function tyrePrint(parent,seed) {
  const c=document.createElement('canvas')
  c.width=128;c.height=768
  const g=c.getContext('2d')
  for (let j=0;j<93;j++) {
    const y=j*8+2
    for (const s of [-1,1]) {
      g.fillStyle='rgba(55,36,19,'+(.18+.43*sample(j,seed,s))+')'
      g.beginPath();g.moveTo(64+s*5,y);g.lineTo(64+s*37,y+4);g.lineTo(64+s*30,y+8);g.lineTo(64+s*4,y+3);g.fill()
    }
  }
  g.globalCompositeOperation='destination-out'
  for (let i=0;i<1700;i++) g.fillRect(15+sample(seed,i)*98,sample(i,7)*768,3+sample(i,4)*10,4)
  const map=new T.CanvasTexture(c)
  map.colorSpace=T.SRGBColorSpace
  map.wrapT=T.RepeatWrapping
  const material=new T.MeshBasicMaterial({map,transparent:true,opacity:.81,depthWrite:false})
  const plane=new T.Mesh(new T.PlaneGeometry(.135,1).rotateX(-Math.PI/2),material)
  plane.name='wheelprint'
  plane.renderOrder=2
  parent.add(plane)
  function draw(from,to) {
    const d=Math.abs(to-from)
    plane.visible=d>.002
    plane.scale.z=d
    plane.position.set(0,.0013,(from+to)/2)
    map.repeat.y=d/.92
  }
  draw(0,0)
  return {draw,dispose(){plane.removeFromParent();plane.geometry.dispose();material.dispose();map.dispose()}}
}

export function grit(deck,bank,patterns,seed) {
  const b=builder(seed,'far')
  // Dry twigs, flat fragments of leaves and grit collect along the wall,
  // thinning rapidly on the actual walking surface.
  for (let i=0;i<160;i++) {
    const r=k=>sample(seed,i,k,'grit')
    const x=r(1)*7-3.5,z=-1.342+Math.pow(r(2),3.7)*3.94
    const a=6.28*r(3)
    if (i%6===0) {
      const len=.02+r(4)*.068
      b.rod('stem.'+i,'wood',[x,.003,z],[x+len*Math.cos(a),.002,z+len*Math.sin(a)],.0019,
        {color:0x7b5833,n:4,end:.0009})
    } else {
      const l=.007+r(4)*.024
      b.ball('chip.'+i,'clay',[x,.001,z],[l,.0015+.002*r(5),l*(r(7)*.51+.27)],
        {color:[0x65512c,0x49391f,0x9d7033,0x6a692d,0xab863e][i%5],n:5,rot:[0,a,0]})
    }
  }
  const cover=compile(b,bank,patterns,deck)
  cover.name='leaf litter'
}
