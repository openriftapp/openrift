import { setTimeout as sleep } from "node:timers/promises";

import { todayUtc } from "@openrift/shared/format-date";
import type { Logger } from "@openrift/shared/logger";
import { skuKey } from "@openrift/shared/marketplace-sku-key";
import { headlinePrice } from "@openrift/shared/price-headline";
import type { PriceRefreshResponse } from "@openrift/shared/types/api/admin";
import { WellKnown } from "@openrift/shared/well-known";

import type { Repos } from "../../../../deps.js";
import type { Fetch } from "../../../../io.js";
import { fetchJson } from "../../../../lib/http.js";
import type { StagingRow } from "../../lib/marketplace-configs.js";
import type { LoadedIgnoredKeys } from "../../repositories/price-refresh.js";
import type { CrossRefCandidate } from "./cross-ref-match.js";
import { refreshFetchedPrices } from "./finish.js";
import { PRICE_FETCH_RETRIES } from "./types.js";
import type { GroupRow } from "./types.js";

const CT_API_BASE = "https://api.cardtrader.com/api/v2";
const CT_GAME_ID = 22; // Riftbound
const CT_SINGLES_CATEGORY = 258;
const FETCH_TIMEOUT_MS = 30_000;
// CardTrader allows 10 requests per second per token.
const CT_REQUEST_SPACING_MS = 110;

interface CtExpansion {
  id: number;
  game_id: number;
  code: string;
  name: string;
}

interface CtBlueprint {
  id: number;
  name: string;
  category_id: number;
  expansion_id: number;
  card_market_ids: number[];
  tcg_player_id: number | null;
}

interface CtMarketplaceProduct {
  blueprint_id: number;
  name_en: string;
  price_cents: number;
  price_currency: string;
  /** Number of copies sold together at price_cents; >1 means it's a bundle, not a single. */
  bundle_size?: number;
  /** Seller has paused the shop; listing is visible but not purchasable. */
  on_vacation?: boolean;
  user?: {
    /** Seller participates in CardTrader Zero (hub-eligible listings). */
    can_sell_via_hub?: boolean;
  };
  properties_hash?: {
    /** CardTrader condition string, e.g. "Near Mint", "Lightly Played". */
    condition?: string;
    riftbound_foil?: boolean;
    riftbound_language?: string;
  };
}

interface CtPrice {
  blueprintId: number;
  name: string;
  finish: string;
  language: string;
  /** Lowest asking price across all eligible sellers. */
  minPriceCents: number;
  /** Lowest asking price among CardTrader Zero (hub-eligible) sellers, if any. */
  minZeroPriceCents: number | null;
}

/**
 * Normalize CardTrader's language codes to the form stored on
 * `printings.language`. CardTrader uses `zh-CN` for Simplified Chinese; our
 * printings use Riot's printed code, `SC`. Everything else is upper-cased.
 *
 * `marketplace_products.language` has no FK to `languages`, so an un-normalized
 * code inserts cleanly and then joins to nothing — the prices just disappear
 * from the UI while the refresh reports success. Keep this in step with the
 * `languages` table.
 */
function normalizeCtLanguage(raw: string | undefined): string {
  if (!raw) {
    return WellKnown.language.EN;
  }
  const upper = raw.toUpperCase();
  if (upper === "ZH-CN" || upper === "ZH_CN") {
    return WellKnown.language.SC;
  }
  return upper;
}

type CtGet = <T>(url: string) => Promise<T>;

/**
 * GET JSON from CardTrader API v2 with auth and timeout, unwrapping the
 * `{"array": [...]}` response wrapping some endpoints use.
 */
function createCtGet(
  fetchFn: Fetch,
  authHeaders: Record<string, string>,
  spacingMs: number,
): CtGet {
  let lastStartAt = Number.NEGATIVE_INFINITY;
  let turn: Promise<void> = Promise.resolve();
  async function waitForTurn(previous: Promise<void>): Promise<void> {
    await previous;
    const wait = lastStartAt + spacingMs - Date.now();
    if (wait > 0) {
      await sleep(wait);
    }
    lastStartAt = Date.now();
  }
  return async <T>(url: string) => {
    turn = waitForTurn(turn);
    await turn;
    const { data } = await fetchJson<T>(fetchFn, url, {
      headers: { ...authHeaders, Accept: "application/json" },
      timeoutMs: FETCH_TIMEOUT_MS,
      retries: PRICE_FETCH_RETRIES,
      transform: unwrapArray,
    });
    return data;
  };
}

function unwrapArray<T>(json: unknown): T {
  if (
    json !== null &&
    typeof json === "object" &&
    "array" in json &&
    Array.isArray((json as Record<string, unknown>).array)
  ) {
    return (json as Record<string, unknown>).array as T;
  }
  return json as T;
}

interface CardtraderFetchResult {
  expansions: CtExpansion[];
  blueprints: CtBlueprint[];
  prices: Map<string, CtPrice>;
  recordedAt: Date;
}

