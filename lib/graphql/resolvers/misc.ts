import bcrypt from "bcryptjs";
import { ObjectId } from "mongodb";
import { collections } from "@/lib/db";
import { generateResumeContent } from "@/lib/openai";
import {
  BANNED_COMPANIES_GLOBAL_DOC_ID,
  normalizeCompanyName,
  sanitizeBannedCompaniesBody,
  type BannedCompaniesGlobalDoc,
} from "@/lib/bannedCompanies";
import { DEFAULT_APPLICATION_STATUS, type AssociatedJob } from "@/types";
import { normalizeUserRole } from "@/lib/userRole";
import type { GraphQLContext } from "../context";
import { badRequest, forbidden, notFound } from "../errors";
import { requireAdmin, requireAuth } from "../middleware";

export const miscQueryResolvers = {
  me: requireAuth(async (_p: unknown, _a: unknown, ctx: GraphQLContext) => {
    const user = await ctx.loadUser();
    return {
      _id: user?._id ? String(user._id) : null,
      email: ctx.email,
      name: typeof user?.name === "string" ? user.name : "",
      location: typeof user?.location === "string" ? user.location : "",
      linkedin: typeof user?.linkedin === "string" ? user.linkedin : "",
      phone: typeof user?.phone === "string" ? user.phone : "",
      avatar: typeof user?.avatar === "string" ? user.avatar : null,
      role: normalizeUserRole(user?.role),
    };
  }),

  bannedCompanies: requireAdmin(async (_p: unknown, _a: unknown, ctx: GraphQLContext) => {
    const doc = await ctx.db
      .collection<BannedCompaniesGlobalDoc>(collections.bannedCompaniesGlobal)
      .findOne({ _id: BANNED_COMPANIES_GLOBAL_DOC_ID }, { projection: { companies: 1 } });
    return Array.isArray(doc?.companies) ? doc.companies.map((x) => String(x)) : [];
  }),
};

