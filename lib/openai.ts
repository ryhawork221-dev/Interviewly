import OpenAI from "openai";
import { sanitizeResumeExperienceForWrite } from "@/lib/experience";
import type { ProfileData, ResumeData, AssociatedJob } from "@/types";

function openAIClient(envName: "OPENAI_API_KEY_GENERAL"): OpenAI {
  const key = process.env[envName];
  if (!key) {
    throw new Error(`Invalid/Missing environment variable: "${envName}"`);
  }
  return new OpenAI({ apiKey: key });
}

const MODEL = "gpt-4o-mini";

export async function generateResumeContent(
  profile: ProfileData,
  job: AssociatedJob,
  systemPrompt: string
): Promise<{ resume: ResumeData }> {
  const userContent = `
Profile data:
${JSON.stringify(profile, null, 2)}

Job:
- Company: ${job.company}
- About company: ${job.aboutCompany}
- Title: ${job.title}
- Description: ${job.description}
- Link: ${job.link}
`;

  const openai = openAIClient("OPENAI_API_KEY_GENERAL");
  const response = await openai.chat.completions.create({
    model: MODEL,
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: userContent },
    ],
    response_format: { type: "json_object" },
    store: true,
    temperature: 0.7,
  });

  const raw = response.choices[0]?.message?.content;
  if (!raw) throw new Error("No content from OpenAI");
  const parsed = JSON.parse(raw) as { resume: ResumeData };
  if (!parsed.resume || typeof parsed.resume !== "object") {
    throw new Error("OpenAI response missing resume object");
  }
  const resume = sanitizeResumeExperienceForWrite(
    parsed.resume as unknown as Record<string, unknown>
  ) as unknown as ResumeData;
  return { resume };
}
