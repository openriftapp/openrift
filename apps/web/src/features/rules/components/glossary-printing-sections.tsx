import { ParaglideMessage } from "@inlang/paraglide-js-react";
import { matchesTextQuery } from "@openrift/shared/search-fold";
import { Link } from "@tanstack/react-router";

import { TextLink } from "@/components/ui/text-link";
import { RarityIcon } from "@/features/cards/components/rarity-icon";
import {
  artVariantDescription,
  finishDescription,
  packSlots,
  printingDetails,
} from "@/features/rules/lib/glossary-content";
import { m } from "@/paraglide/messages.js";

import { GlossarySectionHeading, GlossaryTermList, GlossaryTermTile } from "./glossary-shared";

export function RaritiesSection({
  rarities,
  query,
}: {
  rarities: { slug: string; label: string; color?: string | null }[];
  query: string;
}) {
  const visible = rarities.filter((rarity) => matchesTextQuery(query, [rarity.label, rarity.slug]));
  if (visible.length === 0) {
    return null;
  }
  const withImage = new Set(["common", "uncommon", "rare", "epic", "showcase"]);
  return (
    <section>
      <GlossarySectionHeading id="rarities" title={m.glossary_section_rarities()} />
      <p className="text-muted-foreground mt-2">{m.glossary_rarities_intro()}</p>
      <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {visible.map((rarity) => {
          const slug = rarity.slug.toLowerCase();
          return (
            <GlossaryTermTile key={rarity.slug} className="flex-row items-center gap-3">
              {withImage.has(slug) && <RarityIcon rarity={rarity.slug} className="size-7" />}
              <span className="font-medium" style={rarity.color ? { color: rarity.color } : {}}>
                {rarity.label}
              </span>
            </GlossaryTermTile>
          );
        })}
      </ul>
    </section>
  );
}

export function BoosterPacksSection({ query }: { query: string }) {
  return (
    <GlossaryTermList
      id="booster-packs"
      title={m.glossary_section_booster_packs()}
      intro={
        <ParaglideMessage
          message={m.glossary_booster_intro}
          markup={{
            link: ({ children }) => (
              <TextLink render={<Link to="/pack-opener" />}>{children}</TextLink>
            ),
          }}
        />
      }
      terms={packSlots()
        .filter((slot) => matchesTextQuery(query, [slot.label, slot.description]))
        .map((slot) => ({ key: slot.key, term: slot.label, description: slot.description }))}
      after={<p className="text-muted-foreground mt-3">{m.glossary_booster_rates_note()}</p>}
    />
  );
}

export function ArtVariantsSection({
  artVariants,
  query,
}: {
  artVariants: { slug: string; label: string }[];
  query: string;
}) {
  return (
    <GlossaryTermList
      id="art-variants"
      title={m.glossary_section_art_variants()}
      intro={m.glossary_art_variants_intro()}
      terms={artVariants
        .filter((variant) =>
          matchesTextQuery(query, [
            variant.label,
            variant.slug,
            artVariantDescription(variant.slug.toLowerCase()),
          ]),
        )
        .map((variant) => ({
          key: variant.slug,
          term: variant.label,
          description: artVariantDescription(variant.slug.toLowerCase()) ?? "",
        }))}
    />
  );
}

export function FinishesSection({
  finishes,
  query,
}: {
  finishes: { slug: string; label: string }[];
  query: string;
}) {
  return (
    <GlossaryTermList
      id="finishes"
      title={m.glossary_section_finishes()}
      intro={m.glossary_finishes_intro()}
      terms={finishes
        .filter((finish) =>
          matchesTextQuery(query, [
            finish.label,
            finish.slug,
            finishDescription(finish.slug.toLowerCase()),
          ]),
        )
        .map((finish) => ({
          key: finish.slug,
          term: finish.label,
          description: finishDescription(finish.slug.toLowerCase()) ?? "",
        }))}
    />
  );
}

export function MarkersSection({
  markers,
  query,
}: {
  markers: { slug: string; label: string; description: string | null }[];
  query: string;
}) {
  return (
    <GlossaryTermList
      id="markers"
      title={m.glossary_section_markers()}
      intro={m.glossary_markers_intro()}
      terms={markers
        .filter((marker) =>
          matchesTextQuery(query, [marker.label, marker.slug, marker.description ?? undefined]),
        )
        .map((marker) => ({
          key: marker.slug,
          term: marker.label,
          description: marker.description ?? (
            <span className="italic">{m.glossary_marker_no_description()}</span>
          ),
        }))}
    />
  );
}

export function PrintingDetailsSection({ query }: { query: string }) {
  return (
    <GlossaryTermList
      id="artist-and-signature"
      title={m.glossary_section_artist_signature()}
      intro={m.glossary_printing_details_intro()}
      terms={printingDetails()
        .filter((item) => matchesTextQuery(query, [item.label, item.description]))
        .map((item) => ({ key: item.key, term: item.label, description: item.description }))}
    />
  );
}
