// Main app bootstrap — wires everything together after Three.js loads

function waitForThree(cb, attempts = 0) {
  if (typeof THREE !== 'undefined') { cb(); return }
  if (attempts > 50) { console.error('Three.js failed to load'); return }
  setTimeout(() => waitForThree(cb, attempts + 1), 100)
}

waitForThree(() => {
  window.viewport.init()
  window.outliner.init()
  window.properties.init()
  window.timeline.init()
  wireToolbar()
  wireMenuEvents()
  wireFluxPanel()
  wireKeyboard()

  // Add a default cube so the scene isn't empty
  const obj = window.viewport.addMesh('cube', { name: 'Cube', color: 0x9966ff })
  window.outliner.addToOutliner(obj)

  updateViewportInfo()
})

// ── Toolbar ──────────────────────────────────────────────────────────────────
function wireToolbar() {
  document.querySelectorAll('.tool-btn[data-tool]').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.tool-btn[data-tool]').forEach(b => b.classList.remove('active'))
      btn.classList.add('active')
      window.viewport.setTool(btn.dataset.tool)
    })
  })

  document.querySelectorAll('.mode-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.mode-btn').forEach(b => b.classList.remove('active'))
      btn.classList.add('active')
    })
  })

  document.getElementById('btn-wireframe').addEventListener('click', (e) => {
    window.viewport.toggleWireframe()
    e.currentTarget.classList.toggle('toggled')
  })

  document.getElementById('btn-grid').addEventListener('click', (e) => {
    window.viewport.toggleGrid()
    e.currentTarget.classList.toggle('toggled')
  })

  document.getElementById('btn-bones').addEventListener('click', (e) => {
    e.currentTarget.classList.toggle('toggled')
  })

  document.getElementById('btn-play').addEventListener('click', () => {
    window.timeline.state.playing
      ? window.timeline.stopPlayback()
      : window.timeline.startPlayback()
  })

  document.getElementById('btn-flux').addEventListener('click', () => {
    document.getElementById('flux-panel').classList.toggle('hidden')
  })
}

// ── Menu events from main process ─────────────────────────────────────────────
function wireMenuEvents() {
  window.prism.onNewScene(() => {
    // TODO: clear scene and reset
    console.log('New scene')
  })

  window.prism.onImport(async (filePath) => {
    try {
      const result = await window.prism.importFile(filePath)
      if (result.error) { alert('Import error: ' + result.error); return }
      if (result.scene) window.viewport.applySceneIR(result.scene)
    } catch (e) {
      console.error('Import failed:', e)
    }
  })

  window.prism.onExport(async (filePath) => {
    try {
      const result = await window.prism.exportFile({}, filePath)
      if (result.error) alert('Export error: ' + result.error)
      else alert('Exported to: ' + filePath)
    } catch (e) {
      console.error('Export failed:', e)
    }
  })

  window.prism.onAddMesh(type => {
    const obj = window.viewport.addMesh(type)
    window.outliner.addToOutliner(obj)
  })

  window.prism.onAddArmature(() => {
    const obj = window.viewport.addArmature()
    window.outliner.addToOutliner(obj)
  })

  window.prism.onAddCamera(() => {
    const obj = window.viewport.addCamera()
    window.outliner.addToOutliner(obj)
  })

  window.prism.onAddLight(type => {
    const obj = window.viewport.addLight(type)
    window.outliner.addToOutliner(obj)
  })

  window.prism.onWireframe(() => window.viewport.toggleWireframe())
  window.prism.onGrid(()      => window.viewport.toggleGrid())
  window.prism.onFrameAll(()  => window.viewport.frameAll())

  window.prism.onUpdateReady(() => {
    document.getElementById('update-badge').classList.remove('hidden')
  })
  document.getElementById('install-update')?.addEventListener('click', () => {
    window.prism.installUpdate()
  })
}

// ── Flux panel ────────────────────────────────────────────────────────────────
function wireFluxPanel() {
  document.getElementById('flux-run-btn').addEventListener('click', async () => {
    const source = document.getElementById('flux-editor').value
    try {
      const result = await window.prism.runFlux(source)
      if (result.error) {
        alert('Flux error:\n' + result.error)
      } else if (result.scene) {
        window.viewport.applySceneIR(result.scene)
      }
    } catch (e) {
      console.error('Flux run failed:', e)
    }
  })

  document.getElementById('flux-close-btn').addEventListener('click', () => {
    document.getElementById('flux-panel').classList.add('hidden')
  })
}

// ── Keyboard shortcuts ────────────────────────────────────────────────────────
function wireKeyboard() {
  document.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return
    switch (e.key.toLowerCase()) {
      case 'q': clickTool('select');  break
      case 'w': clickTool('move');    break
      case 'e': clickTool('rotate');  break
      case 'r': clickTool('scale');   break
      case 'z': window.viewport.toggleWireframe(); break
      case 'g': window.viewport.toggleGrid(); break
      case 'b': document.getElementById('btn-bones').click(); break
      case ' ': e.preventDefault()
        window.timeline.state.playing
          ? window.timeline.stopPlayback()
          : window.timeline.startPlayback()
        break
      case 'arrowleft':  window.timeline.setFrame(window.timeline.state.currentFrame - 1); break
      case 'arrowright': window.timeline.setFrame(window.timeline.state.currentFrame + 1); break
      case 'delete': case 'backspace':
        // TODO: delete selected object
        break
    }
  })
}

function clickTool(name) {
  const btn = document.querySelector(`.tool-btn[data-tool="${name}"]`)
  if (btn) btn.click()
}

// ── Viewport info overlay ─────────────────────────────────────────────────────
function updateViewportInfo() {
  const el = document.getElementById('viewport-info')
  const update = () => {
    el.textContent = `Vertices: — | Objects: — | Frame: ${window.timeline?.state?.currentFrame ?? 0}`
  }
  update()
  window.addEventListener('prism:frame', update)
  setInterval(update, 500)
}
