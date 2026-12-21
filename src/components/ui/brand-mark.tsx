"use client";

export function BrandMark({ size = 36 }: { readonly size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      aria-hidden="true"
      className="block shrink-0 text-[var(--accent)]"
    >
      <circle
        cx="20"
        cy="20"
        r="18.2"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.2"
      />
      <text
        x="20"
        y="25"
        textAnchor="middle"
        fill="currentColor"
        style={{
          fontFamily: "Georgia, 'Times New Roman', serif",
          fontSize: "15px",
          fontWeight: 600,
          fontStyle: "italic",
          letterSpacing: "-0.04em",
        }}
      >
        VS
      </text>
    </svg>
  );
}
