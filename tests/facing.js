// Finds faces that show their back to the outside. Rays start on both sides of
// a face: if hardly any leaves the object from the front but many leave from
// the back, the face is wound the wrong way round. Glass hides nothing
// and is only checked as a closed shell. This also covers shells that are
// not welded, such as a cap that sits a fraction of a millimetre off its tube.
const rays=Array.from({length:24},(_,i)=>{const z=1-(i+.5)/24,r=Math.sqrt(1-z*z),a=i*2.399963;return [r*Math.cos(a),r*Math.sin(a),z+.02]})
const leaf=6,clear=new Set(['glass','window'])

export function escapeRays(T) {
  const n=T.length/9,ix=Uint32Array.from({length:n},(_,i)=>i),mid=new Float32Array(n*3),box=[],node=[]
  for (let i=0;i<n;i++) for (let k=0;k<3;k++) mid[3*i+k]=T[9*i+k]+T[9*i+3+k]+T[9*i+6+k]
  const make=(a,b)=>{
    const me=node.length/4,lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity]
    node.push(a,b,0,0)
    for (let q=a;q<b;q++) for (let o=9*ix[q],v=0;v<9;v++) {const x=T[o+v],k=v%3;if (x<lo[k]) lo[k]=x;if (x>hi[k]) hi[k]=x}
    box.push(...lo.map(v=>v-1e-6),...hi.map(v=>v+1e-6))
    if (b-a>leaf) {
      const size=hi.map((v,k)=>v-lo[k]),k=size.indexOf(Math.max(...size)),m=(a+b)>>1
      ix.subarray(a,b).sort((x,y)=>mid[3*x+k]-mid[3*y+k])
      const l=make(a,m),r=make(m,b)
      node[4*me+2]=l;node[4*me+3]=r
    }
    return me
  }
  make(0,n)
  const B=Float64Array.from(box),N=Uint32Array.from(node),stack=new Uint32Array(128)
  /** True if the ray from o along d meets no triangle. */
  return (ox,oy,oz,dx,dy,dz)=>{
    const ix_=1/(dx||1e-12),iy=1/(dy||1e-12),iz=1/(dz||1e-12)
    let top=1;stack[0]=0
    while (top) {
      const q=stack[--top],b=6*q
      const x0=(B[b]-ox)*ix_,x1=(B[b+3]-ox)*ix_,y0=(B[b+1]-oy)*iy,y1=(B[b+4]-oy)*iy,z0=(B[b+2]-oz)*iz,z1=(B[b+5]-oz)*iz
      const near=Math.max(0,Math.min(x0,x1),Math.min(y0,y1),Math.min(z0,z1)),far=Math.min(Math.max(x0,x1),Math.max(y0,y1),Math.max(z0,z1))
      if (near>far) continue
      if (N[4*q+2]) {stack[top++]=N[4*q+2];stack[top++]=N[4*q+3];continue}
      for (let i=N[4*q];i<N[4*q+1];i++) {
        const t=9*ix[i],ax=T[t],ay=T[t+1],az=T[t+2],ux=T[t+3]-ax,uy=T[t+4]-ay,uz=T[t+5]-az,vx=T[t+6]-ax,vy=T[t+7]-ay,vz=T[t+8]-az
        const hx=dy*vz-dz*vy,hy=dz*vx-dx*vz,hz=dx*vy-dy*vx,det=ux*hx+uy*hy+uz*hz
        if (Math.abs(det)<1e-16) continue
        const f=1/det,sx=ox-ax,sy=oy-ay,sz=oz-az,u=f*(sx*hx+sy*hy+sz*hz)
        if (u<0||u>1) continue
        const wx=sy*uz-sz*uy,wy=sz*ux-sx*uz,wz=sx*uy-sy*ux,v=f*(dx*wx+dy*wy+dz*wz)
        if (v<0||u+v>1) continue
        if (f*(vx*wx+vy*wy+vz*wz)>1e-7) return false
      }
    }
    return true
  }
}

