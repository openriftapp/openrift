import { deckIdentityLabels, legendDisplayName } from "@openrift/shared/card-name";
import type { DeckViolation } from "@openrift/shared/deck-rules";
import type { DeckFormat } from "@openrift/shared/types/enums";
import type { Marketplace } from "@openrift/shared/types/pricing";
import { Link } from "@tanstack/react-router";
import {
  BoxIcon,
  CheckCircle2Icon,
  CopyIcon,
  HandHeartIcon,
  LockIcon,
  LogInIcon,
  PackageSearchIcon,
} from "lucide-react";

import { ArtBandBackdrop } from "@/components/art-band-backdrop";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { DefinitionItem, DefinitionList } from "@/components/ui/definition-list";
import { ImgWithFallback } from "@/components/ui/img-with-fallback";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Pressable } from "@/components/ui/pressable";
import { textLinkVariants } from "@/components/ui/text-link";
import { DomainIcon } from "@/features/cards/components/domain-icon";
import { CARD_BORDER_RADIUS } from "@/features/cards/lib/card-grid-constants";
import type { CardOpenTarget } from "@/features/cards/lib/card-row-interactions";
import { DeckDomainBar } from "@/features/decks/components/deck-domain-bar";
import { DeckFormatBadge } from "@/features/decks/components/deck-format-badge";
import type { DeckBuilderCard } from "@/features/decks/lib/deck-builder-card";
import type { DeckOwnershipData } from "@/features/decks/lib/deck-ownership-types";
import { useSignInSearch } from "@/hooks/use-sign-in-search";
import { formatterForMarketplace } from "@/lib/format";
import { cn } from "@/lib/utils";
import { m } from "@/paraglide/messages.js";

interface DeckHeroProps {
  name: string;
  format: DeckFormat;
  violations: DeckViolation[];
  totalCards: number;
  requiredProgress: number;
  requiredTotal: number;
  legend?: DeckBuilderCard;
  champion?: DeckBuilderCard;
  getThumbnail: (cardId: string, preferredPrintingId: string | null) => string | undefined;
  /** position is percent from top; null keeps default framing, absent derives from legend. */
  cover?: { thumbnail: string; position: number | null };
  domainDistribution: { domain: string; count: number }[];
  ownershipData?: DeckOwnershipData;
  proxyCounts?: { main: number; side: number };
  hideValue?: boolean;
  marketplace: Marketplace;
  showSignIn?: boolean;
  onViewMissing?: () => void;
  onCardClick?: (card: CardOpenTarget) => void;
  onEditName?: () => void;
  /** Owner-only: the public share page never resolves one. */
  box?: { name: string; onOpen: () => void };
  byline?: React.ReactNode;
  heading?: React.ReactNode;
  lead?: React.ReactNode;
  actions?: React.ReactNode;
  footer?: React.ReactNode;
}

const NO_PROXIES = { main: 0, side: 0 };

const CHIP_CLASS =
  "inline-flex h-6 items-center gap-1 rounded-full border bg-background/60 px-2.5 text-xs backdrop-blur-sm";

function chipButtonClass(extra?: string) {
  return cn(CHIP_CLASS, "hover:bg-background/80 font-normal", extra);
}

function SubtitlePivot({
  label,
  roleLabel,
  fullName,
  card,
  onCardClick,
}: {
  label: string;
  roleLabel: string;
  fullName: string;
  card: DeckBuilderCard;
  onCardClick?: (card: CardOpenTarget) => void;
}) {
  const spokenName = `${roleLabel}: ${fullName}`;
  if (!onCardClick) {
    return (
      <span className="truncate" title={spokenName}>
        {label}
      </span>
    );
  }
  return (
    <Pressable
      onClick={() => onCardClick(card)}
      aria-label={spokenName}
      title={spokenName}
      className={cn(textLinkVariants({ variant: "muted" }), "truncate")}
    >
      {label}
    </Pressable>
  );
}

