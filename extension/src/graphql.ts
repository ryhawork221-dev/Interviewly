import { ApolloClient, HttpLink, InMemoryCache, gql } from "@apollo/client";
import { createClient as createSSEClient } from "graphql-sse";
import { getBaseUrl, getSessionCookie } from "./api";
import type { ResumeData } from "./parseResumeJson";

function gqlErrorMessage(err: unknown, fallback: string): string {
  if (err && typeof err === "object") {
    const graphQLErrors = (err as { graphQLErrors?: { message?: string }[] }).graphQLErrors;
    const msg = graphQLErrors?.[0]?.message;
    if (msg) return msg;
  }
  if (err instanceof Error && err.message) return err.message;
  return fallback;
}

/**
 * Custom fetch that resolves the (configurable) base URL at request time and
 * injects the next-auth session cookie — the extension can't rely on the
 * browser attaching cookies to a cross-origin request from the service worker.
 */
const authFetch: typeof fetch = async (_input, init) => {
  const baseUrl = await getBaseUrl();
  const cookie = await getSessionCookie();
  const headers = new Headers(init?.headers);
  if (cookie) headers.set("Cookie", cookie);
  const url = `${baseUrl.replace(/\/$/, "")}/api/graphql`;
  return fetch(url, { ...init, headers, credentials: "include" });
};

export const extensionApollo = new ApolloClient({
  link: new HttpLink({ uri: "/api/graphql", fetch: authFetch }),
  cache: new InMemoryCache({
    typePolicies: {
      Profile: { keyFields: ["_id"] },
      Template: { keyFields: ["_id"] },
    },
  }),
});

/**
 * GraphQL-over-SSE client for subscriptions (distinct-connections mode, which
 * graphql-yoga supports natively). The service worker can't rely on the browser
 * attaching cookies cross-origin, so we inject the session cookie per request
 * and keep retrying so a listener stays connected.
 */
const sseClient = createSSEClient({
  url: async () => {
    const baseUrl = await getBaseUrl();
    return `${baseUrl.replace(/\/$/, "")}/api/graphql`;
  },
  fetchFn: (async (input: RequestInfo | URL, init?: RequestInit) => {
    const cookie = await getSessionCookie();
    const headers = new Headers(init?.headers);
    if (cookie) headers.set("Cookie", cookie);
    return fetch(input, { ...init, headers, credentials: "include" });
  }) as typeof fetch,
  retryAttempts: Number.POSITIVE_INFINITY,
});

interface SseMessage {
  event: string;
  data: string;
}

/** Incremental SSE parser — handles chunks split across event boundaries. */
function createSseParser(onMessage: (msg: SseMessage) => void): (chunkText: string) => void {
  let buffer = "";
  return (chunkText: string) => {
    buffer += chunkText;
    for (;;) {
      const boundary = buffer.indexOf("\n\n");
      if (boundary === -1) return;
      const block = buffer.slice(0, boundary);
      buffer = buffer.slice(boundary + 2);
      if (!block || block.startsWith(":")) continue;

      let event = "";
      let data = "";
      for (const line of block.split("\n")) {
        if (line.startsWith("event:")) event = line.slice(6).trimStart();
        else if (line.startsWith("data:")) {
          const value = line.slice(5).trimStart();
          data = data ? `${data}\n${value}` : value;
        }
      }
      if (event) onMessage({ event, data });
    }
  };
}

export interface ExtensionProfile {
  _id: string;
  profile?: { info?: { name?: string } };
}

export interface ExtensionTemplate {
  _id: string;
  name?: string;
}

export type ExtensionMe = {
  _id: string | null;
  email: string | null;
  role: string | null;
};

/** Current user for the side panel (valid session only). */
export async function gqlMe(): Promise<ExtensionMe | null> {
  try {
    const res = await extensionApollo.query<{ me: ExtensionMe | null }>({
      query: gql`
        query Me {
          me {
            _id
            email
            role
          }
        }
      `,
      fetchPolicy: "network-only",
    });
    return res.data?.me ?? null;
  } catch {
    return null;
  }
}

/** Lightweight auth check — succeeds only for a valid session. */
export async function gqlCheckAuth(): Promise<boolean> {
  return Boolean(await gqlMe());
}

