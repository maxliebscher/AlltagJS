import { Matrix3, Matrix4, Vector3 } from 'three'
import { escapeRays } from './facing.js'

// Round 0.05 mm once, just as the position attribute does.
const gap=Math.fround(.00005)

// Clip one triangle to the other in the least foreshortened projection.
// A shared edge leaves no interior. A smaller face inside a large one does.
function overlap(T,a,b) {
  const n=b.n
  let axis=0
  for (let k=1;k<3;k++) if (Math.abs(n[k])>Math.abs(n[axis])) axis=k
  const x=(axis+1)%3,y=(axis+2)%3
  let poly=[0,3,6].map(i=>T.subarray(a.at+i,a.at+i+3))
  for (let i=0;i<9;i+=3) {
    const j=b.at+i,k=b.at+(i+3)%9,dx=T[k+x]-T[j+x],dy=T[k+y]-T[j+y]
    const edge=p=>Math.sign(n[axis])*(dx*(p[y]-T[j+y])-dy*(p[x]-T[j+x]))
    const clipped=[]
    let p=poly.at(-1),d=edge(p)
    for (const q of poly) {
      const e=edge(q)
      if ((d<0)!==(e<0)) clipped.push([0,1,2].map(k=>p[k]+(q[k]-p[k])*d/(d-e)))
      if (e>=0) clipped.push(q)
      p=q;d=e
    }
    if (clipped.length<3) return
    poly=clipped
  }
  const c=[0,0,0]
  for (const p of poly) for (let k=0;k<3;k++) c[k]+=p[k]/poly.length
  // Ignore contact along a line within the precision of the position buffer.
  for (const f of [a,b]) for (let i=0;i<9;i+=3) {
    const j=f.at+i,k=f.at+(i+3)%9,dx=T[k+x]-T[j+x],dy=T[k+y]-T[j+y]
    if (Math.abs(dx*(c[y]-T[j+y])-dy*(c[x]-T[j+x]))<1e-8*(Math.abs(dx)+Math.abs(dy))) return
  }
  return c
}

function distance(T,a,i) {
  const j=a.at,n=a.n
  return (T[i]-T[j])*n[0]+(T[i+1]-T[j+1])*n[1]+(T[i+2]-T[j+2])*n[2]
}

// Parallel planes have a constant signed distance. Check all six corners
// to distinguish a second sheet from two sloping strips that cross.
// Allow one micrometre of variation for rounding in the float buffers.
function parallel(T,a,b) {
  const x=distance(T,a,b.at),y=distance(T,a,b.at+3),z=distance(T,a,b.at+6)
  return Math.max(Math.abs(x),Math.abs(y),Math.abs(z))<gap&&Math.max(x,y,z)-Math.min(x,y,z)<=1e-6
}

// Two separate solids can end at the same plane. For example, each
// card in a stack has material behind its own contact surface.
function hasDepth(T,f) {
  for (let i=f.part.start;i<f.part.end;i+=3) if (distance(T,f,i)<-gap) return true
  return false
}

function duplicates(T,a,b) {
  if (a.part!==b.part) return false
  for (let i=a.at;i<a.at+9;i+=3) {
    let found=false
    for (let j=b.at;j<b.at+9;j+=3) {
      if ((T[i]-T[j])**2+(T[i+1]-T[j+1])**2+(T[i+2]-T[j+2])**2<gap*gap) found=true
    }
    if (!found) return false
  }
  return true
}

