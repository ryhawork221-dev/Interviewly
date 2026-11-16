import { clipboard, contextBridge, ipcRenderer } from "electron"

// Types for the exposed Electron API
interface ElectronAPI {
  updateContentDimensions: (dimensions: {
    width: number
    height: number
  }) => Promise<void>
  getScreenshots: () => Promise<Array<{ path: string; preview: string }>>
  deleteScreenshot: (
    path: string
  ) => Promise<{ success: boolean; error?: string }>
  onScreenshotTaken: (
    callback: (data: { path: string; preview: string }) => void
  ) => () => void
  onSolutionsReady: (callback: (solutions: string) => void) => () => void
  onResetView: (callback: () => void) => () => void
  onSolutionStart: (callback: () => void) => () => void
  onDebugStart: (callback: () => void) => () => void
  onDebugSuccess: (callback: (data: any) => void) => () => void
  onSolutionError: (callback: (error: string) => void) => () => void
  onProcessingNoScreenshots: (callback: () => void) => () => void
  onProblemExtracted: (callback: (data: any) => void) => () => void
  onSolutionSuccess: (callback: (data: any) => void) => () => void

  onUnauthorized: (callback: () => void) => () => void
  onDebugError: (callback: (error: string) => void) => () => void
  takeScreenshot: () => Promise<void>
  moveWindowLeft: () => Promise<void>
  moveWindowRight: () => Promise<void>
  moveWindowUp: () => Promise<void>
  moveWindowDown: () => Promise<void>
  moveWindowBy: (dx: number, dy: number) => void
  startLocalCaptions: () => Promise<void>
  stopLocalCaptions: () => Promise<void>
  onLocalCaption: (
    callback: (data: { text: string; final: boolean; source: "mic" | "speaker" }) => void
  ) => () => void
  sendSpeakerAudio: (data: Uint8Array) => void
  onLocalCaptionError: (callback: (message: string) => void) => () => void
  setIgnoreMouseEvents: (ignore: boolean) => void
  getUndetectable: () => Promise<boolean>
  setUndetectable: (on: boolean) => Promise<boolean>
  getAvoidFocus: () => Promise<boolean>
  setAvoidFocus: (on: boolean) => Promise<boolean>
  analyzeAudioFromBase64: (data: string, mimeType: string) => Promise<{ text: string; timestamp: number }>
  analyzeAudioFile: (path: string) => Promise<{ text: string; timestamp: number }>
  analyzeImageFile: (path: string) => Promise<void>
  quitApp: () => Promise<void>
  
