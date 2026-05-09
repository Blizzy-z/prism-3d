// Three.js viewport — orbit camera, grid, mesh display, armature, gizmos

let scene, camera, renderer, controls
let gridHelper, axesHelper
let showBones = true
let showGrid = true
let wireframeMode = false
let currentTool = 'select'
let animationId = null

const objects = new Map()      // id → { mesh, group, data }
const boneHelpers = new Map()  // id → SkeletonHelper

function initViewport() {
  const canvas = document.getElementById('viewport')
  const container = document.getElementById('viewport-container')

  // Scene
  scene = new THREE.Scene()
  scene.background = new THREE.Color(0x080808)
  scene.fog = new THREE.FogExp2(0x080808, 0.008)

  // Camera
  camera = new THREE.PerspectiveCamera(60, 1, 0.01, 10000)
  camera.position.set(5, 4, 7)
  camera.lookAt(0, 0, 0)

  // Renderer
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFSoftShadowMap
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.0

  // Resize
  function resize() {
    const w = container.clientWidth, h = container.clientHeight
    camera.aspect = w / h
    camera.updateProjectionMatrix()
    renderer.setSize(w, h)
  }
  resize()
  new ResizeObserver(resize).observe(container)

  // Grid
  buildGrid()

  // Lights
  const ambient = new THREE.AmbientLight(0xffffff, 0.4)
  scene.add(ambient)
  const sun = new THREE.DirectionalLight(0xffffff, 1.2)
  sun.position.set(8, 12, 6)
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  sun.shadow.camera.near = 0.1
  sun.shadow.camera.far = 100
  sun.shadow.camera.top = sun.shadow.camera.right = 20
  sun.shadow.camera.bottom = sun.shadow.camera.left = -20
  scene.add(sun)
  const fill = new THREE.DirectionalLight(0x8888ff, 0.3)
  fill.position.set(-5, 3, -5)
  scene.add(fill)

  // Orbit controls (inline — no import needed)
  initOrbitControls(canvas)

  // Axes widget
  initAxesWidget()

  // Render loop
  function render() {
    animationId = requestAnimationFrame(render)
    updateOrbit()
    renderer.render(scene, camera)
    updateAxesWidget()
  }
  render()
}

// ── Grid ────────────────────────────────────────────────────────────────────
function buildGrid() {
  if (gridHelper) scene.remove(gridHelper)
  if (!showGrid) return
  gridHelper = new THREE.GridHelper(20, 20, 0x333333, 0x1e1e1e)
  gridHelper.material.opacity = 0.6
  gridHelper.material.transparent = true
  scene.add(gridHelper)

  // Axis lines
  const lineMat = (color) => new THREE.LineBasicMaterial({ color })
  const pts = (a, b) => {
    const g = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(...a), new THREE.Vector3(...b)])
    return new THREE.Line(g, lineMat(...[]))
  }
  const axisGroup = new THREE.Group()
  ;[[0xff4444,[1,0,0],[-10,0,0],[10,0,0]],[0x44ff44,[0,1,0],[0,0,0],[0,10,0]],[0x4488ff,[0,0,1],[0,0,-10],[0,0,10]]].forEach(([color,,a,b])=>{
    const g = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(...a), new THREE.Vector3(...b)])
    const l = new THREE.Line(g, new THREE.LineBasicMaterial({ color, opacity: 0.5, transparent: true }))
    axisGroup.add(l)
  })
  scene.add(axisGroup)
}

// ── Orbit controls (lightweight manual impl) ──────────────────────────────
const orbit = { active: false, button: -1, lastX: 0, lastY: 0,
  theta: 0.8, phi: 0.9, radius: 10, target: new THREE.Vector3() }

