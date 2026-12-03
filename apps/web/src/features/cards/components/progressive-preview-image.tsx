import type { CSSProperties } from "react";

import { cn } from "@/lib/utils";

export function ProgressivePreviewImage({
  thumbnailUrl,
  fullUrl,
  fullLoaded,
  onThumbnailError,
  onFullLoad,
  className,
  style,
}: {
  thumbnailUrl: string;
  fullUrl: string | null;
  fullLoaded: boolean;
  onThumbnailError: () => void;
  onFullLoad: () => void;
  className?: string;
  style?: CSSProperties;
}) {
  return (
    <div className="relative">
      <img
        src={thumbnailUrl}
        alt=""
        style={style}
        className={cn("w-full shadow-lg", className)}
        onError={onThumbnailError}
      />
      {fullUrl && (
        <img
          src={fullUrl}
          alt=""
          onLoad={onFullLoad}
          style={style}
          className={cn(
            "absolute inset-0 w-full shadow-lg transition-opacity duration-150",
            fullLoaded ? "opacity-100" : "opacity-0",
            className,
          )}
        />
      )}
    </div>
  );
}
