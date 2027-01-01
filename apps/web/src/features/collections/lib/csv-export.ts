import { legendDisplayName } from "@openrift/shared/card-name";
import { conditionShortCode } from "@openrift/shared/condition-codes";
import { escapeCsvField } from "@openrift/shared/csv";
import type { LabelMap } from "@openrift/shared/enum-label";
import { enumLabel, labelMap } from "@openrift/shared/enum-label";
import { formatDay } from "@openrift/shared/format-date";
import { straightenApostrophes } from "@openrift/shared/strings";
import type { CopyLink, CopyResponse } from "@openrift/shared/types/api/collection";
import type { Printing } from "@openrift/shared/types/catalog";
import { WellKnown, isAlwaysFoilRarity, isFoilFinish } from "@openrift/shared/well-known";

import type { StackedEntry } from "@/features/collections/lib/stacked-entry";
import { stackCardName, withoutProxies } from "@/features/collections/lib/stacked-entry";
import { csvLanguageName } from "@/lib/csv-language-names";
import type { DownloadName } from "@/lib/download";
import { downloadFilename } from "@/lib/download";

export interface CsvExportLabels {
  sets: LabelMap;
  rarities: LabelMap;
  conditions: LabelMap;
  graders: LabelMap;
}

export function csvExportLabels(
  sets: readonly { slug: string; name: string }[],
  labels: {
    rarities: LabelMap;
    conditions: LabelMap;
    graders: LabelMap;
  },
): CsvExportLabels {
  return {
    sets: labelMap(sets.map((set) => ({ slug: set.slug, label: set.name }))),
    rarities: labels.rarities,
    conditions: labels.conditions,
    graders: labels.graders,
  };
}

const HEADERS = [
  "Card ID",
  "Card Name",
  "Rarity",
  "Type",
  "Domain",
  "Finish",
  "Art Variant",
  "Overnumbered",
  "Promo",
  "Language",
  "Quantity",
  "Condition",
  "Grader",
  "Grade",
  "Altered",
  "Proxy",
  "Public Notes",
  "Private Notes",
  "Links",
  "OpenRift ID",
] as const;

/** Piltover Archive column order, matching its CSV export and our import parser. */
const PILTOVER_HEADERS = [
  "Variant Number",
  "Card Name",
  "Set",
  "Set Prefix",
  "Rarity",
  "Variant Type",
  "Variant Label",
  "Foil",
  "Quantity",
  "Language",
  "Condition",
  "Grading Company",
  "Grading Value",
  "Grading Label",
  "Notes",
] as const;

interface MetadataGroup {
  quantity: number;
  copy: CopyResponse | undefined;
}

function groupStackByMetadata(
  copyIds: readonly string[],
  copiesById?: ReadonlyMap<string, CopyResponse>,
): MetadataGroup[] {
  if (!copiesById) {
    return [{ quantity: copyIds.length, copy: undefined }];
  }
  const groups = new Map<string, MetadataGroup>();
  for (const copyId of copyIds) {
    const copy = copiesById.get(copyId);
    const key = copy
      ? JSON.stringify([
          copy.condition,
          copy.grader,
          copy.grade,
          copy.isAltered,
          copy.isProxy,
          copy.notesPublic,
          copy.notesPrivate,
          copy.links,
        ])
      : "";
    const existing = groups.get(key);
    if (existing) {
      existing.quantity++;
    } else {
      groups.set(key, { quantity: 1, copy });
    }
  }
  return [...groups.values()];
}

/**
 * Encodes as `url|label` entries joined by `; `, stripping pipes and
 * semicolons from labels so the encoding stays parseable on import.
 */
function encodeLinks(links: readonly CopyLink[]): string {
  return links
    .map((link) =>
      link.label ? `${link.url}|${link.label.replaceAll(/[|;]/gu, " ").trim()}` : link.url,
    )
    .join("; ");
}

type RowCopy = Pick<
  CopyResponse,
  | "condition"
  | "grader"
  | "grade"
  | "isAltered"
  | "isProxy"
  | "notesPublic"
  | "notesPrivate"
  | "links"
>;

export interface OpenRiftCsvRow {
  /** One side stands for the whole printing. */
  stack: Pick<StackedEntry, "printing" | "sides">;
  /** Any version of the card is meant, so only its name is written. */
  isAnyVersion?: boolean;
  quantity: number;
  copy?: Partial<RowCopy>;
  /** Written only with `hasPrices`. */
  price?: string;
  /** Written only with `hasPlayers`. */
  players?: number;
}

