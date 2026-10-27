import { useEffect, useRef, useState } from "react"
import type { DesktopUser } from "../types/electron"
import HomeScreen from "./HomeScreen"
import { LoginScreen } from "./LoginScreen"
import { WindowTitleBar } from "./WindowTitleBar"

export default function HomeGate() {
  const [user, setUser] = useState<DesktopUser | null | undefined>(undefined)
  const [error, setError] = useState<string | null>(null)
  const generation = useRef(0)

  useEffect(() => {
    const api = window.electronAPI
    if (!api?.getAuthStatus) {
      setUser(null)
      return
    }
    const request = ++generation.current
    void api.getAuthStatus().then((status) => {
      if (generation.current !== request) return
      setUser(status.user)
      setError(status.error)
    })
    const offChanged = api.onAuthChanged((next) => {
      generation.current += 1
      setError(null)
      setUser(next)
    })
    const offError = api.onAuthError((message) => {
      generation.current += 1
      setError(message)
    })
    return () => {
      offChanged()
      offError()
    }
  }, [])

  const signIn = () => {
    setError(null)
    void window.electronAPI.signIn().catch(() => {
      setError("Could not open the browser.")
    })
  }

  if (user === undefined) {
    return (
      <div className="flex h-full min-h-0 flex-col bg-[#121316] text-white">
        <WindowTitleBar />
      </div>
    )
  }
  if (!user) return <LoginScreen error={error} onSignIn={signIn} />
  return <HomeScreen user={user} />
}
