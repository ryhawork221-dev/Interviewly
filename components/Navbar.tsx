"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { signOut } from "next-auth/react";
import { useCallback, useEffect, useState } from "react";
import { ConfirmModal } from "@/components/ConfirmModal";
import { formatNavbarClockLabel } from "@/lib/appTimezone";
import { loadInterviewsTodayCount } from "@/lib/graphql/api";

const userNavItems = [
  { href: "/dashboard", label: "Dashboard" },
  { href: "/applications", label: "Applications" },
  { href: "/schedule", label: "Schedule" },
  { href: "/interviews", label: "Interviews" },
];

export function Navbar() {
  const pathname = usePathname();
  const [signOutOpen, setSignOutOpen] = useState(false);
  const [todayInterviewCount, setTodayInterviewCount] = useState(0);
  const [clockNow, setClockNow] = useState<Date | null>(null);

  useEffect(() => {
    const tick = () => setClockNow(new Date());
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, []);

  const loadTodayInterviewCount = useCallback(() => {
    loadInterviewsTodayCount()
      .then((data) => {
        setTodayInterviewCount(typeof data.count === "number" ? data.count : 0);
      })
      .catch(() => setTodayInterviewCount(0));
  }, []);

  useEffect(() => {
    loadTodayInterviewCount();
    const onFocus = () => loadTodayInterviewCount();
    window.addEventListener("focus", onFocus);
    const intervalId = window.setInterval(loadTodayInterviewCount, 5 * 60 * 1000);
    return () => {
      window.removeEventListener("focus", onFocus);
      window.clearInterval(intervalId);
    };
  }, [loadTodayInterviewCount, pathname]);

  return (
    <nav className="fixed top-0 left-0 right-0 z-50 flex h-14 items-center border-b border-zinc-200 bg-white px-4 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
      <div className="mx-auto flex w-full max-w-7xl items-center justify-between">
        <div className="flex min-w-0 items-center gap-8">
          <Link href="/" className="shrink-0 text-lg font-semibold text-zinc-900 dark:text-zinc-100">
            Interviewly
          </Link>
          {clockNow ? (
            <time
              dateTime={clockNow.toISOString()}
              className="min-w-0 max-w-[min(100%,14rem)] truncate text-[10px] font-medium tabular-nums text-emerald-600 dark:text-emerald-400 sm:max-w-none sm:text-xs"
              aria-live="off"
            >
              {formatNavbarClockLabel(clockNow)}
            </time>
          ) : (
            <span
              className="invisible min-w-0 max-w-[min(100%,14rem)] truncate text-[10px] font-medium tabular-nums sm:max-w-none sm:text-xs"
              aria-hidden
            >
              EDT January 01, Monday, 00:00:00 AM
            </span>
          )}
        </div>
        <div className="flex items-center gap-1">
          {userNavItems.map((item) => {
            const isActive = pathname === item.href || (item.href !== "/" && pathname.startsWith(item.href + "/"));
            const showTodayBadge = item.href === "/interviews" && todayInterviewCount > 0;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`relative rounded-md px-3 py-2 text-sm font-medium transition-colors ${
                  isActive
                    ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900"
                    : "text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
                }`}
              >
                {item.label}
                {showTodayBadge ? (
                  <span
                    className="pointer-events-none absolute -bottom-2 left-1/2 flex h-5 min-w-5 -translate-x-1/2 items-center justify-center rounded-full bg-red-600 px-1.5 text-[11px] font-bold leading-none text-white ring-2 ring-white dark:ring-zinc-900"
                    aria-label={`${todayInterviewCount} interviews today`}
                  >
                    {todayInterviewCount > 99 ? "99+" : todayInterviewCount}
                  </span>
                ) : null}
              </Link>
            );
          })}
          <button
            type="button"
            onClick={() => setSignOutOpen(true)}
            className="ml-2 rounded-md px-3 py-2 text-sm font-medium text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
          >
            Sign out
          </button>
        </div>
      </div>
      <ConfirmModal
        open={signOutOpen}
        title="Sign out?"
        message="Are you sure you want to sign out?"
        confirmLabel="Sign out"
        cancelLabel="Cancel"
        onClose={() => setSignOutOpen(false)}
        onConfirm={() => {
          setSignOutOpen(false);
          void signOut({ callbackUrl: "/" });
        }}
      />
    </nav>
  );
}
