import { META_MAX_LIST_PAGE_SIZE } from "@openrift/shared/meta-query";
import type { MetaLegendFinish, MetaScopeQuery } from "@openrift/shared/types/api/meta";
import { keepPreviousData, useQueries, useQuery } from "@tanstack/react-query";
import { Link, getRouteApi } from "@tanstack/react-router";
import { useState } from "react";

import { MetaArchivedDecks } from "@/features/meta/components/meta-archived-decks";
import { MetaLegendFinishes } from "@/features/meta/components/meta-legend-finishes";
import { MetaLegendHero } from "@/features/meta/components/meta-legend-hero";
import { MetaScopedPage } from "@/features/meta/components/meta-scoped-page";
import { useMetaLegend } from "@/features/meta/hooks/use-meta";
import { useMetaEras } from "@/features/meta/hooks/use-meta-eras";
import { DECK_GRID_LIMIT } from "@/features/meta/lib/meta-deck-grid";
import { metaScopedCountries } from "@/features/meta/lib/meta-legend-page";
import { metaDecksQueryOptions, metaLegendQueryOptions } from "@/features/meta/lib/meta-queries";
import {
  isScopeRestricting,
  metaScopeQueryFromScope,
  scopeKey,
} from "@/features/meta/lib/meta-scope";
import { m } from "@/paraglide/messages.js";

const routeApi = getRouteApi("/_app/meta_/legends_/$slug");

/** Each page is its own query under the same scope, so walking back up the list hits cache. */
function LegendRecord({
  slug,
  query,
  best,
  first,
  total,
  narrowed,
}: {
  slug: string;
  query: MetaScopeQuery;
  best: readonly MetaLegendFinish[];
  first: readonly MetaLegendFinish[];
  total: number;
  narrowed: boolean;
}) {
  const [pages, setPages] = useState(1);
  const rest = useQueries({
    queries: Array.from({ length: pages - 1 }, (_, index) =>
      metaLegendQueryOptions(slug, { ...query, page: index + 2 }),
    ),
  });

  return (
    <MetaLegendFinishes
      best={best}
      finishes={[...first, ...rest.flatMap((result) => result.data?.finishes ?? [])]}
      total={total}
      loadingMore={rest.some((result) => result.isPending)}
      onShowMore={() => setPages(pages + 1)}
      narrowed={narrowed}
    />
  );
}

function LegendDecks({
  legendCardId,
  query,
  total,
}: {
  legendCardId: string;
  query: MetaScopeQuery;
  total: number;
}) {
  const [showAll, setShowAll] = useState(false);
  const { data } = useQuery({
    ...metaDecksQueryOptions({
      ...query,
      legend: legendCardId,
      limit: showAll ? META_MAX_LIST_PAGE_SIZE : DECK_GRID_LIMIT,
    }),
    placeholderData: keepPreviousData,
  });

  return (
    <MetaArchivedDecks
      decks={data?.decks ?? []}
      total={total}
      subject="legend"
      onShowAll={() => setShowAll(true)}
    />
  );
}

export function MetaLegendPage() {
  const { slug } = routeApi.useParams();
  const search = routeApi.useSearch();
  const navigate = routeApi.useNavigate();
  const eras = useMetaEras();
  const query = metaScopeQueryFromScope(search, eras);
  const { data } = useMetaLegend(slug, query);

  const narrowed = isScopeRestricting(search, eras);
  const champion = data.legend.character ?? data.legend.epithet;
  // Each section prefixes this: two siblings sharing one key leave the first one's DOM behind.
  const sectionKey = scopeKey(search);

  return (
    <MetaScopedPage
      segments={[
        { label: m.meta_breadcrumb_archive(), link: <Link to="/meta" /> },
        { label: m.meta_legends_title(), link: <Link to="/meta/legends" /> },
      ]}
      title={champion}
      writeSearch={(update) => void navigate({ search: update, replace: true })}
      scopeBar={{
        scope: search,
        eras,
        countries: metaScopedCountries([...data.best, ...data.finishes], search),
      }}
      hero={<MetaLegendHero legend={data.legend} counts={data.counts} />}
    >
      <LegendRecord
        key={`finishes:${sectionKey}`}
        slug={slug}
        query={query}
        best={data.best}
        first={data.finishes}
        total={data.total}
        narrowed={narrowed}
      />

      {(data.counts.decklists > 0 || narrowed) && (
        <LegendDecks
          key={`decks:${sectionKey}`}
          legendCardId={data.legend.cardId}
          query={query}
          total={data.counts.decklists}
        />
      )}
    </MetaScopedPage>
  );
}
