import { cn } from "@/lib/utils";
import { LOGO_LINE, LOGO_MARK, LOGO_STACK } from "./logo-paths";

/**
 * The hostel's logo: white "রংধনু ছাত্রাবাস" on the brand red, with the yellow anusvara.
 *  - LogoBadge: two lines (রংধনু / ছাত্রাবাস), the main logo
 *  - LogoLine:  one line, for narrow top bars
 *  - LogoMark:  "রং" in a square, for icons and small places
 * Size it with a height class (e.g. "h-14"); the width follows.
 */

type Shape = { w: number; h: number; white: string; yellow: string };

function Glyphs({ shape }: { shape: Shape }) {
  return (
    <svg viewBox={`0 0 ${shape.w} ${shape.h}`} className="relative block h-full w-auto" aria-hidden>
      <path d={shape.white} fill="#ffffff" />
      <path d={shape.yellow} fill="#fff200" />
    </svg>
  );
}

const base =
  "relative inline-flex shrink-0 overflow-hidden bg-gradient-to-br from-[#f43a40] via-[#ec1d23] to-[#c8141a] shadow-[0_10px_24px_-12px_rgba(236,29,35,0.85)] ring-1 ring-black/5 select-none";

/** Soft light across the top, like printed signage. */
const Shine = () => (
  <span
    aria-hidden
    className="pointer-events-none absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-white/18 to-transparent"
  />
);

export function LogoBadge({ className }: { className?: string }) {
  return (
    <span role="img" aria-label="রংধনু ছাত্রাবাস" className={cn(base, "h-14 rounded-[14%/22%]", className)}>
      <Shine />
      <Glyphs shape={LOGO_STACK} />
    </span>
  );
}

export function LogoLine({ className }: { className?: string }) {
  return (
    <span role="img" aria-label="রংধনু ছাত্রাবাস" className={cn(base, "h-8 rounded-full", className)}>
      <Shine />
      <Glyphs shape={LOGO_LINE} />
    </span>
  );
}

export function LogoMark({ className }: { className?: string }) {
  return (
    <span role="img" aria-label="রংধনু ছাত্রাবাস" className={cn(base, "size-10 rounded-[26%]", className)}>
      <Shine />
      <Glyphs shape={LOGO_MARK} />
    </span>
  );
}
