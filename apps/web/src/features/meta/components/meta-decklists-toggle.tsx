import { Toggle } from "@/components/ui/toggle";
import { m } from "@/paraglide/messages.js";

export function MetaDecklistsToggle({
  pressed,
  count,
  onPressedChange,
}: {
  pressed: boolean;
  count: number;
  onPressedChange: (pressed: boolean) => void;
}) {
  return (
    <Toggle variant="control" size="sm" pressed={pressed} onPressedChange={onPressedChange}>
      {m.meta_events_holdings_decks()}
      <span className="text-muted-foreground text-2xs tabular-nums">{count}</span>
    </Toggle>
  );
}
