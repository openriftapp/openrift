import type { MetaSource, MetaSyncSettings } from "@openrift/shared/contracts/admin/meta-catalog";
import { META_NOTABLE_EVENT_NAMES } from "@openrift/shared/contracts/admin/meta-catalog";
import { formatDayTime } from "@openrift/shared/format-date";
import { META_CATALOG_PROVIDERS } from "@openrift/shared/types/enums";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Callout } from "@/components/ui/callout";
import { DefinitionDetail, DefinitionList, DefinitionTerm } from "@/components/ui/definition-list";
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
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { JobRunStatusMessage } from "@/features/admin/components/job-run-status-line";
import {
  useMetaSyncSettings,
  useUpdateMetaSyncSettings,
} from "@/features/admin/hooks/use-admin-meta-catalog";
import { META_SOURCE_LABELS } from "@/features/admin/lib/meta-catalog-display";
import { autoPublishRuleSentence } from "@/features/admin/lib/meta-mirror-view";
import { formatList } from "@/lib/format-list";
import { parseIntegerInput } from "@/lib/integer-input";

/** The auto-accept rule form's editable shape. */
interface RulesDraft {
  minPlayersEnabled: boolean;
  minPlayers: string;
  notable: boolean;
  official: boolean;
}

function toDraft(settings: MetaSyncSettings): RulesDraft {
  return {
    minPlayersEnabled: settings.autoAcceptMinPlayers !== null,
    minPlayers:
      settings.autoAcceptMinPlayers === null ? "64" : String(settings.autoAcceptMinPlayers),
    notable: settings.autoAcceptNotable,
    official: settings.autoAcceptOfficial,
  };
}

const notableNames = formatList(META_NOTABLE_EVENT_NAMES, "or", "en");

function AutoAcceptForm({ source, settings }: { source: MetaSource; settings: MetaSyncSettings }) {
  const update = useUpdateMetaSyncSettings();
  const [draft, setDraft] = useState(() => toDraft(settings));
  // A save answers with the stored row, and the stamp is what says it landed.
  // Copying it back in keeps the form showing what the server actually holds.
  const [seenAt, setSeenAt] = useState(settings.updatedAt);
  if (settings.updatedAt !== seenAt) {
    setSeenAt(settings.updatedAt);
    setDraft(toDraft(settings));
  }

  const minPlayers = parseIntegerInput(draft.minPlayers, 1);
  const playerCountValid = typeof minPlayers === "number";
  const canSave = !draft.minPlayersEnabled || playerCountValid;

  function save() {
    update.mutate({
      autoAcceptMinPlayers: draft.minPlayersEnabled ? (minPlayers ?? null) : null,
      autoAcceptNotable: draft.notable,
      autoAcceptOfficial: draft.official,
    });
  }

  return (
    <DialogForm onSubmit={save}>
      <DialogHeader>
        <DialogTitle>Auto-publish rule</DialogTitle>
        <DialogDescription>
          Refresh mirror publishes a matching event and collects its results without review.
          Rejected and cancelled events never publish.
        </DialogDescription>
      </DialogHeader>

      <div className="space-y-4">
        <Callout variant="inset">
          <DefinitionList className="gap-y-1.5">
            {META_CATALOG_PROVIDERS.map((provider) => (
              <div key={provider} className="contents">
                <DefinitionTerm className={provider === source ? "text-foreground" : undefined}>
                  {META_SOURCE_LABELS[provider]}
                </DefinitionTerm>
                <DefinitionDetail>{autoPublishRuleSentence(provider, settings)}</DefinitionDetail>
              </div>
            ))}
          </DefinitionList>
        </Callout>
        <div className="flex flex-wrap items-center gap-3">
          <Switch
            id="meta-auto-accept-players"
            checked={draft.minPlayersEnabled}
            onCheckedChange={(checked: boolean) =>
              setDraft((prev) => ({ ...prev, minPlayersEnabled: checked }))
            }
          />
          <Label htmlFor="meta-auto-accept-players">Publish events with at least</Label>
          <Input
            type="number"
            min={1}
            value={draft.minPlayers}
            disabled={!draft.minPlayersEnabled}
            onChange={(event) => setDraft((prev) => ({ ...prev, minPlayers: event.target.value }))}
            aria-label="Minimum field size"
            className="w-24"
          />
          <span className="text-muted-foreground">players</span>
        </div>
        {draft.minPlayersEnabled && !playerCountValid && (
          <FieldError>Enter a whole number of players above zero.</FieldError>
        )}
        <p className="text-muted-foreground">The threshold applies to all four sources.</p>
        {source === "uvsgames" && (
          <>
            <Field orientation="horizontal">
              <Switch
                id="meta-auto-accept-official"
                checked={draft.official}
                onCheckedChange={(checked: boolean) =>
                  setDraft((prev) => ({ ...prev, official: checked }))
                }
              />
              <FieldLabel htmlFor="meta-auto-accept-official">
                Publish watched event types at any size (UVS Games)
              </FieldLabel>
            </Field>
            <Field orientation="horizontal">
              <Switch
                id="meta-auto-accept-notable"
                checked={draft.notable}
                onCheckedChange={(checked: boolean) =>
                  setDraft((prev) => ({ ...prev, notable: checked }))
                }
              />
              <FieldLabel htmlFor="meta-auto-accept-notable">
                Publish names with {notableNames} (UVS Games)
              </FieldLabel>
            </Field>
          </>
        )}
        <p className="text-muted-foreground">
          A change applies to newly read events. Apply auto-publish rule judges the undecided ones
          again.
        </p>
        <p className="text-muted-foreground">
          Last changed {formatDayTime(settings.updatedAt)} UTC.
        </p>
      </div>

      <DialogFooter>
        <DialogCancel />
        <Button type="submit" disabled={!canSave} pending={update.isPending}>
          Save
        </Button>
      </DialogFooter>
    </DialogForm>
  );
}

export function MetaAutoAcceptDialog({
  source,
  onClose,
}: {
  source: MetaSource;
  onClose: () => void;
}) {
  const { data } = useMetaSyncSettings();

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-xl">
        {data === undefined ? (
          <>
            <DialogHeader>
              <DialogTitle>Auto-publish rule</DialogTitle>
            </DialogHeader>
            <JobRunStatusMessage status="running">Loading…</JobRunStatusMessage>
          </>
        ) : (
          <AutoAcceptForm source={source} settings={data} />
        )}
      </DialogContent>
    </Dialog>
  );
}
