import { classifyEmailForLabel } from "@/lib/google/classifyEmail";
import {
  accountIdFromEmail,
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
  resolveThreadLabel,
  wasMessageProcessed,
} from "@/lib/google/gmail";
import { google } from "googleapis";

export interface ProcessPushResult {
  processed: number;
  skipped: number;
  errors: string[];
  historyId: string | null;
  email: string | null;
}

/** Legacy AI/* label ids from older builds that nested classifier labels. */
async function listLegacyAiLabelIds(accountEmail: string): Promise<Set<string>> {
  const client = await getAuthorizedClient(accountEmail);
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

/**
 * Sync history for one connected mailbox, classify new inbox mail, apply labels.
 * `accountEmail` must match a stored Google account (Pub/Sub `emailAddress`).
 */
export async function processGmailPushNotification(
  accountEmail: string
): Promise<ProcessPushResult> {
  const email = accountIdFromEmail(accountEmail);
  const empty = {
    processed: 0,
    skipped: 0,
    errors: [] as string[],
    historyId: null as string | null,
    email: email || null,
  };
  if (!email) {
    return { ...empty, errors: ["Missing account email"] };
  }

  const account = await loadStoredAccount(email);
  if (!account) {
    return { ...empty, errors: [`Gmail not connected: ${email}`] };
  }

  try {
    await renewWatchIfExpiringSoon(email);
  } catch (e) {
    console.warn("[gmail-ai] opportunistic watch renew failed", email, e);
  }

  const startHistoryId = (await loadStoredAccount(email))?.historyId ?? account.historyId;
  if (!startHistoryId) {
    return {
      ...empty,
      errors: ["No historyId stored — start watch first"],
    };
  }

  const classifyFilters = getWatchStatus(account).classifyFilters;
  const { messageIds, historyId } = await listHistoryMessageIds(startHistoryId, email);
  const legacyAiLabelIds =
    messageIds.length > 0 ? await listLegacyAiLabelIds(email) : new Set<string>();
  const profileEmails =
    messageIds.length > 0 ? await loadProfileEmails() : new Set<string>();
  let processed = 0;
  let skipped = 0;
  const errors: string[] = [];

  for (const messageId of messageIds) {
    try {
      if (await wasMessageProcessed(messageId, email)) {
        skipped += 1;
        continue;
      }

      const msg = await getMessageForClassify(messageId, 6000, email);
      if (!msg) {
        skipped += 1;
        continue;
      }

      const baseMeta = {
        monitorEmail: email,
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

        // Same thread + same To: inherit parent label, or skip if none (no OpenAI).
        // First message in the thread still classifies.
        const threadLabel = await resolveThreadLabel(
          msg.threadId,
          toAddress,
          messageId,
          email
        );
        if (threadLabel.action === "skip") {
          skipped += 1;
          continue;
        }

        let leaf: string;
        let reason: string | undefined;
        if (threadLabel.action === "inherit") {
          leaf = threadLabel.leaf;
          reason = "Inherited from thread";
        } else {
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
          leaf = classification.label;
          reason = classification.reason;
        }

        const { labelId } = await findOrCreateLabel(leaf, {
          to: toAddress,
          profileEmails,
          accountEmail: email,
        });
        await applyLabel(messageId, labelId, email);
        await markMessageProcessed(messageId, {
          ...baseMeta,
          to: toAddress,
          labelName: leaf,
          reason,
        });
        processed += 1;
      } catch (e) {
        const message = e instanceof Error ? e.message : String(e);
        errors.push(`${messageId}: ${message}`);
        console.warn("[gmail-ai] failed to label message", email, messageId, e);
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
      console.warn("[gmail-ai] failed before classify", email, messageId, e);
    }
  }

  if (historyId && historyId !== startHistoryId) {
    await advanceHistoryId(historyId, email);
  }

  return { processed, skipped, errors, historyId, email };
}
