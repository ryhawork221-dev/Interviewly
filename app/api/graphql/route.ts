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

// Wrap so the exported handlers match Next.js App Router's route signature
// (Yoga's handler otherwise expects its own server-context as the 2nd arg).
export async function GET(request: Request): Promise<Response> {
  return yoga.handleRequest(request, {} as never);
}

export async function POST(request: Request): Promise<Response> {
  return yoga.handleRequest(request, {} as never);
}

export async function OPTIONS(request: Request): Promise<Response> {
  return yoga.handleRequest(request, {} as never);
}
