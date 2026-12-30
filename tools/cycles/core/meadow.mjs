import { BufferGeometry, Color, Float32BufferAttribute, InstancedMesh, Object3D } from 'three';
import { randomStream } from './vegetation.mjs';

// Uniform in plan, with each root fitted to the same triangle Blender
// receives. Clipping the sample rectangle also bounds the work for large
// triangles that extend far beyond the foreground.
function sampleGround(surface, bounds, density, random, plant) {
  const pos=surface.attributes.position, index=surface.index;
  const [left,near,right,far]=bounds;
  for (let i=0; i<(index?.count ?? pos.count); i+=3) {
    const a=index ? index.getX(i) : i;
    const b=index ? index.getX(i+1) : i+1, c=index ? index.getX(i+2) : i+2;
    const ax=pos.getX(a), bx=pos.getX(b), cx=pos.getX(c);
    const az=pos.getZ(a), bz=pos.getZ(b), cz=pos.getZ(c);
    const x0=Math.max(left,Math.min(ax,bx,cx)), x1=Math.min(right,Math.max(ax,bx,cx));
    const z0=Math.max(near,Math.min(az,bz,cz)), z1=Math.min(far,Math.max(az,bz,cz));
    if (x1<=x0 || z1<=z0) continue;
    const det=(bx-ax)*(cz-az)-(cx-ax)*(bz-az);
    if (Math.abs(det)<1e-10) continue;
    const n=Math.floor((x1-x0)*(z1-z0)*density+random());
    for (let k=0; k<n; k++) {
      const x=x0+(x1-x0)*random(), z=z0+(z1-z0)*random();
      const u=((x-ax)*(cz-az)-(z-az)*(cx-ax))/det;
      const v=((z-az)*(bx-ax)-(x-ax)*(bz-az))/det;
      if (u<0 || v<0 || u+v>1) continue;
      plant(x,(1-u-v)*pos.getY(a)+u*pos.getY(b)+v*pos.getY(c),z);
    }
  }
}

// Small groups of cut stalks, scattered straw and uncut grass at the
// margins. Each ribbon has a bend and a blunt or pointed end.
function tuft(random, tall) {
  const p=[], rgb=[], ix=[];
  const point=(x,y,z,t)=>{ p.push(x,y,z); rgb.push(t,t,t); };
  for (let k=0; k<(tall ? 13 : 10); k++) {
    const phi=2.4*k+random(), spread=(.02+.063*random())*(tall ? .45 : 1);
    const x=spread*Math.cos(phi), z=spread*Math.sin(phi);
    const loose=!tall && random()<.23;
    const angle=loose ? random()*1.8-.9 : phi;
    const length=loose ? .09+.16*random() : (.045+.072*random())*(tall ? 2.95 : 1);
    const bend=loose ? 1 : .16+.65*random();
    const turn=angle+random()*1.3-.65, w=.002+.0045*random();
    const dx=Math.cos(turn)*w, dz=-Math.sin(turn)*w;
    const shade=.68+.5*random();
    const i=p.length/3;
    for (const t of [0,.54,1]) {
      const d=length*bend*t*(loose ? 1 : t);
      const h=loose ? .003+.027*Math.sin(Math.PI*t) : length*t-.006;
      const width=1-(tall ? .96 : .43)*t;
      const tone=shade*(.46+.76*t);
      const a=x+Math.sin(angle)*d, b=z+Math.cos(angle)*d;
      point(a-width*dx,h,b-width*dz,tone);
      point(a+width*dx,h,b+width*dz,tone);
    }
    for (const j of [i,i+2]) ix.push(j,j+1,j+2,j+2,j+1,j+3);
  }
  const g=new BufferGeometry();
  g.setAttribute('position',new Float32BufferAttribute(p,3));
  g.setAttribute('color',new Float32BufferAttribute(rgb,3));
  g.setIndex(ix);
  g.computeVertexNormals();
  return g;
}

/** One placement per tuft. A margin callback supplies the local
 * probability of leaving a taller tuft when the meadow is cut. */
export function cutMeadow(ground, material, {
  bounds, seed=1, density=58, bearing=0, margin=()=>0,
}={}) {
  const random=randomStream(seed);
  const variants=Array.from({length:10},(_,i)=>({tall:i>=6,geometry:tuft(random,i>=6),places:[]}));
  sampleGround(ground,bounds,density,random,(x,y,z)=>{
    const tall=margin(x,z)>random();
    const variant=variants[tall ? 6+Math.floor(random()*4) : Math.floor(random()*6)];
    variant.places.push(x,y,z);
  });
  const result=[], pose=new Object3D(), color=new Color();
  for (const {tall,geometry,places} of variants) {
    if (!places.length) continue;
    const mesh=new InstancedMesh(geometry,material,places.length/3);
    for (let i=0; i<mesh.count; i++) {
      pose.position.fromArray(places,i*3);
      const {x,z}=pose.position;
      const patch=.5+.24*Math.sin(x*1.71+z*.91+Math.sin(z*1.4))+.24*Math.cos(z*2.7-x*.49);
      const size=.68+.63*random();
      pose.scale.set(size,size*(.71+.56*patch)*(tall ? 1.24 : 1),size);
      pose.rotation.y=bearing+(random()-.5)*(tall ? 6.28 : 2.37);
      pose.updateMatrix();
      mesh.setMatrixAt(i,pose.matrix);
      const green=patch*.63+.37*random();
      if (tall) color.setRGB(.32-.14*green,.39-.073*green,.104-.041*green);
      else color.setRGB(.72-.245*green,.52-.137*green,.28-.121*green);
      mesh.setColorAt(i,color.multiplyScalar(.72+.52*random()));
    }
    mesh.userData.tall=tall;
    result.push(mesh);
  }
  return result;
}
