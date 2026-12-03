import { ExternalAnchor } from "@/components/ui/external-anchor";
import type { SourceMappingConfig } from "@/features/admin/lib/price-mappings-types";

export function ProductLink({
  config,
  externalId,
  language,
  children,
}: {
  config: SourceMappingConfig;
  externalId: number;
  language?: string | null;
  children: React.ReactNode;
}) {
  return (
    <ExternalAnchor
      href={config.productUrl(externalId, language)}
      className="decoration-muted-foreground/50 hover:decoration-foreground underline underline-offset-2"
      onClick={(e) => e.stopPropagation()}
    >
      {children}
    </ExternalAnchor>
  );
}
