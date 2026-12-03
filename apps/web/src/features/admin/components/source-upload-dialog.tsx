import type {
  UploadCandidatesBody,
  UploadCandidatesResponse,
} from "@openrift/shared/contracts/admin/card-mutations";
import { pluralize } from "@openrift/shared/strings";
import { useState } from "react";

import { ComboboxPicker } from "@/components/combobox-picker";
import { Button } from "@/components/ui/button";
import { Code } from "@/components/ui/code";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { StatStrip } from "@/components/ui/stat-strip";
import { ErrorsList, JobRunStatusMessage } from "@/features/admin/components/job-run-status-line";
import { JsonFileField } from "@/features/admin/components/json-file-field";
import { JsonFormatHelp } from "@/features/admin/components/upload-format-help";
import {
  UploadDiffTable,
  UploadEntryTable,
} from "@/features/admin/components/upload-preview-tables";
import { useUploadCandidates } from "@/features/admin/hooks/use-admin-image-mutations";
import { useJsonFileInput } from "@/features/admin/hooks/use-json-file-input";
import { parseJsonEntries } from "@/features/admin/lib/json-upload";
import { errorText } from "@/lib/error-text";
import { runReportedMutation } from "@/lib/run-reported-mutation";

type UploadDetail = UploadCandidatesResponse["newCardDetails"][number];
type UploadDiff = UploadCandidatesResponse["updatedCards"][number];

function parseCandidates(text: string) {
  return parseJsonEntries<UploadCandidatesBody["candidates"][number]>(
    text,
    "candidates",
    "The file must hold a non-empty array of entries",
  );
}

const EXAMPLE_SOURCE_JSON = `[
  {
    "card": {
      "name": "Jinx, Rebel",
      "external_id": "jinx-rebel-001",
      "types": ["unit"],
      "super_types": ["champion"],
      "domains": ["chaos"],
      "might": 3,
      "energy": 2,
      "power": null,
      "rules_text": "When this unit attacks, deal 2 damage to target unit.",
      "effect_text": null,
      "tags": ["Punk"],
      "short_code": "OGN-202"
    },
    "printings": [
      {
        "short_code": "OGN-202",
        "external_id": "jinx-rebel-001-en-foil",
        "set_id": "ogn",
        "set_name": "Origins",
        "rarity": "rare",
        "finish": "foil",
        "artist": "Jane Doe",
        "language": "EN",
        "image_url": "https://example.com/cards/jinx-rebel.jpg"
      }
    ]
  }
]`;

function UploadFormatHelp() {
  return (
    <JsonFormatHelp example={EXAMPLE_SOURCE_JSON}>
      <p>
        The file must contain a JSON array of entries (or an object with a <Code>candidates</Code>{" "}
        field holding the array). Each entry has a <Code>card</Code> object and a{" "}
        <Code>printings</Code> array. Field names use snake_case.
      </p>
      <p>
        <span className="font-medium">Required card fields:</span> <Code>name</Code>,{" "}
        <Code>external_id</Code>. Optional: <Code>type</Code>, <Code>super_types</Code>,{" "}
        <Code>domains</Code>, <Code>might</Code>, <Code>energy</Code>, <Code>power</Code>,{" "}
        <Code>might_bonus</Code>, <Code>rules_text</Code>, <Code>effect_text</Code>,{" "}
        <Code>tags</Code>, <Code>short_code</Code>, <Code>extra_data</Code>.
      </p>
      <p>
        <span className="font-medium">Required printing fields:</span> <Code>short_code</Code>,{" "}
        <Code>external_id</Code>. Optional: <Code>set_id</Code>, <Code>set_name</Code>,{" "}
        <Code>rarity</Code>, <Code>art_variant</Code>, <Code>is_signed</Code>,{" "}
        <Code>marker_slugs</Code>, <Code>distribution_channel_slugs</Code>, <Code>finish</Code>,{" "}
        <Code>artist</Code>, <Code>public_code</Code>, <Code>printed_rules_text</Code>,{" "}
        <Code>printed_effect_text</Code>, <Code>image_url</Code>, <Code>flavor_text</Code>,{" "}
        <Code>language</Code>, <Code>printed_name</Code>, <Code>printed_year</Code>,{" "}
        <Code>released_at</Code> (<Code>YYYY</Code>, <Code>YYYY-MM</Code> or <Code>YYYY-MM-DD</Code>
        ), <Code>release_precision</Code> (<Code>day</Code>, <Code>month</Code>,{" "}
        <Code>quarter</Code> or <Code>year</Code>; defaults to the date&apos;s shape),{" "}
        <Code>announced_at</Code>, <Code>extra_data</Code>.
      </p>
      <p className="text-muted-foreground">
        Export the catalog to download a real file in the same format.
      </p>
    </JsonFormatHelp>
  );
}

