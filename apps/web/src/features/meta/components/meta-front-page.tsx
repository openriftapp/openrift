import { formatShortDayYear } from "@openrift/shared/format-date";
import type { MetaEventSummary } from "@openrift/shared/types/api/meta";
import type { MetaEventTier } from "@openrift/shared/types/enums";
import { Link, getRouteApi } from "@tanstack/react-router";
import {
  ChevronDownIcon,
  ChevronRightIcon,
  LayersIcon,
  SwordsIcon,
  TrophyIcon,
} from "lucide-react";
import type { ReactNode } from "react";
import { useState } from "react";

import { EmptyState } from "@/components/empty-state";
import { Heading } from "@/components/heading";
import { PageHero } from "@/components/layout/page-hero";
import { SectionHeader } from "@/components/section-header";
import { buttonVariants } from "@/components/ui/button";
import { CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { CardLink } from "@/components/ui/card-link";
import { DateLeaf } from "@/components/ui/date-leaf";
import { RowList, RowListLink } from "@/components/ui/row-list";
import { TextLink } from "@/components/ui/text-link";
import { useIsAdmin } from "@/features/admin/hooks/use-admin";
import { MetaArchiveActivity } from "@/features/meta/components/meta-archive-activity";
import { MetaArchiveCounts } from "@/features/meta/components/meta-archive-counts";
import { MetaArchiveSearch } from "@/features/meta/components/meta-archive-search";
import { MetaContributeBand } from "@/features/meta/components/meta-contribute-band";
import { MetaDecklistsToggle } from "@/features/meta/components/meta-decklists-toggle";
import { MetaEventRow } from "@/features/meta/components/meta-event-row";
import { MetaFrontEventBlock } from "@/features/meta/components/meta-front-event-block";
import { MetaScopeBar } from "@/features/meta/components/meta-scope-bar";
import { MetaScopeEmpty } from "@/features/meta/components/meta-scope-empty";
import { MetaUpcomingRow } from "@/features/meta/components/meta-upcoming-row";
import {
  useMetaActivity,
  useMetaCounts,
  useMetaEventDayCounts,
  useMetaEventFacets,
  useMetaEventPage,
} from "@/features/meta/hooks/use-meta";
import { useMetaEras } from "@/features/meta/hooks/use-meta-eras";
import { useMetaSubmissions } from "@/features/meta/hooks/use-meta-submissions";
import {
  facetCountsFrom,
  facetPresenceFrom,
  metaEventCountries,
} from "@/features/meta/lib/meta-events-index";
import {
  metaFrontPhoneFacts,
  metaFrontSectionQuery,
  metaFrontSectionShown,
  metaFrontUpcomingQuery,
} from "@/features/meta/lib/meta-front-page";
import type { MetaScope } from "@/features/meta/lib/meta-scope";
import {
  eraCounts,
  metaEventFilterQuery,
  metaScopeQueryFromScope,
  CLEARED_SCOPE,
  isScopeCustomized,
  nextScopeSearch,
} from "@/features/meta/lib/meta-scope";
import { useUserId } from "@/hooks/use-session";
import { DATE_WORDS } from "@/lib/date-words";
import { cn, PAGE_WIDTH } from "@/lib/utils";
import { m } from "@/paraglide/messages.js";

const routeApi = getRouteApi("/_app/meta");

function archiveIndexes() {
  return [
    {
      to: "/meta/decks",
      icon: LayersIcon,
      title: m.meta_front_tile_decklists_title(),
      description: m.meta_front_tile_decklists_description(),
    },
    {
      to: "/meta/legends",
      icon: SwordsIcon,
      title: m.meta_front_tile_legends_title(),
      description: m.meta_front_tile_legends_description(),
    },
  ] as const;
}

/** Hidden for a signed-in visitor who has never contributed, so the link is never to an empty page. */
function ContributionsLink() {
  const { data } = useMetaSubmissions();
  const hasSubmissions = data?.pages.some((page) => page.items.length > 0) === true;
  if (!hasSubmissions) {
    return null;
  }
  return (
    <Link
      to="/meta/submissions"
      className={buttonVariants({ variant: "outline", className: "mt-2" })}
    >
      {m.meta_submissions_title()}
    </Link>
  );
}

function ArchiveIndexTiles() {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {archiveIndexes().map((index) => (
        <CardLink key={index.to} render={<Link to={index.to} />} size="sm">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <index.icon className="text-muted-foreground size-4" />
              {index.title}
              <ChevronRightIcon aria-hidden className="text-muted-foreground ml-auto size-4" />
            </CardTitle>
            <CardDescription>{index.description}</CardDescription>
          </CardHeader>
        </CardLink>
      ))}
    </div>
  );
}

