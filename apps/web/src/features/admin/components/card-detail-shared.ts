import { hasFieldValue } from "@openrift/shared/catalog-field-compare";
import { cardFieldsSchema } from "@openrift/shared/contracts/admin/card-mutations";
import { REQUIRED_ACCEPT_PRINTING_FIELDS, resolveFinish } from "@openrift/shared/printing-accept";
import { normalizeProvidedPrintingValue } from "@openrift/shared/printing-value-normalize";
import { findPrintingArtFallback } from "@openrift/shared/standard";
import type {
  AdminPrintingImageResponse,
  AdminPrintingResponse,
  CandidateCardResponse,
  CandidatePrintingResponse,
  ProviderSettingResponse,
} from "@openrift/shared/types/api/admin";
import { useQuery } from "@tanstack/react-query";

import type {
  CandidateCardFieldKey,
  CandidatePrintingFieldKey,
  FieldDef,
  NewCardFieldKey,
} from "@/features/admin/components/candidate-field-defs";
import {
  candidateCardFieldDefs,
  candidatePrintingFieldDefs,
  buildNewCardFields,
  isValidOption,
} from "@/features/admin/components/candidate-field-defs";
import { useAdminAccess } from "@/features/admin/hooks/use-admin";
import {
  useCheckAllCandidatePrintings,
  useCheckCandidateCard,
  useCheckCandidatePrinting,
  useUncheckCandidateCard,
  useUncheckCandidatePrinting,
} from "@/features/admin/hooks/use-admin-card-mutations";
import { useDistributionChannels } from "@/features/admin/hooks/use-distribution-channels";
import {
  useIgnoreCandidateCard,
  useIgnoreCandidatePrinting,
} from "@/features/admin/hooks/use-ignored-candidates";
import { useLanguages } from "@/features/admin/hooks/use-languages";
import { useMarkers } from "@/features/admin/hooks/use-markers";
import { hasAdminSection } from "@/features/admin/lib/admin-sections";
import type { CandidateSpreadsheetRow } from "@/features/admin/lib/candidate-rows";
import { candidateFieldValue } from "@/features/admin/lib/candidate-rows";
import type { SourceSubmitter } from "@/features/admin/lib/candidate-submitter";
import { buildSourceSubmitters } from "@/features/admin/lib/candidate-submitter";
import { imagesOnSide } from "@/features/admin/lib/printing-side-images";
import { providerSettingsQueryOptions } from "@/features/admin/lib/provider-settings-queries";
import { setReleaseYear } from "@/features/admin/lib/set-release-years";
import { useDistinctArtists } from "@/features/cards/hooks/use-distinct-artists";
import { buildChannelTree, leafChannels } from "@/features/cards/lib/distribution-channel-tree";
import { useEnumOrders } from "@/hooks/use-enums";

export function useCardDetailData(invalidates: readonly (readonly unknown[])[]) {
  const { orders, labels } = useEnumOrders();

  const { data: access } = useAdminAccess();
  const { data: providerSettingsData } = useQuery({
    ...providerSettingsQueryOptions,
    enabled: hasAdminSection(access, "card-review"),
  });
  const providerSettings = providerSettingsData?.providerSettings ?? [];

  const { data: markersData } = useMarkers();
  const markers = markersData?.markers ?? [];

  const { data: channelsData } = useDistributionChannels();
  const distributionChannels = channelsData?.distributionChannels ?? [];
  // Show the full breadcrumb so the picker stays unambiguous when the same
  // leaf label repeats under different parents.
  const channelTree = buildChannelTree(distributionChannels);
  const channelPickerOptions = leafChannels(channelTree).map((node) => ({
    value: node.channel.slug,
    label: node.breadcrumb,
  }));

  const { data: languagesData } = useLanguages();
  const languagesList = languagesData?.languages ?? [];

  const { data: artistSuggestions } = useDistinctArtists();

  const printingSourceFields: FieldDef<CandidatePrintingFieldKey>[] = candidatePrintingFieldDefs(
    orders,
    labels,
    markers.map((m) => ({ value: m.slug, label: m.label })),
    channelPickerOptions,
    artistSuggestions,
    languagesList.map((lang: { code: string; name: string }) => ({
      value: lang.code,
      label: lang.name,
    })),
  );

  const candidateCardFields: FieldDef<CandidateCardFieldKey>[] = candidateCardFieldDefs(
    orders,
    labels,
  );
  // The new-card page also shows the provider's rules/effect text; neither is a
  // `cards` column, so they stay off `candidateCardFields`.
  const newCardFields: FieldDef<NewCardFieldKey>[] = buildNewCardFields(orders, labels);

  const checkCandidateCard = useCheckCandidateCard(invalidates);
  const uncheckCandidateCard = useUncheckCandidateCard(invalidates);
  const checkPrintingSource = useCheckCandidatePrinting(invalidates);
  const uncheckPrintingSource = useUncheckCandidatePrinting(invalidates);
  const checkAllCandidatePrintings = useCheckAllCandidatePrintings(invalidates);
  const ignoreCardSource = useIgnoreCandidateCard();
  const ignorePrintingSource = useIgnoreCandidatePrinting();

  return {
    providerSettings,
    markers,
    candidateCardFields,
    newCardFields,
    printingSourceFields,
    checkCandidateCard,
    uncheckCandidateCard,
    checkPrintingSource,
    uncheckPrintingSource,
    checkAllCandidatePrintings,
    ignoreCardSource,
    ignorePrintingSource,
  };
}

