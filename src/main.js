import * as THREE from 'three'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { finale, heal, makeRose } from './rose.js'
import { makeThreads } from './threads.js'
import { THREADS } from './words.js'
import { clamp, mix, rng, smooth } from './util.js'

const $ = (id) => document.getElementById(id), canvas = $('scene')
let renderer
try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }) } catch (e) { $('fallback').hidden = false; throw e }
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 0.92
await document.fonts.load("500 78px 'Cormorant Garamond'")
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(30, 1, 0.1, 40)
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.03).texture; scene.environmentIntensity = 0.28
const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 }))
composer.addPass(new RenderPass(scene, camera)); composer.addPass(new UnrealBloomPass(new THREE.Vector2(1, 1), 0.3, 0.55, 0.98)); composer.addPass(new OutputPass())

// A plaster wall, lit from the top left
const sun = new THREE.DirectionalLight('#ffe6c8', 2.5); sun.position.set(-4.2, 4.8, 3.6); sun.castShadow = true; sun.shadow.mapSize.set(4096, 4096); sun.shadow.radius = 9; sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.02
Object.assign(sun.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4, far: 16 }); scene.add(sun)
const glow = new THREE.PointLight('#ffb347', 0, 6); glow.position.set(0, 0.6, 2.6); scene.add(glow)
const c = document.createElement('canvas'); c.width = c.height = 512; const g = c.getContext('2d'), r = rng(2), shot = g.createImageData(512, 512)
for (let i = 0; i < 512 * 512; i++) { const v = 118 + r() * 22; shot.data.set([v, v, v, 255], i * 4) } g.putImageData(shot, 0, 0)
g.globalAlpha = 0.05; for (let i = 0; i < 900; i++) { g.fillStyle = r() > 0.5 ? '#fff' : '#000'; g.beginPath(); g.ellipse(r() * 512, r() * 512, 4 + r() * 26, 1 + r() * 4, r() * 3, 0, 7); g.fill() }
const grain = new THREE.CanvasTexture(c); grain.wrapS = grain.wrapT = THREE.RepeatWrapping; grain.repeat.set(5, 4)
const wall = new THREE.Mesh(new THREE.PlaneGeometry(16, 12), new THREE.MeshStandardMaterial({ color: '#173f3f', roughness: 0.95, bumpMap: grain, bumpScale: 1.4 })); wall.position.z = -0.8; wall.receiveShadow = true; scene.add(wall)

const rose = makeRose(), HOME = 0.5; rose.group.position.set(0, HOME, 0); rose.group.scale.setScalar(0.7); scene.add(rose.group)
const threads = makeThreads(0.1); scene.add(...threads.objects)

// Gold dust for the last moment
const N = 420, seeds = Float32Array.from({ length: N * 3 }, () => r()), geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(seeds, 3))
const dust = new THREE.Points(geo, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { age: { value: -1 }, px: { value: 1 } },
  vertexShader: 'uniform float age, px; varying float a; void main() { float th = position.x * 6.283, out_ = (.5 + position.y * 2.4) * (1. - exp(-age * 1.5)); vec3 p = vec3(cos(th) * out_, .42 + sin(th) * out_ - age * age * .02 - age * .08 * position.z, .3 + position.z * 1.2); p.x += sin(age * .9 + position.y * 30.) * .1; a = age < 0. ? 0. : exp(-age * .22) * (.35 + .65 * pow(.5 + .5 * sin(age * 4. + position.x * 90.), 3.)); vec4 e = modelViewMatrix * vec4(p, 1.); gl_PointSize = px * (.012 + position.z * .034) / -e.z; gl_Position = projectionMatrix * e; }',
  fragmentShader: 'varying float a; void main() { float d = length(gl_PointCoord - .5) * 2.; gl_FragColor = vec4(vec3(1.6, 1., .35) * (1. - smoothstep(.1, 1., d)) * a, 1.); }' }))
dust.frustumCulled = false; scene.add(dust)

function resize() {
  const w = innerWidth, h = innerHeight, k = Math.min(devicePixelRatio, 2.5)
  renderer.setPixelRatio(k); renderer.setSize(w, h, false); composer.setPixelRatio(k); composer.setSize(w, h)
  camera.aspect = w / h; camera.fov = 30 * Math.max(1, 0.95 / camera.aspect) ** 0.9; camera.updateProjectionMatrix(); dust.material.uniforms.px.value = (h * k) / (2 * Math.tan((camera.fov * Math.PI) / 360))
}
addEventListener('resize', resize); resize()

