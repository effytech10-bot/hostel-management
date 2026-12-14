/**
 * Decorative line art for the page hero: a rainbow ("Rangdhanu") rising over a small hostel skyline.
 * Pure SVG, no data. Hidden from screen readers.
 */
export function HeroArt({ className }: { className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 340 200" fill="none" className={className}>
      {/* Rainbow arcs, drawn in one after another */}
      <g strokeLinecap="round">
        <path
          className="hero-art-arc"
          d="M40 196a130 130 0 0 1 260 0"
          stroke="#FFD60A"
          strokeWidth="9"
          opacity="0.95"
        />
        <path
          className="hero-art-arc"
          d="M62 196a108 108 0 0 1 216 0"
          stroke="#FBF6EE"
          strokeWidth="9"
          opacity="0.85"
        />
        <path className="hero-art-arc" d="M84 196a86 86 0 0 1 172 0" stroke="#DCC9A6" strokeWidth="9" opacity="0.55" />
        <path className="hero-art-arc" d="M106 196a64 64 0 0 1 128 0" stroke="#B08D57" strokeWidth="9" opacity="0.6" />
      </g>
      {/* Skyline */}
      <g stroke="#FBF6EE" strokeOpacity="0.38" strokeWidth="1.6" strokeLinejoin="round">
        <path d="M128 196v-62h40v62" fill="#101418" fillOpacity="0.55" />
        <path d="M168 196v-88h46v88" fill="#101418" fillOpacity="0.65" />
        <path d="M214 196v-50h34v50" fill="#101418" fillOpacity="0.55" />
        <path d="M168 108l23-16 23 16" />
      </g>
      <g fill="#DCC9A6">
        {[0, 1, 2, 3].map((r) =>
          [0, 1, 2].map((c) => (
            <rect
              key={`a${r}${c}`}
              x={175 + c * 13}
              y={118 + r * 17}
              width="6"
              height="8"
              rx="1"
              opacity={(r + c) % 3 === 0 ? 0.85 : 0.3}
            />
          )),
        )}
        {[0, 1, 2].map((r) =>
          [0, 1].map((c) => (
            <rect
              key={`b${r}${c}`}
              x={137 + c * 15}
              y={144 + r * 16}
              width="6"
              height="8"
              rx="1"
              opacity={(r + c) % 2 === 0 ? 0.7 : 0.25}
            />
          )),
        )}
        {[0, 1].map((r) =>
          [0, 1].map((c) => (
            <rect
              key={`c${r}${c}`}
              x={222 + c * 12}
              y={156 + r * 16}
              width="6"
              height="8"
              rx="1"
              opacity={(r + c) % 2 === 1 ? 0.75 : 0.25}
            />
          )),
        )}
      </g>
      {/* Little stars */}
      <g fill="#DCC9A6">
        <circle cx="300" cy="40" r="2" opacity="0.8" />
        <circle cx="270" cy="22" r="1.4" opacity="0.6" />
        <circle cx="318" cy="78" r="1.2" opacity="0.5" />
        <circle cx="46" cy="58" r="1.4" opacity="0.4" />
      </g>
    </svg>
  );
}