export function buildSourceLabels(
  sources: CandidateCardResponse[],
  canonicalName?: string | null,
): {
  labels: Record<string, string>;
  names: Record<string, string>;
  submitters: Record<string, SourceSubmitter>;
} {
  const labels = Object.fromEntries(sources.map((s) => [s.id, s.provider]));

  const names = Object.fromEntries(
    sources
      .filter((s) => s.name !== canonicalName)
      .map((s) => {
        let label = s.name;
        if (canonicalName) {
          label = label.startsWith(canonicalName) ? label.slice(canonicalName.length) : label;
          label = label.replaceAll(/^[\s\-–—(]+|[)\s]+$/gu, "");
        }
        return [s.id, label];
      }),
  );

  return { labels, names, submitters: buildSourceSubmitters(sources) };
}

export interface DeduplicatedSourceImage {
  candidatePrintingId: string;
  url: string;
  source: string;
}

export function deduplicateSourceImages(
  sources: CandidatePrintingResponse[],
  providerLabels: Record<string, string>,
): DeduplicatedSourceImage[] {
  return [
    ...sources
      .filter((ps) => ps.imageUrl)
      .reduce((acc, ps) => {
        const url = ps.imageUrl as string;
        const src = providerLabels[ps.candidateCardId] ?? "unknown";
        const existing = acc.get(url);
        if (existing) {
          if (!existing.source.split(", ").includes(src)) {
            existing.source += `, ${src}`;
          }
        } else {
          acc.set(url, { candidatePrintingId: ps.id, url, source: src });
        }
        return acc;
      }, new Map<string, DeduplicatedSourceImage>())
      .values(),
  ];
}

/**
 * Mirrors findPrintingArtFallback's catalog rule; only active, rehosted images
 * count, since an external-only image is not servable on the site.
 */
export function findDerivedArtPrinting(
  printing: AdminPrintingResponse,
  printings: readonly AdminPrintingResponse[],
  printingImages: readonly AdminPrintingImageResponse[],
): AdminPrintingResponse | null {
  const candidates = printings.map((p) => ({
    printingId: p.id,
    side: p.side,
    pairedSide: p.pairedFace ? { cardId: p.pairedFace.cardId } : undefined,
    cardId: p.cardId,
    language: p.language,
    canonicalRank: p.canonicalRank,
    setId: p.setId,
    shortCode: p.shortCode,
    rarity: p.rarity,
    artVariant: p.artVariant,
    isSigned: p.isSigned,
    isOvernumbered: p.isOvernumbered,
    finish: p.finish,
    size: p.size,
    markers: p.markerSlugs.map((slug) => ({ id: slug, slug, label: slug, description: null })),
    images: imagesOnSide(printingImages, p)
      .filter((img) => img.isActive && img.rehostedUrl !== null)
      .map((img) => ({ imageId: img.imageFileId })),
  }));
  const subject = candidates.find(
    (candidate) => candidate.printingId === printing.id && candidate.side === printing.side,
  );
  if (!subject) {
    return null;
  }
  const source = findPrintingArtFallback(subject, candidates)?.printing;
  return source
    ? (printings.find((p) => p.id === source.printingId && p.side === source.side) ?? null)
    : null;
}

