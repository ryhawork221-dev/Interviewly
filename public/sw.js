/* Interviewly PWA — minimal worker so the app meets installability (fetch handler). */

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
    fetch(event.request).catch(() => new Response("Offline", { status: 503, statusText: "Offline" }))
  );
});
