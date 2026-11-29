import { countNoun } from "@openrift/shared/strings";
import type { AdminCardDetailResponse } from "@openrift/shared/types/api/admin";
import { WellKnown } from "@openrift/shared/well-known";
import { Link } from "@tanstack/react-router";
import { ChevronRightIcon } from "lucide-react";
import { Fragment } from "react";

import { LanguageChip } from "@/components/language-chip";
import { Button, buttonVariants } from "@/components/ui/button";
import { SectionHeading } from "@/components/ui/section-heading";
import { TextLink } from "@/components/ui/text-link";
import { AdminPrintingMatrix } from "@/features/admin/components/admin-printing-matrix";
import { PrintingImageBox } from "@/features/admin/components/printing-image-box";
import type { AttentionSubmission } from "@/features/admin/lib/attention-items";
import { adminCodedPrinting } from "@/features/admin/lib/face-rows";
import type { PrintingValueLabels } from "@/features/admin/lib/field-value-text";
import { printingImageDisplayUrl } from "@/features/admin/lib/printing-image-display-url";
import { imagesOnSide } from "@/features/admin/lib/printing-side-images";
import { PrintingCode } from "@/features/cards/components/printing-code";
import { faceHeading } from "@/features/catalog-workspace/components/pass/field-text";
import type { NewPrintingRow } from "@/features/catalog-workspace/components/pass/new-printing-item";
import { NewPrintingItem } from "@/features/catalog-workspace/components/pass/new-printing-item";
import { RecordSection } from "@/features/catalog-workspace/components/record/record-pane";
import type { CardPassModel, PassRow } from "@/features/catalog-workspace/lib/card-pass";
import { pendingWork } from "@/features/catalog-workspace/lib/card-pass";
import type { CreationDraft } from "@/features/catalog-workspace/lib/creation-draft";
import { placePrintingGhosts } from "@/features/catalog-workspace/lib/printing-ghosts";
import { providerName } from "@/features/catalog-workspace/lib/review-cards";
import type { ReviewTrail } from "@/features/catalog-workspace/lib/review-stops";
import { stopNavigation } from "@/features/catalog-workspace/lib/review-stops";
import { adminPrintingDetails } from "@/features/catalog-workspace/lib/variant-facts";
import {
  createPrintingHoverStore,
  PrintingHoverStoreContext,
  usePrintingHoverState,
  usePrintingHoverStore,
} from "@/features/catalog-workspace/stores/printing-hover-store";
import { useConstant } from "@/lib/use-constant";
import { cn } from "@/lib/utils";

