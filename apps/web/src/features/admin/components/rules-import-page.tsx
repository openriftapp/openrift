import { RULE_LANGUAGES } from "@openrift/shared/rules";
import type { RuleKind, RuleLanguage } from "@openrift/shared/types/api/rules";
import { useState } from "react";

import { ConfirmActionButton } from "@/components/confirm-action-dialog";
import { Heading } from "@/components/heading";
import {
  SectionHeader,
  SectionHeaderDescription,
  SectionHeaderGroup,
  SectionHeaderTitle,
} from "@/components/section-header";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Callout } from "@/components/ui/callout";
import { Code } from "@/components/ui/code";
import { DatePicker } from "@/components/ui/date-picker";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { SimpleSelect } from "@/components/ui/simple-select";
import { Textarea } from "@/components/ui/textarea";
import { AdminPageTopBar } from "@/features/admin/components/admin-page-top-bar";
import {
  useAdminRuleVersions,
  useDeleteRuleVersion,
  useImportRules,
  useUpdateRuleVersion,
} from "@/features/rules/hooks/use-rules";
import { DISPLAY_LOCALE_LABELS } from "@/lib/display-locale";
import { errorText } from "@/lib/error-text";
import { runReportedMutation } from "@/lib/run-reported-mutation";

interface AdminRuleVersion {
  kind: RuleKind;
  language: RuleLanguage;
  version: string;
  comments: string | null;
  label: string | null;
  documentVersion: string | null;
}

const KIND_LABELS: Record<RuleKind, string> = {
  core: "Core",
  tournament: "Tournament",
};

const RESULT_STATUS_LABELS = {
  created: "Imported",
  updated: "Replaced",
  unchanged: "No changes to",
} as const;

const KIND_ITEMS: { value: RuleKind; label: string }[] = [
  { value: "core", label: "Core" },
  { value: "tournament", label: "Tournament" },
];

const LANGUAGE_ITEMS = RULE_LANGUAGES.map((value) => ({
  value,
  label: DISPLAY_LOCALE_LABELS[value],
}));

