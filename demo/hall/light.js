import * as T from 'three'
import { indirectShader } from './indirect.js'

// Linear radiance of a white diffuse surface. The same sun and white point
// are used by the portable bake. Only this room uses the lighting override.
export const sunDirection=[-1,.397,-.213],sunColour=[1,.872,.714],sunPower=6.12
export const exposure=1.46

// The sky is visible through three different apertures. Boards give the
// underside of the tram and trusses a warmer, softer return. Positions and
// directions here are in the same Y-up metres as the film.
const roomLight=/* glsl */`
// Convolve the west wall's repeated ironwork with the solar disc. The
// window pattern softens across the aisle, but contact shadows stay sharp.
float sash(float d, float halfWidth, float pen) {
  return 1.0 - smoothstep(-pen, pen, d+halfWidth) + smoothstep(-pen, pen, d-halfWidth);
}
float throughWindows(vec3 p) {
  float reach = max(0.0, p.x + 11.02);
  vec2 hit = p.zy + reach * vec2(-0.213, 0.397);
  vec2 offset = vec2(abs(mod(hit.x, 5.0) - 2.5), abs(hit.y - 5.46));
  float pen = 0.012 + 0.021 * reach;
  vec2 gate = 1.0 - smoothstep(vec2(1.84,3.66)-pen, vec2(1.84,3.66)+pen, offset);
  vec2 bar = abs(mod(offset,vec2(0.63,0.8266667))-vec2(0.0,0.4133333));
  float vertical = sash(min(bar.x,0.63-bar.x), offset.x<0.315?0.0465:0.0195, pen);
  float horizontal = sash(bar.y, abs(offset.y-1.24)<0.413?0.0445:0.0225, pen);
  float side = gate.x * gate.y * vertical * horizontal;
  return mix(side,1.0,smoothstep(10.3,10.6,hit.y)) * smoothstep(-18.0,-10.0,p.z);
}
vec3 windowFill(vec3 p, vec3 n) {
  float west = 1.0 - smoothstep(-10.8, 12.0, p.x);
  float nearDoor = smoothstep(-13.0, 14.0, p.z);
  float bay = 1.0 - smoothstep(0.9, 2.45, abs(mod(p.z, 5.0) - 2.5));
  float skylight = (0.67 + 0.33 * bay) * smoothstep(-16.0, -4.0, p.z);
  float side = max(0.0, dot(n, vec3(-0.94, 0.34, 0.04)));
  float door = max(0.0, dot(n, vec3(0.08, 0.30, 0.95)));
  float top = max(0.0, n.y);
  float bounce = 0.54 - 0.44 * n.y;
  vec3 fill = vec3(0.072, 0.088, 0.111);
  fill += vec3(0.144, 0.177, 0.235) * top * skylight;
  fill += vec3(0.56, 0.68, 0.83) * side * (0.17 + 0.83 * west) * (0.84 + 0.16 * bay);
  fill += vec3(0.275, 0.283, 0.302) * door * (0.24 + 0.76 * nearDoor);
  fill += vec3(0.206, 0.145, 0.101) * bounce * (0.43 + 0.57 * nearDoor);
  return fill * (0.36 + 0.64 * smoothstep(-26.0, -4.0, p.z));
}
`

// A very light veil along the west bays. No transparent polygons or
// animated noise. At a workbench the path through the air tends to zero.
const air=/* glsl */`
  vec3 shaft = mix(cameraPosition, hallPoint, 0.76);
  float glassZ = shaft.z - 0.213 * (shaft.x + 11.09);
  float beam = 1.0 - smoothstep(0.84, 2.5, abs(mod(glassZ, 5.0) - 2.5));
  float pathLight = smoothstep(1.0, 25.0, length(vViewPosition)) *
    (1.0 - smoothstep(-11.0, 4.0, shaft.x));
  // A slightly steeper middle section to match the contrast of the film.
  float mid = max(0.035, dot(outgoingLight, vec3(0.2126, 0.7152, 0.0722)) / 0.18);
  outgoingLight *= pow(mid, 0.155);
  outgoingLight += vec3(0.007, 0.008, 0.009) * pathLight * (0.55 + 0.45 * beam);
`

