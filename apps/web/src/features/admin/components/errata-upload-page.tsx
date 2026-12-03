import type { UploadErrataResponse } from "@openrift/shared/contracts/admin/card-mutations";
import { pluralize } from "@openrift/shared/strings";
import { EyeIcon, FileWarningIcon, UploadIcon } from "lucide-react";
import { useState } from "react";

import { SettingsSection } from "@/components/layout/settings-section";
import { Button } from "@/components/ui/button";
import { Code } from "@/components/ui/code";
import { StatStrip } from "@/components/ui/stat-strip";
import { AdminPageTopBar } from "@/features/admin/components/admin-page-top-bar";
import { ErrorsList, JobRunStatusMessage } from "@/features/admin/components/job-run-status-line";
import { JsonFileField } from "@/features/admin/components/json-file-field";
import { JsonFormatHelp } from "@/features/admin/components/upload-format-help";
import {
  UploadDiffTable,
  UploadEntryTable,
} from "@/features/admin/components/upload-preview-tables";
import { useJsonFileInput } from "@/features/admin/hooks/use-json-file-input";
import { parseJsonEntries } from "@/features/admin/lib/json-upload";
import type { BulkErrataEntry } from "@/features/cards/hooks/use-card-errata";
import { useUploadErrata } from "@/features/cards/hooks/use-card-errata";
import { errorText } from "@/lib/error-text";
import { runReportedMutation } from "@/lib/run-reported-mutation";

function parseErrataEntries(text: string) {
  return parseJsonEntries<BulkErrataEntry>(
    text,
    "entries",
    "JSON must contain a non-empty array of errata entries",
  );
}

export function ErrataUploadPage() {
  const file = useJsonFileInput(parseErrataEntries);
  const entries = file.value;
  const [preview, setPreview] = useState<UploadErrataResponse | null>(null);

  const upload = useUploadErrata();

  async function handlePreview() {
    if (!entries) {
      return;
    }
    let data: Awaited<ReturnType<typeof upload.mutateAsync>> | undefined;
    const ok = await runReportedMutation(async () => {
      data = await upload.mutateAsync({ dryRun: true, entries });
    });
    if (ok && data) {
      setPreview(data);
    }
  }

  async function handleApply() {
    if (!entries) {
      return;
    }
    if (await runReportedMutation(() => upload.mutateAsync({ dryRun: false, entries }))) {
      file.reset();
      setPreview(null);
    }
  }

  return (
    <div className="flex flex-col gap-8">
      <AdminPageTopBar title="Errata" />
      <SettingsSection
        title={
          <span className="flex items-center gap-2">
            <FileWarningIcon className="size-5 shrink-0" />
            Upload Errata
          </span>
        }
        description="Each entry replaces the corrected text for one card, keyed by slug."
      >
        <FormatHelp />

        <JsonFileField
          input={file}
          onFile={() => {
            setPreview(null);
            upload.reset();
          }}
          summary={(value, fileName) =>
            `${fileName} (${value.length} ${pluralize(value.length, "entry", "entries")})`
          }
        />

        <div className="flex gap-2">
          <Button
            disabled={!entries || upload.isPending}
            pending={upload.isPending && preview === null}
            onClick={() => void handlePreview()}
          >
            <EyeIcon className="size-4" />
            Preview
          </Button>
          <Button
            disabled={!entries || !preview || upload.isPending}
            pending={upload.isPending && preview !== null}
            onClick={() => void handleApply()}
          >
            <UploadIcon className="size-4" />
            Apply
          </Button>
        </div>

        {preview && <PreviewSummary data={preview} />}

        {upload.isSuccess && !preview && (
          <JobRunStatusMessage status="succeeded">Errata applied successfully</JobRunStatusMessage>
        )}

        {upload.isError && (
          <JobRunStatusMessage status="failed">
            {errorText(upload.error, "Upload failed")}
          </JobRunStatusMessage>
        )}
      </SettingsSection>
    </div>
  );
}

const EXAMPLE_ERRATA_JSON = `[
  {
    "cardSlug": "jinx-rebel",
    "correctedRulesText": "When this unit attacks, deal 2 damage to target unit.",
    "correctedEffectText": null,
    "announcement": {
      "name": "Spiritforged Errata",
      "publishedOn": "2026-01-14",
      "url": "https://example.com/spiritforged-errata"
    }
  },
  {
    "cardSlug": "gold",
    "correctedRulesText": "[Reaction][>] Kill this, :rb_exhaust:: [Add] :rb_rune_rainbow:.",
    "source": "Riot card gallery",
    "sourceUrl": "https://example.com/card-gallery",
    "effectiveDate": "2026-03-15"
  }
]`;