// Pull a thread down far enough and it lets go of its gold.
let held = null, endedAt = null, quiet = 0
const ray = new THREE.Raycaster(), flat = new THREE.Plane(new THREE.Vector3(0, 0, 1), -0.12), spot = new THREE.Vector3(), mouse = new THREE.Vector2()
const point = (e) => { mouse.set((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2); ray.setFromCamera(mouse, camera); return ray.ray.intersectPlane(flat, spot) }
function mend(q) {
  if (q.done) return
  q.done = 1; quiet = 0; const i = threads.ropes.indexOf(q)
  $('line').textContent = THREADS[i]; $('line').animate([{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }], { duration: 380, easing: 'ease-out' })
  document.body.classList.add('busy')
}
canvas.addEventListener('pointerdown', (e) => {
  const p = point(e); if (!p) return
  let best = 0.4
  for (const q of threads.ropes) for (let j = 6; j < q.n; j++) { const d = Math.hypot(q.p[j][0] - p.x, q.p[j][1] - p.y); if (d < best) { best = d; held = q } }
  if (held) { held.from = p.y; canvas.setPointerCapture(e.pointerId); held.held = [held.p[held.n - 1][0], held.p[held.n - 1][1]]; held.grip = [held.held[0] - p.x, held.held[1] - p.y] }
})
canvas.addEventListener('pointermove', (e) => { if (!held) return; const p = point(e); held.held = [p.x + held.grip[0], p.y + held.grip[1]]; if (Math.hypot(held.held[0] - held.x, held.held[1] - held.y) > (held.n - 1) * 0.052 * 1.09) mend(held) })
for (const n of ['pointerup', 'pointercancel']) canvas.addEventListener(n, () => { if (held) held.held = false; held = null })
$('next').addEventListener('click', () => { const q = threads.ropes.find((x) => !x.done); if (!q) return; q.held = [q.x, q.y - q.n * 0.052 * 1.2]; mend(q); setTimeout(() => { q.held = false }, 220) })
function reset() { for (const q of threads.ropes) { q.done = 0; q.gold = 0 } heal.value.fill(0); endedAt = null; finale.value = 0; $('line').textContent = ''; document.body.classList.remove('busy', 'done') }
$('replay').addEventListener('click', reset)

let last = performance.now(), life = 0, kick = 0
function frame(now) {
  const dt = clamp((now - last) / 1000, 0, 0.05); last = now; life += dt
  threads.ropes.forEach((q, i) => { if (q.done && q.gold < 1) { q.gold = Math.min(1, q.gold + dt * 1.15); heal.value[i] = q.gold; if (q.gold < 0.4) kick = Math.min(1, kick + dt * 5) } })
  kick *= Math.exp(-dt * 4)
  if (endedAt === null && threads.ropes.every((q) => q.gold >= 1)) { endedAt = life; $('line').textContent = ''; document.body.classList.add('done') }
  const age = endedAt === null ? -1 : life - endedAt, bloom = smooth(0, 2.6, age)
  finale.value = bloom * (0.55 + 0.45 * Math.exp(-Math.max(0, age - 1.4) * 0.6)); glow.intensity = bloom * 2.2 + kick * 1.2; dust.material.uniforms.age.value = age
  rose.open(bloom); rose.group.rotation.set(-0.16 + Math.sin(life * 0.5) * 0.02, Math.sin(life * 0.37) * 0.07, bloom * 0.12 + Math.sin(life * 9) * kick * 0.012); rose.group.position.y = HOME - kick * 0.035 - bloom * 0.3
  scene.environmentIntensity = 0.28 + bloom * 0.1
  threads.update(dt)
  camera.position.set(Math.sin(life * 0.2) * 0.12, 0.05, 7.5 - bloom * 0.35); camera.lookAt(0, -0.05 + bloom * 0.05, 0)
  composer.render()
  requestAnimationFrame(frame)
}
requestAnimationFrame(frame)
// Lets a script mend the first n threads at once
window.film = { seek(n) { reset(); threads.ropes.forEach((q, i) => { if (i < n) { q.done = 1; q.gold = 0.98 } }) }, ends: () => threads.ropes.map((q) => { const v = new THREE.Vector3(...q.p[q.n - 1]).project(camera); return [(v.x + 1) / 2, (1 - v.y) / 2] }) }
