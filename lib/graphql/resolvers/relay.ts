import { randomUUID } from "crypto";
import { ObjectId } from "mongodb";
import type { Document, WithId } from "mongodb";
import { collections } from "@/lib/db";
import { buildApplicationQaPrompt, loadQaMasterPrompt } from "@/lib/applicationQa";
import { normalizeProfileDetail } from "@/lib/profileJson";
import type { GraphQLContext } from "../context";
import { requireAuth } from "../middleware";
import { badRequest, forbidden, notFound } from "../errors";
import {
  getActivePaths,
  publishAnswer,
  publishJob,
  subscribeAnswer,
  subscribeJobs,
  type AnswerResult,
  type JobPrompt,
} from "../relayBroker";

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
  listeningPaths: requireAuth(async (): Promise<string[]> => getActivePaths()),
  qaMasterPrompt: requireAuth(async (): Promise<string> => loadQaMasterPrompt()),
};

export const relayMutationResolvers = {
  sendApplicationQuestions: requireAuth(
    async (
      _parent: unknown,
      args: { applicationId: string; path: string; questions: string },
      ctx: GraphQLContext
    ): Promise<{ trackId: string }> => {
      const applicationId = String(args.applicationId ?? "");
      if (!ObjectId.isValid(applicationId)) throw badRequest("Invalid application ID");
      const path = String(args.path ?? "").trim();
      if (!path) throw badRequest("path is required");
      const questions = String(args.questions ?? "").trim();
      if (!questions) throw badRequest("questions is required");

      const application = (await ctx.db
        .collection(collections.applications)
        .findOne({ _id: new ObjectId(applicationId) })) as WithId<Document> | null;
      if (!application) throw notFound("Application not found");
      await assertApplicationAccess(ctx, application);

      const job = (application.associatedJob ?? {}) as Record<string, unknown>;
      const company = typeof job.company === "string" ? job.company : "";
      const title = typeof job.title === "string" ? job.title : "";
      const description =
        typeof job.description === "string"
          ? job.description
          : typeof job.jd === "string"
            ? job.jd
            : "";

      let profileDetail: Omit<ReturnType<typeof normalizeProfileDetail>, "link"> | null = null;
      const profileId = application.associatedProfile;
      if (profileId instanceof ObjectId || (typeof profileId === "string" && ObjectId.isValid(profileId))) {
        const profile = await ctx.db.collection(collections.profiles).findOne({
          _id: profileId instanceof ObjectId ? profileId : new ObjectId(profileId),
        });
        if (profile) {
          const { link: _omit, ...normalized } = normalizeProfileDetail(profile.detail, profile.detailLink);
          const hasValue = Object.values(normalized).some(
            (v) => v != null && String(v).trim() !== ""
          );
          profileDetail = hasValue ? normalized : null;
        }
      }

      const prompt = buildApplicationQaPrompt({
        company,
        title,
        description,
        resume: application.resume ?? null,
        profileDetail,
        questions,
      });

      const trackId = randomUUID();
      publishJob({
        trackId,
        applicationId,
        path,
        company,
        title,
        prompt,
        createdAt: new Date().toISOString(),
      });

      return { trackId };
    }
  ),

  submitApplicationAnswer: requireAuth(
    async (
      _parent: unknown,
      args: { trackId: string; answer: string }
    ): Promise<{ ok: boolean }> => {
      const trackId = String(args.trackId ?? "").trim();
      if (!trackId) throw badRequest("trackId is required");
      const answer = String(args.answer ?? "");
      publishAnswer({ trackId, answer, createdAt: new Date().toISOString() });
      return { ok: true };
    }
  ),
};

export const relaySubscriptionResolvers = {
  jobPrompts: {
    subscribe: requireAuth(
      (_parent: unknown, args: { path: string }): AsyncGenerator<JobPrompt> => {
        const path = String(args.path ?? "").trim();
        if (!path) throw badRequest("path is required");
        return subscribeJobs(path);
      }
    ),
    resolve: (payload: JobPrompt): JobPrompt => payload,
  },
  applicationAnswer: {
    subscribe: requireAuth(
      (_parent: unknown, args: { trackId: string }): AsyncGenerator<AnswerResult> => {
        const trackId = String(args.trackId ?? "").trim();
        if (!trackId) throw badRequest("trackId is required");
        return subscribeAnswer(trackId);
      }
    ),
    resolve: (payload: AnswerResult): AnswerResult => payload,
  },
};
