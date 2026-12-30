import * as T from 'three'

// Review lighting, before the Cycles lightmaps. One fixed light-space
// projection covers the playable aisle. Moving the eye never invalidates it.
export function daylight(scene,shadowSize) {
  scene.background=new T.Color(0xdce9f2)
  scene.fog=new T.FogExp2(0x78818d,.014)
  const sun=new T.DirectionalLight(new T.Color().setRGB(1,.846,.665),4.8)
  sun.target.position.set(0,1.2,0)
  sun.position.set(-1,.397,-.213).normalize().multiplyScalar(36).add(sun.target.position)
  sun.castShadow=true
  sun.shadow.mapSize.set(shadowSize,shadowSize)
  sun.shadow.bias=-.000067
  sun.shadow.normalBias=7.6/shadowSize
  sun.shadow.radius=shadowSize/1100
  Object.assign(sun.shadow.camera,{left:-18,right:18,bottom:-11,top:11,near:1,far:74})
  sun.shadow.camera.updateProjectionMatrix()
  const sky=new T.HemisphereLight(0xd6e8ff,0xd1a686,1.12)
  const gate=new T.DirectionalLight(0xfff3e7,.96)
  gate.position.set(1,3.8,6)
  const desk=new T.PointLight(0xffc578,.155,.93,2)
  desk.position.set(-1.04,1.396,.792)
  const lantern=new T.PointLight(0xffac55,.064,.56,2)
  lantern.position.set(-2.045,1.198,10.448)
  scene.add(sun,sun.target,sky,gate,desk,lantern)
  const glass=new T.MeshStandardMaterial({color:0x148461,emissive:0x138058,emissiveIntensity:.75,roughness:.22})
  glass.name='hall.greenGlass'
  let target
  function reflect(renderer) {
    // Capture the actual windows, roof and counters once. Three prefilters
    // this local cube for each material's roughness. No external HDR asset.
    const fp16=renderer.extensions.has('EXT_color_buffer_float')
    target=new T.WebGLCubeRenderTarget(128,{type:fp16?T.HalfFloatType:T.UnsignedByteType})
    const probe=new T.CubeCamera(.09,76,target)
    probe.position.set(.03,1.61,7.36)
    probe.update(renderer,scene)
    scene.environment=target.texture
    scene.environmentIntensity=fp16?.83:1.04
  }
  return {sun,glass,reflect,dispose(){
    scene.environment=null
    target?.dispose()
    glass.dispose()
    sun.shadow.dispose()
  }}
}
