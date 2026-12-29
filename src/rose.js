import * as THREE from 'three'
import { mix, rng } from './util.js'
import { THREADS } from './words.js'

const PETALS = 34, GOLDEN = Math.PI * (3 - Math.sqrt(5))

// One petal. k is 0 for the tight middle and 1 for the outside; every petal turns by the golden angle.
function petal(k, i, r) {
  const g = new THREE.PlaneGeometry(1, 1, 26, 26), p = g.attributes.position, turn = i * GOLDEN, seed = r()
  const lean = mix(0.06, 1.42, k ** 0.85), length = mix(0.42, 1.12, k ** 0.7), wrap = mix(1.7, 0.66, k ** 0.6), start = 0.03 + k * 0.1
  for (let n = 0; n < p.count; n++) {
    const u = p.getX(n) * 2, v = p.getY(n) + 0.5
    const tall = v * (1 - 0.2 * Math.abs(u) ** 3.2) * (1 + 0.03 * Math.sin(u * 5 + seed * 20) * v), a = turn + u * wrap * Math.min(1, 0.42 + v * 0.85) + (seed - 0.5) * 0.3
    const cup = Math.sin(tall * Math.PI * 0.55), roll = k * 0.34 * tall ** 5 + 0.05 * tall ** 6
    const out = start + length * (Math.sin(lean) * tall * 0.94 + (1 - k) * 0.2 * cup + roll * 0.55), up = length * (Math.cos(lean) * tall + 0.17 * k * cup - roll * 0.9) + (1 - k) * 0.2 - k * 0.3
    const edge = 0.022 * Math.sin(u * 7 + seed * 40) * tall ** 4 * (0.4 + k)
    p.setXYZ(n, Math.cos(a) * out, Math.sin(a) * out, up + edge)
  }
  g.computeVertexNormals()
  const group = Math.min(THREADS.length - 1, Math.floor((i / PETALS) * THREADS.length)), n = p.count
  g.setAttribute('own', new THREE.BufferAttribute(Float32Array.from({ length: n * 3 }, (_, j) => [group, seed * 40, k][j % 3]), 3))
  return g
}
function leaf(angle, size, id) {
  const g = new THREE.PlaneGeometry(1, 1, 16, 34), p = g.attributes.position
  for (let n = 0; n < p.count; n++) {
    const u = p.getX(n) * 2, v = p.getY(n) + 0.5, w = 0.36 * Math.sin(Math.PI * v ** 0.72) * (1 + 0.05 * Math.sin(v * 70))
    const x = u * w * size, y = v * 1.5 * size
    p.setXYZ(n, Math.cos(angle) * y - Math.sin(angle) * x, Math.sin(angle) * y + Math.cos(angle) * x, -0.42 - 0.16 * Math.abs(u) * size + 0.24 * Math.sin(v * 2.6) - v * v * 0.24)
  }
  g.computeVertexNormals()
  g.setAttribute('own', new THREE.BufferAttribute(Float32Array.from({ length: p.count * 3 }, (_, j) => [id, id * 7.3, 2][j % 3]), 3))
  return g
}

export const heal = { value: new Array(THREADS.length).fill(0) }, finale = { value: 0 }

// Porcelain with cracks. Each crack is dark until its thread is pulled, then gold runs along it.
function porcelain() {
  const m = new THREE.MeshPhysicalMaterial({ side: THREE.DoubleSide, roughness: 0.52, clearcoat: 0.12, clearcoatRoughness: 0.4, envMapIntensity: 0.6 })
  m.onBeforeCompile = (s) => {
    s.uniforms.heal = heal; s.uniforms.finale = finale
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 own; varying vec3 vOwn; varying vec2 vAt; varying vec3 vSpot;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvOwn = own; vAt = uv; vSpot = position;')
    s.fragmentShader = s.fragmentShader.replace('#include <common>', /* glsl */ `#include <common>
      uniform float heal[${THREADS.length}], finale; varying vec3 vOwn; varying vec2 vAt; varying vec3 vSpot; float gold = 0., gap = 0.;
      vec2 hash(vec2 p) { return fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))) * 43758.5453); }
      // distance to the border between two broken pieces
      float crack(vec2 p) {
        p += .16 * sin(p.yx * 3.1); vec2 cell = floor(p), f = fract(p), near, to; float best = 9.;
        for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 g = vec2(x, y), d = g + hash(cell + g) - f; float l = dot(d, d); if (l < best) { best = l; to = d; near = g; } }
        best = 9.;
        for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) { vec2 g = near + vec2(x, y), d = g + hash(cell + g) - f; if (dot(to - d, to - d) > 1e-5) best = min(best, dot(.5 * (to + d), normalize(d - to))); }
        return best;
      }`)
      .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
        bool green = vOwn.z > 1.5; float done = heal[int(vOwn.x + .5)], reach = smoothstep(0., .25, done * 1.3 - (green ? vAt.y : vAt.y * .8 + abs(vAt.x - .5) * .5));
        float line = crack(vAt * (green ? vec2(2.2, 4.) : vec2(2.7, 1.9) * mix(.8, 1.15, vOwn.z)) + vOwn.y), wide = fwidth(line);
        float seam = 1. - smoothstep(.022, .022 + max(wide, .012), line);
        gold = max(seam * reach, green ? 0. : reach * smoothstep(.972, .985, vAt.y)); gap = seam * (1. - reach);
        vec3 tired = green ? vec3(.2, .225, .2) : mix(vec3(.2, .2, .21), vec3(.52, .5, .48), vAt.y);
        vec3 alive = green ? mix(vec3(.05, .2, .13), vec3(.12, .36, .22), vAt.y) : mix(vec3(.42, .005, .035), vec3(.86, .2, .24), pow(vAt.y, 1.6) * mix(.6, 1., vOwn.z));
        diffuseColor.rgb = mix(tired, alive, reach); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.02, .015, .015), gap); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1., .62, .16), gold);
        if (!green) diffuseColor.rgb *= mix(.16, 1., smoothstep(.1, .85, vAt.y + vOwn.z * .12)); // darker deep between the petals`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, .3, gold);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = mix(metalnessFactor, 1., gold);')
      .replace('#include <emissivemap_fragment>', /* glsl */ `#include <emissivemap_fragment>
        float fresh = done * (1. - done) * 4.; // it glows while the gold is still running
        totalEmissiveRadiance += vec3(1., .55, .12) * gold * (.12 + fresh * 1.5 + finale * .5);`)
  }
  return m
}

export function makeRose() {
  const r = rng(4), group = new THREE.Group(), skin = porcelain(), petals = []
  for (let i = 0; i < PETALS; i++) { const k = i / (PETALS - 1), m = new THREE.Mesh(petal(k, i, r), skin); m.userData = { k, turn: i * GOLDEN }; petals.push(m); group.add(m) }
  ;[[3.42, 1.34, 1], [-0.28, 1.34, 3], [2.72, 1.12, 5], [0.42, 1.12, 7], [3.98, 1.1, 9], [-0.84, 1.1, 10]].forEach(([a, s, id]) => group.add(new THREE.Mesh(leaf(a, s, id), skin)))
  group.traverse((m) => { if (m.isMesh) m.castShadow = m.receiveShadow = true })
  return { group, open(k) { for (const m of petals) { const q = m.userData; m.scale.setScalar(1 + k * 0.12 * q.k); m.position.set(Math.cos(q.turn) * k * 0.07 * q.k, Math.sin(q.turn) * k * 0.07 * q.k, k * (1 - q.k) * 0.12) } } }
}
