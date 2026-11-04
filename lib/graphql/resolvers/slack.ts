import {
  assertSlackChannelAvailable,
  disconnectSlackWorkspace,
  listSlackChannelsForTeam,
  saveSlackAppCredentials,
  slackIntegration,
} from "@/lib/slack";
import type { GraphQLContext } from "../context";
import { badRequest } from "../errors";
import { requireAdmin } from "../middleware";

export const slackQueryResolvers = {
  slackIntegration: requireAdmin(async (_p: unknown, _a: unknown, ctx: GraphQLContext) => {
    return slackIntegration(ctx.db);
  }),
  slackChannels: requireAdmin(async (_p: unknown, args: { teamId: string }, ctx: GraphQLContext) => {
    const teamId = (args.teamId ?? "").trim();
    if (!teamId) throw badRequest("Choose a Slack workspace");
    try {
      return await listSlackChannelsForTeam(ctx.db, teamId);
    } catch (error) {
      throw badRequest(error instanceof Error ? error.message : "Could not load Slack channels");
    }
  }),
};

export const slackMutationResolvers = {
  updateSlackAppCredentials: requireAdmin(
    async (
      _p: unknown,
      args: { clientId: string; clientSecret?: string | null },
      ctx: GraphQLContext
    ) => {
      try {
        return await saveSlackAppCredentials(ctx.db, args.clientId ?? "", args.clientSecret ?? "");
      } catch (error) {
        throw badRequest(error instanceof Error ? error.message : "Could not save Slack app credentials");
      }
    }
  ),
  disconnectSlackWorkspace: requireAdmin(async (_p: unknown, args: { teamId: string }, ctx: GraphQLContext) => {
    try {
      return await disconnectSlackWorkspace(ctx.db, args.teamId ?? "");
    } catch (error) {
      throw badRequest(error instanceof Error ? error.message : "Could not disconnect Slack workspace");
    }
  }),
};

export async function ensureSlackDestinations(
  ctx: GraphQLContext,
  channels: Array<{ name: string; slackTeamId: string; slackChannelId: string }>
): Promise<void> {
  for (const channel of channels) {
    try {
      await assertSlackChannelAvailable(ctx.db, channel.slackTeamId, channel.slackChannelId);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Slack channel is not available";
      throw badRequest(`${channel.name || "Channel"}: ${message}`);
    }
  }
}
