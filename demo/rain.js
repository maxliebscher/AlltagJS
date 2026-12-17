import * as T from 'three'
import { Reflector } from 'three/addons/objects/Reflector.js'

// One bounded reflection target. Its coverage follows the joints in the
// paving and a tongue of runoff below the pump. The studio owns this pass.
export function film(deck,wet,mode) {
  const size=wet?12:4.22
  const landing=new T.Vector3()
  const mesh=new Reflector(new T.PlaneGeometry(size,size),{
    textureWidth:wet?768:384,textureHeight:wet?456:224,multisample:0,clipBias:.001,
    shader:{
      name:'Yard runoff',
      uniforms:{textureMatrix:{value:null},tDiffuse:{value:null},color:{value:null},
        landing:{value:landing},afterRain:{value:wet?1:0},tap:{value:mode==='yard'?1:0},span:{value:size}},
      vertexShader:`
        uniform mat4 textureMatrix;
        uniform float span;
        varying vec4 projected;
        varying vec2 ground;
        varying float viewCos;
        void main() {
          projected=textureMatrix*vec4(position,1.);
          ground=vec2(position.x,-position.y)+vec2(.73,-.47);
          vec4 view=modelViewMatrix*vec4(position,1.);
          viewCos=abs(dot(normalize(normalMatrix*normal),normalize(view.xyz)));
          gl_Position=projectionMatrix*view;
        }`,
      fragmentShader:`
        varying vec4 projected;
        varying vec2 ground;
        varying float viewCos;
        uniform sampler2D tDiffuse;
        uniform float afterRain, tap;
        uniform vec3 landing;
        float hash(vec2 p) {
          vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));
          q+=dot(q,q.yzx+33.33);
          return fract((q.x+q.y)*q.z);
        }
        float field(vec2 p) {
          vec2 cell=floor(p),u=fract(p);
          u=u*u*(3.-2.*u);
          return mix(mix(hash(cell),hash(cell+vec2(1.,0.)),u.x),
            mix(hash(cell+vec2(0.,1.)),hash(cell+vec2(1.)),u.x),u.y);
        }
        void main() {
          vec2 p=ground;
          float n=.52*field(p*2.7)+.27*field(p*7.7)+.15*field(p*29.)+.06*field(p*83.);
          float dribble=length((p-vec2(.75,-.69))*vec2(1.65,.83));
          float puddle=1.-smoothstep(.068,.135,dribble-.71*n);
          float runoff=1.-smoothstep(.018,.049,abs(p.x-.71-.069*sin(10.*p.y))-.063*n);
          runoff*=1.-smoothstep(.26,.66,p.y);
          float wetPatch=max(tap*max(puddle,runoff),afterRain*smoothstep(.39,.60,n));
          float reach=length((p-landing.xy)*vec2(.93,1.14));
          float edgeRadius=landing.z*(.6+.84*n);
          wetPatch=max(wetPatch,step(.001,landing.z)*(1.-smoothstep(edgeRadius*.77,edgeRadius+.003,reach)));
          if(wetPatch<.01) discard;
          vec2 paving=vec2(p.x/.27-.5*mod(floor(p.y/.172+.5),2.),p.y/.172);
          vec2 edge=abs(fract(paving+.5)-.5);
          float joint=smoothstep(.42,.49,max(edge.x,edge.y));
          vec2 distortion=vec2(field(p*60.)-.5,field(p.yx*52.)-.5)*.004;
          distortion+=vec2(field(p*9.)-.5,field(-p*13.)-.5)*.008;
          vec2 q=projected.xy/projected.w+distortion*(1.+joint*1.6);
          vec3 radiance=texture2D(tDiffuse,q).rgb*.5;
          radiance+=texture2D(tDiffuse,q+vec2(.003,.002)).rgb*.25;
          radiance+=texture2D(tDiffuse,q-vec2(.003,.002)).rgb*.25;
          float grazing=pow(1.-viewCos,2.);
          float strength=(.25+.41*grazing+.12*n)*(1.-.6*joint);
          gl_FragColor=vec4(radiance*vec3(.83,.9,.95),wetPatch*strength);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`
    }})
  mesh.name='runoff'
  mesh.rotation.x=-Math.PI*.5
  mesh.position.set(.73,.0004,-.47)
  mesh.material.transparent=true
  mesh.material.depthWrite=false
  mesh.renderOrder=1
  deck.add(mesh)
  return landing
}
