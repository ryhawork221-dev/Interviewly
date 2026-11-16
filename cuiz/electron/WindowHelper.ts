
import { app, BrowserWindow, desktopCapturer, screen } from "electron"
import { AppState } from "main"
import path from "node:path"
import { appPageUrl } from "./appProtocol"
import { excludeFromCapture, keepExcludedFromCapture } from "./captureExclusion"
import { isDev } from "./runtime"
import type { StoredSession } from "./sessionStore"

const startUrl = isDev ? "http://127.0.0.1:5180" : appPageUrl

function pageUrl(query: string): string {
  return startUrl.includes("?") ? `${startUrl}&${query}` : `${startUrl}?${query}`
}

export class WindowHelper {
  private mainWindow: BrowserWindow | null = null
  private homeWindow: BrowserWindow | null = null
  private quitting = false
  private isWindowVisible: boolean = false
  private windowPosition: { x: number; y: number } | null = null
  private windowSize: { width: number; height: number } | null = null
  private appState: AppState

  // Initialize with explicit number type and 0 value
  private screenWidth: number = 0
  private screenHeight: number = 0
  private step: number = 60
  private lastNudge: number = 0
  private currentX: number = 0
  private currentY: number = 0
  private captureGuard: ReturnType<typeof setInterval> | null = null
  private pendingSession: { record: StoredSession | null } | null = null
  private avoidStealingFocus = false

  constructor(appState: AppState) {
    this.appState = appState
    app.on("before-quit", () => {
      this.quitting = true
    })
  }

  public setWindowDimensions(width: number, height: number): void {
    if (!this.mainWindow || this.mainWindow.isDestroyed()) return

    const [contentWidth, contentHeight] = this.mainWindow.getContentSize()
    if (width <= contentWidth + 1 && height <= contentHeight + 1) return

    const [currentX, currentY] = this.mainWindow.getPosition()
    const newWidth = Math.max(1, Math.ceil(width))
    const newHeight = Math.max(1, Math.ceil(height))

    this.mainWindow.setContentSize(newWidth, newHeight)

    this.windowPosition = { x: currentX, y: currentY }
    this.windowSize = { width: newWidth, height: newHeight }
    this.currentX = currentX
    this.currentY = currentY
  }

