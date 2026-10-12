import { createReadStream } from "fs";
import { Readable } from "stream";
import { NextResponse } from "next/server";
import { recordingContentType } from "@/lib/interviewRecordingName";
import {
  InterviewRecordingError,
  deleteInterviewRecording,
  openInterviewRecording,
  saveInterviewRecordings,
} from "@/lib/interviewRecordings";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function errorResponse(err: unknown) {
  if (err instanceof InterviewRecordingError) {
    return NextResponse.json({ error: err.message }, { status: err.status });
  }
  console.error("Interview recording request failed:", err);
  return NextResponse.json({ error: "Failed to handle recording" }, { status: 500 });
}

function parseByteRange(
  header: string | null,
  size: number
): { start: number; end: number } | "invalid" | null {
  if (!header) return null;
  const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!match || size <= 0) return "invalid";
  const startRaw = match[1] ?? "";
  const endRaw = match[2] ?? "";
  if (!startRaw && !endRaw) return "invalid";

  let start: number;
  let end: number;
  if (!startRaw) {
    const suffix = Number(endRaw);
    if (!Number.isFinite(suffix) || suffix <= 0) return "invalid";
    start = Math.max(0, size - suffix);
    end = size - 1;
  } else {
    start = Number(startRaw);
    end = endRaw ? Number(endRaw) : size - 1;
  }
  if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || start >= size || start > end) {
    return "invalid";
  }
  return { start, end: Math.min(end, size - 1) };
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const form = await request.formData();
    if (request.signal.aborted) return new NextResponse(null, { status: 499 });
    const files = form
      .getAll("files")
      .filter((item): item is File => item instanceof File);
    const recordings = await saveInterviewRecordings(id, files, request.signal);
    if (request.signal.aborted) return new NextResponse(null, { status: 499 });
    return NextResponse.json({ recordings });
  } catch (err) {
    if (request.signal.aborted || (err instanceof Error && err.name === "AbortError")) {
      return new NextResponse(null, { status: 499 });
    }
    return errorResponse(err);
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const filename = new URL(request.url).searchParams.get("name")?.trim() ?? "";
    if (!filename) {
      return NextResponse.json({ error: "Recording name is required" }, { status: 400 });
    }
    const recordings = await deleteInterviewRecording(id, filename);
    return NextResponse.json({ recordings });
  } catch (err) {
    return errorResponse(err);
  }
}

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const requestUrl = new URL(request.url);
    const filename = requestUrl.searchParams.get("name")?.trim() ?? "";
    const asDownload = requestUrl.searchParams.get("download") === "1";
    if (!filename) {
      return NextResponse.json({ error: "Recording name is required" }, { status: 400 });
    }

    const { filePath, size } = await openInterviewRecording(id, filename);
    const contentType = recordingContentType(filename);
    if (size <= 0) {
      return new Response(null, {
        status: 200,
        headers: {
          "Content-Type": contentType,
          "Content-Length": "0",
          "Accept-Ranges": "bytes",
        },
      });
    }
    const range = parseByteRange(request.headers.get("range"), size);
    if (range === "invalid") {
      return new NextResponse(null, {
        status: 416,
        headers: { "Content-Range": `bytes */${size}` },
      });
    }

    const start = range?.start ?? 0;
    const end = range?.end ?? size - 1;
    const nodeStream = createReadStream(filePath, { start, end });
    const webStream = Readable.toWeb(nodeStream) as ReadableStream<Uint8Array>;
    const headers = new Headers({
      "Content-Type": contentType,
      "Accept-Ranges": "bytes",
      "Content-Length": String(end - start + 1),
      "Cache-Control": "private, max-age=3600",
      "Content-Disposition": `${asDownload ? "attachment" : "inline"}; filename="${filename.replace(/"/g, "")}"`,
    });
    if (range) headers.set("Content-Range", `bytes ${start}-${end}/${size}`);

    return new Response(webStream, { status: range ? 206 : 200, headers });
  } catch (err) {
    return errorResponse(err);
  }
}
