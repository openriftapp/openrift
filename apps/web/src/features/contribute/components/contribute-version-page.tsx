import { legendDisplayName } from "@openrift/shared/card-name";
import { useSuspenseQuery } from "@tanstack/react-query";
import { getRouteApi, Link, notFound } from "@tanstack/react-router";
import type { LucideIcon } from "lucide-react";
import { CameraIcon, ChevronRightIcon, PencilLineIcon } from "lucide-react";
import type { ReactElement } from "react";

import { CardLink } from "@/components/ui/card-link";
import { IconChip } from "@/components/ui/icon-chip";
import { cardDetailQueryOptions } from "@/features/cards/lib/card-detail-queries";
import { printingDisplayName } from "@/features/cards/lib/card-meta";
import {
  ContributeBackToCard,
  ContributeFormFrame,
} from "@/features/contribute/components/contribute-form-frame";
import { WizardQuestion } from "@/features/contribute/components/wizard-parts";
import { m } from "@/paraglide/messages.js";

const routeApi = getRouteApi(
  "/_app/_authenticated/contribute_/card_/$cardSlug_/printing_/$printingId",
);

export function ContributeVersionPage() {
  const { cardSlug, printingId } = routeApi.useParams();
  const { data } = useSuspenseQuery(cardDetailQueryOptions(cardSlug));
  const printing = data.printings.find((entry) => entry.printingId === printingId);
  if (!printing) {
    throw notFound();
  }
  const name = legendDisplayName(data.card);
  const other = printing.pairedSide;

  return (
    <ContributeFormFrame
      title={m.contribute_wizard_card_title({ name })}
      back={<ContributeBackToCard cardSlug={cardSlug} />}
    >
      <WizardQuestion
        title={m.contribute_wizard_version_title()}
        lead={other ? printingDisplayName(printing) : printing.publicCode}
      />
      <div className="flex flex-col gap-2.5">
        <OptionCard
          link={
            <Link
              to="/contribute/card/$cardSlug/printing/$printingId/image"
              params={{ cardSlug, printingId }}
              search={printing.side === 2 ? { side: 2 } : {}}
            />
          }
          icon={CameraIcon}
          title={
            other
              ? m.contribute_wizard_version_picture_side({
                  name: `${name} (${printing.shortCode})`,
                })
              : m.contribute_wizard_version_picture()
          }
          detail={m.contribute_wizard_version_picture_detail()}
        />
        {other && (
          <OptionCard
            link={
              <Link
                to="/contribute/card/$cardSlug/printing/$printingId/image"
                params={{ cardSlug: other.cardSlug, printingId }}
                search={printing.side === 2 ? {} : { side: 2 }}
              />
            }
            icon={CameraIcon}
            title={m.contribute_wizard_version_picture_side({
              name: `${other.cardName} (${other.shortCode})`,
            })}
            detail={m.contribute_wizard_version_picture_detail()}
          />
        )}
        <OptionCard
          link={
            <Link
              to="/contribute/card/$cardSlug/printing/$printingId/fix"
              params={{ cardSlug, printingId }}
            />
          }
          icon={PencilLineIcon}
          title={m.contribute_wizard_version_wrong()}
          detail={m.contribute_wizard_version_wrong_detail()}
        />
      </div>
    </ContributeFormFrame>
  );
}

function OptionCard({
  link,
  icon,
  title,
  detail,
}: {
  link: ReactElement;
  icon: LucideIcon;
  title: string;
  detail: string;
}) {
  return (
    <CardLink render={link} className="flex-row items-center gap-4 px-4">
      <IconChip icon={icon} tone="primary" />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="font-medium">{title}</span>
        <span className="text-muted-foreground">{detail}</span>
      </span>
      <ChevronRightIcon className="text-muted-foreground size-4" />
    </CardLink>
  );
}
