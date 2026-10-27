import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { desktopDeepLink, issueDesktopLoginCode } from "@/lib/desktopAuth";

export async function POST() {
  const session = await getServerSession(authOptions);
  const userId = session?.user?.id;
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const code = await issueDesktopLoginCode(userId);
    return NextResponse.json({ url: desktopDeepLink(code) });
  } catch (error) {
    console.error("Desktop sign-in start failed", error);
    return NextResponse.json({ error: "Could not start desktop sign-in" }, { status: 500 });
  }
}
