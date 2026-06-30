import { ApolloClient, HttpLink, InMemoryCache, gql } from "@apollo/client";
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

export interface ExtensionProfile {
  _id: string;
  profile?: { info?: { name?: string } };
}

export interface ExtensionTemplate {
  _id: string;
  name?: string;
}

/** Lightweight auth check — succeeds only for a valid session. */
export async function gqlCheckAuth(): Promise<boolean> {
  try {
    const res = await extensionApollo.query<{ me: { _id: string | null } | null }>({
      query: gql`
        query Me {
          me {
            _id
          }
        }
      `,
      fetchPolicy: "network-only",
    });
    return Boolean(res.data?.me);
  } catch {
    return false;
  }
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
): Promise<{ file: string; duplicateCompany: boolean }> {
  try {
    const res = await extensionApollo.mutate<{
      extensionStoreJob: { file: string; duplicateCompany: boolean };
    }>({
      mutation: gql`
        mutation ExtensionStoreJob($input: ExtensionStoreJobInput!) {
          extensionStoreJob(input: $input) {
            file
            duplicateCompany
          }
        }
      `,
      variables: { input },
    });
    const result = res.data?.extensionStoreJob;
    if (!result?.file) throw new Error("Store failed");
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

export async function gqlExtensionPendingJobJson(): Promise<ExtensionPendingJobJson> {
  const res = await extensionApollo.query<{
    extensionPendingJobJson: ExtensionPendingJobJson;
  }>({
    query: gql`
      query ExtensionPendingJobJson {
        extensionPendingJobJson {
          remaining
          data
          filename
        }
      }
    `,
    fetchPolicy: "network-only",
  });
  return (
    res.data?.extensionPendingJobJson ?? {
      remaining: 0,
      data: null,
      filename: null,
    }
  );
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
  link: string;
  originalLink: string;
  profileId: string;
  profileName: string;
  description: string;
  resume: unknown;
}

function mapApplyBatchApplication(
  app: Record<string, unknown>,
  profileNameById: Map<string, string>
): ApplyBatchApplication {
  const job = (app.associatedJob ?? {}) as Record<string, unknown>;
  const profileId = String(app.associatedProfile ?? "");
  const link = String(job.link ?? "");
  return {
    applicationId: String(app._id ?? ""),
    company: String(job.company ?? ""),
    title: String(job.title ?? ""),
    link,
    originalLink: String(job.originalLink ?? link),
    profileId,
    profileName: profileNameById.get(profileId) ?? "Unknown profile",
    description: String(job.description ?? ""),
    resume: app.resume ?? null,
  };
}

/** Earliest applying, non-bot applications for the apply-batch panel. */
export async function gqlApplyBatchApplications(): Promise<ApplyBatchApplication[]> {
  const [appsRes, profiles] = await Promise.all([
    extensionApollo.query<{
      applications: { applications: Record<string, unknown>[] };
    }>({
      query: gql`
        query ApplyBatchApplications {
          applications(
            page: 1
            pageSize: 5
            status: "applying"
            bot: false
            sortBy: "createdAt"
            sortOrder: "asc"
          ) {
            applications
          }
        }
      `,
      fetchPolicy: "network-only",
    }),
    gqlProfiles(),
  ]);

  const profileNameById = new Map(
    profiles.map((p) => [p._id, p.profile?.info?.name ?? p._id])
  );
  const rows = appsRes.data?.applications?.applications ?? [];
  return rows.map((app) => mapApplyBatchApplication(app, profileNameById));
}

export async function gqlMarkApplicationApplied(applicationId: string): Promise<void> {
  try {
    const res = await extensionApollo.mutate<{ updateApplicationStatus: { ok: boolean } }>({
      mutation: gql`
        mutation MarkApplicationApplied($id: ID!) {
          updateApplicationStatus(id: $id, status: "applied") {
            ok
          }
        }
      `,
      variables: { id: applicationId },
    });
    if (!res.data?.updateApplicationStatus?.ok) throw new Error("Update failed");
  } catch (err) {
    throw new Error(gqlErrorMessage(err, "Mark applied failed"));
  }
}

export async function gqlDeleteApplication(applicationId: string): Promise<void> {
  try {
    const res = await extensionApollo.mutate<{ deleteApplication: { ok: boolean } }>({
      mutation: gql`
        mutation DeleteApplication($id: ID!) {
          deleteApplication(id: $id) {
            ok
          }
        }
      `,
      variables: { id: applicationId },
    });
    if (!res.data?.deleteApplication?.ok) throw new Error("Delete failed");
  } catch (err) {
    throw new Error(gqlErrorMessage(err, "Delete failed"));
  }
}
