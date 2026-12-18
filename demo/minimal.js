import * as THREE from 'three'
import { planObject } from 'alltagjs/plan'
import { loadObject } from 'alltagjs/lazy'

const scene = new THREE.Scene()
scene.background = new THREE.Color(0xece7db)
const camera = new THREE.PerspectiveCamera(36, 1, .01, 30)
camera.position.set(2, 1.24, 1.5)
camera.lookAt(0, .35, 0)
const sun = new THREE.DirectionalLight(0xffefd7, 3.2)
sun.position.set(3, 5, 2)
sun.castShadow = true
scene.add(sun, new THREE.HemisphereLight(0xe4f1ff, 0xf6d196, 1.65))
// The plan is plain data; loadObject fetches only the emitters this kind needs.
const cart = await loadObject(planObject('wheelbarrow', { seed: 1981, finish: 'pine' }))
scene.add(cart.group)
const ground = new THREE.Mesh(new THREE.PlaneGeometry(20, 20), new THREE.ShadowMaterial({opacity:.2}))
ground.rotation.x = -Math.PI / 2
ground.receiveShadow = true
scene.add(ground)
const renderer = new THREE.WebGLRenderer({ antialias: true })
renderer.shadowMap.enabled = true
document.body.append(renderer.domElement)
function draw() {
  camera.aspect = innerWidth / innerHeight
  camera.updateProjectionMatrix()
  renderer.setSize(innerWidth, innerHeight)
  renderer.render(scene, camera)
}
draw()
addEventListener('resize', draw)
addEventListener('pagehide', () => {
  removeEventListener('resize', draw)
  cart.dispose()
  ground.geometry.dispose()
  ground.material.dispose()
  sun.shadow.dispose()
  renderer.dispose()
}, { once:true })
