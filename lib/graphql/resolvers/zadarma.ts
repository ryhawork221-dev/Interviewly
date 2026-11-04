import { collections } from "@/lib/db";
import {
  fetchZadarmaDirectNumbers,
  loadZadarmaSettings,
  sanitizeChannel,
  sanitizeChannels,
  toPublicSettings,
  ZADARMA_SETTINGS_DOC_ID,
  type ZadarmaChannel,
  type ZadarmaSettingsDoc,
} from "@/lib/zadarma";
import type { GraphQLContext } from "../context";
import { badRequest } from "../errors";
import { requireAdmin } from "../middleware";
import { ensureSlackDestinations } from "./slack";

async function publicSettings(ctx: GraphQLContext) {
  const doc = await loadZadarmaSettings(ctx.db);
  return toPublicSettings(doc);
}

async function writeChannels(ctx: GraphQLContext, channels: ZadarmaChannel[]) {
  await ctx.db.collection<ZadarmaSettingsDoc>(collections.zadarmaSettings).updateOne(
    { _id: ZADARMA_SETTINGS_DOC_ID },
    { $set: { channels, updatedAt: new Date() } },
    { upsert: true }
  );
  return publicSettings(ctx);
}

export const zadarmaQueryResolvers = {
  zadarmaSettings: requireAdmin(async (_p: unknown, _a: unknown, ctx: GraphQLContext) => {
    return publicSettings(ctx);
  }),
  zadarmaDirectNumbers: requireAdmin(async (_p: unknown, _a: unknown, ctx: GraphQLContext) => {
    const doc = await loadZadarmaSettings(ctx.db);
    const apiKey = doc?.apiKey?.trim() ?? "";
    const apiSecret = doc?.apiSecret?.trim() ?? "";
    if (!apiKey || !apiSecret) throw badRequest("Save API credentials first");
    try {
      return await fetchZadarmaDirectNumbers(apiKey, apiSecret);
    } catch (error) {
      throw badRequest(error instanceof Error ? error.message : "Could not load Zadarma numbers");
    }
  }),
};

export const zadarmaMutationResolvers = {
  updateZadarmaCredentials: requireAdmin(
    async (
      _p: unknown,
      args: { apiKey: string; apiSecret?: string | null },
      ctx: GraphQLContext
    ) => {
      const apiKey = (args.apiKey ?? "").trim();
      if (!apiKey) throw badRequest("API key is required");
      const nextSecret = (args.apiSecret ?? "").trim();
      const existing = await loadZadarmaSettings(ctx.db);
      if (!nextSecret && !existing?.apiSecret?.trim()) {
        throw badRequest("API secret is required");
      }
      const $set: Record<string, unknown> = {
        apiKey,
        updatedAt: new Date(),
      };
      if (nextSecret) $set.apiSecret = nextSecret;
      await ctx.db.collection<ZadarmaSettingsDoc>(collections.zadarmaSettings).updateOne(
        { _id: ZADARMA_SETTINGS_DOC_ID },
        { $set, $setOnInsert: { channels: [] } },
        { upsert: true }
      );
      return publicSettings(ctx);
    }
  ),

  saveZadarmaChannels: requireAdmin(
    async (_p: unknown, args: { channels: unknown[] }, ctx: GraphQLContext) => {
      const parsed = sanitizeChannels(args.channels);
      if ("error" in parsed) throw badRequest(parsed.error);
      await ensureSlackDestinations(ctx, parsed);
      return writeChannels(ctx, parsed);
    }
  ),

  saveZadarmaChannel: requireAdmin(
    async (_p: unknown, args: { channel: unknown }, ctx: GraphQLContext) => {
      const parsed = sanitizeChannel(args.channel);
      if ("error" in parsed) throw badRequest(parsed.error);
      await ensureSlackDestinations(ctx, [parsed]);
      const existing = await loadZadarmaSettings(ctx.db);
      const channels = Array.isArray(existing?.channels) ? [...existing.channels] : [];
      const index = channels.findIndex((channel) => channel.id === parsed.id);
      if (index >= 0) channels[index] = parsed;
      else channels.push(parsed);
      return writeChannels(ctx, channels);
    }
  ),

  deleteZadarmaChannel: requireAdmin(async (_p: unknown, args: { id: string }, ctx: GraphQLContext) => {
    const id = (args.id ?? "").trim();
    if (!id) throw badRequest("Channel id is required");
    const existing = await loadZadarmaSettings(ctx.db);
    const channels = (existing?.channels ?? []).filter((channel) => channel.id !== id);
    return writeChannels(ctx, channels);
  }),
};
