import "dotenv/config";
import { MongoClient, ObjectId } from "mongodb";
import bcrypt from "bcryptjs";

const MONGODB_URI = process.env.MONGODB_URI;
if (!MONGODB_URI) {
  console.error("Missing MONGODB_URI in environment");
  process.exit(1);
}

const DEFAULT_TEMPLATE = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>{{info.name}} - Resume</title>
  <style>
    body { font-family: Arial, Helvetica, sans-serif; color: #222; line-height: 1.6; background: #f5f5f5; padding: 40px; }
    .resume { max-width: 900px; margin: auto; background: #fff; padding: 40px; }
    h1 { font-size: 32px; margin-bottom: 4px; }
    h2 { font-size: 18px; color: #555; margin-bottom: 12px; }
    h3 { font-size: 16px; margin-top: 16px; }
    .contact { font-size: 14px; color: #444; margin-bottom: 24px; }
    section { margin-top: 32px; }
    .section-title { font-size: 16px; font-weight: bold; border-bottom: 1px solid #ddd; padding-bottom: 4px; margin-bottom: 12px; text-transform: uppercase; }
    .summary, .experience-description, .education-summary, .certification-summary { white-space: pre-line; font-size: 14px; }
    .experience-item.has-positions h3.company { margin-bottom: 2px; }
    .position-list { margin: 8px 0 0; padding: 0 0 0 14px; border-left: 2px solid #ddd; list-style: none; }
    .position-item { position: relative; margin: 0 0 12px; padding-left: 12px; }
    .position-item::before { content: ""; position: absolute; left: -18px; top: 6px; width: 8px; height: 8px; border-radius: 50%; background: #bbb; }
    .position-item h4 { margin: 0 0 2px; font-size: 14px; }
    .description-list { margin: 4px 0 0; padding-left: 18px; }
    .description-list li { margin-bottom: 2px; }
    .skill-category { font-weight: bold; }
    ul { margin: 6px 0 0 18px; }
    .meta { font-size: 13px; color: #666; }
  </style>
</head>
<body>
  <main class="resume">
    <header>
      <h1>{{info.name}}</h1>
      <h2>{{info.title}}</h2>
      <div class="contact">{{info.location}} | {{info.email}} | {{info.phone}} | {{info.linkedin}}</div>
    </header>
    {{#if summary}}
    <section>
      <div class="section-title">Summary</div>
      <p class="summary">{{summary}}</p>
    </section>
    {{/if}}
    {{#if skills}}
    <section>
      <div class="section-title">Skills</div>
      {{#each skills}}
      <div class="skill-item">
        <span class="skill-category">{{category}}</span>
        <ul>{{#each skills}}<li>{{this}}</li>{{/each}}</ul>
      </div>
      {{/each}}
    </section>
    {{/if}}
    {{#if experience}}
    <section>
      <div class="section-title">Experience</div>
      {{#each experience}}
      <div class="experience-item{{#if hasPositions}} has-positions{{/if}}">
        {{#if hasPositions}}
        <h3 class="company">{{company}}</h3>
        <div class="meta">{{startDate}} – {{endDate}}{{#if location}} · {{location}}{{/if}}</div>
        <ul class="position-list">
          {{#each positions}}
          <li class="position-item">
            <h4>{{title}}</h4>
            <div class="meta">{{startDate}} – {{endDate}}</div>
            {{#if descriptionLines}}
            <ul class="description-list">{{#each descriptionLines}}<li>{{this}}</li>{{/each}}</ul>
            {{/if}}
          </li>
          {{/each}}
        </ul>
        {{else}}
        <h3>{{title}} — {{company}}</h3>
        <div class="meta">{{location}} | {{startDate}} – {{endDate}}</div>
        {{#if descriptionLines}}
        <ul class="description-list">{{#each descriptionLines}}<li>{{this}}</li>{{/each}}</ul>
        {{else}}
        <p class="experience-description">{{description}}</p>
        {{/if}}
        {{/if}}
      </div>
      {{/each}}
    </section>
    {{/if}}
    {{#if education}}
    <section>
      <div class="section-title">Education</div>
      {{#each education}}
      <div class="education-item">
        <h3>{{degree}}</h3>
        <div class="meta">{{school}} | {{startDate}} – {{endDate}}</div>
        <p class="education-summary">{{summary}}</p>
      </div>
      {{/each}}
    </section>
    {{/if}}
    {{#if certifications}}
    <section>
      <div class="section-title">Certifications</div>
      {{#each certifications}}
      <div class="certification-item">
        <h3>{{name}}</h3>
        <div class="meta">{{issuer}} | {{date}}</div>
        <p class="certification-summary">{{summary}}</p>
      </div>
      {{/each}}
    </section>
    {{/if}}
  </main>
</body>
</html>
`;

const DEFAULT_PROMPT = `You are an expert resume writer. Given a candidate's profile and a job description, generate a tailored resume as JSON with keys: info, summary, skills, education, experience, certifications. Highlight relevant experience and skills for the job.

Experience items support two shapes:
1) Single-position: { title, company, location, startDate, endDate, descriptionLines: string[] }
2) Multi-position at one company: { title, company, location, startDate, endDate, positions: [{ title, startDate, endDate, descriptionLines }] }
  - Use positions (not company-level descriptionLines) when the candidate held multiple roles at the same company.
  - Parent title must match the most recent position title; parent startDate/endDate cover the full tenure.
  - Sort positions reverse-chronologically (most recent first). endDate may be "Present".

Respond with valid JSON only: { "resume": ResumeData }`;

async function seed() {
  const client = new MongoClient(MONGODB_URI!);
  try {
    await client.connect();
    const db = client.db();

    const usersCol = db.collection("users");
    const existingUser = await usersCol.findOne({ email: "admin@example.com" });
    if (existingUser) {
      console.log("Super user already exists (admin@example.com). Skipping user seed.");
    } else {
      const hashed = await bcrypt.hash("admin123", 10);
      const now = new Date();
      const adminId = new ObjectId();
      await usersCol.insertOne({
        _id: adminId,
        email: "admin@example.com",
        password: hashed,
        name: "Admin",
        location: "",
        linkedin: "",
        phone: "",
        accessibleProfiles: [],
        accessibleInterviewees: [adminId],
        banned: false,
        role: "admin",
        createdAt: now,
        updatedAt: now,
      });
      console.log("Created super user: admin@example.com / admin123");
    }

    const profilesCol = db.collection("profiles");
    const profileCount = await profilesCol.countDocuments();
    let profileId: ObjectId;
    let createdProfile = false;
    if (profileCount === 0) {
      const now = new Date();
      const profileDoc = {
        profile: {
          info: {
            name: "Jane Doe",
            title: "Software Engineer",
            location: "San Francisco, CA",
            email: "jane@example.com",
            phone: "(555) 123-4567",
            linkedin: "https://linkedin.com/in/janedoe",
          },
          summary: "Experienced software engineer with 5+ years building web applications.",
          skills: [
            { category: "Languages", skills: ["JavaScript", "TypeScript", "Python"] },
            { category: "Frameworks", skills: ["React", "Next.js", "Node.js"] },
          ],
          education: [
            {
              degree: "B.S. Computer Science",
              school: "University of Example",
              startDate: "2015",
              endDate: "2019",
              summary: "Graduated with honors.",
            },
          ],
          experience: [
            {
              title: "Senior Software Engineer",
              company: "Tech Corp",
              location: "San Francisco, CA",
              startDate: "2020",
              endDate: "Present",
              descriptionLines: [
                "Led frontend team. Built scalable web apps.",
              ],
            },
            {
              title: "Software Engineering Manager",
              company: "X, The Moonshot Factory",
              location: "Mountain View, California",
              startDate: "05/2010",
              endDate: "04/2019",
              positions: [
                {
                  title: "Software Engineering Manager",
                  startDate: "01/2016",
                  endDate: "04/2019",
                  descriptionLines: [
                    "Led multidisciplinary engineering teams and owned platform architecture.",
                  ],
                },
                {
                  title: "Senior Software Engineer",
                  startDate: "03/2014",
                  endDate: "01/2016",
                  descriptionLines: [
                    "Designed computer vision systems and production backend services.",
                  ],
                },
                {
                  title: "Software Engineer",
                  startDate: "01/2011",
                  endDate: "03/2014",
                  descriptionLines: [
                    "Built full-stack applications, APIs, and data pipelines.",
                  ],
                },
                {
                  title: "Software Engineer Intern",
                  startDate: "05/2010",
                  endDate: "12/2010",
                  descriptionLines: [
                    "Developed and tested application components and engineering prototypes.",
                  ],
                },
              ],
            },
          ],
          certifications: [
            {
              name: "AWS Certified Developer",
              issuer: "Amazon",
              date: "2022",
              summary: "Associate level.",
            },
          ],
        },
        createdAt: now,
        updatedAt: now,
      };
      const result = await profilesCol.insertOne(profileDoc);
      profileId = result.insertedId;
      createdProfile = true;
      console.log("Created 1 profile:", profileId.toString());
    } else {
      const first = await profilesCol.findOne();
      profileId = first!._id as ObjectId;
      console.log("Profiles already exist. Using first profile:", profileId.toString());
    }

    const templatesCol = db.collection("templates");
    const templateCount = await templatesCol.countDocuments();
    let templateId: ObjectId;
    if (templateCount === 0) {
      const now = new Date();
      const result = await templatesCol.insertOne({
        name: "Default Resume",
        template: DEFAULT_TEMPLATE,
        default: true,
        createdAt: now,
        updatedAt: now,
      });
      templateId = result.insertedId;
      console.log("Created 1 template:", templateId.toString());
    } else {
      const first = await templatesCol.findOne();
      templateId = first!._id as ObjectId;
      console.log("Templates already exist. Using first template:", templateId.toString());
    }

    const promptsCol = db.collection("prompts");
    const promptCount = await promptsCol.countDocuments();
    if (promptCount === 0) {
      const now = new Date();
      await promptsCol.insertOne({
        name: "Default Prompt",
        prompt: DEFAULT_PROMPT,
        createdAt: now,
        updatedAt: now,
      });
      console.log("Created 1 default prompt.");
    } else {
      console.log("Prompts already exist.");
    }

    if (createdProfile) {
      await profilesCol.updateOne({ _id: profileId }, { $set: { templateId } });
      console.log("Assigned template to profile:", templateId.toString());
    }

    const superUser = await usersCol.findOne({ email: "admin@example.com" });
    if (superUser && (superUser.accessibleProfiles?.length ?? 0) === 0) {
      await usersCol.updateOne(
        { email: "admin@example.com" },
        {
          $set: {
            accessibleProfiles: [profileId],
            updatedAt: new Date(),
          },
        }
      );
      console.log("Assigned profile to super user.");
    }

    console.log("Seed completed.");
  } finally {
    await client.close();
  }
}

seed().catch((e) => {
  console.error(e);
  process.exit(1);
});
