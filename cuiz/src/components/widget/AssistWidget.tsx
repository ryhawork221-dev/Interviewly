import React, { useEffect, useLayoutEffect, useRef, useState } from "react"
import {
  AppWindow,
  AudioLines,
  ArrowDown,
  ArrowUp,
  Camera,
  Captions,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Check,
  Copy,
  Diamond,
  Eye,
  EyeOff,
  Keyboard,
  Layers,
  LocateFixed,
  Moon,
  Sun,
  MessageSquare,
  Pencil,
  Pointer,
  PointerOff,
  RefreshCw,
  Sparkles,
  Square,
  type LucideIcon
} from "lucide-react"
import { Button } from "../ui/button"
import { Input } from "../ui/input"
import { startDesktopCaptions } from "../../caption/liveCaptions"
import { useAppSettings } from "../../settings/useAppSettings"
import { readBrowserResume, resumeExchanges, saveSession, type SessionResume } from "../../sessions/sessionLog"
import { startSessionRecording, stopSessionRecording } from "../../sessions/sessionRecording"
import ModesPage from "./ModesPage"
import logoUrl from "../../../assets/icons/png/64x64x.png"
import logoHoverUrl from "../../../assets/icons/png/64x64.png"

type CaptionLine = { id: number; text: string }

interface SpeechResultEvent {
  resultIndex: number
  results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }>
}

interface BrowserSpeechRecognition extends EventTarget {
  continuous: boolean
  interimResults: boolean
  lang: string
  onresult: ((event: SpeechResultEvent) => void) | null
  onerror: ((event: { error: string }) => void) | null
  onend: (() => void) | null
  start: () => void
  stop: () => void
}

type WidgetMessage = { role: "user" | "gemini"; text: string; streaming?: boolean; latencyMs?: number; live?: boolean }

function FadeWords({ text, animate }: { text: string; animate: boolean }) {
  if (!animate) return <>{text}</>
  const parts = text.split(/(\s+)/)
  return (
    <>
      {parts.map((part, index) =>
        /\S/.test(part) ? (
          <span key={index} className="word-in">
            {part}
          </span>
        ) : (
          <span key={index}>{part}</span>
        )
      )}
    </>
  )
}

interface AssistWidgetProps {
  messages: WidgetMessage[]
  loading: boolean
  modelName: string
  screenshotPreview?: string
  onSend: (text: string, imagePath?: string) => void
  onModelChange: (provider: "ollama" | "gemini", model: string) => void
}

const shortcutMod = /Mac|iPhone|iPad/.test(navigator.platform) ? "Cmd" : "Ctrl"

function writeClipboard(text: string): boolean {
  const bridge = window.electronAPI as { writeClipboard?: (value: string) => void } | undefined
  if (typeof bridge?.writeClipboard === "function") {
    bridge.writeClipboard(text)
    return true
  }
  const area = document.createElement("textarea")
  area.value = text
  area.setAttribute("readonly", "")
  area.style.position = "fixed"
  area.style.top = "0"
  area.style.left = "0"
  area.style.width = "1px"
  area.style.height = "1px"
  area.style.opacity = "0"
  document.body.appendChild(area)
  area.focus()
  area.select()
  let copied = false
  try {
    copied = document.execCommand("copy")
  } catch {
    copied = false
  }
  area.remove()
  return copied
}

function CopyStateIcon({ copied }: { copied: boolean }) {
  return (
    <span className="copy-swap-slot">
      <Copy data-on={copied ? "false" : "true"} className="copy-swap h-3.5 w-3.5" />
      <Check data-on={copied ? "true" : "false"} className="copy-swap h-3.5 w-3.5" />
    </span>
  )
}

const SHORTCUT_GROUPS: { title: string; items: { icon: LucideIcon; label: string; keys: string[] }[] }[] = [
  {
    title: "General",
    items: [
      { icon: AppWindow, label: "Toggle visibility", keys: [shortcutMod, "B"] },
      { icon: MessageSquare, label: "Ask about your screen", keys: [shortcutMod, "Enter"] },
      { icon: Diamond, label: "Clear the current conversation", keys: [shortcutMod, "R"] },
      { icon: Camera, label: "Take a screenshot", keys: [shortcutMod, "H"] },
      { icon: LocateFixed, label: "Show and center the window", keys: [shortcutMod, "Shift", "Space"] }
    ]
  },
  {
    title: "Window",
    items: [
      { icon: ChevronUp, label: "Move the window up", keys: [shortcutMod, "↑"] },
      { icon: ChevronDown, label: "Move the window down", keys: [shortcutMod, "↓"] },
      { icon: ChevronLeft, label: "Move the window left", keys: [shortcutMod, "←"] },
      { icon: ChevronRight, label: "Move the window right", keys: [shortcutMod, "→"] }
    ]
  },
  {
    title: "Scroll",
    items: [
      { icon: ArrowUp, label: "Scroll the response up", keys: [shortcutMod, "Shift", "↑"] },
      { icon: ArrowDown, label: "Scroll the response down", keys: [shortcutMod, "Shift", "↓"] }
    ]
  },
  {
    title: "Opacity",
    items: [
      { icon: Sun, label: "Increase opacity", keys: [shortcutMod, "Shift", "PgUp"] },
      { icon: Moon, label: "Decrease opacity", keys: [shortcutMod, "Shift", "PgDn"] }
    ]
  }
]

