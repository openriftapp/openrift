import { formatDay, formatMonth } from "@openrift/shared/format-date";

import { Heading } from "@/components/heading";
import type { InlineFact } from "@/components/inline-facts";
import { InlineFacts } from "@/components/inline-facts";
import { CountryFlag } from "@/components/ui/country-flag";
import { StatFigure } from "@/components/ui/stat-figure";
import { MetaHeroCard } from "@/features/meta/components/meta-hero";
import type { MetaPlayerCounts, MetaPlayerFacts } from "@/features/meta/lib/meta-player-page";
import { countryName } from "@/lib/country";
import { formatCount } from "@/lib/format";
import { heroStatRowClass } from "@/lib/hero-stat-row";
import { m } from "@/paraglide/messages.js";

function FactCounters({ counts }: { counts: MetaPlayerCounts }) {
  return (
    <div className={heroStatRowClass(counts.decklists > 0 ? 4 : 3)}>
      <StatFigure value={formatCount(counts.eventWins)} label={m.meta_player_hero_event_wins()} />
      <StatFigure value={formatCount(counts.topEights)} label={m.meta_player_hero_top_eights()} />
      <StatFigure value={formatCount(counts.finishes)} label={m.meta_legend_hero_finishes()} />
      {counts.decklists > 0 && (
        <StatFigure value={formatCount(counts.decklists)} label={m.meta_legend_hero_decklists()} />
      )}
    </div>
  );
}

function FactsLine({ facts }: { facts: MetaPlayerFacts }) {
  const parts: InlineFact[] = [];

  if (facts.country !== null) {
    parts.push({
      key: "country",
      node: (
        <span className="inline-flex items-center gap-1.5">
          <CountryFlag code={facts.country} showCode={false} size="sm" />
          {countryName(facts.country) ?? facts.country}
        </span>
      ),
    });
  }
  if (facts.firstDate !== null) {
    parts.push({
      key: "since",
      node: (
        <span>{m.meta_player_hero_on_record_since({ month: formatMonth(facts.firstDate) })}</span>
      ),
    });
  }
  if (facts.lastDate !== null) {
    parts.push({
      key: "last",
      node: <span>{m.meta_player_hero_last_seen({ day: formatDay(facts.lastDate) })}</span>,
    });
  }

  return <InlineFacts items={parts} className="text-muted-foreground text-sm" />;
}

/** The name stays plain text: this page is the one it would link to. */
export function MetaPlayerHero({
  name,
  facts,
  counts,
}: {
  name: string;
  facts: MetaPlayerFacts;
  counts: MetaPlayerCounts;
}) {
  const { topLegend } = facts;
  const champion = topLegend === null ? null : (topLegend.character ?? topLegend.epithet);

  return (
    <MetaHeroCard
      domains={topLegend?.domains ?? []}
      imageId={topLegend?.imageId ?? null}
      alt={champion ?? ""}
    >
      <div className="flex flex-col gap-1">
        {/* h2: the page's h1 is the player's name in the top bar. */}
        <Heading level={1} as="h2">
          {name}
        </Heading>
        <FactsLine facts={facts} />
      </div>

      <FactCounters counts={counts} />
    </MetaHeroCard>
  );
}
