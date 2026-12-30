import { BufferAttribute } from 'three';

// Runoff starts at actual drip edges supplied in the mesh's local metres.
// Index the short splash zones horizontally so a large wall stays linear.
function catchments(drips) {
  const cells = new Map(), id = (x,z) => Math.floor(x)*65536 + Math.floor(z);
  for (const {point:[x,y,z],width=.48,fall=3} of drips) {
    for (let u=Math.floor(x-width); u<=Math.floor(x+width); u++) {
      for (let v=Math.floor(z-width); v<=Math.floor(z+width); v++) {
        const key = id(u,v);
        if (!cells.has(key)) cells.set(key,[]);
        cells.get(key).push({x,y,z,w2:width*width,fall});
      }
    }
  }
  return (x,y,z) => {
    const near = cells.get(id(x,z));
    if (!near) return 0;
    let wet = 0;
    for (const d of near) {
      const drop = d.y-y;
      if (drop < -.06 || drop > d.fall) continue;
      const cross = ((x-d.x)**2 + (z-d.z)**2)/d.w2;
      if (cross < 1) wet = Math.max(wet, (1-cross)**2 * (1-Math.max(drop,0)/d.fall));
    }
    return wet;
  };
}

// A generator can pass its front-face triangle list. Consecutive faces of
// each block share indices. Returns and bevels deliberately have no second
// joint pattern. Signed coordinates interpolate over the entire front,
// including the segments of a curved wall and non-uniform course heights.
export function markAshlar(geometry, faces, drips = []) {
  const { position:p, uv } = geometry.attributes;
  const data = new Float32Array(p.count*3), runoff = catchments(drips);
  const mark = (i,x,y) => {
    data[i*3] = x;
    data[i*3+1] = y;
    data[i*3+2] = runoff(p.getX(i),p.getY(i),p.getZ(i));
  };
  let stones = 0;
  for (let start=0, end; start<faces.length; start=end) {
    let lo=Infinity,hi=-Infinity,u0=Infinity,u1=-Infinity,v0=Infinity,v1=-Infinity;
    for (end=start;end<faces.length;end+=3) {
      const a=faces[end], b=faces[end+1], c=faces[end+2];
      if (end > start && (Math.min(a,b,c)>hi || Math.max(a,b,c)<lo)) break;
      lo = Math.min(lo,a,b,c);
      hi = Math.max(hi,a,b,c);
      for (let j=end; j<end+3; j++) {
        const u=uv.getX(faces[j]), v=uv.getY(faces[j]);
        u0=Math.min(u0,u); u1=Math.max(u1,u);
        v0=Math.min(v0,v); v1=Math.max(v1,v);
      }
    }
    if (u1-u0<.04 || v1-v0<.035) continue;
    const sx=2/(u1-u0), sy=2/(v1-v0);
    for (let j=start; j<end; j++) {
      const i=faces[j];
      mark(i,(uv.getX(i)-u0)*sx-1,(uv.getY(i)-v0)*sy-1);
    }
    stones++;
  }
  geometry.setAttribute('masonry',new BufferAttribute(data,3));
  return stones;
}
