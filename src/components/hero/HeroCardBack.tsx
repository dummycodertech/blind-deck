// >>> TYPES
export interface HeroCardBackProps {
  className?: string;
}

// >>> COMPONENT
// Reusable 5:7 card back built from the Blind Deck nav logo mark:
// cream stock over a yellow-edged card, orange bar, dark dot.
export function HeroCardBack({ className = "" }: HeroCardBackProps) {
  return (
    <svg
      viewBox="0 0 100 140"
      fill="none"
      aria-hidden="true"
      className={className}
      shapeRendering="geometricPrecision"
    >
      {/* Outer dark frame */}
      <rect
        x="0.5"
        y="0.5"
        width="99"
        height="139"
        rx="10"
        fill="#191715"
        stroke="rgba(244, 240, 230, 0.16)"
      />
      {/* Inner hairline border */}
      <rect
        x="7"
        y="7"
        width="86"
        height="126"
        rx="6"
        stroke="rgba(244, 240, 230, 0.09)"
        strokeWidth="1"
      />
      {/* Under-card: dark stock with yellow edge (logo mark) */}
      <g transform="rotate(-11 50 70)">
        <rect
          x="22"
          y="36"
          width="42"
          height="58"
          rx="7"
          fill="#24211E"
          stroke="#F2C230"
          strokeWidth="2.5"
        />
      </g>
      {/* Top-card: cream stock with dark ink outline (logo mark) */}
      <g transform="rotate(9 50 70)">
        <rect
          x="36"
          y="40"
          width="42"
          height="58"
          rx="7"
          fill="#F4F0E6"
          stroke="#121110"
          strokeWidth="2.5"
        />
        {/* Orange bar */}
        <rect x="44" y="53" width="24" height="7" rx="3.5" fill="#EC5926" />
        {/* Dark dot */}
        <circle cx="51" cy="76" r="5" fill="#121110" />
      </g>
    </svg>
  );
}
