import { enumLabel } from "@openrift/shared/enum-label";
import { formatPrintingCode } from "@openrift/shared/printing-code";
import { WellKnown } from "@openrift/shared/well-known";

import { LanguageChip } from "@/components/language-chip";
import { AdminCardThumb } from "@/features/admin/components/admin-card-thumb";
import { PrintingVariantLabel } from "@/features/cards/components/printing-label";
import { useValueLabels } from "@/features/catalog-workspace/hooks/use-value-labels";
import type {
  DraftFaceFields,
  ExistingDraftFace,
} from "@/features/catalog-workspace/lib/creation-draft";
import { useEnumOrders } from "@/hooks/use-enums";

function FaceVariantLine({ fields }: { fields: DraftFaceFields }) {
  const { markers } = useValueLabels();
  const { labels } = useEnumOrders();
  const code = fields.codeTba
    ? "Code TBA"
    : formatPrintingCode(fields.publicCode || fields.shortCode);
  return (
    <span className="flex min-w-0 items-center gap-1 text-xs">
      {fields.language.length > 0 && <LanguageChip code={fields.language} />}
      <PrintingVariantLabel
        printing={{
          language: fields.language,
          artVariant: fields.artVariant || WellKnown.artVariant.NORMAL,
          finish: fields.finish,
          size: WellKnown.cardSize.STANDARD,
          isSigned: fields.isSigned,
          isOvernumbered: fields.isOvernumbered,
          markers: fields.markerSlugs.map((slug) => ({ slug, label: enumLabel(markers, slug) })),
        }}
        hideLanguage
        fallback={enumLabel(labels.finishes, fields.finish)}
        code={<span className="text-muted-foreground font-mono">{code}</span>}
      />
    </span>
  );
}

export function FaceOption({ face, showCard }: { face: ExistingDraftFace; showCard: boolean }) {
  return (
    <span className="flex min-w-0 items-center gap-2 text-left">
      <AdminCardThumb
        url={face.imageUrl}
        cardType={face.cardType}
        rarity={face.fields.rarity}
        variant="120w"
        className="h-8 shrink-0"
      />
      <span className="flex min-w-0 flex-col">
        {showCard && <span className="truncate font-medium">{face.cardName}</span>}
        <FaceVariantLine fields={face.fields} />
      </span>
    </span>
  );
}
