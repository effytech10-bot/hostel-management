import { Building2, CalendarDays, KeyRound, LogOut, Rainbow, Sparkles } from "lucide-react";
import Link from "next/link";
import { logoutAction } from "@/app/login/actions";
import { Button } from "@/components/ui/button";
import type { SessionUser } from "@/server/auth/session";
import { HeroArt } from "./hero-art";
import { NAV } from "./nav";
import { NavLinks } from "./nav-links";
import { PageCrumbs, PageGlyph } from "./page-meta";

const ROLE_LABEL = { admin: "Admin", cashier: "Cashier", student: "Student" } as const;

function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      <div
        className={
          compact
            ? "grid size-9 shrink-0 place-items-center rounded-[11px] bg-gradient-to-br from-[#d2b382] via-[#b08d57] to-[#85663a] text-[#101418] shadow-[0_6px_16px_-6px_rgba(176,141,87,0.9)]"
            : "grid size-11 shrink-0 place-items-center rounded-[14px] bg-gradient-to-br from-[#d2b382] via-[#b08d57] to-[#85663a] text-[#101418] shadow-[0_10px_24px_-8px_rgba(176,141,87,0.9)] ring-1 ring-white/20"
        }
      >
        <Rainbow className={compact ? "size-5" : "size-6"} strokeWidth={2.2} />
      </div>
      <div className="min-w-0">
        <p className="truncate text-[16px] leading-tight font-extrabold tracking-tight text-[#fbf6ee]">Rangdhanu</p>
        <p className="truncate text-[10.5px] font-semibold tracking-[0.2em] text-[#dcc9a6]/70 uppercase">
          Hostel suite
        </p>
      </div>
    </div>
  );
}

function Avatar({ name, size = 38 }: { name: string; size?: number }) {
  return (
    <div
      className="grid shrink-0 place-items-center rounded-full bg-gradient-to-br from-[#2c3e50] to-[#101418] font-bold text-[#dcc9a6] ring-2 ring-[#b08d57]/70 select-none"
      style={{ width: size, height: size, fontSize: size * 0.4 }}
    >
      {name[0]?.toUpperCase() ?? "U"}
    </div>
  );
}

function todayParts() {
  const now = new Date();
  const hour = Number(
    new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Dhaka", hour: "numeric", hour12: false }).format(now),
  );
  const greeting = hour < 5 ? "Good night" : hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  const date = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Dhaka",
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(now);
  return { greeting, date };
}

