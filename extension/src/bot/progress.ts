// Live bot-apply HUD on the job page. Shadow-DOM overlay snapped to a corner;
// header is draggable. Log lines append (they are not rewritten).

const STORAGE_KEY = "botApply.progress";
const CORNER_KEY = "botApply.progress.corner";
const HOST_ID = "interviewly-bot-progress-host";
const TICK_MS = 250;
const MAX_LOG_ENTRIES = 400;
const MARGIN_PX = 12;
const SNAP_MS = 420;
const COLLAPSE_KEY = "botApply.progress.collapsed";

type OverlayCorner = "top-left" | "top-right" | "bottom-left" | "bottom-right";
const CORNERS: OverlayCorner[] = ["top-left", "top-right", "bottom-left", "bottom-right"];

/** Interviewly icon48.png — inlined so job-page CSP cannot block chrome-extension:// images. */
const LOGO_DATA_URI =
  "data:image/png;base64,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";

const SKIP_CONSOLE =
  /detectScene|scene transition|handleScene|running \S+ scene|workday matches|session jobUrl/i;

export interface ProgressLogEntry {
  id: number;
  at: number;
  action: string;
  scene?: string;
  durationMs?: number;
  kind: "scene" | "action" | "status" | "error";
}

interface ProgressState {
  applicationId: string;
  scenarioId?: string;
  startedAt: number;
  finishedAt?: number;
  scene?: string;
  nextId: number;
  entries: ProgressLogEntry[];
  outcome?: string;
}

let state: ProgressState | null = null;
let host: HTMLElement | null = null;
let shadow: ShadowRoot | null = null;
let ticker: number | null = null;
let observer: MutationObserver | null = null;
let consoleHooked = false;
let paintedThroughId = 0;
let currentCorner: OverlayCorner = "top-right";
let dragBound = false;
let resizeBound = false;
let dragging = false;
let snapTimer: number | null = null;
let collapsed = false;

function now(): number {
  return Date.now();
}

function formatSeconds(ms: number): string {
  return `${Math.max(0, Math.round(ms / 1000))}s`;
}

