const FRAME_RATE = 15
const AUDIO_BPS = 48_000
const REFERENCE_WIDTH = 1920
const REFERENCE_HEIGHT = 1080
// 128 kbps at 1920x1080 is about 1.3 MB/min with audio. The largest screen scales this rate.
const VIDEO_BPS_AT_1080P = 128_000

function videoBitrate(screens: Array<{ w: number; h: number }>): number {
  const highest = screens.reduce((max, screen) => Math.max(max, screen.w * screen.h), 0)
  const perScreen = Math.round((VIDEO_BPS_AT_1080P * highest) / (REFERENCE_WIDTH * REFERENCE_HEIGHT))
  return Math.max(1, perScreen) * Math.max(1, screens.length)
}

type CaptureSource = { id: string; width: number; height: number }

type RecordingApi = {
  listCaptureSources?: () => Promise<CaptureSource[]>
  openRecording?: (sessionId: string, startedAt: number) => Promise<{ recordingId: string } | null>
  writeRecording?: (recordingId: string, chunk: Uint8Array) => Promise<void>
  closeRecording?: (recordingId: string, endedAt: number) => Promise<void>
}

type ActiveRecording = {
  id: string
  recorder: MediaRecorder
  streams: MediaStream[]
  videos: HTMLVideoElement[]
  context: AudioContext | null
  timer: number
  writing: Promise<void>
}

type ScreenCapture = { source: CaptureSource; stream: MediaStream; video: HTMLVideoElement }

let active: ActiveRecording | null = null
let gate: Promise<void> = Promise.resolve()

function bridge(): RecordingApi | undefined {
  return window.electronAPI as RecordingApi | undefined
}

function chain(task: () => Promise<void>): Promise<void> {
  const run = gate.then(task, task)
  gate = run.then(
    () => undefined,
    () => undefined
  )
  return run
}

function mimeType(): string {
  const candidates = ["video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"]
  return candidates.find((item) => MediaRecorder.isTypeSupported(item)) ?? ""
}

function even(value: number): number {
  const rounded = Math.max(2, Math.round(value))
  return rounded % 2 === 0 ? rounded : rounded + 1
}

function desktopRequest(sourceId: string, withAudio: boolean): MediaStreamConstraints {
  const video = {
    mandatory: {
      chromeMediaSource: "desktop",
      chromeMediaSourceId: sourceId,
      minFrameRate: FRAME_RATE,
      maxFrameRate: FRAME_RATE
    }
  }
  const audio = withAudio ? { mandatory: { chromeMediaSource: "desktop" } } : false
  return { audio, video } as MediaStreamConstraints
}

async function captureScreen(source: CaptureSource, withAudio: boolean): Promise<MediaStream> {
  try {
    return await navigator.mediaDevices.getUserMedia(desktopRequest(source.id, withAudio))
  } catch (error) {
    if (!withAudio) throw error
    console.error("System audio was not captured:", error)
    return navigator.mediaDevices.getUserMedia(desktopRequest(source.id, false))
  }
}

async function openPreview(stream: MediaStream): Promise<HTMLVideoElement> {
  const video = document.createElement("video")
  video.muted = true
  video.playsInline = true
  video.setAttribute("aria-hidden", "true")
  video.style.cssText = "position:fixed;left:0;top:0;width:1px;height:1px;opacity:0;pointer-events:none"
  video.srcObject = stream
  document.body.appendChild(video)
  await video.play()
  return video
}

async function captureScreens(sources: CaptureSource[]): Promise<ScreenCapture[]> {
  const captured: ScreenCapture[] = []
  let needAudio = true
  for (const source of sources) {
    try {
      const stream = await captureScreen(source, needAudio)
      try {
        const video = await openPreview(stream)
        if (stream.getAudioTracks().length > 0) needAudio = false
        captured.push({ source, stream, video })
      } catch (error) {
        for (const track of stream.getTracks()) track.stop()
        throw error
      }
    } catch (error) {
      console.error("A screen was not captured:", error)
    }
  }
  return captured
}

function layout(screens: ScreenCapture[]): { width: number; height: number; tiles: Array<ScreenCapture & { x: number; w: number; h: number }> } {
  let x = 0
  const tiles = screens.map((screen) => {
    const tile = {
      ...screen,
      x,
      w: even(screen.video.videoWidth || screen.source.width),
      h: even(screen.video.videoHeight || screen.source.height)
    }
    x += tile.w
    return tile
  })
  return {
    width: even(tiles.reduce((max, tile) => Math.max(max, tile.x + tile.w), 0)),
    height: even(Math.max(...tiles.map((tile) => tile.h))),
    tiles
  }
}

