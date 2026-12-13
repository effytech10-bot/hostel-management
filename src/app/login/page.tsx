import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { BarChart3, Rainbow, ReceiptText, ShieldCheck, UtensilsCrossed } from "lucide-react";
import { HeroArt } from "@/components/layout/hero-art";
import { homePathFor } from "@/server/auth/roles";
import { getSessionUser } from "@/server/auth/session";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Log in" };

const POINTS = [
  { icon: ReceiptText, text: "Monthly tokens, receipts and dues in one place" },
  { icon: UtensilsCrossed, text: "Meals counted day by day, settled every month" },
  { icon: BarChart3, text: "Rent, Meal and Service accounts with live statements" },
  { icon: ShieldCheck, text: "Every change written in the activity log" },
];

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const user = await getSessionUser();
  if (user) redirect(homePathFor(user.role));

  const { next } = await searchParams;

  return (
    <main className="grid min-h-dvh lg:grid-cols-[1.08fr_1fr]">
      {/* Brand panel */}
      <section className="hero relative hidden overflow-hidden p-12 text-[#fbf6ee] lg:flex lg:flex-col lg:justify-between">
        <div aria-hidden className="hero-grid absolute inset-0" />
        <div
          aria-hidden
          className="animate-glow pointer-events-none absolute -top-32 -right-32 size-[460px] rounded-full bg-[radial-gradient(circle,rgba(176,141,87,0.35),transparent_65%)]"
        />
        <div
          aria-hidden
          className="pointer-events-none absolute -bottom-40 -left-24 size-[420px] rounded-full bg-[radial-gradient(circle,rgba(220,201,166,0.14),transparent_65%)]"
        />
        {/* Palette stripes */}
        <div aria-hidden className="absolute top-0 right-16 flex h-36 gap-2 opacity-90">
          {["#101418", "#2C3E50", "#B08D57", "#DCC9A6", "#FBF6EE"].map((c, i) => (
            <span
              key={c}
              className="animate-rise block w-6 rounded-b-[10px] border border-white/10"
              style={{ background: c, height: `${100 - i * 10}%`, animationDelay: `${i * 80}ms` }}
            />
          ))}
        </div>

        <div className="relative flex items-center gap-3">
          <div className="grid size-12 place-items-center rounded-[15px] bg-gradient-to-br from-[#d2b382] via-[#b08d57] to-[#85663a] text-[#101418] shadow-[0_12px_30px_-10px_rgba(176,141,87,0.95)] ring-1 ring-white/20">
            <Rainbow className="size-6" strokeWidth={2.2} />
          </div>
          <div>
            <p className="text-[18px] font-extrabold tracking-tight">Rangdhanu</p>
            <p className="text-[11px] font-semibold tracking-[0.2em] text-[#dcc9a6]/70 uppercase">Hostel suite</p>
          </div>
        </div>

        <div className="relative max-w-md">
          <p className="mb-4 inline-flex items-center gap-2 rounded-full border border-[#dcc9a6]/25 bg-white/[0.05] px-3 py-1 text-[11.5px] font-semibold tracking-[0.12em] text-[#dcc9a6] uppercase">
            <span className="size-1.5 animate-pulse rounded-full bg-[#b08d57]" />
            Hostel management &amp; accounting
          </p>
          <h1 className="text-[44px] leading-[1.08] font-extrabold tracking-tight">
            Rangdhanu{" "}
            <span className="bg-gradient-to-r from-[#dcc9a6] via-[#c7a774] to-[#b08d57] bg-clip-text text-transparent">
              Chatrabash
            </span>
          </h1>
          <p className="font-bangla mt-2 text-[21px] font-semibold text-[#fbf6ee]/80">রংধনু ছাত্রাবাস</p>
          <ul className="stagger mt-8 flex flex-col gap-3">
            {POINTS.map(({ icon: Icon, text }) => (
              <li
                key={text}
                className="flex items-center gap-3 rounded-[14px] border border-white/[0.06] bg-white/[0.03] p-2 pr-4 text-[14px] text-[#fbf6ee]/85 backdrop-blur transition-colors hover:bg-white/[0.06]"
              >
                <span className="grid size-9 shrink-0 place-items-center rounded-[11px] bg-gradient-to-br from-[#b08d57]/30 to-[#b08d57]/10 text-[#dcc9a6]">
                  <Icon className="size-[18px]" />
                </span>
                {text}
              </li>
            ))}
          </ul>
        </div>

        <div className="relative flex items-end justify-between gap-6">
          <p className="text-[12px] text-[#fbf6ee]/40">© Rangdhanu Chatrabash</p>
          <HeroArt className="animate-float h-[150px] w-auto opacity-90" />
        </div>
      </section>

      {/* Form */}
      <section className="relative flex items-center justify-center overflow-hidden p-5 sm:p-10">
        <div
          aria-hidden
          className="pointer-events-none absolute -top-24 -right-24 size-80 rounded-full bg-[radial-gradient(circle,rgba(176,141,87,0.18),transparent_65%)]"
        />
        <div className="animate-rise relative w-full max-w-[410px]">
          <div className="hero relative mb-8 flex items-center gap-3 overflow-hidden rounded-[20px] p-4 lg:hidden">
            <div className="grid size-11 place-items-center rounded-[13px] bg-gradient-to-br from-[#d2b382] via-[#b08d57] to-[#85663a] text-[#101418]">
              <Rainbow className="size-6" strokeWidth={2.2} />
            </div>
            <div>
              <p className="text-[17px] font-extrabold tracking-tight text-[#fbf6ee]">Rangdhanu Chatrabash</p>
              <p className="font-bangla text-[13px] text-[#dcc9a6]">রংধনু ছাত্রাবাস</p>
            </div>
          </div>
          <span aria-hidden className="gold-rule mb-3 block h-[3px] w-12 rounded-full" />
          <h2 className="text-head text-[30px] leading-tight font-extrabold tracking-tight">Welcome back</h2>
          <p className="text-muted-foreground mt-1.5 mb-7 text-[14px]">Log in with your phone number or Student ID.</p>
          <div className="bg-surface border-line shadow-lift glow-card rounded-[22px] border p-6 sm:p-7">
            <LoginForm next={next} />
          </div>
        </div>
      </section>
    </main>
  );
}
