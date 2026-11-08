import { net, protocol } from "electron"
import path from "node:path"
import { pathToFileURL } from "node:url"

const SCHEME = "app"
const HOST = "cuiz"

export const appPageUrl = `${SCHEME}://${HOST}/index.html`

// The caption engine runs threaded WASM in a module worker. That needs a real origin and
// cross-origin isolation, which file:// pages cannot provide, so the built app is served
// from this scheme with the same headers the Vite dev server sends.
const isolationHeaders: Record<string, string> = {
  "Cross-Origin-Opener-Policy": "same-origin",
  "Cross-Origin-Embedder-Policy": "credentialless",
  "Cross-Origin-Resource-Policy": "same-origin"
}

const contentTypes: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".wasm": "application/wasm",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2"
}

type ProtocolApi = {
  registerSchemesAsPrivileged: (schemes: Array<{ scheme: string; privileges: Record<string, boolean> }>) => void
  handle: (scheme: string, handler: (request: Request) => Promise<Response>) => void
}

type NetApi = { fetch: (url: string) => Promise<Response> }

const mediaScheme = {
  scheme: "media",
  privileges: {
    standard: true,
    secure: true,
    supportFetchAPI: true,
    corsEnabled: true,
    stream: true,
    bypassCSP: true
  }
}

export function registerAppScheme(): void {
  ;(protocol as unknown as ProtocolApi).registerSchemesAsPrivileged([
    {
      scheme: SCHEME,
      privileges: {
        standard: true,
        secure: true,
        supportFetchAPI: true,
        corsEnabled: true,
        stream: true,
        codeCache: true
      }
    },
    mediaScheme
  ])
}

export function registerMediaScheme(): void {
  ;(protocol as unknown as ProtocolApi).registerSchemesAsPrivileged([mediaScheme])
}

function notFound(): Response {
  return new Response("Not found", { status: 404, headers: isolationHeaders })
}

export function serveApp(root: string): void {
  const base = path.resolve(root)
  ;(protocol as unknown as ProtocolApi).handle(SCHEME, async (request) => {
    const url = new URL(request.url)
    if (url.host !== HOST) return notFound()
    const relative = decodeURIComponent(url.pathname).replace(/^\/+/, "") || "index.html"
    const file = path.resolve(base, relative)
    if (file !== base && !file.startsWith(base + path.sep)) return notFound()

    let response: Response
    try {
      response = await (net as unknown as NetApi).fetch(pathToFileURL(file).href)
    } catch {
      return notFound()
    }
    if (!response.ok) return notFound()

    const headers = new Headers(response.headers)
    for (const [name, value] of Object.entries(isolationHeaders)) headers.set(name, value)
    const type = contentTypes[path.extname(file).toLowerCase()]
    if (type) headers.set("Content-Type", type)
    return new Response(response.body, { status: 200, headers })
  })
}
