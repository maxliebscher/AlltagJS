import { readFileSync } from 'node:fs'
import { PerspectiveCamera, Vector3 } from 'three'

export const film = JSON.parse(readFileSync(new URL('./film.json', import.meta.url)))
export const actions = new Map(film.actions.map(action => [action.kind, action]))
const end = film.camera.at(-1)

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

export function controlAt({ keys }, time) {
  for (let i = 1; i < keys.length; i++) {
    const [a, u] = keys[i-1], [b, v] = keys[i]
    if (time===b) return v
    if (time<b) {
      const t = Math.max(0, (time-a)/(b-a))
      return u + (v-u)*t*t*(3-2*t)
    }
  }
  return keys.at(-1)[1]
}

function optics({ eye, aim, mm, f, t }) {
  const delta = new Vector3(...aim).sub(new Vector3(...eye))
  return { t, values: [...eye, Math.atan2(-delta.x, -delta.z), Math.asin(delta.y/delta.length()), delta.length(), mm, f] }
}

const track = film.camera.map(optics)
// Monotone cubic Hermite. Smooth velocity through the keys, zero at the
// stops. Each position component stays inside its two endpoints.
function slope(i, axis) {
  if (!i || i === track.length-1) return 0
  const secant = j => (track[j+1].values[axis] - track[j].values[axis]) / (track[j+1].t - track[j].t)
  const a = secant(i-1), b = secant(i)
  return a*b <= 0 ? 0 : 2*a*b/(a+b)
}

export function frameAt(time) {
  if (!Number.isFinite(time) || time < 0 || time > film.duration) throw Error('Expected seconds from 0 to 30')
  if (time === film.duration) return track.at(-1).values
  const i = track.findLastIndex(key => time >= key.t)
  const a = track[i], b = track[i+1], dt = b.t-a.t, u = (time-a.t)/dt
  return a.values.map((v, k) => v + (b.values[k]-v)*u*u*(3-2*u)
    + dt*u*(1-u)*((1-u)*slope(i,k) - u*slope(i+1,k)))
}

export function shot(view, time) {
  const moving = view === 'film' || (view === 'overview' && time !== undefined)
  if (!moving && !Object.hasOwn(views, view)) throw Error('Unknown view ' + view)
  const [x,y,z, yaw,pitch, focus,mm,f] = moving ? frameAt(time ?? 0) : optics(views[view]).values
  const size = view === 'share' ? [1280,640] : view === 'overview' || moving ? [3200,1800] : [1920,1080]
  const camera = new PerspectiveCamera(35, size[0]/size[1], .012, 110)
  camera.filmGauge = 36
  camera.setFocalLength(mm)
  camera.position.set(x,y,z)
  camera.rotation.set(pitch, yaw, 0, 'YXZ')
  camera.updateMatrixWorld()
  return { camera, framing: { size, focus, aperture: mm/(2000*f) }, mm, f }
}
