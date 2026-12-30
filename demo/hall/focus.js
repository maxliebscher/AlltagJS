import { CanvasTexture, Vector2 } from 'three'

// The workbench uses the existing locked typewriter lens. Capture an empty
// bench once per visit/resize, then defocus only distant fragments of the
// original hall. The model stays sharp at every angle, including thin wires.
export function benchFocus() {
  const size={value:new Vector2()},image={value:null}
  function clear() {
    size.value.set(0,0)
    image.value?.dispose()
    image.value=null
  }
  function capture(renderer,scene,camera,root) {
    const source=renderer.domElement
    if (size.value.x===source.width&&size.value.y===source.height) return false
    clear()
    const plate=document.createElement('canvas')
    plate.width=Math.ceil(source.width/2)
    plate.height=Math.ceil(source.height/2)
    const ctx=plate.getContext('2d',{alpha:false})
    if (!ctx) return false
    root.visible=false
    try {
      renderer.shadowMap.needsUpdate=true
      renderer.render(scene,camera)
      ctx.drawImage(source,0,0,plate.width,plate.height)
    } finally {root.visible=true}
    image.value=new CanvasTexture(plate)
    size.value.set(source.width,source.height)
    return true
  }
  function install(shader) {
    shader.uniforms.benchSize=size
    shader.uniforms.benchStill=image
    shader.fragmentShader='uniform vec2 benchSize;\nuniform sampler2D benchStill;\n'+shader.fragmentShader
      .replace('#include <fog_fragment>',`#include <fog_fragment>
        if (benchSize.x>0.0) {
          float away = smoothstep(0.27,0.70,length(hallPoint.xz-vec2(-1.668,10.206)));
          vec2 uv = gl_FragCoord.xy / benchSize;
          float lod = log2(max(1.0, min(benchSize.x,benchSize.y)*0.0045));
          vec2 d = vec2(0.6) * exp2(lod) / benchSize;
          vec3 b = textureLod(benchStill,uv+d,lod).rgb + textureLod(benchStill,uv-d,lod).rgb
                 + textureLod(benchStill,uv+vec2(-d.x,d.y),lod).rgb
                 + textureLod(benchStill,uv+vec2(d.x,-d.y),lod).rgb;
          gl_FragColor.rgb = mix(gl_FragColor.rgb,b*0.195,away);
        }`)
  }
  return {capture,clear,install}
}
