import { Box3, Matrix4, Vector3 } from 'three'

// Visit the actual draw range, including partially filled crates. Exclude
// hidden rig parts and unused vertices far from the visible object.
export function surfaces(root,visit) {
  const transform=new Matrix4(),cell=new Matrix4()
  root.updateMatrixWorld(true)
  root.traverseVisible(mesh=>{
    if (!mesh.isMesh||!mesh.material.visible) return
    const g=mesh.geometry,index=g.index?.array,{start,count}=g.drawRange
    const stop=Math.min(index?.length??g.attributes.position.count,start+count)
    for (let i=0;i<(mesh.isInstancedMesh?mesh.count:1);i++) {
      transform.copy(mesh.matrixWorld)
      if (mesh.isInstancedMesh) {mesh.getMatrixAt(i,cell);transform.multiply(cell)}
      if (stop>start) visit(mesh,transform,index,start,stop,mesh.isInstancedMesh?i:-1)
    }
  })
}

export function measure(root) {
  const bounds=new Box3(),v=new Vector3()
  function scan(accept) {
    surfaces(root,(mesh,m,index,start,stop)=>{
      const p=mesh.geometry.attributes.position
      for (let j=start;j<stop;j++) {
        v.fromBufferAttribute(p,index?index[j]:j).applyMatrix4(m)
        accept(v)
      }
    })
  }
  scan(p=>bounds.expandByPoint(p))
  if (bounds.isEmpty()) throw Error('Empty tabletop object')
  const base=bounds.getCenter(new Vector3())
  base.y=bounds.min.y
  let r2=0
  scan(p=>{r2=Math.max(r2,(p.x-base.x)**2+(p.z-base.z)**2)})
  return {base,radius:Math.sqrt(r2),height:bounds.max.y-base.y,
    width:bounds.max.x-bounds.min.x,depth:bounds.max.z-bounds.min.z}
}
