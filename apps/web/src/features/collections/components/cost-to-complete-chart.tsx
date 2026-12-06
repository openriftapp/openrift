import { legendDisplayName } from "@openrift/shared/card-name";
import { cheapestPricedPrinting } from "@openrift/shared/card-price";
import { getPlaysetSize } from "@openrift/shared/playset";
import { countPrintings, uniquePrintings } from "@openrift/shared/printing-side";
import type { CompletionScopePreference } from "@openrift/shared/types/api/preferences";
import type { PriceLookup } from "@openrift/shared/types/api/pricing";
import type { Printing } from "@openrift/shared/types/catalog";
import type { CardType } from "@openrift/shared/types/enums";
import type { Marketplace } from "@openrift/shared/types/pricing";
import { Area, AreaChart, ReferenceArea, ReferenceDot, XAxis, YAxis } from "recharts";

import { trackMarketplaceClick } from "@/components/marketplace-link";
import type { ChartConfig } from "@/components/ui/chart";
import { ChartContainer, ChartTooltip } from "@/components/ui/chart";
import { Empty, EmptyDescription } from "@/components/ui/empty";
import { CardArtThumb } from "@/features/cards/components/card-art-thumb";
import type { PrintingArt } from "@/features/cards/lib/card-meta";
import { printingArt, printingDisplayName } from "@/features/cards/lib/card-meta";
import { MARKETPLACE_META } from "@/features/cards/lib/marketplace-meta";
import type { CustomTagAssignments } from "@/features/collections/hooks/use-collection-stats";
import {
  countsInPlaysetMode,
  filterByScope,
  filterStacksByScope,
} from "@/features/collections/hooks/use-collection-stats";
import {
  flooredPercent,
  formatCompletionPercent,
} from "@/features/collections/lib/completion-percent";
import type { StackedEntry } from "@/features/collections/lib/stacked-entry";
import type { CompletionCountMode } from "@/features/collections/lib/stat-types";
import { useEffectiveLanguageOrder } from "@/hooks/use-effective-language-order";
import { compactFormatterForMarketplace } from "@/lib/format";
import { m } from "@/paraglide/messages.js";

interface CurvePoint {
  cost: number;
  percent: number;
  owned: number;
  label?: string;
  itemPrice?: number;
  art?: PrintingArt;
}

interface MilestonePoint {
  cost: number;
  percent: number;
  label: string;
}

export interface CostToCompleteData {
  curve: CurvePoint[];
  milestones: MilestonePoint[];
  startPercent: number;
  ownedItems: number;
  totalItems: number;
  maxPricedPercent: number;
  totalCost: number;
  unpricedMissing: number;
}

// Playset size (Legend/Battlefield = 1, [Unique] = 1, everything else = 3) lives
// in @openrift/shared/getPlaysetSize. Do not re-derive it here.

interface ComputeInput {
  allPrintings: Printing[];
  stacks: StackedEntry[];
  scope: CompletionScopePreference;
  customTagAssignments: CustomTagAssignments;
  countMode: CompletionCountMode;
  prices: PriceLookup;
  marketplace: Marketplace;
  languages: readonly string[];
}

export function computeCostToComplete(input: ComputeInput): CostToCompleteData {
  "use memo";
  const { allPrintings, stacks, scope, countMode, prices, marketplace, languages } = input;

  const scopedPrintings = filterByScope(allPrintings, scope, input.customTagAssignments);
  const scopedStacks = filterStacksByScope(stacks, scope, input.customTagAssignments);

  if (countMode === "printings") {
    return computeForPrintings(scopedPrintings, scopedStacks, prices, marketplace);
  }
  if (countMode === "copies") {
    return computeForCopies(scopedPrintings, scopedStacks, prices, marketplace, languages);
  }
  return computeForCards(scopedPrintings, scopedStacks, prices, marketplace, languages);
}

