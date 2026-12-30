import { BufferAttribute, BufferGeometry, Vector3 } from 'three';

// Independent streams keep changes to a leaf or tuft out of the parent model.
export function randomStream(seed) {
  let n = seed >>> 0;
  return () => {
    n = (Math.imul(n,1664525) + 1013904223) >>> 0;
    return n / 4294967296;
  };
}

const up = new Vector3(0,1,0), right = new Vector3(1,0,0);
function across(axis) {
  return new Vector3().crossVectors(axis, Math.abs(axis.y) > .98 ? right : up).normalize();
}

// Allocate the two meshes once per tree prototype. No objects per leaf.
function surface(vertices, triangles) {
  const pos = new Float32Array(3*vertices), rgb = new Float32Array(3*vertices);
  const index = new Uint32Array(3*triangles);
  let v=0, t=0;
  return {
    add(p, color, tone) {
      p.toArray(pos, v*3);
      for (let k=0; k<3; k++) rgb[3*v+k] = color[k]*tone;
      return v++;
    },
    face(a,b,c) { index[t++]=a; index[t++]=b; index[t++]=c; },
    finish() {
      if (!v || v>vertices || t>index.length) throw new Error('Review plant geometry budget');
      const g = new BufferGeometry();
      g.setAttribute('position',new BufferAttribute(pos.subarray(0,v*3),3));
      g.setAttribute('color',new BufferAttribute(rgb.subarray(0,v*3),3));
      g.setIndex(new BufferAttribute(index.subarray(0,t),1));
      g.computeVertexNormals();
      return g;
    },
  };
}

const ovate = [[0,0],[.4,.28],[.5,.57],[.31,.82],[0,1],[-.31,.82],[-.5,.57],[-.4,.28]];
const lance = [[0,0],[.49,.38],[.32,.68],[0,1],[-.32,.68],[-.49,.38]];

// A bud supplies a position on the parent and a direction in local metres.
// Grow tapering shoots before attaching individual folded, two-sided blades.
// Their bases follow the actual stem segments, including the lateral forks.
export function twigSprays(buds, {
  seed=1, length=.36, radius=.0036, droop=.32, forks=2, leaves=14,
  blade=[.078,.044], narrow=false, pigment=[.232,.373,.046], wood=[.14,.087,.038],
}={}) {
  const random=randomStream(seed), rim=narrow ? lance : ovate;
  const n=buds.length*(1+forks), maximum=buds.length*(leaves+forks*Math.ceil(leaves*.68));
  const stems=surface(n*12,n*20), canopy=surface(maximum*(rim.length+1),maximum*rim.length);
  const p=new Vector3();
  let count=0;
  function leaf(at, tangent, axis, theta, tone) {
    const d=axis.clone().applyAxisAngle(tangent,theta).multiplyScalar(.69+random()*.32)
      .addScaledVector(tangent,.42+random()*.57);
    d.y = d.y*.52 + .31*(random()-.5) - .45*droop;
    d.normalize();
    const side=across(d).applyAxisAngle(d,(random()-.5)*1.46);
    const normal=new Vector3().crossVectors(side,d);
    const size=.68+.48*random(), l=blade[0]*size, w=blade[1]*size*(.84+.3*random());
    const bend=l*(.027+.15*random()), twist=w*(random()-.5)*.8;
    const c=canopy.add(p.copy(at).addScaledVector(d,l*.47).addScaledVector(normal,bend),pigment,tone*1.065);
    for (let j=0; j<rim.length; j++) {
      const [x,t]=rim[j];
      p.copy(at).addScaledVector(d,l*t).addScaledVector(side,x*w)
        .addScaledVector(normal,4*bend*t*(1-t)-Math.abs(x)*w*.26+twist*x*(t-.5));
      canopy.add(p,pigment,tone*(.9+.15*t));
      canopy.face(c,c+j+1,c+1+(j+1)%rim.length);
    }
    count++;
  }

  function grow(base, direction, size, lateral, hue) {
    const pts=[base], side=across(direction), twist=random()*2-1;
    const scale=size*(.78+.45*random()), r=radius*(lateral ? .55 : 1)*(.78+.36*random());
    for (let j=1; j<=3; j++) {
      const t=j/3;
      pts.push(base.clone().addScaledVector(direction,t*scale)
        .addScaledVector(side,twist*t*t*scale*.26)
        .addScaledVector(up,scale*t*(.14-droop*t)));
    }
    let ring;
    for (let j=0; j<=3; j++) {
      const tangent=pts[Math.min(j+1,3)].clone().sub(pts[Math.max(0,j-1)]).normalize();
      const a=side.clone().addScaledVector(tangent,-side.dot(tangent)).normalize();
      const b=new Vector3().crossVectors(tangent,a), width=r*(1-j*.28);
      for (let k=0; k<3; k++) {
        const angle=k*2*Math.PI/3;
        p.copy(pts[j]).addScaledVector(a,width*Math.cos(angle)).addScaledVector(b,width*Math.sin(angle));
        const v=stems.add(p,wood,hue*(.88+.09*j));
        if (!k) ring=v;
        if (j) {
          const next=ring+(k+1)%3;
          stems.face(v-3,next-3,v);
          stems.face(v,next-3,next);
        }
      }
      if (!j) stems.face(ring,ring+2,ring+1);
      if (j===3) stems.face(ring,ring+1,ring+2);
    }
    const shoot=t=>{
      const i=Math.min(2,Math.floor(t*3));
      const at=pts[i].clone().lerp(pts[i+1],3*t-i);
      const tangent=pts[i+1].clone().sub(pts[i]).normalize();
      return {at,tangent};
    };
    const total=Math.ceil(leaves*(lateral ? .68 : 1)*(.65+.35*random()));
    const phase=2*Math.PI*random();
    for (let i=0; i<total; i++) {
      const {at,tangent}=shoot(.09+.91*(i+random())/total);
      leaf(at,tangent,side,phase+i*2.39996+.51*random(),hue*(.76+.49*random()));
    }
    if (!lateral) for (let i=0; i<forks; i++) {
      const {at,tangent}=shoot(.19+.54*(i+random())/forks);
      const dir=side.clone().applyAxisAngle(tangent,phase+i*2.77).addScaledVector(tangent,.5+random());
      dir.y+=.16;
      grow(at,dir.normalize(),size*(.45+.32*random()),true,hue);
    }
  }
  for (const {base,direction} of buds) grow(base,direction.clone().normalize(),length,false,.76+.47*random());
  return {twigs:stems.finish(), leaves:canopy.finish(), count};
}

