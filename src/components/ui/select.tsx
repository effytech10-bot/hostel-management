import * as React from "react";
import { cn } from "@/lib/utils";

/** Native select styled like Input. Simple and reliable on low-end phones. */
function Select({ className, ...props }: React.ComponentProps<"select">) {
  return (
    <select
      data-slot="select"
      className={cn(
        "border-line bg-surface text-ink flex h-10 w-full cursor-pointer appearance-none rounded-[12px] border bg-[length:16px] bg-[right_11px_center] bg-no-repeat py-2 pr-9 pl-3.5 text-[14px] shadow-[inset_0_1px_2px_rgba(16,20,24,0.04)] transition-[color,box-shadow,border-color] duration-200 outline-none",
        "bg-[url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%2385663a' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E\")]",
        "hover:border-gold/50 focus-visible:border-gold focus-visible:ring-gold/20 focus-visible:ring-4",
        "aria-invalid:border-bad disabled:cursor-not-allowed disabled:opacity-50",
        className,
      )}
      {...props}
    />
  );
}

export { Select };