function readState(): ProgressState | null {
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ProgressState;
    if (!parsed || typeof parsed.applicationId !== "string" || !Array.isArray(parsed.entries)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function persist(): void {
  if (!state) return;
  try {
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    /* ignore quota / private mode */
  }
}

export function clearProgressStorage(): void {
  try {
    window.sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    /* ignore */
  }
}

function isActive(): boolean {
  return state != null && !state.outcome;
}

function closeRunningEntry(at = now()): void {
  if (!state) return;
  const last = state.entries[state.entries.length - 1];
  if (!last || last.durationMs != null) return;
  last.durationMs = Math.max(0, at - last.at);
}

function kindFor(action: string, explicit?: ProgressLogEntry["kind"]): ProgressLogEntry["kind"] {
  if (explicit) return explicit;
  if (/^error\b|^failed\b/i.test(action)) return "error";
  if (/^scene\b/i.test(action)) return "scene";
  if (/^done\b|^started\b|^stop/i.test(action)) return "status";
  return "action";
}

/** Append a log line. Identical consecutive actions keep ticking on the same line. */
export function logProgress(
  action: string,
  opts?: { scene?: string; kind?: ProgressLogEntry["kind"] }
): void {
  const text = action.replace(/\s+/g, " ").trim();
  if (!text || !state) return;

  const last = state.entries[state.entries.length - 1];
  if (last && last.durationMs == null && last.action === text) {
    if (opts?.scene) last.scene = opts.scene;
    persist();
    render({ scroll: false });
    return;
  }

  const at = now();
  closeRunningEntry(at);
  const scene = opts?.scene ?? state.scene;
  state.entries.push({
    id: state.nextId++,
    at,
    action: text,
    scene,
    kind: kindFor(text, opts?.kind),
  });
  if (state.entries.length > MAX_LOG_ENTRIES) {
    state.entries.splice(0, state.entries.length - MAX_LOG_ENTRIES);
  }
  persist();
  render({ scroll: true });
}

export function setProgressScene(scene: string): void {
  if (!state) return;
  if (state.scene === scene) return;
  state.scene = scene;
  persist();
  render({ scroll: false });
}

export function setProgressScenario(scenarioId: string | undefined): void {
  if (!state || !scenarioId) return;
  if (state.scenarioId === scenarioId) return;
  state.scenarioId = scenarioId;
  persist();
  render({ scroll: false });
}

export function resetProgress(): void {
  state = null;
  clearProgressStorage();
  stopTicker();
  removeOverlay();
}

export function beginProgress(opts: {
  applicationId: string;
  scenarioId?: string;
  reset?: boolean;
}): void {
  if (opts.reset) {
    state = null;
    clearProgressStorage();
  }

  const existing = state ?? readState();
  if (existing && existing.applicationId === opts.applicationId && !opts.reset) {
    state = existing;
    if (opts.scenarioId) state.scenarioId = opts.scenarioId;
  } else {
    state = {
      applicationId: opts.applicationId,
      scenarioId: opts.scenarioId,
      startedAt: now(),
      nextId: 1,
      entries: [],
    };
  }
  const resumed = state.entries.length > 0;

  persist();
  installConsoleHook();
  ensureOverlay();
  startTicker();
  logProgress(resumed ? "resumed after navigation" : "started", { kind: "status" });
}

export function finishProgress(reason: string, error?: string): void {
  if (!state) return;
  const label = error
    ? `done: ${reason} — ${error}`
    : `done: ${reason}`;
  logProgress(label, { kind: reason === "error" || reason === "withheld" ? "error" : "status" });
  closeRunningEntry();
  state.outcome = reason;
  state.finishedAt = now();
  persist();
  stopTicker();
  render({ scroll: true });
}

/** Remount the HUD after a navigation if a session is already stored. */
export function restoreProgressOverlay(): void {
  const existing = readState();
  if (!existing) return;
  state = existing;
  installConsoleHook();
  ensureOverlay();
  if (!state.outcome) startTicker();
  render({ scroll: true });
}

function startTicker(): void {
  if (ticker != null) return;
  ticker = window.setInterval(() => {
    if (!state || state.outcome) {
      stopTicker();
      render({ scroll: false });
      return;
    }
    render({ scroll: false });
  }, TICK_MS);
}

function stopTicker(): void {
  if (ticker == null) return;
  window.clearInterval(ticker);
  ticker = null;
}

function formatArg(value: unknown): string {
  if (value == null) return "";
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  if (value instanceof Error) return value.message;
  try {
    const json = JSON.stringify(value);
    if (!json) return "";
    return json.length > 180 ? `${json.slice(0, 177)}…` : json;
  } catch {
    return "";
  }
}

function formatBotConsoleArgs(args: unknown[]): string | null {
  if (args.length === 0) return null;
  const first = args[0];
  if (typeof first !== "string" || !first.startsWith("[bot]")) return null;
  const head = first.replace(/^\[bot\]\s*/, "").trim();
  if (SKIP_CONSOLE.test(head)) return null;
  const rest = args
    .slice(1)
    .map(formatArg)
    .map((s) => s.trim())
    .filter(Boolean);
  const combined = [head, ...rest].join(" ").replace(/\s+/g, " ").trim();
  return combined || null;
}

function installConsoleHook(): void {
  if (consoleHooked) return;
  consoleHooked = true;
  const original = console.log.bind(console);
  console.log = (...args: unknown[]) => {
    original(...args);
    if (!isActive()) return;
    const message = formatBotConsoleArgs(args);
    if (message) logProgress(message);
  };
}

const STYLES = `
:host {
  all: initial;
  display: block;
  position: fixed;
  left: 12px;
  top: 12px;
  width: max-content;
  height: max-content;
  z-index: 2147483647;
  pointer-events: none;
  font-family: ui-sans-serif, system-ui, -apple-system, Segoe UI, sans-serif;
  color-scheme: dark;
}
.panel {
  pointer-events: auto;
  box-sizing: border-box;
  width: 360px;
  max-width: calc(100vw - 24px);
  max-height: min(52vh, 480px);
  display: flex;
  flex-direction: column;
  background: rgba(12, 16, 22, 0.94);
  color: #e8edf4;
  border: 1px solid rgba(255, 255, 255, 0.12);
  border-radius: 10px;
  box-shadow: 0 12px 40px rgba(0, 0, 0, 0.45);
  backdrop-filter: blur(10px);
  overflow: hidden;
}
.panel.collapsed {
  width: 38px;
  min-width: 38px;
  max-width: 38px;
  height: 38px;
  max-height: 38px;
}
.head {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 10px 12px 8px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.08);
  flex-shrink: 0;
  cursor: grab;
  user-select: none;
  touch-action: none;
}
.panel.collapsed .head {
  padding: 8px;
  gap: 0;
  border-bottom: none;
  align-items: center;
  justify-content: center;
}
:host.dragging .head { cursor: grabbing; }
.logo {
  appearance: none;
  box-sizing: border-box;
  width: 22px;
  height: 22px;
  border: 0;
  padding: 0;
  border-radius: 5px;
  flex-shrink: 0;
  margin-top: 1px;
  cursor: pointer;
  background: transparent url("${LOGO_DATA_URI}") center / contain no-repeat;
}
.panel.collapsed .logo { margin-top: 0; }
.logo:hover { box-shadow: 0 0 0 3px rgba(255, 255, 255, 0.12); }
.head-main {
  min-width: 0;
  flex: 1;
}
.panel.collapsed .head-main,
.panel.collapsed .timer,
.panel.collapsed .logs {
  display: none !important;
}
.title-row {
  display: flex;
  align-items: center;
  gap: 8px;
}
.dot {
  width: 7px;
  height: 7px;
  border-radius: 99px;
  background: #3dd6c6;
  box-shadow: 0 0 0 3px rgba(61, 214, 198, 0.18);
  flex-shrink: 0;
}
.dot.done { background: #7ee787; box-shadow: none; }
.dot.error { background: #ff7b72; box-shadow: none; }
.dot.stopped { background: #d2a8ff; box-shadow: none; }
.title {
  font-size: 12px;
  font-weight: 650;
  letter-spacing: 0.01em;
  color: #e8edf4;
}
.meta {
  margin-top: 2px;
  font-size: 11px;
  color: #9aa8b8;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.doing {
  margin-top: 4px;
  font-size: 11px;
  color: #d7e3ef;
  line-height: 1.35;
}
.timer {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  justify-content: flex-start;
  gap: 2px;
  min-width: 3.25em;
  flex-shrink: 0;
  padding-top: 1px;
  line-height: 1.15;
}
.timer-label {
  display: block;
  font-size: 9px;
  font-weight: 500;
  color: #8b9bb0;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  line-height: 1.15;
}
.timer-value {
  display: block;
  font-variant-numeric: tabular-nums;
  font-size: 11px;
  font-weight: 650;
  color: #3dd6c6;
  line-height: 1.15;
}
.logs {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 10.5px;
  line-height: 1.45;
  overflow: auto;
  padding: 6px 0 8px;
  flex: 1;
  scrollbar-width: thin;
  scrollbar-color: rgba(255, 255, 255, 0.28) transparent;
}
.logs::-webkit-scrollbar {
  width: 6px;
  height: 6px;
}
.logs::-webkit-scrollbar-track {
  background: transparent;
}
.logs::-webkit-scrollbar-thumb {
  background: rgba(255, 255, 255, 0.28);
  border-radius: 99px;
}
.logs::-webkit-scrollbar-thumb:hover {
  background: rgba(255, 255, 255, 0.42);
}
.row {
  display: grid;
  grid-template-columns: 42px 1fr 40px;
  gap: 6px;
  padding: 2px 12px;
  align-items: start;
}
.row.running { background: rgba(61, 214, 198, 0.08); }
.row.error .msg { color: #ffb1ab; }
.row.scene .msg { color: #79c0ff; font-weight: 600; }
.row.status .msg { color: #d2a8ff; }
.t0, .dur {
  font-variant-numeric: tabular-nums;
  color: #8b9bb0;
}
.dur { text-align: right; }
.dur.live { color: #3dd6c6; }
.msg {
  color: #d5deea;
  overflow-wrap: anywhere;
}
.empty {
  padding: 10px 12px;
  color: #8b9bb0;
}
`;

function outcomeDotClass(outcome?: string): string {
  if (!outcome) return "";
  if (outcome === "success") return "done";
  if (outcome === "stopped") return "stopped";
  return "error";
}

function currentAction(): string {
  if (!state) return "";
  if (state.outcome) return `finished (${state.outcome})`;
  const last = state.entries[state.entries.length - 1];
  return last?.action ?? "starting…";
}

function totalElapsedMs(at = now()): number {
  if (!state) return 0;
  return Math.max(0, (state.finishedAt ?? at) - state.startedAt);
}

function isCorner(value: string | null): value is OverlayCorner {
  return CORNERS.includes(value as OverlayCorner);
}

function readCorner(): OverlayCorner {
  try {
    const raw = window.sessionStorage.getItem(CORNER_KEY);
    if (isCorner(raw)) return raw;
  } catch {
    /* ignore */
  }
  return "top-right";
}

function saveCorner(corner: OverlayCorner): void {
  currentCorner = corner;
  try {
    window.sessionStorage.setItem(CORNER_KEY, corner);
  } catch {
    /* ignore */
  }
}

function overlaySize(): { width: number; height: number } {
  const panel = shadow?.querySelector(".panel") as HTMLElement | null;
  return {
    width: panel?.offsetWidth || (collapsed ? 38 : 360),
    height: panel?.offsetHeight || (collapsed ? 38 : 120),
  };
}

function viewportSize(): { width: number; height: number } {
  const clientWidth = document.documentElement.clientWidth || window.innerWidth;
  const clientHeight = document.documentElement.clientHeight || window.innerHeight;
  const classicBar = Math.max(0, window.innerWidth - clientWidth);
  const overlayBar =
    classicBar === 0 && document.documentElement.scrollHeight > clientHeight ? 16 : 0;
  return {
    width: clientWidth - overlayBar,
    height: clientHeight,
  };
}

function clampOverlayOrigin(x: number, y: number): { x: number; y: number } {
  const { width, height } = overlaySize();
  const view = viewportSize();
  const maxX = Math.max(MARGIN_PX, view.width - width - MARGIN_PX);
  const maxY = Math.max(MARGIN_PX, view.height - height - MARGIN_PX);
  return {
    x: Math.min(maxX, Math.max(MARGIN_PX, x)),
    y: Math.min(maxY, Math.max(MARGIN_PX, y)),
  };
}

function cornerOrigin(corner: OverlayCorner): { x: number; y: number } {
  const { width, height } = overlaySize();
  const view = viewportSize();
  const maxX = Math.max(MARGIN_PX, view.width - width - MARGIN_PX);
  const maxY = Math.max(MARGIN_PX, view.height - height - MARGIN_PX);
  switch (corner) {
    case "top-left":
      return { x: MARGIN_PX, y: MARGIN_PX };
    case "top-right":
      return { x: maxX, y: MARGIN_PX };
    case "bottom-left":
      return { x: MARGIN_PX, y: maxY };
    case "bottom-right":
      return { x: maxX, y: maxY };
  }
}

function nearestCorner(x: number, y: number): OverlayCorner {
  const { width, height } = overlaySize();
  const cx = x + width / 2;
  const cy = y + height / 2;
  let best: OverlayCorner = "top-right";
  let bestDist = Infinity;
  for (const corner of CORNERS) {
    const origin = cornerOrigin(corner);
    const dx = cx - (origin.x + width / 2);
    const dy = cy - (origin.y + height / 2);
    const dist = dx * dx + dy * dy;
    if (dist < bestDist) {
      bestDist = dist;
      best = corner;
    }
  }
  return best;
}

function setHostXY(x: number, y: number, animate: boolean): void {
  if (!host) return;
  const left = `${Math.round(x)}px`;
  const top = `${Math.round(y)}px`;
  host.style.right = "auto";
  host.style.bottom = "auto";

  if (snapTimer != null) {
    window.clearTimeout(snapTimer);
    snapTimer = null;
  }

  if (!animate) {
    host.style.transition = "none";
    host.style.left = left;
    host.style.top = top;
    return;
  }

  const from = host.getBoundingClientRect();
  host.style.transition = "none";
  host.style.left = `${Math.round(from.left)}px`;
  host.style.top = `${Math.round(from.top)}px`;
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      if (!host) return;
      host.style.transition = `left ${SNAP_MS}ms cubic-bezier(0.22, 1, 0.36, 1), top ${SNAP_MS}ms cubic-bezier(0.22, 1, 0.36, 1)`;
      host.style.left = left;
      host.style.top = top;
      snapTimer = window.setTimeout(() => {
        if (host) host.style.transition = "none";
        snapTimer = null;
      }, SNAP_MS + 40);
    });
  });
}

