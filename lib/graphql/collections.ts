import type { GraphQLResolveInfo } from "graphql";
import { ObjectId, type Document, type WithId } from "mongodb";
import type { GraphQLContext } from "./context";
import { forbidden } from "./errors";
import { projectionFromInfo, type ProjectionMap } from "./projection";
import { requireAdmin, requireAuth, type Resolver } from "./middleware";

type AccessField =
  | "accessibleProfiles"
  | "accessibleTemplates"
  | "accessibleInterviewees";

export interface CollectionConfig {
  /** Mongo collection name. */
  collection: string;
  /** When set, non-admins are scoped to ids listed on this user field. */
  accessField?: AccessField;
  /** When true, only admins may read at all (prompts, users). */
  adminOnlyRead?: boolean;
  /** Always applied to list/byId filters (e.g. `{ isInterviewee: true }`). */
  baseFilter?: Record<string, unknown>;
  /** Default sort for list queries. */
  sort?: Record<string, 1 | -1>;
  /** GraphQL-field -> Mongo-path projection map. */
  projectionMap: ProjectionMap;
}

function toObjectIds(ids: readonly string[]): ObjectId[] {
  return ids.filter((id) => ObjectId.isValid(id)).map((id) => new ObjectId(id));
}

/**
 * Single core used by every read resolver. Resolving one record is just
 * resolving many records with a one-element id array (see {@link findOneDoc}).
 */
export async function findManyDocs(
  ctx: GraphQLContext,
  config: CollectionConfig,
  opts: { ids?: readonly string[] | null; info: GraphQLResolveInfo }
): Promise<WithId<Document>[]> {
  const filter: Record<string, unknown> = { ...(config.baseFilter ?? {}) };

  // Access scope: restrict non-admins to the ids on their user record.
  if (config.accessField && !ctx.isAdmin) {
    const user = await ctx.loadUser();
    const allowed = (user?.[config.accessField] ?? []) as ObjectId[];
    if (!allowed.length) return [];
    filter._id = { $in: allowed };
  }

  if (opts.ids && opts.ids.length) {
    const requested = toObjectIds(opts.ids);
    const scope = filter._id as { $in: ObjectId[] } | undefined;
    if (scope) {
      const allowedSet = new Set(scope.$in.map((o) => o.toString()));
      filter._id = { $in: requested.filter((o) => allowedSet.has(o.toString())) };
    } else {
      filter._id = { $in: requested };
    }
  }

  const projection = projectionFromInfo(opts.info, config.projectionMap);
  const cursor = ctx.db
    .collection(config.collection)
    .find(filter, { projection });
  if (config.sort) cursor.sort(config.sort);
  return (await cursor.toArray()) as WithId<Document>[];
}

/** One record = many records constrained to a single id. */
export async function findOneDoc(
  ctx: GraphQLContext,
  config: CollectionConfig,
  id: string,
  info: GraphQLResolveInfo
): Promise<WithId<Document> | null> {
  if (!ObjectId.isValid(id)) return null;
  const docs = await findManyDocs(ctx, config, { ids: [id], info });
  return docs[0] ?? null;
}

/**
 * Builds the `{ list, byId }` query resolvers for a collection, wrapped with the
 * appropriate auth middleware. This is the generic handler that replaces the
 * near-identical list/detail REST routes.
 */
export function buildReadResolvers(config: CollectionConfig): {
  list: Resolver<{ ids?: string[] | null }, WithId<Document>[]>;
  byId: Resolver<{ id: string }, WithId<Document> | null>;
} {
  const guard = config.adminOnlyRead ? requireAdmin : requireAuth;
  return {
    list: guard((_p, args, ctx, info) => findManyDocs(ctx, config, { ids: args.ids, info })),
    byId: guard((_p, args, ctx, info) => findOneDoc(ctx, config, args.id, info)),
  };
}

/** Ensures a non-admin user may access a specific document id under a scope field. */
export async function assertAccessToId(
  ctx: GraphQLContext,
  accessField: AccessField,
  id: ObjectId
): Promise<void> {
  if (ctx.isAdmin) return;
  const user = await ctx.loadUser();
  const allowed = (user?.[accessField] ?? []) as ObjectId[];
  if (!allowed.some((p) => p.equals(id))) throw forbidden();
}

export const COLLECTION_CONFIGS = {
  profiles: {
    collection: "profiles",
    accessField: "accessibleProfiles",
    sort: { updatedAt: -1 },
    projectionMap: {
      profile: "profile",
      detail: "detail",
      createdAt: "createdAt",
      updatedAt: "updatedAt",
    },
  },
  templates: {
    collection: "templates",
    accessField: "accessibleTemplates",
    sort: { updatedAt: -1 },
    projectionMap: {
      name: "name",
      template: "template",
      default: "default",
      createdAt: "createdAt",
      updatedAt: "updatedAt",
    },
  },
  prompts: {
    collection: "prompts",
    adminOnlyRead: true,
    sort: { updatedAt: -1 },
    projectionMap: {
      name: "name",
      prompt: "prompt",
      createdAt: "createdAt",
      updatedAt: "updatedAt",
    },
  },
  interviewees: {
    /** Interviewees are users flagged with isInterviewee. */
    collection: "users",
    accessField: "accessibleInterviewees",
    baseFilter: { isInterviewee: true },
    sort: { name: 1 },
    projectionMap: {
      name: "name",
      email: "email",
      location: "location",
      linkedin: "linkedin",
      phone: "phone",
      createdAt: "createdAt",
      updatedAt: "updatedAt",
    },
  },
  users: {
    collection: "users",
    adminOnlyRead: true,
    sort: { updatedAt: -1 },
    projectionMap: {
      email: "email",
      name: "name",
      location: "location",
      linkedin: "linkedin",
      phone: "phone",
      isInterviewee: "isInterviewee",
      banned: "banned",
      isAdmin: "isAdmin",
      accessibleProfiles: "accessibleProfiles",
      accessibleTemplates: "accessibleTemplates",
      accessibleInterviewees: "accessibleInterviewees",
      createdAt: "createdAt",
      updatedAt: "updatedAt",
    },
  },
} satisfies Record<string, CollectionConfig>;
