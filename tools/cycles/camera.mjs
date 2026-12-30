import { readFileSync } from 'node:fs'
import { PerspectiveCamera, Vector3 } from 'three'

export const film = JSON.parse(readFileSync(new URL('./film.json', import.meta.url)))
export const actions = Map.groupBy(film.actions, action=>action.kind)
const end = film.shots.at(-1).camera.at(-1)
export const frameCount = film.duration*film.fps

// One continuous dolly out of the last close shot. No path, focus or
// angular velocity is interpolated across any of the six hard cuts.
export const shots = film.shots.map(({subject,camera},i)=>({
  subject, camera, first:camera[0].frame, last:(film.shots[i+1]?.camera[0].frame ?? film.hold)-1
}))

// A 36 mm wide gate. Share pulls back slightly for the safe crop.
export const views = {
  overview: end,
  share: { ...end, eye: [.19,2.38,16.91], aim: [.07,1.869,8.75] },
  street:   { eye:[-.267,2.38,3.279], aim:[-4.238,2.314,-5.43], mm:36, f:4 },
  workshop: { eye:[8.903,1.516,8.122], aim:[7.833,1.098,6.657], mm:43, f:5.6 },
  kitchen:  { eye:[-5.354,1.588,9.586], aim:[-6.57,1.025,8.221], mm:43, f:3.5 },
  market:   { eye:[5.552,1.537,7.633], aim:[4.57,1.117,2.39], mm:35, f:3.2 },
  garden:   { eye:[-8.03,1.318,5.044], aim:[-5.461,.569,2.788], mm:37, f:3.5 },
  desk:     { eye:[-.035,1.582,2.683], aim:[-.91,1.211,1.017], mm:39, f:3.5 }
}

// C1 monotone cubic interpolation, in frames. Hold exactly at a rest
// and at both ends, including on a random seek between two strokes.
function sample(keys,n) {
  const i=keys.findLastIndex(([frame])=>n>=frame)
  if (i<0) return keys[0].slice(1)
  if (i===keys.length-1 || keys[i][0]===n) return keys[i].slice(1)
  const a=keys[i],b=keys[i+1],dt=b[0]-a[0],u=(n-a[0])/dt
  function slope(j,k) {
    if (!j || j===keys.length-1) return 0
    const secant=p=>(keys[p+1][k]-keys[p][k])/(keys[p+1][0]-keys[p][0])
    const x=secant(j-1),y=secant(j)
    return x*y<=0 ? 0 : 2*x*y/(x+y)
  }
  return a.slice(1).map((v,k)=>v+(b[k+1]-v)*u*u*(3-2*u)
    +dt*u*(1-u)*((1-u)*slope(i,k+1)-u*slope(i+1,k+1)))
}

export function stateAt(channels,n) {
  return Object.fromEntries(channels.map(({control,keys})=>[control,sample(keys,n)[0]]))
}

function optics({eye,aim,mm,f,focus}) {
  const delta=new Vector3(...aim).sub(new Vector3(...eye))
  return [...eye,Math.atan2(-delta.x,-delta.z),Math.asin(delta.y/delta.length()),focus??delta.length(),mm,f]
}

export function frameNumber(time) {
  if (!Number.isFinite(time)||time<0||time>film.duration) throw Error('Expected seconds from 0 to '+film.duration)
  const n=time*film.fps
  return Math.abs(n-Math.round(n))<1e-8 ? Math.round(n) : n
}

export const paths=shots.slice(0,-1).map(({camera},i)=>{
  const frames=i===shots.length-2 ? camera.concat(shots.at(-1).camera) : camera
  const keys=frames.map(k=>[k.frame,...optics(k)])
  for (let j=1;j<keys.length;j++) {
    // Unwrap yaw on a reverse angle crossing the back of the hall.
    keys[j][4]+=Math.round((keys[j-1][4]-keys[j][4])/(2*Math.PI))*2*Math.PI
  }
  return keys
})

export function frameAt(time) {
  const n=frameNumber(time)
  return sample(paths.findLast(keys=>keys[0][0]<=n),n)
}

export function shot(view, time) {
  const moving = view === 'film' || (view === 'overview' && time !== undefined)
  if (!moving && !Object.hasOwn(views, view)) throw Error('Unknown view ' + view)
  const [x,y,z, yaw,pitch, focus,mm,f] = moving ? frameAt(time ?? 0) : optics(views[view])
  const size = moving ? film.size : view === 'share' ? [1280,640] : view === 'overview' ? [3200,1800] : [1920,1080]
  const camera = new PerspectiveCamera(35, size[0]/size[1], .012, 110)
  camera.filmGauge = 36
  camera.setFocalLength(mm)
  camera.position.set(x,y,z)
  camera.rotation.set(pitch, yaw, 0, 'YXZ')
  camera.updateMatrixWorld()
  return { camera, framing: { size, focus, aperture: mm/(2000*f) }, mm, f }
}
