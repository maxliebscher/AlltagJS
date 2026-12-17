import * as T from 'three'
import { sample,add,mul,sub } from '../src/math.js'
import { builder,compile } from './surfaces.js'

const tau=Math.PI*2
const vinePalette=[0x47601f,0x697f2f,0x586b20,0x8e9b38,0x587126,0x6a872e,0x44571f]
function leafTexture() {
  const size=256,c=document.createElement('canvas')
  c.width=c.height=size
  const g=c.getContext('2d')
  g.translate(128,177)
  const shape=new Path2D()
  shape.moveTo(0,0)
  for (const s of [1,-1]) {
    const points=[[0,0],[12,21],[26,33],[33,29],[52,41],[50,32],[77,27],[90,30],[87,20],[72,4],[101,-7],[94,-12],[115,-32],[103,-36],[119,-58],[111,-58],[113,-82],[96,-78],[95,-89],[76,-80],[60,-85],[47,-68],[48,-104],[40,-98],[35,-130],[25,-126],[20,-143],[13,-139],[0,-169]]
    if (s<0) points.reverse()
    for (const [x,y] of points) shape.lineTo(s*x,y)
  }
  shape.closePath()
  const wash=g.createLinearGradient(-94,20,73,-134)
  wash.addColorStop(0,'#93998a');wash.addColorStop(.4,'#dedeca');wash.addColorStop(1,'#fff8df')
  g.fillStyle=wash;g.fill(shape)
  g.clip(shape)
  for (let i=0;i<3200;i++) {
    g.fillStyle=i%2?'#574b2030':'#ede7bd2b'
    g.fillRect(sample(i)*256-128,sample(i,1)*256-178,1+sample(i,2)*4,1+sample(i,3)*4)
  }
  g.strokeStyle='#ffffe596'
  for (const [x,y] of [[0,-168],[-112,-82],[112,-82],[-83,28],[83,28]]) {
    g.beginPath();g.moveTo(0,0);g.lineTo(x,y);g.lineWidth=2;g.stroke()
    for (let j=1;j<=6;j++) for (const s of [-1,1]) {
      const t=j/8
      g.beginPath();g.moveTo(x*t,y*t)
      g.lineTo(x*(t+.14)+y*s*.18,y*(t+.14)-x*s*.18)
      g.lineWidth=.85;g.stroke()
    }
  }
  const map=new T.CanvasTexture(c)
  map.colorSpace=T.SRGBColorSpace
  map.anisotropy=4
  return map
}
function hangLeaves(group,leaves) {
  const g=new T.PlaneGeometry(1,1,3,4)
  g.translate(0,.19,0)
  const p=g.attributes.position
  for (let i=0;i<p.count;i++) p.setZ(i,-.31*p.getY(i)**2+.15*Math.abs(p.getX(i)))
  g.computeVertexNormals()
  const material=new T.MeshStandardMaterial({map:leafTexture(),alphaTest:.49,side:T.DoubleSide,roughness:.82})
  material.userData={local:true,ownMap:true}
  const inst=new T.InstancedMesh(g,material,leaves.length)
  const o=new T.Object3D()
  for (const [i,{at,rot,size,color}] of leaves.entries()) {
    o.position.set(...at)
    o.rotation.set(...rot)
    o.scale.setScalar(size)
    o.updateMatrix()
    inst.setMatrixAt(i,o.matrix)
    inst.setColorAt(i,new T.Color(color))
  }
  inst.castShadow=inst.receiveShadow=true
  group.add(inst)
}
export function courtyardVine(parent,bank,patterns,seed) {
  const b=builder(seed),leaves=[]
  const random=(...k)=>sample(seed,'vine',...k)
  const left=[[-1.171,-.055,-1.23],[-1.226,.46,-1.25],[-1.17,.73,-1.26],[-1.21,1.1,-1.18],[-1.136,1.59,-1.19],[-1.063,1.87,-1.21],[-.84,2.1,-1.11]]
  b.tube('vine.trunk','wood',left,.041,{steps:38,color:0x4c3824})
  for (let j=0;j<3;j++) b.tube('vine.twist.'+j,'wood',left.map(([x,y,z],i)=>
    [x+.035*Math.cos(i*1.3+j*2.1),y,z+.035*Math.sin(i*1.3+j*2.1)]),.012,{color:0x634226,steps:38})
  function shoot(a,end,count,r,k,level) {
    const points=[]
    for (let i=0;i<=count;i++) {
      const t=i/count
      let p=add(a,mul(sub(end,a),t))
      const weight=Math.sin(t*Math.PI)
      p=add(p,[.05*weight*Math.sin(i*2),weight*(.11*Math.sin(i*.68)+.12),.065*weight*Math.cos(i*.83)])
      points.push(p)
    }
    b.tube('shoot.'+k,'wood',points,r,{color:level?0x75502a:0x657032,steps:count*2,sides:5})
    for (let i=1;i<=count;i++) {
      const base=points[i],v=(j)=>random(k,i,j)
      if (level) {
        if (v(7)>.615&&base[1]>1.77) {
          const stalk=add(base,[.02,-.102,.021])
          b.rod('grape.stem','wood',base,stalk,.0035,{color:0x605530,n:5})
          for(let berry=0;berry<22;berry++) {
            const a=berry*2.39,d=.036*(1-berry/28)
            const at=add(stalk,[Math.sin(a)*d,-.0056*berry,Math.cos(a)*d])
            b.ball('grape','clay',at,[.013,.018,.014],{color:berry%2?0x473043:0x583951,n:6})
          }
        }
        const d=.29+v(2)*.57,s=i%2?1:-1
        shoot(base,add(base,[.33*s*(v(2)+.32),-d*(i%3===0?1:-.39),.11+v(3)*.33]),6,.0038,k+'.'+i,0)
      } else {
        for (let j=0;j<3;j++) {
          const a=v(j+6)*tau
          const at=add(base,[.067*Math.cos(a),.068*Math.sin(a),.03*(j-1)])
          leaves.push({at,rot:[.5+v(j+12)*1.58,v(j+16)*1.8-.9,a],size:.107+.159*v(j+9),color:vinePalette[Math.floor(v(j+19)*vinePalette.length)]})
        }
      }
    }
  }
  shoot(left.at(-1),[3.71,2.32,-1.28],22,.018,1,1)
  shoot(left.at(-1),[-3.865,2.52,-1.15],16,.023,2,1)
  shoot(left[3],[-1.31,2.14,-1.03],8,.012,3,1)
  shoot(left.at(-1),[-1.94,2.55,.59],12,.013,4,1)
  const group=compile(b,bank,patterns,parent)
  hangLeaves(group,leaves)
  return group
}

