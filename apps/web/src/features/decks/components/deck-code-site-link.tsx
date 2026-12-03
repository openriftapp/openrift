import type { ReactNode } from "react";

import { ExternalAnchor } from "@/components/ui/external-anchor";
import { TextLink } from "@/components/ui/text-link";

const DECK_CODE_SITE_URL = "https://piltoverarchive.com";

export function DeckCodeSiteLink({ children }: { children: ReactNode }) {
  return (
    <TextLink variant="muted" render={<ExternalAnchor href={DECK_CODE_SITE_URL} />}>
      {children}
    </TextLink>
  );
}
