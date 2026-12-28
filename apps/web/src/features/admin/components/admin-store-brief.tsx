import type { AdminStoreBrief, StoreSource } from "@openrift/shared/types/api/admin-store";
import { Link } from "@tanstack/react-router";

import { Badge } from "@/components/ui/badge";
import { TextLink } from "@/components/ui/text-link";
import { countryLabel } from "@/lib/country";

export const STORE_SOURCE_LABELS: Record<StoreSource, string> = {
  playriftbound: "PlayRiftbound",
  uvsgames: "UVS Games",
  playloltcg: "PlayLoLTCG",
};

export function AdminStoreBriefText({ store }: { store: AdminStoreBrief }) {
  return (
    <span className="flex min-w-0 flex-col gap-0.5">
      <span className="flex flex-wrap items-center gap-2">
        <TextLink
          className="font-medium"
          render={<Link to="/admin/stores/$slug" params={{ slug: store.slug }} />}
        >
          {store.name}
        </TextLink>
        {store.isManaged && <Badge variant="success">Managed</Badge>}
        {store.isHidden && <Badge variant="warning">Hidden</Badge>}
        {!store.isHidden && store.isAddressHidden && (
          <Badge variant="warning">Address hidden</Badge>
        )}
        {store.sources.length === 0 && <Badge variant="info">Added by hand</Badge>}
      </span>
      <span className="text-muted-foreground text-sm">
        {[store.address, store.address === null ? countryLabel(store.country) : null]
          .filter(Boolean)
          .join(", ")}
      </span>
      <span className="text-muted-foreground text-sm">
        {store.sources.map((source) => STORE_SOURCE_LABELS[source]).join(" · ")}
      </span>
    </span>
  );
}
