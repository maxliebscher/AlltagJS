import { BufferAttribute, DataTexture, LinearFilter } from 'three'
import { dimensions, parts, probeSites, propWidth } from './charts.js'

export function decodeLight(bytes,part,stamp) {
  const end=bytes.indexOf(10)
  if (end<1||end>16384) throw Error('Missing hall light header')
  const info=JSON.parse(new TextDecoder().decode(bytes.subarray(0,end)))
  const [width,height]=info.size
  if (info.version!==1||info.part!==part||info.stamp!==stamp||!parts.includes(part)) throw Error('Wrong hall light version for '+part)
  const expected=dimensions[part]??(part==='probes'?[6,Object.keys(probeSites).length]:[propWidth,height])
  if (width!==expected[0]||height!==expected[1]||!Number.isInteger(height)||height<1||height>2048||
      bytes.length-end-1!==3*width*height) throw Error('Wrong hall light dimensions for '+part)
  if (part==='props') {
    let count=0
    for (const [offset,n] of Object.values(info.ranges)) {
      if (offset!==count||!Number.isInteger(n)||n<1) throw Error('Misaligned prop lightmap')
      count+=n
    }
    if (Math.ceil(count/width)!==height) throw Error('Incomplete prop lightmap')
  }
  if (part==='probes'&&info.sites.join()!==Object.keys(probeSites).join()) throw Error('Wrong hall probe order')
  const pixels=bytes.subarray(end+1)
  for (let row=0;row<height;row++) {
    const start=row*width*3,stop=start+width*3
    for (let i=start+3;i<stop;i++) pixels[i]+=pixels[i-3]
  }
  return {...info,width,height,pixels}
}

// The build advertises only the jobs present for these exact meshes. The
// fallback makes no speculative requests. Each part can be reviewed alone.
export function loadLight() {
  if (typeof HALL_LIGHT==='undefined'||!HALL_LIGHT||typeof DecompressionStream==='undefined'||
      new URLSearchParams(location.search).get('lighting')==='fallback') return
  const {stamp,available}=HALL_LIGHT
  return Promise.all(available.map(async part=>{
    try {
      const file=await fetch('./demo/hall/baked/'+part+'.bin?v='+stamp)
      if (!file.ok) throw Error(file.statusText)
      const stream=file.body.pipeThrough(new DecompressionStream('gzip'))
      const bytes=new Uint8Array(await new Response(stream).arrayBuffer())
      return [part,decodeLight(bytes,part,stamp)]
    } catch (e) {
      console.warn('Using window light for '+part,e)
      return [part,null]
    }
  })).then(Object.fromEntries)
}

function atlas({width,height,pixels,part}) {
  const data=new Uint8Array(4*width*height)
  for (let i=0,j=0;i<pixels.length;i+=3,j+=4) {
    data[j]=pixels[i];data[j+1]=pixels[i+1];data[j+2]=pixels[i+2];data[j+3]=255
  }
  const map=new DataTexture(data,width,height)
  if (part!=='props') map.magFilter=map.minFilter=LinearFilter
  map.needsUpdate=true
  return {mode:part==='props'?'props':'surface',map}
}

export function assignLight(scene,maps={}) {
  const probes={},textures={}
  for (const [part,record] of Object.entries(maps)) {
    if (!record) continue
    if (part==='probes') {
      record.sites.forEach((name,row)=>{
        const patch=record.pixels.subarray(18*row,18*(row+1))
        probes[name]={mode:'probe',values:Float32Array.from(patch,v=>3*(v/255)**2)}
      })
    } else textures[part]=atlas(record)
  }
  const fixed=scene.children.filter(m=>m.isMesh&&!m.isInstancedMesh&&!m.material.transparent&&!m.name.startsWith('room/'))
  if (textures.props&&fixed.some(m=>maps.props.ranges[m.name]?.[1]!==m.geometry.attributes.position.count)) {
    console.warn('Prop lightmap does not match packed vertices')
    textures.props.map.dispose()
    delete textures.props
  }
  for (const mesh of fixed) {
    if (!textures.props) break
    const {width,height,ranges}=maps.props
    const [start,n]=ranges[mesh.name]
    const uv=new BufferAttribute(new Float32Array(2*n),2)
    for (let i=0;i<n;i++) {
      const k=start+i
      uv.setXY(i,(k%width+.5)/width,(Math.floor(k/width)+.5)/height)
    }
    mesh.geometry.setAttribute('bounceUv',uv)
  }
  return {
    probes,parts:[...Object.keys(textures),...(maps.probes?['probes']:[])],
    forMesh(mesh) {
      if (mesh.userData.actor) return probes[mesh.userData.actor]
      if (!mesh.geometry.attributes.bounceUv) return
      if (mesh.name==='room/boards') return textures.floor
      return mesh.name.startsWith('room/')?textures.shell:textures.props
    },
    dispose(){for (const {map} of Object.values(textures)) map.dispose()}
  }
}

// The room samples its own UV charts per fragment. Dense wire, spoke and
// panel lighting is fetched per vertex, then interpolated over the triangle.
// A turned part samples the six probe faces in world space, not object space.
export function indirectShader(shader,light) {
  if (!light) return 'windowFill(hallPoint, hallNormal)'
  if (light.mode==='probe') {
    shader.uniforms.hallProbe={value:light.values}
    shader.fragmentShader='uniform vec3 hallProbe[6];\n'+shader.fragmentShader
    return `(hallNormal.x*hallNormal.x*(hallNormal.x>0.0?hallProbe[0]:hallProbe[1]) +
      hallNormal.y*hallNormal.y*(hallNormal.y>0.0?hallProbe[2]:hallProbe[3]) +
      hallNormal.z*hallNormal.z*(hallNormal.z>0.0?hallProbe[4]:hallProbe[5]))`
  }
  shader.uniforms.hallMap={value:light.map}
  const vertices=light.mode==='props'
  const varying=vertices?'varying vec3 vBounce;\n':'varying vec2 vBounceUV;\n'
  const sampler='uniform sampler2D hallMap;\n'
  const assign=vertices?'vec3 b = texture2D(hallMap,bounceUv).rgb; vBounce = 3.0*b*b;':'vBounceUV = bounceUv;'
  shader.vertexShader='attribute vec2 bounceUv;\n'+varying+(vertices?sampler:'')+
    shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n'+assign)
  shader.fragmentShader=varying+(vertices?'':sampler)+shader.fragmentShader
  return vertices?'vBounce':'3.0 * pow(texture2D(hallMap,vBounceUV).rgb,vec3(2.0))'
}
