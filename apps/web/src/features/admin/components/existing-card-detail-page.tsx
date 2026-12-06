import { getOrientation } from "@openrift/shared/card-orientation";
import type { AcceptPrintingBody } from "@openrift/shared/contracts/admin/card-mutations";
import type {
  AdminCardDetailResponse,
  AdminPrintingCitation,
  AdminMarketplaceName,
  AdminPrintingResponse,
} from "@openrift/shared/types/api/admin";
import { ALL_MARKETPLACES } from "@openrift/shared/types/pricing";
import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { ArrowRightIcon, PlusIcon } from "lucide-react";
import type { ReactNode } from "react";
import { useState } from "react";

import { RouteErrorFallback } from "@/components/error-message";
import { Heading } from "@/components/heading";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { ExpandToggle } from "@/components/ui/expand-toggle";
import { Skeleton } from "@/components/ui/skeleton";
import { AdminCardMarketplaceSection } from "@/features/admin/components/admin-card-marketplace-section";
import { AdminPageTopBar } from "@/features/admin/components/admin-page-top-bar";
import { CardAttentionSection } from "@/features/admin/components/card-attention-section";
import { CardBansSection } from "@/features/admin/components/card-bans-section";
import { CardDetailHeader } from "@/features/admin/components/card-detail-header";
import {
  buildSourceLabels,
  useCardDetailData,
} from "@/features/admin/components/card-detail-shared";
import { CardErrataSection } from "@/features/admin/components/card-errata-section";
import { CardFieldsSection } from "@/features/admin/components/card-fields-section";
import { CardHistorySection } from "@/features/admin/components/card-history-section";
import { CardOverviewSection } from "@/features/admin/components/card-overview-section";
import type { CardSectionCount } from "@/features/admin/components/card-section-nav";
import { CardSectionNav } from "@/features/admin/components/card-section-nav";
import { NewPrintingGroupCard } from "@/features/admin/components/new-printing-group-card";
import {
  PrintingFilterBar,
  usePrintingFilters,
} from "@/features/admin/components/printing-filter-bar";
import { PrintingLanguageHeader } from "@/features/admin/components/printing-language-header";
import { PrintingReviewCard } from "@/features/admin/components/printing-review-card";
import { useAdminAccess } from "@/features/admin/hooks/use-admin";
import {
  useAcceptPrintingGroup,
  useCopyCandidatePrinting,
  useDeleteCandidatePrinting,
  useLinkCandidatePrintings,
} from "@/features/admin/hooks/use-admin-card-mutations";
import { useAdminCardDetail } from "@/features/admin/hooks/use-admin-card-queries";
import { useAdminCardPrintingCitations } from "@/features/admin/hooks/use-admin-printing-citations";
import { useCardPageFocus } from "@/features/admin/hooks/use-card-page-focus";
import { useCardReviewNavigation } from "@/features/admin/hooks/use-card-review-navigation";
import { usePrintingsByLanguage } from "@/features/admin/hooks/use-printings-by-language";
import { useScrollTarget } from "@/features/admin/hooks/use-scroll-target";
import { adminKeys } from "@/features/admin/lib/admin-query-keys";
import { hasAdminSection } from "@/features/admin/lib/admin-sections";
import {
  attentionCount,
  buildAttentionSources,
  buildAttentionSubmissions,
} from "@/features/admin/lib/attention-items";
import { buildPrintingGroups } from "@/features/admin/lib/candidate-printing-groups";
import type { AdminCardListStatus } from "@/features/admin/lib/card-attention";
import { cardFoldKeys, NEEDS_DECISION_ID } from "@/features/admin/lib/card-page-focus";
import type { CardSection, NavCardSection } from "@/features/admin/lib/card-sections";
import {
  cardSectionsFor,
  DEFAULT_CARD_SECTION,
  navSectionOf,
} from "@/features/admin/lib/card-sections";
import { buildFaceRows, pairNamesByPrinting } from "@/features/admin/lib/face-rows";
import { pairedFace } from "@/features/admin/lib/printing-fields";
import { buildSetReleaseYears } from "@/features/admin/lib/set-release-years";
import { buildOverviewSourceGroups } from "@/features/admin/lib/source-groups";
import { unifiedMappingsForCardQueryOptions } from "@/features/admin/lib/unified-mappings-queries";
import {
  getCollapsedSections,
  getStoredCollapsedPrintings,
  useAdminCardFoldStore,
} from "@/features/admin/stores/admin-card-fold-store";
import { useCardBans } from "@/features/cards/hooks/use-card-bans";
import { useSets } from "@/features/cards/hooks/use-sets";
import { useCostKeywords } from "@/hooks/use-keyword-styles";
import { runReportedMutation } from "@/lib/run-reported-mutation";
import { errorStatus } from "@/lib/server-fns/api-error";

