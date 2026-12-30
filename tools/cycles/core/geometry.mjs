import { Box3, Matrix4, Vector3 } from 'three';
import { writeTexture } from './archive.mjs';

// Positions, normals and column-major transforms stay in Three's original
// metre space. The importer rotates both the site and the camera.
export function floats(attr, count = attr.count) {
  const size = attr.itemSize;
  if (!attr.isInterleavedBufferAttribute && attr.array instanceof Float32Array && !attr.normalized) {
    return attr.array.subarray(0, count * size);
  }
  const out = new Float32Array(count * size);
  for (let i = 0; i < count; i++) for (let k = 0; k < size; k++) out[i * size + k] = attr.getComponent(i, k);
  return out;
}

// A merged building may contain dozens of material groups. Write only
// the vertices referenced by each group, preserving splits at UV seams.
// Re-index the private triangle list without touching the source mesh.
function groupReader(index, count) {
  const local = new Uint32Array(count), original = new Uint32Array(Math.min(count,index.length));
  let n = 0;
  for (let i=0; i<index.length; i++) {
    const j = index[i];
    if (!local[j]) {
      original[n++] = j;
      local[j] = n;
    }
    index[i] = local[j]-1;
  }
  return attr => {
    const w=attr.itemSize, result=new Float32Array(w*n);
    for (let i=0; i<n; i++) for (let k=0; k<w; k++) result[i*w+k]=attr.getComponent(original[i],k);
    return result;
  };
}

// Static parts may repeat a triangle with different indices, UVs,
// winding or a different starting corner. Resolve hash collisions against
// the actual positions. Keep the recessed mortar behind the ashlar.
export function triangles(geometry, p, audit) {
  const ix = geometry.index?.array;
  const start = geometry.drawRange.start, end = Math.min(ix?.length ?? p.length / 3, start + geometry.drawRange.count);
  if ((end - start) % 3) throw new Error('Invalid triangle range');
  const indices = new Uint32Array(end - start);
  const keys = new Uint32Array(p.buffer, p.byteOffset, p.length);
  const bits = i => p[i] === 0 ? 0 : keys[i]; // +0 and -0 are the same corner
  const hash = i => Math.imul(bits(i), 73856093) ^ Math.imul(bits(i+1), 19349663) ^ Math.imul(bits(i+2), 83492791);
  const slots = new Uint32Array(2 ** Math.ceil(Math.log2(Math.max(4, (end - start) * .68))));
  const match = (i, j) => p[i] === p[3*j] && p[i+1] === p[3*j+1] && p[i+2] === p[3*j+2];
  const corner = (i, j) => match(i, indices[j]) || match(i, indices[j+1]) || match(i, indices[j+2]);
  let n = 0;
  outer: for (let i = start; i < end; i += 3) {
    const a = 3 * (ix ? ix[i] : i), b = 3 * (ix ? ix[i+1] : i+1), c = 3 * (ix ? ix[i+2] : i+2);
    const x = p[b]-p[a], y = p[b+1]-p[a+1], z = p[b+2]-p[a+2];
    const u = p[c]-p[a], v = p[c+1]-p[a+1], w = p[c+2]-p[a+2];
    const len = (y*w-z*v)**2 + (z*u-x*w)**2 + (x*v-y*u)**2;
    if (!Number.isFinite(len)) throw new Error('Bad vertex or index');
    if (len < 1e-26) { audit.degenerate++; continue; }
    let h = hash(a) + hash(b) + hash(c) | 0;
    h = Math.imul(h ^ h >>> 16, 0x7feb352d);
    let at = (h ^ h >>> 15) & (slots.length - 1);
    while (slots[at]) {
      const j = slots[at] - 1;
      if (corner(a,j) && corner(b,j) && corner(c,j)) { audit.duplicates++; continue outer; }
      at = (at + 1) & (slots.length - 1);
    }
    slots[at] = n + 1;
    indices[n++] = a / 3;
    indices[n++] = b / 3;
    indices[n++] = c / 3;
  }
  return indices.subarray(0, n);
}

export const finite = (values, id) => {
  for (let i = 0; i < values.length; i++) if (!Number.isFinite(values[i])) throw new Error(`Non-finite ${id}[${i}]`);
};

