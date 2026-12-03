import type { ReactElement } from "react";

import { TextLink } from "@/components/ui/text-link";
import { CardThumb } from "@/features/catalog-workspace/components/record/record-thumb";

export function WorkspaceCardCell({
  cardSlug,
  name,
  link,
}: {
  cardSlug: string | null;
  name: string;
  link: ReactElement | null;
}) {
  return (
    <span className="flex items-center gap-2">
      <CardThumb cardSlug={cardSlug} />
      {link === null ? (
        <span className="font-medium">{name}</span>
      ) : (
        <TextLink
          variant="inherit"
          className="font-medium after:absolute after:inset-0"
          render={link}
        >
          {name}
        </TextLink>
      )}
    </span>
  );
}
