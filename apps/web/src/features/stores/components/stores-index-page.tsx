import type { MyStoresResponse } from "@openrift/shared/types/api/store-management";
import { useDebouncedValue } from "@tanstack/react-pacer";
import { Link } from "@tanstack/react-router";
import { LocateFixedIcon } from "lucide-react";
import { useState } from "react";

import { PageHero } from "@/components/layout/page-hero";
import { SearchInput } from "@/components/search-input";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { RowList, RowListItem, RowListLink } from "@/components/ui/row-list";
import { SectionHeading } from "@/components/ui/section-heading";
import { StoreProposalDialog } from "@/features/stores/components/store-proposal-dialog";
import { StoreResults } from "@/features/stores/components/store-results";
import {
  STORE_SEARCH_MIN_LENGTH,
  useMyStores,
  useNearbyStores,
  useStoreSearch,
  useWithdrawClaim,
} from "@/features/stores/hooks/use-store-management";
import type { Position } from "@/features/stores/lib/store-management-queries";
import { readVisitorPosition } from "@/features/stores/lib/visitor-position";
import type { PositionFailure } from "@/features/stores/lib/visitor-position";
import { useUserId } from "@/hooks/use-session";
import { cn, PAGE_WIDTH } from "@/lib/utils";
import { m } from "@/paraglide/messages.js";

const SEARCH_DELAY_MS = 250;

export function StoresIndexPage() {
  const userId = useUserId();
  const { data: mine } = useMyStores();

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PageHero title={m.stores_index_title()} lead={m.stores_index_lead()} compactTitle />
      <div className={cn(PAGE_WIDTH.capped, "px-safe flex flex-col gap-8 pt-3 pb-10")}>
        {mine !== undefined && mine.stores.length + mine.claims.length > 0 && (
          <MyStores mine={mine} />
        )}
        <StoreFinder />
        <section className="flex flex-col items-start gap-3">
          <SectionHeading>{m.stores_missing_title()}</SectionHeading>
          <p className="text-muted-foreground max-w-xl">{m.stores_missing_body()}</p>
          {userId === null ? (
            <Link
              rel="nofollow"
              to="/login"
              search={{ redirect: "/stores", email: undefined }}
              className={buttonVariants({ variant: "outline" })}
            >
              {m.stores_missing_sign_in()}
            </Link>
          ) : (
            <StoreProposalDialog />
          )}
        </section>
      </div>
    </div>
  );
}

function MyStores({ mine }: { mine: MyStoresResponse }) {
  const withdraw = useWithdrawClaim();
  return (
    <section className="flex flex-col gap-3">
      <SectionHeading>{m.stores_mine_heading()}</SectionHeading>
      <RowList>
        {mine.stores.map((store) => (
          <RowListItem key={store.slug} className="justify-between">
            <RowListLink render={<Link to="/stores/$slug" params={{ slug: store.slug }} />}>
              <span className="font-medium">{store.name}</span>
              <span className="text-muted-foreground text-sm">{store.city}</span>
            </RowListLink>
            <Link
              to="/stores/$slug/edit"
              params={{ slug: store.slug }}
              className={buttonVariants({ variant: "outline", size: "sm" })}
            >
              {m.stores_edit_page()}
            </Link>
          </RowListItem>
        ))}
        {mine.claims.map((claim) => (
          <RowListItem key={claim.id} className="justify-between">
            <span className="flex min-w-0 flex-col gap-0.5">
              <span className="flex flex-wrap items-center gap-2">
                <span className="font-medium">{claim.storeName}</span>
                <Badge variant={claim.status === "pending" ? "warning" : "neutral"}>
                  {claim.status === "pending"
                    ? m.stores_claim_status_pending()
                    : m.stores_claim_status_rejected()}
                </Badge>
              </span>
              {claim.rejectNote !== null && (
                <span className="text-muted-foreground text-sm">{claim.rejectNote}</span>
              )}
            </span>
            {claim.status === "pending" && (
              <Button
                variant="ghost"
                size="sm"
                disabled={withdraw.isPending}
                pending={withdraw.isPending && withdraw.variables === claim.id}
                onClick={() => withdraw.mutate(claim.id)}
              >
                {m.stores_claim_withdraw()}
              </Button>
            )}
          </RowListItem>
        ))}
      </RowList>
    </section>
  );
}

function StoreFinder() {
  const [term, setTerm] = useState("");
  const [settledTerm] = useDebouncedValue(term, { wait: SEARCH_DELAY_MS });
  // Clearing the field takes effect at once.
  const query = term === "" ? "" : settledTerm;
  const [visitor, setVisitor] = useState<Position | null>(null);
  const [isLocating, setIsLocating] = useState(false);
  const [failure, setFailure] = useState<PositionFailure | null>(null);
  const isSearching = query.trim().length >= STORE_SEARCH_MIN_LENGTH;
  const search = useStoreSearch(query);
  const nearby = useNearbyStores(visitor);

  async function locate() {
    setIsLocating(true);
    setFailure(null);
    const result = await readVisitorPosition();
    setIsLocating(false);
    if (result.status === "ok") {
      setTerm("");
      const { latitude, longitude } = result.position;
      if (visitor?.latitude === latitude && visitor.longitude === longitude) {
        await nearby.refetch();
      } else {
        setVisitor(result.position);
      }
    } else {
      setFailure(result.reason);
    }
  }

  return (
    <section className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center gap-3">
        <Button pending={isLocating} onClick={() => void locate()}>
          <LocateFixedIcon />
          {m.stores_near_me()}
        </Button>
        <SearchInput
          value={term}
          onValueChange={setTerm}
          placeholder={m.stores_search_placeholder()}
          className="max-w-xl min-w-64 flex-1"
        />
      </div>
      {failure !== null && (
        <p className="text-muted-foreground">
          {failure === "denied" ? m.stores_near_me_denied() : m.stores_near_me_unavailable()}
        </p>
      )}
      {isSearching ? (
        <StoreResults
          items={search.data?.items}
          isError={search.isError}
          visitor={null}
          emptyText={m.stores_search_empty()}
        />
      ) : (
        visitor !== null && (
          <StoreResults
            items={nearby.data?.items}
            isError={nearby.isError}
            visitor={visitor}
            emptyText={m.stores_near_me_empty()}
          />
        )
      )}
    </section>
  );
}