function applyCorner(corner: OverlayCorner, animate: boolean): void {
  saveCorner(corner);
  const origin = cornerOrigin(corner);
  setHostXY(origin.x, origin.y, animate);
}

function keepCornerInView(): void {
  if (dragging || !host || snapTimer != null) return;
  applyCorner(currentCorner, false);
}

function readCollapsed(): boolean {
  try {
    return window.sessionStorage.getItem(COLLAPSE_KEY) === "1";
  } catch {
    return false;
  }
}

function saveCollapsed(value: boolean): void {
  collapsed = value;
  try {
    window.sessionStorage.setItem(COLLAPSE_KEY, value ? "1" : "0");
  } catch {
    /* ignore */
  }
}

function applyCollapsed(value: boolean, animateCorner: boolean): void {
  saveCollapsed(value);
  const panel = shadow?.querySelector(".panel");
  const logo = shadow?.querySelector(".logo");
  panel?.classList.toggle("collapsed", value);
  if (logo) {
    logo.setAttribute("aria-expanded", String(!value));
    logo.setAttribute("title", value ? "Expand progress" : "Collapse progress");
    logo.setAttribute("aria-label", value ? "Expand progress" : "Collapse progress");
  }
  if (animateCorner) {
    void (panel as HTMLElement | null)?.offsetWidth;
    applyCorner(currentCorner, true);
  }
}

