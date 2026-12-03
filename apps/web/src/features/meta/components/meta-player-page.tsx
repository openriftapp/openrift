import { META_MAX_LIST_PAGE_SIZE } from "@openrift/shared/meta-query";
import { Link, getRouteApi } from "@tanstack/react-router";

import { MetaArchivedDecks } from "@/features/meta/components/meta-archived-decks";
import { MetaPlayerFinishes } from "@/features/meta/components/meta-player-finishes";
import { MetaPlayerHero } from "@/features/meta/components/meta-player-hero";
import { MetaPlayerLegends } from "@/features/meta/components/meta-player-legends";
import { MetaScopedPage } from "@/features/meta/components/meta-scoped-page";
import { useMetaDecks, useMetaPlayer } from "@/features/meta/hooks/use-meta";
import { useMetaEras } from "@/features/meta/hooks/use-meta-eras";
import {
  filterPlayerFinishes,
  metaPlayerCounts,
  metaPlayerCountries,
  metaPlayerDecks,
  metaPlayerFacts,
  metaPlayerLegendDomains,
  metaPlayerLegends,
} from "@/features/meta/lib/meta-player-page";
import {
  ERA_ALL,
  isScopeRestricting,
  metaScopeQueryFromScope,
  scopeKey,
  scopeWithDefaultEra,
} from "@/features/meta/lib/meta-scope";
import { m } from "@/paraglide/messages.js";

const routeApi = getRouteApi("/_app/meta_/players_/$key");

export function MetaPlayerPage() {
  const { key } = routeApi.useParams();
  const navigate = routeApi.useNavigate();
  const scope = scopeWithDefaultEra(routeApi.useSearch(), ERA_ALL);
  const { data } = useMetaPlayer(key);
  const eras = useMetaEras();
  const { data: deckData } = useMetaDecks({
    ...metaScopeQueryFromScope(scope, eras),
    player: key,
    limit: META_MAX_LIST_PAGE_SIZE,
  });

  const finishes = filterPlayerFinishes(data.finishes, { scope, eras });
  const counts = metaPlayerCounts(finishes);
  const facts = metaPlayerFacts(finishes);
  const legends = metaPlayerLegends(finishes);
  const hasDecklists = data.finishes.some((finish) => finish.shareToken !== null);
  const decks = metaPlayerDecks(deckData.decks, data.finishes);
  // Prefixed per section: two siblings sharing one key leave the first one's
  // DOM behind on the swap.
  const sectionKey = scopeKey(scope);

  return (
    <MetaScopedPage
      segments={[{ label: m.meta_breadcrumb_archive(), link: <Link to="/meta" /> }]}
      title={data.name}
      writeSearch={(update) => void navigate({ search: update, replace: true })}
      scopeBar={{
        scope,
        eras,
        defaultEra: ERA_ALL,
        countries: metaPlayerCountries(data.finishes),
      }}
      hero={<MetaPlayerHero name={data.name} facts={facts} counts={counts} />}
    >
      <MetaPlayerLegends
        key={`legends:${sectionKey}`}
        entries={legends.entries}
        withoutLegend={legends.withoutLegend}
      />

      <MetaPlayerFinishes
        key={`finishes:${sectionKey}`}
        finishes={finishes}
        playerName={data.name}
        narrowed={isScopeRestricting(scope, eras)}
      />

      {hasDecklists && (
        <MetaArchivedDecks
          key={`decks:${sectionKey}`}
          decks={decks}
          total={decks.length}
          subject="player"
          legendDomains={metaPlayerLegendDomains(data.finishes)}
        />
      )}
    </MetaScopedPage>
  );
}
