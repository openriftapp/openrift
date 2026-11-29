import type {
  CandidatePrintingResponse,
  ProviderSettingResponse,
} from "@openrift/shared/types/api/admin";
import { useState } from "react";

import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ImageZoom } from "@/features/admin/components/candidate-cell-display";
import {
  deduplicateSourceImages,
  sortByProviderOrder,
} from "@/features/admin/components/card-detail-shared";
import { useLoadedImageSize } from "@/features/admin/hooks/use-loaded-image-size";

export function ImagePreview({ url, alt }: { url: string | null; alt: string }) {
  const { size, onLoad } = useLoadedImageSize(url);
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const imgError = url !== null && failedUrl === url;
  const resolution = size === null ? null : `${size.width}×${size.height}`;

  return (
    <div className="relative">
      {url && !imgError ? (
        <ImageZoom url={url} alt={alt} className="block">
          <img
            src={url}
            alt={alt}
            className="w-full rounded-md border object-contain"
            onLoad={onLoad}
            onError={() => setFailedUrl(url)}
          />
        </ImageZoom>
      ) : url && imgError ? (
        <a
          href={url}
          target="_blank"
          rel="noreferrer"
          className="bg-muted/30 text-muted-foreground hover:bg-muted/50 aspect-card flex w-full items-center justify-center rounded-md border"
        >
          Failed to load — click to open
        </a>
      ) : (
        <div className="text-muted-foreground aspect-card flex w-full items-center justify-center rounded-md border">
          No image
        </div>
      )}
      {resolution && !imgError && (
        <span className="absolute right-1.5 bottom-1.5 rounded-md bg-black/60 px-1.5 py-0.5 text-white">
          {resolution}
        </span>
      )}
    </div>
  );
}

export function GroupImagePreview({
  sources,
  providerLabels,
  providerSettings,
}: {
  sources: CandidatePrintingResponse[];
  providerLabels: Record<string, string>;
  providerSettings: ProviderSettingResponse[];
}) {
  const sourceImages = deduplicateSourceImages(sources, providerLabels);
  sourceImages.sort((a, b) => sortByProviderOrder(providerSettings)(a.source, b.source));

  const [selectedId, setSelectedId] = useState<string | null>(
    () => sourceImages[0]?.candidatePrintingId ?? null,
  );
  const firstSourceImage = sourceImages.at(0);
  if (!firstSourceImage) {
    return null;
  }

  const selected =
    sourceImages.find((si) => si.candidatePrintingId === selectedId) ?? firstSourceImage;

  return (
    <div className="w-full max-w-96 shrink-0 space-y-2">
      <Tabs
        value={selected.candidatePrintingId}
        onValueChange={(value) => {
          setSelectedId(value as string);
        }}
      >
        <TabsList variant="line" className="h-auto flex-wrap">
          {sourceImages.map((si) => (
            <TabsTrigger key={si.candidatePrintingId} value={si.candidatePrintingId}>
              {si.source}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>

      <ImagePreview url={selected.url} alt="source" />
      <a
        href={selected.url}
        target="_blank"
        rel="noreferrer"
        className="text-muted-foreground hover:text-foreground block truncate"
        title={selected.url}
      >
        {selected.url}
      </a>
    </div>
  );
}