function openRiftFields({ stack, isAnyVersion, quantity, copy }: OpenRiftCsvRow): string[] {
  const { printing } = stack;
  const version = (value: string) => (isAnyVersion === true ? "" : value);
  return [
    version(printing.shortCode),
    straightenApostrophes(stackCardName({ printingId: "", copyIds: [], ...stack })),
    version(printing.rarity),
    printing.card.types.join(" / "),
    printing.card.domains.join(" / "),
    version(printing.finish),
    version(printing.artVariant),
    version(printing.isOvernumbered ? "Yes" : ""),
    version(printing.markers.map((marker) => marker.slug).join("+")),
    version(printing.language),
    String(quantity),
    copy?.condition ?? "",
    copy?.grader ?? "",
    copy?.grade === undefined || copy.grade === null ? "" : String(copy.grade),
    copy?.isAltered ? "Yes" : "",
    copy?.isProxy ? "Yes" : "",
    copy?.notesPublic ?? "",
    copy?.notesPrivate ?? "",
    encodeLinks(copy?.links ?? []),
    version(printing.printingId),
  ];
}

/** The one writer of the OpenRift format (docs/export.md), for collections, lists and stores. */
export function writeOpenRiftCsv(
  rows: readonly OpenRiftCsvRow[],
  options: { hasPrices?: boolean; hasPlayers?: boolean; separator?: string } = {},
): string {
  const { hasPrices = false, hasPlayers = false, separator = "," } = options;
  const lines: string[][] = [
    [...HEADERS, ...(hasPrices ? ["Price"] : []), ...(hasPlayers ? ["Players"] : [])],
    ...rows.map((row) => [
      ...openRiftFields(row),
      ...(hasPrices ? [row.price ?? ""] : []),
      ...(hasPlayers ? [String(row.players ?? "")] : []),
    ]),
  ];
  return lines
    .map((line) => line.map((field) => escapeCsvField(field, separator)).join(separator))
    .join("\n");
}

export function generateExportCSV(
  stacks: StackedEntry[],
  copiesById?: ReadonlyMap<string, CopyResponse>,
): string {
  return writeOpenRiftCsv(
    stacks.flatMap((stack) =>
      groupStackByMetadata(stack.copyIds, copiesById).map(({ quantity, copy }) => ({
        stack,
        quantity,
        copy,
      })),
    ),
  );
}

const PROMO_MARKER = "promo";

function piltoverVariantType(printing: Printing): string {
  if (printing.isOvernumbered) {
    return "Overnumbered";
  }
  if (printing.markers.some((marker) => marker.slug === PROMO_MARKER)) {
    return "Promo";
  }
  if (printing.artVariant === WellKnown.artVariant.ALTART) {
    return "Alt Art";
  }
  if (printing.artVariant === WellKnown.artVariant.ULTIMATE) {
    return "Ultimate";
  }
  return "Standard";
}

/**
 * Piltover's Variant Label is editorial text that mixes several attributes
 * under no single rule, so it can't be reconstructed; this writes the closest
 * equivalent our data supports.
 */
function piltoverVariantLabel(printing: Printing, variantType: string): string {
  const markerLabels = printing.markers.map((marker) => marker.label).join(" ");
  const base = variantType === "Promo" && markerLabels ? markerLabels : variantType;
  return printing.isSigned ? `${base} Signed` : base;
}

/**
 * `Grading Label` is left blank: it is Piltover's own rendering of company
 * plus value ("PSA 9 MINT"), and no grade-name table of ours would stay right.
 */
export function generatePiltoverArchiveCSV(
  stacks: StackedEntry[],
  labels: CsvExportLabels,
  copiesById?: ReadonlyMap<string, CopyResponse>,
): string {
  const lines: string[] = [PILTOVER_HEADERS.join(",")];

  for (const stack of stacks) {
    const { printing } = stack;
    const variantType = piltoverVariantType(printing);
    const identity = [
      printing.shortCode,
      straightenApostrophes(legendDisplayName(printing.card)),
      enumLabel(labels.sets, printing.setSlug),
      printing.shortCode.split("-")[0] ?? "",
      enumLabel(labels.rarities, printing.rarity),
      variantType,
      piltoverVariantLabel(printing, variantType),
      // Their format knows only foil or not; metal and metal-deluxe are foil to them.
      printing.finish === WellKnown.finish.NORMAL ? "false" : "true",
    ];

    for (const group of groupStackByMetadata(stack.copyIds, copiesById)) {
      const copy = group.copy;
      const grader = copy?.grader ?? null;
      const grade = copy?.grade ?? null;
      const graded = grader !== null && grade !== null;
      const condition = graded ? null : (copy?.condition ?? null);
      const row = [
        ...identity,
        String(group.quantity),
        csvLanguageName(printing.language),
        condition === null ? "" : enumLabel(labels.conditions, condition),
        graded ? enumLabel(labels.graders, grader) : "",
        graded ? String(grade) : "",
        "",
        copy?.notesPublic ?? "",
      ].map((field) => escapeCsvField(field));
      lines.push(row.join(","));
    }
  }

  return lines.join("\n");
}

