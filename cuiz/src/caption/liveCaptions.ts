import type { SttWorkerHost } from "@moonshine-ai/moonshine-wasm"

type MoonshineModule = typeof import("@moonshine-ai/moonshine-wasm")

function loadMoonshine(): Promise<MoonshineModule> {
  if (import.meta.env.DEV) return import("@moonshine-ai/moonshine-wasm")
  // Bundling turns the package's worker into a lone asset whose relative imports no longer
  // resolve, so the built app loads the package's own files, copied unchanged to moonshine/.
  const url = new URL("moonshine/index.js", document.baseURI).href
  return import(/* @vite-ignore */ url) as Promise<MoonshineModule>
}

interface CaptionHandlers {
  onStatus: (text: string) => void
  onInterim: (text: string) => void
  onCaption: (text: string) => void
  onError: (message: string) => void
}

function rms(samples: Float32Array): number {
  let sum = 0
  for (let i = 0; i < samples.length; i++) sum += (samples[i] ?? 0) * (samples[i] ?? 0)
  return samples.length > 0 ? Math.sqrt(sum / samples.length) : 0
}

function resampleTo16k(input: Float32Array, sampleRate: number): Float32Array {
  if (sampleRate === 16000) return input
  const outLength = Math.max(1, Math.round((input.length * 16000) / sampleRate))
  const out = new Float32Array(outLength)
  const step = input.length / outLength
  for (let i = 0; i < outLength; i++) {
    const start = Math.floor(i * step)
    const end = Math.max(start + 1, Math.min(input.length, Math.floor((i + 1) * step)))
    let sum = 0
    for (let j = start; j < end; j++) sum += input[j] ?? 0
    out[i] = sum / (end - start)
  }
  return out
}

function mixChannels(buffer: AudioBuffer): Float32Array {
  const length = buffer.length
  const mixed = new Float32Array(length)
  const channels = buffer.numberOfChannels
  for (let channel = 0; channel < channels; channel++) {
    const data = buffer.getChannelData(channel)
    for (let i = 0; i < length; i++) mixed[i] = (mixed[i] ?? 0) + (data[i] ?? 0) / channels
  }
  return mixed
}

function attachAudio(stream: MediaStream, host: SttWorkerHost, isStopped: () => boolean): () => void {
  const context = new AudioContext()
  const input = context.createMediaStreamSource(stream)
  const reported = stream.getAudioTracks()[0]?.getSettings().channelCount ?? 1
  const processor = context.createScriptProcessor(2048, reported > 1 ? 2 : 1, 1)
  const gain = context.createGain()
  gain.gain.value = 0
  let trailingSilence = 0
  processor.onaudioprocess = (event) => {
    if (isStopped()) return
    const pcm = resampleTo16k(mixChannels(event.inputBuffer), context.sampleRate)
    const speaking = rms(pcm) >= 0.01
    if (speaking) trailingSilence = 0
    else trailingSilence += pcm.length / 16000
    // Keep feeding silence so a line can finish, but don't spend a model pass on a quiet stream.
    const transcribe = speaking || trailingSilence < 0.6
    try {
      host.addAudio("speaker", pcm, 16000, { transcribe })
    } catch {
      /* session already closed */
    }
  }
  input.connect(processor)
  processor.connect(gain)
  gain.connect(context.destination)
  void context.resume()
  return () => {
    processor.disconnect()
    input.disconnect()
    void context.close().catch(() => undefined)
    stream.getTracks().forEach((track) => track.stop())
  }
}

export function startDesktopCaptions(handlers: CaptionHandlers): () => void {
  let stopped = false
  const stops: Array<() => void> = []
  let host: SttWorkerHost | null = null
  const stopLegacy = () => {
    const api = window.electronAPI as { stopLocalCaptions?: () => Promise<void> } | undefined
    void api?.stopLocalCaptions?.()
  }
  stopLegacy()

  let lastStatus = ""

  const openSessions = async () => {
    handlers.onStatus("Preparing captions…")
    const { ModelArch, SttWorkerHost: WorkerHost } = await loadMoonshine()
    if (stopped) return
    const worker = new WorkerHost()
    host = worker

    worker.onProgress = (_id, loaded, total) => {
      if (stopped) return
      const text = total && total > 0
        ? `Downloading caption model… ${Math.min(100, Math.round((loaded / total) * 100))}%`
        : "Downloading caption model…"
      if (text === lastStatus) return
      lastStatus = text
      handlers.onStatus(text)
    }

    worker.setListener("speaker", {
      onLineTextChanged: (event) => {
        if (!stopped) handlers.onInterim(event.line.text.trim())
      },
      onLineCompleted: (event) => {
        if (stopped) return
        handlers.onInterim("")
        const text = event.line.text.trim()
        if (text) handlers.onCaption(text)
      },
      onError: (event) => {
        if (!stopped) handlers.onError(event.error.message)
      }
    })

    await worker.loadTranscriber({
      transcriberId: "captions",
      modelArch: ModelArch.MediumStreaming,
      source: { kind: "catalog", language: "en" }
    })
    if (stopped) return
    await worker.createStream("captions", "speaker", { updateInterval: 0.2 })
    if (stopped) return
    await worker.start("speaker")
    if (stopped) return
    handlers.onStatus("Listening…")
    await startCapture(worker)
  }

  const startCapture = async (host: SttWorkerHost) => {
    try {
      const display = await navigator.mediaDevices.getDisplayMedia({ audio: true, video: true })
      if (stopped || display.getAudioTracks().length === 0) {
        display.getTracks().forEach((track) => track.stop())
        if (!stopped && display.getAudioTracks().length === 0) handlers.onError("Speaker audio was not captured.")
      } else {
        const video = display.getVideoTracks()[0]
        if (video) void video.applyConstraints({ frameRate: 1 }).catch(() => undefined)
        stops.push(attachAudio(display, host, () => stopped))
      }
    } catch {
      if (!stopped) handlers.onError("Speaker audio was not captured.")
    }
  }

  void openSessions().catch((error: unknown) => {
    if (stopped) return
    const message = error instanceof Error ? error.message : "Captions could not start."
    console.error("[captions]", message)
    handlers.onError(message)
  })

  return () => {
    stopped = true
    stops.splice(0).forEach((stop) => stop())
    host?.close()
    stopLegacy()
  }
}
