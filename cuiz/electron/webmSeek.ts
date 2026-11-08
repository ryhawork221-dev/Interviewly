import { Decoder, Reader, tools } from "ts-ebml"
import Encoder from "ts-ebml/lib/EBMLEncoder"
import { concat } from "ts-ebml/lib/tools"

const EBML = Buffer.from([0x1a, 0x45, 0xdf, 0xa3])

// ts-ebml's Encoder.encode returns Buffer.concat(...).buffer. That ArrayBuffer is the
// Node pool (often 64KB) and can start at a non-zero offset, so copying it whole
// pastes leftover bytes in front of the clusters and the file will not play.
const encoder = Encoder.prototype as unknown as {
  encodeChunk: (elm: unknown) => Buffer[]
  encode: (elms: unknown[]) => ArrayBuffer
}
encoder.encode = function (this: { encodeChunk: (elm: unknown) => Buffer[] }, elms: unknown[]): ArrayBuffer {
  const parts = elms.reduce<Buffer[]>((list, elm) => list.concat(this.encodeChunk(elm)), [])
  const buf = concat(parts)
  const copy = new ArrayBuffer(buf.byteLength)
  new Uint8Array(copy).set(buf)
  return copy
}

function isWebm(file: Buffer): boolean {
  return file.length >= 4 && file.subarray(0, 4).equals(EBML)
}

// MediaRecorder writes WebM clusters without a duration or cue index, so a player
// cannot show the length or jump to a time. Rebuild the header once the file is complete.
export function makeWebmSeekable(file: Buffer, fallbackMs: number): Buffer | null {
  if (file.length < 32) return null
  const decoder = new Decoder()
  const reader = new Reader()
  reader.logging = false
  reader.use_duration_every_simpleblock = true
  const bytes = new ArrayBuffer(file.byteLength)
  new Uint8Array(bytes).set(file)
  const elements = decoder.decode(bytes)
  for (const element of elements) reader.read(element)
  reader.stop()
  if (reader.metadataSize <= 0 || reader.metadataSize >= file.length || reader.cues.length === 0) return null

  const scale = reader.timestampScale > 0 ? reader.timestampScale : 1_000_000
  const parsed = reader.duration
  const duration = parsed > 0 ? parsed : Math.round((Math.max(0, fallbackMs) * 1_000_000) / scale)
  if (!(duration > 0)) return null

  const header = Buffer.from(new Uint8Array(tools.makeMetadataSeekable(reader.metadatas, duration, reader.cues)))
  const body = file.subarray(reader.metadataSize)
  if (!isWebm(header) || body.length < 1) return null
  const out = Buffer.concat([header, body])
  if (!isWebm(out) || out.length > file.length + 1024 * 1024) return null
  return out
}