// Resample the bottom of an existing trunk between its original rings.
// Keep the last polygon exactly at the join to the parent wood. Long,
// irregular root flares ease into shallow longitudinal bark ridges.
export function flaredTrunk(rings, {ground=0, seed=1, divisions=8}={}) {
  const rand=randomStream(seed), sides=rings[0].length, span=sides*divisions;
  const roots=Array.from({length:6},(_,i)=>({
    angle:(i+rand()*.65)*Math.PI/3, width:.11+.17*rand(), length:.22+.36*rand(), lean:rand()-.5,
  }));
  const rows=(rings.length-1)*divisions;
  const mesh=surface((rows+1)*span,rows*span*2), pigment=[.158,.113,.074];
  const sample=(ring,u)=>ring[Math.floor(u)].clone().lerp(ring[(Math.floor(u)+1)%sides],u%1);
  const centres=rings.map(r=>r.reduce((c,p)=>c.add(p),new Vector3()).divideScalar(r.length));
  const tangent=rings[0][1].clone().sub(rings[0][0]);
  const normal=centres[1].clone().sub(centres[0]).cross(tangent);
  const forward=rings[0][0].clone().sub(centres[0]).dot(normal)>0;
  for (let j=0; j<=rows; j++) {
    const k=Math.min(rings.length-2,Math.floor(j/divisions)), t=j/divisions-k;
    const centre=centres[k].clone().lerp(centres[k+1],t);
    for (let i=0; i<span; i++) {
      const u=i/divisions, p=sample(rings[k],u).lerp(sample(rings[k+1],u),t);
      const h=Math.max(0,p.y-ground), a=i*2*Math.PI/span;
      let flare=.065*Math.exp(-h*4);
      for (const root of roots) {
        const d=1-Math.cos(a-root.angle-root.lean*h);
        flare+=root.length*Math.exp(-d/(root.width**2)-h*5.2);
      }
      const ridges=Math.sin(9*a+Math.sin(7*h+a))+.48*Math.sin(23*a+2*h)+.35*Math.sin(32*a-4*h);
      const amount=(flare+.008*ridges+.014*Math.sin(4*a+2*h))*Math.min(1,(rows-j)/divisions);
      p.addScaledVector(new Vector3(p.x-centre.x,0,p.z-centre.z).normalize(),amount);
      mesh.add(p,pigment,.92+.16*ridges);
      if (j) {
        const a=(j-1)*span+i, b=(j-1)*span+(i+1)%span, c=a+span, d=b+span;
        if (forward) { mesh.face(a,c,b); mesh.face(b,c,d); }
        else { mesh.face(a,b,c); mesh.face(b,d,c); }
      }
    }
  }
  return mesh.finish();
}