  public createWindow(): void {
    if (this.mainWindow !== null) return

    const primaryDisplay = screen.getPrimaryDisplay()
    const workArea = primaryDisplay.workAreaSize
    this.screenWidth = workArea.width
    this.screenHeight = workArea.height

    
    const windowSettings: Electron.BrowserWindowConstructorOptions = {
      width: 540,
      height: 600,
      minWidth: 540,
      minHeight: 600,
      maxWidth: 1000,
      maxHeight: 1000,
      webPreferences: {
        nodeIntegration: true,
        contextIsolation: true,
        preload: path.join(__dirname, "preload.js")
      },
      show: false, // Start hidden, then show after setup
      alwaysOnTop: true,
      frame: false,
      transparent: true,
      fullscreenable: false,
      hasShadow: false,
      backgroundColor: "#00000000",
      focusable: true,
      resizable: true,
      movable: true,
      x: 100, // Start at a visible position
      y: 100
    }

    this.mainWindow = new BrowserWindow(windowSettings)
    // this.mainWindow.webContents.openDevTools()
    this.mainWindow.setAlwaysOnTop(true, "floating")
    if (process.platform === "win32") {
      const widget = this.mainWindow
      widget.hookWindowMessage(0x0116, () => {
        if (widget.isDestroyed()) return
        widget.setEnabled(false)
        widget.setEnabled(true)
      })
    }
    keepExcludedFromCapture(this.mainWindow)

    const allowMedia = (permission: string) =>
      permission === "media" ||
      permission === "microphone" ||
      permission === "audioCapture" ||
      permission === "display-capture" ||
      permission === "clipboard-read" ||
      permission === "clipboard-sanitized-write"
    this.mainWindow.webContents.session.setDisplayMediaRequestHandler((_request, callback) => {
      const win = this.mainWindow
      if (!win || win.isDestroyed()) {
        callback({})
        return
      }
      const display = screen.getDisplayMatching(win.getBounds())
      desktopCapturer.getSources({ types: ["screen"] }).then((sources) => {
        const source = sources.find((item) => item.display_id === String(display.id)) ?? sources[0]
        if (!source) {
          callback({})
          return
        }
        callback({ video: source, audio: "loopback" })
      }).catch((error) => {
        console.error("Screen capture:", error)
        callback({})
      })
    })
    this.mainWindow.webContents.session.setPermissionRequestHandler((_wc, permission, callback) => {
      callback(allowMedia(permission))
    })
    this.mainWindow.webContents.session.setPermissionCheckHandler((_wc, permission) => allowMedia(permission))

    if (process.platform === "darwin") {
      this.mainWindow.setVisibleOnAllWorkspaces(true, {
        visibleOnFullScreen: true
      })
      this.mainWindow.setHiddenInMissionControl(true)
    }
    if (process.platform === "linux") {
      // Linux-specific optimizations for better compatibility
      if (this.mainWindow.setHasShadow) {
        this.mainWindow.setHasShadow(false)
      }
      // Keep window focusable on Linux for proper interaction
      this.setSessionFocusable(this.mainWindow, true)
    } 
    this.mainWindow.setSkipTaskbar(true)
    excludeFromCapture(this.mainWindow)

    this.mainWindow.webContents.on("before-input-event", (event, input) => {
      if (input.type !== "keyDown" || (!input.control && !input.meta) || input.alt || input.shift) return
      if (input.key === "ArrowLeft") {
        event.preventDefault()
        this.moveWindowLeft()
      } else if (input.key === "ArrowRight") {
        event.preventDefault()
        this.moveWindowRight()
      } else if (input.key === "ArrowUp") {
        event.preventDefault()
        this.moveWindowUp()
      } else if (input.key === "ArrowDown") {
        event.preventDefault()
        this.moveWindowDown()
      }
    })

    this.mainWindow.loadURL(pageUrl("live=1")).catch((err) => {
      console.error("Failed to load URL:", err)
    })

    // Show window after loading URL and center it
    this.mainWindow.once('ready-to-show', () => {
      if (this.mainWindow) {
        // Center the window first
        this.centerWindow()
        this.presentSession(this.mainWindow)
        excludeFromCapture(this.mainWindow)
        console.log("Window is now visible and centered")
      }
    })

    const bounds = this.mainWindow.getBounds()
    this.windowPosition = { x: bounds.x, y: bounds.y }
    this.windowSize = { width: bounds.width, height: bounds.height }
    this.currentX = bounds.x
    this.currentY = bounds.y

    this.setupWindowListeners()
    this.isWindowVisible = true
  }

  private setupWindowListeners(): void {
    if (!this.mainWindow) return

    this.mainWindow.on("move", () => {
      if (this.mainWindow) {
        const bounds = this.mainWindow.getBounds()
        this.windowPosition = { x: bounds.x, y: bounds.y }
        this.currentX = bounds.x
        this.currentY = bounds.y
      }
    })

    this.mainWindow.on("resize", () => {
      if (this.mainWindow) {
        const bounds = this.mainWindow.getBounds()
        this.windowSize = { width: bounds.width, height: bounds.height }
      }
    })

    this.mainWindow.on("focus", () => {
      if (!this.avoidStealingFocus || !this.mainWindow || this.mainWindow.isDestroyed()) return
      this.mainWindow.blur()
    })

    this.mainWindow.on("close", (event) => {
      if (this.quitting) return
      event.preventDefault()
      this.mainWindow?.webContents.send("session-end-requested")
    })

    this.mainWindow.on("closed", () => {
      this.appState.shortcutsHelper.disable()
      if (this.captureGuard) {
        clearInterval(this.captureGuard)
        this.captureGuard = null
      }
      this.mainWindow = null
      this.isWindowVisible = false
      this.windowPosition = null
      this.windowSize = null
    })

    this.captureGuard = setInterval(() => {
      if (!this.isWindowVisible || !this.mainWindow || this.mainWindow.isDestroyed()) return
      excludeFromCapture(this.mainWindow)
      this.mainWindow.setSkipTaskbar(true)
    }, 400)
  }

