import { BRAND, LOGO_CHECK_WIDTH, LOGO_PATHS, LOGO_RADIUS } from "./brand";

/**
 * Logo mark for generated app icons (rendered by next/og).
 * - "rounded": transparent corners, for favicons and standard PWA icons
 * - "square":  full-bleed square, for iOS (which applies its own corner mask)
 * - "maskable": art scaled into the Android safe zone, cards bleeding to the edges
 */
export type LogoVariant = "rounded" | "square" | "maskable";

export function LogoMark({ size, variant = "rounded" }: { size: number; variant?: LogoVariant }) {
  const maskable = variant === "maskable";
  return (
    <div
      style={{
        width: size,
        height: size,
        display: "flex",
        overflow: "hidden",
        borderRadius: variant === "rounded" ? (size * LOGO_RADIUS) / 100 : 0,
        background: BRAND.cream,
      }}
    >
      <svg width={size} height={size} viewBox={maskable ? "-14 -14 128 128" : "0 0 100 100"}>
        <rect x="-30" y="-30" width="160" height="160" fill={BRAND.cream} />
        <path d={maskable ? LOGO_PATHS.violetBleed : LOGO_PATHS.violet} fill={BRAND.violet} />
        <path d={maskable ? LOGO_PATHS.blackBleed : LOGO_PATHS.black} fill={BRAND.black} />
        <path
          d={LOGO_PATHS.check}
          fill="none"
          stroke="#fff"
          strokeWidth={LOGO_CHECK_WIDTH}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </div>
  );
}
