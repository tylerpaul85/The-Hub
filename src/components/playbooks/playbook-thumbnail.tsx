import logo from "@/assets/msreg-logo.png";

interface PlaybookThumbnailProps {
  title?: string;
  category?: string;
  thumbnailUrl?: string | null;
  className?: string;
  size?: "sm" | "md" | "lg";
}

export function PlaybookThumbnail({
  title,
  category,
  thumbnailUrl,
  className = "",
  size = "md",
}: PlaybookThumbnailProps) {
  if (thumbnailUrl) {
    return (
      <div
        className={`relative overflow-hidden rounded-lg border border-border bg-black/60 aspect-video shrink-0 ${className}`}
      >
        <img
          src={thumbnailUrl}
          alt={title || "Playbook Thumbnail"}
          className="w-full h-full object-cover object-center"
        />
      </div>
    );
  }

  // High-end branded card matching the MSREG video thumbnail from the screenshot
  const isSm = size === "sm";
  const isLg = size === "lg";

  return (
    <div
      className={`relative overflow-hidden rounded-lg border border-border bg-surface-1 aspect-video shrink-0 flex flex-col items-center justify-center p-2.5 sm:p-3 select-none group/thumb ${className}`}
    >
      

      

      {/* Centered MSREG Logo */}
      <div className="relative z-10 flex flex-col items-center justify-center text-center max-w-[85%]">
        <img
          src={logo}
          alt="Matt Smith Real Estate Group"
          className={`object-contain filter contrast-125 brightness-110 transition-transform duration-150 ${
            isSm ? "h-6 max-w-[90px]" : isLg ? "h-12 max-w-[170px]" : "h-8 sm:h-9 max-w-[130px]"
          }`}
        />
      </div>

      {/* Subtle bottom badge */}
      {category && (
        <div className="absolute bottom-1.5 left-2 right-2 flex items-center justify-between text-xs font-semibold text-muted-foreground">
          <span className="truncate max-w-[80%]">{category}</span>
          <span className="text-accent tabular-nums text-xs">MSREG</span>
        </div>
      )}
    </div>
  );
}
