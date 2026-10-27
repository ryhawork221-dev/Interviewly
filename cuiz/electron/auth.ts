import { app, BrowserWindow, shell } from "electron"
import fs from "node:fs"
import path from "node:path"
import { AppState } from "./main"
import { mainUrl } from "./env"
import { createInterviewMode, loadSettings, saveSettings, toPublic } from "./settingsStore"

const SCHEME = "cuiz"

export type DesktopUser = {
  id: string
  name: string
  email: string
  avatarUrl: string
}

type StoredAuth = {
  token: string
  user: DesktopUser
}

let lastError: string | null = null
let pendingLink: string | null = null

export type ModeCreateNotice = {
  phase: "creating" | "done" | "error"
  modeId: string | null
  error: string | null
}

let modeNotice: ModeCreateNotice | null = null

function authFile(): string {
  return path.join(app.getPath("userData"), "auth.json")
}

function parseUser(value: unknown): DesktopUser | null {
  if (!value || typeof value !== "object") return null
  const row = value as Record<string, unknown>
  if (typeof row.id !== "string" || !row.id) return null
  if (typeof row.name !== "string" || !row.name) return null
  if (typeof row.email !== "string" || !row.email) return null
  if (typeof row.avatarUrl !== "string") return null
  return { id: row.id, name: row.name, email: row.email, avatarUrl: row.avatarUrl }
}

function readStored(): StoredAuth | null {
  try {
    const parsed = JSON.parse(fs.readFileSync(authFile(), "utf8")) as { token?: unknown; user?: unknown }
    const user = parseUser(parsed.user)
    if (!user || typeof parsed.token !== "string" || !parsed.token) return null
    return { token: parsed.token, user }
  } catch {
    return null
  }
}

function writeStored(auth: StoredAuth): void {
  const file = authFile()
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, JSON.stringify(auth), { encoding: "utf8", mode: 0o600 })
}

function clearStored(): void {
  try {
    fs.unlinkSync(authFile())
  } catch {
    // Already signed out.
  }
}

export function hasStoredAuth(): boolean {
  return readStored() != null
}

function notify(channel: "auth-changed" | "auth-error", payload: DesktopUser | null | string): void {
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) win.webContents.send(channel, payload)
  }
}

export function focusAuthWindow(): void {
  const windows = BrowserWindow.getAllWindows().filter((win) => !win.isDestroyed())
  const home =
    windows.find((win) => {
      try {
        return new URL(win.webContents.getURL()).searchParams.get("window") === "home"
      } catch {
        return false
      }
    }) ?? windows.find((win) => win.getTitle() === "Cuiz")
  if (!home) return
  if (home.isMinimized()) home.restore()
  home.show()
  home.focus()
}

export function registerAuthProtocol(): void {
  if (process.defaultApp && process.argv.length >= 2) {
    app.setAsDefaultProtocolClient(SCHEME, process.execPath, [path.resolve(process.argv[1])])
    return
  }
  app.setAsDefaultProtocolClient(SCHEME)
}

function authCodeFromUrl(url: URL): string | null {
  const code = url.searchParams.get("code")?.trim() ?? ""
  if (!/^[A-Za-z0-9_-]{20,128}$/.test(code)) return null
  return code
}

function applicationIdFromUrl(url: URL): string | null {
  const applicationId = url.searchParams.get("applicationId")?.trim() ?? ""
  if (!/^[a-f0-9]{24}$/i.test(applicationId)) return null
  return applicationId
}

function parseCuizUrl(raw: string): URL | null {
  try {
    const url = new URL(raw)
    if (url.protocol !== `${SCHEME}:`) return null
    return url
  } catch {
    return null
  }
}

function notifyMode(): void {
  if (!modeNotice) return
  for (const win of BrowserWindow.getAllWindows()) {
    if (win.isDestroyed()) continue
    if (modeNotice.phase === "creating") win.webContents.send("mode-create-start")
    else if (modeNotice.phase === "done" && modeNotice.modeId) win.webContents.send("mode-created", modeNotice.modeId)
    else if (modeNotice.phase === "error") win.webContents.send("mode-create-error", modeNotice.error ?? "Could not create the mode.")
  }
}

function failMode(message: string): void {
  modeNotice = { phase: "error", modeId: null, error: message }
  notifyMode()
  focusAuthWindow()
}

