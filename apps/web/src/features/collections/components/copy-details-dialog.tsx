import { enumLabel } from "@openrift/shared/enum-label";
import { printingCode } from "@openrift/shared/printing-label";
import type { CardTradeLiveAnnotation } from "@openrift/shared/types/api/card-trade";
import type {
  CopyLink,
  CopyMetadataPatch,
  CopyResponse,
} from "@openrift/shared/types/api/collection";
import type { Printing } from "@openrift/shared/types/catalog";
import type { LucideIcon } from "lucide-react";
import { ArrowLeftIcon, HandHeartIcon } from "lucide-react";
import { useState } from "react";

import type { LinkDraft } from "@/components/link-rows-field";
import { LinkRowsField } from "@/components/link-rows-field";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { DialogForm } from "@/components/ui/dialog-form";
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from "@/components/ui/field";
import { PickerList, PickerRow } from "@/components/ui/picker-list";
import { SimpleSelect } from "@/components/ui/simple-select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { PrintingVariantLabel } from "@/features/cards/components/printing-label";
import { RarityIcon } from "@/features/cards/components/rarity-icon";
import { useCopies, useUpdateCopies } from "@/features/collections/hooks/use-copies";
import type { CopyDetailsTarget } from "@/features/collections/lib/copy-details-target";
import { copyHasRecordedDetails, copyMarkers } from "@/features/collections/lib/copy-indicators";
import { tradeAnnotationByCopyId } from "@/features/collections/lib/tile-trade-status";
import { OnLoanChip } from "@/features/groups/components/on-loan-chip";
import { TradeStatusChip } from "@/features/groups/components/trade-status-chip";
import { useLiveTradesByPrinting } from "@/features/groups/hooks/use-card-trades";
import { liveTradeStatus, tradeStatusTitle } from "@/features/groups/lib/trade-status-labels";
import { useConditionList, useEnumOrders, useGraderList } from "@/hooks/use-enums";
import type { EnumLabels } from "@/lib/enum-labels";
import { m } from "@/paraglide/messages.js";

// Select sentinels for the two non-slug condition states. Real condition
// slugs are kebab-case words from the reference table, so these can't collide.
const UNRECORDED = "__unrecorded";
const GRADED = "__graded";

const MAX_LINKS = 10;
const URL_PATTERN = /^https?:\/\//u;

// 10 down to 1 in half steps; string values match `String(copy.grade)` so the
// select round-trips stored grades exactly.
const GRADE_OPTIONS = Array.from({ length: 19 }, (_, index) => String(10 - index * 0.5));

function soleCopyId(target: CopyDetailsTarget | null): string | null {
  const [first, ...rest] = target?.copyIds ?? [];
  return first !== undefined && rest.length === 0 ? first : null;
}

/**
 * With one target copy it opens straight in the editor; with a stack it first
 * lists the copies and edits the one picked.
 */
