import { getOrientation } from "@openrift/shared/card-orientation";
import { hasFieldValue } from "@openrift/shared/catalog-field-compare";
import type { AdminCardDetailResponse } from "@openrift/shared/types/api/admin";
import { Link } from "@tanstack/react-router";
import { CheckCheckIcon, PencilIcon } from "lucide-react";
import { Fragment } from "react";

import { Heading } from "@/components/heading";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { CardList } from "@/components/ui/card-list";
import { DefinitionDetail, DefinitionItem, DefinitionList } from "@/components/ui/definition-list";
import { Empty, EmptyDescription } from "@/components/ui/empty";
import { Pressable } from "@/components/ui/pressable";
import { AdminPrintingMatrix } from "@/features/admin/components/admin-printing-matrix";
import { renderLabeledValue } from "@/features/admin/components/candidate-cell-display";
import type {
  CandidateCardFieldKey,
  FieldDef,
} from "@/features/admin/components/candidate-field-defs";
import {
  useCheckAllCandidatePrintings,
  useCheckCandidateCards,
} from "@/features/admin/hooks/use-admin-card-mutations";
import type { CardReviewNavSearch } from "@/features/admin/hooks/use-card-review-navigation";
import { firstPrintingSetLabel } from "@/features/admin/lib/card-overview";
import type { OverviewSourceGroup } from "@/features/admin/lib/source-groups";

export function CardOverviewSection({
  detail,
  card,
  cardFields,
  sourceGroups,
  attentionCount,
  invalidates,
  isAdmin,
  cardSlug,
  listSearch,
  onOpenPrinting,
  onOpenAttention,
}: {
  detail: AdminCardDetailResponse;
  card: Record<string, unknown>;
  cardFields: FieldDef<CandidateCardFieldKey>[];
  sourceGroups: readonly OverviewSourceGroup[];
  attentionCount: number;
  invalidates: readonly (readonly unknown[])[];
  isAdmin: boolean;
  cardSlug: string;
  listSearch: CardReviewNavSearch;
  onOpenPrinting: (printingId: string) => void;
  onOpenAttention: () => void;
}) {
  const checkSources = useCheckCandidateCards(invalidates);
  const checkPrintings = useCheckAllCandidatePrintings(invalidates);

  const filled = cardFields.filter((field) => !field.readOnly && hasFieldValue(card[field.key]));
  const landscape = getOrientation(detail.card?.types ?? []) === "landscape";
  function checkGroup(group: OverviewSourceGroup) {
    const cardId = detail.card?.id;
    if (cardId !== undefined && group.candidateCardIds.length > 0) {
      checkSources.mutate({ cardId, candidateCardIds: [...group.candidateCardIds] });
    }
    if (group.uncheckedPrintingIds.length > 0) {
      checkPrintings.mutate({ extraIds: group.uncheckedPrintingIds });
    }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_18rem]">
      <div className="min-w-0 space-y-6">
        <section className="space-y-2">
          <Heading level={3}>Facts</Heading>
          <DefinitionList className="grid-cols-[minmax(0,10rem)_minmax(0,1fr)_auto]">
            <DefinitionItem label="Card ID" className="col-span-2 font-mono">
              {detail.card?.slug ?? detail.expectedCardId}
            </DefinitionItem>
            <DefinitionItem label="First set" className="col-span-2">
              {firstPrintingSetLabel(detail.printings) ?? "—"}
            </DefinitionItem>
            {filled.map((field) => (
              <Fragment key={field.key}>
                <DefinitionItem label={field.label} className="break-words whitespace-pre-wrap">
                  {renderLabeledValue(field, card[field.key])}
                </DefinitionItem>
                <DefinitionDetail>
                  <Link
                    to="/admin/cards/$cardSlug"
                    params={{ cardSlug }}
                    search={{ ...listSearch, section: "printings", focusField: field.key }}
                    aria-label={`Edit ${field.label}`}
                    className={buttonVariants({
                      variant: "ghost",
                      size: "icon-sm",
                      className: "-my-1",
                    })}
                  >
                    <PencilIcon />
                  </Link>
                </DefinitionDetail>
              </Fragment>
            ))}
          </DefinitionList>
        </section>

        <section className="flex flex-col gap-6">
          <Heading level={3}>
            Printings{detail.printings.length > 0 ? ` (${detail.printings.length})` : ""}
          </Heading>
          {detail.printings.length === 0 ? (
            <Empty>
              <EmptyDescription>No printings yet.</EmptyDescription>
            </Empty>
          ) : (
            <AdminPrintingMatrix detail={detail} landscape={landscape} onOpen={onOpenPrinting} />
          )}
        </section>
      </div>

      <div className="min-w-0 space-y-4">
        {attentionCount > 0 && (
          <section className="space-y-2">
            <Heading level={3}>Needs a decision</Heading>
            <CardList>
              <li>
                <Pressable
                  className="hover:bg-muted/50 flex w-full items-center gap-2 rounded-md px-3 py-2 text-sm"
                  onClick={onOpenAttention}
                >
                  <Badge variant="count">{attentionCount}</Badge>
                  <span className="min-w-0 flex-1 truncate">waiting on a decision</span>
                </Pressable>
              </li>
            </CardList>
          </section>
        )}

        <section className="space-y-2">
          <Heading level={3}>Sources</Heading>
          {sourceGroups.length === 0 ? (
            <Empty>
              <EmptyDescription>No sources.</EmptyDescription>
            </Empty>
          ) : (
            <CardList>
              {sourceGroups.map((group) => (
                <li key={group.key} className="flex flex-col gap-1 px-3 py-2">
                  <span className="truncate text-sm">{group.label}</span>
                  <span className="flex flex-wrap items-center gap-1.5">
                    {group.isTrusted && <Badge variant="info">Trusted</Badge>}
                    {group.isContributor && <Badge variant="violet">Contributor</Badge>}
                    {group.isChecked ? (
                      <Badge variant="success">Checked</Badge>
                    ) : isAdmin ? (
                      <Button
                        variant="outline"
                        size="xs"
                        disabled={checkSources.isPending || checkPrintings.isPending}
                        onClick={() => checkGroup(group)}
                      >
                        <CheckCheckIcon />
                        Check
                      </Button>
                    ) : (
                      <Badge variant="warning">Unchecked</Badge>
                    )}
                    {group.rowCount > 1 && (
                      <span className="text-muted-foreground text-xs">{group.rowCount} rows</span>
                    )}
                  </span>
                </li>
              ))}
            </CardList>
          )}
        </section>
      </div>
    </div>
  );
}