function computeForCards(
  scopedPrintings: Printing[],
  stacks: StackedEntry[],
  prices: PriceLookup,
  marketplace: Marketplace,
  languages: readonly string[],
): CostToCompleteData {
  const allCardSlugs = new Set<string>();
  for (const printing of scopedPrintings) {
    allCardSlugs.add(printing.card.slug);
  }

  const ownedSlugs = new Set<string>();
  const sidesByPrinting = Map.groupBy(scopedPrintings, (printing) => printing.printingId);
  for (const stack of stacks) {
    for (const side of sidesByPrinting.get(stack.printingId) ?? [stack.printing]) {
      ownedSlugs.add(side.card.slug);
    }
  }

  const printingsByCard = Map.groupBy(scopedPrintings, (printing) => printing.card.slug);

  const missingItems: MissingItem[] = [];
  let unpricedMissing = 0;
  // Buying a double-sided printing also completes its other card.
  const handled = new Set<string>();

  for (const slug of allCardSlugs) {
    if (ownedSlugs.has(slug) || handled.has(slug)) {
      continue;
    }
    handled.add(slug);
    const cardPrintings = printingsByCard.get(slug) ?? [];
    const lastPrinting = cardPrintings.at(-1);
    const cardName = lastPrinting ? legendDisplayName(lastPrinting.card) : slug;
    const cheapestEntry = cheapestPricedPrinting(cardPrintings, prices, marketplace, languages);
    const cheapest = cheapestEntry?.price;
    const cheapestPrinting = cheapestEntry?.printing;
    if (cheapest === undefined) {
      unpricedMissing++;
      continue;
    }
    const other = cheapestPrinting?.pairedSide?.cardSlug;
    const coversOther =
      other !== undefined &&
      allCardSlugs.has(other) &&
      !ownedSlugs.has(other) &&
      !handled.has(other);
    if (coversOther) {
      handled.add(other);
    }
    missingItems.push({
      label: coversOther && cheapestPrinting ? printingDisplayName(cheapestPrinting) : cardName,
      price: cheapest,
      art: printingArt(cheapestPrinting),
      covers: coversOther ? 2 : 1,
    });
  }

  const totalItems = allCardSlugs.size;
  const ownedItems = ownedSlugs.size;
  return buildCurve(missingItems, totalItems, ownedItems, unpricedMissing);
}

function computeForPrintings(
  scopedPrintings: Printing[],
  stacks: StackedEntry[],
  prices: PriceLookup,
  marketplace: Marketplace,
): CostToCompleteData {
  const ownedPrintingIds = new Set<string>();
  for (const stack of stacks) {
    ownedPrintingIds.add(stack.printingId);
  }

  const missingItems: MissingItem[] = [];
  let unpricedMissing = 0;

  for (const printing of uniquePrintings(scopedPrintings)) {
    if (ownedPrintingIds.has(printing.printingId)) {
      continue;
    }
    const price = prices.get(printing.printingId, marketplace);
    if (price === undefined) {
      unpricedMissing++;
    } else {
      missingItems.push({
        label: printingDisplayName(printing),
        price,
        art: printingArt(printing),
      });
    }
  }

  const totalItems = countPrintings(scopedPrintings);
  const ownedItems = ownedPrintingIds.size;
  return buildCurve(missingItems, totalItems, ownedItems, unpricedMissing);
}