export function CopyDetailsDialog({
  target,
  onOpenChange,
}: {
  target: CopyDetailsTarget | null;
  onOpenChange: (open: boolean) => void;
}) {
  const { data: allCopies } = useCopies();
  const { data: liveTrades } = useLiveTradesByPrinting();
  const [editingCopyId, setEditingCopyId] = useState<string | null>(soleCopyId(target));

  // Keyed off the target, not a useState seed: BaseUI only fires onOpenChange
  // for user-initiated closes, so the dialog stays mounted across targets.
  const [seededTarget, setSeededTarget] = useState(target);
  if (seededTarget !== target) {
    setSeededTarget(target);
    setEditingCopyId(soleCopyId(target));
  }

  if (!target) {
    return (
      <Dialog open={false} onOpenChange={onOpenChange}>
        <DialogContent />
      </Dialog>
    );
  }

  const targetIds = new Set(target.copyIds);
  const copies = allCopies.filter((copy) => targetIds.has(copy.id));
  const editingCopy = editingCopyId ? copies.find((copy) => copy.id === editingCopyId) : undefined;
  const showList = !editingCopy;
  const tradeByCopyId = tradeAnnotationByCopyId(liveTrades?.annotations, target.printingByCopyId);

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        {showList ? (
          <CopyPickerList
            target={target}
            copies={copies}
            tradeByCopyId={tradeByCopyId}
            onPick={setEditingCopyId}
            onClose={() => onOpenChange(false)}
          />
        ) : (
          <CopyEditor
            key={editingCopy.id}
            copy={editingCopy}
            tradeAnnotation={tradeByCopyId.get(editingCopy.id)}
            cardName={target.cardName}
            printing={target.printingByCopyId.get(editingCopy.id)}
            siblings={distinctPrintings(target.printingByCopyId)}
            showBack={target.copyIds.length > 1}
            onBack={() => setEditingCopyId(null)}
            onDone={() =>
              target.copyIds.length > 1 ? setEditingCopyId(null) : onOpenChange(false)
            }
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function distinctPrintings(printingByCopyId: Map<string, Printing>): Printing[] {
  const byId = new Map<string, Printing>();
  for (const printing of printingByCopyId.values()) {
    byId.set(printing.printingId, printing);
  }
  return [...byId.values()];
}

function PrintingDescriptor({ printing, siblings }: { printing: Printing; siblings: Printing[] }) {
  const hasMixedRarities = new Set(siblings.map((p) => p.rarity)).size > 1;
  return (
    <span className="inline-flex items-center gap-1">
      <PrintingVariantLabel
        printing={printing}
        siblings={siblings}
        code={
          <span className="text-muted-foreground font-mono text-xs">{printingCode(printing)}</span>
        }
      />
      {hasMixedRarities && <RarityIcon rarity={printing.rarity} labelled className="size-3.5" />}
    </span>
  );
}

function SummaryIcon({
  icon: Icon,
  label,
  content,
  count,
}: {
  icon: LucideIcon;
  label: string;
  content?: string;
  count?: number;
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        // Not a tab stop: the picker row owns keyboard focus.
        tabIndex={-1}
        className="text-muted-foreground inline-flex cursor-default items-center gap-0.5 text-sm"
        aria-label={label}
      >
        <Icon className="size-3.5" />
        {count ?? null}
      </TooltipTrigger>
      <TooltipContent className="whitespace-pre-wrap">{content ?? label}</TooltipContent>
    </Tooltip>
  );
}

function ConditionBadge({ copy, labels }: { copy: CopyResponse; labels: EnumLabels }) {
  if (copy.grader !== null && copy.grade !== null) {
    return (
      <Badge variant="subtle">
        {enumLabel(labels.graders, copy.grader)} {copy.grade}
      </Badge>
    );
  }
  if (copy.condition !== null) {
    return <Badge variant="secondary">{enumLabel(labels.conditions, copy.condition)}</Badge>;
  }
  return null;
}

function CopySummary({
  copy,
  tradeAnnotation,
}: {
  copy: CopyResponse;
  tradeAnnotation?: CardTradeLiveAnnotation;
}) {
  const { labels } = useEnumOrders();

  if (!copyHasRecordedDetails(copy)) {
    return (
      <span className="text-muted-foreground text-sm">{m.collections_copies_no_details()}</span>
    );
  }

  const trade = copy.reserved && tradeAnnotation ? liveTradeStatus(tradeAnnotation) : null;

  return (
    <span className="flex shrink-0 items-center gap-1.5">
      <ConditionBadge copy={copy} labels={labels} />
      {copy.onLoan && <SummaryIcon icon={HandHeartIcon} label={m.collections_copies_on_loan()} />}
      {/* The icon is the direction arrow, so the label spells the direction out
          too: it is the only text a screen reader gets here. */}
      {trade && (
        <SummaryIcon
          icon={trade.icon}
          label={tradeStatusTitle({ label: trade.label, direction: trade.direction })}
        />
      )}
      {copyMarkers(copy).map((marker) => (
        <SummaryIcon
          key={marker.key}
          icon={marker.icon}
          label={marker.label}
          content={marker.content}
          count={marker.count}
        />
      ))}
    </span>
  );
}

function CopyPickerList({
  target,
  copies,
  tradeByCopyId,
  onPick,
  onClose,
}: {
  target: CopyDetailsTarget;
  copies: CopyResponse[];
  tradeByCopyId: ReadonlyMap<string, CardTradeLiveAnnotation>;
  onPick: (copyId: string) => void;
  onClose: () => void;
}) {
  const [highlightedId, setHighlightedId] = useState("");
  const siblings = distinctPrintings(target.printingByCopyId);
  return (
    <>
      <DialogHeader>
        <DialogTitle>{m.collections_copies_list_title({ card: target.cardName })}</DialogTitle>
        <DialogDescription>{m.collections_copies_list_description()}</DialogDescription>
      </DialogHeader>
      <div className="max-h-72 overflow-y-auto">
        <PickerList highlightedId={highlightedId} onHighlightChange={setHighlightedId}>
          {copies.map((copy) => {
            const printing = target.printingByCopyId.get(copy.id);
            return (
              <PickerRow
                key={copy.id}
                value={copy.id}
                onSelect={() => onPick(copy.id)}
                className="justify-between gap-3 px-3 py-2"
              >
                <span className="min-w-0 truncate">
                  {printing && <PrintingDescriptor printing={printing} siblings={siblings} />}
                </span>
                <CopySummary copy={copy} tradeAnnotation={tradeByCopyId.get(copy.id)} />
              </PickerRow>
            );
          })}
        </PickerList>
      </div>
      <DialogFooter>
        <Button variant="outline" onClick={onClose}>
          {m.common_close()}
        </Button>
      </DialogFooter>
    </>
  );
}

function CopyEditor({
  copy,
  tradeAnnotation,
  cardName,
  printing,
  siblings,
  showBack,
  onBack,
  onDone,
}: {
  copy: CopyResponse;
  tradeAnnotation?: CardTradeLiveAnnotation;
  cardName: string;
  printing: Printing | undefined;
  siblings: Printing[];
  showBack: boolean;
  onBack: () => void;
  onDone: () => void;
}) {
  const conditions = useConditionList();
  const graders = useGraderList();
  const updateCopies = useUpdateCopies();

  const [conditionValue, setConditionValue] = useState<string>(
    copy.grader === null ? (copy.condition ?? UNRECORDED) : GRADED,
  );
  const [grader, setGrader] = useState<string>(copy.grader ?? "");
  const [gradeText, setGradeText] = useState<string>(copy.grade === null ? "" : String(copy.grade));
  const [isProxy, setIsProxy] = useState(copy.isProxy ?? false);
  const [isAltered, setIsAltered] = useState(copy.isAltered);
  const [notesPublic, setNotesPublic] = useState(copy.notesPublic ?? "");
  const [notesPrivate, setNotesPrivate] = useState(copy.notesPrivate ?? "");
  const [links, setLinks] = useState<LinkDraft[]>(
    copy.links.map((link) => ({ url: link.url, title: link.label ?? "" })),
  );

  const isGraded = conditionValue === GRADED;
  const nonEmptyLinks = links.filter((link) => link.url.trim() !== "");
  const linksValid = nonEmptyLinks.every((link) => URL_PATTERN.test(link.url.trim()));
  const canSave = linksValid && (!isGraded || (grader !== "" && gradeText !== ""));

  const handleSave = () => {
    // Full-state patch: every field is sent, so switching between condition
    // and graded modes clears the other side explicitly.
    const patch: CopyMetadataPatch = {
      condition: !isGraded && conditionValue !== UNRECORDED ? conditionValue : null,
      grader: isGraded ? grader : null,
      grade: isGraded ? Number(gradeText) : null,
      isAltered,
      isProxy,
      notesPublic: notesPublic.trim() === "" ? null : notesPublic.trim(),
      notesPrivate: notesPrivate.trim() === "" ? null : notesPrivate.trim(),
      links: nonEmptyLinks.map((link): CopyLink => {
        const label = link.title.trim();
        return label === "" ? { url: link.url.trim() } : { url: link.url.trim(), label };
      }),
    };
    updateCopies.mutate({ copyIds: [copy.id], patch }, { onSuccess: onDone });
  };

  return (
    <DialogForm onSubmit={handleSave}>
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2">
          {showBack && (
            <Button
              variant="ghost"
              size="icon-xs"
              onClick={onBack}
              aria-label={m.collections_copies_back()}
            >
              <ArrowLeftIcon />
            </Button>
          )}
          {m.collections_copies_editor_title()}
          {copy.onLoan && <OnLoanChip count={1} iconOnly />}
          {/* Icon only: the header is about this one copy, so the annotation's
              per-printing count would misread as this copy's. */}
          {copy.reserved && tradeAnnotation && (
            <TradeStatusChip detail="icon" annotation={tradeAnnotation} />
          )}
        </DialogTitle>
        <DialogDescription>
          {cardName}
          {printing && (
            <>
              {" · "}
              <PrintingDescriptor printing={printing} siblings={siblings} />
            </>
          )}
        </DialogDescription>
      </DialogHeader>

      <FieldGroup className="max-h-[60vh] overflow-y-auto px-0.5">
        <Field>
          <FieldLabel htmlFor="copy-condition">{m.collections_copies_condition_label()}</FieldLabel>
          <SimpleSelect
            id="copy-condition"
            items={[
              { value: UNRECORDED, label: m.collections_copies_condition_unrecorded() },
              { value: GRADED, label: m.collections_copies_condition_graded() },
              ...conditions.map((row) => ({ value: row.slug, label: row.label })),
            ]}
            value={conditionValue}
            onChange={setConditionValue}
            className="w-full"
          />
        </Field>

        {isGraded && (
          <div className="flex gap-3">
            <Field className="flex-1">
              <FieldLabel htmlFor="copy-grader">{m.collections_copies_grader_label()}</FieldLabel>
              <SimpleSelect
                id="copy-grader"
                items={graders.map((row) => ({ value: row.slug, label: row.label }))}
                value={grader === "" ? null : grader}
                onChange={setGrader}
                placeholder={m.collections_copies_grader_placeholder()}
                className="w-full"
              />
            </Field>
            <Field className="w-24">
              <FieldLabel htmlFor="copy-grade">{m.collections_copies_grade_label()}</FieldLabel>
              <SimpleSelect
                id="copy-grade"
                items={GRADE_OPTIONS.map((grade) => ({ value: grade, label: grade }))}
                value={gradeText === "" ? null : gradeText}
                onChange={setGradeText}
                placeholder={m.collections_copies_grade_label()}
                className="w-full"
              />
            </Field>
          </div>
        )}

        <Field orientation="horizontal">
          <Switch id="copy-proxy" checked={isProxy} onCheckedChange={setIsProxy} />
          <FieldLabel htmlFor="copy-proxy" className="font-normal">
            {m.collections_copies_proxy_label()}
          </FieldLabel>
        </Field>

        <Field orientation="horizontal">
          <Switch id="copy-altered" checked={isAltered} onCheckedChange={setIsAltered} />
          <FieldLabel htmlFor="copy-altered" className="font-normal">
            {m.collections_copies_altered_label()}
          </FieldLabel>
        </Field>

        <Field>
          <FieldLabel htmlFor="copy-notes-public">
            {m.collections_copies_notes_public_label()}
          </FieldLabel>
          <Textarea
            id="copy-notes-public"
            value={notesPublic}
            onChange={(event) => setNotesPublic(event.target.value)}
            maxLength={2000}
            rows={2}
            placeholder={m.collections_copies_notes_public_placeholder()}
          />
        </Field>

        <Field>
          <FieldLabel htmlFor="copy-notes-private">
            {m.collections_copies_notes_private_label()}
          </FieldLabel>
          <Textarea
            id="copy-notes-private"
            value={notesPrivate}
            onChange={(event) => setNotesPrivate(event.target.value)}
            maxLength={2000}
            rows={2}
            placeholder={m.collections_copies_notes_private_placeholder()}
          />
          <FieldDescription>
            {copy.groupId === null
              ? m.collections_copies_notes_private_hint_personal()
              : m.collections_copies_notes_private_hint_group()}
          </FieldDescription>
        </Field>

        <FieldSet>
          <FieldLegend variant="label">{m.collections_copies_links_label()}</FieldLegend>
          <LinkRowsField
            links={links}
            onChange={setLinks}
            max={MAX_LINKS}
            isValidUrl={(url) => URL_PATTERN.test(url)}
            titlePlaceholder={m.collections_copies_link_title_placeholder()}
          />
        </FieldSet>
      </FieldGroup>

      <DialogFooter>
        <Button
          variant="outline"
          onClick={showBack ? onBack : onDone}
          disabled={updateCopies.isPending}
        >
          {m.common_cancel()}
        </Button>
        <Button
          pending={updateCopies.isPending}
          type="submit"
          disabled={!canSave || updateCopies.isPending}
        >
          {m.common_save()}
        </Button>
      </DialogFooter>
    </DialogForm>
  );
}