/** Compact profile options for the side panel selector (id + name only). */
export async function gqlProfiles(): Promise<ExtensionProfile[]> {
  const res = await extensionApollo.query<{
    profiles: { _id: string; detail?: { firstName?: string; lastName?: string } | null }[];
  }>({
    query: gql`
      query ProfileOptions {
        profiles {
          _id
          detail {
            firstName
            lastName
          }
        }
      }
    `,
    fetchPolicy: "network-only",
  });
  return (res.data?.profiles ?? []).map((p) => {
    const name = [p.detail?.firstName, p.detail?.lastName].filter(Boolean).join(" ").trim();
    return {
      _id: p._id,
      profile: { info: { name } },
    };
  });
}

/** Compact template options for the side panel selector (id + name only). */
export async function gqlTemplates(): Promise<ExtensionTemplate[]> {
  const res = await extensionApollo.query<{ templates: { _id: string; name: string }[] }>({
    query: gql`
      query TemplateOptions {
        templates {
          _id
          name
        }
      }
    `,
    fetchPolicy: "network-only",
  });
  return (res.data?.templates ?? []).map((t) => ({ _id: t._id, name: t.name }));
}

export interface ExtensionCheckApplication {
  profileUsedForCompany: boolean;
  profileUsedForCompanyInStore: boolean;
  companyBanned: boolean;
}

export async function gqlExtensionCheckApplication(args: {
  company?: string;
  profileId?: string;
}): Promise<ExtensionCheckApplication> {
  const res = await extensionApollo.query<{
    extensionCheckApplication: ExtensionCheckApplication;
  }>({
    query: gql`
      query ExtensionCheckApplication($company: String, $profileId: ID) {
        extensionCheckApplication(company: $company, profileId: $profileId) {
          profileUsedForCompany
          profileUsedForCompanyInStore
          companyBanned
        }
      }
    `,
    variables: {
      company: args.company || null,
      profileId: args.profileId || null,
    },
    fetchPolicy: "network-only",
  });
  return (
    res.data?.extensionCheckApplication ?? {
      profileUsedForCompany: false,
      profileUsedForCompanyInStore: false,
      companyBanned: false,
    }
  );
}

export interface ExtensionStoreJobInput {
  company: string;
  title: string;
  jd: string;
  link: string;
  originalLink?: string;
  about?: string;
  profileId?: string;
  templateId?: string;
}

export async function gqlExtensionStoreJob(
  input: ExtensionStoreJobInput
): Promise<{ id: string; duplicateCompany: boolean }> {
  try {
    const res = await extensionApollo.mutate<{
      extensionStoreJob: { id: string; duplicateCompany: boolean };
    }>({
      mutation: gql`
        mutation ExtensionStoreJob($input: ExtensionStoreJobInput!) {
          extensionStoreJob(input: $input) {
            id
            duplicateCompany
          }
        }
      `,
      variables: { input },
    });
    const result = res.data?.extensionStoreJob;
    if (!result?.id) throw new Error("Store failed");
    return result;
  } catch (err) {
    throw new Error(gqlErrorMessage(err, "Store failed"));
  }
}

export interface ExtensionPendingJobJson {
  remaining: number;
  data: Record<string, unknown> | null;
  filename: string | null;
}

export async function gqlClaimNextPendingJobJson(): Promise<ExtensionPendingJobJson> {
  try {
    const res = await extensionApollo.mutate<{
      claimNextPendingJobJson: ExtensionPendingJobJson;
    }>({
      mutation: gql`
        mutation ClaimNextPendingJobJson {
          claimNextPendingJobJson {
            remaining
            data
            filename
          }
        }
      `,
    });
    return (
      res.data?.claimNextPendingJobJson ?? {
        remaining: 0,
        data: null,
        filename: null,
      }
    );
  } catch (err) {
    throw new Error(gqlErrorMessage(err, "Claim next pending job failed"));
  }
}

export async function gqlReleasePendingJobJson(pendingJobId: string): Promise<void> {
  try {
    const res = await extensionApollo.mutate<{ releasePendingJobJson: { ok: boolean } }>({
      mutation: gql`
        mutation ReleasePendingJobJson($id: ID!) {
          releasePendingJobJson(id: $id) {
            ok
          }
        }
      `,
      variables: { id: pendingJobId },
    });
    if (!res.data?.releasePendingJobJson?.ok) throw new Error("Release failed");
  } catch (err) {
    throw new Error(gqlErrorMessage(err, "Release pending job failed"));
  }
}

