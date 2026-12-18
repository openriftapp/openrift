import type { PlayriftboundEventImportResult } from "@openrift/shared/contracts/meta-submissions";
import { Link } from "@tanstack/react-router";
import { CircleCheckIcon, TriangleAlertIcon } from "lucide-react";
import { useState } from "react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Dialog,
  DialogCancel,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { DialogForm } from "@/components/ui/dialog-form";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { MetaContributeBandShell } from "@/features/meta/components/meta-contribute-band";
import type { MetaEventSuggestionOutcome } from "@/features/meta/hooks/use-meta-submissions";
import { useSuggestPlayriftboundEvent } from "@/features/meta/hooks/use-meta-submissions";
import {
  metaEventSuggestionProblem,
  metaEventSuggestionSentence,
} from "@/features/meta/lib/meta-submission-copy";
import { useUserId } from "@/hooks/use-session";
import { useSignInSearch } from "@/hooks/use-sign-in-search";
import { runReportedMutation } from "@/lib/run-reported-mutation";
import { m } from "@/paraglide/messages.js";

export function MetaSuggestEventBand() {
  const userId = useUserId();
  const signIn = useSignInSearch();
  const [open, setOpen] = useState(false);

  return (
    <>
      <MetaContributeBandShell
        title={m.meta_suggest_event_title()}
        description={m.meta_suggest_event_description()}
        action={
          userId === null ? (
            <Link
              rel="nofollow"
              to={signIn.to}
              search={signIn.search}
              className={buttonVariants({ variant: "outline" })}
            >
              {m.meta_suggest_event_sign_in()}
            </Link>
          ) : (
            <Button variant="outline" onClick={() => setOpen(true)}>
              {m.meta_suggest_event_open()}
            </Button>
          )
        }
      />
      {open && <MetaSuggestEventDialog onClose={() => setOpen(false)} />}
    </>
  );
}

function MetaSuggestEventDialog({ onClose }: { onClose: () => void }) {
  const suggest = useSuggestPlayriftboundEvent();
  const [link, setLink] = useState("");
  const [result, setResult] = useState<PlayriftboundEventImportResult | null>(null);
  const [problem, setProblem] = useState("");

  async function handleSubmit() {
    if (link.trim() === "") {
      return;
    }
    setProblem("");
    setResult(null);
    let outcome: MetaEventSuggestionOutcome | undefined;
    const ok = await runReportedMutation(async () => {
      outcome = await suggest.mutateAsync({ link: link.trim() });
    });
    if (!ok || !outcome) {
      return;
    }
    if (outcome.ok) {
      setResult(outcome.result);
    } else {
      setProblem(metaEventSuggestionProblem(outcome.problem));
    }
  }

  const found = result !== null && (result.outcome === "added" || result.outcome === "known");

  return (
    <Dialog open onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogForm onSubmit={() => void handleSubmit()}>
          <DialogHeader>
            <DialogTitle>{m.meta_suggest_event_dialog_title()}</DialogTitle>
            <DialogDescription>{m.meta_suggest_event_dialog_description()}</DialogDescription>
          </DialogHeader>

          <Field>
            <FieldLabel htmlFor="meta-suggest-event-link">
              {m.meta_suggest_event_link_label()}
            </FieldLabel>
            <Input
              id="meta-suggest-event-link"
              value={link}
              onChange={(event) => setLink(event.target.value)}
              placeholder="https://playriftbound.com/en-US/events/…"
              autoComplete="off"
              required
            />
          </Field>

          {result !== null && (
            <Alert variant={found ? "default" : "destructive"}>
              {found ? <CircleCheckIcon /> : <TriangleAlertIcon />}
              <AlertTitle>{metaEventSuggestionSentence(result)}</AlertTitle>
              {result.metaEventSlug !== null && (
                <AlertDescription>
                  <Link
                    to="/meta/$slug"
                    params={{ slug: result.metaEventSlug }}
                    className="underline underline-offset-2"
                  >
                    {m.meta_suggest_event_view()}
                  </Link>
                </AlertDescription>
              )}
            </Alert>
          )}
          {problem !== "" && (
            <Alert variant="destructive">
              <TriangleAlertIcon />
              <AlertTitle>{problem}</AlertTitle>
            </Alert>
          )}

          <DialogFooter>
            <DialogCancel type="button">{m.common_close()}</DialogCancel>
            <Button type="submit" pending={suggest.isPending}>
              {m.meta_suggest_event_submit()}
            </Button>
          </DialogFooter>
        </DialogForm>
      </DialogContent>
    </Dialog>
  );
}