// A few degenerate source fan tips share zero normals with valid faces.
// Only repair those corners. Leave all deliberately smooth normals intact.
// Record when the Blender face normal reproduces every exported corner.
export function normalsFor(source, p, index, audit) {
  let normals = source, flat = true;
  for (let j = 0; j < index.length; j += 3) {
    const a = index[j]*3, b = index[j+1]*3, c = index[j+2]*3;
    const x = p[b]-p[a], y = p[b+1]-p[a+1], z = p[b+2]-p[a+2];
    const u = p[c]-p[a], v = p[c+1]-p[a+1], w = p[c+2]-p[a+2];
    const nx = y*w-z*v, ny = z*u-x*w, nz = x*v-y*u;
    const area2 = nx*nx + ny*ny + nz*nz;
    for (let corner = j; corner < j+3; corner++) {
      const i = index[corner]*3;
      const len2 = normals[i]**2 + normals[i+1]**2 + normals[i+2]**2;
      if (len2 < 1e-12) {
        if (normals === source) normals = source.slice();
        const len = Math.sqrt(area2);
        normals[i] = nx/len;
        normals[i+1] = ny/len;
        normals[i+2] = nz/len;
        audit.repairedNormals++;
      } else if (flat) {
        const dot = nx*normals[i] + ny*normals[i+1] + nz*normals[i+2];
        if (dot <= 0 || dot*dot < .99997*area2*len2 ||
            normals[i] !== normals[a] || normals[i+1] !== normals[a+1] || normals[i+2] !== normals[a+2]) flat = false;
      }
    }
  }
  return { normals, flat };
}

export function boundsOf(p) {
  const box = new Box3(), v = new Vector3();
  for (let i = 0; i < p.length; i += 3) box.expandByPoint(v.fromArray(p, i));
  return [...box.min.toArray(), ...box.max.toArray()];
}

export function placedBounds(bounds, world, matrices) {
  const base = new Box3(new Vector3(...bounds), new Vector3().fromArray(bounds, 3));
  const dest = new Box3(), temp = new Box3(), matrix = new Matrix4(), pose = new Matrix4().fromArray(world);
  if (!matrices) dest.copy(base).applyMatrix4(pose);
  else for (let i = 0; i < matrices.length; i += 16) {
    matrix.fromArray(matrices, i).premultiply(pose);
    dest.union(temp.copy(base).applyMatrix4(matrix));
  }
  return [...dest.min.toArray(), ...dest.max.toArray()];
}

export function collectStats(geometries, meshes) {
  const all = new Box3(), v = new Vector3();
  const stats = { meshes: meshes.length, geometries: geometries.length, vertices: 0, triangles: 0,
    instances: 0, placedTriangles: 0, parts: {} };
  for (const g of geometries) {
    stats.vertices += g.position.count;
    stats.triangles += g.index.count;
  }
  for (const m of meshes) {
    const count = m.instances?.matrix.count ?? 1;
    if (m.instances) stats.instances += count;
    const n = geometries[m.geometry].index.count * count;
    stats.placedTriangles += n;
    if (!Object.hasOwn(stats.parts,m.part)) Object.defineProperty(stats.parts,m.part,{value:0,writable:true,enumerable:true});
    stats.parts[m.part] += n;
    all.expandByPoint(v.fromArray(m.bounds));
    all.expandByPoint(v.fromArray(m.bounds, 3));
  }
  stats.bounds = [...all.min.toArray(), ...all.max.toArray()];
  return stats;
}

