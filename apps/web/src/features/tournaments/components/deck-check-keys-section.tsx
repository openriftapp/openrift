import { formatDay } from "@openrift/shared/format-date";
import type { DeckCheckKeyResponse } from "@openrift/shared/types/api/deck-check";
import { PencilIcon, PlusIcon } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { ApiKeyListItem } from "@/components/api-key-list-item";
import { ConfirmActionDialog } from "@/components/confirm-action-dialog";
import { SettingsSection } from "@/components/layout/settings-section";
import { MintedKeyDialog } from "@/components/minted-key-dialog";
import { TextFieldDialog } from "@/components/text-field-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Empty, EmptyDescription } from "@/components/ui/empty";
import { RowList } from "@/components/ui/row-list";
import { SaveError } from "@/features/tournaments/components/save-error";
import {
  useMintOrgDeckCheckKey,
  useOrgDeckCheckKeys,
  useRemoveOrgDeckCheckKey,
  useRenameOrgDeckCheckKey,
  useRevokeOrgDeckCheckKey,
} from "@/features/tournaments/hooks/use-deck-check-keys";
import { runReportedMutation } from "@/lib/run-reported-mutation";
import { m } from "@/paraglide/messages.js";

interface MutationState {
  isPending: boolean;
  error: unknown;
  reset: () => void;
}

export interface DeckCheckKeyActions {
  keys: DeckCheckKeyResponse[] | undefined;
  mint: (label: string) => Promise<{ token: string }>;
  mintState: MutationState;
  rename: (keyId: string, label: string) => Promise<unknown>;
  renameState: MutationState;
  revoke: (keyId: string) => Promise<unknown>;
  revokePending: boolean;
  remove: (keyId: string) => Promise<unknown>;
  removePending: boolean;
}

export function OrgDeckCheckKeysSection({
  orgId,
  enabled = true,
}: {
  orgId: string;
  enabled?: boolean;
}) {
  const { data } = useOrgDeckCheckKeys(orgId, enabled);
  const mintKey = useMintOrgDeckCheckKey();
  const renameKey = useRenameOrgDeckCheckKey();
  const revokeKey = useRevokeOrgDeckCheckKey();
  const removeKey = useRemoveOrgDeckCheckKey();
  return (
    <DeckCheckKeysCard
      keys={data?.items}
      mint={(label) => mintKey.mutateAsync({ orgId, label })}
      mintState={mintKey}
      rename={(keyId, label) => renameKey.mutateAsync({ orgId, keyId, label })}
      renameState={renameKey}
      revoke={(keyId) => revokeKey.mutateAsync({ orgId, keyId })}
      revokePending={revokeKey.isPending}
      remove={(keyId) => removeKey.mutateAsync({ orgId, keyId })}
      removePending={removeKey.isPending}
    />
  );
}

function DeckCheckKeysCard(actions: DeckCheckKeyActions) {
  const { keys } = actions;
  const [createOpen, setCreateOpen] = useState(false);
  const [mintedToken, setMintedToken] = useState<string | null>(null);

  return (
    <SettingsSection
      title={m.profile_deck_check_title()}
      description={m.profile_deck_check_description()}
      action={
        <Button size="sm" onClick={() => setCreateOpen(true)}>
          <PlusIcon className="size-4" />
          {m.profile_deck_check_create_key()}
        </Button>
      }
    >
      {keys && keys.length > 0 ? (
        <RowList>
          {keys.map((key) => (
            <DeckCheckKeyRow key={key.id} apiKey={key} actions={actions} />
          ))}
        </RowList>
      ) : (
        <Empty className="p-4">
          <EmptyDescription>{m.profile_deck_check_empty()}</EmptyDescription>
        </Empty>
      )}

      <CreateKeyDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        onMint={(label) => actions.mint(label)}
        mintState={actions.mintState}
        onMinted={setMintedToken}
      />
      <MintedKeyDialog
        token={mintedToken}
        onClose={() => setMintedToken(null)}
        title={m.profile_deck_check_minted_title()}
        description={m.profile_deck_check_minted_description()}
        label={m.profile_deck_check_token_label()}
      />
    </SettingsSection>
  );
}

function CreateKeyDialog({
  open,
  onOpenChange,
  onMint,
  mintState,
  onMinted,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onMint: (label: string) => Promise<{ token: string }>;
  mintState: MutationState;
  onMinted: (token: string) => void;
}) {
  const [label, setLabel] = useState("");

  const handleCreate = async () => {
    const trimmed = label.trim();
    if (!trimmed) {
      return;
    }
    let token: string | undefined;
    const ok = await runReportedMutation(async () => {
      const minted = await onMint(trimmed);
      token = minted.token;
    });
    if (ok && token !== undefined) {
      setLabel("");
      onOpenChange(false);
      onMinted(token);
    }
  };

  return (
    <TextFieldDialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (nextOpen) {
          setLabel("");
        } else {
          mintState.reset();
        }
        onOpenChange(nextOpen);
      }}
      title={m.profile_deck_check_create_title()}
      description={m.profile_deck_check_create_description()}
      label={m.profile_deck_check_name_label()}
      value={label}
      onValueChange={setLabel}
      inputProps={{ maxLength: 120, placeholder: m.profile_deck_check_name_placeholder() }}
      error={<SaveError error={mintState.error} />}
      submitLabel={m.profile_deck_check_create()}
      pending={mintState.isPending}
      onSubmit={() => void handleCreate()}
    />
  );
}