/** Page frame for every logged-in area: night sidebar on desktop, night top bar + menu strip below 1180px. */
export function AppShell({ user, children }: { user: SessionUser; children: React.ReactNode }) {
  const items = NAV[user.role];
  const showMenu = items.length > 1;
  const { greeting, date } = todayParts();
  const firstName = user.fullName.split(" ")[0] ?? user.fullName;

  return (
    <div className="min-h-dvh min-[1180px]:flex">
      {/* Desktop sidebar (>= 1180px) */}
      {showMenu && (
        <aside className="sidebar-night sticky top-0 hidden h-dvh w-[256px] shrink-0 flex-col overflow-y-auto text-white min-[1180px]:flex">
          <div className="relative px-5 pt-6 pb-5">
            <Brand />
          </div>
          <div className="relative mx-5 mb-4 h-px bg-gradient-to-r from-[#b08d57]/60 via-white/10 to-transparent" />
          <p className="relative px-6 pb-2 text-[10.5px] font-bold tracking-[0.2em] text-[#dcc9a6]/45 uppercase">
            Menu
          </p>
          <div className="relative flex-1 px-3">
            <NavLinks items={items} orientation="vertical" />
          </div>

          {/* Who is logged in, and their actions */}
          <div className="relative m-3 overflow-hidden rounded-[16px] border border-white/10 bg-white/[0.04] p-3 backdrop-blur">
            <div aria-hidden className="absolute -top-10 -right-10 size-24 rounded-full bg-[#b08d57]/20 blur-2xl" />
            <div className="relative flex items-center gap-2.5">
              <Avatar name={user.fullName} />
              <div className="min-w-0 flex-1">
                <b className="block truncate text-[13.5px] leading-tight font-bold text-[#fbf6ee]">{user.fullName}</b>
                <span className="mt-0.5 block truncate text-[11.5px] text-[#dcc9a6]/65">
                  {ROLE_LABEL[user.role]} · {user.orgName}
                </span>
              </div>
            </div>
            <div className="relative mt-3 grid grid-cols-2 gap-1.5">
              <Link
                href="/change-password"
                className="flex items-center justify-center gap-1.5 rounded-[10px] bg-white/[0.06] px-2 py-1.5 text-[12px] font-semibold text-[#fbf6ee]/80 transition-colors hover:bg-white/[0.12] hover:text-white"
              >
                <KeyRound className="size-3.5" />
                Password
              </Link>
              <form action={logoutAction} className="w-full">
                <button
                  type="submit"
                  className="flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-[10px] bg-white/[0.06] px-2 py-1.5 text-[12px] font-semibold text-[#fbf6ee]/80 transition-colors hover:bg-[#b02e2e]/85 hover:text-white"
                >
                  <LogOut className="size-3.5" />
                  Log out
                </button>
              </form>
            </div>
          </div>
        </aside>
      )}

      {/* Main column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top bar below 1180px */}
        <header className="sidebar-night sticky top-0 z-30 flex items-center justify-between gap-3 px-4 py-2.5 text-white shadow-[0_8px_24px_-12px_rgba(16,20,24,0.9)] min-[1180px]:hidden">
          <div className="flex min-w-0 items-center gap-3">
            <Brand compact />
            <div className="hidden min-w-0 border-l border-white/15 pl-3 sm:block">
              <p className="truncate text-[12.5px] leading-tight font-semibold text-[#fbf6ee]">{user.orgName}</p>
              <p className="truncate text-[11px] text-[#dcc9a6]/65">
                {user.fullName} · {ROLE_LABEL[user.role]}
              </p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <Button
              asChild
              variant="ghost"
              size="sm"
              title="Change password"
              className="text-[#fbf6ee]/85 hover:bg-white/10 hover:text-white"
            >
              <Link href="/change-password">
                <KeyRound className="size-4" />
                <span className="hidden sm:inline">Password</span>
              </Link>
            </Button>
            <form action={logoutAction}>
              <Button
                type="submit"
                variant="ghost"
                size="sm"
                className="border-white/15 bg-white/10 text-[#fbf6ee] hover:bg-white/20 hover:text-white"
              >
                <LogOut className="size-4" />
                <span className="hidden sm:inline">Log out</span>
              </Button>
            </form>
          </div>
        </header>

        {/* Menu strip below 1180px */}
        {showMenu && (
          <div className="border-line bg-surface/85 sticky top-[56px] z-20 border-b px-3 py-2 backdrop-blur-md min-[1180px]:hidden">
            <NavLinks items={items} orientation="horizontal" />
          </div>
        )}

        {/* Greeting bar on desktop */}
        <div className="border-line/70 bg-bg/70 sticky top-0 z-20 hidden border-b backdrop-blur-md min-[1180px]:block">
          <div className="mx-auto flex h-[60px] w-full max-w-[1280px] items-center justify-between gap-4 px-9">
            <p className="text-ink-2 flex items-center gap-2 text-[14px]">
              <Sparkles aria-hidden className="text-gold size-4" />
              <span>
                {greeting}, <b className="text-head font-bold">{firstName}</b>
              </span>
            </p>
            <div className="flex items-center gap-2">
              <span className="border-line bg-surface text-ink-2 flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[12.5px] font-medium shadow-xs">
                <CalendarDays aria-hidden className="text-gold-600 size-3.5" />
                {date}
              </span>
              <span className="border-line bg-surface text-ink-2 flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[12.5px] font-medium shadow-xs">
                <Building2 aria-hidden className="text-gold-600 size-3.5" />
                {user.orgName}
              </span>
              <span className="from-brand to-night flex items-center gap-2 rounded-full bg-gradient-to-r py-1 pr-3 pl-1 text-[12.5px] font-semibold text-[#fbf6ee] shadow-[0_6px_16px_-8px_rgba(16,20,24,0.8)]">
                <Avatar name={user.fullName} size={26} />
                {ROLE_LABEL[user.role]}
              </span>
            </div>
          </div>
        </div>

        <main className="page-enter mx-auto w-full max-w-[1280px] flex-1 p-[18px_14px_56px] min-[1180px]:p-[28px_36px_72px] sm:p-[22px_20px_56px]">
          {children}
        </main>
      </div>
    </div>
  );
}

export function PageHeader({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children?: React.ReactNode;
}) {
  return (
    <section className="hero relative mb-7 overflow-hidden rounded-[24px] text-[#fbf6ee] shadow-[0_24px_50px_-26px_rgba(16,20,24,0.75)] ring-1 ring-black/5">
      <div aria-hidden className="hero-grid absolute inset-0" />
      <div aria-hidden className="hero-sheen" />
      <div
        aria-hidden
        className="animate-glow pointer-events-none absolute -top-24 -left-20 size-72 rounded-full bg-[#b08d57]/25 blur-3xl"
      />
      <HeroArt className="animate-float pointer-events-none absolute -right-4 -bottom-3 h-[150px] w-auto opacity-35 sm:h-[190px] sm:opacity-60 lg:right-4 lg:opacity-90" />
      <div className="relative flex flex-col gap-5 p-5 sm:p-7 lg:pr-[300px]">
        <div className="flex min-w-0 items-start gap-4">
          <PageGlyph />
          <div className="min-w-0">
            <PageCrumbs />
            <h1 className="text-[24px] leading-[1.15] font-extrabold tracking-tight text-[#fbf6ee] sm:text-[30px]">
              {title}
            </h1>
            {description && (
              <p className="mt-2 max-w-2xl text-[13.5px] leading-relaxed text-[#fbf6ee]/68">{description}</p>
            )}
          </div>
        </div>
        {children && (
          <div className="text-ink flex w-fit max-w-full flex-wrap items-center gap-2 rounded-[16px] border border-white/15 bg-[#fbf6ee]/95 p-1.5 shadow-[0_14px_30px_-16px_rgba(0,0,0,0.7)] backdrop-blur">
            {children}
          </div>
        )}
      </div>
    </section>
  );
}
