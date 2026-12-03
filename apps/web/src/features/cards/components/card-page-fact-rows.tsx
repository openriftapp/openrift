import { BOOSTERS } from "@openrift/shared/boosters/definitions";
import { errataForLanguage } from "@openrift/shared/errata";
import { formatMonth } from "@openrift/shared/format-date";
import { cardBansFor, standardSetLegality } from "@openrift/shared/format-legality";
import type { CardDetailResponse } from "@openrift/shared/types/api/catalog";
import type { CardErrata, Printing } from "@openrift/shared/types/catalog";
import { isBaseBanFormat } from "@openrift/shared/well-known";
import { Link } from "@tanstack/react-router";
import { TriangleAlertIcon } from "lucide-react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Callout } from "@/components/ui/callout";
import { DefinitionItem, DefinitionList } from "@/components/ui/definition-list";
import { ExternalAnchor } from "@/components/ui/external-anchor";
import { TextLink } from "@/components/ui/text-link";
import { BoosterFoundInLine } from "@/features/boosters/components/booster-found-in-line";
import { BulletItem, BulletList } from "@/features/cards/components/bullet-list";
import { PrintingCitationList } from "@/features/cards/components/card-detail/printing-citations";
import { CardText } from "@/features/cards/components/card-text";
import { MarkerBadges } from "@/features/cards/components/marker-badges";
import { ChannelLink } from "@/features/cards/components/printing-channel-cell";
import { errataEntryAnchor } from "@/features/cards/lib/errata-list";
import { setLegalityText } from "@/features/cards/lib/set-legality-text";
import { useDomainColors } from "@/hooks/use-domain-colors";
import { useViewerLegality } from "@/hooks/use-viewer-legality";
import { getDomainGradientStyle } from "@/lib/domain";
import { m } from "@/paraglide/messages.js";

type DetailProduct = CardDetailResponse["products"][number];

type DetailBooster = CardDetailResponse["boosters"][number];

export function CardPageFactRows({
  card,
  printing,
  products,
  boosters,
  sets,
}: {
  card: CardDetailResponse["card"];
  printing: Printing;
  products: DetailProduct[];
  boosters: DetailBooster[];
  sets: CardDetailResponse["sets"];
}) {
  const domainColors = useDomainColors();
  const errata = errataForLanguage(card.errata, printing.language);
  const legality = useViewerLegality();
  const viewerBans = cardBansFor({ ...card, upcomingBans: [] }, legality);
  const bans = [...viewerBans.bans, ...viewerBans.upcomingBans];
  const hasBaseBan = bans.some((ban) => isBaseBanFormat(ban.formatId));
  const setStatusText = setLegalityText(standardSetLegality(card, legality));
  return (
    <DefinitionList className="grid-cols-[6rem_minmax(0,1fr)] gap-y-4">
      {printing.printedRulesText && (
        <DefinitionItem label={m.card_detail_row_rules()}>
          <p className="text-muted-foreground">
            <CardText text={errata?.correctedRulesText ?? printing.printedRulesText} />
          </p>
        </DefinitionItem>
      )}
      {printing.printedEffectText && (
        <DefinitionItem label={m.card_detail_row_effect()}>
          <div
            className="rounded-md px-2 py-1.5"
            style={getDomainGradientStyle(card.domains, "18", domainColors)}
          >
            <p className="text-muted-foreground">
              <CardText text={errata?.correctedEffectText ?? printing.printedEffectText} />
            </p>
          </div>
        </DefinitionItem>
      )}
      {printing.flavorText && (
        <DefinitionItem label={m.card_detail_row_flavor()}>
          <p className="text-muted-foreground/70 italic">{printing.flavorText}</p>
        </DefinitionItem>
      )}
      {printing.markers.length > 0 && (
        <DefinitionItem label={m.card_detail_notes_promo()}>
          <MarkerBadges markers={printing.markers} />
        </DefinitionItem>
      )}
      <FoundInRow printing={printing} products={products} boosters={boosters} sets={sets} />
      <SourcesRow printing={printing} />
      {printing.comment && (
        <DefinitionItem label={m.card_detail_notes_note()}>
          <p className="text-muted-foreground italic">{printing.comment}</p>
        </DefinitionItem>
      )}
      {errata && <ErrataRow errata={errata} printing={printing} />}
      {setStatusText && (
        <DefinitionItem label={m.card_detail_row_legality()}>
          <p>{setStatusText}</p>
        </DefinitionItem>
      )}
      {bans.length > 0 && (
        <DefinitionItem label={m.card_detail_row_bans()}>
          <Alert variant="destructive" className="space-y-1.5">
            {bans.map((ban) => (
              <div key={ban.formatId}>
                <AlertTitle>
                  {m.card_detail_ban_title({ format: ban.formatName, date: ban.bannedAt })}
                </AlertTitle>
                {ban.reason && <AlertDescription className="mt-0.5">{ban.reason}</AlertDescription>}
                {!hasBaseBan && (
                  <AlertDescription className="mt-0.5">
                    {m.card_detail_ban_other_format({ format: ban.formatName })}
                  </AlertDescription>
                )}
              </div>
            ))}
          </Alert>
        </DefinitionItem>
      )}
    </DefinitionList>
  );
}

