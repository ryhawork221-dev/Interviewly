import { Button } from "../components/ui/button"
import { BrandMark, WindowTitleBar } from "./WindowTitleBar"

export function LoginScreen({
  error,
  onSignIn
}: {
  error: string | null
  onSignIn: () => void
}) {
  return (
    <div className="flex h-full min-h-0 flex-col bg-[#121316] text-white">
      <WindowTitleBar />
      <div className="flex flex-1 items-center justify-center px-6">
        <div className="w-full max-w-sm text-center">
          <BrandMark className="mx-auto h-12 w-12" />
          <h1 className="mt-4 text-xl font-semibold tracking-tight">Sign in</h1>
          <p className="mt-2 text-sm leading-6 text-white/60">
            Sign in with your Interviewly account. Your browser will open, then send you back to Cuiz.
          </p>
          {error ? <p className="mt-4 text-sm text-red-200">{error}</p> : null}
          <Button className="mt-6 w-full" size="lg" onClick={onSignIn}>
            Sign in
          </Button>
        </div>
      </div>
    </div>
  )
}
