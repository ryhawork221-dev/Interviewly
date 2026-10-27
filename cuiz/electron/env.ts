import fs from "node:fs"
import path from "node:path"

function loadEnvFile(file: string): void {
  let text: string
  try {
    text = fs.readFileSync(file, "utf8")
  } catch {
    return
  }
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith("#")) continue
    const eq = trimmed.indexOf("=")
    if (eq <= 0) continue
    const key = trimmed.slice(0, eq).trim()
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) continue
    if (process.env[key] !== undefined) continue
    let value = trimmed.slice(eq + 1).trim()
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1)
    }
    process.env[key] = value
  }
}

export function loadCuizEnv(): void {
  const roots = [process.cwd(), path.resolve(__dirname, "..")]
  for (const root of roots) loadEnvFile(path.join(root, ".env"))
}

loadCuizEnv()

/** Site origin from cuiz/.env `MAIN_URL`, used to open sign-in and load the account. */
export function mainUrl(): string {
  const raw = (process.env.MAIN_URL || "https://interviewly.live").trim().replace(/\/+$/, "")
  let parsed: URL
  try {
    parsed = new URL(raw)
  } catch {
    throw new Error("MAIN_URL is not a valid URL")
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new Error("MAIN_URL must be an http(s) URL")
  }
  return raw
}
