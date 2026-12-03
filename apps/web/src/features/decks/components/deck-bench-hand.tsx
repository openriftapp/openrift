import { HandIcon, RotateCcwIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Empty, EmptyDescription, EmptyHeader } from "@/components/ui/empty";
import { ImgWithFallback } from "@/components/ui/img-with-fallback";
import { Kbd } from "@/components/ui/kbd";
import { Pressable } from "@/components/ui/pressable";
import { CARD_BORDER_RADIUS } from "@/features/cards/lib/card-grid-constants";
import type { HoverHandler } from "@/features/cards/lib/card-row-interactions";
import { cardHoverProps } from "@/features/cards/lib/card-row-interactions";
import type { BenchState } from "@/features/decks/lib/deck-bench-pool";
import { formatChancePct } from "@/features/decks/lib/deck-draw-odds";
import type { LibraryHitChance } from "@/features/decks/lib/deck-hand-odds";
import { shortGroupLabel } from "@/features/decks/lib/deck-hand-odds";
import { cn } from "@/lib/utils";
import { m } from "@/paraglide/messages.js";

function LibraryOddsLine({
  lead,
  rows,
  emptyLabel,
}: {
  lead: string;
  rows: readonly LibraryHitChance[];
  emptyLabel?: string;
}) {
  if (rows.length === 0 && emptyLabel === undefined) {
    return null;
  }
  return (
    <p className="text-muted-foreground text-2xs">
      {lead}{" "}
      {rows.length === 0
        ? emptyLabel
        : rows.map((row, index) => (
            <span key={row.key}>
              {index > 0 && " · "}
              <span className="tabular-nums">{formatChancePct(row.chance)}</span>{" "}
              {shortGroupLabel(row.label)}
            </span>
          ))}
    </p>
  );
}

interface DeckBenchHandProps {
  bench: BenchState | null;
  selected: ReadonlySet<string>;
  poolSize: number;
  mulliganRows: readonly LibraryHitChance[];
  nextCardRows: readonly LibraryHitChance[];
  getThumbnail: (cardId: string, preferredPrintingId: string | null) => string | undefined;
  onHoverCard?: HoverHandler;
  onDrawHand: () => void;
  onMulligan: () => void;
  onDrawNext: () => void;
  onToggleSelected: (key: string) => void;
}

export function DeckBenchHand({
  bench,
  selected,
  poolSize,
  mulliganRows,
  nextCardRows,
  getThumbnail,
  onHoverCard,
  onDrawHand,
  onMulligan,
  onDrawNext,
  onToggleSelected,
}: DeckBenchHandProps) {
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          variant={bench ? "outline" : "default"}
          onClick={onDrawHand}
          disabled={poolSize === 0}
          aria-keyshortcuts="N"
        >
          {bench ? <RotateCcwIcon className="size-4" /> : <HandIcon className="size-4" />}
          {m.decks_editor_draw_hand()}
          <Kbd variant="inherit" className="max-sm:hidden">
            N
          </Kbd>
        </Button>
        <Button
          type="button"
          variant="outline"
          onClick={onMulligan}
          disabled={!bench || bench.mulliganUsed || bench.hasDrawn || selected.size === 0}
          aria-keyshortcuts="M"
        >
          {m.decks_editor_mulligan()}
          <Kbd variant="inherit" className="max-sm:hidden">
            M
          </Kbd>
        </Button>
        <Button
          type="button"
          variant="outline"
          onClick={onDrawNext}
          disabled={!bench || bench.library.length === 0}
          aria-keyshortcuts="D"
        >
          {m.decks_editor_draw_card()}
          <Kbd variant="inherit" className="max-sm:hidden">
            D
          </Kbd>
        </Button>
        {bench && (
          <span className="text-muted-foreground text-xs tabular-nums">
            {m.decks_editor_left_in_deck({ count: bench.library.length })}
          </span>
        )}
      </div>
      {bench ? (
        <div className="flex flex-wrap items-start gap-2">
          {bench.hand.map((card) => {
            const thumbnail = getThumbnail(card.cardId, card.preferredPrintingId);
            const isSelected = selected.has(card.key);
            const canMulligan = !bench.mulliganUsed && !bench.hasDrawn;
            return (
              <Pressable
                key={card.key}
                {...cardHoverProps(onHoverCard, card.cardId, card.preferredPrintingId)}
                onClick={() => onToggleSelected(card.key)}
                aria-pressed={isSelected}
                aria-label={
                  canMulligan
                    ? m.decks_editor_select_to_mulligan({ card: card.cardName })
                    : card.cardName
                }
                style={{ borderRadius: CARD_BORDER_RADIUS }}
                className={cn(
                  "transition-transform",
                  canMulligan && "hover:-translate-y-1",
                  isSelected && "ring-primary ring-offset-background ring-2 ring-offset-2",
                )}
              >
                {thumbnail ? (
                  <ImgWithFallback
                    src={thumbnail}
                    alt={card.cardName}
                    style={{ borderRadius: CARD_BORDER_RADIUS }}
                    className="aspect-card h-40 object-cover shadow-sm sm:h-48"
                    draggable={false}
                    fallback={<HandCardPlaceholder name={card.cardName} />}
                  />
                ) : (
                  <HandCardPlaceholder name={card.cardName} />
                )}
              </Pressable>
            );
          })}
        </div>
      ) : (
        <Empty className="border border-dashed">
          <EmptyHeader>
            <EmptyDescription>{m.decks_editor_bench_empty()}</EmptyDescription>
          </EmptyHeader>
        </Empty>
      )}
      {bench && selected.size > 0 && (
        <LibraryOddsLine
          lead={m.decks_editor_exchanging({ count: selected.size })}
          rows={mulliganRows}
          emptyLabel={m.decks_editor_exchanging_empty()}
        />
      )}
      {bench && selected.size === 0 && bench.library.length > 0 && (
        <LibraryOddsLine lead={m.decks_editor_next_card()} rows={nextCardRows} />
      )}
    </>
  );
}

function HandCardPlaceholder({ name }: { name: string }) {
  return (
    <span
      style={{ borderRadius: CARD_BORDER_RADIUS }}
      className="aspect-card border-muted-foreground/25 flex h-40 items-center justify-center border border-dashed p-2 text-center text-xs sm:h-48"
    >
      {name}
    </span>
  );
}
