import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";

import { PageTopBar, PageTopBarActions, PageTopBarSticky } from "@/components/layout/page-top-bar";
import { TopBarBreadcrumbTrail } from "@/components/layout/top-bar-breadcrumb";
import { buttonVariants } from "@/components/ui/button";
import { cn, PAGE_WIDTH } from "@/lib/utils";
import { m } from "@/paraglide/messages.js";

/** A page below a store's buying and selling area, with the link to the list editing page. */
export function StoreCardsSubPage({
  slug,
  storeName,
  title,
  children,
}: {
  slug: string;
  storeName: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PageTopBarSticky width="capped">
        <PageTopBar className="gap-2">
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <TopBarBreadcrumbTrail
              segments={[
                { label: storeName, link: <Link to="/stores/$slug" params={{ slug }} /> },
                {
                  label: m.stores_cards_title(),
                  link: <Link to="/stores/$slug/cards" params={{ slug }} />,
                },
                { label: title },
              ]}
            />
          </div>
          <PageTopBarActions>
            <Link
              to="/stores/$slug/cards/edit"
              params={{ slug }}
              className={buttonVariants({ variant: "outline", size: "sm" })}
            >
              {m.stores_cards_edit()}
            </Link>
          </PageTopBarActions>
        </PageTopBar>
      </PageTopBarSticky>
      <div className={cn(PAGE_WIDTH.capped, "px-safe flex flex-col gap-10 pt-3 pb-10")}>
        {children}
      </div>
    </div>
  );
}
