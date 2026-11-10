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

const undetectableById = new Map<number, boolean>()

function applyContentProtection(win: BrowserWindow, on: boolean): void {
  win.setContentProtection(on)
  // Enabling needs a second call. Windows clears the capture block when the
  // window style changes, and that style change happens inside the first call.
  if (on) win.setContentProtection(true)
}

export function isUndetectable(win: BrowserWindow | null): boolean {
  if (!win || win.isDestroyed()) return true
  return undetectableById.get(win.id) !== false
}

export function setUndetectable(win: BrowserWindow | null, on: boolean): boolean {
  if (!win || win.isDestroyed()) return true
  undetectableById.set(win.id, on)
  excludeFromCapture(win)
  return on
}

export function excludeFromCapture(win: BrowserWindow | null): void {
  if (!win || win.isDestroyed()) return
  applyContentProtection(win, isUndetectable(win))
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
    // This callback runs inside the native message hook. Calling Win32 from
    // here crashes the process, so the capture update is deferred.
    win.hookWindowMessage(message, () => {
      setImmediate(() => {
        if (!win.isDestroyed()) excludeFromCapture(win)
      })
    })
  }
}
