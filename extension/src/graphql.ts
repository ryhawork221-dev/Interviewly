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
  const res = await extensionApollo.query<{ profiles: { _id: string; name: string }[] }>({
    query: gql`
      query ProfileOptions {
        profiles {
          _id
          name
        }
      }
    `,
    fetchPolicy: "network-only",
  });
  return (res.data?.profiles ?? []).map((p) => ({
    _id: p._id,
    profile: { info: { name: p.name } },
  }));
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