function HeroFanSlot({
  thumbnail,
  alt,
  placeholder,
  className,
}: {
  thumbnail?: string;
  alt: string;
  placeholder: string;
  className?: string;
}) {
  const placeholderBody = (
    <div
      aria-hidden="true"
      style={{ borderRadius: CARD_BORDER_RADIUS }}
      className={cn(
        "aspect-card border-muted-foreground/25 bg-background/30 flex h-20 items-center justify-center border border-dashed sm:h-28",
        className,
      )}
    >
      <span className="text-muted-foreground/70 text-2xs tracking-wide uppercase">
        {placeholder}
      </span>
    </div>
  );
  if (!thumbnail) {
    return placeholderBody;
  }
  return (
    <ImgWithFallback
      src={thumbnail}
      alt={alt}
      fallback={placeholderBody}
      style={{ borderRadius: CARD_BORDER_RADIUS }}
      // Lift via `scale` only — the slot's position rides on translate/rotate
      // classes, which a hover translate would override.
      className={cn(
        "aspect-card h-20 object-cover shadow-md sm:h-28",
        "transition-[scale,box-shadow] duration-200 hover:scale-105 hover:shadow-lg motion-reduce:transition-none motion-reduce:hover:scale-100",
        className,
      )}
      draggable={false}
    />
  );
}

