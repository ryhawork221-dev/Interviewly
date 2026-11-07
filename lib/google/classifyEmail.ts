import OpenAI from "openai";
import {
  DEFAULT_CLASSIFY_MODEL,
  DEFAULT_CLASSIFY_PROMPT,
} from "@/lib/google/classifyFilters";

function getOpenAI(): OpenAI {
  const key = process.env.OPENAI_API_KEY_EMAIL;
  if (!key) {
    throw new Error('Invalid/Missing environment variable: "OPENAI_API_KEY_EMAIL"');
  }
  return new OpenAI({ apiKey: key });
}

export const CLASSIFY_LABELS = [
  "schedule",
  "ai-assessment",
  "important",
  "opportunity",
  "rejection",
  "other",
] as const;

export type ClassifyLabel = (typeof CLASSIFY_LABELS)[number];

const ALLOWED_LABELS = new Set<string>(CLASSIFY_LABELS);

const EMAIL_CLASSIFICATION_FORMAT = {
  type: "json_schema" as const,
  json_schema: {
    name: "email_classification",
    strict: true,
    schema: {
      type: "object",
      properties: {
        label: {
          type: "string",
          enum: [...CLASSIFY_LABELS],
        },
      },
      required: ["label"],
      additionalProperties: false,
    },
  },
};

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
    response_format: EMAIL_CLASSIFICATION_FORMAT,
    store: true,
    temperature: 0.2,
  });

  const message = response.choices[0]?.message;
  if (message?.refusal) {
    throw new Error(`OpenAI refused classification: ${message.refusal}`);
  }

  const raw = message?.content;
  if (!raw) throw new Error("No content from OpenAI email classifier");

  const parsed = JSON.parse(raw) as { label?: unknown };
  const labelRaw = typeof parsed.label === "string" ? parsed.label.trim() : "";
  if (!labelRaw) throw new Error("OpenAI response missing label");

  const label = labelRaw.toLowerCase();
  if (!ALLOWED_LABELS.has(label)) {
    throw new Error(`OpenAI returned unsupported label: ${labelRaw}`);
  }

  return { label };
}
