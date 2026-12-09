import bcrypt from "bcryptjs";
import {
  normalizeDetailLink,
  normalizeProfileBody,
  normalizeProfileDetail,
  randomProfileColor,
} from "@/lib/profileJson";
import { sanitizeResumeExperienceForWrite } from "@/lib/experience";
import { ObjectId, type Document, type WithId } from "mongodb";
import { collections } from "@/lib/db";
import type { GraphQLContext } from "../context";
import { badRequest, notFound } from "../errors";
import { requireAdmin } from "../middleware";
import { isBidderRole, normalizeUserRole } from "@/lib/userRole";

function sanitizeProfileInput(profile: unknown): unknown {
  if (profile == null || typeof profile !== "object") return profile;
  try {
    return sanitizeResumeExperienceForWrite(profile as Record<string, unknown>);
  } catch (e) {
    throw badRequest(e instanceof Error ? e.message : "Invalid profile experience");
  }
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type Doc = WithId<Document>;

function toIso(value: unknown): string | null {
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "string") return value;
  return null;
}

function idString(value: unknown): string | null {
  if (!value) return null;
  return String(value);
}

function idArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.map((v) => String(v));
}

/** Shared field resolvers present on every entity type. */
const common = {
  _id: (doc: Doc) => idString(doc._id),
  createdAt: (doc: Doc) => toIso(doc.createdAt),
  updatedAt: (doc: Doc) => toIso(doc.updatedAt),
};

export const entityTypeResolvers = {
  Profile: {
    ...common,
    profile: (doc: Doc) => normalizeProfileBody(doc.profile),
    detail: (doc: Doc) => {
      const normalized = normalizeProfileDetail(doc.detail);
      const hasValue = Object.values(normalized).some((v) => {
        if (Array.isArray(v)) return v.length > 0;
        return v != null && String(v).trim() !== "";
      });
      return hasValue ? normalized : null;
    },
    detailLink: (doc: Doc) => normalizeDetailLink(doc.detailLink) || null,
    templateId: (doc: Doc) => idString(doc.templateId),
  },
  Template: {
    ...common,
    name: (doc: Doc) => String(doc.name ?? ""),
    template: (doc: Doc) => (typeof doc.template === "string" ? doc.template : ""),
    default: (doc: Doc) => Boolean(doc.default),
  },
  Prompt: {
    ...common,
    name: (doc: Doc) => String(doc.name ?? ""),
    prompt: (doc: Doc) => (typeof doc.prompt === "string" ? doc.prompt : ""),
  },
  Interviewee: {
    ...common,
    name: (doc: Doc) => String(doc.name ?? ""),
    email: (doc: Doc) => String(doc.email ?? ""),
    location: (doc: Doc) => String(doc.location ?? ""),
    linkedin: (doc: Doc) => String(doc.linkedin ?? ""),
    phone: (doc: Doc) => String(doc.phone ?? ""),
    avatar: (doc: Doc) => (typeof doc.avatar === "string" ? doc.avatar : null),
  },
  User: {
    ...common,
    email: (doc: Doc) => String(doc.email ?? ""),
    name: (doc: Doc) => String(doc.name ?? ""),
    location: (doc: Doc) => String(doc.location ?? ""),
    linkedin: (doc: Doc) => String(doc.linkedin ?? ""),
    phone: (doc: Doc) => String(doc.phone ?? ""),
    avatar: (doc: Doc) => (typeof doc.avatar === "string" ? doc.avatar : null),
    banned: (doc: Doc) => Boolean(doc.banned),
    role: (doc: Doc) => normalizeUserRole(doc.role),
    accessibleProfiles: (doc: Doc) => idArray(doc.accessibleProfiles),
    accessibleInterviewees: (doc: Doc) => idArray(doc.accessibleInterviewees),
  },
};

function requireValidId(id: string): ObjectId {
  if (!ObjectId.isValid(id)) throw badRequest("Invalid ID");
  return new ObjectId(id);
}