export function lightFinish(material,bounce,focus) {
  if (!material.isMeshStandardMaterial) return
  // Keep the room capture for specular highlights. Adding its diffuse
  // convolution as well as the aperture lighting bleaches the entire hall.
  if (bounce?.map) material.userData.bounceMap=bounce.map
  material.onBeforeCompile=shader=>{
    const indirect=indirectShader(shader,bounce)
    const light=T.ShaderChunk.lights_fragment_begin.replace('getDirectionalLightInfo( directionalLight, directLight );',
      'getDirectionalLightInfo( directionalLight, directLight ); directLight.color *= windowLight;')
    shader.fragmentShader=roomLight+shader.fragmentShader
      .replace('#include <lights_fragment_begin>',
        'vec3 hallPoint = cameraPosition - vViewPosition * mat3(viewMatrix);\nfloat windowLight = throughWindows(hallPoint);\n'+light)
      .replace('#include <lights_fragment_maps>',`
        #include <lights_fragment_maps>
        vec3 hallNormal = normal * mat3(viewMatrix);
        iblIrradiance = PI * ${indirect};
      `)
      .replace('#include <opaque_fragment>',air+'\n#include <opaque_fragment>')
    focus?.install(shader)
  }
  material.customProgramCacheKey=()=>'hall-light-'+(bounce?.mode??'windows')+(focus?'-focus':'')
}

// Capture the actual hall from the aisle. A simple radiance pass avoids
// compiling two sets of physical shaders and shadow variants during startup.
function reflection(renderer,scene) {
  const fp16=renderer.extensions.has('EXT_color_buffer_float')
  const target=new T.WebGLCubeRenderTarget(128,{type:fp16?T.HalfFloatType:T.UnsignedByteType})
  const probe=new T.CubeCamera(.09,76,target)
  probe.position.set(.03,1.61,7.36)
  const originals=new Map(),finishes=new Map()
  scene.traverseVisible(mesh=>{
    if (!mesh.isMesh||!mesh.material.isMeshStandardMaterial) return
    const mat=mesh.material
    originals.set(mesh,mat)
    if (!finishes.has(mat)) {
      const color=mat.color.clone().multiplyScalar(.43).add(mat.emissive.clone().multiplyScalar(mat.emissiveIntensity))
      finishes.set(mat,new T.MeshBasicMaterial({color,vertexColors:mat.vertexColors,side:mat.side,
        transparent:mat.transparent,opacity:mat.opacity,depthWrite:mat.depthWrite}))
    }
    mesh.material=finishes.get(mat)
  })
  try {probe.update(renderer,scene)} finally {
    for (const [mesh,mat] of originals) mesh.material=mat
    for (const m of finishes.values()) m.dispose()
  }
  scene.environment=target.texture
  scene.environmentIntensity=fp16?1.03:1.28
  return target
}

export function daylight(scene,shadowSize) {
  scene.background=new T.Color(0xdce9f2)
  scene.fog=new T.FogExp2(0x697b87,.0082)
  const sun=new T.DirectionalLight(new T.Color(...sunColour),sunPower)
  sun.target.position.set(0,1.2,0)
  sun.position.set(...sunDirection).normalize().multiplyScalar(36).add(sun.target.position)
  sun.castShadow=true
  sun.shadow.mapSize.set(shadowSize,shadowSize)
  sun.shadow.bias=-.000067
  sun.shadow.normalBias=7.6/shadowSize
  sun.shadow.radius=shadowSize/1500
  Object.assign(sun.shadow.camera,{left:-18,right:18,bottom:-11,top:11,near:1,far:74})
  sun.shadow.camera.updateProjectionMatrix()
  const desk=new T.PointLight(0xffc578,.155,.93,2)
  desk.position.set(-1.04,1.396,.792)
  const lantern=new T.PointLight(0xffac55,.064,.56,2)
  lantern.position.set(-2.045,1.198,10.448)
  scene.add(sun,sun.target,desk,lantern)
  const glass=new T.MeshStandardMaterial({color:0x148461,emissive:0x138058,emissiveIntensity:.75,roughness:.22})
  glass.name='hall.greenGlass'
  let target
  return {sun,glass,reflect(renderer){target=reflection(renderer,scene)},dispose(){
    scene.environment=null
    target?.dispose()
    glass.dispose()
    sun.shadow.dispose()
  }}
}
