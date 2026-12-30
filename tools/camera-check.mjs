import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import { MathUtils, PerspectiveCamera, Vector3 } from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { angles, flight, impact, pose, radius, show } from '../demo/camera.js'
import { shot, views } from '../demo/direction.js'
import { locationPlan, locations } from '../demo/locations.js'
import { villageRoom, villageRows, villageView } from '../demo/village-camera.js'
import { hallRoom, hallView, views as hallViews } from '../demo/hall/camera.js'

const hall=hallRoom(),aspects=[1920/1080,1366/768,390/844,4/3,21/9],up=new Vector3(0,1,0)
const scenes=new Map()
function scene(site,variant) {
  const key=site+variant
  if (!scenes.has(key)) {
    const state={site,stage:['work','break','tidy'][variant%3],slope:[site==='yard'?4:0,-8,12,12,0,-8,-8,12,4][variant],seed:1981+variant}
    const rows=villageRows(locationPlan(state))
    scenes.set(key,{state,rows,room:villageRoom(state,rows)})
  }
  return scenes.get(key)
}

// The original studio's unmodified OrbitControls configuration. Two level
// drags of 137 CSS pixels on a 720 px high viewport. No DOM or GL context.
export function replayOld(site) {
  const {room}=scene(site,0)
  // Freeze the walk cameras from 8839d75, independent of later reframing.
  const base=pose(...{
    yard:[[.52,1.54,4.18],[.045,.395,-.328],39],
    gate:[[.996,1.55,4.557],[-.376,.688,-.294],47],
    stop:[[3.856,1.54,5.462],[-.164,.743,-1.336],38]
  }[site])
  const camera=new PerspectiveCamera(base.fov,16/9,.012,110)
  const old=new OrbitControls(camera)
  Object.assign(old,{minDistance:.18,maxDistance:8,maxPolarAngle:1.565,enableDamping:false,zoomSpeed:.72})
  show(camera,base)
  old.target.copy(base.target)
  old.update()
  let previous
  for (let i=0;i<2;i++) {
    previous=camera.position.clone()
    old.rotateLeft(2*Math.PI*137/720)
  }
  const obstruction=room.solids.find(b=>impact(previous,camera.position,b,.035)<=1)
  assert.ok(!room.sweep(previous,camera.position,.035),site+' after two drags at '+camera.position.toArray().map(n=>n.toFixed(3))+
    ' crossed '+(obstruction?.id??'the permitted volume'))
}

// An independent sensor mask. A ray has to reach the dressed paving, a
// decorated elevation or real prop bounds, never the infinite ground, sky,
// bare wall returns or an invisible enclosing sphere. Floor regions are
// limited to the dressed portion of each set. Roof/ceiling is excluded.
const sets={
  hall:{floor:[-7,7,-11,11.62],walls:[['x',-10.8,-19,10,9.1]]},
  yard:{floor:[-4.1,4.1,-1.55,2.7],walls:[['z',-1.55,-4.41,4.3,3.55],['x',6.865,-1.55,4.88,3.55],['x',-6.865,-1.55,4.88,3.55]]},
  gate:{floor:[-4.15,4.15,-1.97,3.15],walls:[['z',-1.97,-6.8,7,4.2],['x',-6.58,-1.97,5.25,3.8]]},
  stop:{floor:[-6.51,6.51,-2.86,1.35],walls:[['z',-2.867,-7.43,8.13,4.85],['z',8.26,-14,14,4.12]]}
}
const forward=new Vector3(),right=new Vector3(),vertical=new Vector3(),ray=new Vector3(),end=new Vector3()
function dressed(site,{eye,target,fov},aspect,room,fillers,offset) {
  const {floor:[x0,x1,z0,z1],walls}=sets[site]
  forward.copy(target).sub(eye).normalize()
  right.crossVectors(forward,up).normalize()
  vertical.crossVectors(right,forward)
  const h=Math.tan(fov*Math.PI/360)
  let count=0
  for (let j=-3;j<=3;j++) for (let i=-4;i<=4;i++) {
    ray.copy(forward).addScaledVector(right,i*2/9*h*aspect).addScaledVector(vertical,(j*2/7-offset)*h)
    const d=-(eye.y+eye.z*room.grade)/(ray.y+ray.z*room.grade)
    const x=eye.x+d*ray.x,z=eye.z+d*ray.z
    if (d>0&&x>=x0&&x<=x1&&z>=z0&&z<=z1) {count++;continue}
    const onWall=walls.some(([axis,at,lo,hi,height])=>{
      const t=(at-eye[axis])/ray[axis],side=axis==='x'?'z':'x'
      const u=eye[side]+t*ray[side],y=eye.y+t*ray.y
      return t>0&&u>=lo&&u<=hi&&y>=-room.grade*at&&y<=height-room.grade*at
    })
    if (onWall) {count++;continue}
    end.copy(ray).multiplyScalar(36).add(eye)
    if (fillers.some(b=>impact(eye,end,b,0)<1)) count++
  }
  return count/63
}

const point=new Vector3()
function separation(eye,b) {
  point.copy(eye).applyMatrix4(b.inverse)
  return Math.hypot(Math.max(0,Math.abs(point.x)-b.half.x),Math.max(0,Math.abs(point.y)-b.half.y),Math.max(0,Math.abs(point.z)-b.half.z))
}