  public getMainWindow(): BrowserWindow | null {
    return this.mainWindow
  }

  public getHomeWindow(): BrowserWindow | null {
    return this.homeWindow
  }

  public createHomeWindow(): void {
    if (this.homeWindow && !this.homeWindow.isDestroyed()) {
      this.showHome()
      return
    }

    const home = new BrowserWindow({
      width: 800,
      height: 760,
      minWidth: 680,
      minHeight: 560,
      show: false,
      frame: false,
      transparent: false,
      backgroundColor: "#121316",
      autoHideMenuBar: true,
      title: "Cuiz",
      webPreferences: {
        nodeIntegration: true,
        contextIsolation: true,
        preload: path.join(__dirname, "preload.js")
      }
    })
    this.homeWindow = home
    keepExcludedFromCapture(home)
    home.setMenuBarVisibility(false)
    excludeFromCapture(home)
    home.on("close", (event) => {
      if (this.quitting) return
      if (this.mainWindow && !this.mainWindow.isDestroyed() && this.mainWindow.isVisible()) {
        event.preventDefault()
        home.hide()
        return
      }
      this.quitting = true
      app.quit()
    })
    home.on("closed", () => {
      this.homeWindow = null
    })
    const sendMaximized = () => {
      if (home.isDestroyed()) return
      home.webContents.send("window-maximized", home.isMaximized())
    }
    home.on("maximize", sendMaximized)
    home.on("unmaximize", sendMaximized)
    home.once("ready-to-show", () => {
      home.center()
      home.show()
      sendMaximized()
    })
    home.loadURL(pageUrl("window=home")).catch((error) => {
      console.error("Failed to load the main window:", error)
    })
  }

  public startSession(): void {
    this.beginSession(null)
  }

  public resumeSession(record: StoredSession): void {
    this.beginSession(record)
  }

  private beginSession(record: StoredSession | null): void {
    this.hideHome()
    if (!this.mainWindow || this.mainWindow.isDestroyed()) {
      this.pendingSession = { record }
      this.createWindow()
      return
    }
    this.pendingSession = null
    this.showMainWindow()
    this.mainWindow.webContents.send("session-started", record)
  }

  public flushPendingSession(contents: Electron.WebContents): void {
    if (!this.pendingSession) return
    const { record } = this.pendingSession
    this.pendingSession = null
    contents.send("session-started", record)
  }

  public endSession(): void {
    if (this.mainWindow && !this.mainWindow.isDestroyed() && this.mainWindow.isVisible()) {
      this.hideMainWindow()
    }
    this.showHome()
  }

  private hideHome(): void {
    if (!this.homeWindow || this.homeWindow.isDestroyed()) return
    this.homeWindow.hide()
  }

  private showHome(): void {
    if (!this.homeWindow || this.homeWindow.isDestroyed()) {
      this.createHomeWindow()
      return
    }
    if (!this.homeWindow.isVisible()) this.homeWindow.show()
    this.homeWindow.focus()
  }

  public isVisible(): boolean {
    return this.isWindowVisible
  }

  public hideMainWindow(): void {
    if (!this.mainWindow || this.mainWindow.isDestroyed()) {
      console.warn("Main window does not exist or is destroyed.")
      return
    }

    const bounds = this.mainWindow.getBounds()
    this.windowPosition = { x: bounds.x, y: bounds.y }
    this.windowSize = { width: bounds.width, height: bounds.height }
    this.mainWindow.hide()
    this.isWindowVisible = false
  }

  public showMainWindow(): void {
    if (!this.mainWindow || this.mainWindow.isDestroyed()) {
      console.warn("Main window does not exist or is destroyed.")
      return
    }

    if (this.windowPosition && this.windowSize) {
      this.mainWindow.setBounds({
        x: this.windowPosition.x,
        y: this.windowPosition.y,
        width: this.windowSize.width,
        height: this.windowSize.height
      })
    }

    this.mainWindow.showInactive()
    this.mainWindow.setAlwaysOnTop(true, "floating")
    excludeFromCapture(this.mainWindow)

    this.isWindowVisible = true
  }

