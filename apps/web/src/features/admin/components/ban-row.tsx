import { isBanInEffect } from "@openrift/shared/card-ban";
import type { CardBanResponse } from "@openrift/shared/contracts/admin/card-bans";
import { formatDay } from "@openrift/shared/format-date";

import { Badge } from "@/components/ui/badge";
import { RowEditActions } from "@/features/admin/components/inline-list-section";
import { useCircuitList } from "@/hooks/use-enums";

export function BanRow({
  ban,
  onEdit,
  onRemove,
}: {
  ban: CardBanResponse;
  onEdit: () => void;
  onRemove: () => void;
}) {
  const circuits = useCircuitList();
  const circuitLabel =
    ban.circuit === null
      ? null
      : (circuits.find((circuit) => circuit.slug === ban.circuit)?.label ?? ban.circuit);
  return (
    <li className="flex flex-wrap items-center gap-2 px-3 py-2">
      <Badge variant="destructive">{ban.formatName}</Badge>
      {circuitLabel !== null && <Badge variant="outline">{circuitLabel}</Badge>}
      <span className="text-muted-foreground text-sm">
        {ban.bannedAt === null
          ? "date not announced"
          : `${isBanInEffect({ bannedAt: ban.bannedAt }) ? "since" : "from"} ${formatDay(ban.bannedAt)}`}
      </span>
      {ban.reason !== null && (
        <span className="text-muted-foreground min-w-0 flex-1 truncate text-sm italic">
          {ban.reason}
        </span>
      )}
      <RowEditActions
        subject={`${ban.formatName} ban`}
        onEdit={onEdit}
        onRemove={onRemove}
        className="ml-auto"
      />
    </li>
  );
}
