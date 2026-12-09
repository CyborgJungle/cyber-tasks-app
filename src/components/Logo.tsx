import { useId } from "react";
import { BRAND, LOGO_CHECK_WIDTH, LOGO_PATHS, LOGO_RADIUS } from "@/lib/brand";

/** App mark: stacked cream / violet / black cards with a check. */
export function Logo({ size = 28 }: { size?: number }) {
  const id = `ct-logo-${useId().replace(/:/g, "")}`;
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" aria-hidden className="shrink-0">
      <defs>
        <clipPath id={id}>
          <rect width="100" height="100" rx={LOGO_RADIUS} />
        </clipPath>
      </defs>
      <g clipPath={`url(#${id})`}>
        <rect width="100" height="100" fill={BRAND.cream} />
        <path d={LOGO_PATHS.violet} fill={BRAND.violet} />
        <path d={LOGO_PATHS.black} fill={BRAND.black} />
      </g>
      <path
        d={LOGO_PATHS.check}
        fill="none"
        stroke="#fff"
        strokeWidth={LOGO_CHECK_WIDTH}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* Hairline so the black card keeps its edge on dark backgrounds. */}
      <rect x="0.75" y="0.75" width="98.5" height="98.5" rx={LOGO_RADIUS - 0.75} fill="none" stroke="var(--logo-ring)" strokeWidth="1.5" />
    </svg>
  );
}