/** Parts of a built object where most tested faces are inside out. */
export function insideOut(object,{samples=6,lift=2e-5}={}) {
  const {group,parts}=object,T=[],spans=[],solid=[]
  group.updateMatrixWorld(true)
  for (const part of parts) {
    const mesh=group.getObjectByName(part.rig+'/'+part.slot)
    if (!mesh?.visible||mesh.isInstancedMesh) continue
    const p=mesh.geometry.attributes.position.array,x=mesh.geometry.index.array,e=mesh.matrixWorld.elements,from=T.length/9
    for (let k=part.first;k<part.first+part.count;k++) {
      const a=p[3*x[k]],b=p[3*x[k]+1],c=p[3*x[k]+2]
      T.push(e[0]*a+e[4]*b+e[8]*c+e[12],e[1]*a+e[5]*b+e[9]*c+e[13],e[2]*a+e[6]*b+e[10]*c+e[14])
    }
    spans.push([part,from,T.length/9])
    if (!clear.has(part.slot)) for (let k=9*from;k<T.length;k++) solid.push(T[k])
  }
  const free=solid.length?escapeRays(Float32Array.from(solid)):()=>true,found=[]
  for (const [part,a,b] of spans) {
    if (clear.has(part.slot)) continue
    const count=Math.min(samples,b-a);let tested=0,wrong=0
    for (let q=0;q<count;q++) {
      const t=9*(a+Math.floor((q+.37)*(b-a)/count)),u=[0,1,2].map(k=>T[t+3+k]-T[t+k]),v=[0,1,2].map(k=>T[t+6+k]-T[t+k])
      const n=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]],l=Math.hypot(...n),s=Math.hypot(...u)
      if (l<1e-11||s<1e-9) continue
      const N=n.map(k=>k/l),U=u.map(k=>k/s),V=[N[1]*U[2]-N[2]*U[1],N[2]*U[0]-N[0]*U[2],N[0]*U[1]-N[1]*U[0]]
      const leaving=(side,limit)=>{
        let seen=0
        const o=[0,1,2].map(k=>(T[t+k]+T[t+3+k]+T[t+6+k])/3+side*lift*N[k])
        for (let i=0;i<24&&seen<limit;i++) {
          const d=rays[i*7%24]
          if (free(...o,d[0]*U[0]+d[1]*V[0]+side*d[2]*N[0],d[0]*U[1]+d[1]*V[1]+side*d[2]*N[1],d[0]*U[2]+d[1]*V[2]+side*d[2]*N[2])) seen++
        }
        return seen
      }
      tested++
      const front=leaving(1,6)
      if (front<6&&leaving(-1,24)>Math.max(7,4*front)) wrong++
    }
    if (wrong>tested/2) found.push(part.id)
  }
  return found
}

/**
 * Closed shells of a built object, joined where vertices meet, also across
 * parts of one rig. Returns their number and the parts of those that enclose
 * a negative volume or have neighbours wound against each other.
 */
export function closedShells({group,parts},weld=2e-5) {
  const rigs=new Map(),wrong=[]
  let closed=0
  for (const part of parts) {
    const mesh=group.getObjectByName(part.rig+'/'+part.slot),p=mesh.geometry.attributes.position.array,x=mesh.geometry.index.array
    if (!rigs.has(part.rig)) rigs.set(part.rig,{ids:new Map(),at:[],faces:[],edges:new Map(),root:[]})
    const {ids,at,faces,edges,root}=rigs.get(part.rig)
    const id=i=>{
      const k=[0,1,2].map(j=>Math.round(p[3*i+j]/weld)).join()
      let v=ids.get(k)
      if (v===undefined) {ids.set(k,v=at.length/3);at.push(p[3*i],p[3*i+1],p[3*i+2])}
      return v
    }
    for (let k=part.first;k<part.first+part.count;k+=3) {
      const f=[id(x[k]),id(x[k+1]),id(x[k+2])]
      if (f[0]===f[1]||f[1]===f[2]||f[0]===f[2]) continue
      const n=faces.push([f,part.id])-1
      root.push(n)
      for (let e=0;e<3;e++) {
        const a=f[e],b=f[(e+1)%3],key=Math.min(a,b)*2**26+Math.max(a,b),list=edges.get(key)
        if (list) list.push([n,a<b]);else edges.set(key,[[n,a<b]])
      }
    }
  }
  for (const {at,faces,edges,root} of rigs.values()) {
    const find=i=>{while (root[i]!==i) i=root[i]=root[root[i]];return i}
    for (const list of edges.values()) for (let i=1;i<list.length;i++) root[find(list[i][0])]=find(list[0][0])
    const shells=new Map()
    faces.forEach(([f,id],n)=>{
      const r=find(n)
      if (!shells.has(r)) shells.set(r,{open:0,clash:0,volume:0,ids:new Set(),o:f[0]})
      const s=shells.get(r),[a,b,c]=f.map(i=>[0,1,2].map(k=>at[3*i+k]-at[3*s.o+k]))
      s.ids.add(id)
      s.volume+=(a[0]*(b[1]*c[2]-b[2]*c[1])+a[1]*(b[2]*c[0]-b[0]*c[2])+a[2]*(b[0]*c[1]-b[1]*c[0]))/6
    })
    for (const list of edges.values()) {
      const s=shells.get(find(list[0][0]))
      if (list.length===1) s.open++
      else if (list.length===2&&list[0][1]===list[1][1]) s.clash++
    }
    for (const s of shells.values()) if (!s.open) {closed++;if (s.volume<-1e-12||s.clash) wrong.push([...s.ids].join('+'))}
  }
  return {closed,wrong}
}
