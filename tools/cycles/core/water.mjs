import { BufferAttribute, BufferGeometry, ShapeUtils, Vector2 } from 'three';

// Keep the rectangular water plane's bounds, height and UV convention.
export function cutWaterPlane(source, contours) {
  source.computeBoundingBox();
  const { min, max } = source.boundingBox;
  const outline = [[min.x,min.z], [max.x,min.z], [max.x,max.z], [min.x,max.z]].map(q => new Vector2(...q));
  // Triangulate at the precision Cycles will actually use. Rounding a
  // nearly collinear hull *after* tessellation can invert slender ears.
  const holes = contours.map(ring => ring.map(v => new Vector2(Math.fround(v.x), Math.fround(v.y))));
  const indices = ShapeUtils.triangulateShape(outline, holes).flat();
  const points = [outline, ...holes].flat();
  const vertices = new Float32Array(points.length * 3), uv = new Float32Array(points.length * 2);
  points.forEach(({x, y}, i) => {
    vertices.set([x, max.y, y], i*3);
    // The source is a rotated PlaneGeometry, +V toward local -Z.
    uv.set([(x-min.x)/(max.x-min.x), (max.z-y)/(max.z-min.z)], i*2);
  });
  const flat = new BufferGeometry().setAttribute('position', new BufferAttribute(vertices, 3));
  flat.setAttribute('uv', new BufferAttribute(uv, 2));
  flat.setIndex(indices);
  // A missed or self-intersecting cut must not silently flood a boat.
  let area = 0;
  for (let i = 0; i < indices.length; i += 3) {
    area += Math.abs(ShapeUtils.area([points[indices[i]], points[indices[i+1]], points[indices[i+2]]]));
  }
  const expected = Math.abs(ShapeUtils.area(outline)) - holes.reduce((a,h) => a + Math.abs(ShapeUtils.area(h)), 0);
  if (Math.abs(area - expected) > .001) throw new Error(`Invalid waterline area (${area} vs ${expected})`);
  return flat;
}

// Each water boundary must have exactly two faces per edge with opposite
// winding. Its Euler characteristic also catches a closed-over hull.
export function checkWater(p, ix, holes) {
  const n = p.length / 3, edges = new Set(), used = new Set(ix);
  let volume6 = 0;
  for (let i = 0; i < ix.length; i += 3) {
    for (let k = 0; k < 3; k++) {
      const key = ix[i+k]*n + ix[i+(k+1)%3];
      if (edges.has(key)) throw new Error('Overlapping water boundary');
      edges.add(key);
    }
    const a=3*ix[i], b=3*ix[i+1], c=3*ix[i+2];
    volume6 += p[a]*(p[b+1]*p[c+2]-p[b+2]*p[c+1]) + p[a+1]*(p[b+2]*p[c]-p[b]*p[c+2])
      + p[a+2]*(p[b]*p[c+1]-p[b+1]*p[c]);
  }
  for (const e of edges) {
    if (!edges.has((e%n)*n + Math.floor(e/n))) throw new Error('Open water boundary');
  }
  if (!(volume6 > 0) || used.size - edges.size / 2 + ix.length / 3 !== 2 - 2*holes) {
    throw new Error('Invalid water volume or hole count');
  }
}

// A finite watertight interface for Beer-Lambert absorption. Sides and
// lower boundary lie behind the existing banks and bed. Any internal
// contours stay open all the way through the prism.
export function waterBody(surface, bottom) {
  const pos = surface.attributes.position, ix = surface.index;
  const vertices = [], uv = [], faces = [], edges = new Map(), n = pos.count;
  const edge = (a,b) => {
    if (edges.delete(b*n + a)) return;
    edges.set(a*n + b, [a,b]);
  };
  for (const lower of [false, true]) for (let j = 0; j < n; j++) {
    vertices.push(pos.getX(j), lower ? bottom : pos.getY(j), pos.getZ(j));
    const tex = surface.attributes.uv;
    uv.push(tex ? tex.getX(j) : pos.getX(j), tex ? tex.getY(j) : pos.getZ(j));
  }
  for (let j = 0; j < (ix?.count ?? n); j += 3) {
    let a = ix ? ix.getX(j) : j, b = ix ? ix.getX(j+1) : j+1, c = ix ? ix.getX(j+2) : j+2;
    const up = (pos.getZ(b)-pos.getZ(a))*(pos.getX(c)-pos.getX(a)) - (pos.getX(b)-pos.getX(a))*(pos.getZ(c)-pos.getZ(a));
    if (Math.abs(up) < 1e-12) continue;
    if (up < 0) [b,c] = [c,b];
    faces.push(a,b,c, a+n,c+n,b+n);
    edge(a,b); edge(b,c); edge(c,a);
  }
  for (const [a,b] of edges.values()) faces.push(a,a+n,b, b,a+n,b+n);
  const g = new BufferGeometry().setAttribute('position', new BufferAttribute(Float32Array.from(vertices), 3));
  g.setAttribute('uv', new BufferAttribute(Float32Array.from(uv), 2));
  g.setIndex(faces);
  g.computeVertexNormals();
  return g;
}