export function sortByProviderOrder(providerSettings: ProviderSettingResponse[]) {
  const settingsMap = new Map(providerSettings.map((s) => [s.provider, s]));
  return (aLabel: string, bLabel: string) => {
    const aOrder = settingsMap.get(aLabel)?.sortOrder ?? 0;
    const bOrder = settingsMap.get(bLabel)?.sortOrder ?? 0;
    if (aOrder !== bOrder) {
      return aOrder - bOrder;
    }
    return aLabel.localeCompare(bLabel);
  };
}

// cardFieldsSchema minus id (collected separately); pre-seeding stays limited to
// these so Active never fills with fields the accept endpoint would strip.
const ACCEPT_CARD_FIELD_KEYS = new Set(
  Object.keys(cardFieldsSchema.shape).filter((key) => key !== "id"),
);

/**
 * Before enum lists load, `labeledOptions` is an empty but truthy array, so
 * validating against it would wrongly reject every value.
 */
function hasDropdownOptions(field: FieldDef): boolean {
  return (field.options?.length ?? 0) > 0 || (field.labeledOptions?.length ?? 0) > 0;
}

/** A required key stays visible even when every source agrees: a blank one
 *  could not be filled in otherwise. */
export function foldedFieldKeys<TKey extends string>(
  fields: readonly FieldDef<TKey>[],
  rows: readonly CandidateSpreadsheetRow[],
  activeRow: Record<string, unknown> | null,
  normalizeCandidate?: (fieldKey: string, value: unknown) => unknown,
  requiredKeys?: readonly string[],
): Set<string> {
  const folded = new Set<string>();
  for (const field of fields) {
    if (field.alwaysVisible || requiredKeys?.includes(field.key)) {
      continue;
    }
    if (field.collapsible) {
      folded.add(field.key);
      continue;
    }
    if (rows.length === 0) {
      continue;
    }
    const activeValue = activeRow ? activeRow[field.key] : null;
    const disagrees = rows.some((row) => {
      const value = candidateFieldValue(row, field.key);
      if (!hasFieldValue(value)) {
        return false;
      }
      // An unusable value has to stay on screen even though it is never applied.
      if (hasDropdownOptions(field) && !isValidOption(field, value)) {
        return true;
      }
      const normalized = normalizeCandidate ? normalizeCandidate(field.key, value) : value;
      return JSON.stringify(normalized) !== JSON.stringify(activeValue);
    });
    if (!disagrees) {
      folded.add(field.key);
    }
  }
  return folded;
}

export interface UnknownOptionValue {
  field: string;
  label: string;
  provider: string;
  value: string;
}

/** The pre-seed drops these, so nothing else would report them. */
export function unknownOptionValues(
  candidates: readonly CandidatePrintingResponse[],
  fields: readonly FieldDef[],
  providerLabels: Record<string, string>,
): UnknownOptionValue[] {
  const seen = new Set<string>();
  const found: UnknownOptionValue[] = [];
  for (const field of fields) {
    if (field.readOnly || !hasDropdownOptions(field)) {
      continue;
    }
    for (const candidate of candidates) {
      const value = candidateFieldValue(candidate, field.key);
      if (!hasFieldValue(value) || isValidOption(field, value)) {
        continue;
      }
      const provider = providerLabels[candidate.candidateCardId] ?? "";
      const key = `${field.key}:${provider}:${String(value)}`;
      if (seen.has(key)) {
        continue;
      }
      seen.add(key);
      found.push({ field: field.key, label: field.label, provider, value: String(value) });
    }
  }
  return found;
}

