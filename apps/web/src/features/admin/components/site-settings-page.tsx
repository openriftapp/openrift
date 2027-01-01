import { STORE_PRO_START_SETTING } from "@openrift/shared/store-pro";
import type { SiteSettingResponse } from "@openrift/shared/types/api/admin";
import { PlusIcon } from "lucide-react";
import { useState } from "react";

import { SettingsRow } from "@/components/layout/settings-row";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { RowList, RowListItem } from "@/components/ui/row-list";
import { SectionHeading } from "@/components/ui/section-heading";
import { Switch } from "@/components/ui/switch";
import { DraftSelect, DraftTextInput } from "@/features/admin/components/admin-crud-shared";
import { AdminPageTopBar } from "@/features/admin/components/admin-page-top-bar";
import { AdminTable } from "@/features/admin/components/admin-table";
import type {
  AdminCellSlotProps,
  AdminColumnDef,
  AdminDraftSlotProps,
} from "@/features/admin/components/admin-table";
import {
  useCreateSiteSetting,
  useDeleteSiteSetting,
  useSiteSettings,
  useUpdateSiteSetting,
} from "@/features/admin/hooks/use-admin-site-settings";
import { isValidKebabKey } from "@/features/admin/lib/admin-slug";
import { useHydrated } from "@/hooks/use-hydrated";
import { errorText } from "@/lib/error-text";
import { runReportedMutation } from "@/lib/run-reported-mutation";

interface SettingDraft {
  key: string;
  value: string;
  scope: string;
}

// Settings that application code reads. Other keys are stored but have no effect.

interface KnownSetting {
  key: string;
  scope: "web" | "api";
  description: string;
  placeholder?: string;
  type?: "boolean";
}

const KNOWN_SETTINGS: KnownSetting[] = [
  {
    key: "umami-url",
    scope: "web",
    description: "Base URL of the Umami analytics instance",
    placeholder: "https://analytics.example.com",
  },
  {
    key: "umami-website-id",
    scope: "web",
    description: "Umami website ID (both umami keys must be set for analytics to load)",
    placeholder: "a1b2c3d4-...",
  },
  {
    key: "trade-request-email",
    scope: "api",
    type: "boolean",
    description:
      "Trade-request emails, including requests to stores (ADR-030). Turn off to stop sending",
  },
  {
    key: "store-stock-email",
    scope: "api",
    type: "boolean",
    description:
      "Emails to members about wished cards a store newly sells, sent with the daily match digest. Turn off to stop sending",
  },
  {
    key: "trade-match-digest",
    scope: "api",
    type: "boolean",
    description: "Daily trade match digest (ADR-030). Turn off to stop sending",
  },
  {
    key: "trade-status-email",
    scope: "api",
    type: "boolean",
    description:
      "Trade status emails: accepted / declined / cancelled (ADR-030). Turn off to stop sending",
  },
  {
    key: STORE_PRO_START_SETTING,
    scope: "api",
    description:
      "Day the three free Store Pro months start for all stores. Nothing is locked without it",
    placeholder: "YYYY-MM-DD",
  },
];

function knownSetting(key: string): KnownSetting | undefined {
  return KNOWN_SETTINGS.find((ks) => ks.key === key);
}

function isSettingOn(value: string): boolean {
  return value !== "false";
}

function KeyCell({ row }: AdminCellSlotProps<SiteSettingResponse>) {
  if (!row) {
    return null;
  }
  const known = knownSetting(row.key);
  return (
    <div>
      <span className="font-mono text-sm">{row.key}</span>
      {known && <p className="text-muted-foreground mt-0.5 text-xs">{known.description}</p>}
    </div>
  );
}

function ValueCell({ row }: AdminCellSlotProps<SiteSettingResponse>) {
  const updateMutation = useUpdateSiteSetting();
  if (!row) {
    return null;
  }
  // Booleans toggle here directly; they never go through the row's edit mode.
  if (knownSetting(row.key)?.type === "boolean") {
    const on = isSettingOn(row.value);
    return (
      <div className="flex items-center gap-2">
        <Switch
          checked={on}
          onCheckedChange={(checked: boolean) =>
            updateMutation.mutate({ key: row.key, value: checked ? "true" : "false" })
          }
          disabled={updateMutation.isPending}
        />
        <Badge variant={on ? "default" : "secondary"}>{on ? "On" : "Off"}</Badge>
      </div>
    );
  }
  return <span className="max-w-xs truncate font-mono text-sm">{row.value}</span>;
}

