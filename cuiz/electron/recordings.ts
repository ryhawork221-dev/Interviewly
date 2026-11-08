import { app, desktopCapturer, protocol, screen } from "electron"
import { randomUUID } from "node:crypto"
import fs from "node:fs"
import path from "node:path"
import { Readable } from "node:stream"
import { attachRecording, type SessionRecording } from "./sessionStore"
import { makeWebmSeekable } from "./webmSeek"

export type CaptureSource = { id: string; width: number; height: number }

const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

type ActiveRecording = {
  id: string
  sessionId: string
  startedAt: number
  file: string
  stream: fs.WriteStream
}

const active = new Map<string, ActiveRecording>()

function recordingsRoot(): string {
  return path.join(app.getPath("userData"), "recordings")
}

function isId(value: string): boolean {
  return ID.test(value)
}

export function recordingPath(sessionId: string, recordingId: string): string | null {
  if (!isId(sessionId) || !isId(recordingId)) return null
  const root = path.resolve(recordingsRoot())
  const file = path.resolve(root, sessionId, `${recordingId}.webm`)
  if (file !== root && !file.startsWith(root + path.sep)) return null
  return file
}

export async function listCaptureSources(): Promise<CaptureSource[]> {
  const displays = screen.getAllDisplays()
  const sources = await desktopCapturer.getSources({
    types: ["screen"],
    thumbnailSize: { width: 1, height: 1 },
    fetchWindowIcons: false
  })
  return sources
    .map((source) => {
      const display = displays.find((item) => String(item.id) === source.display_id)
      return {
        id: source.id,
        width: Math.max(2, display?.size.width ?? 1920),
        height: Math.max(2, display?.size.height ?? 1080),
        x: display?.bounds.x ?? 0,
        y: display?.bounds.y ?? 0
      }
    })
    .sort((a, b) => a.y - b.y || a.x - b.x)
    .map(({ id, width, height }) => ({ id, width, height }))
}

export function openRecording(sessionId: string, startedAt: number): { recordingId: string } | null {
  const recordingId = randomUUID()
  const file = recordingPath(sessionId, recordingId)
  if (!file || !Number.isFinite(startedAt)) return null
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const stream = fs.createWriteStream(file)
  active.set(recordingId, { id: recordingId, sessionId, startedAt, file, stream })
  return { recordingId }
}

export function writeRecording(recordingId: string, chunk: Buffer): Promise<void> {
  const current = active.get(recordingId)
  if (!current || chunk.length === 0) return Promise.resolve()
  return new Promise((resolve, reject) => {
    current.stream.write(chunk, (error) => (error ? reject(error) : resolve()))
  })
}

function endStream(stream: fs.WriteStream): Promise<void> {
  return new Promise((resolve, reject) => {
    stream.once("error", reject)
    stream.end(() => resolve())
  })
}

export async function closeRecording(recordingId: string, endedAt: number): Promise<void> {
  const current = active.get(recordingId)
  if (!current) return
  active.delete(recordingId)
  try {
    await endStream(current.stream)
  } catch (error) {
    console.error("Could not finish the recording file:", error)
  }
  let size = 0
  try {
    size = fs.statSync(current.file).size
  } catch {
    size = 0
  }
  if (size < 1) {
    fs.rmSync(current.file, { force: true })
    return
  }
  const finishedAt = Number.isFinite(endedAt) ? endedAt : Date.now()
  try {
    const original = fs.readFileSync(current.file)
    const seekable = makeWebmSeekable(original, Math.max(0, finishedAt - current.startedAt))
    const usable =
      !!seekable &&
      seekable.length >= 4 &&
      seekable.subarray(0, 4).equals(EBML) &&
      seekable.length <= original.length + 1024 * 1024
    if (usable) {
      const temp = `${current.file}.seeking`
      fs.writeFileSync(temp, seekable)
      fs.renameSync(temp, current.file)
    }
  } catch (error) {
    console.error("Could not index the recording:", error)
  }
  const recording: SessionRecording = {
    id: current.id,
    startedAt: current.startedAt,
    endedAt: finishedAt,
    durationSec: Math.max(0, Math.round((finishedAt - current.startedAt) / 1000))
  }
  attachRecording(current.sessionId, recording)
}

const EBML = Buffer.from([0x1a, 0x45, 0xdf, 0xa3])

export function readRecording(sessionId: string, recordingId: string): Buffer | null {
  const file = recordingPath(sessionId, recordingId)
  if (!file || !fs.existsSync(file)) return null
  return fs.readFileSync(file)
}

export function deleteRecordingFiles(sessionId: string): void {
  if (!isId(sessionId)) return
  const dir = path.resolve(recordingsRoot(), sessionId)
  const root = path.resolve(recordingsRoot())
  if (dir !== root && !dir.startsWith(root + path.sep)) return
  fs.rmSync(dir, { recursive: true, force: true })
}

function notFound(): Response {
  return new Response("Not found", { status: 404 })
}

function serveFile(file: string, request: Request): Response {
  const size = fs.statSync(file).size
  const headers = {
    "Content-Type": "video/webm",
    "Accept-Ranges": "bytes",
    "Cross-Origin-Resource-Policy": "cross-origin",
    "Access-Control-Allow-Origin": "*",
    "Cache-Control": "no-store"
  }
  const match = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get("range")?.trim() ?? "")
  if (!match || size < 1) {
    return new Response(Readable.toWeb(fs.createReadStream(file)) as ReadableStream, {
      status: 200,
      headers: { ...headers, "Content-Length": String(size) }
    })
  }

  const suffix = match[1] === ""
  let start = suffix ? Math.max(0, size - Number(match[2] || 0)) : Number(match[1])
  let end = suffix || match[2] === "" ? size - 1 : Number(match[2])
  if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0) start = 0
  if (end >= size) end = size - 1
  if (start >= size || start > end) {
    return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } })
  }
  return new Response(Readable.toWeb(fs.createReadStream(file, { start, end })) as ReadableStream, {
    status: 206,
    headers: {
      ...headers,
      "Content-Range": `bytes ${start}-${end}/${size}`,
      "Content-Length": String(end - start + 1)
    }
  })
}

export function serveRecordings(): void {
  protocol.handle("media", async (request) => {
    try {
      const url = new URL(request.url)
      if (url.hostname !== "recording") return notFound()
      const parts = url.pathname.split("/").filter(Boolean)
      if (parts.length !== 2) return notFound()
      const recordingId = parts[1].replace(/\.webm$/i, "")
      const file = recordingPath(parts[0], recordingId)
      if (!file || !fs.existsSync(file)) return notFound()
      return serveFile(file, request)
    } catch (error) {
      console.error("Could not read a recording:", error)
      return notFound()
    }
  })
}
