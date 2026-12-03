import { imageUrl } from "@openrift/shared/image-url";
import type { ReactNode } from "react";

import { Card } from "@/components/ui/card";
import { ImgWithFallback } from "@/components/ui/img-with-fallback";
import { useDomainColors } from "@/hooks/use-domain-colors";
import { deckGlowStyle } from "@/lib/domain";
import { cn } from "@/lib/utils";

/** The crop is pulled toward the top third, where the character sits on every Riftbound legend. */
export function MetaHeroArt({
  imageId,
  alt,
  fullWidthOnPhone = false,
}: {
  imageId: string | null;
  alt: string;
  fullWidthOnPhone?: boolean;
}) {
  if (imageId === null) {
    return null;
  }
  return (
    <div
      className={cn(
        "pointer-events-none absolute inset-y-0 right-0 overflow-hidden sm:w-2/5",
        fullWidthOnPhone ? "w-full" : "w-1/2",
      )}
    >
      <ImgWithFallback
        src={imageUrl(imageId, "400w")}
        alt={alt}
        draggable={false}
        className="h-full w-full object-cover"
        style={{ objectPosition: "50% 18%" }}
        fallback={null}
      />
      <div className="from-card via-card/85 absolute inset-0 bg-linear-to-r to-transparent to-70%" />
      {fullWidthOnPhone && <div className="bg-card/55 absolute inset-0 sm:hidden" />}
      <div className="from-card absolute inset-0 bg-linear-to-t from-0% to-transparent to-35% sm:hidden" />
    </div>
  );
}

export function MetaHeroCard({
  domains,
  imageId,
  alt,
  children,
}: {
  domains: readonly string[];
  imageId: string | null;
  alt: string;
  children: ReactNode;
}) {
  const domainColors = useDomainColors();
  return (
    <Card className="relative gap-0 py-0">
      <div aria-hidden className="absolute inset-0" style={deckGlowStyle(domains, domainColors)} />
      <MetaHeroArt imageId={imageId} alt={alt} fullWidthOnPhone />
      <div className="relative flex flex-col gap-3 p-4 sm:p-5 sm:pr-[38%]">{children}</div>
    </Card>
  );
}
