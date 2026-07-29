"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { signOut } from "next-auth/react";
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
  DialogTrigger,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

const adminNavItems = [
  { href: "/admin/users", label: "Users" },
  { href: "/admin/profiles", label: "Profiles" },
  { href: "/admin/interviewers", label: "Interviewers" },
  { href: "/admin/banned-coms", label: "Banned COMs" },
  { href: "/admin/prompts", label: "Prompts" },
  { href: "/admin/templates", label: "Templates" },
  { href: "/admin/gmail", label: "Gmail" },
] as const;

export function AdminNavbar() {
  const pathname = usePathname();
  return (
    <nav className="fixed top-0 left-0 right-0 z-50 flex h-14 items-center border-b border-destructive/20 bg-destructive/5 px-4 shadow-sm dark:bg-background">
      <div className="mx-auto flex w-full max-w-6xl items-center justify-between">
        <Link href="/" className="shrink-0 text-lg font-semibold text-destructive dark:text-destructive">
          Interviewly
        </Link>
        <div className="flex items-center gap-1">
          {adminNavItems.map((item) => {
            const isActive =
              pathname === item.href || pathname.startsWith(item.href + "/");
            return (
              <Button
                key={item.href}
                variant={isActive ? "default" : "ghost"}
                size="sm"
                className={cn(!isActive && "text-destructive hover:text-destructive")}
                render={<Link href={item.href} />}
              >
                {item.label}
              </Button>
            );
          })}
          <ThemeToggle className="ml-1" />
          <Dialog>
            <DialogTrigger
              render={
                <Button type="button" variant="ghost" size="sm" className="ml-2" />
              }
            >
              Sign out
            </DialogTrigger>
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
                        void signOut({ callbackUrl: "/admin" });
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
