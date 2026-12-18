import type { PlayriftboundEventImportResult } from "@openrift/shared/contracts/meta-submissions";
import { Link } from "@tanstack/react-router";
import { useState } from "react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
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
import { useImportPlayriftboundEvent } from "@/features/admin/hooks/use-admin-meta-mirror";
import { runReportedMutation } from "@/lib/run-reported-mutation";

function playriftboundImportSentence(result: PlayriftboundEventImportResult): string {
  const event = result.eventName ?? "";
  switch (result.outcome) {
    case "added": {
      return result.metaEventSlug === null
        ? `Added "${event}" to the mirror. It did not pass the auto-publish rule.`
        : `Added and published "${event}".`;
    }
    case "known": {
      return `"${event}" was already in the mirror.`;
    }
    case "not_found": {
      return "The source has no Riftbound event with that id.";
    }
    case "unavailable": {
      return "The source is cooling down or refused the request. Try again later.";
    }
    case "busy": {
      return "Another event fetch is running. Try again when it finishes.";
    }
  }
}

export function MetaMirrorImportDialog({ onClose }: { onClose: () => void }) {
  const importEvent = useImportPlayriftboundEvent();
  const [link, setLink] = useState("");
  const [result, setResult] = useState<PlayriftboundEventImportResult | null>(null);

  async function handleSubmit() {
    if (link.trim() === "") {
      return;
    }
    setResult(null);
    let imported: PlayriftboundEventImportResult | undefined;
    const ok = await runReportedMutation(async () => {
      imported = await importEvent.mutateAsync({ link: link.trim() });
    });
    if (ok && imported) {
      setResult(imported);
    }
  }

  return (
    <Dialog open onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogForm onSubmit={() => void handleSubmit()}>
          <DialogHeader>
            <DialogTitle>Add a playriftbound event</DialogTitle>
            <DialogDescription>
              For events the search leaves out, such as unlisted ones. The auto-publish rule decides
              whether it is published.
            </DialogDescription>
          </DialogHeader>

          <Field>
            <FieldLabel htmlFor="mirror-import-link">Event link or id</FieldLabel>
            <Input
              id="mirror-import-link"
              value={link}
              onChange={(event) => setLink(event.target.value)}
              autoComplete="off"
              required
            />
          </Field>

          {result !== null && (
            <Alert>
              <AlertTitle>{playriftboundImportSentence(result)}</AlertTitle>
              {result.metaEventSlug !== null && (
                <AlertDescription>
                  <Link
                    to="/meta/$slug"
                    params={{ slug: result.metaEventSlug }}
                    className="underline underline-offset-2"
                  >
                    Open the event
                  </Link>
                </AlertDescription>
              )}
            </Alert>
          )}

          <DialogFooter>
            <DialogCancel type="button">Close</DialogCancel>
            <Button type="submit" pending={importEvent.isPending}>
              Add event
            </Button>
          </DialogFooter>
        </DialogForm>
      </DialogContent>
    </Dialog>
  );
}
