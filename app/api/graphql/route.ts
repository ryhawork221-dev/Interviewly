import { createYoga, useExecutionCancellation } from "graphql-yoga";
import { schema } from "@/lib/graphql/schema";
import { createGraphQLContext } from "@/lib/graphql/context";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const yoga = createYoga({
  schema,
  plugins: [useExecutionCancellation()],
  context: async ({ request }) => ({
    ...(await createGraphQLContext()),
    request,
  }),
  graphqlEndpoint: "/api/graphql",
  fetchAPI: { Response },
});

/** Ensure SSE subscription responses stream through nginx without buffering. */
function withStreamingHeaders(response: Response): Response {
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("text/event-stream") || !response.body) {
    return response;
  }
  const headers = new Headers(response.headers);
  headers.set("X-Accel-Buffering", "no");
  headers.set("Cache-Control", "no-cache");
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

// Wrap so the exported handlers match Next.js App Router's route signature
// (Yoga's handler otherwise expects its own server-context as the 2nd arg).
export async function GET(request: Request): Promise<Response> {
  return withStreamingHeaders(await yoga.handleRequest(request, {} as never));
}

export async function POST(request: Request): Promise<Response> {
  return withStreamingHeaders(await yoga.handleRequest(request, {} as never));
}

export async function OPTIONS(request: Request): Promise<Response> {
  return withStreamingHeaders(await yoga.handleRequest(request, {} as never));
}
