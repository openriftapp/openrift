import { PageHero } from "@/components/layout/page-hero";
import { SaveError } from "@/components/save-error";
import { Button } from "@/components/ui/button";
import { Callout } from "@/components/ui/callout";
import { useAnswerClaim, useClaimConfirmation } from "@/features/stores/hooks/use-store-management";
import { cn, PAGE_WIDTH } from "@/lib/utils";
import { m } from "@/paraglide/messages.js";

export function StoreClaimAnswerPage({ token }: { token: string }) {
  const { data } = useClaimConfirmation(token);
  const answer = useAnswerClaim();
  const claimant = data.claimantName ?? m.stores_answer_someone();

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PageHero
        title={data.storeName}
        lead={m.stores_answer_lead({ claimant, store: data.storeName })}
        compactTitle
      />
      <div className={cn(PAGE_WIDTH.capped, "px-safe flex flex-col items-start gap-5 pt-3 pb-10")}>
        <Callout className="max-w-xl whitespace-pre-line">{data.message}</Callout>
        {data.answer === null ? (
          <>
            <SaveError error={answer.error} />
            <p className="font-medium">{m.stores_answer_question({ claimant })}</p>
            <div className="flex flex-wrap gap-2">
              <Button
                disabled={answer.isPending}
                pending={answer.isPending && answer.variables.answer === "confirmed"}
                onClick={() => answer.mutate({ token, answer: "confirmed" })}
              >
                {m.stores_answer_yes()}
              </Button>
              <Button
                variant="outline"
                disabled={answer.isPending}
                pending={answer.isPending && answer.variables.answer === "denied"}
                onClick={() => answer.mutate({ token, answer: "denied" })}
              >
                {m.stores_answer_no()}
              </Button>
            </div>
          </>
        ) : (
          <p>
            {data.answer === "confirmed"
              ? m.stores_answer_thanks_yes()
              : m.stores_answer_thanks_no()}
          </p>
        )}
      </div>
    </div>
  );
}
