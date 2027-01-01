import type {
  StoreListSkipReason,
  StoreListSyncResult,
  StoreListsResponse,
} from "@openrift/shared/types/api/store-cards";

import type { Repos, Transact } from "../../../deps.js";
import { badRequest } from "../../../errors.js";
import type { StoreAccount } from "../repositories/store-accounts.js";
import type { VersionRow } from "../repositories/store-list-sync.js";
import type { BuyImportLine } from "./store-cards.js";
import { importBuying, importSelling } from "./store-cards.js";

/** A version as a store's own system names it. */
export interface CardRef {
  id?: string;
  card?: string;
  finish?: string;
  language?: string;
  artVariant?: string;
  promo?: readonly string[];
}

export interface SentSellLine extends CardRef {
  condition: string | null;
  priceCents: number | null;
  quantity: number;
}

export interface SentBuyLine extends CardRef {
  anyVersion?: boolean;
  priceCents: number | null;
  quantity: number;
}

type Skipped = StoreListSyncResult["skipped"];
type SyncScope = "all" | "sent-lines";
type Found<T> = { value: T } | { reason: StoreListSkipReason };

interface Versions {
  byId: ReadonlyMap<string, VersionRow>;
  byCode: ReadonlyMap<string, VersionRow[]>;
}

const code = (value: string) => value.trim().toUpperCase();

async function loadVersions(repos: Repos, refs: readonly CardRef[]): Promise<Versions> {
  const [byId, byCode] = await Promise.all([
    repos.storeListSync.versionsById(refs.flatMap((ref) => ref.id?.toLowerCase() ?? [])),
    repos.storeListSync.versionsByCode(
      refs.flatMap((ref) =>
        ref.id === undefined && ref.card !== undefined ? [code(ref.card)] : [],
      ),
    ),
  ]);
  return {
    byId: new Map(byId.map((row) => [row.printingId, row])),
    byCode: Map.groupBy(byCode, (row) => code(row.shortCode)),
  };
}

function sameMarkers(row: VersionRow, promo: readonly string[]): boolean {
  const wanted = new Set(promo.map((slug) => slug.trim().toLowerCase()));
  return (
    row.markerSlugs.length === wanted.size && row.markerSlugs.every((slug) => wanted.has(slug))
  );
}

function prefer(rows: VersionRow[], isUsual: (row: VersionRow) => boolean): VersionRow[] {
  const usual = rows.filter((row) => isUsual(row));
  return usual.length > 0 ? usual : rows;
}

/**
 * The one version a reference names. Where the sent fields fit several, the unsigned one with
 * the regular art in standard size is meant.
 */
function versionOf(ref: CardRef, versions: Versions): Found<VersionRow> {
  if (ref.id !== undefined) {
    const row = versions.byId.get(ref.id.toLowerCase());
    return row === undefined ? { reason: "unknown-card" } : { value: row };
  }
  const artVariant = ref.artVariant?.trim().toLowerCase();
  const fitting = (versions.byCode.get(code(ref.card ?? "")) ?? []).filter(
    (row) =>
      row.finish === ref.finish?.trim().toLowerCase() &&
      row.language === code(ref.language ?? "") &&
      (artVariant === undefined || row.artVariant === artVariant) &&
      sameMarkers(row, ref.promo ?? []),
  );
  const matches = [
    (row: VersionRow) => !row.isSigned,
    (row: VersionRow) => row.artVariant === "normal",
    (row: VersionRow) => row.size === "standard",
  ].reduce((rows, isUsual) => prefer(rows, isUsual), fitting);
  const [match] = matches;
  if (match === undefined) {
    return { reason: "unknown-card" };
  }
  return matches.length > 1 ? { reason: "several-versions" } : { value: match };
}

function cardOf(ref: CardRef, versions: Versions): Found<string> {
  if (ref.id !== undefined) {
    const row = versions.byId.get(ref.id.toLowerCase());
    return row === undefined ? { reason: "unknown-card" } : { value: row.cardId };
  }
  const cardIds = new Set(
    (versions.byCode.get(code(ref.card ?? "")) ?? []).map((row) => row.cardId),
  );
  const [cardId] = cardIds;
  if (cardId === undefined) {
    return { reason: "unknown-card" };
  }
  return cardIds.size > 1 ? { reason: "several-versions" } : { value: cardId };
}

const NAMED_LINES_MAX = 50;

/**
 * Splits the sent lines into those that can be applied and the positions of the rest. A replace
 * with a line that cannot be placed is refused whole: its card would leave the list unasked.
 */
