import { enumLabel } from "@openrift/shared/enum-label";
import { AlertTriangleIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { DefinitionItem, DefinitionList } from "@/components/ui/definition-list";
import { IssuesPopover } from "@/features/decks/components/deck-zone-header";
import { EnergySparkline } from "@/features/decks/components/stats/energy-sparkline";
import { useDeckCards, useDeckViolations } from "@/features/decks/hooks/use-deck-builder";
import { useDeckStats } from "@/features/decks/hooks/use-deck-stats";
import { useDeckDetail } from "@/features/decks/hooks/use-decks";
import { energyCurveTotals } from "@/features/decks/lib/deck-stats-summary";
import { useEnumOrders } from "@/hooks/use-enums";
import { cn } from "@/lib/utils";
import { m } from "@/paraglide/messages.js";

export function WorkbenchStatsStrip({ deckId, compact }: { deckId: string; compact?: boolean }) {
  const cards = useDeckCards(deckId);
  const { data } = useDeckDetail(deckId);
  const violations = useDeckViolations(deckId, data.deck.format, data.deck.formatConfig);
  const stats = useDeckStats(cards);
  const { labels } = useEnumOrders();

  const curve = energyCurveTotals(stats.energyCurve, stats.energyCurveStacks);
  const showCurve = curve.filter((entry) => entry.count > 0).length >= 3;
  const types = stats.typeBreakdown.map((entry) => ({
    label: enumLabel(labels.cardTypes, entry.type),
    total: entry.total,
  }));

  const warnings =
    violations.length > 0 ? (
      <IssuesPopover
        issues={violations}
        side="top"
        align="end"
        trigger={
          <Button
            variant="outline-destructive"
            size={compact ? "sm" : "default"}
            className={cn(!compact && "w-full")}
          />
        }
      >
        <AlertTriangleIcon className="size-4" />
        {compact
          ? violations.length
          : m.decks_workbench_rule_warnings({ count: violations.length })}
      </IssuesPopover>
    ) : null;

  if (compact) {
    return (
      <div className="flex items-center gap-3 border-t pt-2">
        {showCurve && (
          <EnergySparkline
            curve={curve}
            label={m.decks_workbench_energy_curve()}
            className="h-6 w-14 gap-0.5"
          />
        )}
        <span className="text-muted-foreground min-w-0 flex-1 truncate text-xs">
          {types.map((entry) => `${entry.total} ${entry.label}`).join(" · ")}
        </span>
        {warnings}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2.5 border-t pt-3">
      <div className="flex items-stretch gap-4">
        {showCurve && (
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <span className="text-muted-foreground text-2xs tracking-wide uppercase">
              {m.decks_workbench_energy()}
            </span>
            <EnergySparkline curve={curve} counts axis className="h-16" />
          </div>
        )}
        <DefinitionList
          className={cn("content-end gap-x-2 gap-y-0.5 text-xs", showCurve ? "w-24" : "flex-1")}
        >
          {types.map((entry) => (
            <DefinitionItem
              key={entry.label}
              label={entry.label}
              className="text-right tabular-nums"
            >
              {entry.total}
            </DefinitionItem>
          ))}
        </DefinitionList>
      </div>
      {warnings}
    </div>
  );
}
