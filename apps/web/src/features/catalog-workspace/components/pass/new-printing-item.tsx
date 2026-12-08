import { USER_SUBMISSION_PROVIDER } from "@openrift/shared/contracts/card-submissions";
import { enumLabel } from "@openrift/shared/enum-label";
import { formatPrintingCode } from "@openrift/shared/printing-code";
import type {
  AdminCardDetailResponse,
  AdminPrintingResponse,
  CandidatePrintingResponse,
} from "@openrift/shared/types/api/admin";
import { WellKnown } from "@openrift/shared/well-known";
import { Link } from "@tanstack/react-router";
import { ChevronDownIcon } from "lucide-react";
import { useState } from "react";

import { LanguageChip } from "@/components/language-chip";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ExpandToggle } from "@/components/ui/expand-toggle";
import { PrintingImageBox } from "@/features/admin/components/printing-image-box";
import { usePrintingsByLanguage } from "@/features/admin/hooks/use-printings-by-language";
import type { AttentionSubmission } from "@/features/admin/lib/attention-items";
import { PRINTING_FIELD_LABELS } from "@/features/admin/lib/catalog-field-labels";
import { adminCodedPrinting, printingPairName } from "@/features/admin/lib/face-rows";
import type { PrintingValueLabels } from "@/features/admin/lib/field-value-text";
import { EMPTY_VALUE_TEXT, formatCatalogFieldValue } from "@/features/admin/lib/field-value-text";
import { printingImageDisplayUrl } from "@/features/admin/lib/printing-image-display-url";
import { imagesOnSide } from "@/features/admin/lib/printing-side-images";
import { providerOf } from "@/features/admin/lib/source-compare";
import { PrintingCode } from "@/features/cards/components/printing-code";
import { ContributionActions } from "@/features/catalog-workspace/components/pass/pass-parts";
import { Kbd } from "@/features/catalog-workspace/components/record/kbd";
import { ZoomableImage } from "@/features/catalog-workspace/components/record/zoomable-image";
import { useIgnorePrintingGroup } from "@/features/catalog-workspace/hooks/use-ignore-printing-group";
import { useLinkToExisting } from "@/features/catalog-workspace/hooks/use-link-to-existing";
import { useQueueWorkspaceWrite } from "@/features/catalog-workspace/hooks/workspace-writes";
import type { NewPrintingGroup } from "@/features/catalog-workspace/lib/card-pass";
import { passContributor, uniquePrintingsByRank } from "@/features/catalog-workspace/lib/card-pass";
import type { CreationDraft } from "@/features/catalog-workspace/lib/creation-draft";
import type { PrintingMatches } from "@/features/catalog-workspace/lib/printing-matches";
import {
  closestPrintings,
  compareRows,
  differsSummary,
} from "@/features/catalog-workspace/lib/printing-matches";
import { cardRecordScope } from "@/features/catalog-workspace/lib/record-scopes";
import { providerName } from "@/features/catalog-workspace/lib/review-cards";
import type { ReviewTrail } from "@/features/catalog-workspace/lib/review-stops";
import {
  adminPrintingDetails,
  variantExtras,
} from "@/features/catalog-workspace/lib/variant-facts";
import {
  usePrintingHoverState,
  usePrintingHoverStore,
} from "@/features/catalog-workspace/stores/printing-hover-store";
import { useLanguageLabels } from "@/hooks/use-enums";
import { cn } from "@/lib/utils";

export interface NewPrintingRow {
  group: NewPrintingGroup;
  draft: CreationDraft | null;
  ready: boolean;
}

function ContributorLine({
  name,
  note,
  pending,
  onMarkApplied,
  onReject,
  onMove,
}: {
  name: string;
  note: string | null;
  pending: boolean;
  onMarkApplied: () => void;
  onReject: () => void;
  onMove?: () => void;
}) {
  return (
    <div className="bg-violet-soft mt-1 flex flex-wrap items-center gap-2 rounded-md px-2 py-1 text-sm">
      <span className="min-w-0 flex-1 break-words">
        <span className="font-medium">{name}</span> proposes this printing
        {note !== null && note.trim() !== "" && <>: &ldquo;{note}&rdquo;</>}
      </span>
      <ContributionActions
        pending={pending}
        onMarkApplied={onMarkApplied}
        onReject={onReject}
        onMove={onMove}
      />
    </div>
  );
}