  public toggleMainWindow(): void {
    if (this.isWindowVisible) {
      this.hideMainWindow()
    } else {
      this.showMainWindow()
    }
  }

  private centerWindow(): void {
    if (!this.mainWindow || this.mainWindow.isDestroyed()) {
      return
    }

    const primaryDisplay = screen.getPrimaryDisplay()
    const workArea = primaryDisplay.workAreaSize
    
    // Get current window size or use defaults
    const windowBounds = this.mainWindow.getBounds()
    const windowWidth = windowBounds.width || 400
    const windowHeight = windowBounds.height || 600
    
    // Calculate center position
    const centerX = Math.floor((workArea.width - windowWidth) / 2)
    const centerY = Math.floor((workArea.height - windowHeight) / 2)
    
    // Set window position
    this.mainWindow.setBounds({
      x: centerX,
      y: centerY,
      width: windowWidth,
      height: windowHeight
    })
    
    // Update internal state
    this.windowPosition = { x: centerX, y: centerY }
    this.windowSize = { width: windowWidth, height: windowHeight }
    this.currentX = centerX
    this.currentY = centerY
  }

  public centerAndShowWindow(): void {
    if (!this.mainWindow || this.mainWindow.isDestroyed()) {
      console.warn("Main window does not exist or is destroyed.")
      return
    }

    this.centerWindow()
    this.mainWindow.setAlwaysOnTop(true, "floating")
    this.presentSession(this.mainWindow)
    excludeFromCapture(this.mainWindow)
    this.isWindowVisible = true
    
    console.log(`Window centered and shown`)
  }

  public moveWindowRight(): void {
    this.nudge(this.step, 0)
  }

  public moveWindowLeft(): void {
    this.nudge(-this.step, 0)
  }

  public moveWindowDown(): void {
    this.nudge(0, this.step)
  }

  public moveWindowUp(): void {
    this.nudge(0, -this.step)
  }

  public moveWindowBy(dx: number, dy: number): void {
    this.nudge(dx, dy)
  }

  public isAvoidingFocus(): boolean {
    return this.avoidStealingFocus
  }

  public setAvoidStealingFocus(on: boolean): boolean {
    this.avoidStealingFocus = on
    const win = this.mainWindow
    if (!win || win.isDestroyed()) return on
    this.setSessionFocusable(win, !on)
    if (on) win.blur()
    excludeFromCapture(win)
    win.setSkipTaskbar(true)
    return on
  }

  private setSessionFocusable(win: BrowserWindow, focusable: boolean): void {
    win.setFocusable(focusable)
    win.setSkipTaskbar(true)
  }

  private presentSession(win: BrowserWindow): void {
    if (this.avoidStealingFocus) {
      this.setSessionFocusable(win, false)
      win.showInactive()
      win.setSkipTaskbar(true)
      return
    }
    this.setSessionFocusable(win, true)
    win.show()
    win.focus()
    win.setSkipTaskbar(true)
  }

  public adjustOpacity(direction: "up" | "down"): void {
    const win = this.mainWindow
    if (!win || win.isDestroyed()) return
    const current = win.getOpacity()
    const delta = direction === "up" ? 0.1 : -0.1
    const next = Math.min(1, Math.max(0.2, Math.round((current + delta) * 10) / 10))
    win.setOpacity(next)
    excludeFromCapture(win)
  }

  private nudge(dx: number, dy: number): void {
    if (!this.mainWindow || this.mainWindow.isDestroyed()) return
    const now = Date.now()
    if (now - this.lastNudge < 30) return
    this.lastNudge = now

    const bounds = this.mainWindow.getBounds()
    const area = screen.getDisplayMatching(bounds).bounds
    const x = Math.round(
      Math.min(Math.max(area.x - bounds.width / 2, bounds.x + dx), area.x + area.width - bounds.width / 2)
    )
    const y = Math.round(
      Math.min(Math.max(area.y - bounds.height / 2, bounds.y + dy), area.y + area.height - bounds.height / 2)
    )
    this.currentX = x
    this.currentY = y
    this.windowPosition = { x, y }
    this.mainWindow.setPosition(x, y)
    excludeFromCapture(this.mainWindow)
  }
}