export function sceneWriter(directory, file, palette = {}, adapter = {}) {
  const geometries = [], meshes = [], materials = Object.create(null), audit = { degenerate: 0, duplicates: 0, repairedNormals: 0 };
  const shared = new WeakMap(), maps = new Map(), names = new Map();
  for (const [k,d] of Object.entries(Object.getOwnPropertyDescriptors(palette))) {
    if (d.value?.isMaterial) names.set(d.value, k);
  }

  // A palette name is optional. Do not silently combine distinct materials
  // with the same display name (common after importing several GLBs).
  const groupRanges = new WeakMap(), groups = new WeakSet(), generatedNormals = new WeakMap();
  function material(mesh) {
    const m = mesh.material;
    const def = adapter.material?.(mesh, names.get(m)) ?? {};
    if (!def.name && !names.has(m)) {
      let name = m.name || 'material';
      for (let i=2; Object.hasOwn(materials,name); i++) name = (m.name || 'material') + '-' + i;
      names.set(m,name);
    }
    const name = def.name || names.get(m);
    if (Object.hasOwn(materials,name)) return name;
    if (m.isShaderMaterial && !def.kind) throw new Error('Provide a surface for shader ' + name);
    const info = materials[name] = {
      kind: def.kind ?? ((m.transmission ?? 0) > .9 ? 'glass' : 'standard'),
      color: m.color?.toArray() ?? [1,1,1], roughness: m.roughness ?? .6, metallic: m.metalness ?? 0,
      opacity: m.opacity, vertexColors: m.vertexColors, doubleSided: m.side === 2, transparent: m.transparent,
      alphaTest: m.alphaTest, normalScale: m.normalScale?.toArray(), ...def,
    };
    delete info.name;
    for (const slot of ['map', 'normalMap', 'roughnessMap', 'alphaMap']) {
      const t = m[slot];
      if (!t || info[slot]) continue;
      if (!maps.has(t)) {
        const stem = name.replace(/[^\w.-]/g, '_').slice(0,52);
        maps.set(t, writeTexture(directory, 'map-' + maps.size + '-' + stem + '-' + slot, t));
      }
      info[slot] = maps.get(t);
    }
    finite([...info.color,info.roughness,info.metallic,info.opacity],name);
    return name;
  }
  function attribute(data, width, id) {
    finite(data, id);
    return file.store(data, width);
  }
  function geometry(g, id) {
    if (shared.has(g)) return shared.get(g);
    const source = floats(g.attributes.position), index = triangles(g, source, audit);
    if (!index.length) return null;
    const attrs = g.attributes;
    if (!attrs.normal && !generatedNormals.has(attrs)) {
      const copy = Object.assign(Object.create(g), { attributes:{...attrs} });
      copy.computeVertexNormals();
      generatedNormals.set(attrs,copy.attributes.normal);
    }
    const read = groups.has(g) ? groupReader(index,attrs.position.count) : floats;
    const p = groups.has(g) ? read(attrs.position) : source;
    const { normals, flat } = normalsFor(read(attrs.normal ?? generatedNormals.get(attrs)), p, index, audit);
    const record = { bounds: boundsOf(p), index: file.store(index, 3), flat };
    for (const key of ['position', 'normal', 'uv', 'color', 'wear', 'masonry']) {
      const a = attrs[key] ?? (key === 'normal' && generatedNormals.get(attrs));
      if (!a) continue;
      if (a.count !== g.attributes.position.count || a.isInstancedBufferAttribute) throw new Error(`Bad ${id}/${key}`);
      record[key] = attribute(key === 'position' ? p : key === 'normal' ? normals : read(a), a.itemSize, id + '/' + key);
    }
    const idx = geometries.push(record) - 1;
    shared.set(g, idx);
    return idx;
  }
  function add(mesh) {
    const part = mesh.userData.part || mesh.name || 'mesh', evidence = mesh.userData.evidence;
    if (adapter.filter && !adapter.filter(mesh)) return;
    if (mesh.isSkinnedMesh) throw new Error('Bake skinned meshes before export: ' + part);
    if (Array.isArray(mesh.material)) {
      const g = mesh.geometry;
      if (!g.groups.length) throw new Error('Missing material groups for ' + part);
      if (!groupRanges.has(g)) groupRanges.set(g,new Map());
      const ranges = groupRanges.get(g);
      for (const group of g.groups) {
        const start = Math.max(group.start, g.drawRange.start);
        const end = Math.min(group.start + group.count, g.drawRange.start + g.drawRange.count);
        const material = mesh.material[group.materialIndex];
        if (!material) throw new Error('Missing material for ' + part);
        if (!material.visible || !material.colorWrite || start >= end) continue;
        if (!ranges.has(group)) {
          const subset = Object.assign(Object.create(g), { drawRange: {start, count:end-start} });
          groups.add(subset);
          ranges.set(group, subset);
        }
        add(Object.assign(Object.create(mesh), { geometry:ranges.get(group), material }));
      }
      return;
    }
    if (mesh.isInstancedMesh && !mesh.count) return;
    if (!mesh.material?.isMaterial || !mesh.material.visible || !mesh.material.colorWrite) throw new Error('Missing material for ' + part);
    const gid = geometry(mesh.geometry, part);
    if (gid === null) return;
    const mat = material(mesh), world = mesh.matrixWorld.toArray();
    finite(world, part);
    const item = { part, evidence, geometry: gid, material: mat, world };
    const motion = mesh.userData.motion ?? mesh.material.userData.motion;
    if (motion) item.motion = motion;
    let matrices;
    if (mesh.isInstancedMesh) {
      matrices = floats(mesh.instanceMatrix, mesh.count);
      item.instances = { matrix: attribute(matrices, 16, part + '/matrix') };
      if (mesh.instanceColor) item.instances.color = attribute(floats(mesh.instanceColor, mesh.count), 3, part + '/tint');
      const state = adapter.state?.(mesh) ?? mesh.geometry.attributes.instanceState;
      if (state) item.instances.state = attribute(floats(state, mesh.count), state.itemSize, part + '/state');
    }
    item.bounds = placedBounds(geometries[gid].bounds, world, matrices);
    meshes.push(item);
  }
  function addTree(root) {
    root.updateWorldMatrix(true, true);
    function visit(node, nearest=false) {
      if (!node.visible && !nearest) return;
      if (node.isMesh && node.material?.visible !== false && node.material?.colorWrite !== false) add(node);
      if (node.isLOD && node.levels.length) {
        visit(node.levels[0].object, true);
        for (const child of node.children) if (!node.levels.some(l=>l.object===child)) visit(child);
      } else {
        for (const child of node.children) visit(child);
      }
    }
    visit(root);
  }
  return { add, addTree, geometries, meshes, materials, audit };
}