function computeForCopies(
  scopedPrintings: Printing[],
  stacks: StackedEntry[],
  prices: PriceLookup,
  marketplace: Marketplace,
  languages: readonly string[],
): CostToCompleteData {
  const allCardSlugs = new Map<string, { name: string; types: CardType[]; keywords: string[] }>();
  for (const printing of scopedPrintings) {
    if (!allCardSlugs.has(printing.card.slug)) {
      allCardSlugs.set(printing.card.slug, {
        name: legendDisplayName(printing.card),
        types: printing.card.types,
        keywords: printing.card.keywords,
      });
    }
  }

  const ownedCopiesBySlug = new Map<string, number>();
  const sidesByPrinting = Map.groupBy(scopedPrintings, (printing) => printing.printingId);
  for (const stack of stacks) {
    const slugs = new Set(
      (sidesByPrinting.get(stack.printingId) ?? [stack.printing]).map((side) => side.card.slug),
    );
    for (const slug of slugs) {
      ownedCopiesBySlug.set(slug, (ownedCopiesBySlug.get(slug) ?? 0) + stack.copyIds.length);
    }
  }

  const printingsByCard = Map.groupBy(scopedPrintings, (printing) => printing.card.slug);

  const missingItems: MissingItem[] = [];
  let unpricedMissing = 0;
  let totalItems = 0;
  let ownedItems = 0;
  // Copies of a double-sided printing bought for one card also fill its other card's playset.
  const freeCopies = new Map<string, number>();
  const handled = new Set<string>();
  const stillNeeded = (slug: string): number => {
    const card = allCardSlugs.get(slug);
    if (!card || !countsInPlaysetMode(card) || handled.has(slug)) {
      return 0;
    }
    const target = getPlaysetSize(card.types, card.keywords);
    const owned = Math.min(ownedCopiesBySlug.get(slug) ?? 0, target);
    return Math.max(0, target - owned - (freeCopies.get(slug) ?? 0));
  };

  for (const [slug, card] of allCardSlugs) {
    if (!countsInPlaysetMode(card)) {
      continue;
    }
    const target = getPlaysetSize(card.types, card.keywords);
    const owned = Math.min(ownedCopiesBySlug.get(slug) ?? 0, target);
    const missing = stillNeeded(slug);
    handled.add(slug);
    totalItems += target;
    ownedItems += owned;

    if (missing <= 0) {
      continue;
    }

    const cheapestEntry = cheapestPricedPrinting(
      printingsByCard.get(slug) ?? [],
      prices,
      marketplace,
      languages,
    );
    const cheapest = cheapestEntry?.price;
    const cheapestPrinting = cheapestEntry?.printing;

    if (cheapest === undefined) {
      unpricedMissing += missing;
    } else {
      const art = printingArt(cheapestPrinting);
      const other = cheapestPrinting?.pairedSide?.cardSlug;
      const covered = other === undefined ? 0 : Math.min(missing, stillNeeded(other));
      if (other !== undefined && covered > 0) {
        freeCopies.set(other, (freeCopies.get(other) ?? 0) + covered);
      }
      for (let index = 0; index < missing; index++) {
        missingItems.push({
          label:
            index < covered && cheapestPrinting ? printingDisplayName(cheapestPrinting) : card.name,
          price: cheapest,
          art,
          covers: index < covered ? 2 : 1,
        });
      }
    }
  }

  return buildCurve(missingItems, totalItems, ownedItems, unpricedMissing);
}

interface MissingItem {
  label: string;
  price: number;
  art: PrintingArt;
  covers?: number;
}

function buildCurve(
  missingItems: MissingItem[],
  totalItems: number,
  ownedItems: number,
  unpricedMissing: number,
): CostToCompleteData {
  missingItems.sort((a, b) => a.price - b.price);

  const startPercent = totalItems > 0 ? (ownedItems / totalItems) * 100 : 0;

  const curve: CurvePoint[] = [{ cost: 0, percent: startPercent, owned: ownedItems }];

  let cumulativeCost = 0;
  let currentOwned = ownedItems;

  for (const item of missingItems) {
    cumulativeCost += item.price;
    currentOwned += item.covers ?? 1;
    const percent = totalItems > 0 ? (currentOwned / totalItems) * 100 : 0;
    curve.push({
      cost: cumulativeCost,
      percent,
      owned: currentOwned,
      label: item.label,
      itemPrice: item.price,
      art: item.art,
    });
  }

  const maxPricedPercent = totalItems > 0 ? (currentOwned / totalItems) * 100 : 0;

  const milestoneThresholds = [25, 50, 75, 90, 95, 100];
  const milestones: MilestonePoint[] = [];

  for (const threshold of milestoneThresholds) {
    if (threshold <= startPercent) {
      continue;
    }
    const point = curve.find((curvePoint) => curvePoint.percent >= threshold);
    if (point) {
      milestones.push({
        cost: point.cost,
        percent: point.percent,
        label: `${threshold}%`,
      });
    }
  }

  return {
    curve,
    milestones,
    startPercent,
    ownedItems,
    totalItems,
    maxPricedPercent,
    totalCost: cumulativeCost,
    unpricedMissing,
  };
}