function initOrbitControls(canvas) {
  canvas.addEventListener('mousedown', e => {
    orbit.active = true; orbit.button = e.button
    orbit.lastX = e.clientX; orbit.lastY = e.clientY
    e.preventDefault()
  })
  window.addEventListener('mouseup', () => { orbit.active = false })
  window.addEventListener('mousemove', e => {
    if (!orbit.active) return
    const dx = e.clientX - orbit.lastX, dy = e.clientY - orbit.lastY
    orbit.lastX = e.clientX; orbit.lastY = e.clientY
    if (orbit.button === 0) {          // left: orbit
      orbit.theta -= dx * 0.008
      orbit.phi = Math.max(0.05, Math.min(Math.PI - 0.05, orbit.phi - dy * 0.008))
    } else if (orbit.button === 2) {   // right: pan
      const speed = orbit.radius * 0.001
      const right = new THREE.Vector3().crossVectors(
        new THREE.Vector3(Math.sin(orbit.theta)*Math.sin(orbit.phi), Math.cos(orbit.phi), Math.cos(orbit.theta)*Math.sin(orbit.phi)),
        new THREE.Vector3(0,1,0)
      ).normalize()
      const up = new THREE.Vector3(0,1,0)
      orbit.target.addScaledVector(right, -dx * speed)
      orbit.target.addScaledVector(up, dy * speed)
    }
  })
  canvas.addEventListener('wheel', e => {
    orbit.radius = Math.max(0.5, Math.min(500, orbit.radius * (1 + e.deltaY * 0.001)))
    e.preventDefault()
  }, { passive: false })
  canvas.addEventListener('contextmenu', e => e.preventDefault())
}

function updateOrbit() {
  camera.position.set(
    orbit.target.x + orbit.radius * Math.sin(orbit.theta) * Math.sin(orbit.phi),
    orbit.target.y + orbit.radius * Math.cos(orbit.phi),
    orbit.target.z + orbit.radius * Math.cos(orbit.theta) * Math.sin(orbit.phi)
  )
  camera.lookAt(orbit.target)
}

// ── Axes widget ─────────────────────────────────────────────────────────────
let axesScene, axesCamera, axesRenderer

function initAxesWidget() {
  const canvas = document.getElementById('axes-canvas')
  axesScene = new THREE.Scene()
  axesCamera = new THREE.PerspectiveCamera(50, 1, 0.1, 100)
  axesCamera.position.set(0, 0, 2.5)
  axesRenderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true })
  axesRenderer.setSize(80, 80)
  axesRenderer.setClearColor(0x000000, 0)
  const axHelper = new THREE.AxesHelper(1)
  axesScene.add(axHelper)
}

function updateAxesWidget() {
  if (!axesRenderer) return
  axesCamera.position.copy(camera.position).sub(orbit.target).normalize().multiplyScalar(2.5)
  axesCamera.lookAt(0, 0, 0)
  axesRenderer.render(axesScene, axesCamera)
}

// ── Add objects ─────────────────────────────────────────────────────────────
let objCounter = 0

function addMesh(type = 'cube', options = {}) {
  const id = ++objCounter
  let geo
  switch (type) {
    case 'sphere':   geo = new THREE.SphereGeometry(0.7, 32, 16); break
    case 'cylinder': geo = new THREE.CylinderGeometry(0.5, 0.5, 1.5, 32); break
    case 'plane':    geo = new THREE.PlaneGeometry(2, 2); break
    default:         geo = new THREE.BoxGeometry(1, 1, 1); break
  }

  const mat = new THREE.MeshStandardMaterial({
    color: options.color || 0x9966ff,
    roughness: 0.5, metalness: 0.1,
    wireframe: wireframeMode
  })
  const mesh = new THREE.Mesh(geo, mat)
  mesh.castShadow = mesh.receiveShadow = true
  mesh.userData = { id, type: 'mesh', name: options.name || `${type}_${id}` }
  scene.add(mesh)

  objects.set(id, { mesh, data: { ...mesh.userData, position: [0,0,0], rotation: [0,0,0], scale: [1,1,1] } })
  return { id, name: mesh.userData.name, type: 'mesh', icon: '⬡' }
}

function addArmature() {
  const id = ++objCounter
  const group = new THREE.Group()
  group.userData = { id, type: 'armature', name: `Armature_${id}` }

  // Root bone visual
  const boneGeo = new THREE.ConeGeometry(0.06, 0.5, 4)
  boneGeo.translate(0, 0.25, 0)
  const boneMat = new THREE.MeshBasicMaterial({ color: 0xffaa00, wireframe: true })
  const boneMesh = new THREE.Mesh(boneGeo, boneMat)
  group.add(boneMesh)

  scene.add(group)
  objects.set(id, { mesh: group, data: group.userData })
  return { id, name: group.userData.name, type: 'armature', icon: '⚡' }
}

