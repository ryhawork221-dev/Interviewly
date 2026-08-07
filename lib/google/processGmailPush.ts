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
  loadProfileEmails,
  loadStoredAccount,
  markMessageProcessed,
  messageMatchesClassifyFilters,
  pickLabelToAddress,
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

/** Legacy AI/* label ids from older builds that nested classifier labels. */
async function listLegacyAiLabelIds(): Promise<Set<string>> {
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

/** Sync history since the stored cursor, classify new inbox mail, apply labels. */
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
  const legacyAiLabelIds =
    messageIds.length > 0 ? await listLegacyAiLabelIds() : new Set<string>();
  const profileEmails =
    messageIds.length > 0 ? await loadProfileEmails() : new Set<string>();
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

      try {
        if (msg.labelIds.some((id) => legacyAiLabelIds.has(id))) {
          await markMessageProcessed(messageId, {
            ...baseMeta,
            labelName: "(existing)",
          });
          skipped += 1;
          continue;
        }

        if (!messageMatchesClassifyFilters(msg, classifyFilters)) {
          // No OpenAI, no Gmail label, no DB write.
          skipped += 1;
          continue;
        }

        const toAddress = pickLabelToAddress(msg.to, profileEmails);
        if (!toAddress) {
          // To has no profile email — do not classify or create a label.
          skipped += 1;
          continue;
        }

        const classification = await classifyEmailForLabel(
          {
            subject: msg.subject,
            body: msg.textBody,
          },
          {
            model: classifyFilters.model,
            prompt: classifyFilters.prompt,
          }
        );

        const { labelId, leaf } = await findOrCreateLabel(classification.label, {
          to: toAddress,
          profileEmails,
        });
        await applyLabel(messageId, labelId);
        await markMessageProcessed(messageId, {
          ...baseMeta,
          to: toAddress,
          labelName: leaf,
          reason: classification.reason,
        });
        processed += 1;
      } catch (e) {
        const message = e instanceof Error ? e.message : String(e);
        errors.push(`${messageId}: ${message}`);
        console.warn("[gmail-ai] failed to label message", messageId, e);
        try {
          await markMessageProcessed(messageId, {
            ...baseMeta,
            labelName: "Classify Error",
            reason: message,
          });
        } catch {
          // ignore secondary write failures
        }
      }
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      errors.push(`${messageId}: ${message}`);
      console.warn("[gmail-ai] failed before classify", messageId, e);
    }
  }

  if (historyId && historyId !== startHistoryId) {
    await advanceHistoryId(historyId);
  }

  return { processed, skipped, errors, historyId };
}
