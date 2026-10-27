import { NextResponse } from "next/server";
import { bearerToken, readDesktopProfile, requestOrigin } from "@/lib/desktopAuth";

export async function GET(request: Request) {
  const token = bearerToken(request);
  if (!token) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const user = await readDesktopProfile(token, requestOrigin(request));
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    return NextResponse.json({ user });
  } catch (error) {
    console.error("Desktop profile lookup failed", error);
    return NextResponse.json({ error: "Could not load the account" }, { status: 500 });
  }
}
