import type { Metadata } from "next";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { ThemeToggle } from "@/components/ThemeToggle";

/** Inbox monitored for privacy requests. Chrome Web Store requires a working contact email. */
const PRIVACY_CONTACT_EMAIL = "richardar0306@gmail.com";

const EFFECTIVE_DATE = "August 20, 2026";

export const metadata: Metadata = {
  title: "Privacy Policy | Interviewly",
  description:
    "How the Interviewly Chrome extension and web app collect, use, store, and share user data.",
  alternates: { canonical: "/privacy-policy" },
  robots: { index: true, follow: true },
};

const toc = [
  { id: "scope", label: "Scope" },
  { id: "purpose", label: "Single purpose" },
  { id: "data-collected", label: "Data we collect" },
  { id: "how-we-use", label: "How we use data" },
  { id: "sharing", label: "How we share data" },
  { id: "limited-use", label: "Chrome Web Store Limited Use" },
  { id: "storage", label: "Storage and security" },
  { id: "retention", label: "Retention" },
  { id: "choices", label: "Your choices" },
  { id: "children", label: "Children" },
  { id: "changes", label: "Changes" },
  { id: "contact", label: "Contact" },
] as const;

function Section({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section id={id} className="scroll-mt-24">
      <h2 className="text-lg font-semibold tracking-tight text-foreground">{title}</h2>
      <div className="mt-3 space-y-3 text-sm leading-relaxed text-muted-foreground">{children}</div>
    </section>
  );
}

function DataItem({
  title,
  collected,
  children,
}: {
  title: string;
  collected: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="rounded-lg border border-border bg-card px-4 py-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-sm font-medium text-foreground">{title}</h3>
        <span
          className={
            collected
              ? "text-xs font-medium text-foreground"
              : "text-xs font-medium text-muted-foreground"
          }
        >
          {collected ? "Collected" : "Not collected"}
        </span>
      </div>
      <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{children}</p>
    </div>
  );
}

