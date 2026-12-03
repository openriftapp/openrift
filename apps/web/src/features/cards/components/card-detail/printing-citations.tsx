import type { PrintingCitation } from "@openrift/shared/types/catalog";
import { LinkIcon } from "lucide-react";

import { BrandGlyph } from "@/components/ui/brand-glyph";
import { ExternalAnchor } from "@/components/ui/external-anchor";
import { BulletItem, BulletList } from "@/features/cards/components/bullet-list";
import { sourceBrand } from "@/features/cards/lib/source-brand";

export function CitationEntry({ citation }: { citation: PrintingCitation }) {
  const glyph = (
    <BrandGlyph
      icon={sourceBrand(citation.sourceUrl)}
      fallback={LinkIcon}
      className="size-3.5 translate-y-0.5"
    />
  );

  if (citation.sourceUrl === null) {
    return (
      <span className="text-muted-foreground flex min-w-0 gap-1.5">
        {glyph}
        <span className="min-w-0">{citation.label}</span>
      </span>
    );
  }

  return (
    <ExternalAnchor
      href={citation.sourceUrl}
      className="hover:text-foreground flex min-w-0 gap-1.5"
    >
      {glyph}
      <span className="min-w-0 underline decoration-dotted underline-offset-2">
        {citation.label}
      </span>
    </ExternalAnchor>
  );
}

export function PrintingCitationList({
  citations,
  bullets = true,
}: {
  citations: readonly PrintingCitation[];
  bullets?: boolean;
}) {
  const [first, ...rest] = citations;
  if (!first) {
    return null;
  }
  if (rest.length === 0) {
    return <CitationEntry citation={first} />;
  }
  return (
    <BulletList>
      {citations.map((citation) => (
        <BulletItem key={citation.id} bullet={bullets}>
          <CitationEntry citation={citation} />
        </BulletItem>
      ))}
    </BulletList>
  );
}
