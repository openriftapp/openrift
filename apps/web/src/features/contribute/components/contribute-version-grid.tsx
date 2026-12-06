import { enumLabel } from "@openrift/shared/enum-label";
import { EMPTY_PRICE_LOOKUP } from "@openrift/shared/price-lookup";
import type { Printing } from "@openrift/shared/types/catalog";

import { Heading } from "@/components/heading";
import { LanguageChip } from "@/components/language-chip";
import { CardThumbnail } from "@/features/cards/components/card-thumbnail";
import { useCardThumbnailDisplayWith } from "@/features/cards/hooks/use-card-thumbnail-display";
import { useLanguageLabels } from "@/hooks/use-enums";

const VERSION_SIZES =
  "(min-width: 1024px) 180px, (min-width: 640px) calc((100vw - 56px) / 3 - 12px), calc((100vw - 40px) / 2 - 12px)";

/** A card's versions as catalog tiles, one section per language. */
export function ContributeVersionGrid({
  printings,
  onPick,
  hrefOf,
  selectedKey,
  keyOf,
  sideOnly,
}: {
  printings: readonly Printing[];
  onPick: (printing: Printing) => void;
  hrefOf?: (printing: Printing) => string;
  selectedKey?: string | null;
  keyOf: (printing: Printing) => string;
  sideOnly?: boolean;
}) {
  const display = useCardThumbnailDisplayWith(EMPTY_PRICE_LOOKUP);
  const languageLabels = useLanguageLabels();
  return (
    <div className="flex flex-col gap-6">
      {[...Map.groupBy(printings, (printing) => printing.language)].map(([language, group]) => (
        <section key={language} className="flex flex-col gap-3">
          <Heading level={3} className="flex items-center gap-2">
            <LanguageChip code={language} />
            {enumLabel(languageLabels, language)}
          </Heading>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {group.map((printing) => (
              <CardThumbnail
                key={keyOf(printing)}
                printing={printing}
                onClick={() => onPick(printing)}
                href={hrefOf?.(printing)}
                selected={selectedKey === keyOf(printing)}
                pressed={hrefOf === undefined ? selectedKey === keyOf(printing) : undefined}
                suggestImage={false}
                showImages
                display={display}
                view="printings"
                banDisplay="none"
                sizes={VERSION_SIZES}
                sideOnly={sideOnly}
              />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
