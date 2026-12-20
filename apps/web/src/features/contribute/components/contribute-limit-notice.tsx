import type { CardSubmissionSummaryResponse } from "@openrift/shared/contracts/card-submissions";
import { formatRelativeTime } from "@openrift/shared/format-date";
import { ClockIcon } from "lucide-react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { useCardSubmissionSummary } from "@/features/contribute/hooks/use-card-submission-summary";
import { photosUsedUp, submissionsUsedUp } from "@/features/contribute/lib/submission-allowance";
import { DATE_WORDS } from "@/lib/date-words";
import { formatCount } from "@/lib/format";
import { m } from "@/paraglide/messages.js";

const MB = 1024 * 1024;

function freesIn(freesAt: string | null): string {
  return freesAt === null ? "" : formatRelativeTime(freesAt, { words: DATE_WORDS, compound: true });
}

export function SubmissionLimitNotice() {
  const { data } = useCardSubmissionSummary();
  if (data === undefined || !submissionsUsedUp(data)) {
    return null;
  }
  return (
    <Alert>
      <ClockIcon className="size-4" />
      <AlertTitle>{m.contribute_limit_submissions_title()}</AlertTitle>
      <AlertDescription>
        {m.contribute_limit_submissions_body({
          limit: formatCount(data.submissions.limit),
          when: freesIn(data.submissions.freesAt),
        })}
      </AlertDescription>
    </Alert>
  );
}

/** Hidden while the submission cap is used up: that notice already blocks the form. */
export function PhotoLimitNotice({
  summary,
  includeSubmissionLimit = true,
}: {
  summary: CardSubmissionSummaryResponse;
  includeSubmissionLimit?: boolean;
}) {
  if ((includeSubmissionLimit && submissionsUsedUp(summary)) || !photosUsedUp(summary)) {
    return null;
  }
  return (
    <Alert>
      <ClockIcon className="size-4" />
      <AlertTitle>{m.contribute_limit_photos_title()}</AlertTitle>
      <AlertDescription>
        {m.contribute_limit_photos_body({
          limit: formatCount(summary.photos.limit),
          megabytes: formatCount(Math.floor(summary.photos.bytesLimit / MB)),
          when: freesIn(summary.photos.freesAt),
        })}
      </AlertDescription>
    </Alert>
  );
}