export function buildPreseededActiveCard(
  sources: readonly CandidateCardResponse[],
  fields: readonly FieldDef[],
  providerSettings: readonly ProviderSettingResponse[],
): Record<string, unknown> {
  const settingsMap = new Map(providerSettings.map((s) => [s.provider, s]));
  const sorted = sources.toSorted((a, b) => {
    const aOrder = settingsMap.get(a.provider)?.sortOrder ?? 0;
    const bOrder = settingsMap.get(b.provider)?.sortOrder ?? 0;
    if (aOrder !== bOrder) {
      return aOrder - bOrder;
    }
    return a.provider.localeCompare(b.provider);
  });

  const seed: Record<string, unknown> = {};
  for (const field of fields) {
    if (field.readOnly || !ACCEPT_CARD_FIELD_KEYS.has(field.key)) {
      continue;
    }
    for (const source of sorted) {
      const value = candidateFieldValue(source, field.key);
      if (!hasFieldValue(value)) {
        continue;
      }
      if (hasDropdownOptions(field) && !isValidOption(field, value)) {
        continue;
      }
      seed[field.key] = value;
      break;
    }
  }
  return seed;
}

export function hasRequiredPrintingFields(printing: Record<string, unknown>): boolean {
  return REQUIRED_ACCEPT_PRINTING_FIELDS.every((field) => hasFieldValue(printing[field]));
}

export function buildPreseededActivePrinting(
  candidates: readonly CandidatePrintingResponse[],
  fields: readonly FieldDef[],
  providerSettings: readonly ProviderSettingResponse[],
  providerLabels: Record<string, string>,
  setReleaseYears: Record<string, number>,
): Record<string, unknown> {
  const settingsMap = new Map(providerSettings.map((s) => [s.provider, s]));
  const providerOf = (candidate: CandidatePrintingResponse): string =>
    providerLabels[candidate.candidateCardId] ?? "";
  const sorted = candidates.toSorted((a, b) => {
    const providerA = providerOf(a);
    const providerB = providerOf(b);
    const aOrder = settingsMap.get(providerA)?.sortOrder ?? 0;
    const bOrder = settingsMap.get(providerB)?.sortOrder ?? 0;
    if (aOrder !== bOrder) {
      return aOrder - bOrder;
    }
    return providerA.localeCompare(providerB);
  });

  const seed: Record<string, unknown> = {};
  for (const field of fields) {
    if (field.readOnly) {
      continue;
    }
    for (const source of sorted) {
      const value = candidateFieldValue(source, field.key);
      if (!hasFieldValue(value)) {
        continue;
      }
      if (hasDropdownOptions(field) && !isValidOption(field, value)) {
        continue;
      }
      seed[field.key] = value;
      break;
    }
  }

  const finishField = fields.find((field) => field.key === "finish");
  const inferredFinish = hasFieldValue(seed.finish)
    ? null
    : resolveFinish(null, typeof seed.rarity === "string" ? seed.rarity : null);
  if (
    inferredFinish !== null &&
    (finishField === undefined ||
      !hasDropdownOptions(finishField) ||
      isValidOption(finishField, inferredFinish))
  ) {
    seed.finish = inferredFinish;
  }

  // Image: only from a favorited provider, so accepting sets a favorite image as
  // the main image (and never a non-favorite one).
  const favoriteProviders = new Set(
    providerSettings.filter((s) => s.isFavorite).map((s) => s.provider),
  );
  for (const source of sorted) {
    if (!favoriteProviders.has(providerOf(source))) {
      continue;
    }
    if (hasFieldValue(source.imageUrl)) {
      seed.imageUrl = source.imageUrl;
      break;
    }
  }

  // Printed year: fall back to the set's release year when no source supplied
  // one. Sets reach each language on their own date, so the printing's own
  // language wins; the set's earliest release is the fallback.
  if (!hasFieldValue(seed.printedYear) && typeof seed.setId === "string") {
    const year = setReleaseYear(
      setReleaseYears,
      seed.setId,
      typeof seed.language === "string" ? seed.language : undefined,
    );
    if (year !== undefined) {
      seed.printedYear = year;
    }
  }

  return seed;
}

export function buildPrintingNormalizer(
  setTotals: Record<string, number>,
  candidateSetSlug?: string | null,
  costKeywords: readonly string[] = [],
): (fieldKey: string, value: unknown) => unknown {
  const printedTotal = candidateSetSlug ? (setTotals[candidateSetSlug] ?? null) : null;
  return (fieldKey: string, value: unknown): unknown =>
    normalizeProvidedPrintingValue(fieldKey, value, { costKeywords, printedTotal });
}
