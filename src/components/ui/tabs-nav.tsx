import * as React from "react";
import Link from "next/link";
import { cn } from "@/lib/utils";

export type TabItem = {
  key: string;
  label: React.ReactNode;
  href?: string;
  active?: boolean;
  onClick?: () => void;
};

export type TabsNavProps = {
  items: TabItem[];
  className?: string;
};

/** Segmented control: the open tab is a dark pill with a bronze underline, inside a sand track. */
export function TabsNav({ items, className }: TabsNavProps) {
  return (
    <nav
      className={cn(
        "border-line bg-surface-3/80 inline-flex max-w-full flex-wrap items-center gap-1 rounded-[15px] border p-1 shadow-[inset_0_1px_2px_rgba(16,20,24,0.06)]",
        className,
      )}
    >
      {items.map((tab) => {
        const baseClasses = cn(
          "relative inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-[11px] text-[13px] font-semibold px-4 py-[8px] transition-all duration-200 cursor-pointer",
          tab.active
            ? "from-brand to-night bg-gradient-to-b text-[#fbf6ee] shadow-[0_8px_18px_-10px_rgba(16,20,24,0.9)] after:absolute after:inset-x-4 after:bottom-[3px] after:h-[2px] after:rounded-full after:bg-[#b08d57]"
            : "text-ink-2 hover:bg-surface hover:text-head hover:shadow-xs",
        );

        if (tab.href) {
          return (
            <Link key={tab.key} href={tab.href} className={baseClasses} aria-current={tab.active ? "page" : undefined}>
              {tab.label}
            </Link>
          );
        }

        return (
          <button key={tab.key} type="button" onClick={tab.onClick} className={baseClasses}>
            {tab.label}
          </button>
        );
      })}
    </nav>
  );
}
