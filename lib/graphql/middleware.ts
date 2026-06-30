import type { GraphQLResolveInfo } from "graphql";
import type { GraphQLContext } from "./context";
import { forbidden, unauthorized } from "./errors";

export type Resolver<TArgs = Record<string, unknown>, TResult = unknown> = (
  parent: unknown,
  args: TArgs,
  ctx: GraphQLContext,
  info: GraphQLResolveInfo
) => TResult | Promise<TResult>;

/** Composes resolver middleware left-to-right: compose(a, b)(r) === a(b(r)). */
export function compose<TArgs, TResult>(
  ...wrappers: Array<(r: Resolver<TArgs, TResult>) => Resolver<TArgs, TResult>>
): (r: Resolver<TArgs, TResult>) => Resolver<TArgs, TResult> {
  return (resolver) => wrappers.reduceRight((acc, wrap) => wrap(acc), resolver);
}

/** Rejects unauthenticated requests (replaces the per-route session check). */
export function requireAuth<TArgs, TResult>(
  resolver: Resolver<TArgs, TResult>
): Resolver<TArgs, TResult> {
  return (parent, args, ctx, info) => {
    if (!ctx.email) throw unauthorized();
    return resolver(parent, args, ctx, info);
  };
}

/** Rejects non-admins (replaces the per-route isAdmin check). */
export function requireAdmin<TArgs, TResult>(
  resolver: Resolver<TArgs, TResult>
): Resolver<TArgs, TResult> {
  return (parent, args, ctx, info) => {
    if (!ctx.email) throw unauthorized();
    if (!ctx.isAdmin) throw forbidden("Admin only");
    return resolver(parent, args, ctx, info);
  };
}
