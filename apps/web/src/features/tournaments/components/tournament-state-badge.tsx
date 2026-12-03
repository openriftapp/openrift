import type { EffectiveTournamentState } from "@openrift/shared/tournament-lifecycle";

import { Badge } from "@/components/ui/badge";
import { effectiveStateLabels } from "@/features/tournaments/lib/tournament-display";

const STATE_VARIANT = {
  upcoming: "secondary",
  in_progress: "subtle",
  completed: "secondary",
  cancelled: "neutral",
} as const satisfies Record<EffectiveTournamentState, string>;

export function TournamentStateBadge({
  state,
  className,
}: {
  state: EffectiveTournamentState;
  className?: string;
}) {
  return (
    <Badge variant={STATE_VARIANT[state]} className={className}>
      {effectiveStateLabels()[state]}
    </Badge>
  );
}
