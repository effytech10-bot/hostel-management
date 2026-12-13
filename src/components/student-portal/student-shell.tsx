"use client";

import { Home, KeyRound, LogOut, Rainbow, UtensilsCrossed, User, Wallet } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { logoutAction } from "@/app/login/actions";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { SessionUser } from "@/server/auth/session";

const STUDENT_TABS = [
  { label: "Home", href: "/student", icon: Home },
  { label: "Account", href: "/student/account", icon: Wallet },
  { label: "Meals", href: "/student/meals", icon: UtensilsCrossed },
  { label: "Profile", href: "/student/profile", icon: User },
] as const;

export function StudentShell({ user, children }: { user: SessionUser; children: React.ReactNode }) {
  const pathname = usePathname();

  function isTabActive(href: string) {
    if (href === "/student") {
      return pathname === "/student";
    }
    if (href === "/student/account") {
      return pathname.startsWith("/student/account") || pathname.startsWith("/student/tokens");
    }
    return pathname.startsWith(href);
  }

  return (
    <div className="bg-bg flex min-h-dvh flex-col justify-start">
      <div className="bg-bg border-line/60 relative mx-auto flex min-h-dvh w-full max-w-[420px] flex-col border-x shadow-sm">
        {/* White Top Header (Hostel name + student name/role) */}
        <header className="sidebar-night sticky top-0 z-20 flex items-center justify-between gap-2 px-4 py-3 text-white shadow-[0_8px_24px_-14px_rgba(16,20,24,0.9)]">
          <div className="flex min-w-0 flex-1 items-center gap-2.5">
            <div className="from-gold to-gold-600 grid size-9 shrink-0 place-items-center rounded-[11px] bg-gradient-to-br text-[#101418]">
              <Rainbow className="size-5" strokeWidth={2.2} />
            </div>
            <div className="min-w-0">
              <b className="block truncate text-[14px] leading-tight font-bold text-white">{user.orgName}</b>
              <span className="mt-0.5 block truncate text-[11.5px] leading-normal text-white/60">
                {user.fullName} · Student
              </span>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <Button
              asChild
              variant="ghost"
              size="sm"
              className="h-8 w-8 p-0 text-white/75 hover:bg-white/10 hover:text-white"
              title="Change password"
            >
              <Link href="/change-password">
                <KeyRound className="size-4" />
                <span className="sr-only">Change password</span>
              </Link>
            </Button>
            <form action={logoutAction}>
              <Button
                type="submit"
                variant="ghost"
                size="sm"
                className="h-8 w-8 p-0 text-white/75 hover:bg-white/10 hover:text-white"
                title="Log out"
              >
                <LogOut className="size-4" />
                <span className="sr-only">Log out</span>
              </Button>
            </form>
          </div>
        </header>

        {/* Scrollable phone content body */}
        <main className="page-enter flex flex-1 flex-col gap-3 p-[14px] pb-24">{children}</main>

        {/* Fixed bottom navigation tabs bar */}
        <nav
          className="border-line bg-surface/95 fixed right-0 bottom-0 left-0 z-30 mx-auto grid max-w-[420px] grid-cols-4 border-t shadow-[0_-8px_24px_-16px_rgba(16,20,24,0.5)] backdrop-blur"
          aria-label="Student Navigation"
        >
          {STUDENT_TABS.map((tab) => {
            const Icon = tab.icon;
            const active = isTabActive(tab.href);
            return (
              <Link
                key={tab.href}
                href={tab.href}
                className={cn(
                  "focus-visible:ring-brand relative flex flex-col items-center justify-center gap-1 px-1 py-2 pb-2.5 text-[11.5px] font-semibold transition-colors select-none focus:outline-none focus-visible:ring-1",
                  active ? "text-brand" : "text-muted hover:text-ink-2",
                )}
                aria-current={active ? "page" : undefined}
              >
                <span
                  aria-hidden
                  className={cn(
                    "bg-gold absolute top-0 h-[3px] w-8 rounded-b-full transition-opacity duration-300",
                    active ? "opacity-100" : "opacity-0",
                  )}
                />
                <Icon className={cn("size-5 transition-transform duration-200", active && "scale-110")} />
                <span>{tab.label}</span>
              </Link>
            );
          })}
        </nav>
      </div>
    </div>
  );
}
