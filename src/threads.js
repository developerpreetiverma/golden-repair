import * as THREE from 'three'
import { mix, rng } from './util.js'
import { THREADS } from './words.js'

const NODES = 29, GAP = 0.052, STEP = 1 / 120

// Letters hang on ropes. Each rope is a row of points that remember where they just were (Verlet).
export function makeThreads(top) {
  const r = rng(8), abc = [...new Set(THREADS.join('') + ' ')], CELL = 96, across = 8, down = Math.ceil(abc.length / across)
  const c = document.createElement('canvas'); c.width = CELL * across; c.height = CELL * down
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.font = "500 78px 'Cormorant Garamond', Georgia, serif"; g.textAlign = 'center'; g.textBaseline = 'middle'
  abc.forEach((a, i) => g.fillText(a, ((i % across) + 0.5) * CELL, (Math.floor(i / across) + 0.5) * CELL))
  const map = new THREE.CanvasTexture(c); map.anisotropy = 8

  const ropes = THREADS.map((text, i) => {
    const k = i / (THREADS.length - 1), x = mix(-1.36, 1.36, k), y = top - 0.12 - Math.sin(k * Math.PI) * 0.42 + (r() - 0.5) * 0.06, n = NODES - 2 + Math.floor(r() * 3) - Math.round(Math.abs(k - 0.5) * 3)
    const line = `${text}   `, letters = [...line.repeat(8)].slice(0, n)
    return { x, y, n, letters, done: 0, gold: 0, held: false, p: Array.from({ length: n }, (_, j) => [x, y - j * GAP, 0.12]), old: Array.from({ length: n }, (_, j) => [x, y - j * GAP, 0.12]), phase: r() * 9 }
  })
  const total = ropes.reduce((a, q) => a + q.n, 0), quad = new THREE.PlaneGeometry(0.114, 0.114)
  const cell = new Float32Array(total * 2); let n = 0
  for (const q of ropes) for (const l of q.letters) { const i = abc.indexOf(l); cell.set([(i % across) / across, 1 - (Math.floor(i / across) + 1) / down], n * 2); n++ }
  quad.setAttribute('cell', new THREE.InstancedBufferAttribute(cell, 2))
  const mat = new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false })
  mat.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 cell;').replace('#include <uv_vertex>', `vMapUv = cell + uv / vec2(${across}., ${down}.);`)
    s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', 'diffuseColor.a *= texture2D(map, vMapUv).a;')
  }
  const mesh = new THREE.InstancedMesh(quad, mat, total), shade = new THREE.InstancedMesh(quad, mat.clone(), total)
  shade.material.onBeforeCompile = mat.onBeforeCompile; shade.material.color.set('#031211'); shade.material.opacity = 0.4
  const beads = new THREE.InstancedMesh(new THREE.SphereGeometry(0.034, 20, 14), new THREE.MeshPhysicalMaterial({ roughness: 0.25, metalness: 0.6, clearcoat: 0.6 }), ropes.length); beads.castShadow = true
  for (const m of [mesh, shade, beads]) m.frustumCulled = false
  const pale = new THREE.Color('#cfd9d2'), bright = new THREE.Color('#ffc861'), dull = new THREE.Color('#8b9a94'), rich = new THREE.Color('#ffb02e'), tint = new THREE.Color()

  let clock = 0, spare = 0
  function tick() {
    clock += STEP
    for (const q of ropes) {
      const breeze = Math.sin(clock * 1.1 + q.x * 1.7) * 0.05 + Math.sin(clock * 2.3 + q.phase) * 0.025
      for (let j = 1; j < q.n; j++) for (let a = 0; a < 3; a++) {
        const v = q.p[j][a], push = a === 0 ? breeze : a === 1 ? -4.4 : (0.12 - v) * 3
        q.p[j][a] = v + (v - q.old[j][a]) * 0.988 + push * STEP * STEP; q.old[j][a] = v
      }
      const stretch = q.held ? 1.3 : 1
      for (let pass = 0; pass < 22; pass++) {
        if (q.held) for (let a = 0; a < 2; a++) q.p[q.n - 1][a] += (q.held[a] - q.p[q.n - 1][a]) * 0.6
        q.p[0][0] = q.x; q.p[0][1] = q.y
        for (let j = 1; j < q.n; j++) { // keep neighbours one letter apart
          const A = q.p[j - 1], B = q.p[j], dx = B[0] - A[0], dy = B[1] - A[1], dz = B[2] - A[2], d = Math.hypot(dx, dy, dz) || 1e-6, s = ((d - GAP * stretch) / d) * (d > GAP * stretch ? 0.5 : 0.12)
          B[0] -= dx * s; B[1] -= dy * s; B[2] -= dz * s; if (j > 1) { A[0] += dx * s; A[1] += dy * s; A[2] += dz * s }
        }
      }
    }
  }
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), S = new THREE.Vector3(1, 1, 1), Z = new THREE.Vector3(0, 0, 1)
  return {
    ropes, objects: [shade, mesh, beads],
    update(dt) {
      spare = Math.min(0.1, spare + dt); while (spare > STEP) { tick(); spare -= STEP }
      let i = 0
      ropes.forEach((q, k) => {
        for (let j = 0; j < q.n; j++, i++) {
          const a = q.p[Math.max(0, j - 1)], b = q.p[Math.min(q.n - 1, j + 1)]
          Q.setFromAxisAngle(Z, Math.atan2(b[1] - a[1], b[0] - a[0]))
          mesh.setMatrixAt(i, M.compose(P.set(...q.p[j]), Q, S)); shade.setMatrixAt(i, M.compose(P.set(q.p[j][0] + 0.13, q.p[j][1] - 0.1, -0.75), Q, S))
          const run = Math.min(1, Math.max(0, q.gold * 1.5 - (1 - j / q.n) * 0.5)) // gold climbs from the end you pulled
          mesh.setColorAt(i, tint.copy(pale).lerp(bright, run))
        }
        beads.setMatrixAt(k, M.compose(P.set(q.p[q.n - 1][0], q.p[q.n - 1][1] - 0.06, 0.12), Q.identity(), S)); beads.setColorAt(k, tint.copy(dull).lerp(rich, q.gold))
      })
      for (const m of [mesh, shade, beads]) { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true }
    },
  }
}
