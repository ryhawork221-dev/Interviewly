import { useCallback, useEffect, useState } from "react";
import { Loader2Icon, LogOutIcon } from "lucide-react";
import { getBaseUrl, signOut } from "../api";
import { extensionApollo, gqlMe } from "../graphql";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import LoginForm from "./LoginForm";
import SidePanelTabs from "./SidePanelTabs";

const EXTENSION_LOGO_URL = chrome.runtime.getURL("icons/icon48.png");

type PanelView = "loading" | "login" | "app";

function LoadingScreen() {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-3 p-6">
      <Loader2Icon className="size-5 animate-spin text-muted-foreground" />
      <p className="text-xs text-muted-foreground">Loading…</p>
    </div>
  );
}

export default function App() {
  const [view, setView] = useState<PanelView>("loading");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<string | null>(null);
  const [signOutOpen, setSignOutOpen] = useState(false);

  const resolveView = useCallback(async () => {
    const me = await gqlMe();
    if (me) {
      setEmail(me.email?.trim() || "");
      setRole(me.role);
      setView("app");
      return;
    }
    setEmail("");
    setRole(null);
    setView("login");
  }, []);

  useEffect(() => {
    void resolveView();
  }, [resolveView]);

  const handleOpenHome = () => {
    chrome.tabs.create({ url: getBaseUrl() });
  };

  const handleSignInSuccess = async () => {
    setView("loading");
    await resolveView();
  };

  const handleSignOut = async () => {
    setView("loading");
    await signOut();
    await extensionApollo.clearStore();
    setEmail("");
    setRole(null);
    setView("login");
  };

  if (view === "loading") {
    return <LoadingScreen />;
  }

  if (view === "login") {
    return (
      <LoginForm onSuccess={handleSignInSuccess} onOpenHome={handleOpenHome} />
    );
  }

  return (
    <div className="flex h-full flex-col overflow-hidden p-2">
      <header className="mb-1.5 flex shrink-0 items-center gap-2">
        <Tooltip>
          <TooltipTrigger
            type="button"
            delay={200}
            aria-label="Open home page"
            className="shrink-0 cursor-pointer rounded-sm"
            onClick={handleOpenHome}
          >
            <img src={EXTENSION_LOGO_URL} alt="" className="size-4.5 block rounded-sm" />
          </TooltipTrigger>
          <TooltipContent side="bottom" align="start">
            Home
          </TooltipContent>
        </Tooltip>
        <span
          className="min-w-0 flex-1 truncate text-[11px] text-muted-foreground"
          title={email || undefined}
        >
          {email || "Signed in"}
        </span>
        <Tooltip>
          <TooltipTrigger
            type="button"
            delay={200}
            aria-label="Sign out"
            className="inline-flex size-5 shrink-0 items-center justify-center text-muted-foreground transition-colors hover:text-foreground"
            onClick={() => setSignOutOpen(true)}
          >
            <LogOutIcon className="size-3.5" />
          </TooltipTrigger>
          <TooltipContent side="left" align="center">
            Sign out
          </TooltipContent>
        </Tooltip>
      </header>
      <Dialog open={signOutOpen} onOpenChange={setSignOutOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Sign out?</DialogTitle>
            <DialogDescription>Are you sure you want to sign out?</DialogDescription>
          </DialogHeader>
          <DialogFooter className="flex-row justify-end">
            <DialogClose render={<Button variant="outline">Cancel</Button>} />
            <DialogClose
              render={
                <Button
                  onClick={() => {
                    void handleSignOut();
                  }}
                >
                  Sign out
                </Button>
              }
            />
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <SidePanelTabs bidderOnly={role === "bidder"} />
    </div>
  );
}