interface CostToCompleteActiveDotProps {
  cx?: number;
  cy?: number;
  payload?: CurvePoint;
  marketplace: Marketplace;
  searchUrl: (term: string) => string;
}

function CostToCompleteActiveDot({
  cx,
  cy,
  payload,
  marketplace,
  searchUrl,
}: CostToCompleteActiveDotProps) {
  if (!payload?.label || cx === undefined || cy === undefined) {
    return null;
  }
  const size = 20;
  const label = payload.label;
  return (
    <g
      className="cursor-pointer"
      onClick={() => {
        const url = searchUrl(label);
        trackMarketplaceClick(marketplace, url);
        window.open(url, "_blank", "noreferrer");
      }}
    >
      <circle cx={cx} cy={cy} r={size / 2 + 1} fill="var(--color-background)" opacity={0.9} />
      <svg
        x={cx - size / 2}
        y={cy - size / 2}
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke="var(--color-primary)"
        strokeWidth={2.5}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M15 3h6v6M10 14 21 3M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
      </svg>
    </g>
  );
}

function CostToCompleteTooltipContent({
  active,
  payload,
  formatPrice,
  totalItems,
}: {
  active?: boolean;
  payload?: { payload: CurvePoint }[];
  formatPrice: (value: number) => string;
  totalItems: number;
}) {
  const [firstEntry] = payload ?? [];
  if (!active || firstEntry === undefined) {
    return null;
  }

  const point = firstEntry.payload;

  return (
    <div className="bg-popover text-popover-foreground ring-border flex min-w-36 gap-2.5 rounded-lg px-2.5 py-1.5 text-xs shadow-md ring-1">
      {point.art?.imageId && (
        <CardArtThumb
          imageId={point.art.imageId}
          landscape={point.art.landscape}
          variant="240w"
          className="h-16"
        />
      )}
      <div>
        {point.label ? (
          <p className="mb-1 font-medium">{point.label}</p>
        ) : (
          <p className="mb-1 font-medium">{m.collections_stats_cost_tooltip_current()}</p>
        )}
        <div className="text-muted-foreground space-y-0.5">
          <p>
            {m.collections_stats_cost_tooltip_completion()}{" "}
            <span className="text-foreground font-medium">
              {formatCompletionPercent(point.owned, totalItems)}
            </span>
          </p>
          {point.itemPrice !== undefined && (
            <p>
              {m.collections_stats_cost_tooltip_card_price()}{" "}
              <span className="text-foreground font-medium">{formatPrice(point.itemPrice)}</span>
            </p>
          )}
          <p>
            {m.collections_stats_cost_tooltip_total_spent()}{" "}
            <span className="text-foreground font-medium">{formatPrice(point.cost)}</span>
          </p>
        </div>
      </div>
    </div>
  );
}

function buildChartConfig(): ChartConfig {
  return {
    percent: {
      label: m.collections_stats_cost_series_completion(),
      color: "var(--color-primary)",
    },
  } satisfies ChartConfig;
}

interface CostToCompleteChartProps {
  allPrintings: Printing[];
  stacks: StackedEntry[];
  scope: CompletionScopePreference;
  customTagAssignments: CustomTagAssignments;
  countMode: CompletionCountMode;
  prices: PriceLookup;
  marketplace: Marketplace;
}