/** RiftMana column order, matching its CSV export and our import parser. */
const RIFTMANA_HEADERS = [
  "Normal Qty",
  "Foil Qty",
  "Card Name",
  "Card ID",
  "Set",
  "Color",
  "Rarity",
  "Normal Price",
  "Foil Price",
  "Normal Condition",
  "Foil Condition",
  "Notes",
  "Language",
] as const;

/**
 * Copies without a recorded condition are left out of the cell; the importer
 * pools any quantity the encoding doesn't cover into a condition-less entry.
 */
function encodeRiftManaConditions(groups: readonly MetadataGroup[]): string {
  const byCode = new Map<string, number>();
  for (const group of groups) {
    const slug = group.copy?.condition;
    if (!slug) {
      continue;
    }
    const code = conditionShortCode(slug);
    byCode.set(code, (byCode.get(code) ?? 0) + group.quantity);
  }
  return [...byCode.entries()].map(([code, quantity]) => `${code}:${quantity}`).join(";");
}

/**
 * Always-foil rarities (rare/epic/showcase) go in the normal/standard column;
 * both RiftMana and RiftCore infer foil from rarity, so the round trip holds.
 */
function belongsInFoilColumn(printing: StackedEntry["printing"]): boolean {
  return isFoilFinish(printing.finish) && !isAlwaysFoilRarity(printing.rarity);
}

interface RiftManaRow {
  cardName: string;
  cardId: string;
  set: string;
  color: string;
  rarity: string;
  language: string;
  normalQty: number;
  foilQty: number;
  normalGroups: MetadataGroup[];
  foilGroups: MetadataGroup[];
}

/**
 * Promo printings get RiftMana's `-p` suffix; the specific promo type is
 * lost, since the format only knows "promo".
 */
export function generateRiftManaCSV(
  stacks: StackedEntry[],
  labels: CsvExportLabels,
  copiesById?: ReadonlyMap<string, CopyResponse>,
): string {
  const rows = new Map<string, RiftManaRow>();

  for (const stack of stacks) {
    const { printing } = stack;
    const cardId = printing.markers.length > 0 ? `${printing.shortCode}-p` : printing.shortCode;
    const key = `${cardId}::${printing.language}`;
    let row = rows.get(key);
    if (!row) {
      row = {
        cardName: straightenApostrophes(legendDisplayName(printing.card)),
        cardId,
        set: enumLabel(labels.sets, printing.setSlug),
        color: printing.card.domains.join(" / "),
        rarity: enumLabel(labels.rarities, printing.rarity),
        language: csvLanguageName(printing.language),
        normalQty: 0,
        foilQty: 0,
        normalGroups: [],
        foilGroups: [],
      };
      rows.set(key, row);
    }
    const groups = groupStackByMetadata(stack.copyIds, copiesById);
    if (belongsInFoilColumn(printing)) {
      row.foilQty += stack.copyIds.length;
      row.foilGroups.push(...groups);
    } else {
      row.normalQty += stack.copyIds.length;
      row.normalGroups.push(...groups);
    }
  }

  const lines: string[] = [RIFTMANA_HEADERS.join(",")];
  for (const row of rows.values()) {
    lines.push(
      [
        String(row.normalQty),
        String(row.foilQty),
        row.cardName,
        row.cardId,
        row.set,
        row.color,
        row.rarity,
        "",
        "",
        encodeRiftManaConditions(row.normalGroups),
        encodeRiftManaConditions(row.foilGroups),
        "",
        row.language,
      ]
        .map((field) => escapeCsvField(field))
        .join(","),
    );
  }
  return lines.join("\n");
}

/** RiftCore column order, matching its CSV export and our import parser. */
const RIFTCORE_HEADERS = [
  "Card ID",
  "Card Name",
  "Set",
  "Card Number",
  "Type",
  "Rarity",
  "Domain",
  "Standard Qty",
  "Foil Qty",
  "Proving Grounds Qty",
  "Total Qty",
] as const;

