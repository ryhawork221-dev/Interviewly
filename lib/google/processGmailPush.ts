import { classifyEmailForLabel } from "@/lib/google/classifyEmail";
import {
  advanceHistoryId,
  AI_LABEL_PARENT,
  applyLabel,
  findOrCreateLabel,
  getAuthorizedClient,
  getMessageForClassify,
  getWatchStatus,
  listHistoryMessageIds,
  loadStoredAccount,
  markMessageProcessed,
  messageMatchesClassifyFilters,
  renewWatchIfExpiringSoon,
  wasMessageProcessed,
} from "@/lib/google/gmail";
import { google } from "googleapis";

export interface ProcessPushResult {
  processed: number;
  skipped: number;
  errors: string[];
  historyId: string | null;
}

async function listAiLabelIds(): Promise<Set<string>> {
  const client = await getAuthorizedClient();
  if (!client) return new Set();
  const gmail = google.gmail({ version: "v1", auth: client });
  const listed = await gmail.users.labels.list({ userId: "me" });
  const prefix = `${AI_LABEL_PARENT.toLowerCase()}/`;
  return new Set(
    (listed.data.labels ?? [])
      .filter((l) => (l.name ?? "").toLowerCase().startsWith(prefix))
      .map((l) => l.id)
      .filter((id): id is string => Boolean(id))
  );
}

/** Sync history since the stored cursor, classify new inbox mail, apply AI/ labels. */
export async function processGmailPushNotification(): Promise<ProcessPushResult> {
  const account = await loadStoredAccount();
  if (!account) {
    return { processed: 0, skipped: 0, errors: ["Gmail not connected"], historyId: null };
  }

  try {
    await renewWatchIfExpiringSoon();
  } catch (e) {
    console.warn("[gmail-ai] opportunistic watch renew failed", e);
  }

  const startHistoryId = (await loadStoredAccount())?.historyId ?? account.historyId;
  if (!startHistoryId) {
    return {
      processed: 0,
      skipped: 0,
      errors: ["No historyId stored — start watch first"],
      historyId: null,
    };
  }

  const classifyFilters = getWatchStatus(account).classifyFilters;
  const { messageIds, historyId } = await listHistoryMessageIds(startHistoryId);
  const aiLabelIds = messageIds.length > 0 ? await listAiLabelIds() : new Set<string>();
  let processed = 0;
  let skipped = 0;
  const errors: string[] = [];

  for (const messageId of messageIds) {
    try {
      if (await wasMessageProcessed(messageId)) {
        skipped += 1;
        continue;
      }

      const msg = await getMessageForClassify(messageId);
      if (!msg) {
        skipped += 1;
        continue;
      }

      const baseMeta = {
        threadId: msg.threadId,
        subject: msg.subject,
        from: msg.from,
        to: msg.to,
        date: msg.date,
        snippet: msg.snippet,
        textBody: msg.textBody,
        htmlBody: msg.htmlBody,
      };

      if (msg.labelIds.some((id) => aiLabelIds.has(id))) {
        await markMessageProcessed(messageId, {
          ...baseMeta,
          labelName: "AI/(existing)",
        });
        skipped += 1;
        continue;
      }

      if (!messageMatchesClassifyFilters(msg, classifyFilters)) {
        // No OpenAI, no Gmail label, no DB write.
        skipped += 1;
        continue;
      }

      const classification = await classifyEmailForLabel(
        {
          subject: msg.subject,
          from: msg.from,
          date: msg.date,
          body: msg.textBody,
        },
        {
          model: classifyFilters.model,
          prompt: classifyFilters.prompt,
        }
      );

      const { labelId, name } = await findOrCreateLabel(classification.label);
      await applyLabel(messageId, labelId);
      aiLabelIds.add(labelId);
      await markMessageProcessed(messageId, {
        ...baseMeta,
        labelName: name,
        reason: classification.reason,
      });
      processed += 1;
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      errors.push(`${messageId}: ${message}`);
      console.warn("[gmail-ai] failed to label message", messageId, e);
      try {
        await markMessageProcessed(messageId, {
          labelName: "AI/Error",
          subject: "(processing failed)",
          from: "",
          to: "",
          date: "",
          snippet: message,
          textBody: message,
          htmlBody: `<pre>${message.replace(/&/g, "&amp;").replace(/</g, "&lt;")}</pre>`,
        });
      } catch {
        // ignore secondary write failures
      }
    }
  }

  if (historyId && historyId !== startHistoryId) {
    await advanceHistoryId(historyId);
  }

  return { processed, skipped, errors, historyId };
}
