import { readFile } from "fs/promises";
import path from "path";
import { NextResponse } from "next/server";
import { AVATAR_UPLOAD_DIR } from "@/lib/avatarServer";

const CONTENT_TYPES: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
};

/** Uploads land after the server starts, so Next's public-file list never includes them. */
const FILENAME = /^[a-fA-F0-9]{24}\.(jpg|jpeg|png|webp|gif)$/;

export async function GET(
  _request: Request,
  context: { params: Promise<{ filename: string }> }
) {
  const { filename } = await context.params;
  if (!FILENAME.test(filename)) {
    return new NextResponse(null, { status: 404 });
  }

  try {
    const data = await readFile(path.join(AVATAR_UPLOAD_DIR, filename));
    const ext = filename.slice(filename.lastIndexOf(".") + 1);
    return new NextResponse(new Uint8Array(data), {
      headers: {
        "Content-Type": CONTENT_TYPES[ext] ?? "application/octet-stream",
        "Cache-Control": "public, max-age=3600",
      },
    });
  } catch {
    return new NextResponse(null, { status: 404 });
  }
}
