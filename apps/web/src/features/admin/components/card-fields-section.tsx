import type { AcceptCardField } from "@openrift/shared/contracts/admin/card-mutations";
import {
  isAcceptCardField,
  REQUIRED_CARD_FIELD_KEYS,
} from "@openrift/shared/contracts/admin/card-mutations";
import type {
  AdminCardResponse,
  CandidateCardResponse,
  CandidatePrintingResponse,
  ProviderSettingResponse,
} from "@openrift/shared/types/api/admin";
import { CheckCheckIcon } from "lucide-react";
import { useState } from "react";

import {
  SectionHeader,
  SectionHeaderActions,
  SectionHeaderTitle,
} from "@/components/section-header";
import { Button } from "@/components/ui/button";
import { CandidateCardMenuItems } from "@/features/admin/components/candidate-card-menu-items";
import type {
  CandidateCardFieldKey,
  FieldDef,
} from "@/features/admin/components/candidate-field-defs";
import { CandidateSpreadsheet } from "@/features/admin/components/candidate-spreadsheet";
import type { MovedCardDestination } from "@/features/admin/components/move-submission-dialog";
import { MoveSubmissionDialog } from "@/features/admin/components/move-submission-dialog";
import { SubmissionResolutionDialog } from "@/features/admin/components/submission-resolution-dialog";
import {
  useAcceptCardField,
  useCheckCandidateCard,
  useUncheckCandidateCard,
} from "@/features/admin/hooks/use-admin-card-mutations";
import { useIgnoreCandidateCard } from "@/features/admin/hooks/use-ignored-candidates";
import { acceptFieldWithUndo } from "@/features/admin/lib/accept-undo";
import { candidateFieldValue, getProviderLabel } from "@/features/admin/lib/candidate-rows";
import { buildSourceSubmitters } from "@/features/admin/lib/candidate-submitter";
import type { RunWrite } from "@/features/admin/lib/run-write";
import { runWriteDirectly } from "@/features/admin/lib/run-write";
import { withSignal } from "@/lib/write-signal";

interface CardSourceColumnActionsProps {
  row?: CandidateCardResponse | CandidatePrintingResponse;
  cardId: string;
  candidateCardFields: FieldDef<CandidateCardFieldKey>[];
  onAcceptField: (input: {
    cardId: string;
    field: AcceptCardField;
    value: unknown;
    source?: "manual" | "provider";
  }) => void;
  onIgnoreSource: (input: { provider: string; externalId: string }) => void;
  onResolveSubmission: (candidateCardId: string, mode: "reject" | "reply") => void;
  onMoveSubmission: (candidateCardId: string) => void;
  isAdmin: boolean;
}

function CardSourceColumnActions({
  row,
  cardId,
  candidateCardFields,
  onAcceptField,
  onIgnoreSource,
  onResolveSubmission,
  onMoveSubmission,
  isAdmin,
}: CardSourceColumnActionsProps) {
  if (!row) {
    return null;
  }
  return (
    <CandidateCardMenuItems
      row={row as CandidateCardResponse}
      isAdmin={isAdmin}
      onAcceptAll={() => {
        for (const field of candidateCardFields) {
          // The grid also carries read-only provider columns the accept endpoint does not take.
          if (!isAcceptCardField(field.key)) {
            continue;
          }
          const val = candidateFieldValue(row, field.key);
          if (val !== null && val !== undefined && val !== "") {
            onAcceptField({ cardId, field: field.key, value: val, source: "provider" });
          }
        }
      }}
      onIgnoreSource={onIgnoreSource}
      onResolveSubmission={onResolveSubmission}
      onMoveSubmission={onMoveSubmission}
    />
  );
}

interface CardFieldsSectionProps {
  card: AdminCardResponse;
  sources: CandidateCardResponse[];
  candidateCardFields: FieldDef<CandidateCardFieldKey>[];
  providerSettings: ProviderSettingResponse[];
  onCheckAllSources: () => void;
  isCheckingAllSources: boolean;
  invalidates: readonly (readonly unknown[])[];
  isAdmin: boolean;
  focusField?: string;
  hideHeading?: boolean;
  checkableCount?: number;
  agreedFieldsOpenByDefault?: boolean;
  onFieldAccepted?: (accepted: {
    fieldLabel: string;
    sourceLabel: string;
    revert: {
      cardId: string;
      field: AcceptCardField;
      value: unknown;
      source?: "provider" | "manual";
    };
  }) => void;
  runWrite?: RunWrite;
  cardDestination?: MovedCardDestination;
}