async function completeModeLink(url: URL): Promise<void> {
  const applicationId = applicationIdFromUrl(url)
  if (!applicationId) {
    failMode("That Cuiz link is missing the application.")
    return
  }
  const stored = readStored()
  if (!stored) {
    failMode("Sign in to Cuiz first.")
    return
  }
  modeNotice = { phase: "creating", modeId: null, error: null }
  notifyMode()
  focusAuthWindow()

  let response: Response
  try {
    response = await fetch(`${mainUrl()}/api/auth/desktop/mode?applicationId=${encodeURIComponent(applicationId)}`, {
      headers: { Authorization: `Bearer ${stored.token}` }
    })
  } catch (error) {
    console.error("Cuiz mode import failed", error)
    failMode("Could not reach Interviewly to create the mode.")
    return
  }
  if (response.status === 401) {
    clearStored()
    notify("auth-changed", null)
    failMode("Sign in to Cuiz again.")
    return
  }
  if (!response.ok) {
    const failed = (await response.json().catch((): null => null)) as { error?: unknown } | null
    failMode(typeof failed?.error === "string" && failed.error.trim() ? failed.error : "Could not load the interview.")
    return
  }
  const body = (await response.json().catch((): null => null)) as {
    company?: unknown
    profileName?: unknown
    resume?: unknown
    jobDescription?: unknown
  } | null
  if (!body || typeof body.company !== "string" || typeof body.profileName !== "string") {
    failMode("Cuiz did not receive the interview.")
    return
  }
  try {
    const settings = loadSettings()
    const modeId = createInterviewMode(settings, {
      company: body.company,
      profileName: body.profileName,
      resume: typeof body.resume === "string" ? body.resume : "",
      jobDescription: typeof body.jobDescription === "string" ? body.jobDescription : ""
    })
    saveSettings(settings)
    const pub = toPublic(settings)
    for (const win of BrowserWindow.getAllWindows()) {
      if (!win.isDestroyed()) win.webContents.send("settings-changed", pub)
    }
    AppState.getInstance().processingHelper.applySavedSettings()
    modeNotice = { phase: "done", modeId, error: null }
    notifyMode()
    focusAuthWindow()
  } catch (error) {
    console.error("Could not create mode", error)
    failMode("Could not create the mode.")
  }
}

async function completeDeepLink(raw: string): Promise<void> {
  const url = parseCuizUrl(raw)
  if (!url) return
  if (url.hostname === "mode") {
    await completeModeLink(url)
    return
  }
  if (url.hostname !== "auth") return
  const code = authCodeFromUrl(url)
  if (!code) return
  let response: Response
  try {
    response = await fetch(`${mainUrl()}/api/auth/desktop/exchange`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code })
    })
  } catch (error) {
    console.error("Desktop sign-in failed", error)
    lastError = "Could not reach Interviewly to finish signing in."
    notify("auth-error", lastError)
    return
  }
  if (!response.ok) {
    lastError = "That sign-in link expired. Try again from Cuiz."
    notify("auth-error", lastError)
    return
  }
  const body = (await response.json().catch((): null => null)) as { token?: unknown; user?: unknown } | null
  const user = parseUser(body?.user)
  if (!user || typeof body?.token !== "string") {
    lastError = "Sign-in did not return an account."
    notify("auth-error", lastError)
    return
  }
  writeStored({ token: body.token, user })
  lastError = null
  notify("auth-changed", user)
  focusAuthWindow()
}

export function acceptAuthDeepLink(raw: string): void {
  focusAuthWindow()
  if (!app.isReady()) {
    pendingLink = raw
    return
  }
  void completeDeepLink(raw)
}

export function consumeLaunchDeepLink(): void {
  const fromArgv = process.argv.find((item) => item.startsWith(`${SCHEME}://`)) ?? null
  const url = pendingLink || fromArgv
  pendingLink = null
  if (url) void completeDeepLink(url)
}

export async function getAuthStatus(): Promise<{ user: DesktopUser | null; error: string | null }> {
  const stored = readStored()
  if (!stored) return { user: null, error: lastError }
  try {
    const response = await fetch(`${mainUrl()}/api/auth/desktop/me`, {
      headers: { Authorization: `Bearer ${stored.token}` }
    })
    if (response.status === 401) {
      clearStored()
      return { user: null, error: lastError }
    }
    if (!response.ok) return { user: stored.user, error: null }
    const body = (await response.json().catch((): null => null)) as { user?: unknown } | null
    const user = parseUser(body?.user)
    if (!user) return { user: stored.user, error: null }
    writeStored({ token: stored.token, user })
    return { user, error: null }
  } catch {
    return { user: stored.user, error: null }
  }
}

export function getModeCreateNotice(): ModeCreateNotice | null {
  return modeNotice
}

export function signOut(): void {
  clearStored()
  lastError = null
  notify("auth-changed", null)
}

export async function beginSignIn(): Promise<void> {
  lastError = null
  const opened = shell.openExternal(`${mainUrl()}/auth/desktop`)
  if (opened === false) throw new Error("Could not open the browser.")
}
