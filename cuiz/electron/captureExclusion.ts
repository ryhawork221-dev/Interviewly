import { BrowserWindow } from "electron"

// Windows clears WDA_EXCLUDEFROMCAPTURE when the window style changes.
// Electron's setContentProtection sets the affinity and then adds WS_EX_LAYERED,
// which clears it again. A second call sticks, until the next style or move.
const MOVE_AND_SIZE = [
  0x0003, // WM_MOVE
  0x0005, // WM_SIZE
  0x0018, // WM_SHOWWINDOW
  0x0047, // WM_WINDOWPOSCHANGED
  0x0214, // WM_SIZING
  0x0216, // WM_MOVING
  0x0231, // WM_ENTERSIZEMOVE
  0x0232 // WM_EXITSIZEMOVE
]

export function excludeFromCapture(win: BrowserWindow | null): void {
  if (!win || win.isDestroyed()) return
  win.setContentProtection(true)
  win.setContentProtection(true)
}

export function keepExcludedFromCapture(win: BrowserWindow): void {
  let applying = false
  const apply = () => {
    if (applying || win.isDestroyed()) return
    applying = true
    try {
      excludeFromCapture(win)
    } finally {
      applying = false
    }
  }

  apply()
  win.on("show", apply)
  win.on("move", apply)
  win.on("resize", apply)
  win.on("restore", apply)

  if (process.platform !== "win32") return
  for (const message of MOVE_AND_SIZE) {
    win.hookWindowMessage(message, apply)
  }
}
