import { execFileSync } from "node:child_process"
import fs from "node:fs"
import path from "node:path"
import { app } from "electron"

const HOST_NAME = "Cuiz.exe"

function cscPath(): string | null {
  const roots = [
    process.env.WINDIR,
    "C:\\Windows"
  ].filter((root): root is string => Boolean(root))
  const relatives = [
    "Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe",
    "Microsoft.NET\\Framework\\v4.0.30319\\csc.exe"
  ]
  for (const root of roots) {
    for (const relative of relatives) {
      const file = path.join(root, relative)
      if (fs.existsSync(file)) return file
    }
  }
  return null
}

function hostSource(): string | null {
  const candidates = [
    path.join(__dirname, "../electron/protocolHost.cs"),
    path.join(process.cwd(), "electron/protocolHost.cs")
  ]
  for (const file of candidates) {
    if (fs.existsSync(file)) return file
  }
  return null
}

function hostDir(): string {
  return path.join(app.getPath("userData"), "protocol")
}

/** Dev builds launch through electron.exe, so Windows names the protocol prompt "Electron". */
export function ensureCuizProtocolHost(appArg: string): string | null {
  if (process.platform !== "win32") return null
  const source = hostSource()
  const csc = cscPath()
  if (!source || !csc) return null

  const dir = hostDir()
  fs.mkdirSync(dir, { recursive: true })
  const exe = path.join(dir, HOST_NAME)
  const sourceTime = fs.statSync(source).mtimeMs
  const exeTime = fs.existsSync(exe) ? fs.statSync(exe).mtimeMs : 0
  if (exeTime < sourceTime) {
    execFileSync(csc, ["/nologo", "/target:winexe", `/out:${exe}`, source], { windowsHide: true })
  }

  const lines = [
    `exec=${process.execPath}`,
    `app=${appArg}`,
    `cwd=${process.cwd()}`
  ]
  fs.writeFileSync(path.join(dir, "protocol-host.txt"), `${lines.join("\n")}\n`, "utf8")
  return exe
}