export function RulesImportPage() {
  const { data: versionsData } = useAdminRuleVersions();
  const importMutation = useImportRules();
  const deleteMutation = useDeleteRuleVersion();

  const [kind, setKind] = useState<RuleKind>("core");
  const [language, setLanguage] = useState<RuleLanguage>("en");
  const [version, setVersion] = useState("");
  const [comments, setComments] = useState("");
  const [label, setLabel] = useState("");
  const [documentVersion, setDocumentVersion] = useState("");
  const [content, setContent] = useState("");
  const [result, setResult] = useState<{
    kind: RuleKind;
    language: RuleLanguage;
    version: string;
    status: "created" | "updated" | "unchanged";
    rulesCount: number;
    added: number;
    modified: number;
    removed: number;
  } | null>(null);

  async function handleImport() {
    setResult(null);
    const payload = {
      kind,
      language,
      version: version.trim(),
      comments: comments.trim() || undefined,
      label: label.trim() || undefined,
      documentVersion: documentVersion.trim() || undefined,
      content,
    };
    let response: Awaited<ReturnType<typeof importMutation.mutateAsync>> | undefined;
    const ok = await runReportedMutation(async () => {
      response = await importMutation.mutateAsync(payload);
    });
    if (ok && response) {
      setResult(response);
      setContent("");
    }
  }

  const canImport = version.trim() && content.trim() && !importMutation.isPending;

  const versionsByKind = new Map<RuleKind, AdminRuleVersion[]>([
    ["core", []],
    ["tournament", []],
  ]);
  for (const entry of versionsData.versions) {
    versionsByKind.get(entry.kind)?.push(entry);
  }

  return (
    <div className="space-y-8 p-4">
      <AdminPageTopBar title="Rules" />
      <SectionHeader>
        <SectionHeaderGroup>
          <SectionHeaderTitle>Import Rules</SectionHeaderTitle>
          <SectionHeaderDescription>
            Paste rules as one per line: <Code>{"<rule_number>. <markdown>"}</Code>. Use{" "}
            <Code># Heading</Code> for titles, <Code>## Subheading</Code> for subtitles, and a
            literal <Code>\n</Code> inside a line for hard newlines. Importing an existing version
            replaces its rules; empty number, name and comments keep the stored ones.
          </SectionHeaderDescription>
        </SectionHeaderGroup>
      </SectionHeader>

      <div className="grid max-w-xl gap-4">
        <Field>
          <FieldLabel htmlFor="kind">Kind</FieldLabel>
          <SimpleSelect
            id="kind"
            items={KIND_ITEMS}
            value={kind}
            onChange={setKind}
            className="w-full"
          />
        </Field>

        <Field>
          <FieldLabel htmlFor="language">Language</FieldLabel>
          <SimpleSelect
            id="language"
            items={LANGUAGE_ITEMS}
            value={language}
            onChange={setLanguage}
          />
          {language !== "en" && (
            <FieldDescription>
              Translations need the English version of the same date. Leave number, name and
              comments empty to use the English ones.
            </FieldDescription>
          )}
        </Field>

        <Field>
          <FieldLabel htmlFor="rules-version-date">Version (date)</FieldLabel>
          <DatePicker
            id="rules-version-date"
            value={version || null}
            onValueChange={setVersion}
            onClear={() => setVersion("")}
          />
        </Field>

        <div className="grid grid-cols-2 gap-4">
          <Field>
            <FieldLabel htmlFor="document-version">Number (optional)</FieldLabel>
            <Input
              id="document-version"
              value={documentVersion}
              onChange={(e) => setDocumentVersion(e.target.value)}
              placeholder="1.4"
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="label">Name (optional)</FieldLabel>
            <Input
              id="label"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="Vendetta"
            />
          </Field>
        </div>

        <Field>
          <FieldLabel htmlFor="comments">Comments (optional, markdown)</FieldLabel>
          <Textarea
            id="comments"
            value={comments}
            onChange={(e) => setComments(e.target.value)}
            placeholder="Notes about this version, source links, change summary..."
            rows={4}
          />
        </Field>

        <Field>
          <FieldLabel htmlFor="content">Rules Content</FieldLabel>
          <Textarea
            id="content"
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder={
              "000. # Golden and Silver Rules\n001. ## Golden Rule\n002. Card text supersedes rules text. Whenever a card fundamentally contradicts the rules, the card's indication is what is true."
            }
            rows={16}
            className="font-mono text-sm"
          />
        </Field>

        <Button
          onClick={() => void handleImport()}
          disabled={!canImport}
          pending={importMutation.isPending}
        >
          Import
        </Button>

        {result && (
          <Callout variant="inset" className="text-sm">
            <p className="font-semibold">
              {`${RESULT_STATUS_LABELS[result.status]} ${KIND_LABELS[result.kind]} v${result.version} (${DISPLAY_LOCALE_LABELS[result.language]})`}
            </p>
            <p>
              {result.rulesCount} rules total: {result.added} added, {result.modified} modified,{" "}
              {result.removed} removed
            </p>
          </Callout>
        )}

        {importMutation.isError && (
          <Alert variant="destructive">
            <AlertDescription>{errorText(importMutation.error, "Import failed")}</AlertDescription>
          </Alert>
        )}
      </div>

      {(["core", "tournament"] as const).map((targetKind) => {
        const entries = versionsByKind.get(targetKind) ?? [];
        if (entries.length === 0) {
          return null;
        }
        return (
          <div key={targetKind}>
            <Heading level={3} className="mb-2">
              Existing {KIND_LABELS[targetKind]} Versions
            </Heading>
            <div className="space-y-2">
              {entries.map((entry) => (
                <VersionRow
                  key={`${entry.kind}-${entry.language}-${entry.version}`}
                  entry={entry}
                  onDelete={() =>
                    deleteMutation.mutateAsync({
                      kind: entry.kind,
                      language: entry.language,
                      version: entry.version,
                    })
                  }
                  isDeleting={deleteMutation.isPending}
                />
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function draftFrom(entry: AdminRuleVersion) {
  return {
    comments: entry.comments ?? "",
    label: entry.label ?? "",
    documentVersion: entry.documentVersion ?? "",
  };
}

function VersionRow({
  entry,
  onDelete,
  isDeleting,
}: {
  entry: AdminRuleVersion;
  onDelete: () => Promise<unknown>;
  isDeleting: boolean;
}) {
  const updateMutation = useUpdateRuleVersion();
  const [isEditing, setIsEditing] = useState(false);
  const [draft, setDraft] = useState(() => draftFrom(entry));
  const name = [entry.documentVersion, entry.label].filter(Boolean).join(" · ");

  function startEdit() {
    setDraft(draftFrom(entry));
    setIsEditing(true);
  }

  async function save() {
    const payload = {
      kind: entry.kind,
      language: entry.language,
      version: entry.version,
      comments: draft.comments.trim() || null,
      label: draft.label.trim() || null,
      documentVersion: draft.documentVersion.trim() || null,
    };
    if (await runReportedMutation(() => updateMutation.mutateAsync(payload))) {
      setIsEditing(false);
    }
  }

  function cancel() {
    setDraft(draftFrom(entry));
    setIsEditing(false);
  }

  return (
    <div className="space-y-2 rounded-md border p-2 text-sm">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0 flex-1">
          <span className="font-mono font-semibold">{entry.version}</span>
          <span className="text-muted-foreground ml-2">
            {DISPLAY_LOCALE_LABELS[entry.language]}
          </span>
          {name && <span className="ml-2 font-semibold">{name}</span>}
          {!isEditing && entry.comments && (
            <span className="text-muted-foreground ml-2 line-clamp-1">{entry.comments}</span>
          )}
        </div>
        <div className="flex shrink-0 gap-2">
          {isEditing ? (
            <>
              <Button variant="outline" onClick={cancel} disabled={updateMutation.isPending}>
                Cancel
              </Button>
              <Button onClick={() => void save()} pending={updateMutation.isPending}>
                Save
              </Button>
            </>
          ) : (
            <>
              <Button variant="outline" onClick={startEdit}>
                Edit
              </Button>
              <ConfirmActionButton
                title={`Delete ${KIND_LABELS[entry.kind]} rules v${entry.version} (${DISPLAY_LOCALE_LABELS[entry.language]})?`}
                description="The rules text of this version is removed. This cannot be undone."
                confirmLabel="Delete"
                destructive
                onConfirm={onDelete}
                disabled={isDeleting}
                trigger={<Button variant="destructive" />}
              >
                Delete
              </ConfirmActionButton>
            </>
          )}
        </div>
      </div>
      {isEditing && (
        <>
          <div className="grid grid-cols-2 gap-2">
            <Input
              aria-label="Number"
              value={draft.documentVersion}
              onChange={(e) => setDraft({ ...draft, documentVersion: e.target.value })}
              placeholder="Number, e.g. 1.4"
              disabled={updateMutation.isPending}
            />
            <Input
              aria-label="Name"
              value={draft.label}
              onChange={(e) => setDraft({ ...draft, label: e.target.value })}
              placeholder="Name, e.g. Vendetta"
              disabled={updateMutation.isPending}
            />
          </div>
          <Textarea
            aria-label="Comments"
            value={draft.comments}
            onChange={(e) => setDraft({ ...draft, comments: e.target.value })}
            placeholder="Notes about this version, source links, change summary..."
            rows={4}
            disabled={updateMutation.isPending}
          />
        </>
      )}
    </div>
  );
}