// Sweep along the longest axis. Only the few parallel pairs with an
// overlapping interior need a ray test for buried joints.
function opposite(T,faces,report) {
  let axis=0,width=0,ray
  for (let k=0;k<3;k++) {
    let lo=Infinity,hi=-Infinity
    for (const f of faces) {lo=Math.min(lo,f.lo[k]);hi=Math.max(hi,f.hi[k])}
    if (hi-lo>width) {axis=k;width=hi-lo}
  }
  faces.sort((a,b)=>a.lo[axis]-b.lo[axis])
  const s=(axis+1)%3,t=(axis+2)%3
  for (let i=0;i<faces.length;i++) {
    const a=faces[i],n=a.n,stop=a.hi[axis]+gap
    for (let j=i+1;j<faces.length;j++) {
      const b=faces[j]
      if (b.lo[axis]>=stop) break
      if (b.lo[s]>=a.hi[s]+gap||b.hi[s]<=a.lo[s]-gap||b.lo[t]>=a.hi[t]+gap||b.hi[t]<=a.lo[t]-gap) continue
      if (n[0]*b.n[0]+n[1]*b.n[1]+n[2]*b.n[2]>-.999999) continue
      if (!parallel(T,a,b)||!parallel(T,b,a)) continue
      const c=overlap(T,a,b)
      if (!c) continue
      report.pairs++
      ray??=escapeRays(T)
      const clear=k=>ray(c[0]+k*n[0]*(gap+1e-6),c[1]+k*n[1]*(gap+1e-6),c[2]+k*n[2]*(gap+1e-6),k*n[0],k*n[1],k*n[2])
      const front=clear(1),back=clear(-1)
      if (!duplicates(T,a,b)) {
        if (!front&&!back) continue
        if ((!front||!back)&&a.part!==b.part&&hasDepth(T,a)&&hasDepth(T,b)) continue
      }
      report.sheets.push([a.part.id,b.part.id,a.at/9,b.at/9])
    }
  }
}

export function inspectFaces({group,parts,stats}) {
  const T=new Float64Array(stats.triangles*9),faces=[],ranges=new Map()
  const report={triangles:0,wrong:[],pairs:0,sheets:[]}
  const matrix=new Matrix4(),cell=new Matrix4(),normals=new Matrix3()
  const a=new Vector3(),b=new Vector3(),c=new Vector3(),n=new Vector3(),edge=new Vector3(),v=new Vector3()
  for (const part of parts) {
    const key=part.rig+'/'+part.slot
    if (!ranges.has(key)) ranges.set(key,[])
    ranges.get(key).push(part)
  }
  group.updateMatrixWorld(true)
  group.traverseVisible(mesh=>{
    if (!mesh.isMesh) return
    const {index,attributes:{position:p,normal:m},drawRange}=mesh.geometry
    const end=Math.min(index.count,drawRange.start+drawRange.count)
    const spans=ranges.get(mesh.name)??[{id:mesh.name,first:0,count:end}]
    for (let h=0;h<(mesh.isInstancedMesh?mesh.count:1);h++) {
      matrix.copy(mesh.matrixWorld)
      if (mesh.isInstancedMesh) {mesh.getMatrixAt(h,cell);matrix.multiply(cell)}
      normals.getNormalMatrix(matrix)
      for (const {id,first,count} of spans) {
        const part={id,start:report.triangles*9}
        for (let i=Math.max(first,drawRange.start);i+2<Math.min(end,first+count);i+=3) {
          const at=9*report.triangles++
          a.fromBufferAttribute(p,index.getX(i)).applyMatrix4(matrix).toArray(T,at)
          b.fromBufferAttribute(p,index.getX(i+1)).applyMatrix4(matrix).toArray(T,at+3)
          c.fromBufferAttribute(p,index.getX(i+2)).applyMatrix4(matrix).toArray(T,at+6)
          n.subVectors(b,a).cross(edge.subVectors(c,a)).normalize()
          if (!n.lengthSq()) continue
          let sum=0,min=1
          for (let j=i;j<i+3;j++) {
            const d=v.fromBufferAttribute(m,index.getX(j)).applyNormalMatrix(normals).dot(n)
            sum+=d;min=Math.min(min,d)
          }
          if (!(sum>0&&min>=-1e-6)) report.wrong.push([id,i/3,min])
          faces.push({at,part,n:n.toArray(),
            lo:[Math.min(a.x,b.x,c.x),Math.min(a.y,b.y,c.y),Math.min(a.z,b.z,c.z)],
            hi:[Math.max(a.x,b.x,c.x),Math.max(a.y,b.y,c.y),Math.max(a.z,b.z,c.z)]})
        }
        part.end=report.triangles*9
      }
    }
  })
  opposite(T,faces,report)
  return report
}
