import { formatDay } from "@openrift/shared/format-date";
import type {
  MetaEventMatchSuggestion,
  MetaPlayerMatchSuggestion,
} from "@openrift/shared/types/api/meta";
import type { ReactNode } from "react";

import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { DefinitionItem, DefinitionList } from "@/components/ui/definition-list";
import { cn } from "@/lib/utils";

/** A finish as the review surfaces print it: the bare number, or `T4` for a cut tier. */
export function rankLabel(rank: number | null, rankIsTier: boolean | null): string {
  if (rank === null) {
    return "";
  }
  return rankIsTier === true ? `T${rank}` : String(rank);
}

export function PlayerSuggestionRow({
  suggestion,
  exact,
  badge,
  className,
  children,
}: {
  suggestion: MetaPlayerMatchSuggestion;
  exact: boolean;
  badge?: ReactNode;
  className?: string;
  children?: ReactNode;
}) {
  return (
    <div className={cn("flex flex-wrap items-center gap-2", className)}>
      <span className="text-muted-foreground tabular-nums">
        {rankLabel(suggestion.rank, suggestion.rankIsTier)}
      </span>
      <span className="font-medium">{suggestion.playerName}</span>
      {exact && <Badge variant="success">exact</Badge>}
      {suggestion.deckId !== null && <Badge variant="outline">has a deck</Badge>}
      {badge}
      <span className="text-muted-foreground">{suggestion.reasons.join(", ")}</span>
      {children}
    </div>
  );
}

export function EventSuggestionRow({
  suggestion,
  className,
  children,
}: {
  suggestion: MetaEventMatchSuggestion;
  className?: string;
  children?: ReactNode;
}) {
  return (
    <div className={cn("flex flex-wrap items-center gap-2", className)}>
      <span className="font-medium">{suggestion.name}</span>
      <span className="text-muted-foreground tabular-nums">{formatDay(suggestion.eventDate)}</span>
      <Badge variant="outline">{suggestion.format}</Badge>
      <span className="text-muted-foreground">{suggestion.reasons.join(", ")}</span>
      {children}
    </div>
  );
}

export interface FieldChangeRow {
  field: string;
  label: string;
  from: ReactNode;
  to: ReactNode;
  unchanged?: boolean;
}

function UnchangedValue({ value }: { value: ReactNode }) {
  return (
    <>
      <span>{value}</span>
      <span className="text-muted-foreground">(already shown)</span>
    </>
  );
}

export function FieldChangeList({
  rows,
  dropped,
  onToggle,
}: {
  rows: readonly FieldChangeRow[];
  dropped?: ReadonlySet<string>;
  onToggle?: (field: string) => void;
}) {
  if (onToggle === undefined) {
    return (
      <DefinitionList className="gap-y-1">
        {rows.map((row) => (
          <DefinitionItem
            key={row.field}
            label={row.label}
            className="flex flex-wrap items-baseline gap-2"
          >
            {row.unchanged ? (
              <UnchangedValue value={row.to} />
            ) : (
              <>
                <span className="text-muted-foreground line-through">{row.from}</span>
                <span aria-hidden>→</span>
                <span className="font-medium">{row.to}</span>
              </>
            )}
          </DefinitionItem>
        ))}
      </DefinitionList>
    );
  }
  return (
    <ul className="space-y-1 text-sm">
      {rows.map((row) => {
        const keep = dropped?.has(row.field) !== true;
        return (
          <li key={row.field} className="flex flex-wrap items-baseline gap-2">
            {!row.unchanged && (
              <Checkbox
                checked={keep}
                aria-label={`Apply ${row.label}`}
                onCheckedChange={() => {
                  onToggle(row.field);
                }}
              />
            )}
            <span className="text-muted-foreground">{row.label}</span>
            {row.unchanged ? (
              <UnchangedValue value={row.to} />
            ) : (
              <>
                <span className={cn("text-muted-foreground", keep && "line-through")}>
                  {row.from}
                </span>
                <span aria-hidden>→</span>
                <span className={keep ? "font-medium" : "text-muted-foreground line-through"}>
                  {row.to}
                </span>
              </>
            )}
          </li>
        );
      })}
    </ul>
  );
}
