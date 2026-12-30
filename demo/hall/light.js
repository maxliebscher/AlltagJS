import * as T from 'three'
import { indirectShader } from './indirect.js'

// The portable bake takes this incident sun before the live colour grade.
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
// The upper timbers see the lit boards, the far brickwork the sky through
// the roof slots. Keep both terms off the bench and the contact shadows.
vec3 roomBounce(vec3 p, vec3 n, vec3 light) {
  float upper = smoothstep(2.4, 6.8, p.y);
  float west = 1.0 - smoothstep(-8.0, 14.0, p.x);
  float rear = 1.0 - smoothstep(-33.0, -8.0, p.z);
  vec3 boards = vec3(0.103, 0.083, 0.057) * upper * (0.50 + 0.50 * west) * (0.60 - 0.40*n.y);
  vec3 sky = vec3(0.023, 0.030, 0.044) * rear * (0.65 + 0.35*n.z);
  // Slightly less overhead fill keeps the long pattern on the boards.
  return light * vec3(0.762, 0.90, 1.155) * (1.0 - 0.095*max(n.y,0.0)) + boards + sky;
}

// A broad aperture mask for a short path integral of suspended dust.
// The window spacing and the slope of each shaft match throughWindows.
float sunDust(vec3 p) {
  float reach = max(0.0, p.x + 11.02);
  vec2 hit = p.zy + reach * vec2(-0.213, 0.397);
  vec2 offset = vec2(abs(mod(hit.x, 5.0) - 2.5), abs(hit.y - 5.46));
  vec2 pane = 1.0 - smoothstep(vec2(1.05, 2.95), vec2(2.45, 4.1), offset);
  return pane.x * pane.y * exp2(-0.32*reach) * smoothstep(-18.0, -10.0, p.z);
}
`

const air=/* glsl */`
  float Y = max(0.0, dot(outgoingLight, vec3(0.2126, 0.7152, 0.0722)));
  // Half a stop at middle grey. Roll off before the white paper and the
  // reflection of the windows. Leave the deepest contact blacks in place.
  float gain = 1.0 + 0.414214 * smoothstep(0.0, 0.054, Y) * (1.0 - smoothstep(0.20, 1.0, Y));
  outgoingLight *= gain * pow(max(0.035, Y / 0.18), 0.155);
  vec3 ray = hallPoint - cameraPosition;
  float shaft = sunDust(cameraPosition + ray * 0.35)
              + sunDust(cameraPosition + ray * 0.67)
              + sunDust(cameraPosition + ray * 0.91);
  outgoingLight += vec3(0.00068, 0.00063, 0.00053) * min(26.0, length(ray)) * shaft;
  // Late sun on oiled boards: warmer, with a little more colour.
  float grey = dot(outgoingLight, vec3(0.2126, 0.7152, 0.0722));
  outgoingLight = max(vec3(0.0), mix(vec3(grey), outgoingLight, 1.32)) * vec3(1.07, 1.0, 0.80);
`

const polish={'alltag.brass':.29,'alltag.enamel':.235,'alltag.glass':.145,'alltag.window':.115}

export function lightFinish(material,bounce,focus) {
  if (!material.isMeshStandardMaterial) return
  if (polish[material.name]) material.roughness=Math.min(material.roughness,polish[material.name])
  // Keep the room capture for specular highlights. Adding its diffuse
  // convolution as well as the aperture lighting bleaches the entire hall.
  if (bounce?.map) material.userData.bounceMap=bounce.map
  material.onBeforeCompile=shader=>{
    const indirect=indirectShader(shader,bounce)
    const light=T.ShaderChunk.lights_fragment_begin.replace('getDirectionalLightInfo( directionalLight, directLight );',
      'getDirectionalLightInfo( directionalLight, directLight ); directLight.color *= windowLight;')
    shader.fragmentShader=roomLight+shader.fragmentShader
      .replace('#include <lights_fragment_begin>',
        'vec3 hallPoint = cameraPosition - vViewPosition * mat3(viewMatrix);\nvec3 windowLight = vec3(1.48,1.224,0.936) * throughWindows(hallPoint);\n'+light)
      .replace('#include <lights_fragment_maps>',`
        #include <lights_fragment_maps>
        vec3 hallNormal = normal * mat3(viewMatrix);
        iblIrradiance = PI * roomBounce(hallPoint, hallNormal, ${indirect});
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
  // The pane seen in the opening view is exposed for the eye. Preserve
  // greater sky radiance in the HDR capture for brass, enamel and glass.
  const pane=scene.getObjectByName('room/pane').material
  const sky=pane.color.clone(),outside=scene.background
  if (fp16) {
    pane.color.multiplyScalar(2.35)
    scene.background=outside.clone().multiplyScalar(1.9) // open entrance, opposite the gears
  }
  try {probe.update(renderer,scene)} finally {
    pane.color.copy(sky)
    scene.background=outside
    for (const [mesh,mat] of originals) mesh.material=mat
    for (const m of finishes.values()) m.dispose()
  }
  scene.environment=target.texture
  scene.environmentIntensity=fp16?1.12:1.38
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
