import { enumLabel } from "@openrift/shared/enum-label";
import type {
  AdminCardDetailResponse,
  AdminPrintingResponse,
} from "@openrift/shared/types/api/admin";
import { WellKnown } from "@openrift/shared/well-known";
import { Fragment, isValidElement, useState } from "react";
import type { CSSProperties, ReactNode } from "react";

import { CardIcon } from "@/components/card-icon";
import { LanguageChip } from "@/components/language-chip";
import { HoverCard, HoverCardContent, HoverCardTrigger } from "@/components/ui/hover-card";
import { ImgWithFallback } from "@/components/ui/img-with-fallback";
import { Pressable } from "@/components/ui/pressable";
import { usePrintingsByLanguage } from "@/features/admin/hooks/use-printings-by-language";
import { groupAdminPrintingDesigns } from "@/features/admin/lib/card-overview";
import { adminCodedPrinting, printingPairName } from "@/features/admin/lib/face-rows";
import { printingImageDisplayUrl } from "@/features/admin/lib/printing-image-display-url";
import { imagesOnSide } from "@/features/admin/lib/printing-side-images";
import { CardArtThumb } from "@/features/cards/components/card-art-thumb";
import { FinishIcon, hasFinishIcon } from "@/features/cards/components/finish-icon";
import { PrintingCode } from "@/features/cards/components/printing-code";
import { RarityIcon } from "@/features/cards/components/rarity-icon";
import { CARD_BORDER_RADIUS } from "@/features/cards/lib/card-grid-constants";
import type { PrintingDesign } from "@/features/cards/lib/printing-designs";
import { useValueLabels } from "@/features/catalog-workspace/hooks/use-value-labels";
import type { PrintingGhost } from "@/features/catalog-workspace/lib/printing-ghosts";
import {
  usePrintingHoverState,
  usePrintingHoverStore,
} from "@/features/catalog-workspace/stores/printing-hover-store";
import { useEnumOrders } from "@/hooks/use-enums";
import { cn } from "@/lib/utils";

const cellGrid =
  "grid grid-cols-[repeat(var(--cols),minmax(0,1fr))] gap-2 sm:grid-cols-[repeat(var(--cols),var(--cell,4.5rem))]";

const PAIRED_THUMB = "max-w-11 flex-1";

export function AdminPrintingMatrix({
  detail,
  landscape,
  onOpen,
  printings,
  highlightedIds,
  relatedIds,
  ghosts = [],
  onGhostOpen,
}: {
  detail: AdminCardDetailResponse;
  landscape: boolean;
  onOpen: (printingId: string) => void;
  printings?: readonly AdminPrintingResponse[];
  highlightedIds?: ReadonlySet<string>;
  relatedIds?: ReadonlySet<string>;
  ghosts?: readonly PrintingGhost[];
  onGhostOpen?: (key: string) => void;
}) {
  const byLanguage = usePrintingsByLanguage([
    ...(printings ?? detail.printings),
    ...ghosts.map((ghost) => ghost.printing),
  ]);
  const ghostById = new Map(ghosts.map((ghost) => [ghost.printing.id, ghost]));
  const ordered = byLanguage.flatMap((group) => group.printings);
  const { languages } = groupAdminPrintingDesigns(ordered);
  const sets = [...Map.groupBy(ordered, (printing) => printing.setId).values()];
  const columns: MatrixColumns = printings === undefined ? "flow" : "printing";
  const paired = printings?.some((printing) => printing.pairedFace !== null) === true;

  return (
    <div className="flex flex-col gap-3">
      {sets.map((setPrintings) => (
        <SetTable
          key={setPrintings[0]?.setId}
          printings={setPrintings}
          languages={languages}
          detail={detail}
          landscape={landscape}
          onOpen={onOpen}
          highlightedIds={highlightedIds}
          relatedIds={relatedIds}
          columns={columns}
          paired={paired}
          ghostById={ghostById}
          onGhostOpen={onGhostOpen}
        />
      ))}
    </div>
  );
}