async function fetchCardtraderData(ctGet: CtGet, log: Logger): Promise<CardtraderFetchResult> {
  const allExpansions = await ctGet<CtExpansion[]>(`${CT_API_BASE}/expansions`);
  const expansions = allExpansions.filter((e) => e.game_id === CT_GAME_ID);
  log.info(`${expansions.length} Riftbound expansions`);

  const allBlueprints: CtBlueprint[] = [];
  for (const exp of expansions) {
    const blueprints = await ctGet<CtBlueprint[]>(
      `${CT_API_BASE}/blueprints/export?expansion_id=${exp.id}`,
    );
    allBlueprints.push(...blueprints);
  }
  log.info(`${allBlueprints.length} blueprints total`);

  const prices = new Map<string, CtPrice>();
  for (const exp of expansions) {
    const products = await ctGet<Record<string, CtMarketplaceProduct[]>>(
      `${CT_API_BASE}/marketplace/products?expansion_id=${exp.id}`,
    );

    for (const [bpId, allListings] of Object.entries(products)) {
      if (allListings.length === 0) {
        continue;
      }
      const id = Number(bpId);

      const eligible = allListings.filter(
        (listing) =>
          (!listing.properties_hash?.condition ||
            listing.properties_hash.condition === "Near Mint") &&
          listing.on_vacation !== true &&
          (listing.bundle_size ?? 1) === 1,
      );
      if (eligible.length === 0) {
        continue;
      }

      const byLangFinish = Map.groupBy(eligible, (listing) => {
        const lang = normalizeCtLanguage(listing.properties_hash?.riftbound_language);
        const finish =
          listing.properties_hash?.riftbound_foil === true
            ? WellKnown.finish.FOIL
            : WellKnown.finish.NORMAL;
        return `${lang}::${finish}`;
      });

      for (const [key, listings] of byLangFinish) {
        const [language, finish] = key.split("::") as [string, string];
        const cheapest = listings.reduce((min, p) => (p.price_cents < min.price_cents ? p : min));
        const zeroListings = listings.filter((listing) => listing.user?.can_sell_via_hub === true);
        const cheapestZero =
          zeroListings.length > 0
            ? zeroListings.reduce((min, p) => (p.price_cents < min.price_cents ? p : min))
            : null;
        prices.set(skuKey(id, finish, language), {
          blueprintId: id,
          name: cheapest.name_en,
          finish,
          language,
          minPriceCents: cheapest.price_cents,
          minZeroPriceCents: cheapestZero?.price_cents ?? null,
        });
      }
    }
  }
  log.info(`${prices.size} blueprint+finish prices`);

  return {
    expansions,
    blueprints: allBlueprints,
    prices,
    recordedAt: new Date(todayUtc()),
  };
}

function buildCardtraderStaging(
  { blueprints, prices, recordedAt }: CardtraderFetchResult,
  ignoredKeys: LoadedIgnoredKeys,
): StagingRow[] {
  const allStaging: StagingRow[] = [];

  for (const bp of blueprints) {
    if (bp.category_id !== CT_SINGLES_CATEGORY) {
      continue;
    }
    if (ignoredKeys.productIds.has(bp.id)) {
      continue;
    }
    for (const price of prices.values()) {
      if (price.blueprintId !== bp.id) {
        continue;
      }
      const lowCents = price.minPriceCents > 0 ? price.minPriceCents : null;
      const zeroLowCents =
        price.minZeroPriceCents !== null && price.minZeroPriceCents > 0
          ? price.minZeroPriceCents
          : null;
      if (headlinePrice("cardtrader", { low: lowCents, zeroLow: zeroLowCents }) === null) {
        continue;
      }
      if (ignoredKeys.variantKeys.has(skuKey(bp.id, price.finish, price.language))) {
        continue;
      }
      allStaging.push({
        externalId: bp.id,
        groupId: bp.expansion_id,
        productName: bp.name,
        finish: price.finish,
        language: price.language,
        recordedAt,
        marketCents: null,
        lowCents,
        zeroLowCents,
        midCents: null,
        highCents: null,
        trendCents: null,
        avg1Cents: null,
        avg7Cents: null,
        avg30Cents: null,
      });
    }
  }

  return allStaging;
}

function buildCardtraderGroups(expansions: CtExpansion[]): GroupRow[] {
  return expansions.map((e) => ({
    groupId: e.id,
    name: e.name,
    abbreviation: e.code,
  }));
}

function crossRefCandidates(
  blueprints: CtBlueprint[],
  prices: Map<string, CtPrice>,
): CrossRefCandidate[] {
  const pricesByBlueprint = Map.groupBy([...prices.values()], (p) => p.blueprintId);
  return blueprints
    .filter((bp) => bp.category_id === CT_SINGLES_CATEGORY)
    .map((bp) => ({
      externalId: bp.id,
      groupId: bp.expansion_id,
      productName: bp.name,
      tcgplayerIds: bp.tcg_player_id === null ? [] : [bp.tcg_player_id],
      cardmarketIds: bp.card_market_ids,
      observed: pricesByBlueprint.get(bp.id) ?? [],
    }));
}

export function refreshCardtraderPrices(
  fetchFn: Fetch,
  repos: Repos,
  log: Logger,
  apiToken: string,
  requestSpacingMs?: number,
): Promise<PriceRefreshResponse> {
  const ctGet = createCtGet(
    fetchFn,
    { Authorization: `Bearer ${apiToken}` },
    requestSpacingMs ?? CT_REQUEST_SPACING_MS,
  );
  return refreshFetchedPrices(repos, log, "cardtrader", {
    fetch: () => fetchCardtraderData(ctGet, log),
    staging: buildCardtraderStaging,
    groups: (fetched) => buildCardtraderGroups(fetched.expansions),
    products: (fetched) =>
      fetched.blueprints.filter((bp) => bp.category_id === CT_SINGLES_CATEGORY).length,
    crossReferences: (fetched) => crossRefCandidates(fetched.blueprints, fetched.prices),
  });
}
