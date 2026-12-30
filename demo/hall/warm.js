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
