const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('prism', {
  // Backend calls
  importFile:  (path)                  => ipcRenderer.invoke('backend:import', path),
  exportFile:  (sceneJson, outputPath) => ipcRenderer.invoke('backend:export', { sceneJson, outputPath }),
  runFlux:     (source)                => ipcRenderer.invoke('backend:flux', source),

  // Menu events → viewport
  onNewScene:  (cb) => ipcRenderer.on('menu:new-scene',  cb),
  onOpenFile:  (cb) => ipcRenderer.on('menu:open-file',  (_, p)    => cb(p)),
  onImport:    (cb) => ipcRenderer.on('menu:import',     (_, p)    => cb(p)),
  onExport:    (cb) => ipcRenderer.on('menu:export',     (_, p)    => cb(p)),
  onAddMesh:   (cb) => ipcRenderer.on('add:mesh',        (_, type) => cb(type)),
  onAddArmature:(cb)=> ipcRenderer.on('add:armature',    cb),
  onAddCamera: (cb) => ipcRenderer.on('add:camera',      cb),
  onAddLight:  (cb) => ipcRenderer.on('add:light',       (_, type) => cb(type)),
  onWireframe: (cb) => ipcRenderer.on('view:wireframe',  cb),
  onGrid:      (cb) => ipcRenderer.on('view:grid',       cb),
  onBones:     (cb) => ipcRenderer.on('view:bones',      cb),
  onFrameAll:  (cb) => ipcRenderer.on('view:frame-all',  cb),
  onUpdateReady:(cb)=> ipcRenderer.on('update:ready',    cb),
  installUpdate:()  => ipcRenderer.send('update:install')
})
