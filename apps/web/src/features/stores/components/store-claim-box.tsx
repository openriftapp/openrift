import { STORE_CLAIM_MESSAGE_MAX } from "@openrift/shared/contracts/store-management";
import { Link } from "@tanstack/react-router";
import { useState } from "react";

import { Heading } from "@/components/heading";
import { SaveError } from "@/components/save-error";
import { Button, buttonVariants } from "@/components/ui/button";
import { Callout } from "@/components/ui/callout";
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
import { Textarea } from "@/components/ui/textarea";
import { useClaimStore, useMyStores } from "@/features/stores/hooks/use-store-management";
import { useUserId } from "@/hooks/use-session";
import { runReportedMutation } from "@/lib/run-reported-mutation";
import { m } from "@/paraglide/messages.js";

export function StoreClaimBox({ slug, name }: { slug: string; name: string }) {
  const userId = useUserId();
  const { data: mine } = useMyStores();
  const isPending =
    mine?.claims.some((claim) => claim.status === "pending" && claim.storeSlug === slug) ?? false;

  return (
    <Callout className="flex flex-col items-start gap-3">
      <Heading level={3} as="h2">
        {m.stores_claim_title()}
      </Heading>
      <p className="text-muted-foreground">
        {isPending ? m.stores_claim_pending() : m.stores_claim_body()}
      </p>
      {userId === null ? (
        <Link
          rel="nofollow"
          to="/login"
          search={{ redirect: `/stores/${slug}`, email: undefined }}
          className={buttonVariants()}
        >
          {m.stores_claim_sign_in()}
        </Link>
      ) : (
        !isPending && <ClaimButton slug={slug} name={name} />
      )}
    </Callout>
  );
}

function ClaimButton({ slug, name }: { slug: string; name: string }) {
  const claim = useClaimStore();
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState("");

  async function submit() {
    if (
      await runReportedMutation(() =>
        claim.mutateAsync({ storeSlug: slug, message: message.trim() }),
      )
    ) {
      setOpen(false);
    }
  }

  return (
    <>
      <Button onClick={() => setOpen(true)}>{m.stores_claim_button()}</Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogForm onSubmit={() => void submit()}>
            <DialogHeader>
              <DialogTitle>{m.stores_claim_dialog_title({ store: name })}</DialogTitle>
              <DialogDescription>{m.stores_claim_dialog_description()}</DialogDescription>
            </DialogHeader>
            <Field>
              <FieldLabel htmlFor="store-claim-message">
                {m.stores_claim_message_label()}
              </FieldLabel>
              <Textarea
                id="store-claim-message"
                value={message}
                maxLength={STORE_CLAIM_MESSAGE_MAX}
                onChange={(event) => setMessage(event.target.value)}
              />
            </Field>
            <SaveError error={claim.error} />
            <DialogFooter>
              <DialogCancel />
              <Button type="submit" disabled={message.trim() === ""} pending={claim.isPending}>
                {m.stores_claim_submit()}
              </Button>
            </DialogFooter>
          </DialogForm>
        </DialogContent>
      </Dialog>
    </>
  );
}
