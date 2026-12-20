import type { CardSubmissionStatusResponse } from "@openrift/shared/contracts/card-submissions";
import { formatDay } from "@openrift/shared/format-date";
import { Link } from "@tanstack/react-router";
import { FileTextIcon } from "lucide-react";

import { PageTopBarBack } from "@/components/layout/page-top-bar";
import { SubmissionStatusRow, SubmissionsPageFrame } from "@/components/submissions-page";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { TextLink } from "@/components/ui/text-link";
import { PendingSubmissionDetails } from "@/features/contribute/components/pending-submission-details";
import { useCardSubmissions } from "@/features/contribute/hooks/use-card-submissions";
import {
  submissionKindLabels,
  submissionReasonSentence,
  submissionStatusBadgeVariant,
  submissionStatusHints,
  submissionStatusLabels,
} from "@/features/contribute/lib/card-submission-copy";
import { m } from "@/paraglide/messages.js";

function SubmissionRow({ submission }: { submission: CardSubmissionStatusResponse }) {
  const cardLink = submission.cardSlug;

  return (
    <SubmissionStatusRow
      title={
        cardLink ? (
          <TextLink
            variant="inherit"
            className="font-medium"
            render={<Link to="/cards/$cardSlug/{-$printingSlug}" params={{ cardSlug: cardLink }} />}
          >
            {submission.cardName}
          </TextLink>
        ) : (
          <span className="font-medium">{submission.cardName}</span>
        )
      }
      subtitle={submissionKindLabels()[submission.kind]}
      badges={
        <Badge variant={submissionStatusBadgeVariant[submission.status]}>
          {submissionStatusLabels()[submission.status]}
        </Badge>
      }
      dates={
        <>
          {m.contribute_submissions_sent({ date: formatDay(submission.createdAt) })}
          {submission.resolvedAt
            ? ` ${m.contribute_submissions_reviewed({ date: formatDay(submission.resolvedAt) })}`
            : ""}
        </>
      }
      explanation={submissionReasonSentence(submission.reason, submission.resolutionNote)}
      resolutionNote={submission.resolutionNote}
      hint={submissionStatusHints()[submission.status]}
      note={submission.note}
      footer={
        submission.status === "pending" ? (
          <PendingSubmissionDetails id={submission.id} note={submission.note} />
        ) : null
      }
    />
  );
}

export function MySubmissionsPage() {
  const { data, isPending, hasNextPage, isFetchingNextPage, fetchNextPage } = useCardSubmissions();
  const submissions = data?.pages.flatMap((page) => page.items) ?? [];

  return (
    <SubmissionsPageFrame
      back={<PageTopBarBack to="/contribute" aria-label={m.contribute_back()} />}
      title={m.contribute_submissions_title()}
      description={m.contribute_submissions_description()}
      action={
        <Link to="/contribute/card" className={buttonVariants()}>
          {m.contribute_submissions_cta()}
        </Link>
      }
      empty={{
        icon: FileTextIcon,
        title: m.contribute_submissions_empty_title(),
        description: m.contribute_submissions_empty_description(),
      }}
      isPending={isPending}
      count={submissions.length}
      hasNextPage={hasNextPage}
      isFetchingNextPage={isFetchingNextPage}
      onLoadMore={() => void fetchNextPage()}
      loadMoreLabel={m.contribute_submissions_older()}
    >
      {submissions.map((submission) => (
        <SubmissionRow key={submission.id} submission={submission} />
      ))}
    </SubmissionsPageFrame>
  );
}
