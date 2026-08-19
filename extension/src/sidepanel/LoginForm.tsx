import { useState, type FormEvent } from "react";
import { Loader2Icon } from "lucide-react";
import { signIn, getBaseUrl } from "../api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, FieldLabel } from "@/components/ui/field";

const LOGIN_LOGO_URL = chrome.runtime.getURL("icons/icon128.png");

type LoginFormProps = {
  onSuccess: () => Promise<void>;
  onOpenHome: () => void;
};

export default function LoginForm({ onSuccess, onOpenHome }: LoginFormProps) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      await signIn(email.trim(), password);
      await onSuccess();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sign in failed.");
      setLoading(false);
    }
  };

  return (
    <div className="flex h-full flex-col overflow-y-auto p-4">
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="mx-auto flex w-full max-w-xs flex-col items-center gap-4"
      >
        <button
          type="button"
          className="shrink-0 cursor-pointer rounded-lg"
          aria-label="Open home page"
          onClick={onOpenHome}
        >
          <img src={LOGIN_LOGO_URL} alt="" className="size-14 rounded-lg" />
        </button>
        <div className="text-center">
          <h1 className="text-base font-semibold">Interviewly</h1>
          <p className="text-xs text-muted-foreground">Sign in</p>
        </div>
        <div className="flex w-full flex-col gap-3">
          <Field className="gap-1">
            <FieldLabel htmlFor="login-email">Email</FieldLabel>
            <Input
              id="login-email"
              type="email"
              autoComplete="username"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              className="h-7 text-xs"
            />
          </Field>
          <Field className="gap-1">
            <FieldLabel htmlFor="login-password">Password</FieldLabel>
            <Input
              id="login-password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              className="h-7 text-xs"
            />
          </Field>
          {error ? <p className="text-xs text-destructive">{error}</p> : null}
          <Button type="submit" size="sm" className="w-full" disabled={loading}>
            {loading ? <Loader2Icon className="animate-spin" /> : null}
            Sign in
          </Button>
          <Button
            type="button"
            variant="link"
            size="sm"
            className="h-auto w-full px-0 text-xs"
            onClick={() => chrome.tabs.create({ url: `${getBaseUrl()}/auth` })}
          >
            Don&apos;t have an account?
          </Button>
        </div>
      </form>
    </div>
  );
}