function toggleCollapsed(): void {
  applyCollapsed(!collapsed, true);
}

function bindResize(): void {
  if (resizeBound) return;
  resizeBound = true;
  window.addEventListener("resize", keepCornerInView);
}

function bindDrag(): void {
  if (!shadow || !host || dragBound) return;
  const head = shadow.querySelector(".head");
  if (!head) return;
  dragBound = true;

  let pointerId: number | null = null;
  let startX = 0;
  let startY = 0;
  let originX = 0;
  let originY = 0;
  let moved = false;
  let startedOnLogo = false;

  const endDrag = (event: PointerEvent) => {
    if (pointerId !== event.pointerId) return;
    pointerId = null;
    host?.classList.remove("dragging");
    dragging = false;
    if (!host) return;

    if (!moved && startedOnLogo) {
      toggleCollapsed();
      return;
    }

    const rect = host.getBoundingClientRect();
    applyCorner(nearestCorner(rect.left, rect.top), moved);
  };

  head.addEventListener("pointerdown", (event: Event) => {
    const e = event as PointerEvent;
    if (e.button !== 0 || !host) return;
    const rect = host.getBoundingClientRect();
    pointerId = e.pointerId;
    startX = e.clientX;
    startY = e.clientY;
    originX = rect.left;
    originY = rect.top;
    moved = false;
    startedOnLogo = Boolean((e.target as Element | null)?.closest?.(".logo"));
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    e.preventDefault();
  });

  head.addEventListener("pointermove", (event: Event) => {
    const e = event as PointerEvent;
    if (pointerId !== e.pointerId || !host) return;
    const dx = e.clientX - startX;
    const dy = e.clientY - startY;
    if (!moved && dx * dx + dy * dy < 16) return;
    if (!moved) {
      moved = true;
      dragging = true;
      host.classList.add("dragging");
    }
    const next = clampOverlayOrigin(originX + dx, originY + dy);
    setHostXY(next.x, next.y, false);
  });

  head.addEventListener("pointerup", (event: Event) => endDrag(event as PointerEvent));
  head.addEventListener("pointercancel", (event: Event) => endDrag(event as PointerEvent));
}