function ExistingLabel({
  printing,
  labels,
  cardName,
  showLanguage = true,
}: {
  printing: AdminPrintingResponse;
  labels: PrintingValueLabels;
  cardName: string;
  showLanguage?: boolean;
}) {
  return (
    <span className="inline-flex flex-col">
      <span className="inline-flex flex-wrap items-center gap-x-2">
        <span>
          <PrintingCode printing={adminCodedPrinting(printing)} />
          {adminPrintingDetails(printing, labels)
            .map((fact) => ` · ${fact}`)
            .join("")}
        </span>
        {showLanguage && <LanguageChip code={printing.language} />}
      </span>
      {printing.pairedFace !== null && (
        <span className="text-muted-foreground text-xs font-normal">
          {printingPairName(printing, cardName)}
        </span>
      )}
    </span>
  );
}

function CompareMenu({
  lead,
  found,
  existing,
  labels,
  cardName,
  selectedId,
  onPick,
}: {
  lead: CandidatePrintingResponse;
  found: PrintingMatches<AdminPrintingResponse>;
  existing: readonly AdminPrintingResponse[];
  labels: PrintingValueLabels;
  cardName: string;
  selectedId?: string;
  onPick: (printing: AdminPrintingResponse) => void;
}) {
  const byLanguage = usePrintingsByLanguage(existing);
  const languageLabels = useLanguageLabels();
  const pick = (id: string) => {
    const printing = existing.find((entry) => entry.id === id);
    if (printing !== undefined) {
      onPick(printing);
    }
  };
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="outline" size="sm" />}>
        Compare with existing
        <ChevronDownIcon />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="max-w-md">
        <DropdownMenuRadioGroup value={selectedId ?? null} onValueChange={pick}>
          {found.matches.map(({ printing }) => (
            <DropdownMenuRadioItem key={printing.id} value={printing.id} closeOnClick>
              <span className="flex flex-col">
                <ExistingLabel printing={printing} labels={labels} cardName={cardName} />
                <span className="text-muted-foreground text-xs">
                  {differsSummary(compareRows(lead, printing, labels))}
                </span>
              </span>
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
        {existing.length > 0 && (
          <DropdownMenuSub>
            <DropdownMenuSubTrigger>All printings</DropdownMenuSubTrigger>
            <DropdownMenuSubContent>
              {byLanguage.map((group) => (
                <DropdownMenuSub key={group.language}>
                  <DropdownMenuSubTrigger className="gap-2">
                    <LanguageChip code={group.language} />
                    <span className="flex-1">{enumLabel(languageLabels, group.language)}</span>
                    <span className="text-muted-foreground min-w-6 pl-3 text-right text-xs tabular-nums">
                      {group.printings.length}
                    </span>
                  </DropdownMenuSubTrigger>
                  <DropdownMenuSubContent className="max-w-md">
                    <DropdownMenuRadioGroup value={selectedId ?? null} onValueChange={pick}>
                      {group.printings.map((printing) => (
                        <DropdownMenuRadioItem key={printing.id} value={printing.id} closeOnClick>
                          <ExistingLabel
                            printing={printing}
                            labels={labels}
                            cardName={cardName}
                            showLanguage={false}
                          />
                        </DropdownMenuRadioItem>
                      ))}
                    </DropdownMenuRadioGroup>
                  </DropdownMenuSubContent>
                </DropdownMenuSub>
              ))}
            </DropdownMenuSubContent>
          </DropdownMenuSub>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function SourceComparison({
  detail,
  lead,
  sourceName,
  target,
  labels,
  landscape,
}: {
  detail: AdminCardDetailResponse;
  lead: CandidatePrintingResponse;
  sourceName: string;
  target: AdminPrintingResponse | undefined;
  labels: PrintingValueLabels;
  landscape: boolean;
}) {
  const targetImage =
    target === undefined
      ? undefined
      : imagesOnSide(detail.printingImages, target).find((image) => image.isActive);
  const rows = target === undefined ? [] : compareRows(lead, target, labels);
  const shown = [
    ...rows.filter((row) => row.differs),
    ...rows.filter((row) => !row.differs && row.source !== EMPTY_VALUE_TEXT),
  ];
  const targetUrl = targetImage === undefined ? null : printingImageDisplayUrl(targetImage);

  return (
    <div className="flex flex-wrap items-start gap-4">
      <div className="flex gap-3">
        {target !== undefined && (
          <figure className="flex w-40 flex-col gap-1">
            <ZoomableImage
              url={targetUrl}
              alt="Existing printing"
              className="w-40"
              landscape={landscape}
            />
            <figcaption className="text-muted-foreground text-xs">Existing</figcaption>
          </figure>
        )}
        <figure className="flex w-40 flex-col gap-1">
          <ZoomableImage
            url={lead.imageUrl}
            alt={`${sourceName} scan`}
            className="w-40"
            landscape={landscape}
          />
          <figcaption className="text-muted-foreground text-xs">{sourceName}</figcaption>
        </figure>
      </div>
      {target === undefined ? (
        <p className="text-muted-foreground min-w-0 flex-1 text-sm">
          No printing with this code and language. Pick one under Compare with existing.
        </p>
      ) : (
        <div className="min-w-0 flex-1 overflow-hidden rounded-md border text-sm">
          <div className="bg-muted/40 text-muted-foreground grid grid-cols-[8rem_minmax(0,1.3fr)_minmax(0,1fr)] text-xs">
            <span className="px-2.5 py-1.5">Field</span>
            <span className="text-foreground px-2.5 py-1.5">
              <ExistingLabel printing={target} labels={labels} cardName={detail.displayName} />
            </span>
            <span className="px-2.5 py-1.5">{sourceName}</span>
          </div>
          {shown.map((row) => (
            <div
              key={row.field}
              className={cn(
                "grid grid-cols-[8rem_minmax(0,1.3fr)_minmax(0,1fr)] border-t",
                row.differs && "bg-warning-soft",
              )}
            >
              <span className="px-2.5 py-1.5 font-medium">{PRINTING_FIELD_LABELS[row.field]}</span>
              <span className="px-2.5 py-1.5">{row.existing}</span>
              <span className="px-2.5 py-1.5">{row.source}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function NewPrintingItem({
  anchorId,
  cardSlug,
  detail,
  row,
  acceptKey,
  trail,
  isAdmin,
  landscape,
  labels,
  submissions,
  creating,
  onCreate,
  onReject,
  onMove,
  onMarkApplied,
}: {
  anchorId?: string;
  cardSlug: string;
  detail: AdminCardDetailResponse;
  row: NewPrintingRow;
  acceptKey?: string;
  trail: ReviewTrail;
  isAdmin: boolean;
  landscape: boolean;
  labels: PrintingValueLabels;
  submissions: readonly AttentionSubmission[];
  creating: boolean;
  onCreate: (drafts: CreationDraft[]) => void;
  onReject: (candidateCardId: string, kindLabel: string) => void;
  onMove?: (candidateCardId: string) => void;
  onMarkApplied: (candidateCardId: string) => void;
}) {
  const queueWrite = useQueueWorkspaceWrite();
  const [expanded, setExpanded] = useState(false);
  const [targetId, setTargetId] = useState<string | null>(null);
  const hover = usePrintingHoverStore();
  const active = usePrintingHoverState((state) => state.ghostKey === row.group.key);
  const scope = cardRecordScope(cardSlug);
  const link = useLinkToExisting(scope, detail.displayName);
  const ignore = useIgnorePrintingGroup(scope);

  const existing = uniquePrintingsByRank(detail.printings);
  const pending = creating || link.pending || ignore.pending;
  const linkGroup = (group: NewPrintingGroup, printing: AdminPrintingResponse) =>
    void queueWrite((signal) =>
      link.run(
        signal,
        group.candidates.map((candidate) => candidate.id),
        { id: printing.id, label: printing.expectedPrintingId },
      ),
    );

  async function ignoreGroup(signal: AbortSignal, group: NewPrintingGroup) {
    await ignore.run(signal, detail, group.candidates);
  }

  const { group, draft, ready: creatable } = row;
  const [lead] = group.candidates;
  if (lead === undefined) {
    return null;
  }
  const found = closestPrintings(lead, existing);
  const closest = found.matches.at(0);
  const target = existing.find((printing) => printing.id === targetId) ?? closest?.printing;
  const sourceName = group.providers.map((provider) => providerName(provider)).join(", ");
  const contributorId = group.candidates.find(
    (candidate) => providerOf(detail, candidate.candidateCardId) === USER_SUBMISSION_PROVIDER,
  )?.candidateCardId;
  const summary = [
    formatPrintingCode(lead.shortCode),
    ...(lead.finish === null || lead.finish === WellKnown.finish.NORMAL
      ? []
      : [formatCatalogFieldValue("finish", lead.finish, labels)]),
    ...variantExtras(
      {
        markerSlugs: lead.markerSlugs,
        artVariant: lead.artVariant ?? undefined,
        isSigned: lead.isSigned ?? undefined,
        size: lead.size ?? undefined,
      },
      labels,
    ),
    formatCatalogFieldValue("rarity", lead.rarity, labels),
  ].filter((part) => part !== EMPTY_VALUE_TEXT);
  const closestNote =
    closest === undefined
      ? "no printing with this code and language yet"
      : `closest existing ${differsSummary(compareRows(lead, closest.printing, labels))}`;

  return (
    <div
      id={anchorId}
      className={cn(
        "border-violet bg-violet-soft/40 flex scroll-mt-24 flex-col gap-3 rounded-lg border px-3 py-2 transition-shadow",
        active && "ring-violet ring-2",
      )}
      onPointerEnter={() => hover?.getState().setGhostKey(group.key)}
      onPointerLeave={() => hover?.getState().setGhostKey(null)}
    >
      <div className="flex flex-wrap items-center gap-3">
        <ExpandToggle
          expanded={expanded}
          className="flex min-w-0 flex-1 basis-64 items-center gap-3 text-left"
          onClick={() => setExpanded(!expanded)}
        >
          <PrintingImageBox
            url={lead.imageUrl}
            alt={`${sourceName} scan`}
            className="w-8 shrink-0"
            landscape={landscape}
          />
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="flex flex-wrap items-center gap-x-2 break-words">
              <span className="font-medium">{summary.join(" · ")}</span>
              {lead.language !== null && lead.language !== WellKnown.language.EN && (
                <LanguageChip code={lead.language} />
              )}
            </span>
            <span className="text-muted-foreground text-sm break-words">
              From {sourceName} · {closestNote}
            </span>
          </span>
        </ExpandToggle>
        {isAdmin && !group.hasContributor && (
          <Button
            variant="ghost"
            size="sm"
            disabled={pending}
            onClick={() => void queueWrite((signal) => ignoreGroup(signal, group))}
          >
            Ignore entry
          </Button>
        )}
        {isAdmin && existing.length > 0 && (
          <CompareMenu
            lead={lead}
            found={found}
            existing={existing}
            labels={labels}
            cardName={detail.displayName}
            selectedId={target?.id}
            onPick={(printing) => {
              setTargetId(printing.id);
              setExpanded(true);
            }}
          />
        )}
        {isAdmin && expanded && target !== undefined && (
          <Button
            variant="outline"
            size="sm"
            disabled={pending}
            onClick={() => linkGroup(group, target)}
          >
            Assign to this one
          </Button>
        )}
        {creatable && draft !== null ? (
          <Button size="sm" disabled={pending} pending={creating} onClick={() => onCreate([draft])}>
            Add as new
            {group.key === acceptKey && <Kbd>A</Kbd>}
          </Button>
        ) : (
          <Link
            to="/admin/workspace/printings/new/$candidatePrintingId"
            params={{ candidatePrintingId: lead.id }}
            state={{ workspaceReview: trail }}
            className={buttonVariants({ size: "sm" })}
          >
            Add as new…
          </Link>
        )}
      </div>
      {contributorId !== undefined && (
        <ContributorLine
          {...passContributor(detail, submissions, contributorId)}
          pending={pending}
          onReject={() => onReject(contributorId, "New printing")}
          onMove={onMove && (() => onMove(contributorId))}
          onMarkApplied={() => onMarkApplied(contributorId)}
        />
      )}
      {expanded && (
        <SourceComparison
          detail={detail}
          lead={lead}
          sourceName={sourceName}
          target={target}
          labels={labels}
          landscape={landscape}
        />
      )}
    </div>
  );
}
