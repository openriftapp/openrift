import {
  ArrowDownLeftIcon,
  CheckIcon,
  CopyIcon,
  HandHeartIcon,
  LockIcon,
  XIcon,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";

import { SectionHeading } from "@/components/ui/section-heading";
import { LabeledOwnershipBand } from "@/features/decks/components/ownership-band";
import { ownershipBandSegments, withProxyCoverage } from "@/features/decks/lib/deck-ownership-band";
import type { LockedReason } from "@/features/decks/lib/deck-ownership-reasons";
import {
  borrowedLenderShares,
  lockedReasonShares,
} from "@/features/decks/lib/deck-ownership-reasons";
import type { CardOwnership } from "@/features/decks/lib/deck-ownership-types";
import type { BorrowedLender } from "@/features/groups/lib/loan-derivation";
import { cn } from "@/lib/utils";
import { m } from "@/paraglide/messages.js";

const LOCKED_REASON_LABELS: Record<LockedReason, () => string> = {
  loan: () => m.decks_overview_own_row_loan(),
  trade: () => m.decks_overview_own_row_trade(),
  excluded: () => m.decks_overview_own_row_excluded(),
  other: () => m.decks_overview_own_row_other(),
};

function SummaryRow({
  icon: Icon,
  iconClassName,
  label,
  count,
}: {
  icon: LucideIcon;
  iconClassName: string;
  label: string;
  count: number;
}) {
  return (
    <li className="flex items-start gap-2 px-3 py-1 text-sm">
      <Icon className={cn("mt-0.5 size-3.5 shrink-0", iconClassName)} />
      <span className="min-w-0 flex-1">{label}</span>
      <span className="text-muted-foreground shrink-0 tabular-nums">&times;{count}</span>
    </li>
  );
}

export function DeckOwnershipSummary({
  entry,
  lenders,
}: {
  entry: CardOwnership;
  lenders: readonly BorrowedLender[];
}) {
  const ownership = ownershipBandSegments(
    entry.needed,
    entry.owned,
    0,
    entry.borrowed,
    entry.locked,
  );
  const incoming = Math.min(entry.incoming, ownership.missing);
  const band = withProxyCoverage(ownership, entry.proxies ?? 0);
  const missing = band.missing - incoming;
  return (
    <div className="pb-2">
      <SectionHeading as="h3" size="sm" className="px-3 pt-2.5 pb-1.5">
        {m.decks_overview_own_for_this_deck()}
      </SectionHeading>
      <LabeledOwnershipBand quantity={entry.needed} band={band} className="mx-3 w-auto" />
      <ul className="pt-1">
        {band.exact > 0 && (
          <SummaryRow
            icon={CheckIcon}
            iconClassName="text-success"
            label={m.decks_overview_own_owned()}
            count={band.exact}
          />
        )}
        {borrowedLenderShares(band.borrowed, entry.borrowedBefore, lenders).map((share) => (
          <SummaryRow
            key={share.key ?? "unnamed"}
            icon={HandHeartIcon}
            iconClassName="text-violet"
            label={
              share.key === null
                ? m.decks_overview_own_borrowed()
                : m.decks_overview_own_row_borrowed({ name: share.key })
            }
            count={share.count}
          />
        ))}
        {lockedReasonShares(entry).map((share) => (
          <SummaryRow
            key={share.key}
            icon={LockIcon}
            iconClassName="text-locked"
            label={LOCKED_REASON_LABELS[share.key]()}
            count={share.count}
          />
        ))}
        {band.proxy !== undefined && band.proxy > 0 && (
          <SummaryRow
            icon={CopyIcon}
            iconClassName="text-warning"
            label={m.collections_copies_marker_proxy()}
            count={band.proxy}
          />
        )}
        {incoming > 0 && (
          <SummaryRow
            icon={ArrowDownLeftIcon}
            iconClassName="text-muted-foreground"
            label={m.decks_overview_own_row_incoming()}
            count={incoming}
          />
        )}
        {missing > 0 && (
          <SummaryRow
            icon={XIcon}
            iconClassName="text-warning"
            label={m.decks_overview_own_missing()}
            count={missing}
          />
        )}
      </ul>
    </div>
  );
}