/**
 * RiftCore's Card ID spelling: uppercase art modifier ("OGN-030a" →
 * "OGN-030A") and "S" for our "*" ("OGN-123*" → "OGN-123S").
 */
function riftCoreCardId(shortCode: string): string {
  const match = /^(?<set>[A-Z][A-Z0-9]{2})-(?<code>[A-Z0-9]{3})(?<modifier>[a-z*]?)$/u.exec(
    shortCode,
  );
  if (!match) {
    return shortCode;
  }
  const [, setPrefix, cardNumber, rawModifier] = match;
  if (setPrefix === undefined || cardNumber === undefined || rawModifier === undefined) {
    return shortCode;
  }
  const modifier = rawModifier === "*" ? "S" : rawModifier.toUpperCase();
  return `${setPrefix}-${cardNumber}${modifier}`;
}

interface RiftCoreRow {
  cardId: string;
  cardName: string;
  set: string;
  cardNumber: string;
  type: string;
  rarity: string;
  domain: string;
  standardQty: number;
  foilQty: number;
}

/**
 * The format carries no language, condition, or promo information, so
 * printings of the same card in different languages merge into one row.
 */
export function generateRiftCoreCSV(stacks: StackedEntry[], labels: CsvExportLabels): string {
  const rows = new Map<string, RiftCoreRow>();

  for (const stack of stacks) {
    const { printing } = stack;
    const cardId = riftCoreCardId(printing.shortCode);
    let row = rows.get(cardId);
    if (!row) {
      row = {
        cardId,
        cardName: straightenApostrophes(legendDisplayName(printing.card)),
        set: enumLabel(labels.sets, printing.setSlug),
        cardNumber: printing.shortCode.split("-")[1] ?? "",
        type: printing.card.types.join(" / "),
        rarity: enumLabel(labels.rarities, printing.rarity),
        domain: printing.card.domains.join(" / "),
        standardQty: 0,
        foilQty: 0,
      };
      rows.set(cardId, row);
    }
    if (belongsInFoilColumn(printing)) {
      row.foilQty += stack.copyIds.length;
    } else {
      row.standardQty += stack.copyIds.length;
    }
  }

  const lines: string[] = ["RIFTCORE COLLECTION EXPORT", RIFTCORE_HEADERS.join(",")];
  for (const row of rows.values()) {
    lines.push(
      [
        row.cardId,
        row.cardName,
        row.set,
        row.cardNumber,
        row.type,
        row.rarity,
        row.domain,
        String(row.standardQty),
        String(row.foilQty),
        "0",
        String(row.standardQty + row.foilQty),
      ]
        .map((field) => escapeCsvField(field))
        .join(","),
    );
  }
  return lines.join("\n");
}

function ownedStacks(
  stacks: StackedEntry[],
  copiesById: ReadonlyMap<string, CopyResponse> | undefined,
): StackedEntry[] {
  return copiesById ? withoutProxies(stacks, copiesById) : stacks;
}

export type CsvExportFormat = "openrift" | "piltover" | "riftmana" | "riftcore";

export const CSV_EXPORT_FORMATS: Record<
  CsvExportFormat,
  {
    label: string;
    filenamePrefix: string;
    generate: (
      stacks: StackedEntry[],
      labels: CsvExportLabels,
      copiesById?: ReadonlyMap<string, CopyResponse>,
    ) => string;
  }
> = {
  openrift: {
    label: "OpenRift CSV",
    filenamePrefix: "openrift",
    generate: (stacks, _labels, copiesById) => generateExportCSV(stacks, copiesById),
  },
  piltover: {
    label: "Piltover Archive CSV",
    filenamePrefix: "piltover",
    generate: (stacks, labels, copiesById) =>
      generatePiltoverArchiveCSV(ownedStacks(stacks, copiesById), labels, copiesById),
  },
  riftmana: {
    label: "RiftMana CSV",
    filenamePrefix: "riftmana",
    generate: (stacks, labels, copiesById) =>
      generateRiftManaCSV(ownedStacks(stacks, copiesById), labels, copiesById),
  },
  riftcore: {
    label: "RiftCore CSV",
    filenamePrefix: "riftcore",
    generate: (stacks, labels, copiesById) =>
      generateRiftCoreCSV(ownedStacks(stacks, copiesById), labels),
  },
};

export function csvExportFilename(format: CsvExportFormat, name: DownloadName): string {
  const slug = downloadFilename(name);
  const date = formatDay(new Date());
  return `${CSV_EXPORT_FORMATS[format].filenamePrefix}-${slug}-${date}.csv`;
}