function SetTable({
  printings,
  languages,
  detail,
  landscape,
  onOpen,
  highlightedIds,
  relatedIds,
  columns,
  paired,
  ghostById,
  onGhostOpen,
}: {
  printings: readonly AdminPrintingResponse[];
  languages: readonly string[];
  detail: AdminCardDetailResponse;
  landscape: boolean;
  onOpen: (printingId: string) => void;
  highlightedIds?: ReadonlySet<string>;
  relatedIds?: ReadonlySet<string>;
  columns: MatrixColumns;
  paired: boolean;
  ghostById: ReadonlyMap<string, PrintingGhost>;
  onGhostOpen?: (key: string) => void;
}) {
  const { designs } = groupAdminPrintingDesigns(printings);
  const lead = printings[0];
  const columnCount = {
    "--cols": languages.length,
    ...(paired ? { "--cell": "7rem" } : {}),
  } as CSSProperties;

  return (
    <div className="bg-card @container overflow-hidden rounded-xl border" style={columnCount}>
      <div className="flex flex-col gap-2 px-3 py-2 sm:flex-row sm:items-center sm:px-4">
        <span className="flex-1 font-semibold">{lead?.setName ?? lead?.setSlug}</span>
        <div className={cn(cellGrid, "flex-1 sm:flex-none")}>
          {languages.map((language) => (
            <span key={language} className="flex justify-center">
              <LanguageChip code={language} />
            </span>
          ))}
        </div>
      </div>
      <ul>
        {designs.map((design) => (
          <li
            key={design.key}
            className="flex flex-col gap-2.5 border-t px-3 py-3 sm:flex-row sm:items-center sm:gap-4 sm:px-4 sm:py-2"
          >
            <DesignInfo
              design={design}
              columns={columns}
              cardName={detail.displayName}
              isNew={[...design.byLanguage.values()].every((member) => ghostById.has(member.id))}
            />
            <div className={cellGrid}>
              {languages.map((language) => {
                const printing = design.byLanguage.get(language);
                if (!printing) {
                  return (
                    <span key={language} className="flex justify-center py-1">
                      <span
                        aria-hidden
                        className="aspect-card w-11 border border-dashed"
                        style={{ borderRadius: CARD_BORDER_RADIUS }}
                      />
                    </span>
                  );
                }
                const ghost = ghostById.get(printing.id);
                if (ghost !== undefined) {
                  return (
                    <GhostCell
                      key={language}
                      ghost={ghost}
                      landscape={landscape}
                      onOpen={onGhostOpen}
                    />
                  );
                }
                return (
                  <PrintingCell
                    key={language}
                    printing={printing}
                    detail={detail}
                    landscape={landscape}
                    onOpen={onOpen}
                    highlighted={highlightedIds?.has(printing.id) === true}
                    related={relatedIds?.has(printing.id) === true}
                    bothFaces={columns === "printing"}
                  />
                );
              })}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function GhostCell({
  ghost,
  landscape,
  onOpen,
}: {
  ghost: PrintingGhost;
  landscape: boolean;
  onOpen?: (key: string) => void;
}) {
  const { printing } = ghost;
  const hover = usePrintingHoverStore();
  const active = usePrintingHoverState((state) => state.ghostKey === ghost.key);
  return (
    <Pressable
      aria-label={`${printing.shortCode}, ${printing.language}, new from ${ghost.sourceName}`}
      className={cn(
        "outline-violet flex justify-center rounded-md py-1 outline-2 transition-colors outline-dashed",
        active && "bg-violet-soft outline-solid",
      )}
      onPointerEnter={() => hover?.getState().setGhostKey(ghost.key)}
      onPointerLeave={() => hover?.getState().setGhostKey(null)}
      onClick={() => onOpen?.(ghost.key)}
    >
      <CardArtThumb
        src={ghost.imageUrl}
        landscape={landscape}
        rarity={printing.rarity}
        className="w-11 opacity-70"
        loading="lazy"
      />
    </Pressable>
  );
}

function PrintingCell({
  printing,
  detail,
  landscape,
  onOpen,
  highlighted,
  related,
  bothFaces,
}: {
  printing: AdminPrintingResponse;
  detail: AdminCardDetailResponse;
  landscape: boolean;
  onOpen: (printingId: string) => void;
  highlighted: boolean;
  related: boolean;
  bothFaces: boolean;
}) {
  const image = imagesOnSide(detail.printingImages, printing).find(
    (candidate) => candidate.isActive,
  );
  const url = image === undefined ? null : printingImageDisplayUrl(image);
  const pairs = bothFaces && printing.pairedFace !== null;
  const otherUrl = printing.pairedFace?.imageUrl ?? null;
  const [previewOther, setPreviewOther] = useState(false);
  const hover = usePrintingHoverStore();
  const active = usePrintingHoverState((state) => state.printingId === printing.id);
  const previewUrl = pairs && previewOther ? otherUrl : url;
  const own = (
    <CardArtThumb
      src={url}
      landscape={landscape}
      rarity={printing.rarity}
      className={pairs ? "w-full" : "w-11"}
      loading="lazy"
    />
  );
  const thumb = pairs ? (
    <span className="flex w-full justify-center gap-0.5">
      {(printing.side === 1 ? [false, true] : [true, false]).map((isOther) => (
        <span
          key={String(isOther)}
          className={PAIRED_THUMB}
          onPointerEnter={() => setPreviewOther(isOther)}
        >
          {isOther ? (
            <CardArtThumb
              src={otherUrl}
              landscape={landscape}
              rarity={printing.rarity}
              className="w-full"
              loading="lazy"
            />
          ) : (
            own
          )}
        </span>
      ))}
    </span>
  ) : (
    own
  );

  return (
    <HoverCard>
      <HoverCardTrigger
        render={
          <Pressable
            aria-label={
              highlighted
                ? `${printing.shortCode}, ${printing.language}, has pending work`
                : `${printing.shortCode}, ${printing.language}`
            }
            className={cn(
              "hover:bg-muted/50 flex justify-center rounded-md py-1 transition-colors",
              highlighted && "bg-warning-soft ring-warning ring-2",
              highlighted && active && "bg-warning/30 ring-offset-background ring-offset-2",
              related && !highlighted && "outline-violet outline-2 outline-dashed",
            )}
            onClick={() => onOpen(printing.id)}
            onPointerEnter={
              highlighted ? () => hover?.getState().setPrintingId(printing.id) : undefined
            }
            onPointerLeave={highlighted ? () => hover?.getState().setPrintingId(null) : undefined}
          />
        }
      >
        {thumb}
      </HoverCardTrigger>
      {previewUrl && (
        <HoverCardContent side="right" className="w-auto p-1">
          <ImgWithFallback
            src={previewUrl}
            alt=""
            className="max-h-[70vh] max-w-[min(40rem,80vw)] rounded-md object-contain"
            fallback={<span className="text-muted-foreground block p-2">Image failed to load</span>}
          />
        </HoverCardContent>
      )}
    </HoverCard>
  );
}

type MatrixColumns = "flow" | "printing";

function DesignInfo({
  design,
  columns,
  cardName,
  isNew,
}: {
  design: PrintingDesign<AdminPrintingResponse>;
  columns: MatrixColumns;
  cardName: string;
  isNew: boolean;
}) {
  const printing = design.lead;
  const pairNames = printing.pairedFace !== null && (
    <p className="text-muted-foreground text-xs">{printingPairName(printing, cardName)}</p>
  );
  const { labels } = useEnumOrders();
  const valueLabels = useValueLabels();

  const badges: ReactNode[] = [
    <span key="rarity" className="text-muted-foreground inline-flex items-center gap-1 text-xs">
      <RarityIcon rarity={printing.rarity} className="size-3" />
      {enumLabel(labels.rarities, printing.rarity)}
    </span>,
  ];
  if (printing.finish !== WellKnown.finish.NORMAL) {
    badges.push(
      <span key="finish" className="inline-flex items-center gap-1 text-xs">
        {hasFinishIcon(printing.finish) && (
          <FinishIcon finish={printing.finish} iconClassName="size-3" />
        )}
        {enumLabel(labels.finishes, printing.finish)}
      </span>,
    );
  }
  if (printing.artVariant !== WellKnown.artVariant.NORMAL) {
    badges.push(
      <span key="art" className="text-muted-foreground text-xs">
        {enumLabel(labels.artVariants, printing.artVariant)}
      </span>,
    );
  }
  if (printing.markerSlugs.length > 0) {
    badges.push(
      <span key="markers" className="text-muted-foreground text-xs">
        {printing.markerSlugs.map((slug) => enumLabel(valueLabels.markers, slug)).join(", ")}
      </span>,
    );
  }
  if (printing.size !== WellKnown.cardSize.STANDARD) {
    badges.push(
      <span key="size" className="text-muted-foreground text-xs">
        {enumLabel(labels.cardSizes, printing.size)}
      </span>,
    );
  }
  if (printing.isOvernumbered) {
    badges.push(
      <span key="overnumbered" className="text-muted-foreground text-xs">
        Overnumbered
      </span>,
    );
  }
  if (printing.isSigned) {
    badges.push(
      <span key="signed" className="text-muted-foreground text-xs">
        Signed
      </span>,
    );
  }

  if (columns === "printing") {
    const facts = [
      ...badges.filter((badge) => isValidElement(badge) && badge.key !== "rarity"),
      ...printing.distributionChannelSlugs.map((slug) => (
        <span key={`channel-${slug}`} className="text-muted-foreground text-xs">
          {enumLabel(valueLabels.channels, slug)}
        </span>
      )),
    ];
    return (
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <p className="font-semibold">
          <PrintingCode printing={adminCodedPrinting(printing)} />
          {isNew && <span className="text-violet ml-2 text-xs font-normal">New</span>}
        </p>
        {pairNames}
        {facts.length > 0 && (
          <p className="flex flex-wrap items-center gap-x-1">
            {facts.map((fact, index) => (
              <Fragment key={isValidElement(fact) ? fact.key : index}>
                {index > 0 && <span className="text-muted-foreground text-xs">·</span>}
                {fact}
              </Fragment>
            ))}
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="flex min-w-0 flex-1 flex-col gap-1">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <p className="font-semibold">
          <PrintingCode printing={adminCodedPrinting(printing)} />
        </p>
        {badges}
      </div>
      {pairNames}
      {printing.artist && (
        <p className="text-muted-foreground inline-flex items-center gap-1 text-xs">
          <CardIcon src="/images/artist.svg" className="size-3 shrink-0" />
          <span className="truncate">{printing.artist}</span>
        </p>
      )}
    </div>
  );
}