  // LLM Model Management
  getCurrentLlmConfig: () => Promise<{ provider: "ollama" | "gemini"; model: string; isOllama: boolean }>
  getAvailableOllamaModels: () => Promise<string[]>
  switchToOllama: (model?: string, url?: string) => Promise<{ success: boolean; error?: string }>
  switchToGemini: (apiKey?: string) => Promise<{ success: boolean; error?: string }>
  testLlmConnection: () => Promise<{ success: boolean; error?: string }>
  getSettings: () => Promise<any>
  selectSettings: (patch: { keyId?: string | null; model?: string; modeId?: string }) => Promise<any>
  addApiKey: (input: { provider: "gemini" | "openai"; name: string; key: string }) => Promise<any>
  removeApiKey: (id: string) => Promise<any>
  saveMode: (input: { id?: string; name: string; prompt: string }) => Promise<any>
  deleteMode: (id: string) => Promise<any>
  addModeFile: (modeId: string) => Promise<any>
  removeModeFile: (modeId: string, fileId: string) => Promise<any>
  getModeFile: (modeId: string, fileId: string) => Promise<string>
  startSession: () => Promise<void>
  resumeSession: (id: string) => Promise<void>
  sessionReady: () => Promise<void>
  endSession: () => Promise<void>
  listSessions: () => Promise<any[]>
  getSession: (id: string) => Promise<any>
  saveSession: (draft: any) => Promise<any[]>
  deleteSession: (id: string) => Promise<any[]>
  listCaptureSources: () => Promise<Array<{ id: string; width: number; height: number }>>
  openRecording: (sessionId: string, startedAt: number) => Promise<{ recordingId: string } | null>
  writeRecording: (recordingId: string, chunk: Uint8Array) => Promise<void>
  closeRecording: (recordingId: string, endedAt: number) => Promise<void>
  readRecording: (sessionId: string, recordingId: string) => Promise<Uint8Array | null>
  onSessionsChanged: (callback: (sessions: any[]) => void) => () => void
  onSessionEndRequested: (callback: () => void) => () => void
  windowMinimize: () => Promise<void>
  windowToggleMaximize: () => Promise<void>
  windowClose: () => Promise<void>
  windowIsMaximized: () => Promise<boolean>
  onWindowMaximized: (callback: (maximized: boolean) => void) => () => void
  getUpdateState: () => Promise<{
    currentVersion: string
    latestVersion: string | null
    available: boolean
    downloading: boolean
    downloaded: boolean
    progress: number | null
    error: string | null
  }>
  installUpdate: () => Promise<{
    currentVersion: string
    latestVersion: string | null
    available: boolean
    downloading: boolean
    downloaded: boolean
    progress: number | null
    error: string | null
  }>
  onUpdateState: (
    callback: (state: {
      currentVersion: string
      latestVersion: string | null
      available: boolean
      downloading: boolean
      downloaded: boolean
      progress: number | null
      error: string | null
    }) => void
  ) => () => void
  getAuthStatus: () => Promise<{ user: { id: string; name: string; email: string; avatarUrl: string } | null; error: string | null }>
  signIn: () => Promise<void>
  signOut: () => Promise<void>
  onAuthChanged: (
    callback: (user: { id: string; name: string; email: string; avatarUrl: string } | null) => void
  ) => () => void
  onAuthError: (callback: (message: string) => void) => () => void
  getModeCreateNotice: () => Promise<{ phase: "creating" | "done" | "error"; modeId: string | null; error: string | null } | null>
  onModeCreateStart: (callback: () => void) => () => void
  onModeCreated: (callback: (modeId: string) => void) => () => void
  onModeCreateError: (callback: (message: string) => void) => () => void
  onSettingsChanged: (callback: (settings: any) => void) => () => void
  onSessionStarted: (callback: (session?: any) => void) => () => void
  
  writeClipboard: (text: string) => void
  onGeminiChatChunk: (callback: (chunk: { requestId: number; delta: string }) => void) => () => void
  invoke: (channel: string, ...args: any[]) => Promise<any>
}

export const PROCESSING_EVENTS = {
  //global states
  UNAUTHORIZED: "procesing-unauthorized",
  NO_SCREENSHOTS: "processing-no-screenshots",

  //states for generating the initial solution
  INITIAL_START: "initial-start",
  PROBLEM_EXTRACTED: "problem-extracted",
  SOLUTION_SUCCESS: "solution-success",
  INITIAL_SOLUTION_ERROR: "solution-error",

  //states for processing the debugging
  DEBUG_START: "debug-start",
  DEBUG_SUCCESS: "debug-success",
  DEBUG_ERROR: "debug-error"
} as const