export async function gqlExtensionImportJobJson(input: {
  data: Record<string, unknown>;
  resume: ResumeData;
}): Promise<{ id: string }> {
  try {
    const res = await extensionApollo.mutate<{ extensionImportJobJson: { id: string } }>({
      mutation: gql`
        mutation ExtensionImportJobJson($input: ExtensionImportJobJsonInput!) {
          extensionImportJobJson(input: $input) {
            id
          }
        }
      `,
      variables: { input },
    });
    const id = res.data?.extensionImportJobJson?.id;
    if (!id) throw new Error("Import failed");
    return { id };
  } catch (err) {
    throw new Error(gqlErrorMessage(err, "Import failed"));
  }
}

export interface ApplyBatchApplication {
  applicationId: string;
  company: string;
  title: string;
  description: string;
  link: string;
  originalLink: string;
  profileName: string;
}

function mapApplyBatchApplication(app: {
  _id: string;
  associatedJob?: {
    company?: string;
    title?: string;
    description?: string;
    link?: string;
    originalLink?: string;
  };
  resume?: { info?: { name?: string } };
}): ApplyBatchApplication {
  const job = app.associatedJob ?? {};
  const link = job.link ?? "";
  return {
    applicationId: app._id,
    company: job.company ?? "",
    title: job.title ?? "",
    description: job.description ?? "",
    link,
    originalLink: job.originalLink ?? link,
    profileName: app.resume?.info?.name ?? "",
  };
}

/** Earliest applying, non-bot applications for the apply-batch panel. */
export async function gqlApplyBatchApplications(profileId: string): Promise<ApplyBatchApplication[]> {
  const appsRes = await extensionApollo.query<{
    applications: {
      applications: {
        _id: string;
        associatedJob?: {
          company?: string;
          title?: string;
          description?: string;
          link?: string;
          originalLink?: string;
        };
        resume?: { info?: { name?: string } };
      }[];
    };
  }>({
    query: gql`
      query ApplyBatchApplications($profileId: ID!) {
        applications(
          page: 1
          pageSize: 5
          profileId: $profileId
          status: applying
          bot: false
          sortBy: "createdAt"
          sortOrder: "asc"
        ) {
          applications {
            _id
            associatedJob {
              company
              title
              description
              link
              originalLink
            }
            resume {
              info {
                name
              }
            }
          }
        }
      }
    `,
    variables: { profileId },
    fetchPolicy: "network-only",
  });

  const rows = appsRes.data?.applications?.applications ?? [];
  return rows.map(mapApplyBatchApplication);
}

export type ApplicationCountBotFilter = "all" | "bot" | "human";

export interface ProfileApplicationCounts {
  profileId: string;
  bot?: Record<string, number> | null;
  human?: Record<string, number> | null;
}

/** Per-profile application counts grouped by bot/human channel and status. */
export async function gqlProfileApplicationCounts(
  profileIds: string[],
  options?: { bot?: ApplicationCountBotFilter; statuses?: string[] }
): Promise<ProfileApplicationCounts[]> {
  const ids = profileIds.filter(Boolean);
  if (!ids.length) return [];
  const res = await extensionApollo.query<{
    profileApplicationCounts: ProfileApplicationCounts[];
  }>({
    query: gql`
      query ProfileApplicationCounts(
        $profileIds: [ID!]!
        $bot: ApplicationCountBotFilter
        $statuses: [ApplicationStatus!]
      ) {
        profileApplicationCounts(profileIds: $profileIds, bot: $bot, statuses: $statuses) {
          profileId
          bot
          human
        }
      }
    `,
    variables: {
      profileIds: ids,
      bot: options?.bot ?? "all",
      statuses: options?.statuses?.length ? options.statuses : null,
    },
    fetchPolicy: "network-only",
  });
  return res.data?.profileApplicationCounts ?? [];
}

export interface ApplicationQuestionInput {
  question: string;
  answer?: string | string[] | null;
  type: string;
  required: boolean;
}

export async function gqlUpdateApplication(
  applicationId: string,
  input: { status?: string; questions?: ApplicationQuestionInput[]; coverLetter?: string }
): Promise<void> {
  const res = await extensionApollo.mutate<{ updateApplication: { ok: boolean } }>({
    mutation: gql`
      mutation UpdateApplication($id: ID!, $input: ApplicationInput!) {
        updateApplication(id: $id, input: $input) {
          ok
        }
      }
    `,
    variables: { id: applicationId, input },
  });
  if (!res.data?.updateApplication?.ok) throw new Error("Update failed");
}

