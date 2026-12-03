import { USER_SUBMISSION_PROVIDER } from "@openrift/shared/contracts/card-submissions";
import type { CandidateCardResponse } from "@openrift/shared/types/api/admin";
import { ArrowRightIcon, BanIcon, CopyCheckIcon, MessageSquareIcon } from "lucide-react";

import { DropdownMenuItem } from "@/components/ui/dropdown-menu";

export function CandidateCardMenuItems({
  row,
  isAdmin,
  onAcceptAll,
  onIgnoreSource,
  onResolveSubmission,
  onMoveSubmission,
}: {
  row: CandidateCardResponse;
  isAdmin: boolean;
  onAcceptAll: () => void;
  onIgnoreSource: (input: { provider: string; externalId: string }) => void;
  onResolveSubmission: (candidateCardId: string, mode: "reject" | "reply") => void;
  onMoveSubmission?: (candidateCardId: string) => void;
}) {
  // A submission's external_id is minted per submission and never re-uploaded, so ignoring it is rejecting it.
  const isUserSubmission = row.provider === USER_SUBMISSION_PROVIDER;
  return (
    <>
      <DropdownMenuItem onClick={onAcceptAll}>
        <CopyCheckIcon />
        Accept all fields
      </DropdownMenuItem>
      {isAdmin && isUserSubmission && (
        <DropdownMenuItem onClick={() => onResolveSubmission(row.id, "reply")}>
          <MessageSquareIcon />
          Reply to contributor
        </DropdownMenuItem>
      )}
      {isAdmin && isUserSubmission && onMoveSubmission && (
        <DropdownMenuItem onClick={() => onMoveSubmission(row.id)}>
          <ArrowRightIcon />
          Move to another card…
        </DropdownMenuItem>
      )}
      {isAdmin && (
        <DropdownMenuItem
          variant="destructive"
          onClick={() => {
            if (isUserSubmission) {
              onResolveSubmission(row.id, "reject");
              return;
            }
            onIgnoreSource({ provider: row.provider, externalId: row.externalId });
          }}
        >
          <BanIcon />
          {isUserSubmission ? "Reject submission" : "Ignore permanently"}
        </DropdownMenuItem>
      )}
    </>
  );
}
