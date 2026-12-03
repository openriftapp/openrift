import { labelMap, enumLabel } from "@openrift/shared/enum-label";
import { formatDay } from "@openrift/shared/format-date";
import { useState } from "react";

import { ConfirmActionDialog } from "@/components/confirm-action-dialog";
import { Badge } from "@/components/ui/badge";
import { CardList } from "@/components/ui/card-list";
import { ExternalAnchor } from "@/components/ui/external-anchor";
import { TextLink } from "@/components/ui/text-link";
import { ErrataEditor } from "@/features/admin/components/errata-editor";
import { InlineListSection, RowEditActions } from "@/features/admin/components/inline-list-section";
import { useErrataAnnouncements } from "@/features/admin/hooks/use-admin-card-queries";
import type { AdminCardErrata, ErrataDraft } from "@/features/admin/lib/errata-draft";
import {
  EMPTY_ERRATA_DRAFT,
  errataDraftFrom,
  errataDraftInput,
  nextErrataLanguage,
} from "@/features/admin/lib/errata-draft";
import type { RunWrite } from "@/features/admin/lib/run-write";
import { runWriteDirectly } from "@/features/admin/lib/run-write";
import { useDeleteCardErrata, useUpsertCardErrata } from "@/features/cards/hooks/use-card-errata";
import { useLanguageList } from "@/hooks/use-enums";

function ErrataRow({
  errata,
  languageLabel,
  onEdit,
  onRemove,
}: {
  errata: AdminCardErrata;
  languageLabel: string;
  onEdit: () => void;
  onRemove: () => void;
}) {
  return (
    <li className="flex flex-wrap items-start gap-2 px-3 py-2">
      <Badge variant="warning">Errata</Badge>
      <Badge variant="outline">{languageLabel}</Badge>
      <div className="min-w-0 flex-1 space-y-1 text-sm">
        {errata.correctedRulesText !== null && (
          <p>
            <span className="text-muted-foreground">Rules: </span>
            {errata.correctedRulesText}
          </p>
        )}
        {errata.correctedEffectText !== null && (
          <p>
            <span className="text-muted-foreground">Effect: </span>
            {errata.correctedEffectText}
          </p>
        )}
        <p className="text-muted-foreground">
          {errata.sourceUrl === null ? (
            errata.source
          ) : (
            <TextLink variant="muted" render={<ExternalAnchor href={errata.sourceUrl} />}>
              {errata.source}
            </TextLink>
          )}
          {errata.effectiveDate !== null && (
            <>
              {" "}
              &middot; {errata.announcementId === null ? "first seen" : "published"}{" "}
              {formatDay(errata.effectiveDate)}
            </>
          )}
          {errata.announcementId === null && <> &middot; unannounced</>}
        </p>
      </div>
      <RowEditActions subject={`${languageLabel} errata`} onEdit={onEdit} onRemove={onRemove} />
    </li>
  );
}

export function CardErrataSection({
  cardId,
  errata,
  runWrite = runWriteDirectly,
}: {
  cardId: string;
  errata: AdminCardErrata[];
  runWrite?: RunWrite;
}) {
  const upsertErrata = useUpsertCardErrata();
  const announcements = useErrataAnnouncements();
  const deleteErrata = useDeleteCardErrata();
  const languages = useLanguageList();
  const languageLabels = labelMap(
    languages.map((language) => ({ slug: language.code, label: language.name })),
  );
  const labelFor = (code: string) => enumLabel(languageLabels, code);

  const [draft, setDraft] = useState<ErrataDraft>(EMPTY_ERRATA_DRAFT);
  const [editing, setEditing] = useState<"new" | "existing" | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);

  const nextLanguage = nextErrataLanguage(
    errata,
    languages.map((language) => language.code),
  );
  const freeLanguages = languages.filter(
    (language) => !errata.some((entry) => entry.language === language.code),
  );

  async function saveDraft() {
    const input = errataDraftInput(cardId, draft);
    if (await runWrite((signal) => upsertErrata.mutateAsync(input, { signal }))) {
      setEditing(null);
    }
  }

  async function confirmRemove() {
    if (removing === null) {
      return;
    }
    const language = removing;
    if (await runWrite((signal) => deleteErrata.mutateAsync({ cardId, language }, { signal }))) {
      setRemoving(null);
    }
  }

  return (
    <InlineListSection
      title="Errata"
      isEmpty={errata.length === 0 && editing === null}
      emptyText="Nothing on this card has been corrected after printing."
      list={
        editing === null && (
          <CardList>
            {errata.map((entry) => (
              <ErrataRow
                key={entry.language}
                errata={entry}
                languageLabel={labelFor(entry.language)}
                onEdit={() => {
                  setDraft(errataDraftFrom(entry));
                  setEditing("existing");
                }}
                onRemove={() => setRemoving(entry.language)}
              />
            ))}
          </CardList>
        )
      }
      editor={
        editing === null ? null : (
          <ErrataEditor
            draft={draft}
            announcements={announcements.data ?? []}
            languages={
              editing === "new"
                ? freeLanguages
                : [{ code: draft.language, name: labelFor(draft.language) }]
            }
            isPending={upsertErrata.isPending}
            submitLabel={editing === "new" ? "Add" : "Save"}
            onChange={(next) => setDraft((current) => ({ ...current, ...next }))}
            onSubmit={() => void saveDraft()}
            onCancel={() => setEditing(null)}
          />
        )
      }
      addLabel="Add errata"
      onAdd={
        nextLanguage === null
          ? undefined
          : () => {
              setDraft({ ...EMPTY_ERRATA_DRAFT, language: nextLanguage });
              setEditing("new");
            }
      }
      removeDialog={
        <ConfirmActionDialog
          open={removing !== null}
          onOpenChange={(open) => {
            if (!open) {
              setRemoving(null);
            }
          }}
          title={`Remove the ${labelFor(removing ?? "")} errata?`}
          description="Printings in this language fall back to the text printed on them."
          confirmLabel="Remove errata"
          isPending={deleteErrata.isPending}
          onConfirm={() => void confirmRemove()}
        />
      }
    />
  );
}
