import type { MetaLegendDetailResponse } from "@openrift/shared/types/api/meta";
import { Link } from "@tanstack/react-router";

import { Heading } from "@/components/heading";
import { StatFigure } from "@/components/ui/stat-figure";
import { TextLink } from "@/components/ui/text-link";
import { DomainIcon } from "@/features/cards/components/domain-icon";
import { MetaHeroCard } from "@/features/meta/components/meta-hero";
import { formatCount } from "@/lib/format";
import { heroStatRowClass } from "@/lib/hero-stat-row";
import { m } from "@/paraglide/messages.js";

type MetaLegendCounts = MetaLegendDetailResponse["counts"];

function FactCounters({ counts }: { counts: MetaLegendCounts }) {
  return (
    <div className={heroStatRowClass(counts.decklists > 0 ? 3 : 2)}>
      <StatFigure value={formatCount(counts.wins)} label={m.meta_legend_hero_event_wins()} />
      <StatFigure value={formatCount(counts.finishes)} label={m.meta_legend_hero_finishes()} />
      {counts.decklists > 0 && (
        <StatFigure value={formatCount(counts.decklists)} label={m.meta_legend_hero_decklists()} />
      )}
    </div>
  );
}

export function MetaLegendHero({
  legend,
  counts,
}: {
  legend: MetaLegendDetailResponse["legend"];
  counts: MetaLegendCounts;
}) {
  const champion = legend.character ?? legend.epithet;
  const title = legend.character === null ? null : legend.epithet;

  return (
    <MetaHeroCard domains={legend.domains} imageId={legend.imageId} alt={champion}>
      <div className="flex flex-col gap-1">
        <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1">
          {/* h2: the page's h1 is the champion in the top bar. */}
          <Heading level={1} as="h2">
            <TextLink
              variant="inherit"
              render={
                <Link to="/cards/$cardSlug/{-$printingSlug}" params={{ cardSlug: legend.slug }} />
              }
            >
              {champion}
            </TextLink>
          </Heading>
          {legend.domains.length > 0 && (
            <span className="flex shrink-0 items-center gap-1">
              {legend.domains.map((domain) => (
                <DomainIcon key={domain} domain={domain} className="size-5" />
              ))}
            </span>
          )}
        </div>
        {title !== null && (
          <p className="text-muted-foreground text-sm">{m.meta_legend_hero_subtitle({ title })}</p>
        )}
      </div>

      <FactCounters counts={counts} />

      <p className="text-muted-foreground text-xs">
        {m.meta_legend_hero_description({ champion })}
      </p>
    </MetaHeroCard>
  );
}
