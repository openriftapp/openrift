import { enumLabel } from "@openrift/shared/enum-label";
import { Link } from "@tanstack/react-router";
import { PencilLineIcon } from "lucide-react";

import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { ContributeFormCard } from "@/features/contribute/lib/contribute-json";
import { useEnumOrders } from "@/hooks/use-enums";
import { m } from "@/paraglide/messages.js";

interface ContributeCardSummaryProps {
  card: ContributeFormCard;
  cardSlug?: string;
}

export function ContributeCardSummary({ card, cardSlug }: ContributeCardSummaryProps) {
  const { labels } = useEnumOrders();
  const facts = [
    card.domains.map((slug) => enumLabel(labels.domains, slug)).join(", "),
    [
      ...card.superTypes.map((slug) => enumLabel(labels.superTypes, slug)),
      ...card.types.map((slug) => enumLabel(labels.cardTypes, slug)),
    ].join(" "),
    card.energy === null ? "" : m.contribute_summary_energy({ count: card.energy }),
    card.might === null ? "" : m.contribute_summary_might({ count: card.might }),
  ].filter((entry) => entry !== "");

  return (
    <Card>
      <CardHeader>
        <CardTitle>{card.name}</CardTitle>
        {cardSlug !== undefined && (
          <CardAction>
            <Link
              to="/contribute/card/$cardSlug/fix"
              params={{ cardSlug }}
              className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1 text-sm"
            >
              <PencilLineIcon className="size-4" />
              {m.contribute_summary_fix_card()}
            </Link>
          </CardAction>
        )}
      </CardHeader>
      {facts.length > 0 && (
        <CardContent>
          <p className="text-muted-foreground text-sm">{facts.join(" · ")}</p>
        </CardContent>
      )}
    </Card>
  );
}