function ensureOverlay(): void {
  if (typeof document === "undefined") return;
  if (!document.documentElement) {
    document.addEventListener("DOMContentLoaded", () => ensureOverlay(), { once: true });
    return;
  }

  if (!host) {
    host = document.getElementById(HOST_ID) as HTMLElement | null;
  }
  if (!host) {
    host = document.createElement("div");
    host.id = HOST_ID;
    host.setAttribute("data-interviewly-bot-progress", "1");
    shadow = host.attachShadow({ mode: "open" });
  }
  if (!shadow) {
    shadow = host.shadowRoot ?? host.attachShadow({ mode: "open" });
  }
  if (!document.documentElement.contains(host)) {
    document.documentElement.appendChild(host);
  }
  if (!shadow.querySelector(".panel")) {
    paintedThroughId = 0;
    shadow.innerHTML = `<style>${STYLES}</style>
      <div class="panel" role="log" aria-label="Bot apply progress">
        <div class="head">
          <button type="button" class="logo" aria-expanded="true" title="Collapse progress" aria-label="Collapse progress"></button>
          <div class="head-main">
            <div class="title-row">
              <span class="dot"></span>
              <span class="title">Bot apply</span>
            </div>
            <div class="meta"></div>
            <div class="doing" aria-live="polite"></div>
          </div>
          <div class="timer"><span class="timer-label">total</span><span class="timer-value">0s</span></div>
        </div>
        <div class="logs"></div>
      </div>`;
    currentCorner = readCorner();
    collapsed = readCollapsed();
    applyCollapsed(collapsed, false);
    applyCorner(currentCorner, false);
  }
  bindDrag();
  bindResize();
  watchHost();
}

