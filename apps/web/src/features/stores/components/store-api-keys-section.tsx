import { MAX_API_KEYS_PER_STORE } from "@openrift/shared/api-key-scopes";
import { formatDay } from "@openrift/shared/format-date";
import type { StoreApiKey } from "@openrift/shared/types/api/store-cards";
import { Link } from "@tanstack/react-router";
import { PlusIcon } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { ApiKeyListItem } from "@/components/api-key-list-item";
import { ConfirmActionDialog } from "@/components/confirm-action-dialog";
import { SettingsSection } from "@/components/layout/settings-section";
import { MintedKeyDialog } from "@/components/minted-key-dialog";
import { SaveError } from "@/components/save-error";
import { TextFieldDialog } from "@/components/text-field-dialog";
import { Button } from "@/components/ui/button";
import { Empty, EmptyDescription } from "@/components/ui/empty";
import { FieldError } from "@/components/ui/field";
import { RowList } from "@/components/ui/row-list";
import { TextLink } from "@/components/ui/text-link";
import {
  useCreateStoreApiKey,
  useRevokeStoreApiKey,
  useStoreApiKeys,
} from "@/features/stores/hooks/use-store-api-keys";
import { runReportedMutation } from "@/lib/run-reported-mutation";
import { m } from "@/paraglide/messages.js";

/** For the store's owners: keys with which the store's own system keeps its two lists. */
export function StoreApiKeysSection({ slug, hasStorePro }: { slug: string; hasStorePro: boolean }) {
  const { data: keys, isError } = useStoreApiKeys(slug);
  const [createOpen, setCreateOpen] = useState(false);
  const [mintedToken, setMintedToken] = useState<string | null>(null);
  const isFull = (keys?.length ?? 0) >= MAX_API_KEYS_PER_STORE;

  return (
    <SettingsSection
      title={m.stores_api_title()}
      description={
        <>
          {m.stores_api_description()}{" "}
          <TextLink render={<Link to="/developers" />}>{m.stores_api_docs()}</TextLink>
        </>
      }
      action={
        <Button
          size="sm"
          disabled={!hasStorePro || isFull || keys === undefined}
          onClick={() => setCreateOpen(true)}
        >
          <PlusIcon className="size-4" />
          {m.profile_deck_check_create_key()}
        </Button>
      }
    >
      {!hasStorePro && <p className="text-muted-foreground">{m.stores_api_pro_note()}</p>}
      {hasStorePro && isFull && (
        <p className="text-muted-foreground">
          {m.stores_api_limit({ count: MAX_API_KEYS_PER_STORE })}
        </p>
      )}
      {isError && <FieldError>{m.common_error_generic()}</FieldError>}
      {keys !== undefined && keys.length > 0 && (
        <RowList>
          {keys.map((key) => (
            <StoreApiKeyRow key={key.id} slug={slug} apiKey={key} />
          ))}
        </RowList>
      )}
      {keys?.length === 0 && (
        <Empty className="p-4">
          <EmptyDescription>{m.profile_deck_check_empty()}</EmptyDescription>
        </Empty>
      )}
      <CreateStoreKeyDialog
        slug={slug}
        open={createOpen}
        onOpenChange={setCreateOpen}
        onCreated={setMintedToken}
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

function StoreApiKeyRow({ slug, apiKey }: { slug: string; apiKey: StoreApiKey }) {
  const revoke = useRevokeStoreApiKey(slug);
  const [confirmOpen, setConfirmOpen] = useState(false);

  async function handleRevoke() {
    if (await runReportedMutation(() => revoke.mutateAsync(apiKey.id))) {
      setConfirmOpen(false);
      toast.success(m.profile_deck_check_toast_revoked());
    }
  }

  return (
    <ApiKeyListItem
      name={apiKey.name ?? m.profile_deck_check_unnamed()}
      prefix={apiKey.start}
      facts={[
        m.profile_deck_check_created({ date: formatDay(apiKey.createdAt) }),
        apiKey.lastUsedAt
          ? m.profile_deck_check_last_used({ date: formatDay(apiKey.lastUsedAt) })
          : m.profile_deck_check_never_used(),
      ]}
    >
      <Button size="sm" variant="destructive" onClick={() => setConfirmOpen(true)}>
        {m.profile_deck_check_revoke()}
      </Button>
      <ConfirmActionDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title={m.profile_deck_check_revoke_confirm_title()}
        description={m.stores_api_revoke_confirm_description()}
        confirmLabel={m.profile_deck_check_revoke()}
        isPending={revoke.isPending}
        onConfirm={() => void handleRevoke()}
      />
    </ApiKeyListItem>
  );
}

function CreateStoreKeyDialog({
  slug,
  open,
  onOpenChange,
  onCreated,
}: {
  slug: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: (token: string) => void;
}) {
  const create = useCreateStoreApiKey(slug);
  const [name, setName] = useState("");

  async function handleCreate() {
    let token: string | undefined;
    const ok = await runReportedMutation(async () => {
      const created = await create.mutateAsync(name.trim());
      token = created.token;
    });
    if (ok && token !== undefined) {
      onOpenChange(false);
      onCreated(token);
    }
  }

  return (
    <TextFieldDialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (nextOpen) {
          setName("");
        }
        create.reset();
        onOpenChange(nextOpen);
      }}
      title={m.profile_deck_check_create_title()}
      description={m.stores_api_create_description()}
      label={m.profile_deck_check_name_label()}
      value={name}
      onValueChange={setName}
      inputProps={{ maxLength: 120, placeholder: m.stores_api_name_placeholder() }}
      error={<SaveError error={create.error} />}
      submitLabel={m.profile_deck_check_create()}
      canSubmit={name.trim() !== ""}
      pending={create.isPending}
      onSubmit={() => void handleCreate()}
    />
  );
}
