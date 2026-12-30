// Reusable CPU archive writer. No renderer, canvas, scene singleton or server.
import { copyFileSync, mkdirSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Vector3 } from 'three';
import { archive } from './archive.mjs';
import { collectStats, sceneWriter } from './geometry.mjs';

export { writeTexture } from './archive.mjs';
export const format = 'three-cycles-1';

export function lensFor(camera, { size, target, focus, aperture = 0, fovY, portraitFovY } = {}) {
  if (!camera?.isPerspectiveCamera || camera.view?.enabled || camera.filmOffset) {
    throw new Error('Provide a centred Three.js PerspectiveCamera');
  }
  if (!size) size = [Math.round(camera.aspect * 1440),1440];
  const aspect = size[0] / size[1];
  if (Math.abs(camera.aspect - aspect) > 1/size[1]) throw new Error('Camera aspect and image size disagree');
  camera.updateProjectionMatrix();
  camera.updateWorldMatrix(true,false);
  const eye = camera.getWorldPosition(new Vector3());
  const aim = target ?? camera.getWorldDirection(new Vector3()).multiplyScalar(focus ?? camera.focus).add(eye);
  return {
    matrix: camera.matrixWorld.toArray(), eye: eye.toArray(), target: aim.toArray(), focus: focus ?? eye.distanceTo(aim),
    aperture, size, fovY: fovY ?? camera.getEffectiveFOV(), portraitFovY: portraitFovY ?? camera.getEffectiveFOV(),
    near: camera.near, far: camera.far, projection: camera.projectionMatrix.toArray(),
  };
}

export function sunlight(direction, settings = {}) {
  const incoming = new Vector3().fromArray(direction).normalize();
  if (!(incoming.y > 0)) throw new Error('Sun direction must point from the surface toward the sun');
  return {
    color: [1,.84,.64], energy: 7, angularDiameter: .00930, turbidity: 2.4, clouds: .38,
    clear: .14, cloudColor: [1.55,1.56,1.57], skyStrength: .72, altitude: 0,
    ...settings, direction: incoming.toArray(),
  };
}

// A generator can push a part and release it immediately. For scenes
// already in memory use exportScene instead.
export function beginScene(directory, { palette, material, state, filter } = {}) {
  mkdirSync(directory,{recursive:true});
  const file = archive(directory);
  const writer = sceneWriter(directory,file,palette,{material,state,filter});
  const finish = ({view='still',lens,light,camera,framing,grade,weather,...metadata}) => {
    file.close();
    const { geometries, meshes, materials, audit } = writer;
    if (!meshes.length) throw new Error('Cannot render an empty scene');
    const scene = {
      ...metadata, format, view, units:'metres', axes:'east up south',
      lens: lens ?? lensFor(camera,framing), light: light ?? sunlight([.6,.6,.35]),
      grade: { exposure:0, kelvin:6500, haze:.00024, hazeStart:32, air:[.38,.45,.57], ...grade },
      weather: { rain:.7, moss:.8, wind:[.8,.6], ...weather },
      buffers:file.buffers, materials, geometries, meshes, counts:collectStats(geometries,meshes), audit,
    };
    // Each directory carries the exact offline loader that understands it.
    copyFileSync(new URL('./render.py',import.meta.url),join(directory,'cycles_renderer.py'));
    writeFileSync(join(directory,'.scene.tmp'),JSON.stringify(scene)+'\n');
    renameSync(join(directory,'.scene.tmp'),join(directory,'scene.json'));
    return scene;
  };
  return { ...writer, finish, close:file.close };
}

export function exportScene(directory, {root, palette, material, state, filter, ...settings}) {
  const out = beginScene(directory,{palette, material, state, filter});
  try {
    out.addTree(root);
    return out.finish(settings);
  } finally { out.close(); }
}
