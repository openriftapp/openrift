import { hasFieldValue } from "@openrift/shared/catalog-field-compare";

import { ExternalAnchor } from "@/components/ui/external-anchor";
import { HoverCard, HoverCardContent, HoverCardTrigger } from "@/components/ui/hover-card";
import { ImgWithFallback } from "@/components/ui/img-with-fallback";
import type { FieldDef } from "@/features/admin/components/candidate-field-defs";
import { resolveLabel } from "@/features/admin/components/candidate-field-defs";
import { reviewImageSrc } from "@/features/admin/lib/review-image-src";
import { FilterIcon } from "@/features/cards/components/filter-icon";
import type { DiffSegment } from "@/lib/text-diff";

export function DiffText({
  segments,
  side = "proposed",
}: {
  segments: DiffSegment[];
  side?: "current" | "proposed";
}) {
  return (
    <>
      {segments.map((seg, i) => {
        if (seg.type === (side === "proposed" ? "removed" : "added")) {
          return null;
        }
        if (seg.type === "removed") {
          return (
            <mark key={i} className="bg-destructive-soft text-destructive">
              {seg.text}
            </mark>
          );
        }
        if (seg.type === "added") {
          return (
            <mark key={i} className="bg-warning-soft text-warning">
              {seg.text}
            </mark>
          );
        }
        return seg.text;
      })}
    </>
  );
}

export function renderLabeledValue(field: FieldDef, value: unknown): React.ReactNode {
  const label = resolveLabel(field, value);
  const iconCategory = field.iconCategory;
  if (!iconCategory || !hasFieldValue(value)) {
    return label;
  }
  const values = Array.isArray(value) ? value.map(String) : [String(value)];
  return (
    <span className="inline-flex items-center gap-1">
      {values.map((v) => (
        <FilterIcon key={v} category={iconCategory} value={v} className="size-4 shrink-0" />
      ))}
      {label}
    </span>
  );
}

export function ImageZoom({
  url,
  alt,
  className,
  title,
  children,
}: {
  url: string;
  alt: string;
  className?: string;
  title?: string;
  children: React.ReactNode;
}) {
  return (
    <HoverCard>
      <HoverCardTrigger
        render={<ExternalAnchor href={url} />}
        className={className}
        title={title}
        onClick={(e: React.MouseEvent) => e.stopPropagation()}
      >
        {children}
      </HoverCardTrigger>
      <ImageZoomContent src={reviewImageSrc(url)} alt={alt} />
    </HoverCard>
  );
}

function ImageZoomContent({ src, alt }: { src: string; alt: string }) {
  return (
    <HoverCardContent side="right" className="w-auto p-1">
      <ImgWithFallback
        src={src}
        alt={alt}
        className="max-h-[80vh] max-w-[40vw] rounded-md object-contain"
        fallback={<span className="text-muted-foreground block p-2">Image failed to load</span>}
      />
    </HoverCardContent>
  );
}

export function ImageUrlCell({ url, alt }: { url: string; alt: string }) {
  return (
    <ImageZoom
      url={url}
      alt={alt}
      className="text-info hover:text-info/80 block truncate underline"
      title={url}
    >
      {url}
    </ImageZoom>
  );
}
