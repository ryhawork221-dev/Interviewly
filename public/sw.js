/* Interviewly PWA — minimal worker so the app meets installability (fetch handler). */

const OFFLINE_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<title>Something went wrong</title>
<style>
  :root {
    color-scheme: light dark;
    --bg: #ffffff;
    --fg: #171717;
    --muted: #f5f5f5;
    --muted-fg: #737373;
    --btn: #171717;
    --btn-fg: #fafafa;
  }
  @media (prefers-color-scheme: dark) {
    :root {
      --bg: #171717;
      --fg: #fafafa;
      --muted: #262626;
      --muted-fg: #a3a3a3;
      --btn: #ededed;
      --btn-fg: #171717;
    }
  }
  * { box-sizing: border-box; }
  html, body { height: 100%; margin: 0; }
  body {
    background: var(--bg);
    color: var(--fg);
    font-family: Roboto, ui-sans-serif, system-ui, sans-serif;
    -webkit-font-smoothing: antialiased;
  }
  main {
    min-height: 100%;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 16px;
    padding: 24px;
    text-align: center;
  }
  .icon {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 64px;
    height: 64px;
    border-radius: 16px;
    background: var(--muted);
    color: var(--muted-fg);
  }
  h1 {
    margin: 0;
    font-size: 1.125rem;
    font-weight: 500;
    letter-spacing: -0.01em;
  }
  button {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    height: 36px;
    margin-top: 4px;
    padding: 0 14px;
    border: 0;
    border-radius: 8px;
    background: var(--btn);
    color: var(--btn-fg);
    font: inherit;
    font-size: 0.875rem;
    font-weight: 500;
    cursor: pointer;
  }
  button:hover { opacity: 0.88; }
  button:active { transform: translateY(1px); }
  button:focus-visible { outline: 2px solid var(--muted-fg); outline-offset: 2px; }
</style>
</head>
<body>
<main>
  <div class="icon" aria-hidden="true">
    <svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
      <circle cx="12" cy="12" r="10"/>
      <line x1="12" x2="12" y1="8" y2="12"/>
      <line x1="12" x2="12.01" y1="16" y2="16"/>
    </svg>
  </div>
  <h1>Something went wrong</h1>
  <button type="button" onclick="location.reload()">
    <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/>
      <path d="M21 3v5h-5"/>
      <path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/>
      <path d="M8 16H3v5"/>
    </svg>
    Refresh
  </button>
</main>
</body>
</html>`;

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("fetch", (event) => {
  // Don't replay uploads. Aborting them in the page must close the real request,
  // otherwise this worker keeps sending the file after Cancel.
  if (event.request.method !== "GET" && event.request.method !== "HEAD") return;

  event.respondWith(
    fetch(event.request).catch(() => {
      if (event.request.mode !== "navigate") return Response.error();
      return new Response(OFFLINE_HTML, {
        status: 503,
        headers: {
          "Content-Type": "text/html; charset=utf-8",
          "Cache-Control": "no-store",
        },
      });
    })
  );
});