export function DeckCheckKeyRow({
  apiKey,
  actions,
  kindLabel,
}: {
  apiKey: DeckCheckKeyResponse;
  actions: Pick<
    DeckCheckKeyActions,
    "rename" | "renameState" | "revoke" | "revokePending" | "remove" | "removePending"
  >;
  kindLabel?: string;
}) {
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [removeOpen, setRemoveOpen] = useState(false);
  const [renameOpen, setRenameOpen] = useState(false);
  const revoked = apiKey.revokedAt !== null;

  async function handleRevoke() {
    if (await runReportedMutation(() => actions.revoke(apiKey.id))) {
      setConfirmOpen(false);
      toast.success(m.profile_deck_check_toast_revoked());
    }
  }

  async function handleRemove() {
    if (await runReportedMutation(() => actions.remove(apiKey.id))) {
      setRemoveOpen(false);
      toast.success(m.profile_deck_check_toast_removed());
    }
  }

  return (
    <ApiKeyListItem
      name={apiKey.label ?? m.profile_deck_check_unnamed()}
      prefix={apiKey.tokenPrefix}
      subtitle={kindLabel}
      facts={[
        apiKey.createdByName
          ? m.profile_deck_check_created_by({
              date: formatDay(apiKey.createdAt),
              name: apiKey.createdByName,
            })
          : m.profile_deck_check_created({ date: formatDay(apiKey.createdAt) }),
        apiKey.lastUsedAt
          ? m.profile_deck_check_last_used({ date: formatDay(apiKey.lastUsedAt) })
          : m.profile_deck_check_never_used(),
      ]}
    >
      {revoked ? (
        <>
          <Badge variant="secondary">{m.profile_deck_check_revoked_badge()}</Badge>
          <Button size="sm" variant="ghost-destructive" onClick={() => setRemoveOpen(true)}>
            {m.profile_deck_check_remove()}
          </Button>
        </>
      ) : (
        <>
          <Button
            size="sm"
            variant="ghost"
            aria-label={m.profile_deck_check_rename_aria()}
            onClick={() => setRenameOpen(true)}
          >
            <PencilIcon className="size-4" />
          </Button>
          <Button size="sm" variant="destructive" onClick={() => setConfirmOpen(true)}>
            {m.profile_deck_check_revoke()}
          </Button>
        </>
      )}
      <RenameKeyDialog
        apiKey={apiKey}
        open={renameOpen}
        onOpenChange={setRenameOpen}
        onRename={(keyId, label) => actions.rename(keyId, label)}
        renameState={actions.renameState}
      />
      <ConfirmActionDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title={m.profile_deck_check_revoke_confirm_title()}
        description={m.profile_deck_check_revoke_confirm_description()}
        confirmLabel={m.profile_deck_check_revoke()}
        isPending={actions.revokePending}
        onConfirm={() => void handleRevoke()}
      />
      <ConfirmActionDialog
        open={removeOpen}
        onOpenChange={setRemoveOpen}
        title={m.profile_deck_check_remove_confirm_title()}
        description={m.profile_deck_check_remove_confirm_description()}
        confirmLabel={m.profile_deck_check_remove()}
        isPending={actions.removePending}
        onConfirm={() => void handleRemove()}
      />
    </ApiKeyListItem>
  );
}

function RenameKeyDialog({
  apiKey,
  open,
  onOpenChange,
  onRename,
  renameState,
}: {
  apiKey: DeckCheckKeyResponse;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onRename: (keyId: string, label: string) => Promise<unknown>;
  renameState: MutationState;
}) {
  const [label, setLabel] = useState(apiKey.label ?? "");

  const handleRename = async () => {
    const trimmed = label.trim();
    if (!trimmed || trimmed === apiKey.label) {
      renameState.reset();
      onOpenChange(false);
      return;
    }
    if (await runReportedMutation(() => onRename(apiKey.id, trimmed))) {
      onOpenChange(false);
    }
  };

  return (
    <TextFieldDialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (nextOpen) {
          setLabel(apiKey.label ?? "");
        } else {
          renameState.reset();
        }
        onOpenChange(nextOpen);
      }}
      title={m.profile_deck_check_rename_title()}
      label={m.profile_deck_check_name_label()}
      value={label}
      onValueChange={setLabel}
      inputProps={{ maxLength: 120 }}
      error={<SaveError error={renameState.error} />}
      submitLabel={m.common_save()}
      pending={renameState.isPending}
      onSubmit={() => void handleRename()}
    />
  );
}
