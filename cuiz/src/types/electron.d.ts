export interface DesktopUser {
  id: string
  name: string
  email: string
  avatarUrl: string
}

export interface UpdateState {
  currentVersion: string
  latestVersion: string | null
  available: boolean
  downloading: boolean
  downloaded: boolean
  progress: number | null
  error: string | null
}

export interface ElectronAPI {
  updateContentDimensions: (dimensions: {
    width: number
    height: number
  }) => Promise<void>
  getScreenshots: () => Promise<Array<{ path: string; preview: string }>>
  deleteScreenshot: (path: string) => Promise<{ success: boolean; error?: string }>
  onScreenshotTaken: (callback: (data: { path: string; preview: string }) => void) => () => void
  onSolutionsReady: (callback: (solutions: string) => void) => () => void
  onResetView: (callback: () => void) => () => void
  onScrollResponse: (callback: (direction: "up" | "down") => void) => () => void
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
  captureAssistScreen: () => Promise<{ path: string; preview: string }>
  onRunAssist: (callback: () => void) => () => void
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
  quitApp: () => Promise<void>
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
  getUpdateState: () => Promise<UpdateState>
  installUpdate: () => Promise<UpdateState>
  onUpdateState: (callback: (state: UpdateState) => void) => () => void
  getAuthStatus: () => Promise<{ user: DesktopUser | null; error: string | null }>
  signIn: () => Promise<void>
  signOut: () => Promise<void>
  onAuthChanged: (callback: (user: DesktopUser | null) => void) => () => void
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

declare global {
  interface Window {
    electronAPI: ElectronAPI
  }
} 