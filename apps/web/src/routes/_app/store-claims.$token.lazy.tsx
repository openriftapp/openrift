import { createLazyFileRoute } from "@tanstack/react-router";

import { StoreClaimAnswerPage } from "@/features/stores/components/store-claim-answer-page";

export const Route = createLazyFileRoute("/_app/store-claims/$token")({
  component: StoreClaimRoute,
});

function StoreClaimRoute() {
  const { token } = Route.useParams();
  return <StoreClaimAnswerPage token={token} />;
}
