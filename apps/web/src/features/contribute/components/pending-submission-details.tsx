import type { PendingCardSubmissionResponse } from "@openrift/shared/contracts/card-submissions";
import { pendingSubmissionPhotoUrl } from "@openrift/shared/contracts/card-submissions";
import type { LabelMap } from "@openrift/shared/enum-label";
import { enumLabel, labelMap } from "@openrift/shared/enum-label";
import { useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { useState } from "react";

import { ConfirmActionButton } from "@/components/confirm-action-dialog";
import { Button } from "@/components/ui/button";
import { ExpandToggle } from "@/components/ui/expand-toggle";
import { ExternalAnchor } from "@/components/ui/external-anchor";
import { ImgWithFallback } from "@/components/ui/img-with-fallback";
import { Skeleton } from "@/components/ui/skeleton";
import { TextLink } from "@/components/ui/text-link";
import { CardText } from "@/features/cards/components/card-text";
import { buildChannelTree, leafChannels } from "@/features/cards/lib/distribution-channel-tree";
import { cardLanguageName } from "@/features/cards/lib/set-hero-copy";
import { useWithdrawPendingSubmission } from "@/features/contribute/hooks/use-card-submission";
import { pendingSubmissionQueryOptions } from "@/features/contribute/lib/card-submissions-queries";
import {
  useChannelRegistry,
  useEnumOrders,
  useLanguageLabels,
  useMarkerList,
} from "@/hooks/use-enums";
import { useRequiredUserId } from "@/hooks/use-session";
import type { EnumLabels } from "@/lib/enum-labels";
import { formatList } from "@/lib/format-list";
import { m } from "@/paraglide/messages.js";

type Card = PendingCardSubmissionResponse["card"];
type Side = Omit<PendingCardSubmissionResponse["printings"][number], "otherSide">;

interface Labels extends EnumLabels {
  languages: LabelMap;
  markers: LabelMap;
  channels: LabelMap;
}

interface Field {
  field: string;
  label: string;
  value: ReactNode;
}

function useLabels(): Labels {
  const { labels } = useEnumOrders();
  const languages = useLanguageLabels();
  const markers = labelMap(useMarkerList());
  const channels = labelMap(
    leafChannels(buildChannelTree(useChannelRegistry())).map((node) => ({
      slug: node.channel.slug,
      label: node.breadcrumb,
    })),
  );
  return { ...labels, languages, markers, channels };
}

function plain(value: string | number | null): ReactNode {
  return value === null || value === "" ? null : value;
}

function slugs(values: string[], labels: LabelMap): ReactNode {
  return values.length === 0 ? null : formatList(values.map((slug) => enumLabel(labels, slug)));
}

function enumValue(value: string | null, labels: LabelMap): ReactNode {
  return value === null ? null : enumLabel(labels, value);
}

function yesNo(value: boolean | null): ReactNode {
  if (value === null) {
    return null;
  }
  return value ? m.common_yes() : m.common_no();
}

function cardText(value: string | null): ReactNode {
  return value ? <CardText text={value} interactive={false} /> : null;
}

function FieldList({ fields }: { fields: Field[] }) {
  const shown = fields.filter(({ value }) => value !== null);
  if (shown.length === 0) {
    return null;
  }

  return (
    <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
      {shown.map(({ field, label, value }) => (
        <div key={field} className="min-w-0">
          <dt className="text-muted-foreground text-xs">{label}</dt>
          <dd className="text-sm break-words whitespace-pre-wrap">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function CardFields({ card, labels }: { card: Card; labels: Labels }) {
  return (
    <FieldList
      fields={[
        { field: "name", label: m.contribute_field_card_name(), value: plain(card.name) },
        {
          field: "types",
          label: m.contribute_field_types(),
          value: slugs(card.types, labels.cardTypes),
        },
        {
          field: "superTypes",
          label: m.contribute_field_supertypes(),
          value: slugs(card.superTypes, labels.superTypes),
        },
        {
          field: "domains",
          label: m.contribute_field_domains(),
          value: slugs(card.domains, labels.domains),
        },
        { field: "energy", label: m.contribute_field_energy(), value: plain(card.energy) },
        { field: "power", label: m.contribute_field_power(), value: plain(card.power) },
        { field: "might", label: m.contribute_field_might(), value: plain(card.might) },
        {
          field: "mightBonus",
          label: m.contribute_field_might_bonus(),
          value: plain(card.mightBonus),
        },
        { field: "tags", label: m.contribute_field_tags(), value: plain(formatList(card.tags)) },
      ]}
    />
  );
}

function PrintingFields({
  side,
  submissionId,
  labels,
}: {
  side: Side;
  submissionId: string;
  labels: Labels;
}) {
  const photoUrl = pendingSubmissionPhotoUrl(submissionId, side.id);

  return (
    <div className="flex flex-col gap-3">
      <FieldList
        fields={[
          {
            field: "shortCode",
            label: m.contribute_field_code(),
            value: side.publicCode ?? side.shortCode,
          },
          {
            field: "setName",
            label: m.contribute_field_set(),
            value: side.setName ?? side.setId,
          },
          {
            field: "language",
            label: m.contribute_field_language(),
            value:
              side.language === null ? null : cardLanguageName(side.language, labels.languages),
          },
          {
            field: "rarity",
            label: m.contribute_field_rarity(),
            value: enumValue(side.rarity, labels.rarities),
          },
          {
            field: "finish",
            label: m.contribute_field_finish(),
            value: enumValue(side.finish, labels.finishes),
          },
          {
            field: "size",
            label: m.contribute_field_size(),
            value: enumValue(side.size, labels.cardSizes),
          },
          {
            field: "artVariant",
            label: m.contribute_field_art_variant(),
            value: enumValue(side.artVariant, labels.artVariants),
          },
          { field: "artist", label: m.contribute_field_artist(), value: plain(side.artist) },
          {
            field: "printedName",
            label: m.contribute_field_printed_name(),
            value: plain(side.printedName),
          },
          {
            field: "printedYear",
            label: m.contribute_field_year(),
            value: plain(side.printedYear),
          },
          { field: "isSigned", label: m.contribute_field_signed(), value: yesNo(side.isSigned) },
          {
            field: "isOvernumbered",
            label: m.contribute_field_overnumbered(),
            value: yesNo(side.isOvernumbered),
          },
          {
            field: "printedRulesText",
            label: m.contribute_field_rules_text(),
            value: cardText(side.printedRulesText),
          },
          {
            field: "printedEffectText",
            label: m.contribute_field_effect_text(),
            value: cardText(side.printedEffectText),
          },
          {
            field: "flavorText",
            label: m.contribute_field_flavor_text(),
            value: plain(side.flavorText),
          },
          {
            field: "markerSlugs",
            label: m.contribute_field_markers(),
            value: slugs(side.markerSlugs, labels.markers),
          },
          {
            field: "distributionChannelSlugs",
            label: m.contribute_field_channels(),
            value: slugs(side.distributionChannelSlugs, labels.channels),
          },
        ]}
      />
      {side.photo === "upload" ? (
        <ImgWithFallback
          src={photoUrl}
          alt={m.contribute_submissions_photo()}
          className="max-h-64 max-w-full self-start rounded-md object-contain"
          loading="lazy"
          fallback={
            <p className="text-muted-foreground">{m.contribute_submissions_photo_unavailable()}</p>
          }
        />
      ) : null}
      {side.photo === "link" ? (
        <TextLink render={<ExternalAnchor href={photoUrl} />}>
          {m.contribute_submissions_open_photo()}
        </TextLink>
      ) : null}
    </div>
  );
}

function SubmissionContent({ id }: { id: string }) {
  const userId = useRequiredUserId();
  const labels = useLabels();
  const { data, isPending, isError, refetch } = useQuery(pendingSubmissionQueryOptions(userId, id));
  if (isPending) {
    return <Skeleton className="h-24 w-full" />;
  }
  if (isError) {
    return (
      <div className="flex flex-wrap items-center gap-2">
        <p role="alert">{m.contribute_submissions_details_error()}</p>
        <Button size="sm" variant="outline" onClick={() => void refetch()}>
          {m.common_retry()}
        </Button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <CardFields card={data.card} labels={labels} />
      {data.printings.length > 0 ? (
        <div className="flex flex-col gap-3">
          <h3 className="text-sm font-medium">{m.contribute_printings_title()}</h3>
          {data.printings.map(({ otherSide, ...printing }) => (
            <div key={printing.id} className="flex flex-col gap-3 rounded-md border p-3">
              <PrintingFields side={printing} submissionId={id} labels={labels} />
              {otherSide ? (
                <div className="flex flex-col gap-3 border-t pt-3">
                  <h4 className="text-sm font-medium">{m.contribute_wizard_step_other_side()}</h4>
                  <CardFields card={otherSide.card} labels={labels} />
                  <PrintingFields side={otherSide} submissionId={id} labels={labels} />
                </div>
              ) : null}
            </div>
          ))}
        </div>
      ) : null}
      {data.withdrawable ? (
        <WithdrawSubmission id={id} />
      ) : (
        <p className="text-muted-foreground">{m.contribute_submissions_review_started()}</p>
      )}
    </div>
  );
}

function WithdrawSubmission({ id }: { id: string }) {
  const withdraw = useWithdrawPendingSubmission();

  return (
    <ConfirmActionButton
      title={m.contribute_submissions_delete_title()}
      description={m.contribute_submissions_delete_body()}
      confirmLabel={m.common_delete()}
      onConfirm={() => withdraw.mutateAsync(id)}
      trigger={<Button size="sm" variant="outline" className="self-start" />}
    >
      {m.common_delete()}
    </ConfirmActionButton>
  );
}

export function PendingSubmissionDetails({ id }: { id: string }) {
  const [open, setOpen] = useState(false);

  return (
    <div className="flex flex-col gap-3">
      <ExpandToggle expanded={open} className="text-sm font-medium" onClick={() => setOpen(!open)}>
        {m.contribute_submissions_view()}
      </ExpandToggle>
      {open ? <SubmissionContent id={id} /> : null}
    </div>
  );
}
