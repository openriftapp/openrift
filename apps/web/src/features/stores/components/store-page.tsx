import { enumLabel } from "@openrift/shared/enum-label";
import { bareHostname } from "@openrift/shared/link-hosts";
import type {
  StorePastEventsResponse,
  StoreResponse,
  StoreUpcomingEvent,
} from "@openrift/shared/types/api/store";
import { useInfiniteQuery, useSuspenseQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { GlobeIcon, MapPinIcon } from "lucide-react";
import { useState } from "react";

import { PageHero } from "@/components/layout/page-hero";
import { ShowMoreButton } from "@/components/show-more-button";
import { DateLeaf } from "@/components/ui/date-leaf";
import { Empty, EmptyDescription } from "@/components/ui/empty";
import { ExternalAnchor } from "@/components/ui/external-anchor";
import { MetaItem } from "@/components/ui/meta-item";
import { RowList, RowListItem, RowListLink } from "@/components/ui/row-list";
import { SectionHeading } from "@/components/ui/section-heading";
import { TextLink } from "@/components/ui/text-link";
import { StoreCalendarButton } from "@/features/stores/components/store-calendar-dialog";
import { mapSearchUrl, startDay, upcomingEventFacts } from "@/features/stores/lib/store-format";
import {
  storePastEventsQueryOptions,
  storeQueryOptions,
} from "@/features/stores/lib/store-queries";
import { useDeckFormatList } from "@/hooks/use-enums";
import { cn, PAGE_WIDTH } from "@/lib/utils";
import { m } from "@/paraglide/messages.js";

const UPCOMING_PREVIEW = 6;

export function StorePage({ slug }: { slug: string }) {
  const { data } = useSuspenseQuery(storeQueryOptions(slug));
  const { store, upcoming, past } = data;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PageHero title={store.name} compactTitle>
        <StoreContact store={store} />
      </PageHero>
      <div className={cn(PAGE_WIDTH.capped, "px-safe flex flex-col gap-8 pt-3 pb-10")}>
        <UpcomingEvents store={store} events={upcoming} />
        {past.total > 0 && <PastEvents slug={slug} firstPage={past} />}
      </div>
    </div>
  );
}

function StoreContact({ store }: { store: StoreResponse }) {
  return (
    <div className="flex flex-col gap-1.5">
      {store.address === null ? (
        store.city !== null && <MetaItem icon={MapPinIcon}>{store.city}</MetaItem>
      ) : (
        <MetaItem icon={MapPinIcon}>
          <TextLink
            className="whitespace-pre-line"
            render={<ExternalAnchor href={mapSearchUrl(store.name, store.address)} />}
          >
            {store.address}
          </TextLink>
        </MetaItem>
      )}
      {store.website !== null && (
        <MetaItem icon={GlobeIcon}>
          <TextLink
            className="break-all"
            render={<ExternalAnchor href={store.website} rel="noreferrer nofollow" />}
          >
            {bareHostname(new URL(store.website).hostname)}
          </TextLink>
        </MetaItem>
      )}
    </div>
  );
}

function UpcomingEvents({
  store,
  events,
}: {
  store: StoreResponse;
  events: readonly StoreUpcomingEvent[];
}) {
  const [expanded, setExpanded] = useState(false);
  const shown = expanded ? events : events.slice(0, UPCOMING_PREVIEW);

  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <SectionHeading count={events.length > 0 ? events.length : undefined}>
          {m.stores_upcoming_heading()}
        </SectionHeading>
        <StoreCalendarButton slug={store.slug} name={store.name} />
      </div>
      {events.length === 0 ? (
        <Empty>
          <EmptyDescription>{m.stores_nothing_upcoming()}</EmptyDescription>
        </Empty>
      ) : (
        <RowList>
          {shown.map((event) => (
            <RowListItem key={event.url}>
              <RowListLink render={<ExternalAnchor href={event.url} />}>
                <DateLeaf at={startDay(event.startsAtLocal)} clock="utc" size="sm" />
                <span className="flex min-w-0 flex-col gap-0.5">
                  <span className="font-medium">{event.name}</span>
                  <span className="text-muted-foreground text-sm">
                    {upcomingEventFacts(event).join(" · ")}
                  </span>
                </span>
              </RowListLink>
            </RowListItem>
          ))}
        </RowList>
      )}
      {events.length > UPCOMING_PREVIEW && (
        <ShowMoreButton
          className="mt-0"
          count={events.length}
          expanded={expanded}
          onClick={() => setExpanded((value) => !value)}
        />
      )}
    </section>
  );
}

function PastEvents({ slug, firstPage }: { slug: string; firstPage: StorePastEventsResponse }) {
  const { labels } = useDeckFormatList();
  const { data, hasNextPage, isFetchingNextPage, fetchNextPage } = useInfiniteQuery(
    storePastEventsQueryOptions(slug, firstPage),
  );

  return (
    <section className="flex flex-col gap-3">
      <SectionHeading count={firstPage.total}>{m.stores_past_heading()}</SectionHeading>
      <RowList>
        {data.pages
          .flatMap((page) => page.items)
          .map((event) => (
            <RowListItem key={event.slug}>
              <RowListLink render={<Link to="/meta/$slug" params={{ slug: event.slug }} />}>
                <DateLeaf at={event.eventDate} clock="utc" size="sm" showYear />
                <span className="flex min-w-0 flex-col gap-0.5">
                  <span className="font-medium">{event.name}</span>
                  <span className="text-muted-foreground text-sm">
                    {[
                      enumLabel(labels, event.format),
                      ...(event.playerCount === null
                        ? []
                        : [m.meta_count_players({ count: event.playerCount })]),
                    ].join(" · ")}
                  </span>
                </span>
              </RowListLink>
            </RowListItem>
          ))}
      </RowList>
      {hasNextPage && (
        <ShowMoreButton
          className="mt-0"
          pending={isFetchingNextPage}
          onClick={() => void fetchNextPage()}
        >
          {m.stores_show_more()}
        </ShowMoreButton>
      )}
    </section>
  );
}
