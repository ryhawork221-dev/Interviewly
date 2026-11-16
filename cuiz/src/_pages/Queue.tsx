import React, { useState, useEffect, useRef } from "react"
import { useQuery } from "react-query"
import {
  Toast,
  ToastTitle,
  ToastDescription,
  ToastVariant,
  ToastMessage
} from "../components/ui/toast"
import AssistWidget from "../components/widget/AssistWidget"
import { readBrowserResume, resumeExchanges, type SessionResume } from "../sessions/sessionLog"

interface QueueProps {
  setView: React.Dispatch<React.SetStateAction<"queue" | "solutions" | "debug">>
}

type ChatMessage = {
  role: "user" | "gemini"
  text: string
  streaming?: boolean
  latencyMs?: number
  live?: boolean
  requestId?: number
}

const Queue: React.FC<QueueProps> = ({ setView }) => {
  const [toastOpen, setToastOpen] = useState(false)
  const [toastMessage, setToastMessage] = useState<ToastMessage>({
    title: "",
    description: "",
    variant: "neutral"
  })

  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([])
  const [chatLoading, setChatLoading] = useState(false)
  const chatSession = useRef(0)
  const chatRequest = useRef(0)
  const [currentModel, setCurrentModel] = useState<{ provider: string; model: string }>({ provider: "gemini", model: "gemini-3.8-flash" })

  const { data: screenshots = [], refetch } = useQuery<Array<{ path: string; preview: string }>, Error>(
    ["screenshots"],
    async () => {
      if (!window.electronAPI) return []
      try {
        const existing = await window.electronAPI.getScreenshots()
        return existing
      } catch (error) {
        console.error("Error loading screenshots:", error)
        showToast("Error", "Failed to load existing screenshots", "error")
        return []
      }
    },
    {
      staleTime: Infinity,
      cacheTime: Infinity,
      refetchOnWindowFocus: true,
      refetchOnMount: true
    }
  )

  const showToast = (
    title: string,
    description: string,
    variant: ToastVariant
  ) => {
    setToastMessage({ title, description, variant })
    setToastOpen(true)
  }

  const patchStreaming = (requestId: number, update: (message: ChatMessage) => ChatMessage) => {
    setChatMessages((msgs) => {
      const next = msgs.slice()
      for (let index = next.length - 1; index >= 0; index--) {
        const message = next[index]
        if (message.role !== "gemini" || message.requestId !== requestId) continue
        next[index] = update(message)
        return next
      }
      return msgs
    })
  }

  const handleChatSend = async (text: string, imagePath?: string) => {
    const trimmed = text.trim()
    if (!trimmed) return
    const session = chatSession.current
    const requestId = ++chatRequest.current
    setChatMessages((msgs) => [
      ...msgs,
      { role: "user", text: trimmed },
      { role: "gemini", text: "", streaming: true, live: true, requestId }
    ])
    setChatLoading(true)
    const started = performance.now()
    let open = true
    const stop = window.electronAPI?.onGeminiChatChunk?.((chunk) => {
      if (!open || chunk.requestId !== requestId || session !== chatSession.current || !chunk.delta) return
      patchStreaming(requestId, (message) => ({
        ...message,
        text: message.text + chunk.delta,
        latencyMs: message.latencyMs ?? Math.round(performance.now() - started),
        streaming: true
      }))
    })
    try {
      if (!window.electronAPI) {
        throw new Error("Chat runs in the desktop window.")
      }
      const response = (await window.electronAPI.invoke("gemini-chat", trimmed, imagePath, requestId)) as
        | { text?: string }
        | string
      if (session !== chatSession.current) return
      const finalText = typeof response === "string" ? response : response?.text || ""
      patchStreaming(requestId, (message) => ({
        ...message,
        text: finalText || message.text,
        streaming: false
      }))
    } catch (err) {
      if (session !== chatSession.current) return
      const note = "Error: " + String(err)
      patchStreaming(requestId, (message) => ({
        ...message,
        text: message.text || note,
        streaming: false
      }))
    } finally {
      open = false
      stop?.()
      if (session === chatSession.current) setChatLoading(false)
    }
  }

  useEffect(() => {
    const apply = (session: SessionResume | null) => {
      chatSession.current += 1
      setChatMessages(resumeExchanges(session).map((item) => ({ role: "gemini" as const, text: item.answer, latencyMs: item.latencyMs })))
      setChatLoading(false)
    }
    const api = window.electronAPI as {
      onSessionStarted?: (callback: (session?: SessionResume | null) => void) => () => void
    } | undefined
    if (api?.onSessionStarted) return api.onSessionStarted((session) => apply(session ?? null))
    const saved = readBrowserResume()
    if (saved) apply(saved)
  }, [])

  // Load current model configuration on mount
  useEffect(() => {
    const loadCurrentModel = async () => {
      try {
        if (!window.electronAPI) return
        const config = await window.electronAPI.getCurrentLlmConfig();
        setCurrentModel({ provider: config.provider, model: config.model });
      } catch (error) {
        console.error('Error loading current model config:', error);
      }
    };
    loadCurrentModel();
  }, []);

  useEffect(() => {
    if (!window.electronAPI) return

    const cleanupFunctions = [
      window.electronAPI.onScreenshotTaken(() => refetch()),
      window.electronAPI.onResetView(() => refetch()),
      window.electronAPI.onSolutionError((error: string) => {
        showToast(
          "Processing Failed",
          "There was an error processing your screenshots.",
          "error"
        )
        setView("queue")
        console.error("Processing error:", error)
      }),
      window.electronAPI.onProcessingNoScreenshots(() => {
        showToast(
          "No Screenshots",
          "There are no screenshots to process.",
          "neutral"
        )
      })
    ]

    return () => {
      cleanupFunctions.forEach((cleanup) => cleanup())
    }
  }, [])

  // Seamless screenshot-to-LLM flow
  useEffect(() => {
    if (!window.electronAPI) return
    // Listen for screenshot taken event
    const unsubscribe = window.electronAPI.onScreenshotTaken(async (data) => {
      const session = chatSession.current
      await refetch();
      if (session !== chatSession.current) return
      setChatLoading(true);
      try {
        const latest = data?.path || (Array.isArray(data) && data.length > 0 && data[data.length - 1]?.path);
        if (latest) {
          const response = await window.electronAPI.invoke("analyze-image-file", latest);
          if (session !== chatSession.current) return
          setChatMessages((msgs) => [...msgs, { role: "gemini", text: response.text }]);
        }
      } catch (err) {
        if (session !== chatSession.current) return
        setChatMessages((msgs) => [...msgs, { role: "gemini", text: "Error: " + String(err) }]);
      } finally {
        if (session === chatSession.current) setChatLoading(false);
      }
    });
    return () => {
      unsubscribe && unsubscribe();
    };
  }, [refetch]);

  const handleModelChange = (provider: "ollama" | "gemini", model: string) => {
    setCurrentModel({ provider, model })
    const modelName = provider === "ollama" ? model : "Gemini 3.8 Flash"
    setChatMessages((msgs) => [...msgs, { 
      role: "gemini", 
      text: `Switched to ${modelName}. Ready for your questions.` 
    }])
  }

  return (
    <div className="flex h-full w-full flex-col">
      <Toast
        open={toastOpen}
        onOpenChange={setToastOpen}
        variant={toastMessage.variant}
        duration={3000}
      >
        <ToastTitle>{toastMessage.title}</ToastTitle>
        <ToastDescription>{toastMessage.description}</ToastDescription>
      </Toast>
      <AssistWidget
        messages={chatMessages}
        loading={chatLoading}
        modelName={currentModel.model}
        screenshotPreview={screenshots[0]?.preview}
        onSend={handleChatSend}
        onModelChange={handleModelChange}
      />
    </div>
  )
}

export default Queue
