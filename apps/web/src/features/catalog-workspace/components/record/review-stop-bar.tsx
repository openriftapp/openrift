import { Link, useLocation } from "@tanstack/react-router";
import { ChevronLeftIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { TextLink } from "@/components/ui/text-link";
import { useAdminAccess } from "@/features/admin/hooks/use-admin";
import { useAdminCardDetail } from "@/features/admin/hooks/use-admin-card-queries";
import { useProviderSettings } from "@/features/admin/hooks/use-provider-settings";
import { buildAttentionSubmissions } from "@/features/admin/lib/attention-items";
import { Kbd } from "@/features/catalog-workspace/components/record/kbd";
import { RecordBanner } from "@/features/catalog-workspace/components/record/record-pane";
import { useReviewNavigation } from "@/features/catalog-workspace/hooks/use-card-pass";
import { useWorkspaceKeyboard } from "@/features/catalog-workspace/hooks/use-workspace-keyboard";
import { buildCardPass } from "@/features/catalog-workspace/lib/card-pass";
import type { ReviewStop, ReviewTrail } from "@/features/catalog-workspace/lib/review-stops";
import {
  nextPendingStop,
  reviewStops,
  stopNavigation,
} from "@/features/catalog-workspace/lib/review-stops";
import { useCostKeywords } from "@/hooks/use-keyword-styles";

export function ReviewStopBar({ current }: { current: ReviewStop }) {
  const trail = useLocation({ select: (location) => location.state.workspaceReview });
  return trail === undefined ? null : <StopBar trail={trail} current={current} />;
}

function StopBar({ trail, current }: { trail: ReviewTrail; current: ReviewStop }) {
  const { data: detail } = useAdminCardDetail(trail.cardSlug);
  const { data: providerData } = useProviderSettings();
  const { data: access } = useAdminAccess();
  const costKeywords = useCostKeywords();
  const review = useReviewNavigation(trail.cardSlug, trail);
  const pass =
    detail === undefined
      ? null
      : buildCardPass(detail, {
          providerSettings: providerData.providerSettings,
          submissions: buildAttentionSubmissions(detail, costKeywords),
          costKeywords,
          isAdmin: access?.isAdmin === true,
        });
  const stops = pass === null ? [] : reviewStops(pass);
  const next = nextPendingStop(stops, current);
  const navigation = {
    goNext: () => {
      if (pass !== null) {
        review.advance(next, trail);
      }
    },
    goPrev: review.goPrev,
  };
  useWorkspaceKeyboard(navigation);
  if (detail === undefined) {
    return null;
  }
  return (
    <RecordBanner>
      <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <TextLink
          variant="muted"
          className="inline-flex min-w-0 flex-1 items-center gap-1"
          render={<Link {...stopNavigation({ kind: "card" }, trail)} />}
        >
          <ChevronLeftIcon className="size-4" />
          Back to {detail.displayName}
        </TextLink>
        <Button size="sm" onClick={() => navigation.goNext()}>
          {next === null ? "Next card" : "Next printing"}
          <Kbd>↵</Kbd>
        </Button>
      </span>
    </RecordBanner>
  );
}
