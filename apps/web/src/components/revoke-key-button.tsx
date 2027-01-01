import { useState } from "react";
import { toast } from "sonner";

import { ConfirmActionDialog } from "@/components/confirm-action-dialog";
import { Button } from "@/components/ui/button";
import { runReportedMutation } from "@/lib/run-reported-mutation";
import { m } from "@/paraglide/messages.js";

export function RevokeKeyButton({
  description,
  isPending,
  onRevoke,
}: {
  description: string;
  isPending: boolean;
  onRevoke: () => Promise<unknown>;
}) {
  const [confirmOpen, setConfirmOpen] = useState(false);

  async function handleRevoke() {
    if (await runReportedMutation(onRevoke)) {
      setConfirmOpen(false);
      toast.success(m.profile_deck_check_toast_revoked());
    }
  }

  return (
    <>
      <Button size="sm" variant="destructive" onClick={() => setConfirmOpen(true)}>
        {m.profile_deck_check_revoke()}
      </Button>
      <ConfirmActionDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title={m.profile_deck_check_revoke_confirm_title()}
        description={description}
        confirmLabel={m.profile_deck_check_revoke()}
        isPending={isPending}
        onConfirm={() => void handleRevoke()}
      />
    </>
  );
}
