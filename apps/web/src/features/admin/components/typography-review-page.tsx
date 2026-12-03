import type { TypographyTarget } from "@openrift/shared/contracts/admin/typography-review";
import { pluralize } from "@openrift/shared/strings";
import { CheckIcon } from "lucide-react";

import { DiffPaneFrame } from "@/components/diff-pane-frame";
import { EmptyState } from "@/components/empty-state";
import { PageDescription } from "@/components/layout/page-top-bar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { RowList, RowListItem } from "@/components/ui/row-list";
import { AdminPageTopBar } from "@/features/admin/components/admin-page-top-bar";
import { DiffText } from "@/features/admin/components/candidate-cell-display";
import {
  useAcceptTypographyFix,
  useTypographyReview,
} from "@/features/admin/hooks/use-typography-review";
import { textDiff } from "@/lib/text-diff";

function DiffComparison({ current, proposed }: { current: string; proposed: string }) {
  const segments = textDiff(current, proposed, { granularity: "char" });
  return (
    <div className="grid grid-cols-2 gap-3 text-sm">
      <DiffPaneFrame title="Current" tone="old" accent="warning">
        <pre className="font-mono whitespace-pre-wrap">
          <DiffText segments={segments} side="current" />
        </pre>
      </DiffPaneFrame>
      <DiffPaneFrame title="Proposed" tone="new" accent="warning">
        <pre className="font-mono whitespace-pre-wrap">
          <DiffText segments={segments} side="proposed" />
        </pre>
      </DiffPaneFrame>
    </div>
  );
}

const fieldLabels: Record<TypographyTarget["field"], string> = {
  correctedRulesText: "Errata Rules",
  correctedEffectText: "Errata Effect",
  printedRulesText: "Printed Rules",
  printedEffectText: "Printed Effect",
  flavorText: "Flavor Text",
  name: "Card Name",
  tags: "Tags",
  printedName: "Printed Name",
};

export function TypographyReviewPage() {
  const { data } = useTypographyReview();
  const accept = useAcceptTypographyFix();

  const topBar = <AdminPageTopBar title="Typography" />;

  if (data.diffs.length === 0) {
    return (
      <>
        {topBar}
        <EmptyState title="Nothing to fix" description="All text fields have correct typography." />
      </>
    );
  }

  return (
    <div className="flex flex-col gap-8">
      {topBar}
      <PageDescription>
        {String(data.diffs.length)} {pluralize(data.diffs.length, "mismatch", "mismatches")} found
      </PageDescription>

      <RowList variant="divided">
        {data.diffs.map((diff) => {
          const key = `${diff.target.entity}-${diff.target.id}-${diff.target.field}-${diff.target.entity === "card" ? (diff.target.language ?? "") : ""}`;
          return (
            <RowListItem key={key} className="flex-col items-stretch gap-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="font-medium">{diff.name}</span>
                  <Badge variant="outline">{fieldLabels[diff.target.field]}</Badge>
                  <Badge variant="secondary">{diff.target.entity}</Badge>
                </div>
                <Button
                  variant="outline"
                  disabled={accept.isPending}
                  onClick={() => accept.mutate({ target: diff.target, proposed: diff.proposed })}
                >
                  <CheckIcon className="size-3.5" />
                  Accept
                </Button>
              </div>

              <DiffComparison current={diff.current} proposed={diff.proposed} />
            </RowListItem>
          );
        })}
      </RowList>
    </div>
  );
}