function mixAudio(tracks: MediaStreamTrack[]): { track: MediaStreamTrack | null; context: AudioContext | null } {
  if (tracks.length === 0) return { track: null, context: null }
  if (tracks.length === 1) return { track: tracks[0], context: null }
  const context = new AudioContext()
  const destination = context.createMediaStreamDestination()
  for (const track of tracks) {
    context.createMediaStreamSource(new MediaStream([track])).connect(destination)
  }
  return { track: destination.stream.getAudioTracks()[0] ?? null, context }
}

function release(current: ActiveRecording): void {
  window.clearInterval(current.timer)
  for (const video of current.videos) {
    video.pause()
    video.srcObject = null
    video.remove()
  }
  for (const stream of current.streams) {
    for (const track of stream.getTracks()) track.stop()
  }
  void current.context?.close()
}

async function start(sessionId: string): Promise<void> {
  await stop()
  const api = bridge()
  if (!api?.listCaptureSources || !api.openRecording || !api.writeRecording || !api.closeRecording) return
  const sources = await api.listCaptureSources()
  if (sources.length === 0) {
    console.error("No screens were available to record.")
    return
  }
  const startedAt = Date.now()
  const opened = await api.openRecording(sessionId, startedAt)
  if (!opened) return

  let screens: ScreenCapture[] = []
  let mic: MediaStream | null = null
  try {
    screens = await captureScreens(sources)
    if (screens.length === 0) throw new Error("No screen was captured")
    try {
      mic = await navigator.mediaDevices.getUserMedia({ audio: true })
    } catch (error) {
      console.error("Microphone was not captured:", error)
    }
    const placed = layout(screens)
    const canvas = document.createElement("canvas")
    canvas.width = placed.width
    canvas.height = placed.height
    const ctx = canvas.getContext("2d", { alpha: false })
    if (!ctx) throw new Error("Could not prepare the recording canvas")
    ctx.imageSmoothingEnabled = false
    const draw = () => {
      ctx.fillStyle = "#000"
      ctx.fillRect(0, 0, canvas.width, canvas.height)
      for (const tile of placed.tiles) {
        if (tile.video.readyState >= 2) ctx.drawImage(tile.video, tile.x, 0, tile.w, tile.h)
      }
    }
    draw()
    const canvasStream = canvas.captureStream(FRAME_RATE)
    const canvasTrack = canvasStream.getVideoTracks()[0]
    if (canvasTrack) canvasTrack.contentHint = "text"
    const audioTracks = [
      ...screens.flatMap((screen) => screen.stream.getAudioTracks()),
      ...(mic ? mic.getAudioTracks() : [])
    ]
    const mixed = mixAudio(audioTracks)
    if (mixed.track) canvasStream.addTrack(mixed.track)
    if (mixed.context) void mixed.context.resume()

    const mime = mimeType()
    const recorder = new MediaRecorder(canvasStream, {
      ...(mime ? { mimeType: mime } : {}),
      videoBitsPerSecond: videoBitrate(placed.tiles),
      audioBitsPerSecond: AUDIO_BPS
    })
    const current: ActiveRecording = {
      id: opened.recordingId,
      recorder,
      streams: [...screens.map((screen) => screen.stream), canvasStream, ...(mic ? [mic] : [])],
      videos: screens.map((screen) => screen.video),
      context: mixed.context,
      timer: window.setInterval(draw, Math.round(1000 / FRAME_RATE)),
      writing: Promise.resolve()
    }
    recorder.ondataavailable = (event) => {
      if (!event.data.size) return
      const chunk = event.data
      current.writing = current.writing.then(async () => {
        const bytes = new Uint8Array(await chunk.arrayBuffer())
        await api.writeRecording?.(current.id, bytes)
      })
    }
    active = current
    recorder.start(2000)
  } catch (error) {
    console.error("Could not start the recording:", error)
    if (active?.id === opened.recordingId) {
      const current = active
      active = null
      if (current.recorder.state !== "inactive") current.recorder.stop()
      release(current)
    } else {
      for (const screen of screens) {
        screen.video.pause()
        screen.video.srcObject = null
        screen.video.remove()
        for (const track of screen.stream.getTracks()) track.stop()
      }
      mic?.getTracks().forEach((track) => track.stop())
    }
    await api.closeRecording(opened.recordingId, Date.now())
  }
}

async function stop(): Promise<void> {
  const current = active
  if (!current) return
  active = null
  if (current.recorder.state !== "inactive") {
    await new Promise<void>((resolve) => {
      current.recorder.addEventListener("stop", () => resolve(), { once: true })
      current.recorder.stop()
    })
  }
  try {
    await current.writing
  } catch (error) {
    console.error("Could not save part of the recording:", error)
  }
  release(current)
  await bridge()?.closeRecording?.(current.id, Date.now())
}

export function startSessionRecording(sessionId: string): Promise<void> {
  return chain(() => start(sessionId))
}

export function stopSessionRecording(): Promise<void> {
  return chain(() => stop())
}
