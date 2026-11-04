import { MongoClient } from "mongodb";

const options = {};

let clientPromise: Promise<MongoClient> | null = null;

declare global {
  // eslint-disable-next-line no-var
  var _mongoClientPromise: Promise<MongoClient> | undefined;
}

function getClientPromise(): Promise<MongoClient> {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    throw new Error('Invalid/Missing environment variable: "MONGODB_URI"');
  }
  if (process.env.NODE_ENV === "development" && global._mongoClientPromise) {
    return global._mongoClientPromise;
  }
  const promise = new MongoClient(uri, options).connect();
  if (process.env.NODE_ENV === "development") {
    global._mongoClientPromise = promise;
  }
  return promise;
}

export async function getDb() {
  if (!clientPromise) {
    clientPromise = getClientPromise();
  }
  const client = await clientPromise;
  return client.db();
}

export const collections = {
  profiles: "profiles",
  prompts: "prompts",
  templates: "templates",
  users: "users",
  applications: "applications",
  interviews: "interviews",
  tasks: "tasks",
  /** One document per user. `days` is an object keyed by yyyy-MM-dd. */
  availabilities: "availabilities",
  /** Singleton-style docs; banned list uses `_id: "global"`. */
  bannedCompaniesGlobal: "banned_companies_global",
  /** Connected Google accounts for Gmail monitoring (keyed by mailbox email). */
  googleAccounts: "google_accounts",
  /** Message ids already classified/labeled by the Gmail AI webhook. */
  gmailProcessedMessages: "gmail_processed_messages",
  /** Incomplete jobs stored from the extension before resume generation completes. */
  pendingJobs: "pending_jobs",
  /** One-time codes that hand a signed-in browser session to the desktop app. */
  desktopLoginCodes: "desktop_login_codes",
  /** Singleton Zadarma API credentials and Slack notification channels. */
  zadarmaSettings: "zadarma_settings",
  /** Slack app installs, one document per workspace. Bot token stays server-side. */
  slackInstallations: "slack_installations",
} as const;