function resolve<Sent, Line>(
  sent: readonly Sent[],
  scope: SyncScope,
  toLine: (line: Sent) => Found<Line>,
): { lines: Line[]; skipped: Skipped } {
  const lines: Line[] = [];
  const skipped: Skipped = [];
  for (const [index, line] of sent.entries()) {
    const found = toLine(line);
    if ("reason" in found) {
      skipped.push({ line: index + 1, reason: found.reason });
    } else {
      lines.push(found.value);
    }
  }
  if (scope === "all" && skipped.length > 0) {
    const named = skipped
      .slice(0, NAMED_LINES_MAX)
      .map(({ line, reason }) => `${line} (${reason})`)
      .join(", ");
    const more =
      skipped.length > NAMED_LINES_MAX ? ` and ${skipped.length - NAMED_LINES_MAX} more` : "";
    throw badRequest(`Nothing was changed. Lines that could not be placed: ${named}${more}`);
  }
  return { lines, skipped };
}

export async function syncSelling(
  { repos, transact }: { repos: Repos; transact: Transact },
  account: StoreAccount,
  sent: readonly SentSellLine[],
  scope: SyncScope,
): Promise<StoreListSyncResult> {
  const [versions, enums] = await Promise.all([loadVersions(repos, sent), repos.enums.all()]);
  const conditions = new Set(enums.conditions.map((row) => row.slug));
  const { lines, skipped } = resolve(sent, scope, (line) => {
    const condition = line.condition?.trim().toLowerCase() ?? null;
    if (condition !== null && !conditions.has(condition)) {
      return { reason: "unknown-condition" };
    }
    const version = versionOf(line, versions);
    return "reason" in version
      ? version
      : {
          value: {
            printingId: version.value.printingId,
            condition,
            priceCents: line.priceCents,
            quantity: line.quantity,
          },
        };
  });
  const result = await importSelling(transact, account, "replace", lines, undefined, undefined, {
    onlySentLines: scope === "sent-lines",
    keepsRequested: true,
  });
  return { ...result, skipped };
}

export async function syncBuying(
  { repos, transact }: { repos: Repos; transact: Transact },
  account: StoreAccount,
  sent: readonly SentBuyLine[],
  scope: SyncScope,
): Promise<StoreListSyncResult> {
  const versions = await loadVersions(repos, sent);
  const { lines, skipped } = resolve(sent, scope, (line): Found<BuyImportLine> => {
    const { priceCents, quantity } = line;
    if (line.anyVersion === true) {
      const card = cardOf(line, versions);
      return "reason" in card
        ? card
        : { value: { target: { kind: "card", cardId: card.value }, priceCents, quantity } };
    }
    const version = versionOf(line, versions);
    return "reason" in version
      ? version
      : {
          value: {
            target: { kind: "printing", printingId: version.value.printingId },
            priceCents,
            quantity,
          },
        };
  });
  const result = await importBuying(transact, account, "replace", lines, undefined, {
    onlySentLines: scope === "sent-lines",
  });
  return { ...result, held: 0, skipped };
}

function versionFields(row: VersionRow) {
  return {
    id: row.printingId,
    finish: row.finish,
    language: row.language,
    artVariant: row.artVariant,
    promo: row.markerSlugs,
  };
}

export async function readStoreLists(
  repos: Repos,
  account: StoreAccount,
  storeName: string,
): Promise<StoreListsResponse> {
  const { storeAccounts, storeListSync } = repos;
  const [currency, selling, buying, reserved] = await Promise.all([
    storeAccounts.currencyOf(account),
    storeAccounts.selling(account),
    storeAccounts.buying(account),
    storeListSync.reservedCopyIds(account),
  ]);
  const [rows, codes] = await Promise.all([
    storeListSync.versionsById([
      ...selling.map((row) => row.printingId),
      ...buying.flatMap((row) => row.printingId ?? []),
    ]),
    storeListSync.codeOfCards(buying.map((row) => row.cardId)),
  ]);
  const versions = new Map(rows.map((row) => [row.printingId, row]));
  return {
    store: storeName,
    currency: currency === "USD" ? "USD" : "EUR",
    selling: selling.flatMap((row) => {
      const version = versions.get(row.printingId);
      return version === undefined
        ? []
        : [
            {
              card: version.shortCode,
              ...versionFields(version),
              condition: row.condition,
              priceCents: row.priceCents,
              quantity: row.copyIds.length,
              reserved: row.copyIds.filter((id) => reserved.has(id)).length,
            },
          ];
    }),
    buying: buying.flatMap((row) => {
      const version = row.printingId === null ? undefined : versions.get(row.printingId);
      const card = version?.shortCode ?? codes.get(row.cardId);
      return card === undefined
        ? []
        : [
            {
              card,
              version: version === undefined ? null : versionFields(version),
              priceCents: row.priceCents,
              quantity: row.quantity,
            },
          ];
    }),
  };
}