export function flowers(parent,bank,patterns,seed,sill=[2.15,.803,-1.396],count=3) {
  const b=builder(seed),leaves=[]
  for (let j=0;j<count;j++) {
    const [center,y,z]=sill,x=center+(j-(count-1)*.5)*.303
    const base=[x,y,z]
    b.lathe('pot.'+j,'clay',[[.064,0],[.079,.012],[.107,.145],[.116,.148],[.117,.181],[.105,.184],[.099,.168],[.072,.022]],{at:base,n:24,color:0xaa5631})
    b.rod('earth.'+j,'clay',[x,y+.135,z],[x,y+.155,z],.101,{color:0x473124})
    for (let i=0;i<13;i++) {
      const a=i*2.399,r=.085+.106*sample(i,j)
      const tip=[x+r*Math.cos(a),y+.24+.19*sample(seed,i,j),z+.04+r*Math.sin(a)]
      b.rod('flower.stem.'+i,'wood',[x,y+.146,z],tip,.003,{n:5,color:0x586528})
      for (let l=0;l<3;l++) {
        const p=add(base,mul(sub(tip,base),.58+l*.15))
        leaves.push({at:p,size:.146,rot:[.83,a+l,a],color:vinePalette[(i+l)%vinePalette.length]})
      }
      if (i%2===0) for (let l=0;l<8;l++) {
        const off=[.036*Math.sin(l*2.1),.027*sample(i,l),.035*Math.cos(l*2.1)]
        b.ball('bloom.'+i+'.'+l,'cloth',add(tip,off),[.023,.019,.024],{color:l%2?0xb92f21:0xe7462e,n:6})
      }
    }
  }
  const group=compile(b,bank,patterns,parent)
  hangLeaves(group,leaves)
}
