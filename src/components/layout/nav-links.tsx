"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Building,
  FileText,
  HandCoins,
  Handshake,
  Landmark,
  LayoutDashboard,
  Receipt,
  Settings,
  UserCog,
  UserRound,
  Users,
  UtensilsCrossed,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type { NavIcon, NavItem } from "./nav";

export const ICONS: Record<NavIcon, LucideIcon> = {
  dashboard: LayoutDashboard,
  building: Building,
  students: Users,
  meals: UtensilsCrossed,
  payments: Wallet,
  tokens: Receipt,
  finance: Landmark,
  expenses: HandCoins,
  stakeholders: Handshake,
  reports: FileText,
  users: UserCog,
  settings: Settings,
  profile: UserRound,
};

/**
 * vertical   = the night sidebar (light text, bronze glow on the open page)
 * horizontal = the menu strip on smaller screens (pills, dark when open)
 */
export function NavLinks({ items, orientation }: { items: NavItem[]; orientation: "vertical" | "horizontal" }) {
  const pathname = usePathname();
  // The shortest item (e.g. "/admin") is the area home; it is active only on an exact match.
  const homeHref = items.reduce((a, b) => (a.href.length <= b.href.length ? a : b)).href;
  const vertical = orientation === "vertical";

  return (
    <nav
      className={cn(vertical ? "flex flex-col gap-1" : "-mx-1 flex items-center gap-1.5 overflow-x-auto px-1 pb-0.5")}
    >
      {items.map((item) => {
        const Icon = ICONS[item.icon];
        const active =
          item.href === homeHref
            ? pathname === item.href
            : pathname === item.href || pathname.startsWith(`${item.href}/`);

        const base = cn(
          "group relative flex items-center gap-3 whitespace-nowrap select-none transition-all duration-200",
          vertical ? "rounded-[12px] px-2.5 py-[7px] text-[14px]" : "rounded-full px-3.5 py-1.5 text-[13px]",
        );

        if (item.soon) {
          return (
            <span
              key={item.href}
              className={cn(base, vertical ? "text-white/35" : "text-muted-foreground/50", "cursor-not-allowed")}
              title="Coming soon"
            >
              <Icon className="size-[18px] shrink-0 opacity-50" />
              <span>{item.label}</span>
              <span className="ml-auto rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-semibold uppercase">
                soon
              </span>
            </span>
          );
        }

        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              base,
              vertical
                ? active
                  ? "bg-gradient-to-r from-white/[0.1] via-white/[0.05] to-transparent font-semibold text-[#fbf6ee] shadow-[inset_0_0_0_1px_rgba(255,255,255,0.07)]"
                  : "font-medium text-[#fbf6ee]/62 hover:translate-x-1 hover:bg-white/[0.05] hover:text-[#fbf6ee]"
                : active
                  ? "from-brand to-night border border-transparent bg-gradient-to-b font-semibold text-[#fbf6ee] shadow-[0_8px_18px_-10px_rgba(16,20,24,0.9)]"
                  : "text-ink-2 border-line bg-surface hover:border-gold/50 hover:bg-gold-50 border font-medium",
            )}
          >
            {vertical && (
              <span
                aria-hidden
                className={cn(
                  "bg-sun absolute top-1/2 -left-3 h-6 w-[3px] -translate-y-1/2 rounded-r-full shadow-[0_0_12px_rgba(255,214,10,0.9)] transition-all duration-300",
                  active ? "opacity-100" : "h-0 opacity-0",
                )}
              />
            )}
            {vertical ? (
              <span
                className={cn(
                  "grid size-8 shrink-0 place-items-center rounded-[10px] transition-all duration-300",
                  active
                    ? "bg-gradient-to-br from-[#fff59a] via-[#ffe33d] to-[#f2c200] text-[#101418] shadow-[0_6px_16px_-6px_rgba(255,214,10,0.7)]"
                    : "bg-white/[0.05] text-[#fbf6ee]/60 group-hover:bg-white/[0.09] group-hover:text-[#dcc9a6]",
                )}
              >
                <Icon className="size-[17px]" />
              </span>
            ) : (
              <Icon className={cn("size-[16px] shrink-0", active ? "text-[#dcc9a6]" : "text-gold-600")} />
            )}
            <span>{item.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
