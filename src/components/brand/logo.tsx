import { cn } from "@/lib/utils";
import { LOGO_LINE, LOGO_MARK, LOGO_STACK } from "./logo-paths";

/**
 * The hostel's logo: "রংধনু ছাত্রাবাস" in white with the yellow anusvara, on a transparent background.
 * Put it on a dark surface (sidebar, top bar, dark hero); white letters disappear on the cream page.
 *  - LogoBadge: two lines (রংধনু / ছাত্রাবাস), the main logo
 *  - LogoLine:  one line, for narrow top bars
 *  - LogoMark:  "রং", for small places
 * Size it with a height class (e.g. "h-14"); the width follows.
 */

type Shape = { w: number; h: number; white: string; yellow: string };

function Logo({ shape, className }: { shape: Shape; className?: string }) {
  return (
    <svg
      role="img"
      aria-label="রংধনু ছাত্রাবাস"
      viewBox={`0 0 ${shape.w} ${shape.h}`}
      className={cn("block w-auto shrink-0 drop-shadow-[0_2px_6px_rgba(0,0,0,0.35)] select-none", className)}
    >
      <path d={shape.white} fill="#ffffff" />
      <path d={shape.yellow} fill="#fff200" />
    </svg>
  );
}

export const LogoBadge = ({ className }: { className?: string }) => (
  <Logo shape={LOGO_STACK} className={cn("h-14", className)} />
);

export const LogoLine = ({ className }: { className?: string }) => (
  <Logo shape={LOGO_LINE} className={cn("h-7", className)} />
);

export const LogoMark = ({ className }: { className?: string }) => (
  <Logo shape={LOGO_MARK} className={cn("h-9", className)} />
);
