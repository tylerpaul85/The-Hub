import type { CSSProperties } from "react";
import logo from "@/assets/msreg-logo.png";
import { cn } from "@/lib/utils";

/**
 * The logo file is white artwork in a square with wide margins. Using it as a
 * mask lets it take the surrounding text colour, so it reads in both themes,
 * and lets us crop to the house alone where the full lockup would be illegible.
 */
const CROPS = {
  full: { aspectRatio: "700 / 460", maskSize: "126.3%", maskPosition: "41% 51%" },
  mark: { aspectRatio: "640 / 185", maskSize: "138.1%", maskPosition: "44% 31.5%" },
} as const;

export function BrandLogo({
  variant = "full",
  className,
  label = "Matt Smith Real Estate Group",
}: {
  variant?: keyof typeof CROPS;
  className?: string;
  label?: string;
}) {
  const crop = CROPS[variant];
  const style: CSSProperties = {
    aspectRatio: crop.aspectRatio,
    maskImage: `url("${logo}")`,
    WebkitMaskImage: `url("${logo}")`,
    maskSize: crop.maskSize,
    WebkitMaskSize: crop.maskSize,
    maskPosition: crop.maskPosition,
    WebkitMaskPosition: crop.maskPosition,
    maskRepeat: "no-repeat",
    WebkitMaskRepeat: "no-repeat",
  };
  return (
    <span
      role="img"
      aria-label={label}
      className={cn("inline-block shrink-0 bg-current text-foreground", className)}
      style={style}
    />
  );
}
