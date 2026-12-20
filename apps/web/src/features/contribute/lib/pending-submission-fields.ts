import type { PendingCardSubmissionResponse } from "@openrift/shared/contracts/card-submissions";

import { m } from "@/paraglide/messages.js";

export type SubmittedCard = PendingCardSubmissionResponse["card"];
type SubmittedPrinting = PendingCardSubmissionResponse["printings"][number];
export type SubmittedSide = Omit<SubmittedPrinting, "otherSide">;

type FieldValue = string | number | boolean | string[] | null;
export type SubmissionField = [
  key: string,
  label: string,
  value: FieldValue,
  kind: "required" | "line" | "text" | "number" | "list" | "flag",
];

export function submittedCardFields(card: SubmittedCard): SubmissionField[] {
  return [
    ["name", m.contribute_field_card_name(), card.name, "required"],
    ["types", m.contribute_field_types(), card.types, "list"],
    ["super_types", m.contribute_field_supertypes(), card.superTypes, "list"],
    ["domains", m.contribute_field_domains(), card.domains, "list"],
    ["energy", m.contribute_field_energy(), card.energy, "number"],
    ["power", m.contribute_field_power(), card.power, "number"],
    ["might", m.contribute_field_might(), card.might, "number"],
    ["might_bonus", m.contribute_field_might_bonus(), card.mightBonus, "number"],
    ["tags", m.contribute_field_tags(), card.tags, "list"],
  ];
}

export function submittedPrintingFields(side: SubmittedSide): SubmissionField[] {
  return [
    ["public_code", m.contribute_field_code(), side.publicCode ?? side.shortCode, "required"],
    ["set_id", m.contribute_submissions_set_code(), side.setId, "line"],
    ["set_name", m.contribute_field_set(), side.setName, "line"],
    ["language", m.contribute_field_language(), side.language, "line"],
    ["rarity", m.contribute_field_rarity(), side.rarity, "line"],
    ["finish", m.contribute_field_finish(), side.finish, "line"],
    ["size", m.contribute_field_size(), side.size, "line"],
    ["art_variant", m.contribute_field_art_variant(), side.artVariant, "line"],
    ["artist", m.contribute_field_artist(), side.artist, "line"],
    ["printed_name", m.contribute_field_printed_name(), side.printedName, "line"],
    ["printed_year", m.contribute_field_year(), side.printedYear, "number"],
    ["is_signed", m.contribute_field_signed(), side.isSigned, "flag"],
    ["is_overnumbered", m.contribute_field_overnumbered(), side.isOvernumbered, "flag"],
    ["printed_rules_text", m.contribute_field_rules_text(), side.printedRulesText, "text"],
    ["printed_effect_text", m.contribute_field_effect_text(), side.printedEffectText, "text"],
    ["flavor_text", m.contribute_field_flavor_text(), side.flavorText, "text"],
    ["marker_slugs", m.contribute_field_markers(), side.markerSlugs, "list"],
    [
      "distribution_channel_slugs",
      m.contribute_field_channels(),
      side.distributionChannelSlugs,
      "list",
    ],
  ];
}