function MetaEmptyState() {
  const { data: isAdmin } = useIsAdmin();
  return (
    <EmptyState
      className="py-12"
      icon={TrophyIcon}
      title={m.meta_front_empty_title()}
      description={m.meta_front_empty_description()}
    >
      {isAdmin === true && (
        <Link to="/admin/meta" className={buttonVariants()}>
          {m.meta_front_add_event()}
        </Link>
      )}
    </EmptyState>
  );
}

function Section({
  id,
  title,
  action,
  accent,
  children,
}: {
  id?: string;
  title: string;
  action?: ReactNode;
  accent?: string;
  children: ReactNode;
}) {
  return (
    <section id={id} className="flex scroll-mt-[calc(var(--header-height)+0.75rem)] flex-col gap-3">
      <SectionHeader layout="inline">
        {accent !== undefined && (
          <span aria-hidden="true" className={cn("h-4 w-1 self-center rounded-full", accent)} />
        )}
        <Heading>{title}</Heading>
        {action}
      </SectionHeader>
      {children}
    </section>
  );
}

type MetaFrontSearch = MetaScope & { q?: string; decks?: boolean };

/** `decks` is this page's own param; the event index narrows by `holds` instead. */
function eventIndexScope(search: MetaFrontSearch): MetaScope & { q?: string } {
  const { decks: _decks, ...scope } = search;
  return scope;
}

function SectionIndexLink({
  search,
  tier,
  children,
}: {
  search: MetaFrontSearch;
  tier?: MetaEventTier;
  children: string;
}) {
  return (
    <TextLink
      className="text-sm font-medium"
      render={
        <Link
          to="/meta/events"
          search={{
            ...eventIndexScope(search),
            ...(tier === undefined ? {} : { tiers: [tier], tiersEx: undefined }),
            holds: search.decks === true ? "decks" : undefined,
          }}
        />
      }
    >
      {children}
    </TextLink>
  );
}

function ResultlessNote({ count, search }: { count: number; search: MetaFrontSearch }) {
  if (count === 0) {
    return null;
  }
  return (
    <p className="text-muted-foreground">
      {m.meta_front_resultless({ count })}{" "}
      <TextLink
        render={
          <Link to="/meta/events" search={{ ...eventIndexScope(search), holds: "resultless" }} />
        }
      >
        {m.meta_front_resultless_link({ count })}
      </TextLink>
    </p>
  );
}

function UpcomingTeaser({ next, count }: { next: MetaEventSummary; count: number }) {
  return (
    <div className="lg:hidden">
      <RowListLink
        render={<Link from="/meta" search={(prev) => prev} hash="coming-up" hashScrollIntoView />}
        className="py-1.5"
      >
        <DateLeaf at={next.eventDate} clock="utc" size="sm" />
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate">
            <span className="font-semibold">{m.meta_front_next_up()}</span>
            <span className="text-muted-foreground"> · </span>
            {next.name}
          </span>
          <span className="text-muted-foreground text-xs">{m.meta_front_upcoming({ count })}</span>
        </span>
        <ChevronDownIcon aria-hidden className="text-muted-foreground size-4 shrink-0" />
      </RowListLink>
    </div>
  );
}

