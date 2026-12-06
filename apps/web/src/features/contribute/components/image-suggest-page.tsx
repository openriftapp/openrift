import { enumLabel } from "@openrift/shared/enum-label";
import { printingOnSide } from "@openrift/shared/printing-side";
import { WellKnown } from "@openrift/shared/well-known";
import { useSuspenseQuery } from "@tanstack/react-query";
import { notFound, getRouteApi } from "@tanstack/react-router";

import { cardDetailQueryOptions } from "@/features/cards/lib/card-detail-queries";
import { printingName } from "@/features/cards/lib/card-meta";
import {
  ContributeBackToCard,
  ContributeFormFrame,
} from "@/features/contribute/components/contribute-form-frame";
import { ImageSuggestForm } from "@/features/contribute/components/image-suggest-form";
import { useEnumOrders, useLanguageLabels } from "@/hooks/use-enums";
import { m } from "@/paraglide/messages.js";

const routeApi = getRouteApi(
  "/_app/_authenticated/contribute_/card_/$cardSlug_/printing_/$printingId_/image",
);

export function ImageSuggestPage() {
  const { cardSlug, printingId } = routeApi.useParams();
  const { side } = routeApi.useSearch();
  const { data } = useSuspenseQuery(cardDetailQueryOptions(cardSlug));
  const { labels } = useEnumOrders();
  const languageLabels = useLanguageLabels();
  const printing = printingOnSide(data.printings, printingId, side);
  if (!printing) {
    throw notFound();
  }
  const set = data.sets.find((s) => s.id === printing.setId);
  const setSlug = set?.slug ?? "";
  const setName = set?.name ?? "";

  return (
    <ContributeFormFrame
      title={
        printing.images.length > 0
          ? m.contribute_page_suggest_better_image_title()
          : m.contribute_page_suggest_image_title()
      }
      back={<ContributeBackToCard cardSlug={cardSlug} />}
      lead={
        <>
          {m.contribute_page_suggest_image_for()}{" "}
          <span className="text-foreground font-medium">{printingName(printing, data.card)}</span> ·{" "}
          {[
            printing.publicCode,
            setName,
            enumLabel(languageLabels, printing.language),
            enumLabel(labels.finishes, printing.finish),
            printing.artVariant === WellKnown.artVariant.NORMAL
              ? null
              : enumLabel(labels.artVariants, printing.artVariant),
            ...printing.markers.map((marker) => marker.label),
            printing.isSigned ? m.contribute_field_signed() : null,
          ]
            .filter((fact) => fact !== null && fact !== "")
            .join(" · ")}
        </>
      }
    >
      <ImageSuggestForm
        key={printingId}
        card={data.card}
        printing={printing}
        setSlug={setSlug}
        setName={setName}
      />
    </ContributeFormFrame>
  );
}