export async function gqlMarkApplicationApplied(
  applicationId: string,
  options?: { questions?: ApplicationQuestionInput[]; coverLetter?: string }
): Promise<void> {
  try {
    const input: {
      status: string;
      questions?: ApplicationQuestionInput[];
      coverLetter?: string;
    } = { status: "applied" };
    if (options?.questions?.length) input.questions = options.questions;
    if (options?.coverLetter) input.coverLetter = options.coverLetter;
    await gqlUpdateApplication(applicationId, input);
  } catch (err) {
    throw new Error(gqlErrorMessage(err, "Mark applied failed"));
  }
}

export async function gqlMarkApplicationWithheld(applicationId: string): Promise<void> {
  try {
    await gqlUpdateApplication(applicationId, { status: "withheld" });
  } catch (err) {
    throw new Error(gqlErrorMessage(err, "Mark withheld failed"));
  }
}

export async function gqlDeleteApplication(applicationId: string): Promise<void> {
  try {
    const res = await extensionApollo.mutate<{ deleteApplications: { ok: boolean } }>({
      mutation: gql`
        mutation DeleteApplications($ids: [ID!]!) {
          deleteApplications(ids: $ids) {
            ok
          }
        }
      `,
      variables: { ids: [applicationId] },
    });
    if (!res.data?.deleteApplications?.ok) throw new Error("Delete failed");
  } catch (err) {
    throw new Error(gqlErrorMessage(err, "Delete failed"));
  }
}

export async function gqlAddBannedCompanies(companies: string[]): Promise<string[]> {
  try {
    const res = await extensionApollo.mutate<{ addBannedCompanies: string[] }>({
      mutation: gql`
        mutation AddBannedCompanies($companies: [String!]!) {
          addBannedCompanies(companies: $companies)
        }
      `,
      variables: { companies },
    });
    return res.data?.addBannedCompanies ?? [];
  } catch (err) {
    throw new Error(gqlErrorMessage(err, "Ban company failed"));
  }
}

// ---------------------------------------------------------------------------
// Application Q&A relay (GraphQL subscriptions)
// ---------------------------------------------------------------------------

export interface RelayJobPrompt {
  trackId: string;
  applicationId: string;
  path: string;
  company: string;
  title: string;
  prompt: string;
}

export interface RelaySubscriptionHandlers<T> {
  next: (value: T) => void;
  error?: (err: unknown) => void;
  complete?: () => void;
}

/** Active listening paths the sender can target. */
export async function gqlListeningPaths(): Promise<string[]> {
  const res = await extensionApollo.query<{ listeningPaths: string[] }>({
    query: gql`
      query ListeningPaths {
        listeningPaths
      }
    `,
    fetchPolicy: "network-only",
  });
  return res.data?.listeningPaths ?? [];
}

/** Relay prompt options (id + name) for the listener select. */
export async function gqlRelayPrompts(): Promise<{ id: string; name: string }[]> {
  const res = await extensionApollo.query<{ relayPrompts: { id: string; name: string }[] }>({
    query: gql`
      query RelayPrompts {
        relayPrompts {
          id
          name
        }
      }
    `,
    fetchPolicy: "network-only",
  });
  return res.data?.relayPrompts ?? [];
}

/** Full prompt text for relay listening (from DB prompts collection). */
export async function gqlRelayPromptContent(id: string): Promise<string> {
  const res = await extensionApollo.query<{ relayPromptContent: string }>({
    query: gql`
      query RelayPromptContent($id: ID!) {
        relayPromptContent(id: $id)
      }
    `,
    variables: { id },
    fetchPolicy: "network-only",
  });
  return res.data?.relayPromptContent ?? "";
}

/** Sender: publish questions for an application to a listening path; get a trackId. */
export async function gqlSendApplicationQuestions(args: {
  applicationId: string;
  path: string;
  questions: string;
}): Promise<string> {
  try {
    const res = await extensionApollo.mutate<{
      sendApplicationQuestions: { trackId: string };
    }>({
      mutation: gql`
        mutation SendApplicationQuestions($applicationId: ID!, $path: String!, $questions: String!) {
          sendApplicationQuestions(applicationId: $applicationId, path: $path, questions: $questions) {
            trackId
          }
        }
      `,
      variables: args,
    });
    const trackId = res.data?.sendApplicationQuestions?.trackId;
    if (!trackId) throw new Error("No trackId returned");
    return trackId;
  } catch (err) {
    throw new Error(gqlErrorMessage(err, "Send questions failed"));
  }
}

