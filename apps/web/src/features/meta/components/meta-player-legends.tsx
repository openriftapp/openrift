import { imageUrl } from "@openrift/shared/image-url";

import { Heading } from "@/components/heading";
import { SectionHeader } from "@/components/section-header";
import { Card } from "@/components/ui/card";
import { ImgWithFallback } from "@/components/ui/img-with-fallback";
import { MetaIdentity } from "@/features/meta/components/meta-identity";
import type { MetaPlayerLegendEntry } from "@/features/meta/lib/meta-player-page";
import { m } from "@/paraglide/messages.js";

function LegendTile({ entry }: { entry: MetaPlayerLegendEntry }) {
  const { legend } = entry;

  return (
    <Card size="sm" className="flex-row items-center gap-3 px-3">
      {legend.imageId !== null && (
        // Wrapped: an <img> as the card's own first child takes the primitive's
        // full-bleed treatment, which is for a cover image, not a portrait.
        <span className="shrink-0">
          <ImgWithFallback
            src={imageUrl(legend.imageId, "240w")}
            alt=""
            aria-hidden="true"
            loading="lazy"
            draggable={false}
            fallback={null}
            className="aspect-card w-11 rounded-md object-cover"
          />
        </span>
      )}
      <div className="flex min-w-0 flex-col gap-0.5">
        <MetaIdentity
          legend={legend}
          slug={legend.slug}
          archiveSlug={legend.archiveSlug}
          domains={legend.domains}
          layout="stacked"
          className="text-sm"
        />
        <p className="text-muted-foreground text-xs tabular-nums">
          {m.meta_count_finishes({ count: entry.finishes })}
          {entry.wins > 0 && (
            <>
              {" · "}
              <span className="text-border-accent font-medium">
                {m.meta_count_event_wins({ count: entry.wins })}
              </span>
            </>
          )}
        </p>
      </div>
    </Card>
  );
}

export function MetaPlayerLegends({
  entries,
  withoutLegend,
}: {
  entries: readonly MetaPlayerLegendEntry[];
  withoutLegend: number;
}) {
  if (entries.length === 0) {
    return null;
  }

  return (
    <section className="flex flex-col gap-3">
      <SectionHeader layout="inline">
        <Heading>{m.meta_player_legends_played()}</Heading>
        {withoutLegend > 0 && (
          <p className="text-muted-foreground text-xs">
            {m.meta_player_legends_without_legend({ count: withoutLegend })}
          </p>
        )}
      </SectionHeader>
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {entries.map((entry) => (
          <li key={entry.legend.cardId}>
            <LegendTile entry={entry} />
          </li>
        ))}
      </ul>
    </section>
  );
}