export function DeckHero({
  name,
  format,
  violations,
  totalCards,
  requiredProgress,
  requiredTotal,
  legend,
  champion,
  getThumbnail,
  cover,
  domainDistribution,
  ownershipData,
  proxyCounts = NO_PROXIES,
  hideValue,
  marketplace,
  showSignIn,
  onViewMissing,
  onCardClick,
  onEditName,
  box,
  byline,
  heading,
  lead,
  actions,
  footer,
}: DeckHeroProps) {
  const signIn = useSignInSearch();
  const fmtPrice = formatterForMarketplace(marketplace);
  const legendDomains = legend?.domains ?? [];
  const hasViolations = violations.length > 0;

  const legendThumb = legend ? getThumbnail(legend.cardId, legend.preferredPrintingId) : undefined;
  const championThumb = champion
    ? getThumbnail(champion.cardId, champion.preferredPrintingId)
    : undefined;

  const legendName = legend
    ? legendDisplayName({ name: legend.cardName, types: legend.cardTypes, tags: legend.tags })
    : undefined;

  const identity = deckIdentityLabels(
    legend && { name: legend.cardName, types: legend.cardTypes, tags: legend.tags },
    champion && { name: champion.cardName },
  );

  // Ownership fraction counts required zones only (no sideboard); the
  // sideboard shortfall is named separately and must not blur into one number.
  const missingCount = ownershipData?.missingCount ?? 0;
  const borrowedCount = ownershipData?.totalBorrowed ?? 0;
  const lockedCount = ownershipData?.totalLocked ?? 0;
  const requiredZoneMissing = ownershipData?.requiredZoneMissing ?? 0;
  const sideboardMissing = ownershipData?.sideboardMissing ?? 0;
  const missingLabel =
    requiredZoneMissing > 0 && sideboardMissing > 0
      ? m.decks_overview_hero_missing_split({
          main: requiredZoneMissing,
          side: sideboardMissing,
        })
      : requiredZoneMissing > 0
        ? m.decks_overview_hero_missing({ count: requiredZoneMissing })
        : m.decks_overview_hero_missing_side({ count: sideboardMissing });
  const proxyLabel =
    proxyCounts.main > 0 && proxyCounts.side > 0
      ? m.decks_overview_hero_proxies_split(proxyCounts)
      : proxyCounts.main > 0
        ? m.decks_overview_proxy_count({ count: proxyCounts.main })
        : proxyCounts.side > 0
          ? m.decks_overview_hero_proxies_side({ count: proxyCounts.side })
          : "";
  const hasMissingValue =
    ownershipData?.missingValue !== undefined && ownershipData.missingValue > 0;
  const hasValueSplit =
    ownershipData?.mainValue !== undefined &&
    ownershipData.sideboardValue !== undefined &&
    ownershipData.sideboardValue > 0;
  // Headline prices the cheapest acceptable printing; a pinned premium
  // printing only shows here as "At shown printings" in the popover.
  const asDisplayedDiffers =
    ownershipData?.deckValue !== undefined &&
    ownershipData.asDisplayedValue !== undefined &&
    ownershipData.asDisplayedValue !== ownershipData.deckValue;
  const hasValueBreakdown = hasValueSplit || hasMissingValue || asDisplayedDiffers;

  const formatBadge = (
    <DeckFormatBadge
      format={format}
      totalCards={totalCards}
      requiredProgress={requiredProgress}
      requiredTotal={requiredTotal}
      isValid={!hasViolations}
      violations={violations}
    />
  );

  const fanSlots = (
    <>
      <HeroFanSlot
        thumbnail={legendThumb}
        alt={legendName ?? m.decks_overview_hero_legend()}
        placeholder={m.decks_overview_hero_legend()}
        className={cn(
          "absolute top-1/2 left-0 -translate-y-1/2 -rotate-6",
          actions && "h-24 sm:h-36",
        )}
      />
      <HeroFanSlot
        thumbnail={championThumb}
        alt={champion?.cardName ?? m.decks_overview_hero_champion()}
        placeholder={m.decks_overview_hero_champion()}
        className={cn(
          "absolute top-1/2 right-0 -translate-y-1/2 rotate-6",
          actions && "h-24 sm:h-36",
        )}
      />
    </>
  );

  const backdropThumb = cover?.thumbnail ?? legendThumb;
  const hasBanner = backdropThumb !== undefined && backdropThumb !== "";

  return (
    <Card className="relative gap-0 py-0">
      <ArtBandBackdrop
        thumbnail={backdropThumb}
        position={cover?.position ?? 20}
        domains={legendDomains}
      />
      {hasBanner && (
        <div aria-hidden="true" className="absolute inset-x-0 top-0 h-44 sm:hidden">
          <ImgWithFallback
            src={backdropThumb}
            alt=""
            draggable={false}
            style={{ objectPosition: `50% ${cover?.position ?? 20}%` }}
            className="h-full w-full object-cover"
            fallback={null}
          />
          <div className="via-card/85 to-card absolute inset-0 bg-linear-to-b from-transparent from-25% via-75%" />
        </div>
      )}
      <div
        className={cn(
          "relative flex flex-col items-stretch gap-4 p-4 sm:flex-row sm:items-center sm:gap-6 sm:p-5",
          hasBanner && "max-sm:pt-28",
        )}
      >
        {lead}
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          {heading ?? (
            <div className="min-w-0">
              <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5">
                <p
                  className={cn(
                    "font-heading min-w-0 text-2xl font-bold break-words max-sm:line-clamp-2 sm:truncate",
                    onEditName &&
                      "decoration-muted-foreground/60 relative underline-offset-4 has-hover:underline",
                  )}
                >
                  {name}
                  {/* Overlay: a button inside the clamped text would defeat the ellipsis. */}
                  {onEditName && (
                    <Pressable
                      onClick={onEditName}
                      aria-label={m.decks_hero_edit_name()}
                      title={m.decks_hero_edit_name()}
                      className="absolute inset-0 rounded-sm"
                    />
                  )}
                </p>
                {/* self-center: row aligns on text baseline, which an image meets at its bottom edge. */}
                {legendDomains.length > 0 && (
                  <span className="flex shrink-0 items-center gap-1 self-center">
                    {legendDomains.map((domain) => (
                      <DomainIcon key={domain} domain={domain} />
                    ))}
                  </span>
                )}
                {byline && <span className="text-muted-foreground min-w-0 text-sm">{byline}</span>}
              </div>
              {(legend || champion) && (
                <p className="text-muted-foreground flex min-w-0 items-center gap-1.5 text-sm">
                  {identity.character !== undefined && (
                    <span className="text-foreground shrink-0 font-medium">
                      {identity.character}
                    </span>
                  )}
                  {legend && (
                    <SubtitlePivot
                      label={identity.legend ?? ""}
                      roleLabel={m.decks_overview_hero_legend()}
                      fullName={legendName ?? ""}
                      card={legend}
                      onCardClick={onCardClick}
                    />
                  )}
                  {legend && champion && <span aria-hidden="true">·</span>}
                  {champion && (
                    <SubtitlePivot
                      label={identity.champion ?? ""}
                      roleLabel={m.decks_overview_hero_champion()}
                      fullName={champion.cardName}
                      card={champion}
                      onCardClick={onCardClick}
                    />
                  )}
                </p>
              )}
            </div>
          )}

          {/* sm:contents dissolves both wrappers so the pair joins the outer row. */}
          <div className="flex items-center gap-3 sm:contents">
            <div className="flex min-w-0 flex-1 flex-col gap-2 sm:contents">
              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                {formatBadge}
                {totalCards > 0 && (
                  <>
                    {ownershipData && !showSignIn && missingCount > 0 && onViewMissing && (
                      <Button
                        type="button"
                        variant="outline"
                        size="xs"
                        onClick={onViewMissing}
                        className={chipButtonClass()}
                      >
                        <PackageSearchIcon className="text-warning size-3" />
                        <span className="tabular-nums">
                          {ownershipData.requiredZoneNeeded > 0 && (
                            <>
                              {m.decks_overview_hero_owned({
                                owned: ownershipData.requiredZoneOwned,
                                needed: ownershipData.requiredZoneNeeded,
                              })}
                              {" · "}
                            </>
                          )}
                          <span>{missingLabel}</span>
                        </span>
                      </Button>
                    )}
                    {ownershipData && !showSignIn && lockedCount > 0 && (
                      <span
                        className={CHIP_CLASS}
                        title={m.decks_meta_locked_title({ count: lockedCount })}
                      >
                        <LockIcon className="size-3" />
                        <span className="tabular-nums">
                          {missingCount === 0 && ownershipData.requiredZoneNeeded > 0 && (
                            <>
                              {m.decks_overview_hero_owned({
                                owned: ownershipData.requiredZoneOwned,
                                needed: ownershipData.requiredZoneNeeded,
                              })}
                              {" · "}
                            </>
                          )}
                          {m.decks_meta_locked({ count: lockedCount })}
                        </span>
                      </span>
                    )}
                    {ownershipData && !showSignIn && missingCount === 0 && lockedCount === 0 && (
                      <span className={cn(CHIP_CLASS, "text-success")}>
                        <CheckCircle2Icon className="size-3" />
                        {/* Borrowed copies count toward "ready" but not ownership. */}
                        {borrowedCount > 0
                          ? m.decks_overview_ready_to_play()
                          : m.decks_overview_fully_owned()}
                      </span>
                    )}
                    {ownershipData && !showSignIn && borrowedCount > 0 && (
                      <span
                        className={cn(CHIP_CLASS, "text-violet")}
                        title={m.decks_overview_borrowed_hint()}
                      >
                        <HandHeartIcon className="size-3" />
                        <span className="tabular-nums">
                          {m.decks_overview_hero_borrowed({ count: borrowedCount })}
                        </span>
                      </span>
                    )}
                    {proxyLabel && (
                      <span className={cn(CHIP_CLASS, "text-warning tabular-nums")}>
                        <CopyIcon className="size-3" />
                        {proxyLabel}
                      </span>
                    )}
                    {showSignIn && (
                      <Link
                        rel="nofollow"
                        {...signIn}
                        className={buttonVariants({
                          variant: "outline",
                          size: "xs",
                          className: chipButtonClass("max-sm:hidden"),
                        })}
                      >
                        <LogInIcon className="size-3" />
                        {m.decks_overview_hero_sign_in()}
                      </Link>
                    )}

                    {!hideValue &&
                      ownershipData?.deckValue !== undefined &&
                      (showSignIn && onViewMissing ? (
                        <Button
                          type="button"
                          variant="outline"
                          size="xs"
                          className={chipButtonClass()}
                          onClick={onViewMissing}
                        >
                          <span className="tabular-nums">{fmtPrice(ownershipData.deckValue)}</span>
                          <span className="text-muted-foreground">
                            {"· "}
                            {m.decks_overview_hero_view_prices()}
                          </span>
                        </Button>
                      ) : hasValueBreakdown ? (
                        <Popover>
                          <PopoverTrigger
                            render={
                              <Button
                                type="button"
                                variant="outline"
                                size="xs"
                                aria-label={m.decks_overview_hero_value_breakdown()}
                                className={chipButtonClass("tabular-nums")}
                              />
                            }
                          >
                            {fmtPrice(ownershipData.deckValue)}
                            <span className="text-muted-foreground">
                              {m.decks_hero_value_suffix()}
                            </span>
                            {ownershipData.unpricedCount > 0 && (
                              <span className="text-muted-foreground">
                                {` ${m.common_unpriced({ count: ownershipData.unpricedCount })}`}
                              </span>
                            )}
                          </PopoverTrigger>
                          <PopoverContent
                            side="bottom"
                            align="start"
                            className="w-auto min-w-44 p-2"
                          >
                            <DefinitionList className="gap-x-6 gap-y-1 text-xs">
                              {hasValueSplit && (
                                <>
                                  <DefinitionItem
                                    label={m.decks_overview_main_deck()}
                                    className="text-right tabular-nums"
                                  >
                                    {fmtPrice(ownershipData.mainValue ?? 0)}
                                  </DefinitionItem>
                                  <DefinitionItem
                                    label={m.decks_overview_sideboard()}
                                    className="text-right tabular-nums"
                                  >
                                    {fmtPrice(ownershipData.sideboardValue ?? 0)}
                                  </DefinitionItem>
                                </>
                              )}
                              {asDisplayedDiffers && (
                                <DefinitionItem
                                  label={m.decks_overview_hero_as_shown()}
                                  className="text-right tabular-nums"
                                >
                                  {fmtPrice(ownershipData.asDisplayedValue ?? 0)}
                                </DefinitionItem>
                              )}
                              {hasMissingValue && (
                                <DefinitionItem
                                  label={m.decks_overview_hero_to_complete()}
                                  className="text-right tabular-nums"
                                >
                                  {fmtPrice(ownershipData.missingValue ?? 0)}
                                </DefinitionItem>
                              )}
                            </DefinitionList>
                          </PopoverContent>
                        </Popover>
                      ) : (
                        <span className={cn(CHIP_CLASS, "tabular-nums")}>
                          {fmtPrice(ownershipData.deckValue)}
                          <span className="text-muted-foreground">
                            {m.decks_hero_value_suffix()}
                          </span>
                          {ownershipData.unpricedCount > 0 && (
                            <span className="text-muted-foreground">
                              {` ${m.common_unpriced({ count: ownershipData.unpricedCount })}`}
                            </span>
                          )}
                        </span>
                      ))}
                  </>
                )}
                {/* Outside the card-count guard: an empty deck can already have a box assigned. */}
                {box && (
                  <Button
                    type="button"
                    variant="outline"
                    size="xs"
                    className={chipButtonClass()}
                    onClick={() => box.onOpen()}
                  >
                    <BoxIcon className="size-3" />
                    <span className="max-w-40 truncate">{box.name}</span>
                  </Button>
                )}
              </div>

              {actions && (
                <div
                  className={cn(
                    "flex flex-wrap items-center gap-2 pt-1.5",
                    "max-sm:grid max-sm:grid-cols-[1fr_auto]",
                  )}
                >
                  {actions}
                </div>
              )}
              {showSignIn && totalCards > 0 && (
                <Link
                  rel="nofollow"
                  {...signIn}
                  className={buttonVariants({
                    variant: "outline",
                    size: "xs",
                    className: chipButtonClass("self-start sm:hidden"),
                  })}
                >
                  <LogInIcon className="size-3" />
                  {m.decks_overview_hero_sign_in()}
                </Link>
              )}
            </div>
          </div>
        </div>

        {/* Tailwind v4: translate/rotate compose as separate properties, never mix with an inline transform. */}
        <div
          className={cn(
            "relative hidden shrink-0 sm:block",
            actions ? "sm:h-40 sm:w-44" : "sm:h-32 sm:w-36",
          )}
        >
          {fanSlots}
        </div>
      </div>

      {footer && <div className="relative px-4 pb-4 sm:px-5 sm:pb-5">{footer}</div>}

      {domainDistribution.length > 0 && (
        <DeckDomainBar distribution={domainDistribution} className="relative h-1" />
      )}
    </Card>
  );
}
