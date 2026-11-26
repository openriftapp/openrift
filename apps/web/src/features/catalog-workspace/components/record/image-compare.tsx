import { useState } from "react";

import { Pressable } from "@/components/ui/pressable";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { ImageZoom } from "@/features/admin/components/candidate-cell-display";
import { PrintingImageBox } from "@/features/admin/components/printing-image-box";

export type CompareMode = "side" | "flip";

export function CompareModeToggle({
  mode,
  onChange,
}: {
  mode: CompareMode;
  onChange: (mode: CompareMode) => void;
}) {
  return (
    <ToggleGroup
      variant="outline"
      size="sm"
      spacing={0}
      aria-label="Compare"
      value={[mode]}
      onValueChange={([next]) => {
        if (next === "side" || next === "flip") {
          onChange(next);
        }
      }}
    >
      <ToggleGroupItem value="side">Side by side</ToggleGroupItem>
      <ToggleGroupItem value="flip">Flip</ToggleGroupItem>
    </ToggleGroup>
  );
}

export function ZoomableImage({
  url,
  alt,
  className,
  landscape,
}: {
  url: string | null;
  alt: string;
  className?: string;
  landscape: boolean;
}) {
  const box = <PrintingImageBox url={url} alt={alt} className={className} landscape={landscape} />;
  return url === null ? (
    box
  ) : (
    <ImageZoom url={url} alt={alt} className="flex">
      {box}
    </ImageZoom>
  );
}

export function CompareImage({
  url,
  otherUrl,
  label,
  otherLabel,
  mode,
  className,
  landscape,
}: {
  url: string | null;
  otherUrl: string | null;
  label: string;
  otherLabel: string;
  mode: CompareMode;
  className?: string;
  landscape: boolean;
}) {
  const [showsOther, setShowsOther] = useState(false);
  if (mode === "side") {
    return <ZoomableImage url={url} alt={label} className={className} landscape={landscape} />;
  }
  return (
    <Pressable
      aria-label={`Flip between ${label} and ${otherLabel}`}
      className="relative block w-full"
      onClick={() => setShowsOther(!showsOther)}
    >
      <PrintingImageBox
        url={showsOther ? otherUrl : url}
        alt={showsOther ? otherLabel : label}
        className={className}
        landscape={landscape}
      />
      <span className="bg-background/85 absolute top-2 left-2 rounded-md px-2 py-0.5 text-sm">
        {showsOther ? otherLabel : label} · click to flip
      </span>
    </Pressable>
  );
}
