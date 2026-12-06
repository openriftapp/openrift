import { legendDisplayName } from "@openrift/shared/card-name";
import type { Printing } from "@openrift/shared/types/catalog";
import { useSuspenseQuery } from "@tanstack/react-query";
import { getRouteApi, Link, useNavigate, useRouter } from "@tanstack/react-router";
import { PencilLineIcon, PlusIcon } from "lucide-react";

import { CardLink } from "@/components/ui/card-link";
import { cardDetailQueryOptions } from "@/features/cards/lib/card-detail-queries";
import {
  ContributeBackToCard,
  ContributeFormFrame,
} from "@/features/contribute/components/contribute-form-frame";
import { ContributeVersionGrid } from "@/features/contribute/components/contribute-version-grid";
import { WizardQuestion } from "@/features/contribute/components/wizard-parts";
import { m } from "@/paraglide/messages.js";

const routeApi = getRouteApi("/_app/_authenticated/contribute_/card_/$cardSlug");

function versionsOf(printings: readonly Printing[]): Printing[] {
  const seen = new Set<string>();
  return printings.filter((printing) => {
    if (seen.has(printing.printingId)) {
      return false;
    }
    seen.add(printing.printingId);
    return true;
  });
}

export function ContributeVersionPickerPage() {
  const { cardSlug } = routeApi.useParams();
  const { data } = useSuspenseQuery(cardDetailQueryOptions(cardSlug));
  const navigate = useNavigate();
  const router = useRouter();
  const name = legendDisplayName(data.card);
  const versionLocation = (printing: Printing) =>
    ({
      to: "/contribute/card/$cardSlug/printing/$printingId",
      params: { cardSlug, printingId: printing.printingId },
    }) as const;

  return (
    <ContributeFormFrame
      title={m.contribute_wizard_card_title({ name })}
      back={<ContributeBackToCard cardSlug={cardSlug} />}
    >
      <WizardQuestion
        title={m.contribute_wizard_versions_title()}
        lead={m.contribute_wizard_versions_lead()}
      />
      <ContributeVersionGrid
        printings={versionsOf(data.printings)}
        keyOf={(printing) => printing.printingId}
        onPick={(printing) => void navigate(versionLocation(printing))}
        hrefOf={(printing) => router.buildLocation(versionLocation(printing)).href}
      />
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <CardLink
          render={<Link to="/contribute/card/$cardSlug/printing" params={{ cardSlug }} />}
          className="border-input min-h-40 justify-center gap-1 border border-dashed px-3 ring-0"
        >
          <PlusIcon className="text-muted-foreground size-5" />
          <span className="font-medium">{m.contribute_wizard_versions_none()}</span>
          <span className="text-muted-foreground">
            {m.contribute_wizard_versions_none_detail()}
          </span>
        </CardLink>
      </div>
      <Link
        to="/contribute/card/$cardSlug/fix"
        params={{ cardSlug }}
        className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1.5 self-start text-sm"
      >
        <PencilLineIcon className="size-4" />
        {m.contribute_wizard_versions_fix_card()}
      </Link>
    </ContributeFormFrame>
  );
}
