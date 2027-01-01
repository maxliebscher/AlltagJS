import { BufferAttribute, BufferGeometry, DataTexture, LinearFilter, Mesh, MeshBasicMaterial } from 'three'
import { contactField, grounded, lowProfile } from '../contact.js'
import { measure } from './measure.js'

const tile=192

// The old stamp still suits tall props. The plan stores its centre, yaw
// and swept dimensions separately from the model's actual transform.
export function ellipse([,x,y,z,yaw,w,,d]) {
  if (y<.01||y>1.1||Math.abs(x)>9||z< -17) return
  const factor=y>.4?1.09:1.37
  return {x,y:y+.0008,z,w:w*factor,d:d*factor,yaw:yaw*Math.PI/180}
}

export function propMark(row,model) {
  if (!grounded(model.contacts)) return
  const [,x,y,z]=row,stamp=ellipse(row)
  if (!stamp&&(y>=.01||x< -10.8||x>11.2||z< -16||z>16)) return
  const bounds=measure(model.group)
  if (!lowProfile(bounds)) return stamp
  const {pixels,area}=contactField(model.group,bounds,y,tile).mark
  return {x:bounds.base.x,y:y+.00001,z:bounds.base.z,w:area.width,d:area.depth,yaw:0,size:tile,pixels}
}

// A single indexed mesh replaces the instanced planes. Each quad can now
// address its own tile. All tall props share the first 64 by 64 pixels.
export function contact(scene,marks) {
  const count=1+marks.filter(m=>m.pixels).length,columns=Math.ceil(Math.sqrt(count))
  const width=tile*columns,height=tile*Math.ceil(count/columns)
  const data=new Uint8Array(4*width*height)
  for (let j=0;j<64;j++) for (let i=0;i<64;i++) {
    const d2=((i+.5)/32-1)**2+((j+.5)/32-1)**2
    const k=4*(j*width+i)
    data[k]=data[k+1]=data[k+2]=255
    data[k+3]=Math.round(255*Math.max(0,1-d2)**2)
  }
  const geometry=new BufferGeometry(),points=[],uv=[],index=[]
  let next=1
  for (const {x,y,z,w,d,yaw,size=64,pixels} of marks) {
    const k=pixels?next++:0,u=k%columns*tile,v=Math.floor(k/columns)*tile
    if (pixels) for (let j=0;j<size;j++) for (let i=0;i<size;i++) {
      data[4*((v+j)*width+u+i)+3]=Math.round((255-pixels[j*size+i])/.56)
    }
    const a=points.length/3,c=Math.cos(yaw),s=Math.sin(yaw)
    for (let j=0;j<2;j++) for (let i=0;i<2;i++) {
      const dx=(i-.5)*w,dz=(j-.5)*d
      points.push(x+c*dx+s*dz,y,z-s*dx+c*dz)
      uv.push((u+i*size)/width,(v+j*size)/height)
    }
    index.push(a,a+2,a+1,a+1,a+2,a+3)
  }
  geometry.setAttribute('position',new BufferAttribute(new Float32Array(points),3))
  geometry.setAttribute('uv',new BufferAttribute(new Float32Array(uv),2))
  geometry.setIndex(index)
  const map=new DataTexture(data,width,height)
  // Mipmaps would mix neighbouring marks.
  map.magFilter=map.minFilter=LinearFilter
  map.needsUpdate=true
  const mat=new MeshBasicMaterial({map,transparent:true,opacity:.56,color:0x23170e,depthWrite:false})
  const mesh=new Mesh(geometry,mat)
  mesh.name='contact'
  mesh.renderOrder=-1
  scene.add(mesh)
  // The workbench can temporarily replace one of the props.
  function show(slot,visible) {
    const first=6*slot
    for (let i=first;i<first+6;i++) geometry.index.array[i]=visible?index[i]:0
    geometry.index.needsUpdate=true
  }
  return {mesh,show,dispose(){map.dispose();mat.dispose()}}
}
