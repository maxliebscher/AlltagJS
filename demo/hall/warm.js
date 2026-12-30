// Include hidden materials (in particular the typewriter ink) and textures
// outside the opening frustum. Compile only after the room probe is bound.
export async function prime(renderer,scene,camera,root=scene) {
  const ready=renderer.compileAsync(root,camera,scene)
  const textures=new Set()
  root.traverse(o=>{
    if (!o.isMesh) return
    if (o.material.userData.bounceMap) textures.add(o.material.userData.bounceMap)
    for (const texture of Object.values(o.material)) if (texture?.isTexture) textures.add(texture)
  })
  for (const texture of textures) renderer.initTexture(texture)
  await ready
}

// Submit a real shadow and colour pass in motion while #still hides the
// canvas. No visitor commands, sounds, camera changes or RAF are involved.
export function rehearse(actors,writer,draw) {
  const poses={pocketWatch:{lid:.8},gearPair:{turn:.23},typewriter:{key:1},balanceScale:{tilt:.35}}
  const saved=[]
  try {
    for (const [name,pose] of Object.entries(poses)) {
      const {model}=actors.get(name)
      saved.push([model,{...model.state}])
      model.setState(pose)
    }
    writer.proof(true)
    draw()
  } finally {
    writer.proof(false)
    for (const [model,state] of saved) model.setState(state)
  }
}

// A GL draw returns before the driver has consumed the uploads. Yield to
// the poster while the first shadow and colour passes finish, then stop.
export async function presented(gl) {
  const fence=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0)
  if (!fence) return
  gl.flush()
  try {
    while (!gl.isContextLost()&&gl.clientWaitSync(fence,0,0)===gl.TIMEOUT_EXPIRED) {
      await new Promise(resolve=>requestAnimationFrame(resolve))
    }
  } finally {gl.deleteSync(fence)}
}