/** Listener: publish the ChatGPT answer back to the sender waiting on trackId. */
export async function gqlSubmitApplicationAnswer(trackId: string, answer: string): Promise<void> {
  try {
    const res = await extensionApollo.mutate<{ submitApplicationAnswer: { ok: boolean } }>({
      mutation: gql`
        mutation SubmitApplicationAnswer($trackId: ID!, $answer: String!) {
          submitApplicationAnswer(trackId: $trackId, answer: $answer) {
            ok
          }
        }
      `,
      variables: { trackId, answer },
    });
    if (!res.data?.submitApplicationAnswer?.ok) throw new Error("Submit answer failed");
  } catch (err) {
    throw new Error(gqlErrorMessage(err, "Submit answer failed"));
  }
}

/** Listener: stream job prompts published to a path. Returns an unsubscribe fn. */
export function subscribeJobPrompts(
  path: string,
  handlers: RelaySubscriptionHandlers<RelayJobPrompt>
): () => void {
  const abort = new AbortController();
  let closed = false;

  void (async () => {
    const baseUrl = await getBaseUrl();
    const cookie = await getSessionCookie();
    const url = `${baseUrl.replace(/\/$/, "")}/api/graphql`;
    const body = JSON.stringify({
      query: `
        subscription JobPrompts($path: String!) {
          jobPrompts(path: $path) {
            trackId
            applicationId
            path
            company
            title
            prompt
          }
        }
      `,
      variables: { path },
    });

    const res = await fetch(url, {
      method: "POST",
      signal: abort.signal,
      headers: {
        "Content-Type": "application/json",
        Accept: "text/event-stream",
        ...(cookie ? { Cookie: cookie } : {}),
      },
      credentials: "include",
      body,
    });

    if (!res.ok) throw new Error(`Subscription failed: ${res.status} ${res.statusText}`);
    if (!res.body) throw new Error("Subscription response has no body");

    const reader = res.body.getReader();
    const decoder = new TextDecoder();

    const parseChunk = createSseParser(({ event, data }) => {
      if (event !== "next" || !data) return;
      try {
        const parsed = JSON.parse(data) as {
          data?: { jobPrompts?: RelayJobPrompt };
          errors?: { message?: string }[];
        };
        if (parsed.errors?.length) return;
        const job = parsed.data?.jobPrompts;
        if (job) handlers.next(job);
      } catch {
        // ignore malformed SSE payloads
      }
    });

    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        parseChunk(decoder.decode(value, { stream: true }));
      }
      if (!closed) handlers.complete?.();
    } finally {
      reader.releaseLock();
    }
  })().catch((err: unknown) => {
    if (abort.signal.aborted) return;
    handlers.error?.(err);
  });

  return () => {
    closed = true;
    abort.abort();
  };
}

/** Sender: stream the answer for a trackId. Completes after the first answer. */
export function subscribeApplicationAnswer(
  trackId: string,
  handlers: RelaySubscriptionHandlers<string>
): () => void {
  return sseClient.subscribe<{ applicationAnswer: { trackId: string; answer: string } }>(
    {
      query: `
        subscription ApplicationAnswer($trackId: ID!) {
          applicationAnswer(trackId: $trackId) {
            trackId
            answer
          }
        }
      `,
      variables: { trackId },
    },
    {
      next: (result) => {
        const answer = result.data?.applicationAnswer?.answer;
        if (answer != null) handlers.next(answer);
      },
      error: (err) => handlers.error?.(err),
      complete: () => handlers.complete?.(),
    }
  );
}

// ---------------------------------------------------------------------------
// Full bot apply
// ---------------------------------------------------------------------------

export interface BotNextApplication {
  applicationId: string;
  profileId: string;
  templateId?: string;
  jobDetail: {
    company: string;
    title: string;
    link: string;
    originalLink: string;
    description: string;
  };
}

type BotClaimedApplication = {
  _id: string;
  associatedProfile: string;
  templateId?: string | null;
  associatedJob?: {
    company?: string;
    title?: string;
    link?: string;
    originalLink?: string;
    description?: string;
  } | null;
};

