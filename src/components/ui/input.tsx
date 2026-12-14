import * as React from "react";
import { cn } from "@/lib/utils";

function Input({ className, type, ...props }: React.ComponentProps<"input">) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        "border-line bg-surface text-ink placeholder:text-faint flex h-10 w-full min-w-0 rounded-[12px] border px-3.5 py-2 text-[14px] shadow-[inset_0_1px_2px_rgba(16,20,24,0.04)] transition-[color,box-shadow,border-color,background-color] duration-200 outline-none disabled:cursor-not-allowed disabled:opacity-50",
        "hover:border-gold/50 focus-visible:border-gold focus-visible:ring-gold/20 focus-visible:bg-[#fffdf9] focus-visible:ring-4",
        "aria-invalid:border-bad aria-invalid:ring-bad/15",
        className,
      )}
      {...props}
    />
  );
}

export { Input };