function FormatHelp() {
  return (
    <JsonFormatHelp example={EXAMPLE_ERRATA_JSON}>
      <p>
        The file must contain a JSON array of entries (or an object with an <Code>entries</Code>{" "}
        field holding the array). Each entry has these fields:
      </p>
      <ul className="ml-5 list-disc space-y-1">
        <li>
          <Code>cardSlug</Code> (string, required): slug of the card to errata.
        </li>
        <li>
          <Code>correctedRulesText</Code> (string or <Code>null</Code>): corrected rules text. At
          least one of rules or effect text must be set.
        </li>
        <li>
          <Code>correctedEffectText</Code> (string or <Code>null</Code>): corrected effect text.
        </li>
        <li>
          <Code>announcement</Code> (object, optional): the official post the errata came with, as{" "}
          <Code>name</Code>, <Code>publishedOn</Code> (<Code>YYYY-MM-DD</Code>) and <Code>url</Code>
          . Announcements are matched by name and created on first use; the preview lists new ones
          and any changed date or link.
        </li>
        <li>
          <Code>source</Code> (string): only for unannounced errata, where the change was seen. Each
          entry has either an <Code>announcement</Code> or a <Code>source</Code>.
        </li>
        <li>
          <Code>sourceUrl</Code> (string or <Code>null</Code>, optional): link to where the change
          was seen. Unannounced errata only.
        </li>
        <li>
          <Code>effectiveDate</Code> (string <Code>YYYY-MM-DD</Code> or <Code>null</Code>,
          optional): when the change was first seen. Unannounced errata only.
        </li>
      </ul>
    </JsonFormatHelp>
  );
}

function PreviewSummary({ data }: { data: UploadErrataResponse }) {
  return (
    <div className="space-y-3">
      <StatStrip
        items={[
          { key: "new", value: data.newCount, label: "new", tone: "success" },
          { key: "updated", value: data.updatedCount, label: "updated", tone: "warning" },
          { key: "unchanged", value: data.unchangedCount, label: "unchanged" },
          { key: "matches", value: data.matchesPrintedCount, label: "matches printed" },
          { key: "errors", value: data.errors.length, label: "errors", tone: "destructive" },
        ]}
      />

      <ErrorsList errors={data.errors} max={10} className="mt-0 text-sm" />

      {data.newAnnouncements.length > 0 && (
        <EntryList
          label={`New announcements (${data.newAnnouncements.length})`}
          entries={data.newAnnouncements.map((name) => ({ cardSlug: name, cardName: name }))}
        />
      )}

      {data.changedAnnouncements.length > 0 && (
        <DiffList
          label={`Changed announcements (${data.changedAnnouncements.length})`}
          entries={data.changedAnnouncements.map((announcement) => ({
            cardSlug: announcement.name,
            cardName: announcement.name,
            fields: announcement.fields,
          }))}
        />
      )}

      {data.newEntries.length > 0 && (
        <EntryList label={`New errata (${data.newEntries.length})`} entries={data.newEntries} />
      )}

      {data.updatedEntries.length > 0 && (
        <DiffList
          label={`Updated errata (${data.updatedEntries.length})`}
          entries={data.updatedEntries}
        />
      )}

      {data.skippedMatchesPrinted.length > 0 && (
        <EntryList
          label={`Skipped — already matches printed text (${data.skippedMatchesPrinted.length})`}
          entries={data.skippedMatchesPrinted}
        />
      )}
    </div>
  );
}

function EntryList({
  label,
  entries,
}: {
  label: string;
  entries: { cardSlug: string; cardName: string }[];
}) {
  return (
    <UploadEntryTable
      label={label}
      detailHeader="Slug"
      entries={entries.map((entry) => ({
        key: entry.cardSlug,
        name: entry.cardName,
        detail: entry.cardSlug,
      }))}
    />
  );
}

function DiffList({
  label,
  entries,
}: {
  label: string;
  entries: {
    cardSlug: string;
    cardName: string;
    fields: { field: string; from: string | null; to: string | null }[];
  }[];
}) {
  return (
    <UploadDiffTable
      label={label}
      changes={entries.flatMap((entry) =>
        entry.fields.map((field, fieldIndex) => ({
          key: `${entry.cardSlug}-${fieldIndex}`,
          name: entry.cardName,
          field: field.field,
          from: field.from,
          to: field.to,
        })),
      )}
    />
  );
}