function mapBotNextApplication(app: BotClaimedApplication): BotNextApplication {
  const job = app.associatedJob ?? {};
  const link = job.link ?? "";
  return {
    applicationId: app._id,
    profileId: app.associatedProfile,
    templateId: app.templateId ?? undefined,
    jobDetail: {
      company: job.company ?? "",
      title: job.title ?? "",
      link,
      originalLink: job.originalLink ?? link,
      description: job.description ?? "",
    },
  };
}

/** Atomically claims the earliest applying bot application by setting status to processing. */
export async function gqlClaimNextBotApplication(
  profileId?: string
): Promise<BotNextApplication | null> {
  try {
    const res = await extensionApollo.mutate<{
      claimNextBotApplication: BotClaimedApplication | null;
    }>({
      mutation: gql`
        mutation ClaimNextBotApplication($profileId: ID) {
          claimNextBotApplication(profileId: $profileId) {
            _id
            associatedProfile
            templateId
            associatedJob {
              company
              title
              link
              originalLink
              description
            }
          }
        }
      `,
      variables: { profileId: profileId || null },
    });

    const app = res.data?.claimNextBotApplication;
    if (!app) return null;
    return mapBotNextApplication(app);
  } catch (err) {
    throw new Error(gqlErrorMessage(err, "Claim next bot application failed"));
  }
}

/** Returns a claimed bot application to applying if it is still processing. */
export async function gqlReleaseBotApplication(applicationId: string): Promise<void> {
  try {
    const res = await extensionApollo.mutate<{ releaseBotApplication: { ok: boolean } }>({
      mutation: gql`
        mutation ReleaseBotApplication($id: ID!) {
          releaseBotApplication(id: $id) {
            ok
          }
        }
      `,
      variables: { id: applicationId },
    });
    if (!res.data?.releaseBotApplication?.ok) throw new Error("Release failed");
  } catch (err) {
    throw new Error(gqlErrorMessage(err, "Release bot application failed"));
  }
}

export interface BotProfileDetailResult {
  firstName?: string;
  middleName?: string;
  lastName?: string;
  addressLine1?: string;
  city?: string;
  state?: string;
  zipCode?: string;
  county?: string;
  phone?: string;
  email?: string;
  linkedin?: string;
  linkedinT?: string;
  github?: string;
  website?: string;
  references?: {
    name?: string;
    title?: string;
    company?: string;
    email?: string;
    phone?: string;
    type?: string;
    relationship?: string;
    linkedin?: string;
  }[];
}

export interface BotApplicationResumeResult {
  summary?: string;
  experience?: {
    title?: string;
    company?: string;
    location?: string;
    startDate?: string;
    endDate?: string;
    descriptionLines?: string[];
  }[];
  education?: {
    degree?: string;
    major?: string;
    school?: string;
    startDate?: string;
    endDate?: string;
  }[];
}

/** Contact detail for a profile, used to auto-fill identity fields. */
export async function gqlProfileDetail(profileId: string): Promise<BotProfileDetailResult> {
  const res = await extensionApollo.query<{
    profile: { detail?: BotProfileDetailResult | null } | null;
  }>({
    query: gql`
      query BotProfileDetail($id: ID!) {
        profile(id: $id) {
          _id
          detail {
            firstName
            middleName
            lastName
            addressLine1
            city
            state
            zipCode
            county
            phone
            email
            linkedin
            linkedinT
            github
            website
            references {
              name
              title
              company
              email
              phone
              type
              relationship
              linkedin
            }
          }
        }
      }
    `,
    variables: { id: profileId },
    fetchPolicy: "network-only",
  });
  return res.data?.profile?.detail ?? {};
}

/** Tailored resume content from an application record. */
export async function gqlBotApplicationResume(
  applicationId: string
): Promise<BotApplicationResumeResult> {
  const res = await extensionApollo.query<{
    application: { resume?: BotApplicationResumeResult | null } | null;
  }>({
    query: gql`
      query BotApplicationResume($id: ID!) {
        application(id: $id) {
          _id
          resume {
            summary
            experience {
              title
              company
              location
              startDate
              endDate
              descriptionLines
            }
            education {
              degree
              major
              school
              startDate
              endDate
            }
          }
        }
      }
    `,
    variables: { id: applicationId },
    fetchPolicy: "network-only",
  });
  return res.data?.application?.resume ?? {};
}