function Keycap({ children }: { children: string }) {
  return (
    <kbd className="inline-flex h-6 min-w-6 items-center justify-center rounded-md bg-[#2c2d33] px-1.5 text-[11px] text-white/80">
      {children}
    </kbd>
  )
}

const ACTIONS = [
  { id: "assist", label: "Assist", icon: Sparkles },
  { id: "say", label: "What should I say?", icon: Pencil },
  { id: "follow", label: "Follow-up questions", icon: MessageSquare },
  { id: "recap", label: "Recap", icon: RefreshCw }
] as const

function getRecognition(): BrowserSpeechRecognition | null {
  const w = window as Window & {
    SpeechRecognition?: new () => BrowserSpeechRecognition
    webkitSpeechRecognition?: new () => BrowserSpeechRecognition
  }
  const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition
  if (!Ctor) return null
  const recognition = new Ctor()
  recognition.continuous = true
  recognition.interimResults = true
  recognition.lang = "en-US"
  return recognition
}

function formatElapsed(totalSeconds: number) {
  const hours = Math.floor(totalSeconds / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  const seconds = totalSeconds % 60
  return [hours, minutes, seconds].map((part) => String(part).padStart(2, "0")).join(":")
}

function LogoMark({ disabled }: { disabled?: boolean }) {
  return (
    <button
      type="submit"
      aria-label="Send"
      disabled={disabled}
      className="group shrink-0 border-0 bg-transparent p-0 disabled:opacity-40"
    >
      <img src={logoUrl} alt="" draggable={false} className="h-6 w-6 group-hover:hidden" />
      <img src={logoHoverUrl} alt="" draggable={false} className="hidden h-6 w-6 group-hover:block" />
    </button>
  )
}

const AssistWidget: React.FC<AssistWidgetProps> = ({
  messages,
  loading,
  modelName,
  onSend
}) => {
  const { settings } = useAppSettings()
  const [draft, setDraft] = useState("")
  const [elapsed, setElapsed] = useState(0)
  const [smart, setSmart] = useState(true)
  const [moreOpen, setMoreOpen] = useState(false)
  const [shortcutsOpen, setShortcutsOpen] = useState(false)
  const [captionsOn, setCaptionsOn] = useState(true)
  const [sessionLive, setSessionLive] = useState(() => new URLSearchParams(window.location.search).get("live") === "1")
  const [captions, setCaptions] = useState<CaptionLine[]>([])
  const [interim, setInterim] = useState("")
  const [listening, setListening] = useState(false)
  const [captionError, setCaptionError] = useState("")
  const [captionStatus, setCaptionStatus] = useState("")
  const [copiedId, setCopiedId] = useState<number | null>(null)
  const [undetectable, setUndetectable] = useState(true)
  const [avoidFocus, setAvoidFocus] = useState(false)
  const copiedTimer = useRef(0)
  const [prompts, setPrompts] = useState<{ id: number; label: string; kind: "action" | "text"; screenshot?: string; sentAt?: string }[]>([])
  const [risenIds, setRisenIds] = useState<number[]>([])
  const [shotTip, setShotTip] = useState<{ src: string; top: number; left: number; above: boolean; open: boolean } | null>(null)
  const sessionLiveRef = useRef(true)
  const captionRef = useRef<HTMLDivElement>(null)
  const captionThreadRef = useRef<HTMLDivElement>(null)
  const exchangeRef = useRef<HTMLDivElement>(null)
  const answerSpacerRef = useRef<HTMLDivElement>(null)
  const answerPaneRef = useRef<HTMLDivElement>(null)
  const shotTipTimer = useRef(0)
  const shotTipOpen = useRef(false)
  const pinnedToBottom = useRef(true)
  const captionPinned = useRef(true)
  const captionScrolling = useRef(false)
  const mainScrollTop = useRef(0)
  const restoreMainScroll = useRef(false)
  const holdScroll = useRef(false)
  const holdScrollTimer = useRef(0)
  const seenPromptId = useRef<number | null>(null)
  const [showJump, setShowJump] = useState(false)
  const [showCaptionJump, setShowCaptionJump] = useState(false)
  const [sessionEpoch, setSessionEpoch] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)
  const nextId = useRef(1)
  const sessionEpochRef = useRef(0)
  const sessionStartedAt = useRef(Date.now())
  const resumeId = useRef<string | null>(null)
  const resumeStartedAt = useRef<number | null>(null)
  const resumeBaseSec = useRef(0)
  const resumeModeName = useRef("")
  const endingSession = useRef(false)
  const liveSnapshot = useRef({
    captions: [] as CaptionLine[],
    interim: "",
    prompts: [] as { id: number; label: string; kind: "action" | "text"; screenshot?: string; sentAt?: string }[],
    messages: [] as WidgetMessage[],
    modeName: "General"
  })

  const modeName = settings.modes.find((mode) => mode.id === settings.selectedModeId)?.name || "General"
  liveSnapshot.current = { captions, interim, prompts, messages, modeName }

  useEffect(() => {
    if (!sessionLive) return
    const tick = () => {
      const live = Math.floor((Date.now() - sessionStartedAt.current) / 1000)
      setElapsed(resumeBaseSec.current + Math.max(0, live))
    }
    tick()
    const timer = window.setInterval(tick, 1000)
    return () => window.clearInterval(timer)
  }, [sessionLive, sessionEpoch])

  useEffect(() => {
    sessionLiveRef.current = sessionLive
  }, [sessionLive])

  useEffect(() => {
    if (!sessionLive) {
      setListening(false)
      setInterim("")
      setCaptionStatus("")
      return
    }

    const epoch = sessionEpochRef.current
    const current = () => sessionEpochRef.current === epoch

    if (window.electronAPI) {
      setCaptionStatus("Preparing captions…")
      return startDesktopCaptions({
        onStatus: (text) => {
          if (!current()) return
          setCaptionStatus(text)
          setListening(text === "Listening…")
        },
        onInterim: (text) => {
          if (current()) setInterim(text)
        },
        onCaption: (text) => {
          if (!current()) return
          setInterim("")
          const id = nextId.current++
          setCaptions((lines) => [...lines.slice(-80), { id, text }])
          setCaptionError("")
          setListening(true)
        },
        onError: (message) => {
          if (current()) setCaptionError(message)
        }
      })
    }

    const recognition = getRecognition()
    if (!recognition) {
      setCaptionError("This window cannot start live captions.")
      setListening(false)
      return
    }

    let stopped = false
    recognition.onresult = (event) => {
      if (!current()) return
      let pending = ""
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const piece = event.results[i][0].transcript.trim()
        if (!piece) continue
        if (event.results[i].isFinal) {
          const id = nextId.current++
          setCaptions((lines) => [...lines.slice(-80), { id, text: piece }])
        } else {
          pending = piece
        }
      }
      setInterim(pending)
      setCaptionError("")
    }
    recognition.onerror = (event) => {
      if (event.error === "no-speech" || event.error === "aborted") return
      if (event.error === "not-allowed") {
        setCaptionError("Microphone access is blocked, so live captions are paused.")
        sessionLiveRef.current = false
        setSessionLive(false)
      } else if (event.error === "network") {
        setCaptionError("Live captions could not reach the speech service.")
      } else {
        setCaptionError("Live captions stopped.")
      }
      setListening(false)
    }
    recognition.onend = () => {
      if (stopped || !sessionLiveRef.current) {
        setListening(false)
        return
      }
      try {
        recognition.start()
      } catch {
        setListening(false)
      }
    }

    try {
      recognition.start()
      setListening(true)
      setCaptionError("")
    } catch {
      setCaptionError("Live captions could not start.")
      setListening(false)
    }

    return () => {
      stopped = true
      recognition.onend = null
      try {
        recognition.stop()
      } catch {
        /* already stopped */
      }
    }
  }, [sessionLive, sessionEpoch])

  const syncScrollPin = () => {
    const el = captionRef.current
    if (!el) return
    const distance = el.scrollHeight - el.scrollTop - el.clientHeight
    const atBottom = distance < 28
    pinnedToBottom.current = atBottom
    setShowJump(!atBottom && el.scrollHeight > el.clientHeight + 8)
    if (shotTipOpen.current) {
      shotTipOpen.current = false
      window.clearTimeout(shotTipTimer.current)
      setShotTip(null)
    }
  }

  const fitLastExchange = (scroll: boolean) => {
    const scroller = captionRef.current
    const exchange = exchangeRef.current
    const spacer = answerSpacerRef.current
    if (!scroll && holdScroll.current) return
    if (!scroller || !exchange || !spacer) return
    const previousTop = scroller.scrollTop
    spacer.style.height = "0px"
    const exchangeTop = exchange.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop
    const contentEnd = spacer.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop
    const extra = exchangeTop + scroller.clientHeight - contentEnd
    spacer.style.height = `${Math.max(0, extra)}px`
    if (scroll) {
      restoreMainScroll.current = false
      holdScroll.current = true
      window.clearTimeout(holdScrollTimer.current)
      holdScrollTimer.current = window.setTimeout(() => {
        holdScroll.current = false
      }, 450)
      const top = exchange.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop
      scroller.scrollTo({ top, behavior: "smooth" })
      return
    }
    if (restoreMainScroll.current) {
      scroller.scrollTop = mainScrollTop.current
      restoreMainScroll.current = false
      syncScrollPin()
      return
    }
    if (holdScroll.current) return
    if (scroller.scrollTop !== previousTop) scroller.scrollTop = previousTop
  }

  useLayoutEffect(() => {
    if (captionsOn || shortcutsOpen || moreOpen) return
    const lastId = prompts[prompts.length - 1]?.id ?? null
    const isNewPrompt = lastId !== seenPromptId.current
    seenPromptId.current = lastId
    fitLastExchange(isNewPrompt)
  }, [prompts, captionsOn, shortcutsOpen, moreOpen])

  useLayoutEffect(() => {
    if (captionsOn || shortcutsOpen || moreOpen) return
    fitLastExchange(false)
  }, [messages, loading, prompts, captionsOn, shortcutsOpen, moreOpen])

  useEffect(() => {
    const scroller = captionRef.current
    if (!scroller || captionsOn || shortcutsOpen || moreOpen) return
    const observer = new ResizeObserver(() => fitLastExchange(false))
    observer.observe(scroller)
    return () => observer.disconnect()
  }, [captionsOn, shortcutsOpen, moreOpen, prompts, messages, loading])

  const syncCaptionPin = () => {
    const el = captionThreadRef.current
    if (!el) return
    const distance = el.scrollHeight - el.scrollTop - el.clientHeight
    const atBottom = distance < 12
    if (atBottom) captionPinned.current = true
    else if (!captionScrolling.current) captionPinned.current = false
    setShowCaptionJump(!captionPinned.current && el.scrollHeight > el.clientHeight + 8)
  }

  useEffect(() => {
    if (!captionsOn) return
    captionPinned.current = true
    setShowCaptionJump(false)
    const thread = captionThreadRef.current
    if (thread) thread.scrollTop = thread.scrollHeight
  }, [captionsOn])

  useEffect(() => {
    const thread = captionThreadRef.current
    if (!thread || !captionPinned.current) return
    thread.scrollTop = thread.scrollHeight
  }, [captions, interim])

  useEffect(() => {
    const fresh = prompts.filter((prompt) => !risenIds.includes(prompt.id))
    if (fresh.length === 0) return
    const timer = window.setTimeout(() => {
      setRisenIds((ids) => [...ids, ...fresh.map((prompt) => prompt.id)])
    }, 400)
    return () => window.clearTimeout(timer)
  }, [prompts, risenIds])

  useEffect(() => {
    const scrollResponse = (direction: "up" | "down") => {
      const scroller =
        captionRef.current ?? captionThreadRef.current ?? document.querySelector<HTMLElement>(".widget-scroll")
      if (!scroller) return
      const amount = Math.max(80, Math.round(scroller.clientHeight * 0.6))
      holdScroll.current = true
      window.clearTimeout(holdScrollTimer.current)
      const release = () => {
        holdScroll.current = false
        scroller.removeEventListener("scrollend", release)
      }
      scroller.addEventListener("scrollend", release)
      holdScrollTimer.current = window.setTimeout(release, 700)
      scroller.scrollBy({ top: direction === "up" ? -amount : amount, behavior: "smooth" })
    }

    const api = window.electronAPI as
      | { onScrollResponse?: (callback: (direction: "up" | "down") => void) => () => void }
      | undefined
    if (api?.onScrollResponse) return api.onScrollResponse(scrollResponse)

    const onKey = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || !event.shiftKey) return
      if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) return
      event.preventDefault()
      scrollResponse(event.key === "ArrowUp" ? "up" : "down")
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [])

  const jumpToBottom = () => {
    const el = captionRef.current
    if (!el) return
    pinnedToBottom.current = true
    setShowJump(false)
    fitLastExchange(true)
  }

  const jumpCaptionsToBottom = () => {
    const thread = captionThreadRef.current
    if (!thread) return
    captionPinned.current = true
    captionScrolling.current = true
    setShowCaptionJump(false)
    thread.scrollTo({ top: thread.scrollHeight, behavior: "smooth" })
    const done = () => {
      captionScrolling.current = false
      thread.removeEventListener("scrollend", done)
    }
    thread.addEventListener("scrollend", done)
    window.setTimeout(done, 700)
  }

  const transcript = [...captions.map((line) => line.text), interim].filter(Boolean).join(" ")

  const buildPrompt = (instruction: string) => {
    const context = transcript
      ? `Live caption:\n${transcript}`
      : "Live caption:\n(nothing heard yet)"
    const note = draft.trim() ? `\n\nNote: ${draft.trim()}` : ""
    const pace = smart ? "" : "\n\nKeep it to one or two sentences."
    return `${instruction}\n\n${context}${note}${pace}`
  }

  const captureScreen = async () => {
    const api = window.electronAPI as { captureAssistScreen?: () => Promise<{ path: string; preview: string }> } | undefined
    if (!api?.captureAssistScreen) return null
    try {
      return await api.captureAssistScreen()
    } catch (error) {
      console.error("Could not capture the current display:", error)
      return null
    }
  }

  const runAction = async (id: (typeof ACTIONS)[number]["id"]) => {
    const instruction =
      id === "assist"
        ? "Help me with what is on the screen and what was just said. Be concise and practical."
        : id === "say"
          ? "What should I say next? Give me one short, natural reply."
          : id === "follow"
            ? "Suggest three short follow-up questions I can ask."
            : "Recap the conversation so far in a few bullets."
    const shot = id === "assist" ? await captureScreen() : null
    const prompt = shot
      ? `${buildPrompt(instruction)}\n\nA screenshot of the current display is attached.`
      : buildPrompt(instruction)
    ask(ACTIONS.find((action) => action.id === id)?.label ?? "Assist", prompt, "action", shot?.preview, shot?.path)
  }

  const runAssistRef = useRef<() => void>(() => {})
  runAssistRef.current = () => {
    void runAction("assist")
  }

  useEffect(() => {
    const api = window.electronAPI as { onRunAssist?: (callback: () => void) => () => void } | undefined
    if (!api?.onRunAssist) return
    return api.onRunAssist(() => runAssistRef.current())
  }, [])

  const sendDraft = () => {
    const text = draft.trim()
    if (!text) {
      void runAction("assist")
      return
    }
    ask(text, transcript ? `${text}\n\nLive caption:\n${transcript}` : text, "text")
  }

  const ask = (label: string, prompt: string, kind: "action" | "text", screenshot?: string, imagePath?: string) => {
    const live = Math.max(0, Math.floor((Date.now() - sessionStartedAt.current) / 1000))
    const sentAt = formatElapsed(resumeBaseSec.current + live)
    setPrompts((items) => [...items.slice(-200), { id: nextId.current++, label, kind, screenshot, sentAt }])
    onSend(prompt, imagePath)
    setDraft("")
    setCaptionsOn(false)
    setShortcutsOpen(false)
    setMoreOpen(false)
  }

  useEffect(() => {
    const readUndetectable = window.electronAPI?.getUndetectable
    const readAvoidFocus = window.electronAPI?.getAvoidFocus
    if (readUndetectable) {
      void readUndetectable().then((on) => {
        if (typeof on === "boolean") setUndetectable(on)
      })
    }
    if (readAvoidFocus) {
      void readAvoidFocus().then((on) => {
        if (typeof on === "boolean") setAvoidFocus(on)
      })
    }
  }, [])

  const toggleUndetectable = () => {
    const next = !undetectable
    setUndetectable(next)
    if (!next) setAvoidFocus(false)
    const write = window.electronAPI?.setUndetectable
    if (!write) return
    void write(next).then((on) => {
      if (typeof on === "boolean") setUndetectable(on)
    })
  }

  const toggleAvoidFocus = () => {
    const next = !avoidFocus
    setAvoidFocus(next)
    const write = window.electronAPI?.setAvoidFocus
    if (!write) return
    void write(next).then((on) => {
      if (typeof on === "boolean") setAvoidFocus(on)
    })
  }

  const answers = messages.filter((message) => message.role === "gemini")

  const copyAnswer = (id: number, text: string) => {
    if (!text || !writeClipboard(text)) return
    setCopiedId(id)
    window.clearTimeout(copiedTimer.current)
    copiedTimer.current = window.setTimeout(() => {
      setCopiedId((current) => (current === id ? null : current))
    }, 2000)
  }

  const rememberMainScroll = () => {
    const el = captionRef.current
    if (el) mainScrollTop.current = el.scrollTop
  }

  const onMainPage = !captionsOn && !shortcutsOpen && !moreOpen

  const toggleCaptions = () => {
    if (onMainPage) rememberMainScroll()
    if (captionsOn) restoreMainScroll.current = true
    setCaptionsOn((on) => !on)
    setShortcutsOpen(false)
    setMoreOpen(false)
  }

  const toggleShortcuts = () => {
    if (onMainPage) rememberMainScroll()
    if (shortcutsOpen) restoreMainScroll.current = true
    setShortcutsOpen((open) => !open)
    setCaptionsOn(false)
    setMoreOpen(false)
  }

  const toggleModes = () => {
    if (onMainPage) rememberMainScroll()
    if (moreOpen) restoreMainScroll.current = true
    setMoreOpen((open) => !open)
    setCaptionsOn(false)
    setShortcutsOpen(false)
  }

  const finishSession = async () => {
    if (endingSession.current) return
    endingSession.current = true
    const snap = liveSnapshot.current
    const endedAt = Date.now()
    const questions = snap.prompts
    const answers = snap.messages.filter((message) => message.role === "gemini")
    const count = Math.max(questions.length, answers.length)
    const liveSec = Math.max(0, Math.round((endedAt - sessionStartedAt.current) / 1000))
    try {
      await stopSessionRecording()
    } catch (error) {
      console.error("Could not finish the recording:", error)
    }
    try {
      await saveSession({
        id: resumeId.current ?? undefined,
        modeName: resumeModeName.current || snap.modeName,
        startedAt: resumeStartedAt.current ?? sessionStartedAt.current,
        endedAt,
        durationSec: resumeBaseSec.current + liveSec,
        captions: [...snap.captions.map((line) => line.text), snap.interim].filter(Boolean).join(" "),
        exchanges: Array.from({ length: count }, (_, index) => {
          const latencyMs = answers[index]?.latencyMs
          const sentAt = questions[index]?.sentAt
          return {
            question: questions[index]?.label ?? "",
            answer: answers[index]?.text ?? "",
            ...(sentAt ? { sentAt } : {}),
            ...(typeof latencyMs === "number" ? { latencyMs } : {})
          }
        })
      })
    } catch (error) {
      console.error("Could not save the session:", error)
    }
    setSessionLive(false)
    await window.electronAPI?.endSession?.()
  }

  const stopCaptions = () => {
    void finishSession()
  }

  useEffect(() => {
    const api = window.electronAPI as { onSessionEndRequested?: (callback: () => void) => () => void } | undefined
    if (!api?.onSessionEndRequested) return
    return api.onSessionEndRequested(() => {
      void finishSession()
    })
  }, [])

  useEffect(() => {
    const begin = (session: SessionResume | null) => {
      sessionEpochRef.current += 1
      endingSession.current = false
      const exchanges = resumeExchanges(session)
      if (session?.id) {
        resumeId.current = session.id
        resumeStartedAt.current = session.startedAt
        resumeBaseSec.current = Math.max(0, Math.round(session.durationSec) || 0)
        resumeModeName.current = session.modeName || ""
      } else {
        resumeId.current = crypto.randomUUID()
        resumeStartedAt.current = null
        resumeBaseSec.current = 0
        resumeModeName.current = ""
      }
      sessionStartedAt.current = Date.now()
      setSessionEpoch(sessionEpochRef.current)
      const text = session?.captions?.trim() ?? ""
      let id = 1
      const lines = text ? [{ id: id++, text }] : []
      const restored = exchanges.map((item) => ({ id: id++, label: item.question, kind: "text" as const, sentAt: item.sentAt }))
      nextId.current = id
      setCaptions(lines)
      setInterim("")
      setCaptionError("")
      setCaptionStatus("")
      setListening(false)
      setPrompts(restored)
      setRisenIds(restored.map((prompt) => prompt.id))
      setDraft("")
      setElapsed(resumeBaseSec.current)
      window.clearTimeout(copiedTimer.current)
      setCopiedId(null)
      setShowJump(false)
      setShowCaptionJump(false)
      setShotTip(null)
      setMoreOpen(false)
      setShortcutsOpen(false)
      setCaptionsOn(text.length > 0 || restored.length === 0)
      captionPinned.current = true
      pinnedToBottom.current = true
      seenPromptId.current = null
      setSessionLive(true)
      const sessionId = resumeId.current
      if (sessionId) void startSessionRecording(sessionId)
    }

    const api = window.electronAPI as {
      onSessionStarted?: (callback: (session?: SessionResume | null) => void) => () => void
      sessionReady?: () => Promise<void>
    } | undefined
    if (api?.onSessionStarted) {
      const unsubscribe = api.onSessionStarted((session) => begin(session ?? null))
      void api.sessionReady?.()
      return unsubscribe
    }

    const saved = readBrowserResume()
    if (saved) begin(saved)
  }, [])

  return (
    <div className="flex h-full w-full flex-col items-center text-white">
      <div className="relative flex h-full min-h-0 w-full flex-1 flex-col rounded-xl border border-white/10 bg-black/80 backdrop-blur-2xl">
      <header
        className="drag-region relative z-20 flex h-7 shrink-0 items-center px-2"
        onContextMenu={(event) => event.preventDefault()}
      >
        <Button
          variant="ghost"
          size="icon"
          title={undetectable ? "Undetectable on" : "Undetectable off"}
          aria-label={undetectable ? "Turn undetectable off" : "Turn undetectable on"}
          aria-pressed={undetectable}
          onClick={toggleUndetectable}
          className={`no-drag h-5 w-5 rounded-full ${
            undetectable
              ? "border border-transparent bg-white/25 text-white hover:bg-white/25"
              : "border border-white/25 bg-transparent text-white/70 hover:bg-white/10"
          }`}
        >
          {undetectable ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
        </Button>
        {undetectable && (
          <Button
            variant="ghost"
            size="icon"
            title={avoidFocus ? "Avoid stealing focus on" : "Avoid stealing focus off"}
            aria-label={avoidFocus ? "Allow this window to take focus" : "Avoid stealing focus"}
            aria-pressed={avoidFocus}
            onClick={toggleAvoidFocus}
            className={`no-drag ml-1 h-5 w-5 rounded-full ${
              avoidFocus
                ? "border border-transparent bg-white/25 text-white hover:bg-white/25"
                : "border border-white/25 bg-transparent text-white/70 hover:bg-white/10"
            }`}
          >
            {avoidFocus ? <PointerOff className="h-3 w-3" /> : <Pointer className="h-3 w-3" />}
          </Button>
        )}
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <Button
            variant="ghost"
            title="End session"
            aria-label="End session"
            onClick={stopCaptions}
            className={`no-drag pointer-events-auto h-5 gap-1 rounded-full px-1.5 text-[12px] leading-none hover:bg-[#3a3b42] ${
              sessionLive ? "text-white/80" : "text-white/35"
            }`}
          >
            <Square className={`h-2.5 w-2.5 shrink-0 ${sessionLive ? "fill-current" : ""}`} />
            <span className="flex items-center text-[12px] leading-none tabular-nums tracking-wide">
              {formatElapsed(elapsed)}
            </span>
          </Button>
        </div>
        <div className="ml-auto flex items-center gap-1.5">
          <Button
            variant="ghost"
            size="icon"
            aria-label="Keyboard shortcuts"
            title="Keyboard shortcuts"
            onClick={toggleShortcuts}
            className={`no-drag h-5 w-5 rounded-full ${
              shortcutsOpen
                ? "border border-transparent bg-white/25 text-white hover:bg-white/25"
                : "border border-white/25 bg-transparent text-white/70 hover:bg-white/10"
            }`}
          >
            <Keyboard className="h-3 w-3" />
          </Button>
          <Button
            variant="ghost"
            aria-label="Modes"
            title="Modes"
            onClick={toggleModes}
            className={`no-drag h-5 gap-1 rounded-full px-2 text-[11px] ${
              moreOpen
                ? "border border-transparent bg-white/25 text-white hover:bg-white/25"
                : "border border-white/25 bg-transparent text-white/70 hover:bg-white/10"
            }`}
          >
            <Layers className="h-3 w-3" />
            Mode
          </Button>
          <Button
            variant="ghost"
            title={captionsOn ? "Hide live captions" : "Show live captions"}
            onClick={toggleCaptions}
            className={`no-drag h-5 gap-1 rounded-full px-2 text-[11px] ${
              captionsOn
                ? "border border-transparent bg-white/25 text-white hover:bg-white/25"
                : "border border-white/25 bg-transparent text-white/70 hover:bg-white/10"
            }`}
          >
            <Captions className="h-3 w-3" />
            Caption
          </Button>
        </div>
      </header>

          <div ref={answerPaneRef} className="relative min-h-0 flex-1">
            {moreOpen ? (
            <ModesPage />
            ) : shortcutsOpen ? (
            <div className="widget-scroll no-drag h-full overflow-y-auto px-3 py-2">
              {SHORTCUT_GROUPS.map((group) => (
                <section key={group.title} className="mb-3">
                  <h3 className="text-[12px] font-medium text-white/45">{group.title}</h3>
                  <div>
                    {group.items.map((item) => {
                      const Icon = item.icon
                      return (
                        <div key={item.label} className="flex items-center gap-2 py-1.5">
                          <Icon className="h-3.5 w-3.5 shrink-0 text-white/45" />
                          <span className="min-w-0 flex-1 text-[13px] leading-relaxed text-white/90">{item.label}</span>
                          <span className="flex shrink-0 items-center gap-1">
                            {item.keys.map((key) => (
                              <Keycap key={key}>{key}</Keycap>
                            ))}
                          </span>
                        </div>
                      )
                    })}
                  </div>
                </section>
              ))}
            </div>
            ) : captionsOn ? (
            <>
            <div
              ref={captionThreadRef}
              onScroll={syncCaptionPin}
              className="widget-scroll no-drag flex h-full min-h-0 flex-col gap-2 overflow-y-auto px-3 pt-2"
            >
              <p className="whitespace-pre-wrap text-[13px] leading-relaxed text-white/90">
                {captions.length === 0 && !interim && !captionError && (
                  <span className="text-white/35">
                    {captionStatus || (listening ? "Listening…" : "Live captions are paused.")}
                  </span>
                )}
                {captionError && <span className="text-amber-200/80">{captionError}</span>}
                {captions.map((line) => line.text).join(" ")}
                {interim && (
                  <span className="text-white/50">{`${captions.length > 0 ? " " : ""}${interim}`}</span>
                )}
                <AudioLines
                  className="caption-listen ml-1.5 inline h-3.5 w-3.5 align-text-bottom text-[#60a5fa]"
                  aria-label="Listening"
                />
              </p>
              <div className="h-20 shrink-0" aria-hidden="true" />
            </div>
            <Button
              variant="ghost"
              size="icon"
              aria-label="Scroll to bottom"
              data-show={showCaptionJump}
              onClick={jumpCaptionsToBottom}
              className="scroll-bottom-btn absolute bottom-3 right-3 h-8 w-8 rounded-full border border-white/10 bg-[#2a2b31]/80 text-white/80 shadow-lg backdrop-blur-md hover:bg-[#2a2b31]/80 hover:text-white"
            >
              <ArrowDown className="h-4 w-4" />
            </Button>
            </>
            ) : (
            <>
            <div
              ref={captionRef}
              onScroll={syncScrollPin}
              className="widget-scroll no-drag h-full overflow-y-auto px-2"
            >
              {prompts.map((prompt, index) => {
                const answer = answers[index]
                return (
                  <div
                    key={prompt.id}
                    ref={index === prompts.length - 1 ? exchangeRef : undefined}
                    className="flex flex-col gap-2"
                  >
                    <div className={`flex items-end justify-end gap-2 ${risenIds.includes(prompt.id) ? "" : "answer-rise"}`}>
                      {prompt.sentAt && (
                        <span className="shrink-0 pb-1 text-[11px] tabular-nums leading-none text-white/35">{prompt.sentAt}</span>
                      )}
                      <p
                        className={`max-w-[78%] rounded-2xl rounded-br-md px-2 py-1 text-[13px] leading-snug text-white ${
                          prompt.kind === "action" ? "bg-[#2f6fed]" : "bg-[#3a3b42]"
                        }`}
                      >
                        {prompt.label}
                      </p>
                    </div>
                    {prompt.screenshot && (
                      <div className="-mt-1 flex justify-start">
                        <Button
                          variant="ghost"
                          className="h-auto select-none px-0 text-[12px] leading-none text-white/50 hover:bg-transparent"
                          onMouseEnter={(event) => {
                            const pane = answerPaneRef.current
                            const shot = prompt.screenshot
                            if (!pane || !shot) return
                            window.clearTimeout(shotTipTimer.current)
                            const paneBox = pane.getBoundingClientRect()
                            const anchor = event.currentTarget.getBoundingClientRect()
                            const top = anchor.top - paneBox.top
                            const above = top > 180
                            shotTipOpen.current = true
                            setShotTip({
                              src: shot,
                              top: above ? top : anchor.bottom - paneBox.top,
                              left: Math.max(8, anchor.left - paneBox.left),
                              above,
                              open: false
                            })
                            window.requestAnimationFrame(() => {
                              window.requestAnimationFrame(() => {
                                setShotTip((tip) => (tip && tip.src === shot ? { ...tip, open: true } : tip))
                              })
                            })
                          }}
                          onMouseLeave={() => {
                            shotTipOpen.current = false
                            setShotTip((tip) => (tip ? { ...tip, open: false } : null))
                            shotTipTimer.current = window.setTimeout(() => setShotTip(null), 180)
                          }}
                        >
                          Viewed screen
                        </Button>
                      </div>
                    )}
                    {answer?.text ? (
                      <div className="flex flex-col items-start gap-0.5">
                        <p className="max-w-[88%] text-left text-[13px] leading-relaxed text-white/90">
                          <FadeWords text={answer.text} animate={answer.live === true} />
                        </p>
                        <div className="flex items-center">
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => copyAnswer(prompt.id, answer.text)}
                            title={copiedId === prompt.id ? "Copied" : "Copy"}
                            aria-label={copiedId === prompt.id ? "Copied" : "Copy response"}
                            className="no-drag -ml-1 h-7 w-7 text-white/35 hover:bg-transparent hover:text-white/70"
                          >
                            <CopyStateIcon copied={copiedId === prompt.id} />
                          </Button>
                          {typeof answer.latencyMs === "number" && (
                            <span className="text-[11px] tabular-nums leading-none text-white/35" title="Time to first words">
                              {answer.latencyMs} ms
                            </span>
                          )}
                        </div>
                      </div>
                    ) : (
                      loading && (
                        <p className="text-left text-[13px] text-white/40">{modelName} is replying…</p>
                      )
                    )}
                  </div>
                )
              })}

            <div ref={answerSpacerRef} />
            </div>
            <Button
              variant="ghost"
              size="icon"
              aria-label="Scroll to bottom"
              data-show={showJump}
              onClick={jumpToBottom}
              className="scroll-bottom-btn absolute bottom-3 right-3 h-8 w-8 rounded-full border border-white/10 bg-[#2a2b31]/80 text-white/80 shadow-lg backdrop-blur-md hover:bg-[#2a2b31]/80 hover:text-white"
            >
              <ArrowDown className="h-4 w-4" />
            </Button>
            </>
            )}
            {shotTip && (
              <div
                className={`screen-tip pointer-events-none absolute z-30 w-72 max-w-[calc(100%-1rem)] ${shotTip.above ? "above" : "below"} ${shotTip.open ? "open" : ""}`}
                style={{ top: shotTip.top, left: shotTip.left }}
              >
                <img
                  src={shotTip.src}
                  alt="Viewed screen preview"
                  className="max-h-64 w-full rounded-xl border border-white/10 bg-[#1c1d22] object-contain shadow-2xl"
                />
              </div>
            )}
          </div>

          <div className="flex flex-nowrap items-center gap-x-1 overflow-hidden px-1.5 pb-0.5 pt-1">
            {ACTIONS.map((action, index) => {
              const Icon = action.icon
              return (
                <React.Fragment key={action.id}>
                  {index > 0 && <span className="text-white/20">·</span>}
                  <Button
                    variant="ghost"
                    onClick={() => runAction(action.id)}
                    disabled={loading}
                    className="h-auto shrink-0 gap-1 rounded-md px-1.5 py-1 text-[12px] font-normal text-white/75 hover:bg-white/15 hover:text-white focus:bg-white/25 focus:text-white"
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {action.label}
                  </Button>
                </React.Fragment>
              )
            })}
          </div>

          <form
            className="px-1.5 pb-1.5"
            onSubmit={(e) => {
              e.preventDefault()
              sendDraft()
            }}
          >
            <div className="flex h-10 items-center gap-1 rounded-xl border border-white/15 bg-black/20 pl-1.5 pr-1">
              <Button
                variant="ghost"
                onClick={() => setSmart((current) => !current)}
                className={`h-auto shrink-0 rounded-md px-1.5 py-1 text-[12px] ${
                  smart ? "bg-white/20 text-white/80 hover:bg-white/20" : "bg-amber-300/40 text-amber-100 hover:bg-amber-300/40"
                }`}
              >
                Smart
              </Button>
              <div className="relative min-w-0 flex-1">
                <Input
                  ref={inputRef}
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
                      e.preventDefault()
                      runAction("assist")
                    }
                  }}
                  className="h-8 border-0 bg-transparent px-0 text-[13px] shadow-none placeholder:text-transparent focus-visible:ring-0"
                  aria-label="Ask about your screen or conversation"
                />
                {!draft && (
                  <div className="pointer-events-none absolute inset-0 flex items-center gap-1 overflow-hidden text-[13px] text-white/40">
                    <span className="truncate">Ask about your screen or conversation, or</span>
                    <kbd className="shrink-0 rounded bg-white/10 px-1 py-0.5 text-[11px] text-white/70">Ctrl</kbd>
                    <kbd className="shrink-0 rounded bg-white/10 px-1 py-0.5 text-[11px] text-white/70">↵</kbd>
                    <span className="shrink-0">for Assist</span>
                  </div>
                )}
              </div>
              <LogoMark disabled={loading} />
            </div>
          </form>

      </div>
    </div>
  )
}

export default AssistWidget
