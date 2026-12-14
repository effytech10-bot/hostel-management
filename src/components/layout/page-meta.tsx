"use client";

import { ChevronRight } from "lucide-react";
import { usePathname } from "next/navigation";
import { NAV, type NavItem } from "./nav";
import { ICONS } from "./nav-links";

const AREA_LABEL: Record<string, string> = { admin: "Admin", cashier: "Cashier", student: "Student" };

function findItem(pathname: string): { area: string; item: NavItem | null; deeper: string | null } {
  const area = pathname.split("/")[1] ?? "";
  const items = NAV[area as keyof typeof NAV] ?? [];
  let best: NavItem | null = null;
  for (const it of items) {
    if (pathname === it.href || pathname.startsWith(`${it.href}/`)) {
      if (!best || it.href.length > best.href.length) best = it;
    }
  }
  let deeper: string | null = null;
  if (best && pathname !== best.href) {
    const rest = pathname.slice(best.href.length).split("/").filter(Boolean);
    const last = rest[rest.length - 1] ?? "";
    if (last === "new") deeper = "New";
    else if (/^[a-z-]+$/.test(last)) deeper = last.replace(/-/g, " ").replace(/^\w/, (c) => c.toUpperCase());
    else deeper = "Details";
  }
  return { area, item: best, deeper };
}

/** The page's icon tile, taken from the menu item the page belongs to. */
export function PageGlyph() {
  const pathname = usePathname();
  const { item } = findItem(pathname);
  const Icon = item ? ICONS[item.icon] : ICONS.dashboard;
  return (
    <span className="relative hidden shrink-0 sm:block">
      <span aria-hidden className="bg-sun/30 animate-glow absolute inset-0 rounded-[18px] blur-xl" />
      <span className="relative grid size-[58px] place-items-center rounded-[18px] border border-white/15 bg-gradient-to-br from-[#fff59a] via-[#ffe33d] to-[#f2c200] text-[#101418] shadow-[0_14px_30px_-12px_rgba(255,214,10,0.65)]">
        <Icon className="size-[26px]" strokeWidth={2} />
      </span>
    </span>
  );
}

/** "Admin › Finance › Details" above the page title. */
export function PageCrumbs() {
  const pathname = usePathname();
  const { area, item, deeper } = findItem(pathname);
  const parts = [AREA_LABEL[area], item?.label, deeper].filter(Boolean) as string[];
  if (parts.length === 0) return null;
  return (
    <p className="mb-1.5 flex flex-wrap items-center gap-1 text-[11px] font-semibold tracking-[0.14em] text-[#dcc9a6]/80 uppercase">
      {parts.map((p, i) => (
        <span key={`${p}-${i}`} className="flex items-center gap-1">
          {i > 0 && <ChevronRight aria-hidden className="size-3 opacity-60" />}
          {p}
        </span>
      ))}
    </p>
  );
}
