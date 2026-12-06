import { CameraIcon } from "lucide-react";
import type { ReactNode } from "react";

import { CardFanOutline } from "@/components/card-fan";
import { PageHero } from "@/components/layout/page-hero";
import { m } from "@/paraglide/messages.js";

export function ContributeHero({ title, lead }: { title: string; lead: ReactNode }) {
  return (
    <PageHero
      eyebrow={m.contribute_hero_eyebrow()}
      title={title}
      lead={lead}
      aside={<HeroCardFan />}
      compactTitle
    />
  );
}

function HeroCardFan() {
  return (
    <div className="relative hidden h-56 w-72 shrink-0 md:block" aria-hidden="true">
      <CardFanOutline
        size="lg"
        anchor="flush"
        icon={CameraIcon}
        caption={m.contribute_hero_photo_placeholder()}
      />
    </div>
  );
}
