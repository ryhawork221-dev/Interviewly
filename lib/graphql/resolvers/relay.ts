import { ObjectId } from "mongodb";
import type { Document, WithId } from "mongodb";
import { collections } from "@/lib/db";
import { buildApplicationQaPrompt } from "@/lib/applicationQa";
import { generateApplicationAnswers } from "@/lib/openai";
import type { GraphQLContext } from "../context";
import { requireAuth } from "../middleware";
import { badRequest, forbidden, notFound } from "../errors";

async function assertApplicationAccess(
  ctx: GraphQLContext,
  application: WithId<Document>
): Promise<void> {
  if (ctx.isAdmin) return;
  const user = await ctx.loadUser();
  if (!user) throw forbidden();
  const profileId = application.associatedProfile;
  const accessible = (user.accessibleProfiles ?? []) as ObjectId[];
  const target =
    profileId instanceof ObjectId ? profileId.toString() : String(profileId ?? "");
  if (!accessible.some((id) => id.toString() === target)) {
    throw forbidden();
  }
}

export const relayQueryResolvers = {
  relayPrompts: requireAuth(async (_p: unknown, _a: unknown, ctx: GraphQLContext) => {
    const docs = await ctx.db
      .collection(collections.prompts)
      .find({}, { projection: { name: 1 } })
      .sort({ name: 1 })
      .toArray();
    return docs.map((doc) => ({
      id: doc._id.toString(),
      name: typeof doc.name === "string" ? doc.name : "",
    }));
  }),

  relayPromptContent: requireAuth(
    async (_p: unknown, args: { id: string }, ctx: GraphQLContext): Promise<string> => {
      const id = String(args.id ?? "");
      if (!ObjectId.isValid(id)) throw badRequest("Invalid prompt ID");
      const doc = await ctx.db.collection(collections.prompts).findOne({ _id: new ObjectId(id) });
      if (!doc) throw notFound("Prompt not found");
      return typeof doc.prompt === "string" ? doc.prompt : "";
    }
  ),
};

export const relayMutationResolvers = {
  answerApplicationQuestions: requireAuth(
    async (
      _parent: unknown,
      args: { applicationId: string; promptId: string; questions: string },
      ctx: GraphQLContext
    ): Promise<string> => {
      const applicationId = String(args.applicationId ?? "");
      if (!ObjectId.isValid(applicationId)) throw badRequest("Invalid application ID");
      const promptId = String(args.promptId ?? "").trim();
      if (!ObjectId.isValid(promptId)) throw badRequest("Invalid prompt ID");
      const questions = String(args.questions ?? "").trim();
      if (!questions) throw badRequest("questions is required");

      const [application, promptDoc] = await Promise.all([
        ctx.db.collection(collections.applications).findOne({ _id: new ObjectId(applicationId) }),
        ctx.db.collection(collections.prompts).findOne({ _id: new ObjectId(promptId) }),
      ]);
      if (!application) throw notFound("Application not found");
      await assertApplicationAccess(ctx, application as WithId<Document>);
      if (!promptDoc) throw notFound("Prompt not found");
      const systemPrompt = typeof promptDoc.prompt === "string" ? promptDoc.prompt.trim() : "";
      if (!systemPrompt) throw badRequest("Selected prompt is empty");

      const job = (application.associatedJob ?? {}) as Record<string, unknown>;
      const company = typeof job.company === "string" ? job.company : "";
      const title = typeof job.title === "string" ? job.title : "";
      const description =
        typeof job.description === "string"
          ? job.description
          : typeof job.jd === "string"
            ? job.jd
            : "";

      let profileDetail: unknown = null;
      const profileId = application.associatedProfile;
      if (profileId instanceof ObjectId || (typeof profileId === "string" && ObjectId.isValid(profileId))) {
        const profile = await ctx.db.collection(collections.profiles).findOne({
          _id: profileId instanceof ObjectId ? profileId : new ObjectId(profileId),
        });
        if (profile?.detail != null && typeof profile.detail === "object") {
          profileDetail = profile.detail;
        }
      }

      const userContent = buildApplicationQaPrompt({
        company,
        title,
        description,
        resume: application.resume ?? null,
        profileDetail,
        questions,
      });

      return generateApplicationAnswers(systemPrompt, userContent);
    }
  ),
};
