"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { signOut, useSession } from "next-auth/react";
import { LogOut, Settings } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { resolveAvatarUrl } from "@/lib/avatar";
import { BubbleReactions } from "@/components/ui/bubble";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ThemeToggle } from "@/components/ThemeToggle";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { formatNavbarClockLabel } from "@/lib/appTimezone";
import { loadInterviewsTodayCount, loadTasksPendingCount } from "@/lib/graphql/api";

const userNavItems = [
  { href: "/dashboard", label: "Dashboard" },
  { href: "/applications", label: "Applications" },
  { href: "/interviews", label: "Interviews" },
  { href: "/tasks", label: "Tasks" },
];

function initialsFromEmail(email: string): string {
  const local = email.split("@")[0]?.trim() ?? "";
  if (!local) return "?";
  const parts = local.split(/[._\-]+/).filter(Boolean);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }
  return local.slice(0, 2).toUpperCase();
}

export function Navbar() {
  const pathname = usePathname();
  const router = useRouter();
  const { data: session } = useSession();
  const [todayInterviewCount, setTodayInterviewCount] = useState(0);
  const [pendingTaskCount, setPendingTaskCount] = useState(0);
  const [clockNow, setClockNow] = useState<Date | null>(null);
  const [signOutOpen, setSignOutOpen] = useState(false);

  const email = session?.user?.email ?? "";
  const initials = useMemo(() => initialsFromEmail(email), [email]);
  const avatarSrc = resolveAvatarUrl(session?.user?.avatar);

  useEffect(() => {
    const tick = () => setClockNow(new Date());
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, []);

  const loadNavCounts = useCallback(() => {
    loadInterviewsTodayCount()
      .then((data) => {
        setTodayInterviewCount(typeof data.count === "number" ? data.count : 0);
      })
      .catch(() => setTodayInterviewCount(0));
    loadTasksPendingCount()
      .then((count) => {
        setPendingTaskCount(typeof count === "number" ? count : 0);
      })
      .catch(() => setPendingTaskCount(0));
  }, []);

  useEffect(() => {
    loadNavCounts();
    const onFocus = () => loadNavCounts();
    window.addEventListener("focus", onFocus);
    const intervalId = window.setInterval(loadNavCounts, 5 * 60 * 1000);
    return () => {
      window.removeEventListener("focus", onFocus);
      window.clearInterval(intervalId);
    };
  }, [loadNavCounts, pathname]);

  return (
    <nav className="fixed top-0 left-0 right-0 z-50 flex h-14 items-center border-b border-border bg-background px-4 shadow-sm">
      <div className="mx-auto flex w-full max-w-7xl items-center justify-between">
        <div className="flex min-w-0 items-center gap-3">
          <Link href="/" className="shrink-0 text-lg font-semibold text-foreground">
            Interviewly
          </Link>
          {clockNow ? (
            <Badge
              variant="outline"
              render={
                <time
                  dateTime={clockNow.toISOString()}
                  aria-live="off"
                />
              }
              className="h-auto max-w-[min(100%,16rem)] truncate border-emerald-600/40 bg-emerald-500/15 px-2.5 py-1 text-xs font-semibold tabular-nums tracking-wide text-emerald-800 dark:border-emerald-400/40 dark:bg-emerald-400/15 dark:text-emerald-300 sm:max-w-none sm:text-xs"
            >
              {formatNavbarClockLabel(clockNow)}
            </Badge>
          ) : (
            <Badge
              variant="outline"
              className="invisible h-auto max-w-[min(100%,16rem)] truncate px-2.5 py-1 text-xs font-semibold tabular-nums sm:max-w-none sm:text-xs"
              aria-hidden
            >
              EDT January 01, Monday, 00:00:00 AM
            </Badge>
          )}
        </div>
        <div className="flex items-center gap-1">
          {userNavItems.map((item) => {
            const isActive = pathname === item.href || (item.href !== "/" && pathname.startsWith(item.href + "/"));
            const badgeCount =
              item.href === "/interviews"
                ? todayInterviewCount
                : item.href === "/tasks"
                  ? pendingTaskCount
                  : 0;
            const badgeLabel =
              item.href === "/tasks"
                ? `${badgeCount} pending tasks`
                : `${badgeCount} interviews today`;
            return (
              <Button
                key={item.href}
                variant={isActive ? "default" : "ghost"}
                size="sm"
                className="relative"
                render={<Link href={item.href} />}
              >
                {item.label}
                {badgeCount > 0 ? (
                  <BubbleReactions
                    side="bottom"
                    align="start"
                    className="pointer-events-none left-1/2 right-auto h-5 min-w-5 -translate-x-1/2 justify-center bg-destructive px-1.5 text-xs font-bold text-highlight-foreground ring ring-background"
                    aria-label={badgeLabel}
                  >
                    {badgeCount > 99 ? "99+" : badgeCount}
                  </BubbleReactions>
                ) : null}
              </Button>
            );
          })}
          <ThemeToggle className="ml-1" />
          <DropdownMenu>
            <DropdownMenuTrigger
              className="ml-2 rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring"
              aria-label="Account menu"
            >
              <Avatar className="cursor-pointer">
                <AvatarImage src={avatarSrc} alt="" />
                <AvatarFallback>{initials}</AvatarFallback>
              </Avatar>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48">
              <DropdownMenuGroup>
                <DropdownMenuLabel className="truncate font-normal">
                  {email}
                </DropdownMenuLabel>
              </DropdownMenuGroup>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={() => router.push("/settings")}>
                <Settings />
                Settings
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem variant="destructive" onClick={() => setSignOutOpen(true)}>
                <LogOut />
                Sign out
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <Dialog open={signOutOpen} onOpenChange={setSignOutOpen}>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Sign out?</DialogTitle>
                <DialogDescription>
                  Are you sure you want to sign out?
                </DialogDescription>
              </DialogHeader>
              <DialogFooter>
                <DialogClose render={<Button variant="outline">Cancel</Button>} />
                <DialogClose
                  render={
                    <Button
                      onClick={() => {
                        void signOut({ callbackUrl: "/" });
                      }}
                    >
                      Sign out
                    </Button>
                  }
                />
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </div>
      </div>
    </nav>
  );
}
