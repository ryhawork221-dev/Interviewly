import { ObjectId, type Document } from "mongodb";
import { collections } from "@/lib/db";
import {
  parseAvailabilityObject,
  stripPastAvailability,
  type UserAvailabilityObject,
} from "@/lib/userAvailability";
import type { GraphQLContext } from "../context";
import { badRequest, forbidden, notFound } from "../errors";
import { requireAuth } from "../middleware";

type AvailabilityDoc = {
  _id: ObjectId;
  userId: ObjectId;
  days: UserAvailabilityObject;
  createdAt: Date;
  updatedAt: Date;
};

let indexReady: Promise<string> | null = null;

function ensureAvailabilityIndex(ctx: GraphQLContext): Promise<string> {
  if (!indexReady) {
    indexReady = ctx.db
      .collection(collections.availabilities)
      .createIndex({ userId: 1 }, { unique: true })
      .catch((error: unknown) => {
        indexReady = null;
        throw error;
      });
  }
  return indexReady;
}

function toObjectId(id: string): ObjectId | null {
  return ObjectId.isValid(id) ? new ObjectId(id) : null;
}

async function allowedUserIds(ctx: GraphQLContext, requested: string[] | null | undefined): Promise<ObjectId[]> {
  const user = await ctx.loadUser();
  if (!user) throw forbidden();
  if (ctx.isAdmin) {
    return (requested ?? []).map(toObjectId).filter((id): id is ObjectId => id != null);
  }
  const allowed = ((user.accessibleInterviewees ?? []) as ObjectId[]).map((id) => id.toString());
  const allowedSet = new Set(allowed);
  const ids = (requested?.length ? requested : allowed).filter((id) => allowedSet.has(id));
  return ids.map(toObjectId).filter((id): id is ObjectId => id != null);
}

async function assertCanEditUser(ctx: GraphQLContext, userId: ObjectId): Promise<void> {
  const person = await ctx.db.collection(collections.users).findOne(
    { _id: userId, role: { $ne: "bidder" } },
    { projection: { _id: 1 } }
  );
  if (!person) throw notFound("User not found");
  if (ctx.isAdmin) return;
  const user = await ctx.loadUser();
  const allowed = (user?.accessibleInterviewees ?? []) as Array<ObjectId | string>;
  if (!allowed.some((id) => String(id) === userId.toString())) throw forbidden();
}

function present(doc: Document): { userId: string; days: UserAvailabilityObject; updatedAt: string | null } {
  const raw = doc.days && typeof doc.days === "object" && !Array.isArray(doc.days) ? doc.days : {};
  let days: UserAvailabilityObject = {};
  try {
    days = stripPastAvailability(parseAvailabilityObject(raw));
  } catch {
    days = {};
  }
  const updatedAt = doc.updatedAt instanceof Date ? doc.updatedAt.toISOString() : null;
  return {
    userId: String(doc.userId),
    days,
    updatedAt,
  };
}

export const availabilityQueryResolvers = {
  userAvailabilities: requireAuth(
    async (
      _p: unknown,
      args: { userIds?: string[] | null },
      ctx: GraphQLContext
    ) => {
      const ids = await allowedUserIds(ctx, args.userIds);
      if (!ids.length) return [];
      const docs = await ctx.db
        .collection(collections.availabilities)
        .find({ userId: { $in: ids } })
        .toArray();
      return docs.map(present);
    }
  ),
};

export const availabilityMutationResolvers = {
  updateUserAvailability: requireAuth(
    async (
      _p: unknown,
      args: { userId?: string | null; days?: unknown },
      ctx: GraphQLContext
    ) => {
      const userId = args.userId ? toObjectId(args.userId) : null;
      if (!userId) throw badRequest("User is required");
      await assertCanEditUser(ctx, userId);
      let days: UserAvailabilityObject;
      try {
        days = stripPastAvailability(parseAvailabilityObject(args.days ?? {}));
      } catch (error) {
        throw badRequest(error instanceof Error ? error.message : "Invalid availability");
      }
      await ensureAvailabilityIndex(ctx);
      const now = new Date();
      const coll = ctx.db.collection<AvailabilityDoc>(collections.availabilities);
      await coll.updateOne(
        { userId },
        {
          $set: { userId, days, updatedAt: now },
          $setOnInsert: { createdAt: now },
        },
        { upsert: true }
      );
      const saved = await coll.findOne({ userId });
      if (!saved) throw notFound("Availability not found");
      return present(saved);
    }
  ),
};
