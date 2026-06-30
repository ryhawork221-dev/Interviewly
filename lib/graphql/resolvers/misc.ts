import { ObjectId, type Document, type WithId } from "mongodb";
import { collections } from "@/lib/db";
import { generateResumeContent } from "@/lib/openai";
import {
  BANNED_COMPANIES_GLOBAL_DOC_ID,
  sanitizeBannedCompaniesBody,
  type BannedCompaniesGlobalDoc,
} from "@/lib/bannedCompanies";
import { DEFAULT_APPLICATION_STATUS, type AssociatedJob } from "@/types";
import type { GraphQLContext } from "../context";
import { badRequest, forbidden, notFound } from "../errors";
import { requireAdmin, requireAuth } from "../middleware";

export const miscQueryResolvers = {
  me: requireAuth(async (_p: unknown, _a: unknown, ctx: GraphQLContext) => {
    const user = await ctx.loadUser();
    return {
      _id: user?._id ? String(user._id) : null,
      email: ctx.email,
      isAdmin: ctx.isAdmin,
    };
  }),

  defaultPrompt: requireAuth(async (_p: unknown, _a: unknown, ctx: GraphQLContext) => {
    return (await ctx.db
      .collection(collections.prompts)
      .findOne({ default: true })) as WithId<Document> | null;
  }),

  bannedCompanies: requireAdmin(async (_p: unknown, _a: unknown, ctx: GraphQLContext) => {
    const doc = await ctx.db
      .collection<BannedCompaniesGlobalDoc>(collections.bannedCompaniesGlobal)
      .findOne({ _id: BANNED_COMPANIES_GLOBAL_DOC_ID }, { projection: { companies: 1 } });
    return Array.isArray(doc?.companies) ? doc.companies.map((x) => String(x)) : [];
  }),
};

export const miscMutationResolvers = {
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
      const defaultPromptDoc = await ctx.db.collection(collections.prompts).findOne({ default: true });
      const systemPrompt =
        defaultPromptDoc?.prompt ??
        "You are a resume and cover letter writer. Tailor the resume and cover letter to the job.";
      const job: AssociatedJob = {
        company: company.trim(),
        aboutCompany: (aboutCompany ?? "").trim(),
        title: title.trim(),
        description: description.trim(),
        link: (link ?? "").trim(),
      };
      const { resume, coverLetter, interestStatement, fullPrompt, rawResponse } =
        await generateResumeContent(profileDoc.profile, job, systemPrompt);
      const now = new Date();
      const result = await ctx.db.collection(collections.applications).insertOne({
        associatedProfile: profileOid,
        associatedJob: job,
        resume,
        coverLetter,
        interestStatement,
        status: DEFAULT_APPLICATION_STATUS,
        bot: false,
        generationPrompt: fullPrompt,
        generationResponse: rawResponse,
        createdAt: now,
        updatedAt: now,
      });
      return { id: result.insertedId.toString() };
    }
  ),
};
