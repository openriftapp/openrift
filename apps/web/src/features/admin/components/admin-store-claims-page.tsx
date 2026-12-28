import type { AdminStoreClaim } from "@openrift/shared/types/api/store-management";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";

import { ConfirmActionButton } from "@/components/confirm-action-dialog";
import { EmptyState } from "@/components/empty-state";
import { SettingsSection } from "@/components/layout/settings-section";
import { TextFieldDialog } from "@/components/text-field-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ExternalAnchor } from "@/components/ui/external-anchor";
import { Input } from "@/components/ui/input";
import { RowList, RowListItem } from "@/components/ui/row-list";
import { TextLink } from "@/components/ui/text-link";
import { AdminInstant } from "@/features/admin/components/admin-instant";
import { AdminPageTopBar } from "@/features/admin/components/admin-page-top-bar";
import {
  useAdminStoreClaims,
  useApproveClaim,
  useRejectClaim,
  useRemoveStoreOwner,
  useSendClaimConfirmation,
} from "@/features/stores/hooks/use-store-management";
import { countryLabel } from "@/lib/country";
import { errorText } from "@/lib/error-text";
import { runReportedMutation } from "@/lib/run-reported-mutation";

export function AdminStoreClaimsPage() {
  const { data } = useAdminStoreClaims();
  const removeOwner = useRemoveStoreOwner();

  return (
    <div className="flex max-w-3xl flex-col gap-8">
      <AdminPageTopBar title="Store claims" />
      {data.items.length === 0 ? (
        <EmptyState title="No open claims" />
      ) : (
        <div className="flex flex-col gap-4">
          {data.items.map((claim) => (
            <ClaimCard key={claim.id} claim={claim} />
          ))}
        </div>
      )}
      <SettingsSection title="Managed stores">
        {data.managed.length === 0 ? (
          <EmptyState title="No managed stores yet" />
        ) : (
          <RowList variant="divided">
            {data.managed.map((store) => (
              <RowListItem key={store.slug} className="justify-between">
                <span className="flex min-w-0 flex-col">
                  <TextLink render={<Link to="/stores/$slug" params={{ slug: store.slug }} />}>
                    {store.name}
                  </TextLink>
                  <span className="text-muted-foreground text-sm">
                    {[store.city, `Organization ${store.organizationName}`]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </span>
                <ConfirmActionButton
                  title={`Remove the owner of ${store.name}?`}
                  description="The page goes back to the listed facts. The logo, texts, hours, links and groups are deleted."
                  confirmLabel="Remove owner"
                  onConfirm={() => removeOwner.mutateAsync(store.slug)}
                  trigger={<Button size="sm" variant="ghost-destructive" />}
                >
                  Remove owner
                </ConfirmActionButton>
              </RowListItem>
            ))}
          </RowList>
        )}
      </SettingsSection>
    </div>
  );
}

function ClaimCard({ claim }: { claim: AdminStoreClaim }) {
  const approve = useApproveClaim();
  const reject = useRejectClaim();
  const [isRejecting, setIsRejecting] = useState(false);
  const [note, setNote] = useState("");
  const { store, proposed } = claim;
  const name = store?.name ?? proposed?.name ?? "";
  const website = store?.website ?? proposed?.website ?? null;

  async function submitRejection() {
    if (
      await runReportedMutation(() =>
        reject.mutateAsync({ id: claim.id, note: note.trim() || null }),
      )
    ) {
      setIsRejecting(false);
    }
  }

  const facts = [
    store?.address ?? proposed?.address,
    store === null ? countryLabel(proposed?.country) : null,
    ...(store?.phones ?? []),
  ].filter(Boolean);

  return (
    <Card className="gap-3 p-4">
      <div className="flex flex-wrap items-center gap-2">
        {store === null ? (
          <span className="font-medium">{name}</span>
        ) : (
          <TextLink
            className="font-medium"
            render={<Link to="/stores/$slug" params={{ slug: store.slug }} />}
          >
            {name}
          </TextLink>
        )}
        {store === null && <Badge variant="info">Not listed yet</Badge>}
        {store?.isClaimed && <Badge variant="warning">Already managed</Badge>}
      </div>
      <p className="text-muted-foreground text-sm">{facts.join(" · ")}</p>
      {website !== null && (
        <TextLink className="break-all" render={<ExternalAnchor href={website} />}>
          {website}
        </TextLink>
      )}
      <p className="whitespace-pre-line">{claim.message}</p>
      <p className="text-muted-foreground text-sm">
        {claim.claimant.name ?? "(no display name)"} · {claim.claimant.email} ·{" "}
        <AdminInstant at={claim.createdAt} />
      </p>
      <ConfirmationRow claim={claim} />
      <div className="flex gap-2">
        <ConfirmActionButton
          title={`Give ${name} to ${claim.claimant.name ?? claim.claimant.email}?`}
          description="They can edit the page right away and get an email."
          confirmLabel="Approve"
          onConfirm={() => approve.mutateAsync(claim.id)}
          trigger={<Button disabled={store?.isClaimed === true} />}
        >
          Approve
        </ConfirmActionButton>
        <Button variant="outline" onClick={() => setIsRejecting(true)}>
          Reject
        </Button>
      </div>
      {isRejecting && (
        <TextFieldDialog
          open
          onOpenChange={setIsRejecting}
          value={note}
          onValueChange={setNote}
          canSubmit
          pending={reject.isPending}
          error={
            reject.error === null
              ? undefined
              : errorText(reject.error, "The claim was not rejected.")
          }
          title={`Reject the claim for ${name}`}
          description="The claimant gets this note by email."
          label="Note"
          submitLabel="Reject"
          onSubmit={() => void submitRejection()}
        />
      )}
    </Card>
  );
}

function ConfirmationRow({ claim }: { claim: AdminStoreClaim }) {
  const send = useSendClaimConfirmation();
  const [email, setEmail] = useState(claim.store?.emails[0] ?? "");
  const { confirmation } = claim;

  async function submit() {
    if (await runReportedMutation(() => send.mutateAsync({ id: claim.id, email: email.trim() }))) {
      toast.success("Confirmation sent");
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-2">
        <Input
          type="email"
          className="w-72"
          aria-label="Store email"
          placeholder="Store email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
        />
        <Button
          variant="outline"
          disabled={email.trim() === ""}
          pending={send.isPending}
          onClick={() => void submit()}
        >
          {confirmation === null ? "Ask the store by email" : "Ask again"}
        </Button>
      </div>
      {claim.store !== null && claim.store.emails.length === 0 && (
        <p className="text-muted-foreground text-sm">The store published no email address.</p>
      )}
      {confirmation !== null && (
        <p className="text-sm">
          {confirmation.answer === null && `Asked ${confirmation.email}, no answer yet.`}
          {confirmation.answer === "confirmed" && `${confirmation.email} confirmed the claim.`}
          {confirmation.answer === "denied" && `${confirmation.email} denied the claim.`}
        </p>
      )}
    </div>
  );
}
