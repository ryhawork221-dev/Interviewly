import OpenAI from "openai";
import {
  DEFAULT_CLASSIFY_MODEL,
  DEFAULT_CLASSIFY_PROMPT,
} from "@/lib/google/classifyFilters";

function getOpenAI(): OpenAI {
  const key = process.env.OPENAI_API_KEY;
  if (!key) {
    throw new Error('Invalid/Missing environment variable: "OPENAI_API_KEY"');
  }
  return new OpenAI({ apiKey: key });
}

const ALLOWED_LABELS = new Set([
  "interview",
  "important",
  "opportunity",
  "other",
  "rejection",
]);

export interface EmailClassifyInput {
  subject: string;
  body: string;
}

export interface EmailClassifyOptions {
  model?: string;
  prompt?: string;
}

export interface EmailClassifyResult {
  label: string;
  reason?: string;
}

/** Ask OpenAI for a fixed category label for a Gmail message. */
export async function classifyEmailForLabel(
  input: EmailClassifyInput,
  options?: EmailClassifyOptions
): Promise<EmailClassifyResult> {
  const model = options?.model?.trim() || DEFAULT_CLASSIFY_MODEL;
  const systemPrompt = options?.prompt?.trim() || DEFAULT_CLASSIFY_PROMPT;
  const openai = getOpenAI();
  const response = await openai.chat.completions.create({
    model,
    messages: [
      { role: "system", content: systemPrompt },
      {
        role: "user",
        content: JSON.stringify({
          subject: input.subject,
          body: input.body,
        }),
      },
    ],
    response_format: { type: "json_object" },
    temperature: 0.2,
  });

  const raw = response.choices[0]?.message?.content;
  if (!raw) throw new Error("No content from OpenAI email classifier");

  const parsed = JSON.parse(raw) as { label?: unknown; reason?: unknown };
  const labelRaw = typeof parsed.label === "string" ? parsed.label.trim() : "";
  if (!labelRaw) throw new Error("OpenAI response missing label");

  const label = labelRaw.toLowerCase();
  if (!ALLOWED_LABELS.has(label)) {
    throw new Error(`OpenAI returned unsupported label: ${labelRaw}`);
  }

  return {
    label,
    reason: typeof parsed.reason === "string" ? parsed.reason.trim() : undefined,
  };
}
