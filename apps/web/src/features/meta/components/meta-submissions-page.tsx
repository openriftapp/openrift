import { formatDay } from "@openrift/shared/format-date";
import type { MetaSubmission } from "@openrift/shared/types/api/meta";
import { Link } from "@tanstack/react-router";
import { ScrollTextIcon } from "lucide-react";

import { PageTopBarBack } from "@/components/layout/page-top-bar";
import { SubmissionStatusRow, SubmissionsPageFrame } from "@/components/submissions-page";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { TextLink } from "@/components/ui/text-link";
import { useMetaSubmissions } from "@/features/meta/hooks/use-meta-submissions";
import {
  metaSubmissionExplanation,
  metaSubmissionKindLabels,
  metaSubmissionStatusBadgeVariant,
  metaSubmissionStatusHints,
  metaSubmissionStatusLabels,
} from "@/features/meta/lib/meta-submission-copy";
import { m } from "@/paraglide/messages.js";

function SubmissionRow({ submission }: { submission: MetaSubmission }) {
  const shareToken = submission.acceptedDeckToken;

  return (
    <SubmissionStatusRow
      title={<span className="font-medium">{submission.eventName}</span>}
      subtitle={submission.playerName}
      badges={
        <>
          <Badge variant="neutral">{metaSubmissionKindLabels()[submission.kind]}</Badge>
          <Badge variant={metaSubmissionStatusBadgeVariant[submission.status]}>
            {metaSubmissionStatusLabels(submission.kind)[submission.status]}
          </Badge>
        </>
      }
      dates={
        submission.resolvedAt
          ? m.meta_submission_sent_reviewed_line({
              sent: formatDay(submission.createdAt),
              reviewed: formatDay(submission.resolvedAt),
            })
          : m.meta_submission_sent_line({ sent: formatDay(submission.createdAt) })
      }
      explanation={metaSubmissionExplanation(
        submission.resolutionReason,
        submission.resolutionNote,
      )}
      hint={metaSubmissionStatusHints(submission.kind)[submission.status]}
      note={submission.note}
      footer={
        shareToken ? (
          <TextLink
            className="self-start text-sm"
            render={<Link to="/meta/decks/$token" params={{ token: shareToken }} />}
          >
            {m.meta_submissions_see_deck()}
          </TextLink>
        ) : null
      }
    />
  );
}

export function MetaSubmissionsPage() {
  const { data, isPending, hasNextPage, isFetchingNextPage, fetchNextPage } = useMetaSubmissions();
  const submissions = data?.pages.flatMap((page) => page.items) ?? [];

  return (
    <SubmissionsPageFrame
      back={<PageTopBarBack to="/meta" />}
      title={m.meta_submissions_title()}
      description={m.meta_submissions_lead()}
      action={
        <Link rel="nofollow" to="/meta/submit" className={buttonVariants()}>
          {m.meta_contribute_send_decklist()}
        </Link>
      }
      empty={{
        icon: ScrollTextIcon,
        title: m.meta_submissions_empty_title(),
        description: m.meta_submissions_empty_description(),
      }}
      isPending={isPending}
      count={submissions.length}
      hasNextPage={hasNextPage}
      isFetchingNextPage={isFetchingNextPage}
      onLoadMore={() => void fetchNextPage()}
      loadMoreLabel={m.meta_submissions_show_older()}
    >
      {submissions.map((submission) => (
        <SubmissionRow key={submission.id} submission={submission} />
      ))}
    </SubmissionsPageFrame>
  );
}
