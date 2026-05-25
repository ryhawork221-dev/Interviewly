import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { consumeRelayPrompt, peekRelayPrompt, publishRelayApplication } from "@/lib/extension-relay";

export async function GET(request: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.email) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const consume = searchParams.get("consume") === "1" || searchParams.get("consume") === "true";

    const message = consume ? await consumeRelayPrompt() : await peekRelayPrompt();

    return NextResponse.json({
      success: true,
      pending: Boolean(message),
      message,
    });
  } catch (e) {
    console.error("relay GET failed:", e);
    return NextResponse.json(
      { success: false, error: e instanceof Error ? e.message : "Relay read failed" },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.email) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = (await request.json()) as {
      questions?: string;
      prompt?: string;
      jobIndex?: number;
      batchKey?: string;
      company?: string;
      title?: string;
      description?: string;
      profile?: unknown;
      link?: string;
    };

    const questions =
      (typeof body.questions === "string" ? body.questions : "") ||
      (typeof body.prompt === "string" ? body.prompt : "");
    if (!questions.trim()) {
      return NextResponse.json({ error: "questions is required" }, { status: 400 });
    }

    const message = await publishRelayApplication({
      questions: questions.trim(),
      company: typeof body.company === "string" ? body.company : "",
      title: typeof body.title === "string" ? body.title : "",
      description: typeof body.description === "string" ? body.description : "",
      profile: body.profile,
      link: typeof body.link === "string" ? body.link : null,
      jobIndex: typeof body.jobIndex === "number" ? body.jobIndex : null,
      batchKey: typeof body.batchKey === "string" ? body.batchKey : null,
    });

    return NextResponse.json({ success: true, message });
  } catch (e) {
    console.error("relay POST failed:", e);
    return NextResponse.json(
      { success: false, error: e instanceof Error ? e.message : "Relay publish failed" },
      { status: 500 }
    );
  }
}