function addLight(type = 'point') {
  const id = ++objCounter
  let light, helper
  if (type === 'directional') {
    light = new THREE.DirectionalLight(0xffffff, 0.8)
    light.position.set(3, 5, 3)
    helper = new THREE.DirectionalLightHelper(light, 0.5)
  } else {
    light = new THREE.PointLight(0xffffff, 1, 20)
    light.position.set(0, 3, 0)
    helper = new THREE.PointLightHelper(light, 0.3)
  }
  light.userData = { id, type: 'light', subtype: type, name: `${type}_light_${id}` }
  scene.add(light)
  if (helper) scene.add(helper)
  objects.set(id, { mesh: light, data: light.userData })
  return { id, name: light.userData.name, type: 'light', icon: '☀' }
}

function addCamera() {
  const id = ++objCounter
  const cam = new THREE.PerspectiveCamera(60, 1, 0.1, 1000)
  cam.position.set(4, 3, 6)
  cam.userData = { id, type: 'camera', name: `Camera_${id}` }
  const helper = new THREE.CameraHelper(cam)
  scene.add(cam, helper)
  objects.set(id, { mesh: cam, data: cam.userData })
  return { id, name: cam.userData.name, type: 'camera', icon: '📷' }
}

// ── Selection ────────────────────────────────────────────────────────────────
let selectedId = null
const raycaster = new THREE.Raycaster()
const mouse = new THREE.Vector2()

function initSelection() {
  document.getElementById('viewport').addEventListener('click', e => {
    if (currentTool !== 'select') return
    const rect = renderer.domElement.getBoundingClientRect()
    mouse.x =  ((e.clientX - rect.left) / rect.width)  * 2 - 1
    mouse.y = -((e.clientY - rect.top)  / rect.height) * 2 + 1
    raycaster.setFromCamera(mouse, camera)
    const meshes = []
    objects.forEach(({ mesh }) => { if (mesh.isMesh) meshes.push(mesh) })
    const hits = raycaster.intersectObjects(meshes, true)
    if (hits.length > 0) {
      const hit = hits[0].object
      const id = hit.userData.id ?? hit.parent?.userData?.id
      if (id) selectObject(id)
    } else {
      deselectAll()
    }
  })
}

function selectObject(id) {
  selectedId = id
  objects.forEach(({ mesh }, oid) => {
    if (mesh.isMesh) {
      mesh.material.emissive?.set(oid === id ? 0x3322aa : 0x000000)
    }
  })
  window.dispatchEvent(new CustomEvent('prism:select', { detail: { id } }))
}

function deselectAll() {
  selectedId = null
  objects.forEach(({ mesh }) => {
    if (mesh.isMesh) mesh.material.emissive?.set(0x000000)
  })
  window.dispatchEvent(new CustomEvent('prism:select', { detail: { id: null } }))
}

// ── Wireframe toggle ────────────────────────────────────────────────────────
function toggleWireframe() {
  wireframeMode = !wireframeMode
  objects.forEach(({ mesh }) => {
    if (mesh.isMesh) mesh.material.wireframe = wireframeMode
  })
}

function toggleGrid() {
  showGrid = !showGrid
  buildGrid()
}

function frameAll() {
  orbit.target.set(0, 0, 0)
  orbit.radius = 10
}

// ── Build scene from Flux IR ─────────────────────────────────────────────────
function applySceneIR(ir) {
  if (!ir || !ir.objects) return
  ir.objects.forEach(obj => {
    if (obj.type === 'mesh') {
      const added = addMesh(obj.meshType || 'cube', { name: obj.name, color: obj.color })
      const entry = objects.get(added.id)
      if (entry && obj.position) {
        entry.mesh.position.set(...obj.position)
      }
      window.dispatchEvent(new CustomEvent('prism:object-added', { detail: added }))
    }
  })
}

// ── Public API ───────────────────────────────────────────────────────────────
window.viewport = {
  init: () => { initViewport(); initSelection() },
  addMesh, addArmature, addLight, addCamera,
  toggleWireframe, toggleGrid, frameAll,
  setTool: (t) => { currentTool = t },
  applySceneIR,
  getObject: (id) => objects.get(id),
  getSelectedId: () => selectedId,
  updateObjectProp: (id, prop, value) => {
    const entry = objects.get(id)
    if (!entry) return
    const { mesh } = entry
    if (prop === 'position') mesh.position.set(...value)
    if (prop === 'rotation') mesh.rotation.set(...value.map(v => v * Math.PI / 180))
    if (prop === 'scale')    mesh.scale.set(...value)
    if (prop === 'color' && mesh.isMesh) mesh.material.color.set(value)
  }
}
