// Animation timeline — keyframe display and playback

const tl = {
  currentFrame: 0,
  startFrame: 0,
  endFrame: 120,
  fps: 30,
  playing: false,
  lastTime: null,
  keyframes: new Map(),   // objectId → [{ frame, prop, value }]
  interval: null
}

function initTimeline() {
  const canvas = document.getElementById('timeline-canvas')
  const ctx = canvas.getContext('2d')

  const startInput = document.getElementById('tl-start')
  const endInput   = document.getElementById('tl-end')
  const fpsInput   = document.getElementById('tl-fps')
  const playBtn    = document.getElementById('tl-play')
  const prevBtn    = document.getElementById('tl-prev')
  const nextBtn    = document.getElementById('tl-next')

  startInput.addEventListener('change', () => { tl.startFrame = parseInt(startInput.value); draw() })
  endInput.addEventListener('change',   () => { tl.endFrame = parseInt(endInput.value); draw() })
  fpsInput.addEventListener('change',   () => { tl.fps = parseInt(fpsInput.value) })

  prevBtn.addEventListener('click', () => setFrame(tl.currentFrame - 1))
  nextBtn.addEventListener('click', () => setFrame(tl.currentFrame + 1))

  playBtn.addEventListener('click', () => {
    tl.playing ? stopPlayback() : startPlayback()
  })

  // Scrub on canvas click
  canvas.addEventListener('click', (e) => {
    const rect = canvas.getBoundingClientRect()
    const x = e.clientX - rect.left
    const frame = Math.round(tl.startFrame + (x / canvas.width) * (tl.endFrame - tl.startFrame))
    setFrame(Math.max(tl.startFrame, Math.min(tl.endFrame, frame)))
  })

  function resize() {
    const container = document.getElementById('timeline-scroll')
    canvas.width = Math.max(container.clientWidth, (tl.endFrame - tl.startFrame + 1) * 8)
    canvas.height = container.clientHeight
    draw()
  }
  new ResizeObserver(resize).observe(document.getElementById('timeline-scroll'))
  resize()
}

function setFrame(frame) {
  tl.currentFrame = Math.max(tl.startFrame, Math.min(tl.endFrame, frame))
  document.getElementById('frame-display').textContent = `Frame: ${tl.currentFrame}`
  drawTimeline()
  window.dispatchEvent(new CustomEvent('prism:frame', { detail: { frame: tl.currentFrame } }))
}

function startPlayback() {
  tl.playing = true
  document.getElementById('tl-play').textContent = '⏸'
  document.getElementById('tl-play').classList.add('playing')

  let last = performance.now()
  const msPerFrame = 1000 / tl.fps

  function tick(now) {
    if (!tl.playing) return
    if (now - last >= msPerFrame) {
      last = now
      tl.currentFrame++
      if (tl.currentFrame > tl.endFrame) tl.currentFrame = tl.startFrame
      setFrame(tl.currentFrame)
    }
    requestAnimationFrame(tick)
  }
  requestAnimationFrame(tick)
}

function stopPlayback() {
  tl.playing = false
  document.getElementById('tl-play').textContent = '▶'
  document.getElementById('tl-play').classList.remove('playing')
}

function addKeyframe(objectId, frame, prop, value) {
  if (!tl.keyframes.has(objectId)) tl.keyframes.set(objectId, [])
  const kfs = tl.keyframes.get(objectId)
  const existing = kfs.findIndex(k => k.frame === frame && k.prop === prop)
  if (existing >= 0) kfs[existing].value = value
  else kfs.push({ frame, prop, value })
  drawTimeline()
}

function drawTimeline() {
  const canvas = document.getElementById('timeline-canvas')
  if (!canvas) return
  const ctx = canvas.getContext('2d')
  const W = canvas.width, H = canvas.height
  const range = tl.endFrame - tl.startFrame || 1
  const pxPerFrame = W / range

  ctx.clearRect(0, 0, W, H)
  ctx.fillStyle = '#111111'
  ctx.fillRect(0, 0, W, H)

  // Frame markers
  ctx.fillStyle = '#222'
  ctx.font = '9px monospace'
  ctx.fillStyle = '#444'
  for (let f = tl.startFrame; f <= tl.endFrame; f++) {
    const x = (f - tl.startFrame) * pxPerFrame
    if (f % 10 === 0) {
      ctx.fillStyle = '#333'
      ctx.fillRect(x, 0, 1, H)
      ctx.fillStyle = '#555'
      ctx.fillText(f, x + 2, 12)
    } else if (f % 5 === 0) {
      ctx.fillStyle = '#252525'
      ctx.fillRect(x, 0, 1, H)
    }
  }

  // Keyframes
  let row = 0
  tl.keyframes.forEach((kfs) => {
    const y = 20 + row * 14
    ctx.fillStyle = '#1a1a1a'
    ctx.fillRect(0, y, W, 12)
    kfs.forEach(kf => {
      const x = (kf.frame - tl.startFrame) * pxPerFrame
      ctx.fillStyle = '#a855f7'
      ctx.beginPath()
      ctx.arc(x, y + 6, 4, 0, Math.PI * 2)
      ctx.fill()
    })
    row++
  })

  // Playhead
  const px = (tl.currentFrame - tl.startFrame) * pxPerFrame
  ctx.fillStyle = '#a855f7'
  ctx.fillRect(px - 1, 0, 2, H)
  ctx.beginPath()
  ctx.moveTo(px - 6, 0)
  ctx.lineTo(px + 6, 0)
  ctx.lineTo(px, 10)
  ctx.closePath()
  ctx.fill()
}

const draw = drawTimeline

window.timeline = { init: initTimeline, setFrame, addKeyframe, startPlayback, stopPlayback, state: tl }
