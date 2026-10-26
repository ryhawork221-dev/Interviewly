import { globalShortcut, app } from "electron"
import { AppState } from "./main" // Adjust the import path if necessary

export class ShortcutsHelper {
  private appState: AppState
  private active = false
  private registered: string[] = []

  constructor(appState: AppState) {
    this.appState = appState
    app.on("will-quit", () => this.disable())
  }

  // Global hotkeys are claimed only during a live session so other apps keep them otherwise.
  public enable(): void {
    if (this.active) return
    this.active = true
    this.registerAll()
  }

  public disable(): void {
    if (!this.active) return
    this.active = false
    for (const accelerator of this.registered) globalShortcut.unregister(accelerator)
    this.registered = []
  }

  private bind(accelerator: string, callback: () => void): void {
    globalShortcut.register(accelerator, callback)
    if (globalShortcut.isRegistered(accelerator)) this.registered.push(accelerator)
    else console.warn(`Shortcut ${accelerator} is already in use by another app.`)
  }

  private registerAll(): void {
    // Add global shortcut to show/center window
    this.bind("CommandOrControl+Shift+Space", () => {
      console.log("Show/Center window shortcut pressed...")
      this.appState.centerAndShowWindow()
    })

    this.bind("CommandOrControl+H", async () => {
      const mainWindow = this.appState.getMainWindow()
      if (mainWindow) {
        console.log("Taking screenshot...")
        try {
          const screenshotPath = await this.appState.takeScreenshot()
          const preview = await this.appState.getImagePreview(screenshotPath)
          mainWindow.webContents.send("screenshot-taken", {
            path: screenshotPath,
            preview
          })
        } catch (error) {
          console.error("Error capturing screenshot:", error)
        }
      }
    })

    this.bind("CommandOrControl+Enter", () => {
      const mainWindow = this.appState.getMainWindow()
      if (!mainWindow || mainWindow.isDestroyed()) return
      mainWindow.webContents.send("run-assist")
    })

    this.bind("CommandOrControl+R", () => {
      console.log(
        "Command + R pressed. Canceling requests and resetting queues..."
      )

      // Cancel ongoing API requests
      this.appState.processingHelper.cancelOngoingRequests()

      // Clear both screenshot queues
      this.appState.clearQueues()

      console.log("Cleared queues.")

      // Update the view state to 'queue'
      this.appState.setView("queue")

      // Notify renderer process to switch view to 'queue'
      const mainWindow = this.appState.getMainWindow()
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send("reset-view")
      }
    })

    // New shortcuts for moving the window
    this.bind("CommandOrControl+Left", () => {
      console.log("Command/Ctrl + Left pressed. Moving window left.")
      this.appState.moveWindowLeft()
    })

    this.bind("CommandOrControl+Right", () => {
      console.log("Command/Ctrl + Right pressed. Moving window right.")
      this.appState.moveWindowRight()
    })
    this.bind("CommandOrControl+Down", () => {
      console.log("Command/Ctrl + down pressed. Moving window down.")
      this.appState.moveWindowDown()
    })
    this.bind("CommandOrControl+Up", () => {
      console.log("Command/Ctrl + Up pressed. Moving window Up.")
      this.appState.moveWindowUp()
    })

    const scrollResponse = (direction: "up" | "down") => {
      const mainWindow = this.appState.getMainWindow()
      if (!mainWindow || mainWindow.isDestroyed()) return
      mainWindow.webContents.send("scroll-response", direction)
    }
    this.bind("CommandOrControl+Shift+Up", () => scrollResponse("up"))
    this.bind("CommandOrControl+Shift+Down", () => scrollResponse("down"))
    this.bind("CommandOrControl+Shift+PageUp", () => this.appState.adjustOpacity("up"))
    this.bind("CommandOrControl+Shift+PageDown", () => this.appState.adjustOpacity("down"))

    this.bind("CommandOrControl+B", () => {
      this.appState.toggleMainWindow()
      // If window exists and we're showing it, bring it to front
      const mainWindow = this.appState.getMainWindow()
      if (mainWindow && !this.appState.isVisible()) {
        // Force the window to the front on macOS
        if (process.platform === "darwin") {
          mainWindow.setAlwaysOnTop(true, "screen-saver")
          setTimeout(() => {
            if (mainWindow && !mainWindow.isDestroyed()) {
              mainWindow.setAlwaysOnTop(true, "screen-saver")
              mainWindow.moveTop()
            }
          }, 100)
        }
      }
    })
  }
}
