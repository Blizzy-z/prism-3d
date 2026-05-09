// Outliner panel — scene hierarchy list

const outlinerItems = new Map()  // id → { data, el }

function initOutliner() {
  const addBtn = document.getElementById('add-object-btn')
  const addMenu = document.getElementById('add-menu')

  addBtn.addEventListener('click', (e) => {
    e.stopPropagation()
    addMenu.classList.toggle('hidden')
  })

  document.addEventListener('click', () => addMenu.classList.add('hidden'))

  addMenu.addEventListener('click', (e) => {
    const action = e.target.dataset.action
    if (!action) return
    addMenu.classList.add('hidden')
    handleAddAction(action)
  })

  window.addEventListener('prism:object-added', (e) => {
    addToOutliner(e.detail)
  })

  window.addEventListener('prism:select', (e) => {
    const { id } = e.detail
    outlinerItems.forEach((item, oid) => {
      item.el.classList.toggle('selected', oid === id)
    })
  })
}

function handleAddAction(action) {
  let obj
  if (action.startsWith('mesh-')) {
    const type = action.replace('mesh-', '')
    obj = window.viewport.addMesh(type)
  } else if (action === 'armature') {
    obj = window.viewport.addArmature()
  } else if (action === 'camera') {
    obj = window.viewport.addCamera()
  } else if (action === 'light-point') {
    obj = window.viewport.addLight('point')
  } else if (action === 'light-dir') {
    obj = window.viewport.addLight('directional')
  }
  if (obj) addToOutliner(obj)
}

function addToOutliner(data) {
  const list = document.getElementById('outliner-list')
  const el = document.createElement('div')
  el.className = 'outliner-item'
  el.dataset.id = data.id
  el.innerHTML = `
    <span class="outliner-icon">${data.icon || '⬡'}</span>
    <span class="outliner-name">${data.name}</span>
    <span class="outliner-vis" title="Toggle visibility">👁</span>
  `

  el.addEventListener('click', (e) => {
    if (e.target.classList.contains('outliner-vis')) return
    window.viewport.getObject && window.dispatchEvent(
      new CustomEvent('prism:select', { detail: { id: data.id } })
    )
    window.properties?.showObject(data.id)
  })

  el.querySelector('.outliner-vis').addEventListener('click', () => {
    const obj = window.viewport.getObject(data.id)
    if (obj?.mesh) {
      obj.mesh.visible = !obj.mesh.visible
      el.querySelector('.outliner-vis').style.opacity = obj.mesh.visible ? '1' : '0.3'
    }
  })

  list.appendChild(el)
  outlinerItems.set(data.id, { data, el })
}

window.outliner = { init: initOutliner, addToOutliner }
