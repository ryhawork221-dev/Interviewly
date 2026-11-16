// ipcHandlers.ts

import { ipcMain, app, BrowserWindow, dialog } from "electron"
import fs from "fs"
import path from "path"
import { AppState } from "./main"
import { pushSpeakerAudio, startLocalCaptions, stopLocalCaptions } from "./LocalCaptions"
import { addSession, deleteSession, getSession, listSessions, type SessionDraft } from "./sessionStore"
import { closeRecording, deleteRecordingFiles, listCaptureSources, openRecording, readRecording, writeRecording } from "./recordings"
import { excludeFromCapture, isUndetectable, setUndetectable } from "./captureExclusion"
import { beginSignIn, getAuthStatus, getModeCreateNotice, hasStoredAuth, signOut } from "./auth"
import {
  addKey,
  addModeFile,
  MODE_FILE_EXTENSIONS,
  deleteMode,
  loadSettings,
  removeKey,
  removeModeFile,
  saveMode,
  saveSettings,
  selectSettings,
  readModeFile,
  toPublic,
  type Settings
} from "./settingsStore"
import { getUpdateState, requestInstall } from "./updater"

function commitSettings(appState: AppState, settings: Settings) {
  saveSettings(settings)
  appState.processingHelper.applySavedSettings()
  const pub = toPublic(settings)
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) win.webContents.send("settings-changed", pub)
  }
  return pub
}