function ScopeCell({ row }: AdminCellSlotProps<SiteSettingResponse>) {
  if (!row) {
    return null;
  }
  return <Badge variant={row.scope === "web" ? "default" : "secondary"}>{row.scope}</Badge>;
}

function ValueInput({ draft, setDraft }: AdminDraftSlotProps<SettingDraft>) {
  if (!draft || !setDraft) {
    return null;
  }
  // A boolean row edits as a Switch too, so this path can't save a typo like
  // "off" into a value the server only compares to "false".
  if (knownSetting(draft.key)?.type === "boolean") {
    return (
      <Switch
        checked={isSettingOn(draft.value)}
        onCheckedChange={(checked: boolean) =>
          setDraft((prev) => ({ ...prev, value: checked ? "true" : "false" }))
        }
      />
    );
  }
  return <DraftTextInput draft={draft} setDraft={setDraft} field="value" className="font-mono" />;
}

const SCOPE_ITEMS = [
  { value: "web", label: "web" },
  { value: "api", label: "api" },
] as const;

const SCOPE_SELECT = (
  <DraftSelect<SettingDraft>
    field="scope"
    items={SCOPE_ITEMS}
    label="Scope"
    size="sm"
    className="w-24"
  />
);

const columns: AdminColumnDef<SiteSettingResponse, SettingDraft>[] = [
  {
    header: "Key",
    sortValue: (setting) => setting.key,
    cell: <KeyCell />,
    addCell: (
      <DraftTextInput<SettingDraft>
        field="key"
        placeholder="my-custom-key"
        letterCase="lower"
        className="w-48 font-mono"
      />
    ),
  },
  {
    header: "Value",
    cell: <ValueCell />,
    editCell: <ValueInput />,
    addCell: (
      <DraftTextInput<SettingDraft> field="value" placeholder="https://..." className="font-mono" />
    ),
  },
  {
    header: "Scope",
    align: "center",
    width: "w-28",
    cell: <ScopeCell />,
    editCell: SCOPE_SELECT,
    addCell: SCOPE_SELECT,
  },
];

export function SiteSettingsPage() {
  const { data } = useSiteSettings();
  const updateMutation = useUpdateSiteSetting({ inlineError: true });
  const createMutation = useCreateSiteSetting({ inlineError: true });
  const deleteMutation = useDeleteSiteSetting();
  const { settings } = data;

  const existingKeys = new Set(settings.map((s) => s.key));
  const missingKnown = KNOWN_SETTINGS.filter((ks) => !existingKeys.has(ks.key));

  return (
    <div className="space-y-6">
      <AdminTable
        columns={columns}
        data={settings}
        getRowKey={(setting) => setting.key}
        emptyText="No site settings yet."
        topBar={(actions) => <AdminPageTopBar title="Site Settings" actions={actions} />}
        add={{
          emptyDraft: { key: "", value: "", scope: "web" },
          onSave: (draft) =>
            createMutation.mutateAsync({
              key: draft.key.trim(),
              value: draft.value,
              // The draft scope is a loose string (Select + string-typed list
              // response); the Select constrains it to these two at runtime.
              scope: draft.scope as "web" | "api",
            }),
          validate: (draft) => {
            const key = draft.key.trim();
            if (!key) {
              return "Key is required";
            }
            if (!isValidKebabKey(key)) {
              return "Key must be kebab-case (e.g. umami-url)";
            }
            if (!draft.value) {
              return "Value is required";
            }
            return null;
          },
          label: "Add Custom Setting",
        }}
        edit={{
          toDraft: (setting) => ({
            key: setting.key,
            value: setting.value,
            scope: setting.scope,
          }),
          onSave: (draft) =>
            updateMutation.mutateAsync({
              key: draft.key,
              value: draft.value,
              scope: draft.scope as "web" | "api",
            }),
        }}
        delete={{
          onDelete: (setting) => deleteMutation.mutateAsync(setting.key),
        }}
      />

      {missingKnown.length > 0 && (
        <div className="flex flex-col gap-2">
          <SectionHeading as="h2">Available settings</SectionHeading>
          <RowList>
            {missingKnown.map((known) => (
              <KnownSettingRow
                key={known.key}
                known={known}
                onCreate={(value) =>
                  createMutation.mutateAsync({
                    key: known.key,
                    value,
                    scope: known.scope,
                  })
                }
              />
            ))}
          </RowList>
        </div>
      )}

      <div className="flex flex-col gap-2">
        <SectionHeading as="h2">Analytics (this browser)</SectionHeading>
        <AnalyticsExclusionPanel />
      </div>
    </div>
  );
}