export default function PrivacyPolicyPage() {
  return (
    <div className="min-h-screen bg-background">
      <header className="sticky top-0 z-10 border-b border-border bg-background/90 backdrop-blur-sm">
        <div className="mx-auto flex h-14 max-w-3xl items-center justify-between gap-3 px-4">
          <Link href="/" className="text-sm font-semibold text-foreground">
            Interviewly
          </Link>
          <div className="flex items-center gap-1">
            <Button variant="ghost" size="sm" render={<Link href="/" />}>
              Home
            </Button>
            <ThemeToggle />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-4 py-10 sm:py-14">
        <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
          Legal
        </p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight text-foreground">Privacy Policy</h1>
        <p className="mt-2 text-sm text-muted-foreground">Effective {EFFECTIVE_DATE}</p>
        <p className="mt-4 max-w-2xl text-sm leading-relaxed text-muted-foreground">
          This policy explains what the Interviewly Chrome extension and Interviewly web app
          collect, why we collect it, who it is shared with, and how you can access or delete it.
          It is written to meet Chrome Web Store disclosure requirements.
        </p>

        <nav aria-label="On this page" className="mt-8 rounded-lg border border-border bg-muted/40 p-4">
          <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
            On this page
          </p>
          <ol className="mt-3 grid gap-x-6 gap-y-1.5 sm:grid-cols-2">
            {toc.map((item, index) => (
              <li key={item.id}>
                <a
                  href={`#${item.id}`}
                  className="text-sm text-foreground underline-offset-4 hover:underline"
                >
                  {index + 1}. {item.label}
                </a>
              </li>
            ))}
          </ol>
        </nav>

        <div className="mt-10 space-y-10">
          <Section id="scope" title="1. Scope">
            <p>
              This Privacy Policy applies to the Interviewly website and web application
              (together, the “Service”) and the Interviewly browser extension published on the
              Chrome Web Store (the “Extension”). By using the Service or the Extension, you agree
              to this policy.
            </p>
            <p>
              Interviewly is a job-search tool. It helps signed-in users store profiles, generate
              tailored resumes and cover letters, track applications, and apply to jobs from the
              browser.
            </p>
          </Section>

          <Section id="purpose" title="2. Single purpose">
            <p>
              The Extension’s disclosed single purpose is to help authenticated Interviewly users
              prepare and submit job applications from pages they open in Chrome. That includes
              reading job and application pages the user asks it to process, filling forms with the
              user’s saved Interviewly profile, downloading generated resumes, and optionally using
              the user’s ChatGPT session to draft answers to application questions.
            </p>
            <p>
              We collect, use, and transmit user data only as needed for that purpose and related
              operations such as signing you in, storing your applications, and keeping the product
              working. We do not collect data for advertising, and we do not sell user data.
            </p>
          </Section>

          <Section id="data-collected" title="3. Data we collect">
            <p>
              Categories below use Chrome Web Store privacy-practice labels. Collection happens
              when you create an account, sign in, use the Service, or use an Extension feature.
              The Extension does not collect your general browsing history in the background.
            </p>

            <div className="space-y-2 pt-1">
              <DataItem title="Personally identifiable information" collected>
                Account email; profile and resume fields such as name, phone, mailing address,
                LinkedIn or other profile links, work history, education, skills, and references;
                job application questions and answers; and files you download such as resumes and
                cover letters.
              </DataItem>
              <DataItem title="Authentication information" collected>
                Email and password when you sign in or register. Passwords are stored as one-way
                hashes, not in plain text. The Extension reads Interviewly session cookies on the
                Interviewly origin so it can call the Service on your behalf. It does not read
                cookies from other websites.
              </DataItem>
              <DataItem title="Website content" collected>
                When you run Auto-fill, store-to-app, batch apply, or bot apply, the Extension
                reads the active job listing or application page: company, title, description, URL,
                form fields, and similar content needed to save the job or fill the form.
              </DataItem>
              <DataItem title="Web history" collected>
                Page URLs for tabs you ask the Extension to process (job boards, employer career
                sites, and ChatGPT when you use that feature). We do not build a log of unrelated
                sites you visit.
              </DataItem>
              <DataItem title="User activity" collected>
                Application records (status such as applying or applied), bot-apply progress logs
                stored locally in the Extension, and product settings you save (for example keyword
                highlight lists).
              </DataItem>
              <DataItem title="Personal communications" collected>
                Cover letters and application question text. If you use the ChatGPT feature, prompts
                and answers are processed in your ChatGPT session in the browser. If a mailbox is
                connected in the Service, authorized users may view labeled Gmail messages for
                interview and application follow-up.
              </DataItem>
              <DataItem title="Location" collected>
                Location you enter in a profile (city, state, postal address). We do not collect
                GPS or device location.
              </DataItem>
              <DataItem title="Health information" collected={false}>
                We do not request health data. Do not put sensitive medical information in profiles
                or application answers unless an employer form requires it and you choose to
                provide it.
              </DataItem>
              <DataItem title="Financial and payment information" collected={false}>
                Interviewly does not collect payment cards or bank account numbers. If an employer
                form asks for salary expectations or similar screening answers and you submit them,
                those answers may be stored with the application.
              </DataItem>
            </div>

            <p>
              The Extension also stores some data only on your device in Chrome’s local storage,
              including keyword lists, UI preferences, batch-apply state, and bot-apply logs. That
              local data is removed if you uninstall the Extension or clear extension storage.
            </p>
          </Section>

          <Section id="how-we-use" title="4. How we use data">
            <ul className="list-disc space-y-1.5 pl-5">
              <li>Create and maintain your account and keep you signed in.</li>
              <li>Show and edit profiles, templates, applications, and interview schedules.</li>
              <li>
                Generate tailored resume and cover-letter content by sending profile and job text
                to OpenAI on our servers.
              </li>
              <li>
                Fill employer application forms with your saved profile, resume file, and answers
                when you start Auto-fill or bot apply.
              </li>
              <li>
                Route application questions through your ChatGPT session when you enable that
                feature, then save answers to the application.
              </li>
              <li>
                Classify connected Gmail messages for interview and application follow-up when a
                mailbox is authorized in the Service.
              </li>
              <li>Provide support, prevent abuse, and keep the Service secure.</li>
            </ul>
            <p>
              The Extension requests broad host access so it can run on employer career sites you
              open. It does not scrape the web in the background. Features that read a page run
              when you trigger them (including keyboard shortcuts and bot apply you start).
            </p>
          </Section>

          <Section id="sharing" title="5. How we share data">
            <p>We share data only as needed to operate Interviewly:</p>
            <ul className="list-disc space-y-1.5 pl-5">
              <li>
                <span className="font-medium text-foreground">Interviewly servers.</span> The
                Extension sends account, profile, job, and application data to the Service over
                HTTPS.
              </li>
              <li>
                <span className="font-medium text-foreground">OpenAI.</span> The Service sends
                profile and job text to OpenAI to generate application materials, and may send
                email subject and body text to OpenAI to classify connected mailbox mail.
              </li>
              <li>
                <span className="font-medium text-foreground">ChatGPT (OpenAI) in your browser.</span>{" "}
                If you use the Extension’s ChatGPT feature, question text is entered into ChatGPT
                in your own session. That use is governed by OpenAI’s policies, not by an API key
                in the Extension.
              </li>
              <li>
                <span className="font-medium text-foreground">Employers and applicant tracking systems.</span>{" "}
                When you apply, the Extension submits the information you chose to those sites
                (for example Workday, Greenhouse, Lever, and similar). Those sites have their own
                privacy policies.
              </li>
              <li>
                <span className="font-medium text-foreground">Google.</span> If Gmail is connected
                in the Service, we use Google APIs to read and label mail for that mailbox.
              </li>
              <li>
                <span className="font-medium text-foreground">Infrastructure providers.</span>{" "}
                Hosting and database providers that process data on our instructions.
              </li>
            </ul>
            <p>
              We do not sell user data. We do not share user data with advertising platforms, data
              brokers, or information resellers. We do not use user data to determine creditworthiness
              or for unrelated purposes.
            </p>
            <p>
              We may disclose information if required by law, to protect our rights or users, or
              in connection with a merger or sale of assets, in which case this policy will still
              apply or you will be notified.
            </p>
          </Section>

          <Section id="limited-use" title="6. Chrome Web Store Limited Use">
            <p>
              The use of information received from Google APIs will adhere to the Chrome Web Store
              User Data Policy, including the Limited Use requirements.
            </p>
            <p>
              Google user data obtained through Google APIs is used only to provide or improve the
              Interviewly mailbox and related job-search features you enable. It is not used for
              serving advertisements. It is not sold. Human access is limited to cases needed to
              operate or secure the Service, with your permission, or as required by law.
            </p>
          </Section>

          <Section id="storage" title="7. Storage and security">
            <ul className="list-disc space-y-1.5 pl-5">
              <li>
                Data in transit between the Extension, your browser, and the Service is sent over
                HTTPS.
              </li>
              <li>
                Account passwords are hashed with bcrypt. Sessions use signed JWT cookies.
              </li>
              <li>
                Service data is stored in our database (MongoDB) on our hosting infrastructure.
              </li>
              <li>
                Extension settings and logs are stored locally in Chrome storage on your device.
              </li>
              <li>
                Resume PDFs you generate may be downloaded to your computer when you request them.
              </li>
            </ul>
            <p>
              No method of transmission or storage is completely secure. We take reasonable
              technical and organizational measures, but we cannot guarantee absolute security.
            </p>
          </Section>

          <Section id="retention" title="8. Retention">
            <p>
              Account, profile, application, and interview data are kept until you (or an
              Interviewly administrator) delete them, or until we delete an account that is
              unused or banned. Local Extension data remains until you clear it or uninstall the
              Extension. Server backups, if any, are kept only as long as needed for recovery and
              then removed.
            </p>
          </Section>

          <Section id="choices" title="9. Your choices">
            <ul className="list-disc space-y-1.5 pl-5">
              <li>Sign out of the Extension or the Service at any time.</li>
              <li>Uninstall the Extension from Chrome to stop all Extension collection.</li>
              <li>Edit profile and application data in the Service.</li>
              <li>
                Request access, correction, or deletion of your account data by emailing{" "}
                <a
                  className="text-foreground underline-offset-4 hover:underline"
                  href={`mailto:${PRIVACY_CONTACT_EMAIL}`}
                >
                  {PRIVACY_CONTACT_EMAIL}
                </a>
                . We may need to verify that the request comes from the account holder.
              </li>
              <li>
                Disconnect a Gmail mailbox from the Service to stop Google API access for that
                mailbox.
              </li>
            </ul>
          </Section>

          <Section id="children" title="10. Children">
            <p>
              Interviewly is not directed to children under 13, and we do not knowingly collect
              personal information from children under 13. If you believe we have collected such
              information, contact us and we will delete it.
            </p>
          </Section>

          <Section id="changes" title="11. Changes">
            <p>
              We may update this policy from time to time. The “Effective” date at the top will
              change when we do. If we change how we handle user data in a material way after you
              install the Extension, we will disclose that change prominently — including in this
              policy and, where required, through the product or Chrome Web Store listing.
            </p>
          </Section>

          <Section id="contact" title="12. Contact">
            <p>
              Privacy questions, access requests, and deletion requests:{" "}
              <a
                className="text-foreground underline-offset-4 hover:underline"
                href={`mailto:${PRIVACY_CONTACT_EMAIL}`}
              >
                {PRIVACY_CONTACT_EMAIL}
              </a>
              .
            </p>
            <p>
              Chrome Web Store listing: search for “Interviewly” in the Chrome Web Store, or use
              the support contact shown on that listing.
            </p>
          </Section>
        </div>
      </main>
    </div>
  );
}