async function parseProfileTemplateId(
  ctx: GraphQLContext,
  templateId: string | null | undefined
): Promise<ObjectId | null> {
  if (templateId == null || String(templateId).trim() === "") return null;
  if (!ObjectId.isValid(templateId)) throw badRequest("Invalid template");
  const oid = new ObjectId(templateId);
  const doc = await ctx.db
    .collection(collections.templates)
    .findOne({ _id: oid }, { projection: { _id: 1 } });
  if (!doc) throw badRequest("Template not found");
  return oid;
}

async function reloadById(ctx: GraphQLContext, collection: string, id: ObjectId): Promise<Doc> {
  const doc = (await ctx.db.collection(collection).findOne({ _id: id })) as Doc | null;
  if (!doc) throw notFound();
  return doc;
}

export const entityMutationResolvers = {
  // Profiles
  createProfile: requireAdmin(
    async (
      _p: unknown,
      args: {
        profile?: unknown;
        detail?: unknown;
        detailLink?: string | null;
        templateId?: string | null;
      },
      ctx: GraphQLContext
    ) => {
      const now = new Date();
      const detail = normalizeProfileDetail(args.detail ?? {});
      if (!detail.color) detail.color = randomProfileColor();
      const profilePayload =
        args.profile === undefined
          ? {
              info: { name: "", title: "", location: "", email: "", phone: "", linkedin: "" },
              summary: "",
              skills: [],
              education: [],
              experience: [],
              certifications: [],
            }
          : sanitizeProfileInput(args.profile);
      const doc: Record<string, unknown> = {
        profile: profilePayload,
        detail,
        detailLink: normalizeDetailLink(args.detailLink),
        createdAt: now,
        updatedAt: now,
      };
      const templateId = await parseProfileTemplateId(ctx, args.templateId);
      if (templateId) doc.templateId = templateId;
      const result = await ctx.db.collection(collections.profiles).insertOne(doc);
      return { id: result.insertedId.toString() };
    }
  ),
  updateProfile: requireAdmin(
    async (
      _p: unknown,
      args: {
        id: string;
        profile?: unknown;
        detail?: unknown;
        detailLink?: string | null;
        templateId?: string | null;
      },
      ctx: GraphQLContext
    ) => {
      const oid = requireValidId(args.id);
      const hasProfile = args.profile !== undefined;
      const hasDetail = args.detail !== undefined;
      const hasDetailLink = args.detailLink !== undefined;
      const hasTemplate = args.templateId !== undefined;
      if (!hasProfile && !hasDetail && !hasDetailLink && !hasTemplate) {
        throw badRequest("Nothing to update");
      }
      const $set: Record<string, unknown> = { updatedAt: new Date() };
      const $unset: Record<string, ""> = {};
      if (hasProfile) $set.profile = sanitizeProfileInput(args.profile);
      if (hasDetail) {
        $set.detail = normalizeProfileDetail(args.detail);
      }
      if (hasDetailLink) {
        $set.detailLink = normalizeDetailLink(args.detailLink);
      }
      if (hasTemplate) {
        const templateId = await parseProfileTemplateId(ctx, args.templateId);
        if (templateId) $set.templateId = templateId;
        else $unset.templateId = "";
      }
      const update: { $set: Record<string, unknown>; $unset?: Record<string, ""> } = { $set };
      if (Object.keys($unset).length) update.$unset = $unset;
      const result = await ctx.db.collection(collections.profiles).updateOne({ _id: oid }, update);
      if (result.matchedCount === 0) throw notFound("Profile not found");
      return { ok: true };
    }
  ),
  deleteProfile: requireAdmin(
    async (_p: unknown, args: { id: string }, ctx: GraphQLContext) => {
      const oid = requireValidId(args.id);
      const result = await ctx.db.collection(collections.profiles).deleteOne({ _id: oid });
      if (result.deletedCount === 0) throw notFound("Profile not found");
      return { ok: true };
    }
  ),

  // Templates
  createTemplate: requireAdmin(
    async (
      _p: unknown,
      args: { name?: string; template?: string; default?: boolean },
      ctx: GraphQLContext
    ) => {
      const now = new Date();
      const doc = {
        name: args.name ?? "New Template",
        template: args.template ?? "",
        default: Boolean(args.default),
        createdAt: now,
        updatedAt: now,
      };
      if (doc.default) {
        await ctx.db.collection(collections.templates).updateMany({}, { $set: { default: false } });
      }
      const result = await ctx.db.collection(collections.templates).insertOne(doc);
      return { id: result.insertedId.toString() };
    }
  ),
  updateTemplate: requireAdmin(
    async (
      _p: unknown,
      args: { id: string; name?: string; template?: string; default?: boolean },
      ctx: GraphQLContext
    ) => {
      const oid = requireValidId(args.id);
      if (args.default === true) {
        await ctx.db.collection(collections.templates).updateMany({}, { $set: { default: false } });
      }
      const update: Record<string, unknown> = { updatedAt: new Date() };
      if (args.name !== undefined) update.name = args.name;
      if (args.template !== undefined) update.template = args.template;
      if (args.default !== undefined) update.default = Boolean(args.default);
      const result = await ctx.db
        .collection(collections.templates)
        .updateOne({ _id: oid }, { $set: update });
      if (result.matchedCount === 0) throw notFound("Template not found");
      return { ok: true };
    }
  ),
  deleteTemplate: requireAdmin(
    async (_p: unknown, args: { id: string }, ctx: GraphQLContext) => {
      const oid = requireValidId(args.id);
      const result = await ctx.db.collection(collections.templates).deleteOne({ _id: oid });
      if (result.deletedCount === 0) throw notFound("Template not found");
      return { ok: true };
    }
  ),

  // Prompts
  createPrompt: requireAdmin(
    async (
      _p: unknown,
      args: { name?: string; prompt?: string },
      ctx: GraphQLContext
    ) => {
      const now = new Date();
      const doc = {
        name: args.name ?? "New Prompt",
        prompt: args.prompt ?? "",
        createdAt: now,
        updatedAt: now,
      };
      const result = await ctx.db.collection(collections.prompts).insertOne(doc);
      return { id: result.insertedId.toString() };
    }
  ),
  updatePrompt: requireAdmin(
    async (
      _p: unknown,
      args: { id: string; name?: string; prompt?: string },
      ctx: GraphQLContext
    ) => {
      const oid = requireValidId(args.id);
      const result = await ctx.db.collection(collections.prompts).updateOne(
        { _id: oid },
        {
          $set: {
            name: args.name,
            prompt: args.prompt,
            updatedAt: new Date(),
          },
        }
      );
      if (result.matchedCount === 0) throw notFound("Prompt not found");
      return { ok: true };
    }
  ),
  deletePrompt: requireAdmin(
    async (_p: unknown, args: { id: string }, ctx: GraphQLContext) => {
      const oid = requireValidId(args.id);
      const result = await ctx.db.collection(collections.prompts).deleteOne({ _id: oid });
      if (result.deletedCount === 0) throw notFound("Prompt not found");
      return { ok: true };
    }
  ),

  // Interviewees (all users)
  createInterviewee: requireAdmin(
    async (
      _p: unknown,
      args: { name?: string; email?: string; location?: string; linkedin?: string; phone?: string },
      ctx: GraphQLContext
    ) => {
      if (!args.name?.trim()) throw badRequest("Name is required");
      const name = args.name.trim();
      const location = (args.location ?? "").trim();
      const linkedin = (args.linkedin ?? "").trim();
      const phone = (args.phone ?? "").trim();
      let email = (args.email ?? "").trim().toLowerCase();
      if (email && !EMAIL_RE.test(email)) throw badRequest("Invalid email");
      const now = new Date();
      const contact = { name, location, linkedin, phone, updatedAt: now };

      if (email) {
        const existing = await ctx.db.collection(collections.users).findOne({ email });
        if (existing) {
          if (isBidderRole(existing.role)) {
            throw badRequest("Bidder accounts cannot be used as interviewees");
          }
          await ctx.db.collection(collections.users).updateOne(
            { _id: existing._id },
            { $set: contact }
          );
          return reloadById(ctx, collections.users, existing._id as ObjectId);
        }
      } else {
        email = `interviewee.${new ObjectId().toString()}@banned.local`;
      }

      const result = await ctx.db.collection(collections.users).insertOne({
        email,
        password: await bcrypt.hash(`${Date.now()}-${Math.random()}`, 10),
        ...contact,
        accessibleProfiles: [] as ObjectId[],
        accessibleInterviewees: [] as ObjectId[],
        banned: true,
        role: "interviewee" as const,
        createdAt: now,
      });
      await ctx.db.collection(collections.users).updateOne(
        { _id: result.insertedId },
        { $set: { accessibleInterviewees: [result.insertedId] } }
      );
      return reloadById(ctx, collections.users, result.insertedId);
    }
  ),
  updateInterviewee: requireAdmin(
    async (
      _p: unknown,
      args: {
        id: string;
        name?: string;
        email?: string;
        location?: string;
        linkedin?: string;
        phone?: string;
      },
      ctx: GraphQLContext
    ) => {
      const oid = requireValidId(args.id);
      const existing = await ctx.db.collection(collections.users).findOne({ _id: oid });
      if (!existing) throw notFound();
      const update: Record<string, unknown> = { updatedAt: new Date() };
      if (args.name !== undefined) {
        if (!String(args.name).trim()) throw badRequest("Name cannot be empty");
        update.name = String(args.name).trim();
      }
      if (args.email !== undefined) {
        const email = String(args.email).trim().toLowerCase();
        if (email) {
          if (!EMAIL_RE.test(email)) throw badRequest("Invalid email");
          const clash = await ctx.db.collection(collections.users).findOne({
            email,
            _id: { $ne: oid },
          });
          if (clash) throw badRequest("A user with this email already exists");
          update.email = email;
        }
      }
      if (args.location !== undefined) update.location = String(args.location).trim();
      if (args.linkedin !== undefined) update.linkedin = String(args.linkedin).trim();
      if (args.phone !== undefined) update.phone = String(args.phone).trim();
      await ctx.db.collection(collections.users).updateOne({ _id: oid }, { $set: update });
      return reloadById(ctx, collections.users, oid);
    }
  ),
  deleteInterviewee: requireAdmin(
    async (_p: unknown, args: { id: string }, ctx: GraphQLContext) => {
      const oid = requireValidId(args.id);
      const me = ctx.email
        ? await ctx.db.collection(collections.users).findOne({ email: ctx.email.toLowerCase() })
        : null;
      if (me && (me._id as ObjectId).equals(oid)) {
        throw badRequest("You cannot delete your own account");
      }
      const result = await ctx.db.collection(collections.users).deleteOne({ _id: oid });
      if (result.deletedCount === 0) throw notFound();
      return { ok: true };
    }
  ),

  // Users
  createUser: requireAdmin(
    async (
      _p: unknown,
      args: {
        email?: string;
        password?: string;
        banned?: boolean;
        role?: string;
        name?: string | null;
        location?: string | null;
        linkedin?: string | null;
        phone?: string | null;
      },
      ctx: GraphQLContext
    ) => {
      const email = typeof args.email === "string" ? args.email.trim().toLowerCase() : "";
      const password = typeof args.password === "string" ? args.password : "";
      if (!email || !password) throw badRequest("Email and password are required");
      if (!EMAIL_RE.test(email)) throw badRequest("Invalid email");
      if (password.length < 8) throw badRequest("Password must be at least 8 characters");
      const existing = await ctx.db.collection(collections.users).findOne({ email });
      if (existing) throw badRequest("A user with this email already exists");
      const now = new Date();
      const id = new ObjectId();
      const role = normalizeUserRole(args.role);
      await ctx.db.collection(collections.users).insertOne({
        _id: id,
        email,
        password: await bcrypt.hash(password, 10),
        name: typeof args.name === "string" ? args.name.trim() : "",
        location: typeof args.location === "string" ? args.location.trim() : "",
        linkedin: typeof args.linkedin === "string" ? args.linkedin.trim() : "",
        phone: typeof args.phone === "string" ? args.phone.trim() : "",
        accessibleProfiles: [] as ObjectId[],
        accessibleInterviewees: isBidderRole(role) ? [] : [id],
        banned: typeof args.banned === "boolean" ? args.banned : true,
        role,
        createdAt: now,
        updatedAt: now,
      });
      return reloadById(ctx, collections.users, id);
    }
  ),
  updateUser: requireAdmin(
    async (
      _p: unknown,
      args: {
        id: string;
        banned?: boolean;
        role?: string;
        name?: string | null;
        location?: string | null;
        linkedin?: string | null;
        phone?: string | null;
        accessibleProfiles?: string[];
        accessibleInterviewees?: string[];
      },
      ctx: GraphQLContext
    ) => {
      const oid = requireValidId(args.id);
      const existing = await ctx.db.collection(collections.users).findOne({ _id: oid });
      if (!existing) throw notFound("User not found");
      const nextRole =
        args.role !== undefined ? normalizeUserRole(args.role) : normalizeUserRole(existing.role);
      const update: Record<string, unknown> = { updatedAt: new Date() };
      const becomingBanned = args.banned === true && existing.banned !== true;
      if (typeof args.banned === "boolean") update.banned = args.banned;
      if (args.role !== undefined) update.role = nextRole;
      if (args.name !== undefined) update.name = String(args.name ?? "").trim();
      if (args.location !== undefined) update.location = String(args.location ?? "").trim();
      if (args.linkedin !== undefined) update.linkedin = String(args.linkedin ?? "").trim();
      if (args.phone !== undefined) update.phone = String(args.phone ?? "").trim();
      if (Array.isArray(args.accessibleProfiles)) {
        update.accessibleProfiles = args.accessibleProfiles.map((x) => new ObjectId(x));
      }
      if (isBidderRole(nextRole)) {
        update.accessibleInterviewees = [] as ObjectId[];
      } else if (Array.isArray(args.accessibleInterviewees)) {
        const requested = args.accessibleInterviewees
          .filter((x) => ObjectId.isValid(x))
          .map((x) => new ObjectId(x));
        const bidderIds = requested.length
          ? await ctx.db
              .collection(collections.users)
              .find({ _id: { $in: requested }, role: "bidder" }, { projection: { _id: 1 } })
              .toArray()
          : [];
        const bidderSet = new Set(bidderIds.map((doc) => String(doc._id)));
        const ids = requested.filter((id) => !bidderSet.has(id.toString()));
        if (!ids.some((id) => id.equals(oid))) ids.unshift(oid);
        update.accessibleInterviewees = ids;
      }
      const result = await ctx.db.collection(collections.users).updateOne(
        { _id: oid },
        becomingBanned ? { $set: update, $inc: { sessionVersion: 1 } } : { $set: update }
      );
      if (result.matchedCount === 0) throw notFound("User not found");
      return { ok: true };
    }
  ),
  resetUserPassword: requireAdmin(
    async (_p: unknown, args: { id: string; password?: string }, ctx: GraphQLContext) => {
      const oid = requireValidId(args.id);
      const password = typeof args.password === "string" ? args.password : "";
      if (password.length < 8) throw badRequest("Password must be at least 8 characters");
      const existing = await ctx.db.collection(collections.users).findOne(
        { _id: oid },
        { projection: { _id: 1 } }
      );
      if (!existing) throw notFound("User not found");
      const result = await ctx.db.collection(collections.users).updateOne(
        { _id: oid },
        {
          $set: {
            password: await bcrypt.hash(password, 10),
            updatedAt: new Date(),
          },
          $inc: { sessionVersion: 1 },
        }
      );
      if (result.matchedCount === 0) throw notFound("User not found");
      return { ok: true };
    }
  ),
  deleteUser: requireAdmin(
    async (_p: unknown, args: { id: string }, ctx: GraphQLContext) => {
      const oid = requireValidId(args.id);
      const me = ctx.email
        ? await ctx.db.collection(collections.users).findOne({ email: ctx.email.toLowerCase() })
        : null;
      if (me && (me._id as ObjectId).equals(oid)) {
        throw badRequest("You cannot delete your own account");
      }
      const result = await ctx.db.collection(collections.users).deleteOne({ _id: oid });
      if (result.deletedCount === 0) throw notFound("User not found");
      return { ok: true };
    }
  ),
};
