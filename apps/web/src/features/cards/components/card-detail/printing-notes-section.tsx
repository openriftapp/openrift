import type { Printing } from "@openrift/shared/types/catalog";

import { SectionHeading } from "@/components/ui/section-heading";
import { BulletItem, BulletList } from "@/features/cards/components/bullet-list";
import { PrintingCitationList } from "@/features/cards/components/card-detail/printing-citations";
import { MarkerBadges } from "@/features/cards/components/marker-badges";
import { ChannelLink } from "@/features/cards/components/printing-channel-cell";
import { m } from "@/paraglide/messages.js";

export function PrintingNotesSection({ printing }: { printing: Printing }) {
  const hasMarkers = printing.markers.length > 0;
  const hasChannels = printing.distributionChannels.length > 0;
  const hasComment = Boolean(printing.comment);
  const citations = printing.citations ?? [];
  if (!hasMarkers && !hasChannels && !hasComment && citations.length === 0) {
    return null;
  }

  return (
    <div className="space-y-3">
      {(hasMarkers || hasChannels) && (
        <section className="space-y-2 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
            <SectionHeading as="h3">{m.card_detail_notes_promo()}</SectionHeading>
            {hasMarkers && <MarkerBadges markers={printing.markers} className="justify-end" />}
          </div>

          {hasChannels && (
            <BulletList>
              {printing.distributionChannels.map((link, index) => (
                <BulletItem key={`${link.channel.id}-${index}`}>
                  <ChannelLink link={link} language={printing.language} />
                </BulletItem>
              ))}
            </BulletList>
          )}
        </section>
      )}

      {citations.length > 0 && (
        <section className="space-y-2 text-sm">
          <SectionHeading as="h3">{m.card_detail_notes_confirmed_by()}</SectionHeading>
          <PrintingCitationList citations={citations} />
        </section>
      )}

      {hasComment && printing.comment && (
        <section className="space-y-2 text-sm">
          <SectionHeading as="h3">{m.card_detail_notes_note()}</SectionHeading>
          <p className="text-muted-foreground italic">{printing.comment}</p>
        </section>
      )}
    </div>
  );
}