export function initializeIpcHandlers(appState: AppState): void {
  ipcMain.handle(
    "update-content-dimensions",
    async (event, { width, height }: { width: number; height: number }) => {
      if (width && height) {
        appState.setWindowDimensions(width, height)
      }
    }
  )

  ipcMain.handle("delete-screenshot", async (event, path: string) => {
    return appState.deleteScreenshot(path)
  })

  ipcMain.handle("take-screenshot", async () => {
    try {
      const screenshotPath = await appState.takeScreenshot()
      const preview = await appState.getImagePreview(screenshotPath)
      return { path: screenshotPath, preview }
    } catch (error) {
      console.error("Error taking screenshot:", error)
      throw error
    }
  })

  ipcMain.handle("get-screenshots", async () => {
    console.log({ view: appState.getView() })
    try {
      let previews = []
      if (appState.getView() === "queue") {
        previews = await Promise.all(
          appState.getScreenshotQueue().map(async (path) => ({
            path,
            preview: await appState.getImagePreview(path)
          }))
        )
      } else {
        previews = await Promise.all(
          appState.getExtraScreenshotQueue().map(async (path) => ({
            path,
            preview: await appState.getImagePreview(path)
          }))
        )
      }
      previews.forEach((preview: any) => console.log(preview.path))
      return previews
    } catch (error) {
      console.error("Error getting screenshots:", error)
      throw error
    }
  })

  ipcMain.handle("toggle-window", async () => {
    appState.toggleMainWindow()
  })

  ipcMain.handle("reset-queues", async () => {
    try {
      appState.clearQueues()
      console.log("Screenshot queues have been cleared.")
      return { success: true }
    } catch (error: any) {
      console.error("Error resetting queues:", error)
      return { success: false, error: error.message }
    }
  })

  // IPC handler for analyzing audio from base64 data
  ipcMain.handle("analyze-audio-base64", async (event, data: string, mimeType: string) => {
    try {
      const result = await appState.processingHelper.processAudioBase64(data, mimeType)
      return result
    } catch (error: any) {
      console.error("Error in analyze-audio-base64 handler:", error)
      throw error
    }
  })

  // IPC handler for analyzing audio from file path
  ipcMain.handle("analyze-audio-file", async (event, path: string) => {
    try {
      const result = await appState.processingHelper.processAudioFile(path)
      return result
    } catch (error: any) {
      console.error("Error in analyze-audio-file handler:", error)
      throw error
    }
  })

  // IPC handler for analyzing image from file path
  ipcMain.handle("analyze-image-file", async (event, path: string) => {
    try {
      const result = await appState.processingHelper.getLLMHelper().analyzeImageFile(path)
      return result
    } catch (error: any) {
      console.error("Error in analyze-image-file handler:", error)
      throw error
    }
  })

  ipcMain.handle("capture-assist-screen", async () => {
    return appState.captureAssistScreen()
  })

  ipcMain.handle("gemini-chat", async (event, message: string, imagePath?: string, requestId?: number) => {
    try {
      let text = ""
      await appState.processingHelper.getLLMHelper().streamChat(message, imagePath, (delta) => {
        if (!delta) return
        text += delta
        if (!event.sender.isDestroyed()) event.sender.send("gemini-chat-chunk", { requestId, delta })
      })
      return { text }
    } catch (error: any) {
      console.error("Error in gemini-chat handler:", error);
      throw error;
    }
  });

  ipcMain.handle("quit-app", () => {
    app.quit()
  })

  ipcMain.handle("settings-get", () => toPublic(loadSettings()))

  ipcMain.handle("settings-select", (_event, patch: { keyId?: string | null; model?: string; modeId?: string }) => {
    const settings = loadSettings()
    selectSettings(settings, patch ?? {})
    return commitSettings(appState, settings)
  })

  ipcMain.handle("settings-add-key", (_event, input: { provider: "gemini" | "openai"; name: string; key: string }) => {
    const settings = loadSettings()
    addKey(settings, input)
    return commitSettings(appState, settings)
  })

  ipcMain.handle("settings-remove-key", (_event, id: string) => {
    const settings = loadSettings()
    removeKey(settings, id)
    return commitSettings(appState, settings)
  })

  ipcMain.handle("settings-save-mode", (_event, input: { id?: string; name: string; prompt: string }) => {
    const settings = loadSettings()
    saveMode(settings, input)
    return commitSettings(appState, settings)
  })

  ipcMain.handle("settings-delete-mode", (_event, id: string) => {
    const settings = loadSettings()
    deleteMode(settings, id)
    return commitSettings(appState, settings)
  })

  ipcMain.handle("settings-add-mode-file", async (_event, modeId: string) => {
    const picked = (await dialog.showOpenDialog({
      title: "Add a text, Markdown, or code file",
      properties: ["openFile", "multiSelections"],
      filters: [{ name: "Text, Markdown, and code", extensions: [...MODE_FILE_EXTENSIONS] }]
    })) as unknown as { canceled: boolean; filePaths: string[] }
    if (picked.canceled || picked.filePaths.length === 0) return toPublic(loadSettings())
    const settings = loadSettings()
    for (const filePath of picked.filePaths) {
      const stat = await fs.promises.stat(filePath)
      if (stat.size > 1_000_000) throw new Error("File is too large.")
      const text = await fs.promises.readFile(filePath, "utf8")
      addModeFile(settings, modeId, path.basename(filePath), text)
    }
    return commitSettings(appState, settings)
  })

  ipcMain.handle("settings-read-mode-file", (_event, modeId: string, fileId: string) => {
    return readModeFile(loadSettings(), modeId, fileId)
  })

  ipcMain.handle("settings-remove-mode-file", (_event, modeId: string, fileId: string) => {
    const settings = loadSettings()
    removeModeFile(settings, modeId, fileId)
    return commitSettings(appState, settings)
  })

  const publishSessions = (sessions: ReturnType<typeof listSessions>) => {
    for (const win of BrowserWindow.getAllWindows()) {
      if (!win.isDestroyed()) win.webContents.send("sessions-changed", sessions)
    }
    return sessions
  }

  ipcMain.handle("sessions-list", () => listSessions())

  ipcMain.handle("sessions-get", (_event, id: string) => getSession(id))

  ipcMain.handle("sessions-save", (_event, draft: SessionDraft) => {
    return publishSessions(addSession(draft))
  })

  ipcMain.handle("sessions-delete", (_event, id: string) => {
    const sessions = publishSessions(deleteSession(id))
    if (typeof id === "string") deleteRecordingFiles(id)
    return sessions
  })

  ipcMain.handle("capture-sources", () => listCaptureSources())

  ipcMain.handle("recording-open", (_event, sessionId: string, startedAt: number) => {
    if (typeof sessionId !== "string" || typeof startedAt !== "number") return null
    return openRecording(sessionId, startedAt)
  })

  ipcMain.handle("recording-write", async (_event, recordingId: string, chunk: Uint8Array) => {
    if (typeof recordingId !== "string" || !chunk) return
    await writeRecording(recordingId, Buffer.from(chunk))
  })

  ipcMain.handle("recording-close", async (_event, recordingId: string, endedAt: number) => {
    if (typeof recordingId !== "string") return
    await closeRecording(recordingId, typeof endedAt === "number" ? endedAt : Date.now())
  })

  ipcMain.handle("recording-read", (_event, sessionId: string, recordingId: string) => {
    if (typeof sessionId !== "string" || typeof recordingId !== "string") return null
    return readRecording(sessionId, recordingId)
  })

  ipcMain.handle("auth-status", () => getAuthStatus())

  ipcMain.handle("auth-sign-in", () => beginSignIn())

  ipcMain.handle("auth-sign-out", () => signOut())

  ipcMain.handle("mode-create-notice", () => getModeCreateNotice())

  ipcMain.handle("start-session", () => {
    if (!hasStoredAuth()) return
    appState.startSession()
  })

  ipcMain.handle("resume-session", (_event, id: string) => {
    if (!hasStoredAuth()) return
    const record = typeof id === "string" ? getSession(id) : null
    if (record) appState.resumeSession(record)
  })

  ipcMain.handle("session-ready", (event) => {
    appState.flushPendingSession(event.sender)
  })

  ipcMain.handle("end-session", () => {
    appState.endSession()
  })

  ipcMain.handle("start-local-captions", (event) => {
    const window = BrowserWindow.fromWebContents(event.sender)
    if (window) startLocalCaptions(window)
  })

  ipcMain.handle("stop-local-captions", () => {
    stopLocalCaptions()
  })

  ipcMain.on("speaker-audio-chunk", (_event, data: Buffer | Uint8Array) => {
    pushSpeakerAudio(Buffer.isBuffer(data) ? data : Buffer.from(data))
  })

  // Window movement handlers
  ipcMain.handle("move-window-left", async () => {
    appState.moveWindowLeft()
  })

  ipcMain.handle("move-window-right", async () => {
    appState.moveWindowRight()
  })

  ipcMain.handle("move-window-up", async () => {
    appState.moveWindowUp()
  })

  ipcMain.handle("move-window-down", async () => {
    appState.moveWindowDown()
  })

  ipcMain.on("move-window-by", (_event, dx: number, dy: number) => {
    if (typeof dx !== "number" || typeof dy !== "number") return
    appState.moveWindowBy(dx, dy)
  })

  ipcMain.handle("center-and-show-window", async () => {
    appState.centerAndShowWindow()
  })

  // LLM Model Management Handlers
  ipcMain.handle("get-current-llm-config", async () => {
    try {
      const llmHelper = appState.processingHelper.getLLMHelper();
      return {
        provider: llmHelper.getCurrentProvider(),
        model: llmHelper.getCurrentModel(),
        isOllama: llmHelper.isUsingOllama()
      };
    } catch (error: any) {
      console.error("Error getting current LLM config:", error);
      throw error;
    }
  });

  ipcMain.handle("get-available-ollama-models", async () => {
    try {
      const llmHelper = appState.processingHelper.getLLMHelper();
      const models = await llmHelper.getOllamaModels();
      return models;
    } catch (error: any) {
      console.error("Error getting Ollama models:", error);
      throw error;
    }
  });

  ipcMain.handle("switch-to-ollama", async (_, model?: string, url?: string) => {
    try {
      const llmHelper = appState.processingHelper.getLLMHelper();
      await llmHelper.switchToOllama(model, url);
      return { success: true };
    } catch (error: any) {
      console.error("Error switching to Ollama:", error);
      return { success: false, error: error.message };
    }
  });

  ipcMain.handle("switch-to-gemini", async (_, apiKey?: string) => {
    try {
      const llmHelper = appState.processingHelper.getLLMHelper();
      await llmHelper.switchToGemini(apiKey);
      return { success: true };
    } catch (error: any) {
      console.error("Error switching to Gemini:", error);
      return { success: false, error: error.message };
    }
  });

  const senderWindow = (sender: Electron.WebContents) => {
    const win = BrowserWindow.fromWebContents(sender)
    if (!win || win.isDestroyed()) return null
    return win
  }

  ipcMain.handle("window-minimize", (event) => {
    senderWindow(event.sender)?.minimize()
  })

  ipcMain.handle("window-toggle-maximize", (event) => {
    const win = senderWindow(event.sender)
    if (!win) return
    if (win.isMaximized()) win.unmaximize()
    else win.maximize()
  })

  ipcMain.handle("window-close", (event) => {
    senderWindow(event.sender)?.close()
  })

  ipcMain.handle("window-is-maximized", (event) => {
    return senderWindow(event.sender)?.isMaximized() ?? false
  })

  ipcMain.handle("update-state", () => getUpdateState())

  ipcMain.handle("update-install", () => requestInstall())

  ipcMain.handle("get-undetectable", (event) => isUndetectable(BrowserWindow.fromWebContents(event.sender)))

  ipcMain.handle("set-undetectable", (event, on: boolean) => {
    const enabled = setUndetectable(BrowserWindow.fromWebContents(event.sender), on === true)
    if (!enabled) appState.setAvoidStealingFocus(false)
    return enabled
  })

  ipcMain.handle("get-avoid-focus", () => appState.isAvoidingFocus())

  ipcMain.handle("set-avoid-focus", (event, on: boolean) => {
    const win = BrowserWindow.fromWebContents(event.sender)
    if (!isUndetectable(win)) return appState.setAvoidStealingFocus(false)
    return appState.setAvoidStealingFocus(on === true)
  })

  ipcMain.on("set-ignore-mouse-events", (event, ignore: boolean) => {
    const win = BrowserWindow.fromWebContents(event.sender)
    if (!win || win.isDestroyed()) return
    if (ignore) win.setIgnoreMouseEvents(true, { forward: true })
    else win.setIgnoreMouseEvents(false)
    excludeFromCapture(win)
  })

  ipcMain.handle("test-llm-connection", async () => {
    try {
      const llmHelper = appState.processingHelper.getLLMHelper();
      const result = await llmHelper.testConnection();
      return result;
    } catch (error: any) {
      console.error("Error testing LLM connection:", error);
      return { success: false, error: error.message };
    }
  });
}
