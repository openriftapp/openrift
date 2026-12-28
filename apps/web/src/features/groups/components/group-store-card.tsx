import type { FriendGroupStore } from "@openrift/shared/types/api/friend-group";
import { Link } from "@tanstack/react-router";
import { ClockIcon, MapPinIcon } from "lucide-react";

import { buttonVariants } from "@/components/ui/button";
import { ImgWithFallback } from "@/components/ui/img-with-fallback";
import { MetaItem } from "@/components/ui/meta-item";
import { hoursToday } from "@/features/stores/lib/store-hours";
import { useHydrated } from "@/hooks/use-hydrated";
import { m } from "@/paraglide/messages.js";

export function GroupStoreCard({ store }: { store: FriendGroupStore }) {
  const hydrated = useHydrated();

  return (
    <section
      aria-label={m.groups_store_card_label()}
      className="bg-card flex flex-wrap items-center gap-5 rounded-lg border p-5"
    >
      {store.logoUrl !== null && (
        <ImgWithFallback
          fallback={null}
          src={store.logoUrl}
          alt=""
          className="max-h-18 max-w-32 rounded-md object-contain"
        />
      )}
      <div className="flex min-w-0 flex-1 basis-64 flex-col gap-1.5">
        <span className="font-medium">{store.name}</span>
        {store.openingHours !== null && hydrated && (
          <MetaItem icon={ClockIcon}>
            {m.groups_store_card_today({ hours: hoursToday(store.openingHours) })}
          </MetaItem>
        )}
        {store.address !== null && (
          <MetaItem icon={MapPinIcon}>
            <span className="whitespace-pre-line">{store.address}</span>
          </MetaItem>
        )}
      </div>
      {store.slug !== null && (
        <Link
          to="/stores/$slug"
          params={{ slug: store.slug }}
          className={buttonVariants({ variant: "outline", size: "sm" })}
        >
          {m.groups_store_card_visit()}
        </Link>
      )}
    </section>
  );
}
