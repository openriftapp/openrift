import type { ApiKeyResponse } from "@openrift/shared/types/api/api-key";
import { KeyRoundIcon, PlusIcon, TrashIcon } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { ConfirmActionButton } from "@/components/confirm-action-dialog";
import { EmptyState } from "@/components/empty-state";
import { SettingsSection } from "@/components/layout/settings-section";
import { MintedKeyDialog } from "@/components/minted-key-dialog";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Code } from "@/components/ui/code";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  useApiKeys,
  useCreateApiKey,
  useDeleteApiKey,
} from "@/features/account/hooks/use-api-keys";
import { InstantCell, TextCell } from "@/features/admin/components/admin-crud-shared";
import { AdminPageTopBar } from "@/features/admin/components/admin-page-top-bar";
import type { AdminCellSlotProps } from "@/features/admin/components/admin-table";
import { AdminTable } from "@/features/admin/components/admin-table";
import { SaveError } from "@/features/tournaments/components/save-error";
import { runReportedMutation } from "@/lib/run-reported-mutation";

function RevokeKeyCell({ row: apiKey }: AdminCellSlotProps<ApiKeyResponse>) {
  const deleteKey = useDeleteApiKey();
  if (!apiKey) {
    return null;
  }

  return (
    <ConfirmActionButton
      title={`Revoke “${apiKey.name ?? apiKey.start}”?`}
      description="Scripts using this key stop working immediately. This cannot be undone."
      confirmLabel="Revoke"
      onConfirm={async () => {
        await deleteKey.mutateAsync({ keyId: apiKey.id });
        toast.success("API key revoked");
      }}
      trigger={<Button size="sm" variant="ghost" aria-label="Revoke key" />}
    >
      <TrashIcon className="size-4" />
    </ConfirmActionButton>
  );
}

function KeyStartCell({ row: apiKey }: AdminCellSlotProps<ApiKeyResponse>) {
  return <span className="font-mono">{apiKey?.start ? `${apiKey.start}…` : "—"}</span>;
}

export function ApiKeysPage() {
  const { data: keys, isPending } = useApiKeys();
  const createKey = useCreateApiKey();
  const [name, setName] = useState("");
  const [createdKey, setCreatedKey] = useState<string | null>(null);

  async function handleCreate() {
    const trimmed = name.trim();
    if (!trimmed) {
      return;
    }
    let created: Awaited<ReturnType<typeof createKey.mutateAsync>> | undefined;
    const ok = await runReportedMutation(async () => {
      created = await createKey.mutateAsync({
        name: trimmed,
        grants: { collection: "write", lists: "write", decks: "write" },
        admin: true,
        expiresInDays: null,
      });
    });
    if (ok && created) {
      setName("");
      setCreatedKey(created.token);
    }
  }

  return (
    <div className="space-y-4">
      <AdminPageTopBar title="API Keys" />

      <Card>
        <CardHeader>
          <CardTitle>Create key</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-muted-foreground text-sm">
            API keys let scripts call the API without a browser session: send the key as an{" "}
            <Code>x-api-key</Code> header and the request runs as your account, with all of its
            permissions. Keys don&apos;t expire, but each is limited to 1000 requests per hour.
          </p>
          <div className="flex items-end gap-2">
            <Field className="w-56">
              <FieldLabel htmlFor="api-key-name">Name</FieldLabel>
              <Input
                id="api-key-name"
                value={name}
                onChange={(event) => setName(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    void handleCreate();
                  }
                }}
                placeholder="e.g. upload-script"
              />
            </Field>
            <Button
              onClick={() => void handleCreate()}
              disabled={!name.trim()}
              pending={createKey.isPending}
            >
              <PlusIcon className="size-4" />
              Create key
            </Button>
          </div>
          <SaveError error={createKey.error} />
        </CardContent>
      </Card>

      <SettingsSection title="Your keys">
        {isPending ? (
          <p className="text-muted-foreground text-sm">Loading…</p>
        ) : !keys || keys.length === 0 ? (
          <EmptyState
            icon={KeyRoundIcon}
            title="No API keys"
            description="Keys you create appear here. Only the first characters are kept for display."
          />
        ) : (
          <AdminTable
            columns={[
              { header: "Name", cell: <TextCell<ApiKeyResponse> value={(key) => key.name} /> },
              { header: "Key", cell: <KeyStartCell /> },
              {
                header: "Created",
                cell: <InstantCell<ApiKeyResponse> at={(key) => key.createdAt} />,
              },
              {
                header: "Last used",
                cell: <InstantCell<ApiKeyResponse> at={(key) => key.lastUsedAt} relative />,
              },
            ]}
            data={keys}
            getRowKey={(key) => key.id}
            actions={<RevokeKeyCell />}
          />
        )}
      </SettingsSection>

      <MintedKeyDialog
        token={createdKey}
        onClose={() => setCreatedKey(null)}
        title="API key created"
        description="This is the only time the key is shown — only a hash is stored. Copy it now."
        label="API key"
      />
    </div>
  );
}
