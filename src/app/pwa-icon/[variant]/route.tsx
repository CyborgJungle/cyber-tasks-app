import { ImageResponse } from "next/og";
import { LogoMark, type LogoVariant } from "@/lib/logo";

const VARIANTS: Record<string, { size: number; variant: LogoVariant }> = {
  "192.png": { size: 192, variant: "rounded" },
  "512.png": { size: 512, variant: "rounded" },
  "maskable-512.png": { size: 512, variant: "maskable" },
};

export function generateStaticParams() {
  return Object.keys(VARIANTS).map((variant) => ({ variant }));
}

export async function GET(_req: Request, { params }: { params: Promise<{ variant: string }> }) {
  const { variant } = await params;
  const v = VARIANTS[variant];
  if (!v) return new Response("Not found", { status: 404 });
  return new ImageResponse(<LogoMark size={v.size} variant={v.variant} />, { width: v.size, height: v.size });
}
