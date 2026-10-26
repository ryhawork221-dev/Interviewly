import { defineConfig, type Plugin } from "vite"
import react from "@vitejs/plugin-react"
import { cpSync } from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"

const root = path.dirname(fileURLToPath(import.meta.url))

// The caption engine is loaded from these unbundled files in the built app (see src/caption/liveCaptions.ts).
function shipMoonshine(): Plugin {
  return {
    name: "ship-moonshine",
    apply: "build",
    closeBundle() {
      cpSync(
        path.join(root, "node_modules/@moonshine-ai/moonshine-wasm/dist"),
        path.join(root, "dist/moonshine"),
        { recursive: true, filter: (source) => !/\.(d\.ts|map)$/.test(source) }
      )
    }
  }
}

export default defineConfig({
  plugins: [react(), shipMoonshine()],
  // The built app is served from app://cuiz/, so asset URLs stay relative to index.html.
  base: "./",
  build: {
    target: "chrome130",
    rollupOptions: {
      external: ["@moonshine-ai/moonshine-wasm"]
    }
  },
  worker: {
    format: "es"
  },
  optimizeDeps: {
    exclude: ["@moonshine-ai/moonshine-wasm"]
  },
  server: {
    // Bind IPv4 explicitly. On this Windows setup Vite's default "localhost"
    // listens only on ::1, and connections to that address are rejected.
    host: "127.0.0.1",
    port: 5180,
    strictPort: true,
    watch: {
      // Packaging output and installer icons are not part of the page, and their files can be locked while written.
      ignored: ["**/release/**", "**/assets/**"]
    },
    // Moonshine's threaded WASM needs a cross-origin-isolated page.
    headers: {
      "Cross-Origin-Opener-Policy": "same-origin",
      "Cross-Origin-Embedder-Policy": "credentialless"
    }
  }
})