const UMAMI_DISABLED_KEY = "umami.disabled";

function AnalyticsExclusionPanel() {
  const hydrated = useHydrated();
  const [excluded, setExcluded] = useState(false);

  // The switch renders on the server too, so the stored value can only be read
  // once the client has hydrated.
  const [readStored, setReadStored] = useState(false);
  if (hydrated && !readStored) {
    setReadStored(true);
    setExcluded(localStorage.getItem(UMAMI_DISABLED_KEY) === "1");
  }

  function handleToggle(next: boolean) {
    if (next) {
      localStorage.setItem(UMAMI_DISABLED_KEY, "1");
    } else {
      localStorage.removeItem(UMAMI_DISABLED_KEY);
    }
    setExcluded(next);
  }

  return (
    <SettingsRow
      label="Exclude this browser from Umami analytics"
      htmlFor="umami-exclude"
      description="Disables Umami tracking in this browser. Clear site data to reset."
    >
      <Switch
        id="umami-exclude"
        checked={excluded}
        disabled={!hydrated}
        onCheckedChange={handleToggle}
      />
    </SettingsRow>
  );
}

function KnownSettingRow({
  known,
  onCreate,
}: {
  known: KnownSetting;
  onCreate: (value: string) => Promise<unknown>;
}) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState("");
  const [pending, setPending] = useState(false);
  const [saveError, setSaveError] = useState("");

  const isBoolean = known.type === "boolean";

  async function handleSave() {
    if (!value.trim()) {
      setSaveError("Value is required");
      return;
    }
    setPending(true);
    setSaveError("");
    const saved = await runReportedMutation(
      () => onCreate(value.trim()),
      (error) => setSaveError(errorText(error, "Save failed")),
    );
    setPending(false);
    if (saved) {
      setEditing(false);
      setValue("");
    }
  }

  async function handleCreateOn() {
    setPending(true);
    setSaveError("");
    await runReportedMutation(
      () => onCreate("true"),
      (error) => setSaveError(errorText(error, "Save failed")),
    );
    setPending(false);
  }

  return (
    <RowListItem className="gap-4">
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className="text-muted-foreground font-mono text-sm">{known.key}</span>
          <Badge variant={known.scope === "web" ? "default" : "secondary"}>{known.scope}</Badge>
        </div>
        <p className="text-muted-foreground mt-0.5 text-xs">{known.description}</p>
      </div>
      {isBoolean ? (
        <div className="flex items-center gap-2">
          <Button
            variant="ghost"
            size="sm"
            className="-mr-2.5"
            onClick={() => void handleCreateOn()}
            pending={pending}
          >
            <PlusIcon className="size-3.5" />
            Set up
          </Button>
          {saveError && <FieldError className="text-xs">{saveError}</FieldError>}
        </div>
      ) : editing ? (
        <div className="flex items-center gap-2">
          <Input
            value={value}
            onChange={(event) => setValue(event.target.value)}
            placeholder={known.placeholder}
            className="w-72 font-mono"
          />
          <Button variant="outline" onClick={() => void handleSave()} pending={pending}>
            Save
          </Button>
          <Button
            variant="ghost"
            onClick={() => {
              setEditing(false);
              setValue("");
              setSaveError("");
            }}
          >
            Cancel
          </Button>
          {saveError && <FieldError className="text-xs">{saveError}</FieldError>}
        </div>
      ) : (
        <Button variant="ghost" size="sm" className="-mr-2.5" onClick={() => setEditing(true)}>
          <PlusIcon className="size-3.5" />
          Set up
        </Button>
      )}
    </RowListItem>
  );
}
