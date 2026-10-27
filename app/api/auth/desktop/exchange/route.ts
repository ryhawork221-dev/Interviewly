import { NextResponse } from "next/server";
import { exchangeDesktopLoginCode, requestOrigin } from "@/lib/desktopAuth";

export async function POST(request: Request) {
  let code = "";
  try {
    const body = (await request.json()) as { code?: unknown };
    code = typeof body.code === "string" ? body.code : "";
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }
  try {
    const result = await exchangeDesktopLoginCode(code, requestOrigin(request));
    if (!result) {
      return NextResponse.json({ error: "Sign-in link expired. Try again from Cuiz." }, { status: 401 });
    }
    return NextResponse.json(result);
  } catch (error) {
    console.error("Desktop sign-in exchange failed", error);
    return NextResponse.json({ error: "Could not finish signing in" }, { status: 500 });
  }
}