// Expose the Electron API to the renderer process
contextBridge.exposeInMainWorld("electronAPI", {
  updateContentDimensions: (dimensions: { width: number; height: number }) =>
    ipcRenderer.invoke("update-content-dimensions", dimensions),
  takeScreenshot: () => ipcRenderer.invoke("take-screenshot"),
  captureAssistScreen: () => ipcRenderer.invoke("capture-assist-screen"),
  getScreenshots: () => ipcRenderer.invoke("get-screenshots"),
  deleteScreenshot: (path: string) =>
    ipcRenderer.invoke("delete-screenshot", path),

  // Event listeners
  onScreenshotTaken: (
    callback: (data: { path: string; preview: string }) => void
  ) => {
    const subscription = (_: any, data: { path: string; preview: string }) =>
      callback(data)
    ipcRenderer.on("screenshot-taken", subscription)
    return () => {
      ipcRenderer.removeListener("screenshot-taken", subscription)
    }
  },
  onSolutionsReady: (callback: (solutions: string) => void) => {
    const subscription = (_: any, solutions: string) => callback(solutions)
    ipcRenderer.on("solutions-ready", subscription)
    return () => {
      ipcRenderer.removeListener("solutions-ready", subscription)
    }
  },
  onResetView: (callback: () => void) => {
    const subscription = () => callback()
    ipcRenderer.on("reset-view", subscription)
    return () => {
      ipcRenderer.removeListener("reset-view", subscription)
    }
  },
  onScrollResponse: (callback: (direction: "up" | "down") => void) => {
    const subscription = (_: unknown, direction: "up" | "down") => callback(direction)
    ipcRenderer.on("scroll-response", subscription)
    return () => {
      ipcRenderer.removeListener("scroll-response", subscription)
    }
  },
  onRunAssist: (callback: () => void) => {
    const subscription = () => callback()
    ipcRenderer.on("run-assist", subscription)
    return () => {
      ipcRenderer.removeListener("run-assist", subscription)
    }
  },
  onSolutionStart: (callback: () => void) => {
    const subscription = () => callback()
    ipcRenderer.on(PROCESSING_EVENTS.INITIAL_START, subscription)
    return () => {
      ipcRenderer.removeListener(PROCESSING_EVENTS.INITIAL_START, subscription)
    }
  },
  onDebugStart: (callback: () => void) => {
    const subscription = () => callback()
    ipcRenderer.on(PROCESSING_EVENTS.DEBUG_START, subscription)
    return () => {
      ipcRenderer.removeListener(PROCESSING_EVENTS.DEBUG_START, subscription)
    }
  },

  onDebugSuccess: (callback: (data: any) => void) => {
    ipcRenderer.on("debug-success", (_event, data) => callback(data))
    return () => {
      ipcRenderer.removeListener("debug-success", (_event, data) =>
        callback(data)
      )
    }
  },
  onDebugError: (callback: (error: string) => void) => {
    const subscription = (_: any, error: string) => callback(error)
    ipcRenderer.on(PROCESSING_EVENTS.DEBUG_ERROR, subscription)
    return () => {
      ipcRenderer.removeListener(PROCESSING_EVENTS.DEBUG_ERROR, subscription)
    }
  },
  onSolutionError: (callback: (error: string) => void) => {
    const subscription = (_: any, error: string) => callback(error)
    ipcRenderer.on(PROCESSING_EVENTS.INITIAL_SOLUTION_ERROR, subscription)
    return () => {
      ipcRenderer.removeListener(
        PROCESSING_EVENTS.INITIAL_SOLUTION_ERROR,
        subscription
      )
    }
  },
  onProcessingNoScreenshots: (callback: () => void) => {
    const subscription = () => callback()
    ipcRenderer.on(PROCESSING_EVENTS.NO_SCREENSHOTS, subscription)
    return () => {
      ipcRenderer.removeListener(PROCESSING_EVENTS.NO_SCREENSHOTS, subscription)
    }
  },

  onProblemExtracted: (callback: (data: any) => void) => {
    const subscription = (_: any, data: any) => callback(data)
    ipcRenderer.on(PROCESSING_EVENTS.PROBLEM_EXTRACTED, subscription)
    return () => {
      ipcRenderer.removeListener(
        PROCESSING_EVENTS.PROBLEM_EXTRACTED,
        subscription
      )
    }
  },
  onSolutionSuccess: (callback: (data: any) => void) => {
    const subscription = (_: any, data: any) => callback(data)
    ipcRenderer.on(PROCESSING_EVENTS.SOLUTION_SUCCESS, subscription)
    return () => {
      ipcRenderer.removeListener(
        PROCESSING_EVENTS.SOLUTION_SUCCESS,
        subscription
      )
    }
  },
  onUnauthorized: (callback: () => void) => {
    const subscription = () => callback()
    ipcRenderer.on(PROCESSING_EVENTS.UNAUTHORIZED, subscription)
    return () => {
      ipcRenderer.removeListener(PROCESSING_EVENTS.UNAUTHORIZED, subscription)
    }
  },
  moveWindowLeft: () => ipcRenderer.invoke("move-window-left"),
  moveWindowRight: () => ipcRenderer.invoke("move-window-right"),
  moveWindowUp: () => ipcRenderer.invoke("move-window-up"),
  moveWindowDown: () => ipcRenderer.invoke("move-window-down"),
  moveWindowBy: (dx: number, dy: number) => ipcRenderer.send("move-window-by", dx, dy),
  startLocalCaptions: () => ipcRenderer.invoke("start-local-captions"),
  stopLocalCaptions: () => ipcRenderer.invoke("stop-local-captions"),
  onLocalCaption: (
    callback: (data: { text: string; final: boolean; source: "mic" | "speaker" }) => void
  ) => {
    const subscription = (
      _event: unknown,
      data: { text: string; final: boolean; source: "mic" | "speaker" }
    ) => callback(data)
    ipcRenderer.on("local-caption", subscription)
    return () => ipcRenderer.removeListener("local-caption", subscription)
  },
  sendSpeakerAudio: (data: Uint8Array) => ipcRenderer.send("speaker-audio-chunk", data),
  onLocalCaptionError: (callback: (message: string) => void) => {
    const subscription = (_event: unknown, message: string) => callback(message)
    ipcRenderer.on("local-caption-error", subscription)
    return () => ipcRenderer.removeListener("local-caption-error", subscription)
  },
  setIgnoreMouseEvents: (ignore: boolean) => ipcRenderer.send("set-ignore-mouse-events", ignore),
  getUndetectable: () => ipcRenderer.invoke("get-undetectable"),
  setUndetectable: (on: boolean) => ipcRenderer.invoke("set-undetectable", on),
  getAvoidFocus: () => ipcRenderer.invoke("get-avoid-focus"),
  setAvoidFocus: (on: boolean) => ipcRenderer.invoke("set-avoid-focus", on),
  analyzeAudioFromBase64: (data: string, mimeType: string) => ipcRenderer.invoke("analyze-audio-base64", data, mimeType),
  analyzeAudioFile: (path: string) => ipcRenderer.invoke("analyze-audio-file", path),
  analyzeImageFile: (path: string) => ipcRenderer.invoke("analyze-image-file", path),
  quitApp: () => ipcRenderer.invoke("quit-app"),
  
  // LLM Model Management
  getCurrentLlmConfig: () => ipcRenderer.invoke("get-current-llm-config"),
  getAvailableOllamaModels: () => ipcRenderer.invoke("get-available-ollama-models"),
  switchToOllama: (model?: string, url?: string) => ipcRenderer.invoke("switch-to-ollama", model, url),
  switchToGemini: (apiKey?: string) => ipcRenderer.invoke("switch-to-gemini", apiKey),
  testLlmConnection: () => ipcRenderer.invoke("test-llm-connection"),
  getSettings: () => ipcRenderer.invoke("settings-get"),
  selectSettings: (patch: { keyId?: string | null; model?: string; modeId?: string }) =>
    ipcRenderer.invoke("settings-select", patch),
  addApiKey: (input: { provider: "gemini" | "openai"; name: string; key: string }) =>
    ipcRenderer.invoke("settings-add-key", input),
  removeApiKey: (id: string) => ipcRenderer.invoke("settings-remove-key", id),
  saveMode: (input: { id?: string; name: string; prompt: string }) =>
    ipcRenderer.invoke("settings-save-mode", input),
  deleteMode: (id: string) => ipcRenderer.invoke("settings-delete-mode", id),
  addModeFile: (modeId: string) => ipcRenderer.invoke("settings-add-mode-file", modeId),
  removeModeFile: (modeId: string, fileId: string) =>
    ipcRenderer.invoke("settings-remove-mode-file", modeId, fileId),
  getModeFile: (modeId: string, fileId: string) => ipcRenderer.invoke("settings-read-mode-file", modeId, fileId),
  startSession: () => ipcRenderer.invoke("start-session"),
  resumeSession: (id: string) => ipcRenderer.invoke("resume-session", id),
  sessionReady: () => ipcRenderer.invoke("session-ready"),
  endSession: () => ipcRenderer.invoke("end-session"),
  listSessions: () => ipcRenderer.invoke("sessions-list"),
  getSession: (id: string) => ipcRenderer.invoke("sessions-get", id),
  saveSession: (draft: any) => ipcRenderer.invoke("sessions-save", draft),
  deleteSession: (id: string) => ipcRenderer.invoke("sessions-delete", id),
  listCaptureSources: () => ipcRenderer.invoke("capture-sources"),
  openRecording: (sessionId: string, startedAt: number) => ipcRenderer.invoke("recording-open", sessionId, startedAt),
  writeRecording: (recordingId: string, chunk: Uint8Array) => ipcRenderer.invoke("recording-write", recordingId, chunk),
  closeRecording: (recordingId: string, endedAt: number) => ipcRenderer.invoke("recording-close", recordingId, endedAt),
  readRecording: (sessionId: string, recordingId: string) => ipcRenderer.invoke("recording-read", sessionId, recordingId),
  onSessionsChanged: (callback: (sessions: any[]) => void) => {
    const subscription = (_event: unknown, sessions: any[]) => callback(sessions)
    ipcRenderer.on("sessions-changed", subscription)
    return () => ipcRenderer.removeListener("sessions-changed", subscription)
  },
  onSessionEndRequested: (callback: () => void) => {
    const subscription = () => callback()
    ipcRenderer.on("session-end-requested", subscription)
    return () => ipcRenderer.removeListener("session-end-requested", subscription)
  },
  windowMinimize: () => ipcRenderer.invoke("window-minimize"),
  windowToggleMaximize: () => ipcRenderer.invoke("window-toggle-maximize"),
  windowClose: () => ipcRenderer.invoke("window-close"),
  windowIsMaximized: () => ipcRenderer.invoke("window-is-maximized"),
  onWindowMaximized: (callback: (maximized: boolean) => void) => {
    const subscription = (_event: unknown, maximized: boolean) => callback(maximized)
    ipcRenderer.on("window-maximized", subscription)
    return () => ipcRenderer.removeListener("window-maximized", subscription)
  },
  getUpdateState: () => ipcRenderer.invoke("update-state"),
  installUpdate: () => ipcRenderer.invoke("update-install"),
  onUpdateState: (
    callback: (state: {
      currentVersion: string
      latestVersion: string | null
      available: boolean
      downloading: boolean
      downloaded: boolean
      progress: number | null
      error: string | null
    }) => void
  ) => {
    const subscription = (
      _event: unknown,
      state: {
        currentVersion: string
        latestVersion: string | null
        available: boolean
        downloading: boolean
        downloaded: boolean
        progress: number | null
        error: string | null
      }
    ) => callback(state)
    ipcRenderer.on("update-state", subscription)
    return () => ipcRenderer.removeListener("update-state", subscription)
  },
  getAuthStatus: () => ipcRenderer.invoke("auth-status"),
  signIn: () => ipcRenderer.invoke("auth-sign-in"),
  signOut: () => ipcRenderer.invoke("auth-sign-out"),
  onAuthChanged: (
    callback: (user: { id: string; name: string; email: string; avatarUrl: string } | null) => void
  ) => {
    const subscription = (
      _event: unknown,
      user: { id: string; name: string; email: string; avatarUrl: string } | null
    ) => callback(user)
    ipcRenderer.on("auth-changed", subscription)
    return () => ipcRenderer.removeListener("auth-changed", subscription)
  },
  onAuthError: (callback: (message: string) => void) => {
    const subscription = (_event: unknown, message: string) => callback(message)
    ipcRenderer.on("auth-error", subscription)
    return () => ipcRenderer.removeListener("auth-error", subscription)
  },
  getModeCreateNotice: () => ipcRenderer.invoke("mode-create-notice"),
  onModeCreateStart: (callback: () => void) => {
    const subscription = () => callback()
    ipcRenderer.on("mode-create-start", subscription)
    return () => ipcRenderer.removeListener("mode-create-start", subscription)
  },
  onModeCreated: (callback: (modeId: string) => void) => {
    const subscription = (_event: unknown, modeId: string) => callback(modeId)
    ipcRenderer.on("mode-created", subscription)
    return () => ipcRenderer.removeListener("mode-created", subscription)
  },
  onModeCreateError: (callback: (message: string) => void) => {
    const subscription = (_event: unknown, message: string) => callback(message)
    ipcRenderer.on("mode-create-error", subscription)
    return () => ipcRenderer.removeListener("mode-create-error", subscription)
  },
  onSettingsChanged: (callback: (settings: any) => void) => {
    const subscription = (_event: unknown, settings: any) => callback(settings)
    ipcRenderer.on("settings-changed", subscription)
    return () => ipcRenderer.removeListener("settings-changed", subscription)
  },
  onSessionStarted: (callback: (session?: any) => void) => {
    const subscription = (_event: unknown, session?: any) => callback(session ?? null)
    ipcRenderer.on("session-started", subscription)
    return () => ipcRenderer.removeListener("session-started", subscription)
  },
  
  writeClipboard: (text: string) => {
    clipboard.writeText(text)
  },
  onGeminiChatChunk: (callback: (chunk: { requestId: number; delta: string }) => void) => {
    const subscription = (_event: unknown, chunk: { requestId: number; delta: string }) => callback(chunk)
    ipcRenderer.on("gemini-chat-chunk", subscription)
    return () => ipcRenderer.removeListener("gemini-chat-chunk", subscription)
  },
  invoke: (channel: string, ...args: any[]) => ipcRenderer.invoke(channel, ...args)
} as ElectronAPI)