function ErrataRow({ errata, printing }: { errata: CardErrata; printing: Printing }) {
  const hasRulesDiff =
    errata.correctedRulesText &&
    printing.printedRulesText &&
    errata.correctedRulesText !== printing.printedRulesText;
  const hasEffectDiff =
    errata.correctedEffectText &&
    printing.printedEffectText &&
    errata.correctedEffectText !== printing.printedEffectText;

  if (!hasRulesDiff && !hasEffectDiff) {
    return null;
  }

  const sourceLabel = errata.effectiveDate
    ? `${errata.source}, ${formatMonth(errata.effectiveDate)}`
    : errata.source;

  return (
    <DefinitionItem label={m.card_detail_errata_label()}>
      <Alert variant="warning">
        <TriangleAlertIcon className="size-3.5 shrink-0" />
        <AlertTitle className="font-semibold">
          {errata.sourceUrl ? (
            <TextLink variant="dotted" render={<ExternalAnchor href={errata.sourceUrl} />}>
              {sourceLabel}
            </TextLink>
          ) : (
            <span>{sourceLabel}</span>
          )}
          {" · "}
          <TextLink
            variant="muted"
            render={
              <Link to="/errata" hash={errataEntryAnchor(printing.card.slug, errata.language)} />
            }
          >
            {m.card_detail_errata_all()}
          </TextLink>
        </AlertTitle>
        {hasRulesDiff && (
          <AlertDescription className="mt-1.5">
            <span className="text-muted-foreground/60 mr-1 text-xs font-medium">
              {m.card_detail_errata_original_rules()}
            </span>
            <CardText text={printing.printedRulesText ?? ""} />
          </AlertDescription>
        )}
        {hasEffectDiff && (
          <AlertDescription className="mt-1.5">
            <span className="text-muted-foreground/60 mr-1 text-xs font-medium">
              {m.card_detail_errata_original_effect()}
            </span>
            <CardText text={printing.printedEffectText ?? ""} />
          </AlertDescription>
        )}
      </Alert>
    </DefinitionItem>
  );
}

/** "Found in": every sealed thing this printing came in, as one list. */
function FoundInRow({
  printing,
  products,
  boosters,
  sets,
}: {
  printing: Printing;
  products: DetailProduct[];
  boosters: DetailBooster[];
  sets: CardDetailResponse["sets"];
}) {
  const setNames = new Map(sets.map((set) => [set.slug, set.name]));
  const entries = [
    ...boosters.map((row) => ({
      key: `booster-${row.booster}-${row.slot}`,
      node: (
        <BoosterFoundInLine
          row={row}
          language={printing.language}
          setName={setNames.get(BOOSTERS[row.booster]?.set ?? "") ?? row.booster}
        />
      ),
    })),
    ...products.map((product) => ({
      key: `product-${product.slug}`,
      node: <ProductLink product={product} />,
    })),
    ...printing.distributionChannels.map((link, index) => ({
      key: `channel-${link.channel.id}-${index}`,
      node: <ChannelLink link={link} language={printing.language} />,
    })),
  ];
  const [firstEntry, ...otherEntries] = entries;
  if (!firstEntry) {
    return null;
  }
  return (
    <DefinitionItem label={m.card_detail_row_found_in()}>
      <Callout variant="inset">
        {otherEntries.length === 0 ? (
          firstEntry.node
        ) : (
          <BulletList>
            {entries.map((entry) => (
              <BulletItem key={entry.key}>{entry.node}</BulletItem>
            ))}
          </BulletList>
        )}
      </Callout>
    </DefinitionItem>
  );
}

/** "Confirmed by": where the claims about this printing come from. */
function SourcesRow({ printing }: { printing: Printing }) {
  const citations = printing.citations ?? [];
  if (citations.length === 0) {
    return null;
  }
  return (
    <DefinitionItem label={m.card_detail_notes_confirmed_by()}>
      <Callout variant="inset">
        <PrintingCitationList citations={citations} />
      </Callout>
    </DefinitionItem>
  );
}

function ProductLink({ product }: { product: { slug: string; name: string; quantity: number } }) {
  return (
    <Link
      to="/products/$slug"
      params={{ slug: product.slug }}
      className="hover:text-foreground block min-w-0 flex-1"
    >
      <span className="text-muted-foreground">{product.quantity}&times; </span>
      <span className="font-semibold underline decoration-dotted underline-offset-2">
        {product.name}
      </span>
    </Link>
  );
}