/** Stable placeholder so the filter hook can run before the detail lands. */
const NO_PRINTINGS: AdminPrintingResponse[] = [];
const NO_CITATIONS: AdminPrintingCitation[] = [];

function MissingCard({ cardSlug, children }: { cardSlug: string; children: ReactNode }) {
  return (
    <>
      <AdminPageTopBar title={cardSlug} />
      <div className="space-y-2">
        <Heading level={2}>Card not found</Heading>
        <p className="text-muted-foreground text-sm">{children}</p>
      </div>
    </>
  );
}

export function ExistingCardDetailPage({
  cardSlug,
  section,
  face,
  focusMarketplace,
  focusFinish,
  focusLanguage,
  focusField,
  setSlug,
  listStatus,
  priceScope,
}: {
  cardSlug: string;
  section?: CardSection;
  face?: string;
  focusMarketplace?: AdminMarketplaceName;
  focusFinish?: string;
  focusLanguage?: string;
  focusField?: string;
  setSlug?: string;
  listStatus?: AdminCardListStatus;
  priceScope?: string;
}) {
  const { data: access } = useAdminAccess();
  // card-review grant holders keep the per-field accept flow and image finishing;
  // triage, printing create/delete, rename, bans, errata, and marketplace stay full-admin.
  const isAdmin = access?.isAdmin === true;
  const canOpenPrintingPages = hasAdminSection(access, "printing-desk");

  // This card's detail and the lists that count it, not all of `admin.cards`.
  const invalidateScope = [
    adminKeys.cards.detail(cardSlug),
    adminKeys.cards.list,
    adminKeys.printingDesk.all,
    adminKeys.reviewQueue,
    adminKeys.workspace,
  ];

  const {
    data: existingData,
    isLoading,
    isError,
    error,
    refetch,
  } = useAdminCardDetail(cardSlug) as {
    data: AdminCardDetailResponse | undefined;
    isLoading: boolean;
    isError: boolean;
    error: unknown;
    refetch: () => Promise<unknown>;
  };

  const { providerSettings, candidateCardFields, printingSourceFields, ignorePrintingSource } =
    useCardDetailData(invalidateScope);

  const acceptPrintingGroup = useAcceptPrintingGroup(invalidateScope);
  const copyPrintingSource = useCopyCandidatePrinting(invalidateScope);
  const deletePrintingSource = useDeleteCandidatePrinting(invalidateScope);
  const linkPrintingSources = useLinkCandidatePrintings(invalidateScope);
  const { data: setsData } = useSets();
  const costKeywords = useCostKeywords();

  const {
    prevNextCards,
    navSearch,
    isCheckingAll,
    checkAllAndNext,
    goToCard,
    goToList,
    checkAllCardSources,
  } = useCardReviewNavigation({
    cardSlug,
    detail: existingData,
    setSlug,
    listStatus,
    priceScope,
    section,
    isAdmin,
    invalidates: invalidateScope,
  });

  const storedCollapsedPrintings = useAdminCardFoldStore((state) =>
    getStoredCollapsedPrintings(state, cardSlug),
  );
  const togglePrintingFold = useAdminCardFoldStore((state) => state.togglePrinting);
  const setCollapsedForCard = useAdminCardFoldStore((state) => state.setCollapsedForCard);
  const decisionsFolded = useAdminCardFoldStore((state) =>
    getCollapsedSections(state).has("attention"),
  );
  const toggleSectionFold = useAdminCardFoldStore((state) => state.toggleSection);
  // A link from the list that focuses a marketplace variant or a face means the faces.
  const requestedSection: CardSection =
    section ??
    (focusMarketplace === undefined && face === undefined ? DEFAULT_CARD_SECTION : "printings");
  const sections = cardSectionsFor(isAdmin);
  const requestedNavSection = navSectionOf(requestedSection);
  const activeSection = sections.includes(requestedNavSection)
    ? requestedNavSection
    : DEFAULT_CARD_SECTION;
  const navigate = useNavigate();

  function goToSection(next: CardSection) {
    return navigate({
      to: "/admin/cards/$cardSlug",
      params: { cardSlug },
      search: { ...navSearch, section: next === DEFAULT_CARD_SECTION ? undefined : next },
    });
  }

  const decisionsRef = useScrollTarget<HTMLElement>(NEEDS_DECISION_ID);
  const { revealPrinting, revealNewPrinting, focusAcceptedPrinting } = useCardPageFocus({
    cardSlug,
    detail: existingData,
    face,
    section,
    focusMarketplace,
    focusFinish,
    focusLanguage,
    goToSection,
  });
  const [agreedFieldsFolded, setAgreedFieldsFolded] = useState(true);
  const { filteredPrintings, filters } = usePrintingFilters(
    existingData?.printings ?? NO_PRINTINGS,
  );
  const facesByLanguage = usePrintingsByLanguage(buildFaceRows(filteredPrintings));

  const { data: mappingsData } = useQuery({
    ...unifiedMappingsForCardQueryOptions(cardSlug),
    enabled: isAdmin,
  });
  const { data: bansData } = useCardBans(existingData?.card?.id ?? "");
  const { data: citationsData } = useAdminCardPrintingCitations(existingData?.card?.id);
  const attentionSubmissions = existingData
    ? buildAttentionSubmissions(existingData, costKeywords)
    : [];
  const attentionSources = existingData
    ? buildAttentionSources(existingData, providerSettings, costKeywords, isAdmin)
    : [];
  const attentionTotal = attentionCount(attentionSubmissions, attentionSources);
  const mappingGroup = mappingsData?.group ?? null;
  const unassignedProducts =
    mappingGroup === null
      ? 0
      : ALL_MARKETPLACES.reduce(
          (total, marketplace) => total + mappingGroup[marketplace].stagedProducts.length,
          0,
        );

  if (isError) {
    return errorStatus(error) === 404 ? (
      <MissingCard cardSlug={cardSlug}>
        No card with ID &ldquo;{cardSlug}&rdquo; exists.
      </MissingCard>
    ) : (
      <>
        <AdminPageTopBar title={cardSlug} />
        <RouteErrorFallback error={error} onRetry={() => void refetch()} />
      </>
    );
  }

  if (isLoading || !existingData) {
    return (
      <>
        <AdminPageTopBar title={cardSlug} />
        <div className="space-y-4">
          <Skeleton className="h-8 w-64" />
          <Skeleton className="h-64" />
        </div>
      </>
    );
  }

  const sources = existingData.sources;
  const candidatePrintings = existingData.candidatePrintings;
  const printings = existingData.printings;
  const printingImages = existingData.printingImages;
  const setTotals = existingData.setTotals ?? {};
  const setReleaseYears = buildSetReleaseYears(setsData.sets);
  const expectedCardSlug = existingData.expectedCardId;
  const card = existingData.card;
  if (!card) {
    return (
      <MissingCard cardSlug={cardSlug}>No card data for &ldquo;{cardSlug}&rdquo;.</MissingCard>
    );
  }
  const canonicalName = card.name;
  const landscape = getOrientation(card.types) === "landscape";

  const {
    labels: sourceLabels,
    names: sourceNames,
    submitters: sourceSubmitters,
  } = buildSourceLabels(sources, canonicalName);

  const ambiguousGroups = buildPrintingGroups(
    existingData.candidatePrintingGroups,
    candidatePrintings,
  );

  const hasUnchecked =
    sources.some((s) => !s.checkedAt) || candidatePrintings.some((ps) => !ps.checkedAt);

  // Ids are what the audit log stores; History reads the printing ids off this.
  const printingLabelsById = Object.fromEntries(
    printings.map((printing) => [printing.id, printing.expectedPrintingId]),
  );

  const faceIds = [...new Set(printings.map((p) => p.faceId))];
  const sectionCounts: Partial<Record<NavCardSection, CardSectionCount>> = {
    printings: {
      total: faceIds.length,
      waiting: sources.filter((source) => !source.checkedAt).length + ambiguousGroups.length,
    },
    marketplace: { waiting: unassignedProducts },
    bans: { total: (bansData?.length ?? 0) + card.errata.length },
  };

  async function acceptGroup(
    cardId: string,
    printingFields: Record<string, unknown>,
    candidatePrintingIds: string[],
  ) {
    let accepted: { printingId: string } | undefined;
    const ok = await runReportedMutation(async () => {
      const own = {
        printingFields: printingFields as AcceptPrintingBody["printingFields"],
        candidatePrintingIds,
      };
      const paired = pairedFace(candidatePrintings, candidatePrintingIds);
      accepted = (await acceptPrintingGroup.mutateAsync({
        cardId,
        sides: paired === undefined ? [own] : [own, paired],
      })) as { printingId: string };
    });
    if (ok && accepted) {
      focusAcceptedPrinting(accepted.printingId);
    }
  }

  const allPrintingKeys = [...faceIds, ...ambiguousGroups.map((g) => g.groupKey)];
  // Until the seeding effect lands, read the folds the card is about to get.
  const collapsedPrintings = storedCollapsedPrintings ?? new Set(cardFoldKeys(existingData));
  const allExpanded =
    allPrintingKeys.length > 0 && allPrintingKeys.every((k) => !collapsedPrintings.has(k));

  return (
    <div className="space-y-6">
      <CardDetailHeader
        card={card}
        cardSlug={cardSlug}
        expectedCardSlug={expectedCardSlug}
        hasUnchecked={hasUnchecked}
        prevNextCards={prevNextCards}
        listSearch={navSearch}
        isCheckingAll={isCheckingAll}
        onCheckAllAndNext={() => void checkAllAndNext()}
        goToCard={goToCard}
        goToList={goToList}
        isAdmin={isAdmin}
      />

      <div className="grid grid-cols-1 gap-6 md:grid-cols-[11rem_minmax(0,1fr)]">
        <CardSectionNav
          cardSlug={cardSlug}
          sections={sections}
          section={activeSection}
          counts={sectionCounts}
          search={{ ...navSearch }}
        />

        <div className="min-w-0 space-y-3">
          {activeSection === "overview" && (
            <CardOverviewSection
              detail={existingData}
              card={card}
              cardFields={candidateCardFields}
              sourceGroups={buildOverviewSourceGroups(existingData, providerSettings)}
              attentionCount={attentionTotal}
              invalidates={invalidateScope}
              isAdmin={isAdmin}
              cardSlug={cardSlug}
              listSearch={navSearch}
              onOpenPrinting={revealPrinting}
              onOpenAttention={() => void goToSection("attention")}
            />
          )}

          {activeSection === "printings" && attentionTotal > 0 && (
            <section
              ref={decisionsRef}
              id={NEEDS_DECISION_ID}
              className="scroll-mt-4 space-y-3 pb-6"
            >
              <ExpandToggle
                expanded={!decisionsFolded}
                onClick={() => toggleSectionFold("attention")}
                className="gap-2"
              >
                <Heading level={2}>Needs a decision</Heading>
                <Badge variant="count">{attentionTotal}</Badge>
              </ExpandToggle>
              {!decisionsFolded && (
                <CardAttentionSection
                  detail={existingData}
                  cardSlug={cardSlug}
                  onOpenNewPrinting={revealNewPrinting}
                  onOpenPrinting={revealPrinting}
                  printingFields={printingSourceFields}
                  providerLabels={sourceLabels}
                  isAdmin={isAdmin}
                />
              )}
            </section>
          )}

          {activeSection === "marketplace" && (
            <AdminCardMarketplaceSection
              cardSlug={cardSlug}
              pairNames={pairNamesByPrinting(printings, canonicalName)}
              onOpenPrinting={revealPrinting}
            />
          )}

          {activeSection === "printings" && (
            <CardFieldsSection
              card={card}
              sources={sources}
              candidateCardFields={candidateCardFields}
              providerSettings={providerSettings}
              onCheckAllSources={() => checkAllCardSources.mutate(card.id)}
              isCheckingAllSources={checkAllCardSources.isPending}
              invalidates={invalidateScope}
              isAdmin={isAdmin}
              focusField={focusField}
            />
          )}

          {activeSection === "printings" && (
            <section className="space-y-3 pt-6">
              <div className="flex flex-wrap items-center justify-end gap-x-3 gap-y-2">
                <Heading level={2} className="mr-auto">
                  Faces
                </Heading>
                <PrintingFilterBar
                  {...filters}
                  agreedFieldsFolded={agreedFieldsFolded}
                  onAgreedFieldsFoldedChange={setAgreedFieldsFolded}
                />
                <Button
                  variant="outline"
                  onClick={() => {
                    setCollapsedForCard(
                      cardSlug,
                      allExpanded ? new Set(allPrintingKeys) : new Set(),
                    );
                  }}
                >
                  {allExpanded ? "Collapse all" : "Expand all"}
                </Button>
                {isAdmin && (
                  <Link
                    to="/admin/cards/$cardSlug/printings/create"
                    params={{ cardSlug }}
                    className={buttonVariants()}
                  >
                    <PlusIcon />
                    Create printing
                  </Link>
                )}
              </div>
              {filteredPrintings.length > 0 && (
                <div className="overflow-hidden rounded-md border">
                  {facesByLanguage.map(({ language, printings: languageFaces }) => (
                    <div key={language}>
                      <PrintingLanguageHeader code={language} className="px-3 pt-4 pb-2" />
                      {languageFaces.map((faceRow) => (
                        <PrintingReviewCard
                          key={faceRow.faceId}
                          face={faceRow}
                          cardName={canonicalName}
                          canOpenPrintingPages={canOpenPrintingPages}
                          cardSlug={cardSlug}
                          printings={printings}
                          candidatePrintings={candidatePrintings}
                          printingImages={printingImages}
                          citations={
                            citationsData
                              ? (citationsData.byPrinting[faceRow.printing.id] ?? NO_CITATIONS)
                              : undefined
                          }
                          sourceLabels={sourceLabels}
                          sourceNames={sourceNames}
                          sourceSubmitters={sourceSubmitters}
                          providerSettings={providerSettings}
                          printingSourceFields={printingSourceFields}
                          setTotals={setTotals}
                          costKeywords={costKeywords}
                          invalidates={invalidateScope}
                          isAdmin={isAdmin}
                          landscape={landscape}
                          agreedFieldsFolded={agreedFieldsFolded}
                          onAgreedFieldsFoldedChange={setAgreedFieldsFolded}
                        />
                      ))}
                    </div>
                  ))}
                </div>
              )}

              {isAdmin &&
                ambiguousGroups.length > 0 &&
                (() => {
                  const matchable = ambiguousGroups.filter((g) =>
                    printings.some((p) => p.expectedPrintingId === g.expectedPrintingId),
                  );
                  if (matchable.length < 2) {
                    return null;
                  }
                  return (
                    <div className="flex items-center">
                      <Button
                        variant="default"
                        size="sm"
                        disabled={linkPrintingSources.isPending}
                        onClick={() => {
                          for (const g of matchable) {
                            const match = printings.find(
                              (p) => p.expectedPrintingId === g.expectedPrintingId,
                            );
                            if (!match) {
                              continue;
                            }
                            const pid = match.id;
                            linkPrintingSources.mutate({
                              printingId: pid,
                              candidatePrintingIds: g.candidates.map((s) => s.id),
                            });
                          }
                        }}
                      >
                        <ArrowRightIcon className="mr-1" />
                        Assign all {matchable.length} groups to existing
                      </Button>
                    </div>
                  );
                })()}

              {ambiguousGroups.length > 0 && (
                <div className="overflow-hidden rounded-md border border-dashed">
                  {ambiguousGroups.map((group) => (
                    <NewPrintingGroupCard
                      key={group.groupKey}
                      group={group}
                      existingPrintings={printings}
                      providerLabels={sourceLabels}
                      providerNames={sourceNames}
                      providerSubmitters={sourceSubmitters}
                      providerSettings={providerSettings}
                      setTotals={setTotals}
                      setReleaseYears={setReleaseYears}
                      isExpanded={!collapsedPrintings.has(group.groupKey)}
                      onToggle={() => togglePrintingFold(cardSlug, group.groupKey)}
                      onAccept={(printingFields, candidatePrintingIds) =>
                        void acceptGroup(card.id, printingFields, candidatePrintingIds)
                      }
                      onLink={(pid, candidatePrintingIds) => {
                        linkPrintingSources.mutate({ printingId: pid, candidatePrintingIds });
                      }}
                      onCopy={(id, pid) => {
                        copyPrintingSource.mutate({ id, printingId: pid });
                      }}
                      onDelete={(id) => {
                        deletePrintingSource.mutate(id);
                      }}
                      onIgnore={(externalId, finish) => {
                        ignorePrintingSource.mutate({
                          provider:
                            sourceLabels[
                              group.candidates.find((s) => s.externalId === externalId)
                                ?.candidateCardId ?? ""
                            ] ?? "",
                          externalId,
                          finish,
                        });
                      }}
                      isAccepting={acceptPrintingGroup.isPending}
                      isLinking={linkPrintingSources.isPending}
                      printingFields={printingSourceFields}
                      costKeywords={costKeywords}
                      invalidates={invalidateScope}
                      isAdmin={isAdmin}
                      landscape={landscape}
                    />
                  ))}
                </div>
              )}
            </section>
          )}

          {activeSection === "bans" && (
            <div className="space-y-8">
              <CardBansSection cardId={card.id} />
              <CardErrataSection cardId={card.id} errata={card.errata} />
            </div>
          )}

          {activeSection === "history" && (
            <CardHistorySection
              cardSlug={cardSlug}
              cardName={canonicalName}
              printingLabels={printingLabelsById}
              onOpen={(target) => {
                if (target.kind === "printing") {
                  revealPrinting(target.printingId);
                  return;
                }
                if (target.kind === "sources") {
                  void navigate({ to: "/admin/sources" });
                  return;
                }
                void goToSection(
                  target.kind === "submissions"
                    ? "attention"
                    : target.kind === "fields"
                      ? "printings"
                      : target.kind,
                );
              }}
            />
          )}
        </div>
      </div>
    </div>
  );
}