export function CostToCompleteChart({
  allPrintings,
  stacks,
  scope,
  customTagAssignments,
  countMode,
  prices,
  marketplace,
}: CostToCompleteChartProps) {
  const formatPrice = compactFormatterForMarketplace(marketplace);
  const chartConfig = buildChartConfig();
  const languages = useEffectiveLanguageOrder();

  const data = computeCostToComplete({
    allPrintings,
    stacks,
    scope,
    customTagAssignments,
    countMode,
    prices,
    marketplace,
    languages,
  });

  if (data.curve.length <= 1) {
    return (
      <Empty>
        <EmptyDescription>
          {data.startPercent >= 100
            ? m.collections_stats_cost_complete()
            : m.collections_stats_cost_no_prices()}
        </EmptyDescription>
      </Empty>
    );
  }

  const searchUrl = MARKETPLACE_META[marketplace].searchUrl;

  return (
    <div>
      <ChartContainer config={chartConfig} className="aspect-auto h-52 w-full">
        <AreaChart data={data.curve} margin={{ top: 16, right: 12, bottom: 0, left: 0 }}>
          <defs>
            <linearGradient id="costToCompleteFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--color-primary)" stopOpacity={0.3} />
              <stop offset="100%" stopColor="var(--color-primary)" stopOpacity={0.05} />
            </linearGradient>
            <pattern
              id="unpricedHatch"
              patternUnits="userSpaceOnUse"
              width={6}
              height={6}
              patternTransform="rotate(45)"
            >
              <line
                x1={0}
                y1={0}
                x2={0}
                y2={6}
                stroke="var(--color-muted-foreground)"
                strokeWidth={1}
                strokeOpacity={0.25}
              />
            </pattern>
          </defs>
          <XAxis
            dataKey="cost"
            type="number"
            domain={[0, "dataMax"]}
            tickCount={3}
            interval="preserveStartEnd"
            tickFormatter={(value: number) => formatPrice(value)}
            tick={{ fontSize: 11 }}
            axisLine={false}
            tickLine={false}
          />
          <YAxis
            dataKey="percent"
            type="number"
            domain={[Math.floor(data.startPercent / 5) * 5, 100]}
            tickFormatter={(value: number) => `${value}%`}
            tick={{ fontSize: 11 }}
            axisLine={false}
            tickLine={false}
            width={40}
          />
          <ChartTooltip
            cursor={{ stroke: "var(--color-border)", strokeDasharray: "4 4" }}
            content={
              <CostToCompleteTooltipContent
                formatPrice={formatPrice}
                totalItems={data.totalItems}
              />
            }
          />
          <Area
            dataKey="percent"
            type="stepAfter"
            stroke="var(--color-primary)"
            strokeWidth={2}
            fill="url(#costToCompleteFill)"
            isAnimationActive={false}
            dot={false}
            activeDot={<CostToCompleteActiveDot marketplace={marketplace} searchUrl={searchUrl} />}
          />
          <ReferenceDot
            x={0}
            y={data.startPercent}
            r={5}
            fill="var(--color-primary)"
            stroke="var(--color-background)"
            strokeWidth={2}
          />
          {data.unpricedMissing > 0 && data.maxPricedPercent < 100 && (
            <ReferenceArea
              y1={data.maxPricedPercent}
              y2={100}
              fill="url(#unpricedHatch)"
              fillOpacity={1}
              stroke="none"
              label={{
                value: m.collections_stats_cost_unpriced_badge({ count: data.unpricedMissing }),
                position: "insideTopRight",
                className: "fill-muted-foreground text-2xs",
              }}
            />
          )}
        </AreaChart>
      </ChartContainer>
      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
        <span className="text-muted-foreground flex items-center gap-1.5">
          <span className="bg-primary inline-block size-2.5 rounded-full" />
          {m.collections_stats_cost_you_are_here({
            percent: flooredPercent(data.ownedItems, data.totalItems, 1),
          })}
        </span>
        <span className="text-muted-foreground">
          {m.collections_stats_cost_total({ price: formatPrice(data.totalCost) })}
        </span>
        {data.unpricedMissing > 0 && (
          <span className="text-muted-foreground flex items-center gap-1.5">
            <svg className="inline-block size-2.5" viewBox="0 0 10 10">
              <rect width={10} height={10} fill="url(#unpricedHatchLegend)" />
              <defs>
                <pattern
                  id="unpricedHatchLegend"
                  patternUnits="userSpaceOnUse"
                  width={3}
                  height={3}
                  patternTransform="rotate(45)"
                >
                  <line
                    x1={0}
                    y1={0}
                    x2={0}
                    y2={3}
                    stroke="currentColor"
                    strokeWidth={1}
                    strokeOpacity={0.5}
                  />
                </pattern>
              </defs>
            </svg>
            {m.collections_stats_cost_legend_unpriced({ count: data.unpricedMissing })}
          </span>
        )}
      </div>
    </div>
  );
}
