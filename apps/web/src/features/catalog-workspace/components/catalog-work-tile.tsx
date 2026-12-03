import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { InboxIcon } from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useAdminAccess } from "@/features/admin/hooks/use-admin";
import { hasAdminSection } from "@/features/admin/lib/admin-sections";
import { useWorkspaceWorkCounts } from "@/features/catalog-workspace/hooks/use-workspace-work-counts";
import { reviewCardsQueryOptions } from "@/features/catalog-workspace/lib/review-cards";
import { formatCount } from "@/lib/format";

const LINK_CLASS = "hover:bg-muted/50 flex flex-col gap-0.5 rounded-lg border p-3 sm:w-48";

function WorkCount({ label, count }: { label: string; count: number | undefined }) {
  return (
    <>
      <span className="text-sm font-medium">{label}</span>
      <span className="font-heading text-2xl font-bold">
        {count === undefined ? "…" : formatCount(count)}
      </span>
    </>
  );
}

export function CatalogWorkTile() {
  const { data: access } = useAdminAccess();
  const canReview = hasAdminSection(access, "card-review");
  const { error } = useQuery({ ...reviewCardsQueryOptions(), enabled: canReview });
  const counts = useWorkspaceWorkCounts({ listings: true });

  if (!canReview) {
    return null;
  }
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-muted-foreground flex items-center gap-1.5">
          <InboxIcon className="size-4" />
          Catalog work
        </CardTitle>
      </CardHeader>
      <CardContent>
        {error === null ? (
          <div className="flex flex-wrap gap-2">
            <Link to="/admin/workspace/cards" search={{ queue: "review" }} className={LINK_CLASS}>
              <WorkCount label="Cards to review" count={counts?.cards} />
            </Link>
            <Link
              to="/admin/workspace/printings"
              search={{ filter: "needs-review" }}
              className={LINK_CLASS}
            >
              <WorkCount label="Printings to review" count={counts?.printings} />
            </Link>
            <Link
              to="/admin/workspace/faces"
              search={{ filter: "needs-review" }}
              className={LINK_CLASS}
            >
              <WorkCount label="Faces to review" count={counts?.faces} />
            </Link>
            {access?.isAdmin === true && (
              <Link
                to="/admin/workspace/printings"
                search={{ queue: "listings" }}
                className={LINK_CLASS}
              >
                <WorkCount label="Listings to map" count={counts?.listings} />
              </Link>
            )}
          </div>
        ) : (
          <Alert variant="destructive">
            <AlertDescription>The review list could not be loaded.</AlertDescription>
          </Alert>
        )}
      </CardContent>
    </Card>
  );
}
