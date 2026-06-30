import OpenAI from "openai";
import type { ProfileData, ResumeData, AssociatedJob } from "@/types";

function getOpenAI(): OpenAI {
  const key = process.env.OPENAI_API_KEY;
  if (!key) {
    throw new Error('Invalid/Missing environment variable: "OPENAI_API_KEY"');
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

  const openai = getOpenAI();
  const response = await openai.chat.completions.create({
    model: MODEL,
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: userContent },
    ],
    response_format: { type: "json_object" },
    temperature: 0.7,
  });

  const raw = response.choices[0]?.message?.content;
  if (!raw) throw new Error("No content from OpenAI");
  const parsed = JSON.parse(raw) as { resume: ResumeData };
  if (!parsed.resume || typeof parsed.resume !== "object") {
    throw new Error("OpenAI response missing resume object");
  }
  return { resume: parsed.resume };
}
