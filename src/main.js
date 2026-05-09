const { app, BrowserWindow, ipcMain, dialog, Menu } = require('electron')
const { autoUpdater } = require('electron-updater')
const path = require('path')
const { spawn } = require('child_process')
const fs = require('fs')

let mainWindow
let pythonServer

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1600,
    height: 1000,
    minWidth: 1000,
    minHeight: 700,
    backgroundColor: '#0a0a0a',
    titleBarStyle: 'hiddenInset',
    trafficLightPosition: { x: 16, y: 16 },
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    },
    icon: path.join(__dirname, '../assets/icon.icns'),
    title: 'Prism'
  })

  mainWindow.loadFile(path.join(__dirname, 'renderer/index.html'))
  mainWindow.on('closed', () => {
    mainWindow = null
    if (pythonServer) pythonServer.kill()
  })
}

function startPythonServer() {
  const isPacked = app.isPackaged
  const pythonPath = isPacked
    ? path.join(process.resourcesPath, 'python', 'prism_backend')
    : 'python3'
  const scriptPath = path.join(__dirname, 'python', 'backend.py')
  const args = isPacked ? [] : [scriptPath]

  pythonServer = spawn(pythonPath, args, { stdio: 'pipe' })
  pythonServer.stderr.on('data', d => console.error('[Python]', d.toString()))
  pythonServer.on('error', e => console.error('Python failed:', e))
}

function buildMenu() {
  const template = [
    {
      label: 'File',
      submenu: [
        {
          label: 'New Scene',
          accelerator: 'CmdOrCtrl+N',
          click: () => mainWindow.webContents.send('menu:new-scene')
        },
        {
          label: 'Open Scene...',
          accelerator: 'CmdOrCtrl+O',
          click: async () => {
            const { filePaths } = await dialog.showOpenDialog(mainWindow, {
              properties: ['openFile'],
              filters: [
                { name: 'Flux Scene', extensions: ['flx'] },
                { name: 'All Supported', extensions: ['flx', 'obj', 'gltf', 'glb', 'fbx'] }
              ]
            })
            if (filePaths.length > 0) {
              mainWindow.webContents.send('menu:open-file', filePaths[0])
            }
          }
        },
        {
          label: 'Import...',
          accelerator: 'CmdOrCtrl+I',
          click: async () => {
            const { filePaths } = await dialog.showOpenDialog(mainWindow, {
              properties: ['openFile'],
              filters: [
                { name: '3D Files', extensions: ['obj', 'gltf', 'glb', 'fbx', 'stl', 'ply', 'dae'] }
              ]
            })
            if (filePaths.length > 0) {
              mainWindow.webContents.send('menu:import', filePaths[0])
            }
          }
        },
        {
          label: 'Export...',
          accelerator: 'CmdOrCtrl+E',
          click: async () => {
            const { filePath } = await dialog.showSaveDialog(mainWindow, {
              defaultPath: 'scene.gltf',
              filters: [
                { name: 'GLTF', extensions: ['gltf'] },
                { name: 'GLB', extensions: ['glb'] },
                { name: 'OBJ', extensions: ['obj'] },
                { name: 'STL', extensions: ['stl'] },
                { name: 'Flux', extensions: ['flx'] }
              ]
            })
            if (filePath) {
              mainWindow.webContents.send('menu:export', filePath)
            }
          }
        },
        { type: 'separator' },
        { role: 'quit' }
      ]
    },
    {
      label: 'Add',
      submenu: [
        { label: 'Mesh → Cube',     click: () => mainWindow.webContents.send('add:mesh', 'cube') },
        { label: 'Mesh → Sphere',   click: () => mainWindow.webContents.send('add:mesh', 'sphere') },
        { label: 'Mesh → Cylinder', click: () => mainWindow.webContents.send('add:mesh', 'cylinder') },
        { label: 'Mesh → Plane',    click: () => mainWindow.webContents.send('add:mesh', 'plane') },
        { type: 'separator' },
        { label: 'Armature',        click: () => mainWindow.webContents.send('add:armature') },
        { label: 'Camera',          click: () => mainWindow.webContents.send('add:camera') },
        { label: 'Point Light',     click: () => mainWindow.webContents.send('add:light', 'point') },
        { label: 'Directional Light', click: () => mainWindow.webContents.send('add:light', 'directional') }
      ]
    },
    {
      label: 'View',
      submenu: [
        { label: 'Toggle Wireframe', accelerator: 'Z',        click: () => mainWindow.webContents.send('view:wireframe') },
        { label: 'Toggle Grid',      accelerator: 'G',        click: () => mainWindow.webContents.send('view:grid') },
        { label: 'Toggle Bones',     accelerator: 'B',        click: () => mainWindow.webContents.send('view:bones') },
        { type: 'separator' },
        { label: 'Frame All',        accelerator: 'Numpad0',  click: () => mainWindow.webContents.send('view:frame-all') },
        { type: 'separator' },
        { role: 'toggleDevTools' },
        { role: 'togglefullscreen' }
      ]
    },
    {
      label: 'Help',
      submenu: [
        { label: 'Flux Docs', click: () => mainWindow.webContents.send('menu:flux-docs') }
      ]
    }
  ]
  Menu.setApplicationMenu(Menu.buildFromTemplate(template))
}

// IPC: forward import/export to Python backend
ipcMain.handle('backend:import', async (_, filePath) => {
  return new Promise((resolve, reject) => {
    const req = require('http').request(
      { host: 'localhost', port: 7701, path: '/import', method: 'POST',
        headers: { 'Content-Type': 'application/json' } },
      (res) => {
        let data = ''
        res.on('data', c => data += c)
        res.on('end', () => resolve(JSON.parse(data)))
      }
    )
    req.on('error', reject)
    req.write(JSON.stringify({ path: filePath }))
    req.end()
  })
})

ipcMain.handle('backend:export', async (_, { sceneJson, outputPath }) => {
  return new Promise((resolve, reject) => {
    const body = JSON.stringify({ scene: sceneJson, path: outputPath })
    const req = require('http').request(
      { host: 'localhost', port: 7701, path: '/export', method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) } },
      (res) => {
        let data = ''
        res.on('data', c => data += c)
        res.on('end', () => resolve(JSON.parse(data)))
      }
    )
    req.on('error', reject)
    req.write(body)
    req.end()
  })
})

ipcMain.handle('backend:flux', async (_, source) => {
  return new Promise((resolve, reject) => {
    const body = JSON.stringify({ source })
    const req = require('http').request(
      { host: 'localhost', port: 7701, path: '/flux', method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) } },
      (res) => {
        let data = ''
        res.on('data', c => data += c)
        res.on('end', () => resolve(JSON.parse(data)))
      }
    )
    req.on('error', reject)
    req.write(body)
    req.end()
  })
})

app.whenReady().then(() => {
  startPythonServer()
  createWindow()
  buildMenu()
  setTimeout(() => autoUpdater.checkForUpdatesAndNotify().catch(() => {}), 3000)
})

app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit() })
app.on('activate', () => { if (!mainWindow) createWindow() })

autoUpdater.on('update-downloaded', () => mainWindow?.webContents.send('update:ready'))
ipcMain.on('update:install', () => autoUpdater.quitAndInstall())