export function SourceNameField({
  names,
  value,
  onChange,
}: {
  names: string[];
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <Field>
      <FieldLabel htmlFor="source-upload-name">
        Source name <span className="text-destructive">*</span>
      </FieldLabel>
      <ComboboxPicker
        trigger="input"
        freeText
        id="source-upload-name"
        options={names.map((name) => ({ value: name, label: name }))}
        value={value === "" ? null : value}
        onChange={(next) => onChange(next ?? "")}
        createLabel={(typed) => <>Create &ldquo;{typed}&rdquo;</>}
        onFocus={(event) => event.target.select()}
        placeholder="Select or type a source name…"
        emptyText="No sources yet."
      />
      <FieldDescription>A unique label naming where this data came from.</FieldDescription>
    </Field>
  );
}

function ItemList({ label, items }: { label: string; items: UploadDetail[] }) {
  return (
    <UploadEntryTable
      label={label}
      detailHeader="Code"
      entries={items.map((item, index) => ({
        key: String(index),
        name: item.name,
        detail: item.shortCode ?? null,
      }))}
    />
  );
}

function DiffTable({ label, items }: { label: string; items: UploadDiff[] }) {
  return (
    <UploadDiffTable
      label={label}
      detailHeader="Code"
      changes={items.flatMap((item, itemIndex) =>
        item.fields.map((field, fieldIndex) => ({
          key: `${itemIndex}-${fieldIndex}`,
          name: item.name,
          detail: item.shortCode ?? null,
          field: field.field,
          from: field.from,
          to: field.to,
        })),
      )}
    />
  );
}

function UploadSummary({ data }: { data: UploadCandidatesResponse }) {
  return (
    <div className="space-y-2">
      <JobRunStatusMessage status="succeeded">
        Upload complete for &ldquo;{data.provider}&rdquo;
      </JobRunStatusMessage>
      <StatStrip
        items={[
          { key: "new-cards", value: data.newCards, label: "new cards" },
          { key: "removed-cards", value: data.removedCards, label: "removed cards" },
          { key: "updated-cards", value: data.updates, label: "updated cards" },
          { key: "unchanged-cards", value: data.unchanged, label: "unchanged cards" },
        ]}
      />
      <StatStrip
        items={[
          { key: "new-printings", value: data.newPrintings, label: "new printings" },
          { key: "removed-printings", value: data.removedPrintings, label: "removed printings" },
          { key: "updated-printings", value: data.printingUpdates, label: "updated printings" },
          {
            key: "unchanged-printings",
            value: data.printingsUnchanged,
            label: "unchanged printings",
          },
        ]}
      />
      <ErrorsList errors={data.errors} max={10} className="mt-0 text-sm" />
      {data.newCardDetails.length > 0 && (
        <ItemList label="Added cards" items={data.newCardDetails} />
      )}
      {data.removedCardDetails.length > 0 && (
        <ItemList label="Removed cards" items={data.removedCardDetails} />
      )}
      {data.updatedCards.length > 0 && (
        <DiffTable label="Updated cards" items={data.updatedCards} />
      )}
      {data.newPrintingDetails.length > 0 && (
        <ItemList label="Added printings" items={data.newPrintingDetails} />
      )}
      {data.removedPrintingDetails.length > 0 && (
        <ItemList label="Removed printings" items={data.removedPrintingDetails} />
      )}
      {data.updatedPrintings.length > 0 && (
        <DiffTable label="Updated printings" items={data.updatedPrintings} />
      )}
    </div>
  );
}

export function SourceUploadDialog({
  names,
  initialName,
  onClose,
}: {
  names: string[];
  initialName: string;
  onClose: () => void;
}) {
  const [name, setName] = useState(initialName);
  const file = useJsonFileInput(parseCandidates);
  const fileData = file.value;
  const upload = useUploadCandidates();

  async function handleUpload() {
    if (!fileData || name.trim() === "") {
      return;
    }
    const input = { provider: name.trim(), candidates: fileData };
    if (await runReportedMutation(() => upload.mutateAsync(input))) {
      file.reset();
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(next) => {
        if (!next) {
          onClose();
        }
      }}
    >
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Upload source</DialogTitle>
          <DialogDescription>
            Rows are stored for review against what the catalog already holds.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <UploadFormatHelp />

          <JsonFileField
            input={file}
            onFile={(picked) => {
              if (name === "") {
                setName(picked.name.replace(/\.json$/iu, ""));
              }
            }}
            summary={(value, fileName) =>
              `${fileName} (${value.length} ${pluralize(value.length, "card")})`
            }
          />

          <SourceNameField names={names} value={name} onChange={setName} />

          <Button
            disabled={!fileData || name.trim() === ""}
            pending={upload.isPending}
            onClick={() => void handleUpload()}
          >
            Upload
          </Button>

          {upload.isSuccess && <UploadSummary data={upload.data} />}

          {upload.isError && (
            <JobRunStatusMessage status="failed">
              {errorText(upload.error, "Upload failed")}
            </JobRunStatusMessage>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