export function PrintingsSection({
  cardSlug,
  detail,
  pass,
  newRows,
  trail,
  acceptKey,
  isAdmin,
  landscape,
  labels,
  submissions,
  substituteFailures,
  creating,
  onCreate,
  onReject,
  onMove,
  onMarkApplied,
  onOpenPrinting,
}: {
  cardSlug: string;
  detail: AdminCardDetailResponse;
  pass: CardPassModel;
  newRows: readonly NewPrintingRow[];
  trail: ReviewTrail;
  acceptKey?: string;
  isAdmin: boolean;
  landscape: boolean;
  labels: PrintingValueLabels;
  submissions: readonly AttentionSubmission[];
  substituteFailures: number;
  creating: boolean;
  onCreate: (drafts: CreationDraft[]) => void;
  onReject: (candidateCardId: string, kindLabel: string) => void;
  onMove?: (candidateCardId: string) => void;
  onMarkApplied: (candidateCardId: string) => void;
  onOpenPrinting: (printingId: string) => void;
}) {
  const pendingRows = pass.rows.filter((row) => row.pending);
  const hoverStore = useConstant(createPrintingHoverStore);
  const matrixPrintings = pass.rows.map((row) => row.entry.printing);
  const { ghosts, occupiedIds } = placePrintingGhosts(
    newRows.map((row) => ({
      key: row.group.key,
      draft: row.draft,
      imageUrl: row.group.candidates[0]?.imageUrl ?? null,
      sourceName: row.group.providers.map((provider) => providerName(provider)).join(", "),
    })),
    matrixPrintings,
    detail.card?.id ?? "",
  );
  const openGhost = (key: string) =>
    document
      .querySelector(`#${CSS.escape(newPrintingAnchor(key))}`)
      ?.scrollIntoView({ block: "center" });
  const shownIds = new Set(pendingRows.map((row) => row.entry.printing.id));
  const ready = newRows.flatMap((row) => (row.ready && row.draft !== null ? [row.draft] : []));
  const total = pass.rows.length;
  const substituteFaces = pass.faces.filter(({ face }) => face.fallbackImageFileId !== null);

  const newItems = (rows: readonly NewPrintingRow[] | undefined) =>
    rows?.map((row) => (
      <NewPrintingItem
        key={row.group.key}
        anchorId={newPrintingAnchor(row.group.key)}
        cardSlug={cardSlug}
        detail={detail}
        row={row}
        acceptKey={acceptKey}
        trail={trail}
        isAdmin={isAdmin}
        landscape={landscape}
        labels={labels}
        submissions={submissions}
        creating={creating}
        onCreate={onCreate}
        onReject={onReject}
        onMove={onMove}
        onMarkApplied={onMarkApplied}
      />
    ));

  return (
    <PrintingHoverStoreContext value={hoverStore}>
      <RecordSection
        title={total === 0 ? "Printings" : countNoun(total, "printing")}
        titleAction={
          newRows.length > 0 ? (
            <span className="text-muted-foreground text-sm">{newRows.length} new</span>
          ) : undefined
        }
        actions={
          <>
            {ready.length > 1 && (
              <Button
                size="sm"
                disabled={creating}
                pending={creating}
                onClick={() => onCreate(ready)}
              >
                Add all as new
              </Button>
            )}
            {isAdmin && (
              <Link
                to="/admin/workspace/printings/create"
                search={{ card: cardSlug }}
                className={buttonVariants({ variant: "outline", size: "sm" })}
              >
                New printing
              </Link>
            )}
          </>
        }
      >
        <div className="flex flex-col gap-2">
          {total === 0 && newRows.length === 0 && (
            <p className="text-muted-foreground">No printings yet.</p>
          )}
          {substituteFailures > 0 && (
            <p className="text-muted-foreground">
              {countNoun(substituteFailures, "substitute image")} failed to rehost. Pick another on
              the face that uses it:{" "}
              {substituteFaces.map(({ face }) => (
                <TextLink
                  key={face.faceId}
                  className="mr-2"
                  render={
                    <Link
                      to="/admin/workspace/faces/$cardSlug/$faceId"
                      params={{ cardSlug, faceId: face.faceId }}
                    />
                  }
                >
                  {faceHeading(face, labels)}
                </TextLink>
              ))}
            </p>
          )}
          {newRows.length > 0 && (
            <SectionHeading as="h4" size="sm" className="text-violet pt-1">
              New from sources
            </SectionHeading>
          )}
          {newItems(newRows)}
          {pendingRows.length > 0 && (
            <SectionHeading as="h4" size="sm" className="text-warning pt-1">
              Needs review
            </SectionHeading>
          )}
          {pendingRows.map((row) => {
            const printing = row.entry.printing;
            return (
              <Fragment key={printing.id}>
                <PrintingLine
                  row={row}
                  detail={detail}
                  trail={trail}
                  labels={labels}
                  landscape={landscape}
                />
              </Fragment>
            );
          })}
          {(total > 0 || ghosts.length > 0) && (
            <AdminPrintingMatrix
              detail={detail}
              printings={matrixPrintings}
              highlightedIds={shownIds}
              relatedIds={occupiedIds}
              ghosts={ghosts}
              onGhostOpen={openGhost}
              landscape={landscape}
              onOpen={onOpenPrinting}
            />
          )}
        </div>
      </RecordSection>
    </PrintingHoverStoreContext>
  );
}

function PrintingLine({
  row,
  detail,
  trail,
  labels,
  landscape,
}: {
  row: PassRow;
  detail: AdminCardDetailResponse;
  trail: ReviewTrail;
  labels: PrintingValueLabels;
  landscape: boolean;
}) {
  const printing = row.entry.printing;
  const hover = usePrintingHoverStore();
  const active = usePrintingHoverState((state) => state.printingId === printing.id);
  const facts = adminPrintingDetails(printing, labels);
  const image = imagesOnSide(detail.printingImages, printing).find((entry) => entry.isActive);

  return (
    <div
      className={cn(
        "border-warning bg-warning-soft hover:bg-warning/20 relative flex items-center gap-3 rounded-lg border px-3 py-2",
        active && "bg-warning/20 ring-warning ring-2",
      )}
      onPointerEnter={() => hover?.getState().setPrintingId(printing.id)}
      onPointerLeave={() => hover?.getState().setPrintingId(null)}
    >
      <PrintingImageBox
        url={image === undefined ? null : printingImageDisplayUrl(image)}
        alt=""
        className="w-8 shrink-0"
        landscape={landscape}
      />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="flex flex-wrap items-center gap-x-2">
          <TextLink
            variant="inherit"
            className="font-medium after:absolute after:inset-0"
            render={
              <Link {...stopNavigation({ kind: "printing", printingId: printing.id }, trail)} />
            }
          >
            <PrintingCode printing={adminCodedPrinting(printing)} />
            {facts.map((fact) => ` · ${fact}`).join("")}
          </TextLink>
          {printing.language !== WellKnown.language.EN && <LanguageChip code={printing.language} />}
        </span>
        <span className="text-muted-foreground text-sm">
          Suggested: {pendingWork(row, detail.displayName).join(" · ")}
        </span>
      </div>
      <span className="text-muted-foreground flex shrink-0 items-center gap-0.5 text-sm">
        Review
        <ChevronRightIcon className="size-4" />
      </span>
    </div>
  );
}

function newPrintingAnchor(key: string): string {
  return `new-printing-${key}`;
}
