// Properties panel — shows and edits selected object properties

function initProperties() {
  window.addEventListener('prism:select', (e) => {
    const { id } = e.detail
    if (id !== null) showObject(id)
    else clearProperties()
  })
}

function clearProperties() {
  document.getElementById('properties-content').innerHTML =
    '<div class="prop-empty">Select an object</div>'
}

function showObject(id) {
  const entry = window.viewport.getObject(id)
  if (!entry) return

  const { mesh, data } = entry
  const container = document.getElementById('properties-content')
  const pos = mesh.position
  const rot = mesh.rotation
  const scl = mesh.scale
  const color = mesh.isMesh ? '#' + mesh.material.color.getHexString() : '#ffffff'

  container.innerHTML = `
    <div class="prop-section">
      <div class="prop-section-title">OBJECT — ${data.name}</div>
      <div class="prop-row">
        <span class="prop-label">Name</span>
        <input class="prop-input" id="prop-name" value="${data.name}" />
      </div>
    </div>

    <div class="prop-section">
      <div class="prop-section-title">TRANSFORM</div>
      <div class="prop-row">
        <span class="prop-label">Position</span>
        <div class="prop-vec">
          <input class="prop-input prop-x" id="pos-x" type="number" step="0.1" value="${pos.x.toFixed(3)}" />
          <input class="prop-input prop-y" id="pos-y" type="number" step="0.1" value="${pos.y.toFixed(3)}" />
          <input class="prop-input prop-z" id="pos-z" type="number" step="0.1" value="${pos.z.toFixed(3)}" />
        </div>
      </div>
      <div class="prop-row">
        <span class="prop-label">Rotation°</span>
        <div class="prop-vec">
          <input class="prop-input prop-x" id="rot-x" type="number" step="1" value="${(rot.x*180/Math.PI).toFixed(1)}" />
          <input class="prop-input prop-y" id="rot-y" type="number" step="1" value="${(rot.y*180/Math.PI).toFixed(1)}" />
          <input class="prop-input prop-z" id="rot-z" type="number" step="1" value="${(rot.z*180/Math.PI).toFixed(1)}" />
        </div>
      </div>
      <div class="prop-row">
        <span class="prop-label">Scale</span>
        <div class="prop-vec">
          <input class="prop-input prop-x" id="scl-x" type="number" step="0.1" value="${scl.x.toFixed(3)}" />
          <input class="prop-input prop-y" id="scl-y" type="number" step="0.1" value="${scl.y.toFixed(3)}" />
          <input class="prop-input prop-z" id="scl-z" type="number" step="0.1" value="${scl.z.toFixed(3)}" />
        </div>
      </div>
    </div>

    ${mesh.isMesh ? `
    <div class="prop-section">
      <div class="prop-section-title">MATERIAL</div>
      <div class="prop-row">
        <span class="prop-label">Color</span>
        <input class="prop-input prop-color" id="mat-color" type="color" value="${color}" />
      </div>
      <div class="prop-row">
        <span class="prop-label">Roughness</span>
        <input class="prop-input" id="mat-rough" type="number" step="0.05" min="0" max="1"
          value="${mesh.material.roughness.toFixed(2)}" />
      </div>
      <div class="prop-row">
        <span class="prop-label">Metallic</span>
        <input class="prop-input" id="mat-metal" type="number" step="0.05" min="0" max="1"
          value="${mesh.material.metalness.toFixed(2)}" />
      </div>
      <div class="prop-row">
        <span class="prop-label">Wireframe</span>
        <input class="prop-checkbox" id="mat-wire" type="checkbox" ${mesh.material.wireframe ? 'checked' : ''} />
      </div>
    </div>
    ` : ''}
  `

  // Wire up inputs
  const bind = (id, fn) => {
    const el = document.getElementById(id)
    if (el) el.addEventListener('input', () => fn(el.value))
  }

  const updateVec = (prop, xi, yi, zi) => {
    const x = parseFloat(document.getElementById(xi)?.value ?? 0)
    const y = parseFloat(document.getElementById(yi)?.value ?? 0)
    const z = parseFloat(document.getElementById(zi)?.value ?? 0)
    window.viewport.updateObjectProp(id, prop, [x, y, z])
  }

  ;['pos-x','pos-y','pos-z'].forEach(i => bind(i, () => updateVec('position','pos-x','pos-y','pos-z')))
  ;['rot-x','rot-y','rot-z'].forEach(i => bind(i, () => updateVec('rotation','rot-x','rot-y','rot-z')))
  ;['scl-x','scl-y','scl-z'].forEach(i => bind(i, () => updateVec('scale','scl-x','scl-y','scl-z')))

  if (mesh.isMesh) {
    bind('mat-color', v => window.viewport.updateObjectProp(id, 'color', v))
    bind('mat-rough', v => { mesh.material.roughness = parseFloat(v) })
    bind('mat-metal', v => { mesh.material.metalness = parseFloat(v) })
    const wire = document.getElementById('mat-wire')
    if (wire) wire.addEventListener('change', () => { mesh.material.wireframe = wire.checked })
  }
}

window.properties = { init: initProperties, showObject, clearProperties }