export function CardFieldsSection({
  card,
  sources,
  candidateCardFields,
  providerSettings,
  onCheckAllSources,
  isCheckingAllSources,
  invalidates,
  isAdmin,
  focusField,
  hideHeading = false,
  checkableCount,
  agreedFieldsOpenByDefault,
  onFieldAccepted,
  runWrite = runWriteDirectly,
  cardDestination,
}: CardFieldsSectionProps) {
  const acceptCardField = useAcceptCardField(invalidates);
  const checkCandidateCard = useCheckCandidateCard(invalidates);
  const uncheckCandidateCard = useUncheckCandidateCard(invalidates);
  const ignoreCardSource = useIgnoreCandidateCard();
  // The column menu is cloned per source column; dialog state must live here, not in the menu.
  const [resolution, setResolution] = useState<{
    candidateCardId: string;
    mode: "reject" | "reply";
  } | null>(null);
  const [moving, setMoving] = useState<string | null>(null);

  const uncheckedCount = checkableCount ?? sources.filter((s) => !s.checkedAt).length;
  const submitters = buildSourceSubmitters(sources);
  const resolutionSource = sources.find((s) => s.id === resolution?.candidateCardId);

  return (
    <section className="space-y-2">
      <SectionHeader align="center">
        {!hideHeading && <SectionHeaderTitle>Card fields</SectionHeaderTitle>}
        {isAdmin && uncheckedCount > 0 && (
          <SectionHeaderActions className="ml-auto">
            <Button
              variant="outline"
              size="sm"
              disabled={isCheckingAllSources}
              onClick={onCheckAllSources}
            >
              <CheckCheckIcon />
              Check {uncheckedCount} unchecked
            </Button>
          </SectionHeaderActions>
        )}
      </SectionHeader>
      <CandidateSpreadsheet
        fields={candidateCardFields}
        requiredKeys={REQUIRED_CARD_FIELD_KEYS}
        activeRow={{ ...card }}
        candidateRows={sources}
        submitters={submitters}
        providerSettings={providerSettings}
        focusField={focusField}
        agreedFieldsOpenByDefault={agreedFieldsOpenByDefault}
        onCellClick={(field, value, candidateId) => {
          if (!isAcceptCardField(field)) {
            return;
          }
          const row = sources.find((source) => source.id === candidateId);
          const fieldLabel =
            candidateCardFields.find((entry) => entry.key === field)?.label ?? field;
          const sourceLabel = row === undefined ? "this source" : getProviderLabel(row);
          void runWrite((signal) => {
            const accept = withSignal(acceptCardField.mutateAsync, signal);
            return acceptFieldWithUndo({
              accept,
              input: { cardId: card.id, field, value, source: "provider" },
              fieldLabel,
              sourceLabel,
              previousValue: (card as Record<string, unknown>)[field],
              onAccepted:
                onFieldAccepted === undefined
                  ? undefined
                  : (revert) => onFieldAccepted({ fieldLabel, sourceLabel, revert }),
            });
          });
        }}
        onActiveChange={(field, value) => {
          if (value === undefined || !isAcceptCardField(field)) {
            return;
          }
          void runWrite((signal) =>
            acceptCardField.mutateAsync({ cardId: card.id, field, value }, { signal }),
          );
        }}
        onCheck={
          isAdmin
            ? (candidateId) =>
                void runWrite((signal) => checkCandidateCard.mutateAsync(candidateId, { signal }))
            : undefined
        }
        onUncheck={
          isAdmin
            ? (candidateId) =>
                void runWrite((signal) => uncheckCandidateCard.mutateAsync(candidateId, { signal }))
            : undefined
        }
        columnActions={
          <CardSourceColumnActions
            cardId={card.id}
            candidateCardFields={candidateCardFields}
            onAcceptField={(input) =>
              void runWrite((signal) => acceptCardField.mutateAsync(input, { signal }))
            }
            onIgnoreSource={(input) =>
              void runWrite((signal) => ignoreCardSource.mutateAsync(input, { signal }))
            }
            onResolveSubmission={(candidateCardId, mode) =>
              setResolution({ candidateCardId, mode })
            }
            onMoveSubmission={setMoving}
            isAdmin={isAdmin}
          />
        }
      />
      <MoveSubmissionDialog
        candidateCardId={moving}
        submitterName={sources.find((source) => source.id === moving)?.submittedByName ?? null}
        scope={{ cardSlug: card.slug }}
        runWrite={runWrite}
        cardDestination={cardDestination}
        onOpenChange={(open) => {
          if (!open) {
            setMoving(null);
          }
        }}
      />
      <SubmissionResolutionDialog
        candidateCardId={resolution?.candidateCardId ?? null}
        mode={resolution?.mode ?? "reply"}
        runWrite={runWrite}
        onOpenChange={(open) => {
          if (!open) {
            setResolution(null);
          }
        }}
        onConfirmed={() => {
          // The rejection itself is the ignore; the dialog only owns the
          // message that goes with it.
          if (resolution?.mode === "reject" && resolutionSource) {
            const input = {
              provider: resolutionSource.provider,
              externalId: resolutionSource.externalId,
            };
            void runWrite((signal) => ignoreCardSource.mutateAsync(input, { signal }));
          }
        }}
      />
    </section>
  );
}