// Check the finished sides independently of the collision solver. Only
// the open passage at the market can lead behind the street elevation.
function onSet(site,{x,y,z},grade) {
  switch (site) {
    case 'hall':return x> -10.8&&x<33.2&&z> -35&&z<20&&y>0&&y<6.93
    case 'yard':return z> -1.55&&Math.abs(x)<6.86&&z<4.545
    case 'stop':return z> -2.867&&z<7.79&&Math.abs(x)<12.12
    case 'gate':return z<4.545&&(z> -1.84||x>-.105&&x<1.402&&y<1.88+1.97*grade)
  }
}

export function stress(site,n=20000) {
  const isHall=site==='hall',names=isHall?hallViews:[...views,...Object.keys(locations[site].details)]
  let seed=0x5ca1ed
  const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)
  const amount=()=>2*random()-1
  const result={site,drag:0,wheel:0,pan:0,pinch:0,view:0,rail:0,minShare:1,minClearance:Infinity}
  const camera=new PerspectiveCamera(38,1,isHall?.008:.012,110)
  const selections=new Set()
  const dressedHall=hall.solids.filter(b=>!['boards','brick','pane'].includes(b.id)&&b.min.y<7.5&&b.min.x<11&&b.max.z>-22)
  let aspect,offset,name,rig,fillers,room
  const where=i=>site+' '+name+' '+i+' '+aspect+' '+JSON.stringify(rig.current.eye)
  for (let i=0;i<n;i++) {
    const which=i===0?0:Math.floor(random()*13)
    const previous=rig?.current
    if (which===0) {
      const was=room
      aspect=aspects[Math.floor(random()*aspects.length)]
      name=names[Math.floor(random()*names.length)]
      selections.add(name)
      offset=isHall||random()<.33?0:random()*.32
      camera.clearViewOffset()
      camera.aspect=aspect
      camera.setViewOffset(aspect,1,0,offset/2,aspect,1)
      if (isHall) {
        room=hall
        rig=hallView(name,aspect,room)
        fillers=dressedHall
      } else {
        const data=scene(site,Math.floor(random()*9))
        const state={...data.state,view:name}
        room=data.room
        const base=pose(...shot(state,aspect,data.rows,random()*8.1))
        show(camera,base)
        rig=villageView(state,room,base,radius(camera))
        fillers=room.solids.filter(b=>data.rows.has(b.id))
      }
      result.view++
      // In the hall the way between any two details goes through the home
      // shot. In the village a change of set cuts, as do opposite bearings.
      if (previous&&was===room) {
        const via=isHall?[previous,hallView('hall',aspect,room).base,rig.current]:[previous,rig.current]
        for (let j=1;j<via.length;j++) {
          const rail=flight(via[j-1],via[j],room,rig.r,isHall)
          if (isHall&&!rail) throw Error('No safe ride '+where(i))
          if (!rail) continue
          for (let k=1;k<rail.length;k++) {
            if (room.sweep(rail[k-1].eye,rail[k].eye,rig.r)) throw Error('Unsafe path '+where(i))
          }
          result.rail++
        }
      }
    } else {
      const magnitude=random()<.22?15:.72
      if (which<=4) {rig.move({yaw:amount()*magnitude,pitch:amount()*magnitude});result.drag++}
      else if (which<=7) {rig.move({zoom:amount()*magnitude});result.wheel++}
      else if (which<=10) {rig.move({x:amount()*magnitude,y:amount()*magnitude});result.pan++}
      else {rig.move({zoom:amount()*magnitude,x:amount()*.25,y:amount()*.25});result.pinch++}
    }
    const next=rig.current,{eye}=next
    show(camera,next)
    const why=room.sweep(which?previous.eye:eye,eye,rig.r)
    if (why||rig.blocked(next)||!room.inside(eye,rig.r)||!Number.isFinite(eye.length())) throw Error('Unsafe '+(why||'sightline')+' '+where(i))
    const [a,b,d]=angles(next),[yaw,pitch,d0]=angles(rig.base)
    const [swing,rise,close,far]=rig.limits
    if (Math.abs(MathUtils.euclideanModulo(a-yaw+Math.PI,2*Math.PI)-Math.PI)>swing+1e-6||
        Math.abs(b-pitch)>rise+1e-6||d<d0*close-1e-6||d>d0*far+1e-6) throw Error('Outside view '+where(i))
    const sight=forward.copy(next.target).sub(eye).normalize()
    const original=ray.copy(rig.base.target).sub(rig.base.eye).normalize()
    if (sight.dot(original)<.5||!onSet(site,eye,room.grade)) throw Error('Back side '+where(i))
    for (const u of [-1,1]) for (const v of [-1,1]) {
      const corner=point.set(u,v,-1).unproject(camera)
      if (corner.distanceTo(eye)>rig.r||!room.inside(corner,0)) throw Error('Exposed near plane '+where(i))
    }
    for (const box of room.obstacles) {
      const gap=separation(eye,box)
      if (gap<rig.r-1e-6) throw Error('Penetrated '+box.id+' '+where(i))
      result.minClearance=Math.min(result.minClearance,gap)
    }
    const share=dressed(site,next,aspect,room,fillers,offset)
    if (share<result.minShare) {result.minShare=share;result.worst=where(i)}
  }
  assert.equal(selections.size,names.length)
  assert.ok(result.minShare>=.35,'Less than 35% furnished scenery at '+result.worst)
  return result
}

if (typeof process!=='undefined'&&process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url) {
  if (process.argv.includes('--old')) {
    for (const site of Object.keys(locations)) {
      try {replayOld(site)} catch (e) {console.error(e.message);process.exitCode=1}
    }
  } else console.log(stress(process.argv[2]??'hall',Number(process.argv[3]??20000)))
}
