import { chromium } from 'playwright'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdir, writeFile, rm } from 'node:fs/promises'
import { serve } from './server.mjs'
import { soundtrack } from './foley.mjs'

const proof=process.argv.includes('--stills')
const small=proof||process.argv.includes('--draft')
const fps=30,seconds=9.2,frames=Math.round(fps*seconds)
const target=small?'test-results/reel.mp4':'docs/media/launch.mp4'
const sound='test-results/courtyard.pcm'
const server=await serve()
let browser,encoder
try {
  await mkdir('test-results',{recursive:true})
  await mkdir('docs/media',{recursive:true})
  browser=await chromium.launch({channel:'chrome',args:['--enable-gpu']})
  const width=small?960:1920,height=width*9/16
  const p=await browser.newPage({viewport:{width,height},deviceScaleFactor:1})
  const errors=[]
  p.on('pageerror',e=>errors.push(e.message))
  p.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
  await p.goto(server.url+'?clean&inspect&seed=1993&site=yard&stage=work&view=walk&slope=4')
  await p.waitForFunction(()=>window.study)
  await p.evaluate(async ({width,height})=>{
    const T=await import('three')
    const {renderer,camera,scene,rows,animate,look}=window.study
    const cart=rows.get('cart')
    const color=new T.WebGLRenderTarget(width,height,{type:T.HalfFloatType,samples:4})
    color.depthTexture=new T.DepthTexture(width,height)
    const uniforms={
      image:{value:color.texture},depth:{value:color.depthTexture},texel:{value:new T.Vector2(1/width,1/height)},
      near:{value:camera.near},far:{value:camera.far},distanceToSubject:{value:1},aperture:{value:9},
      frame:{value:0}
    }
    const finish=new T.ShaderMaterial({
      uniforms,
      vertexShader:`
        varying vec2 coord;
        void main(){coord=uv; gl_Position=vec4(position.xy,0.,1.);}`,
      fragmentShader:`
        varying vec2 coord;
        uniform vec2 texel;
        uniform sampler2D image,depth;
        uniform float near,far,distanceToSubject,aperture,frame;
        float zAt(vec2 uv) {return near*far/(far-texture2D(depth,uv).r*(far-near));}
        float hash(vec2 p){return fract(52.982*.999*fract(dot(p,vec2(.06711056,.00583715))));}
        void main(){
          float z=zAt(coord);
          float rad=clamp(aperture*abs(1./z-1./distanceToSubject),0.,10.);
          vec3 sum=texture2D(image,coord).rgb;
          float norm=1.;
          if(rad>.45){
            float phi=6.283*hash(gl_FragCoord.xy);
            for (int j=0;j<28;j++){
              phi+=2.399963;
              vec2 delta=vec2(cos(phi),sin(phi))*sqrt((float(j)+.5)/28.);
              vec2 uv=coord+texel*rad*delta;
              float d=zAt(uv);
              float w=smoothstep(.72,.99,d/z);
              sum+=w*texture2D(image,uv).rgb;
              norm+=w;
            }
          }
          vec2 centered=coord-.5;
          float vig=1.05-.58*dot(centered,centered);
          gl_FragColor=vec4(sum*vig*vec3(1.025,1.,.959)/norm,1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          gl_FragColor.rgb+=.010*(hash(gl_FragCoord.xy+frame)-.5);
        }`
    })
    const post=new T.Scene(),ortho=new T.OrthographicCamera(-1,1,1,-1,0,2)
    post.add(new T.Mesh(new T.PlaneGeometry(2,2),finish))
    const output=document.createElement('canvas'),g=output.getContext('2d',{alpha:false})
    output.width=width;output.height=height
    g.scale(width/1920,width/1920)
    const curve=v=>{const x=Math.max(0,Math.min(1,v));return x*x*(3-2*x)}
    const local=point=>new T.Vector3(...point).applyMatrix4(cart.root.matrix)
    window.takeFrame=(t)=>{
      animate(Math.min(8.1,t))
      const {distance:d,lift}=cart.model.state
      let pos,at,fov,stop
      if(t<2.1) {
        const f=t/2.1
        pos=[2.515-.545*f,.814+.113*f,d-.137-.424*f]
        at=[0,.353+.138*lift,d-.013]
        fov=38.6;stop=12
      } else if(t<4.8) {
        const f=(t-2.1)/2.7
        pos=[.662-.07*Math.sin(Math.PI*f),.214+.112*f,d+.811-.481*f]
        at=[0,.198,d+.542]
        fov=43;stop=5.8
      } else if(t<7.3) {
        const f=(t-4.8)/2.5
        pos=[1.644+.047*f,.412+.245*f,d-.977+.418*f]
        at=[0,.294+.176*lift,d-.151]
        fov=40.5;stop=8.2
      } else {
        const f=(t-7.3)/1.9
        pos=[2.648+.218*f,.921+.168*f,-.427+.096*f]
        at=[0,.422,.376]
        fov=38.3;stop=12.4
      }
      const eye=local(pos),subject=local(at)
      look(eye.toArray(),subject.toArray(),fov)
      uniforms.distanceToSubject.value=Math.max(.31,eye.distanceTo(subject)-(t>=2.1&&t<4.8?.065:.128))
      uniforms.aperture.value=stop*width/1920
      uniforms.frame.value=Math.round(t*30)
      renderer.setRenderTarget(color)
      renderer.render(scene,camera)
      renderer.setRenderTarget(null)
      renderer.render(post,ortho)
      g.drawImage(renderer.domElement,0,0,1920,1080)
      if(t>7.29){
        g.save()
        const amount=curve((t-7.29)/.252)
        g.globalAlpha=amount
        const shade=g.createLinearGradient(0,0,1080,0)
        shade.addColorStop(0,'#0e1e1be6');shade.addColorStop(.61,'#10231d57');shade.addColorStop(1,'#10231d00')
        g.fillStyle=shade
        g.fillRect(0,0,1920,1080)
        g.translate(110,20*(1-amount))
        g.font='bold 124px Georgia, serif'
        g.letterSpacing='-6px';g.fillStyle='#fff5db'
        g.fillText('Alltag',0,516)
        const run=g.measureText('Alltag').width
        g.font='italic 124px Georgia, serif'
        g.fillStyle='#f6aa72'
        g.fillText('JS',run+2,516)
        g.font='bold 23px Arial, sans-serif';g.letterSpacing='3px'
        g.fillStyle='#fff5db';g.fillText('PROCEDURAL OBJECTS FOR THREE.JS',5,584)
        g.restore()
      }
      return output.toDataURL('image/jpeg',.978).split(',')[1]
    }
  },{width,height})
  if (!proof) {
    await writeFile(sound,soundtrack(seconds))
    encoder=spawn('ffmpeg',['-y','-loglevel','error','-f','image2pipe','-framerate',String(fps),
      '-vcodec','mjpeg','-i','pipe:0','-f','s16le','-ar','48000','-ac','2','-i',sound,
      '-vf','scale=out_color_matrix=bt709:out_range=tv,format=yuv420p','-colorspace','bt709','-color_primaries','bt709',
      '-color_trc','bt709','-c:v','libx264','-preset','medium','-crf',small?'21':'16','-threads','6',
      '-c:a','aac','-b:a','192k','-movflags','+faststart','-metadata','title=AlltagJS | Hanghof',target],
      {stdio:['pipe','ignore','inherit'],windowsHide:true})
    encoder.on('error',e=>errors.push(e.message))
    encoder.stdin.on('error',e=>errors.push(e.message))
  }
  const done=encoder&&once(encoder,'close')
  const times=proof?[0,.65,1.98,2.1,3.54,4.75,4.81,6.42,7.23,7.32,7.99,9.12]:
    Array.from({length:frames},(_,i)=>i/fps)
  for(const [i,t] of times.entries()) {
    const bytes=Buffer.from(await p.evaluate(t=>window.takeFrame(t),t),'base64')
    if(errors.length)throw Error(errors.join('\n'))
    if(proof) await writeFile('test-results/frame'+i+'.jpg',bytes)
    else if (!encoder.stdin.write(bytes)) await once(encoder.stdin,'drain')
  }
  if(encoder) {
    encoder.stdin.end()
    const [exit]=await done
    if(exit!==0)throw Error('FFmpeg returned '+exit)
    console.log(target+' · '+frames+' frames · '+seconds+' s · '+width+' × '+height)
  }
} finally {
  if(encoder&&encoder.exitCode===null) encoder.kill()
  if(!proof)await rm(sound,{force:true})
  await browser?.close()
  await server.close()
}
