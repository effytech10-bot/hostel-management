import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "relative inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap font-semibold transition-all duration-200 outline-none cursor-pointer active:translate-y-px active:scale-[0.985] disabled:pointer-events-none disabled:opacity-45 disabled:cursor-not-allowed [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4 focus-visible:ring-[3px] focus-visible:ring-gold/35",
  {
    variants: {
      variant: {
        default:
          "border border-night bg-gradient-to-b from-[#34495e] via-brand to-night text-[#fbf6ee] shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_8px_18px_-10px_rgba(16,20,24,0.85)] hover:-translate-y-px hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.14),0_14px_26px_-12px_rgba(16,20,24,0.9)] hover:from-[#3b5268]",
        outline:
          "border border-line bg-surface text-ink shadow-xs hover:-translate-y-px hover:border-gold/60 hover:bg-gold-50 hover:shadow-[0_8px_18px_-12px_rgba(133,102,58,0.6)]",
        secondary: "border border-line bg-surface-3 text-ink-2 hover:bg-gold-100/60",
        success:
          "border border-ok bg-gradient-to-b from-[#24915a] to-ok text-white shadow-[0_8px_18px_-10px_rgba(29,122,69,0.8)] hover:-translate-y-px",
        destructive:
          "border border-bad bg-gradient-to-b from-[#c33f3f] to-bad text-white shadow-[0_8px_18px_-10px_rgba(176,46,46,0.8)] hover:-translate-y-px",
        ghost: "border border-transparent bg-transparent text-ink hover:bg-gold-50",
        link: "border border-transparent text-gold-600 underline-offset-4 hover:underline",
        gold: "border border-gold-600/40 bg-gradient-to-b from-[#d2b382] via-gold to-[#9a7a48] text-night shadow-[inset_0_1px_0_rgba(255,255,255,0.35),0_8px_18px_-10px_rgba(133,102,58,0.95)] hover:-translate-y-px hover:brightness-105",
      },
      size: {
        default: "h-10 px-4 py-2 text-[13.5px] rounded-[12px]",
        sm: "h-[32px] px-3 py-[5px] text-[12.5px] rounded-[10px]",
        lg: "h-12 px-6 py-2 text-[15px] rounded-[14px]",
        icon: "size-10 p-0 rounded-[12px]",
      },
    },
    defaultVariants: { variant: "default", size: "default" },
  },
);

function Button({
  className,
  variant,
  size,
  asChild = false,
  ...props
}: React.ComponentProps<"button"> & VariantProps<typeof buttonVariants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot : "button";
  return <Comp data-slot="button" className={cn(buttonVariants({ variant, size, className }))} {...props} />;
}

export { Button, buttonVariants };