export const miscMutationResolvers = {
  updatePassword: requireAuth(
    async (
      _p: unknown,
      args: { currentPassword: string; newPassword: string },
      ctx: GraphQLContext
    ) => {
      const currentPassword =
        typeof args.currentPassword === "string" ? args.currentPassword : "";
      const newPassword = typeof args.newPassword === "string" ? args.newPassword : "";
      if (!currentPassword || !newPassword) {
        throw badRequest("Current password and new password are required");
      }
      if (newPassword.length < 8) {
        throw badRequest("Password must be at least 8 characters");
      }
      const user = await ctx.loadUser();
      if (!user?._id || typeof user.password !== "string") {
        throw notFound("User not found");
      }
      const valid = await bcrypt.compare(currentPassword, user.password);
      if (!valid) throw badRequest("Current password is incorrect");
      await ctx.db.collection(collections.users).updateOne(
        { _id: user._id },
        {
          $set: {
            password: await bcrypt.hash(newPassword, 10),
            updatedAt: new Date(),
          },
          $inc: { sessionVersion: 1 },
        }
      );
      return { ok: true };
    }
  ),

  updateMyProfile: requireAuth(
    async (
      _p: unknown,
      args: {
        name?: string | null;
        location?: string | null;
        linkedin?: string | null;
        phone?: string | null;
      },
      ctx: GraphQLContext
    ) => {
      const user = await ctx.loadUser();
      if (!user?._id) throw notFound("User not found");
      const update: Record<string, unknown> = { updatedAt: new Date() };
      if (args.name !== undefined) update.name = String(args.name ?? "").trim();
      if (args.location !== undefined) update.location = String(args.location ?? "").trim();
      if (args.linkedin !== undefined) update.linkedin = String(args.linkedin ?? "").trim();
      if (args.phone !== undefined) update.phone = String(args.phone ?? "").trim();
      if (Object.keys(update).length === 1) throw badRequest("Nothing to update");
      await ctx.db.collection(collections.users).updateOne({ _id: user._id }, { $set: update });
      return { ok: true };
    }
  ),

  setBannedCompanies: requireAdmin(
    async (_p: unknown, args: { companies: string[] }, ctx: GraphQLContext) => {
      const parsed = sanitizeBannedCompaniesBody({ companies: args.companies });
      if ("error" in parsed) throw badRequest(parsed.error);
      await ctx.db
        .collection<BannedCompaniesGlobalDoc>(collections.bannedCompaniesGlobal)
        .updateOne(
          { _id: BANNED_COMPANIES_GLOBAL_DOC_ID },
          { $set: { companies: parsed.companies, updatedAt: new Date() } },
          { upsert: true }
        );
      return parsed.companies;
    }
  ),

  addBannedCompanies: requireAdmin(
    async (_p: unknown, args: { companies: string[] }, ctx: GraphQLContext) => {
      const incoming = sanitizeBannedCompaniesBody({ companies: args.companies });
      if ("error" in incoming) throw badRequest(incoming.error);
      if (incoming.companies.length === 0) return [];

      const col = ctx.db.collection<BannedCompaniesGlobalDoc>(collections.bannedCompaniesGlobal);
      const doc = await col.findOne(
        { _id: BANNED_COMPANIES_GLOBAL_DOC_ID },
        { projection: { companies: 1 } }
      );
      const existing = Array.isArray(doc?.companies)
        ? doc.companies.map((x) => String(x))
        : [];
      const existingKeys = new Set(existing.map((c) => normalizeCompanyName(c)));
      const added = incoming.companies.filter((c) => !existingKeys.has(normalizeCompanyName(c)));
      if (added.length === 0) return [];

      const merged = sanitizeBannedCompaniesBody({ companies: [...existing, ...added] });
      if ("error" in merged) throw badRequest(merged.error);
      await col.updateOne(
        { _id: BANNED_COMPANIES_GLOBAL_DOC_ID },
        { $set: { companies: merged.companies, updatedAt: new Date() } },
        { upsert: true }
      );
      return added;
    }
  ),

  generateResume: requireAuth(
    async (
      _p: unknown,
      args: {
        company?: string;
        title?: string;
        aboutCompany?: string;
        description?: string;
        link?: string;
        profileId?: string;
      },
      ctx: GraphQLContext
    ) => {
      const { company, title, aboutCompany, description, link, profileId } = args;
      if (!company?.trim() || !title?.trim() || !description?.trim()) {
        throw badRequest("Company, job title, and description are required");
      }
      if (!profileId || !ObjectId.isValid(profileId)) {
        throw badRequest("Valid profile is required");
      }
      const profileOid = new ObjectId(profileId);
      const user = await ctx.loadUser();
      if (!user) throw notFound("User not found");
      const accessibleProfiles = (user.accessibleProfiles || []) as ObjectId[];
      if (!ctx.isAdmin && !accessibleProfiles.some((id) => id.toString() === profileId)) {
        throw forbidden("You do not have access to this profile");
      }
      const profileDoc = await ctx.db.collection(collections.profiles).findOne({ _id: profileOid });
      if (!profileDoc || !profileDoc.profile) throw notFound("Profile not found");
      const promptDoc = await ctx.db
        .collection(collections.prompts)
        .findOne({}, { sort: { createdAt: 1 } });
      const systemPrompt =
        (typeof promptDoc?.prompt === "string" ? promptDoc.prompt : null) ??
        "You are a resume writer. Tailor the resume to the job.";
      const job: AssociatedJob = {
        company: company.trim(),
        aboutCompany: (aboutCompany ?? "").trim(),
        title: title.trim(),
        description: description.trim(),
        link: (link ?? "").trim(),
      };
      const { resume } = await generateResumeContent(profileDoc.profile, job, systemPrompt);
      const now = new Date();
      const result = await ctx.db.collection(collections.applications).insertOne({
        associatedProfile: profileOid,
        associatedJob: job,
        resume,
        status: DEFAULT_APPLICATION_STATUS,
        bot: false,
        createdAt: now,
        updatedAt: now,
      });
      return { id: result.insertedId.toString() };
    }
  ),
};
