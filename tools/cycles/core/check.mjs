import assert from 'node:assert/strict';
import { closeSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { crc32 } from 'node:zlib';
import { Matrix4 } from 'three';
import { format } from './index.mjs';
import { fileSize, readAttribute } from './archive.mjs';
import { boundsOf, collectStats, finite, placedBounds } from './geometry.mjs';
import { checkWater } from './water.mjs';

export function sameNumbers(a, b, label) {
  assert.ok(a?.length === b.length && a.every((v,i) => Math.abs(v-b[i]) <= 1e-6 * Math.max(1,Math.abs(b[i]))), label);
}

function inspectTexture(directory, t) {
  assert.match(t.file, /^[\w.-]+\.png$/);
  const bytes = readFileSync(join(directory, t.file));
  assert.equal(crc32(bytes), t.crc32, 'Damaged texture ' + t.file);
  assert.equal(bytes.readUInt32BE(16), t.width);
  assert.equal(bytes.readUInt32BE(20), t.height);
}

export function checkArchive(directory, { inspectMesh } = {}) {
  const files = new Map();
  try { return validate(directory, files, inspectMesh); }
  finally { for (const fd of files.values()) closeSync(fd); }
}

function validate(directory, files, inspectMesh) {
  const scene = JSON.parse(readFileSync(join(directory, 'scene.json'), 'utf8'));
  const { lens, light, meshes, geometries, materials, buffers, counts } = scene;
  assert.equal(scene.format, format);
  assert.equal(scene.axes, 'east up south');
  assert.equal(scene.units, 'metres');
  assert.ok(statSync(join(directory, 'cycles_renderer.py')).size > 0, 'Missing Cycles loader');
  finite([...lens.matrix,...lens.projection,...lens.eye,...lens.target,...lens.size,
    lens.fovY,lens.portraitFovY,lens.near,lens.far,lens.focus,lens.aperture], 'camera');
  assert.ok(lens.size.length===2 && lens.size.every(x=>Number.isSafeInteger(x) && x>0));
  assert.ok(lens.near>0 && lens.far>lens.near && lens.focus>0 && lens.aperture>=0);
  assert.ok([lens.fovY,lens.portraitFovY].every(f=>f>0 && f<180));
  sameNumbers(lens.matrix.slice(12,15),lens.eye,'Camera position');
  const [w,h] = lens.size, inv = 1/Math.tan((w<h ? lens.portraitFovY : lens.fovY)*Math.PI/360);
  sameNumbers([lens.projection[5],lens.projection[8],lens.projection[9]],[inv,0,0],'Camera projection');
  assert.ok(Math.abs(inv/lens.projection[0]*h-w)<=1,'Camera aspect');
  finite([...light.direction,...light.color,...light.cloudColor,light.energy,light.angularDiameter,
    light.turbidity,light.clouds,light.clear,light.skyStrength,light.altitude], 'sky');
  assert.ok(light.direction[1]>0 && Math.abs(Math.hypot(...light.direction)-1)<1e-6, 'Sun direction');
  const {grade, weather} = scene;
  finite([grade.exposure,grade.kelvin,grade.haze,grade.hazeStart,...grade.air], 'grade');
  finite([weather.rain,weather.moss,...weather.wind], 'weather');
  if (scene.field) inspectTexture(directory, scene.field);
  for (const [i, b] of buffers.entries()) {
    assert.equal(b.file, 'mesh-' + String(i).padStart(3,'0') + '.bin');
    assert.equal(statSync(join(directory,b.file)).size, b.bytes);
    assert.ok(b.bytes > 0 && b.bytes <= fileSize);
  }
  for (const [name,m] of Object.entries(materials)) {
    assert.ok(name && m.color.length === 3);
    finite([...m.color,m.roughness,m.metallic,m.opacity], name);
    for (const slot of ['map','normalMap','roughnessMap','alphaMap']) if (m[slot]) inspectTexture(directory,m[slot]);
  }
  function load(a, width, count, label, type = 'f32') {
    assert.equal(a.width, width, label);
    assert.equal(a.count, count, label);
    assert.equal(a.type, type, label);
    const data = readAttribute(directory, buffers, a, files);
    finite(data, label);
    return data;
  }
  const water = new Map();
  for (const mesh of meshes) {
    const holes = materials[mesh.material]?.holes;
    if (holes !== undefined) water.set(mesh.geometry,holes);
  }
  for (const [i, g] of geometries.entries()) {
    const n = g.position.count;
    const p = load(g.position,3,n,'position');
    sameNumbers(boundsOf(p),g.bounds,'Invalid geometry bounds ' + i);
    const ix = load(g.index,3,g.index.count,'triangles','u32');
    if (water.has(i)) checkWater(p,ix,water.get(i));
    const normals = load(g.normal,3,n,'normal');
    for (let k = 0; k < ix.length; k++) {
      const j = ix[k];
      if (j >= n) throw new Error('Bad vertex index in geometry ' + i);
      const n2 = normals[3*j]**2 + normals[3*j+1]**2 + normals[3*j+2]**2;
      if (n2 < 1e-12 || n2 > 4) throw new Error('Invalid normal in geometry ' + i);
    }
    for (const key of ['uv','wear','color','masonry']) if (g[key]) {
      const width = g[key].width;
      assert.ok(({ color: [3,4], uv: [2], wear: [2,3], masonry:[3] })[key].includes(width), 'Bad ' + key + ' layout');
      load(g[key],width,n,key);
    }
  }
  const pose = new Matrix4(), used = new Set();
  for (const m of meshes) {
    assert.ok(geometries[m.geometry], 'Missing geometry');
    used.add(m.geometry);
    assert.ok(Object.hasOwn(materials,m.material), 'Missing material ' + m.material);
    const g = geometries[m.geometry];
    if (materials[m.material].vertexColors) assert.ok(g.color, 'Missing vertex paint for ' + m.material);
    if (materials[m.material].kind === 'leadedGlass') assert.ok(g.uv, 'Missing glazing UVs for ' + m.material);
    assert.equal(m.world.length,16);
    finite(m.world, m.part);
    assert.ok(Math.abs(pose.fromArray(m.world).determinant()) > 1e-15);
    let list;
    if (m.instances) {
      const {matrix,color,state} = m.instances;
      list = load(matrix,16,matrix.count,'instances');
      for (let i=0; i<list.length; i+=16) {
        if (list[i+3] || list[i+7] || list[i+11] || list[i+15] !== 1 ||
            Math.abs(pose.fromArray(list,i).determinant()) < 1e-18) throw new Error('Invalid transform in ' + m.part);
      }
      if (color) load(color,3,matrix.count,'instance colour');
      if (state) load(state,2,matrix.count,'instance state');
    }
    inspectMesh?.(m,g,list);
    sameNumbers(m.bounds, placedBounds(geometries[m.geometry].bounds,m.world,list), 'Invalid placement bounds ' + m.part);
  }
  assert.equal(used.size, geometries.length, 'Orphan meshes');
  assert.deepEqual(collectStats(geometries, meshes), counts);
  return scene;
}
