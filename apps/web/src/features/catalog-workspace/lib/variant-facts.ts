import { enumLabel } from "@openrift/shared/enum-label";
import type { AdminPrintingResponse } from "@openrift/shared/types/api/admin";
import { WellKnown } from "@openrift/shared/well-known";

import { adminPrintingCode } from "@/features/admin/lib/face-rows";
import type { PrintingValueLabels } from "@/features/admin/lib/field-value-text";

interface VariantRow {
  markerSlugs: readonly string[];
  artVariant?: string;
  isSigned?: boolean;
  isOvernumbered?: boolean;
  size?: string;
}

type VariantLabels = Pick<PrintingValueLabels, "markers" | "artVariants" | "cardSizes">;

export function variantExtras(row: VariantRow, labels: VariantLabels): string[] {
  return [
    ...row.markerSlugs.map((slug) => enumLabel(labels.markers, slug)),
    row.artVariant !== undefined && row.artVariant !== WellKnown.artVariant.NORMAL
      ? enumLabel(labels.artVariants, row.artVariant)
      : null,
    row.isSigned === true ? "Signed" : null,
    row.isOvernumbered === true ? "Overnumbered" : null,
    row.size !== undefined && row.size !== WellKnown.cardSize.STANDARD
      ? enumLabel(labels.cardSizes, row.size)
      : null,
  ].filter((part) => part !== null);
}

type AdminLabelLabels = VariantLabels & Pick<PrintingValueLabels, "finishes">;

export function adminPrintingLabel(
  printing: AdminPrintingResponse,
  labels: AdminLabelLabels,
): string {
  return [
    adminPrintingCode(printing),
    ...(printing.language === WellKnown.language.EN ? [] : [printing.language]),
    ...adminPrintingDetails(printing, labels),
  ].join(" · ");
}

export function adminPrintingDetails(
  printing: AdminPrintingResponse,
  labels: AdminLabelLabels,
): string[] {
  return [
    ...(printing.finish === WellKnown.finish.NORMAL
      ? []
      : [enumLabel(labels.finishes, printing.finish)]),
    ...variantExtras(printing, labels),
  ];
}