function watchHost(): void {
  if (observer || typeof document === "undefined") return;
  observer = new MutationObserver(() => {
    if (!state || !host) return;
    if (!document.documentElement.contains(host)) {
      document.documentElement.appendChild(host);
    }
  });
  observer.observe(document.documentElement, { childList: true });
}

function removeOverlay(): void {
  observer?.disconnect();
  observer = null;
  if (snapTimer != null) {
    window.clearTimeout(snapTimer);
    snapTimer = null;
  }
  host?.remove();
  host = null;
  shadow = null;
  paintedThroughId = 0;
  dragBound = false;
  dragging = false;
}

function render(opts: { scroll: boolean }): void {
  if (!state) return;
  ensureOverlay();
  if (!shadow) return;

  const at = now();
  const dot = shadow.querySelector(".dot");
  const meta = shadow.querySelector(".meta");
  const doing = shadow.querySelector(".doing");
  const timerValue = shadow.querySelector(".timer-value") ?? shadow.querySelector(".timer");
  const logs = shadow.querySelector(".logs");
  if (!dot || !meta || !doing || !timerValue || !logs) return;

  dot.className = `dot ${outcomeDotClass(state.outcome)}`.trim();
  const scenario = state.scenarioId || "detecting ATS";
  const scene = state.scene || "…";
  meta.textContent = `${scenario} · ${scene}`;
  doing.textContent = currentAction();
  timerValue.textContent = formatSeconds(totalElapsedMs(at));

  paintLogs(logs, at, opts.scroll);
  if (currentCorner.startsWith("bottom")) keepCornerInView();
}

function paintLogs(logs: Element, at: number, scroll: boolean): void {
  if (!state) return;

  if (state.entries.length === 0) {
    paintedThroughId = 0;
    if (!logs.querySelector(".empty")) {
      const empty = document.createElement("div");
      empty.className = "empty";
      empty.textContent = "Waiting for bot steps…";
      logs.replaceChildren(empty);
    }
    return;
  }

  logs.querySelector(".empty")?.remove();

  const rowCount = logs.querySelectorAll(".row").length;
  if (rowCount === 0 || rowCount > state.entries.length) {
    if (rowCount > 0) logs.replaceChildren();
    paintedThroughId = 0;
  }

  const nearBottom = logs.scrollHeight - logs.scrollTop - logs.clientHeight < 48;
  for (const entry of state.entries) {
    if (entry.id <= paintedThroughId) continue;
    logs.appendChild(renderRow(entry, at));
    paintedThroughId = entry.id;
  }

  const last = state.entries[state.entries.length - 1];
  const lastRow = logs.lastElementChild;
  if (last && lastRow) {
    const running = last.durationMs == null && !state.outcome;
    lastRow.classList.toggle("running", running);
    const dur = lastRow.querySelector(".dur");
    if (dur) {
      dur.className = running ? "dur live" : "dur";
      const duration = last.durationMs ?? (running ? at - last.at : 0);
      dur.textContent = formatSeconds(duration);
    }
  }

  if (scroll || nearBottom) logs.scrollTop = logs.scrollHeight;
}

function renderRow(entry: ProgressLogEntry, at: number): HTMLElement {
  const running = entry.durationMs == null && !state?.outcome;
  const duration = entry.durationMs ?? (running ? at - entry.at : 0);
  const startedOffset = state ? entry.at - state.startedAt : 0;

  const row = document.createElement("div");
  row.className = `row ${entry.kind}${running ? " running" : ""}`;

  const t0 = document.createElement("span");
  t0.className = "t0";
  t0.textContent = formatSeconds(startedOffset);

  const msg = document.createElement("span");
  msg.className = "msg";
  msg.textContent = entry.action;

  const dur = document.createElement("span");
  dur.className = running ? "dur live" : "dur";
  dur.textContent = formatSeconds(duration);

  row.append(t0, msg, dur);
  return row;
}