/** Nothing here rates a deck, a card, or a legend against another. */
export function MetaFrontPage() {
  const search = routeApi.useSearch();
  const navigate = routeApi.useNavigate();
  const userId = useUserId();
  const eras = useMetaEras();
  const filters = metaEventFilterQuery(
    { ...search, holds: search.decks === true ? "decks" : undefined },
    eras,
  );
  const { data: facets } = useMetaEventFacets(filters);
  const { data: premier } = useMetaEventPage(metaFrontSectionQuery(filters, "premier"));
  const { data: competitive } = useMetaEventPage(metaFrontSectionQuery(filters, "competitive"));
  const { data: local } = useMetaEventPage(metaFrontSectionQuery(filters, "local"));
  const { data: upcoming } = useMetaEventPage(metaFrontUpcomingQuery(filters));
  const { data: counts } = useMetaCounts();
  const { data: activityData } = useMetaActivity();

  const [eraPickerOpen, setEraPickerOpen] = useState(false);
  const setScope = (patch: Partial<MetaScope>) => {
    void navigate({ search: (prev) => nextScopeSearch(prev, patch) });
  };
  const clearScope = () => {
    void navigate({
      search: (prev) => nextScopeSearch({ ...prev, q: undefined, decks: undefined }, CLEARED_SCOPE),
    });
  };
  const setDecksOnly = (next: boolean) => {
    void navigate({ search: (prev) => nextScopeSearch({ ...prev, decks: next }, {}) });
  };
  const setQuery = (next: string) => {
    void navigate({ search: (prev) => nextScopeSearch({ ...prev, q: next }, {}) });
  };

  const facetCounts = facetCountsFrom(facets);
  const { from: _from, to: _to, ...facetQuery } = metaScopeQueryFromScope(search, eras);
  const { data: dayCounts } = useMetaEventDayCounts({
    ...facetQuery,
    q: search.q,
    holds: search.decks === true ? "decks" : undefined,
  });
  const shown = {
    premier: premier.events.length > 0 && metaFrontSectionShown(filters, "premier"),
    competitive: competitive.events.length > 0 && metaFrontSectionShown(filters, "competitive"),
    local: local.events.length > 0 && metaFrontSectionShown(filters, "local"),
  };
  const hasResults = shown.premier || shown.competitive || shown.local;
  const frontFiltered = (search.q ?? "").trim() !== "" || search.decks === true;
  const showActivity =
    !isScopeCustomized(search) && search.decks !== true && (search.q ?? "").trim() === "";
  const hasRail = upcoming.events.length > 0 || (showActivity && activityData.items.length > 0);
  const nextUpcoming = upcoming.events.at(0);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PageHero
        eyebrow={m.meta_front_eyebrow()}
        title={m.meta_front_title()}
        lead={
          counts.latestResultDate
            ? m.meta_front_lead({ date: formatShortDayYear(counts.latestResultDate, DATE_WORDS) })
            : undefined
        }
        compactOnPhone
        phoneFacts={metaFrontPhoneFacts(counts.latestResultDate, facets.totals)}
      >
        {userId !== null && <ContributionsLink />}
      </PageHero>

      <div className={cn(PAGE_WIDTH.capped, "px-safe flex flex-col gap-8 pt-3 pb-10")}>
        {counts.totalEvents === 0 ? (
          <MetaEmptyState />
        ) : (
          <>
            <div className="flex flex-col gap-5">
              <MetaScopeBar
                search={<MetaArchiveSearch value={search.q ?? ""} onCommit={setQuery} />}
                scope={search}
                setScope={setScope}
                eraPickerOpen={eraPickerOpen}
                onEraPickerOpenChange={setEraPickerOpen}
                clearScope={clearScope}
                eras={eras}
                countries={metaEventCountries(
                  facets.countries.map((entry) => entry.value),
                  search,
                )}
                facetCounts={facetCounts}
                present={facetPresenceFrom(facets)}
                eraCounts={
                  dayCounts === undefined ? undefined : eraCounts(dayCounts.days, eras, search)
                }
                showTier={false}
                extras={
                  <MetaDecklistsToggle
                    pressed={search.decks === true}
                    count={facets.holdings.decks}
                    onPressedChange={setDecksOnly}
                  />
                }
                extrasActive={search.decks === true}
                activeChips={
                  search.decks === true
                    ? [
                        {
                          key: "decks",
                          label: m.meta_events_holdings_decks(),
                          onRemove: () => setDecksOnly(false),
                        },
                      ]
                    : []
                }
              />
              <MetaArchiveCounts
                eventCount={facets.totals.events}
                playerResultCount={facets.totals.playerRows}
                deckCount={facets.totals.decks}
                className="max-md:hidden"
              />
              <ArchiveIndexTiles />
            </div>

            {facets.totals.events === 0 ? (
              <>
                <MetaScopeEmpty
                  scope={search}
                  eras={eras}
                  setScope={setScope}
                  onPickEra={() => setEraPickerOpen(true)}
                  fallback={m.meta_front_no_match()}
                  filtered={frontFiltered}
                />
                <MetaContributeBand />
              </>
            ) : (
              <>
                {nextUpcoming && (
                  <UpcomingTeaser next={nextUpcoming} count={facets.holdings.upcoming} />
                )}

                <div
                  className={cn(
                    "flex flex-col gap-8",
                    hasRail &&
                      "lg:grid lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start lg:gap-x-8",
                  )}
                >
                  <div className="flex min-w-0 flex-col gap-8">
                    {hasResults ? (
                      <>
                        {shown.premier && (
                          <Section
                            title={m.meta_event_tier_premier()}
                            accent="bg-border-accent"
                            action={
                              <SectionIndexLink search={search} tier="premier">
                                {m.meta_front_browse_all({ count: premier.total })}
                              </SectionIndexLink>
                            }
                          >
                            <RowList>
                              {premier.events.map((event) => (
                                <li key={event.id}>
                                  <MetaFrontEventBlock event={event} />
                                </li>
                              ))}
                            </RowList>
                          </Section>
                        )}

                        {shown.competitive && (
                          <Section
                            title={m.meta_event_tier_competitive()}
                            accent="bg-primary"
                            action={
                              <SectionIndexLink search={search} tier="competitive">
                                {m.meta_front_browse_all({ count: competitive.total })}
                              </SectionIndexLink>
                            }
                          >
                            <RowList>
                              {competitive.events.map((event) => (
                                <li key={event.id}>
                                  <MetaFrontEventBlock event={event} />
                                </li>
                              ))}
                            </RowList>
                          </Section>
                        )}

                        {shown.local && (
                          <Section
                            title={m.meta_event_tier_local()}
                            accent="bg-muted-foreground/40"
                            action={
                              <SectionIndexLink search={search}>
                                {m.meta_front_browse_all_events({
                                  count:
                                    search.decks === true
                                      ? facets.holdings.decks
                                      : facets.holdings.standings,
                                })}
                              </SectionIndexLink>
                            }
                          >
                            <RowList>
                              {local.events.map((event) => (
                                <li key={event.id}>
                                  <MetaEventRow event={event} />
                                </li>
                              ))}
                            </RowList>
                          </Section>
                        )}
                      </>
                    ) : (
                      <MetaScopeEmpty
                        scope={search}
                        eras={eras}
                        setScope={setScope}
                        onPickEra={() => setEraPickerOpen(true)}
                        fallback={m.meta_front_scope_empty()}
                        filtered={frontFiltered}
                      />
                    )}
                    <ResultlessNote count={facets.holdings.resultless} search={search} />
                  </div>

                  {hasRail && (
                    <aside className="flex flex-col gap-8 lg:sticky lg:top-[calc(var(--header-height)+0.75rem)] lg:col-start-2 lg:row-span-2 lg:row-start-1">
                      {upcoming.events.length > 0 && (
                        <Section
                          id="coming-up"
                          title={m.meta_front_coming_up()}
                          action={
                            <TextLink
                              className="text-sm font-medium"
                              render={
                                <Link
                                  to="/meta/events"
                                  search={{
                                    ...eventIndexScope(search),
                                    holds: "upcoming",
                                    by: "date",
                                    dir: "asc",
                                  }}
                                />
                              }
                            >
                              {m.meta_front_all_n({ count: facets.holdings.upcoming })}
                            </TextLink>
                          }
                        >
                          <RowList>
                            {upcoming.events.map((event) => (
                              <li key={event.id}>
                                <MetaUpcomingRow event={event} />
                              </li>
                            ))}
                          </RowList>
                        </Section>
                      )}

                      {showActivity && activityData.items.length > 0 && (
                        <Section title={m.meta_front_fresh()}>
                          <MetaArchiveActivity items={activityData.items} />
                        </Section>
                      )}
                    </aside>
                  )}

                  <div className="lg:col-start-1">
                    <MetaContributeBand />
                  </div>
                </div>
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}
