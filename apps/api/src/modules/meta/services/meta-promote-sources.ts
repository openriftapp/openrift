import { todayUtc } from "@openrift/shared/format-date";
import { createLogger } from "@openrift/shared/logger";
import { WellKnown } from "@openrift/shared/well-known";

import type { Repos } from "../../../deps.js";
import { countryFromAddress } from "../../../lib/address-country.js";
import { META_NAME_MAX } from "../../../lib/meta-name-limits.js";
import {
  PLAYLOLTCG_PROVIDER,
  PLAYRIFTBOUND_PROVIDER,
  TOPDECK_PROVIDER,
  UVSGAMES_PROVIDER,
} from "../../../lib/meta-providers.js";
import { classifyMetaEventTier } from "../lib/meta-event-classify.js";
import { longitudeLocalDay } from "../lib/meta-local-day.js";
import { playriftboundFormat } from "../lib/playriftbound-catalog.js";
import { topdeckFormat } from "../lib/topdeck-catalog.js";
import {
  mapSourceFormat,
  uvsgamesStandingIdentity,
  venueLocalDay,
} from "../lib/uvsgames-catalog.js";
import type { MirrorCardRef } from "../repositories/mirror-results.js";
import type { PlayloltcgStandingRow } from "../repositories/playloltcg-results.js";
import type { TopdeckStandingRow } from "../repositories/topdeck-results.js";
import type {
  MetaPromotedEventFacts,
  MetaSourceContext,
  MetaSourceRawTerms,
  SourceFacts,
  StandingFacts,
} from "./meta-promote-shared.js";
import {
  createMetaSourceContext,
  unkeyedIdentityOf,
  UnmappableFormatError,
} from "./meta-promote-shared.js";

const log = createLogger("meta-promote");

async function uvsgamesFacts(
  repos: Repos,
  externalId: string,
  context: MetaSourceContext,
): Promise<SourceFacts | null> {
  const listing = await repos.uvsgamesEvents.byKey(externalId);
  if (listing === undefined) {
    return null;
  }

  const { formatMappings, templateTiers, competitivePlayerFloor } = context;
  const standings = await repos.uvsgamesResults.standings(externalId);

  const format = mapSourceFormat(formatMappings, listing.eventFormat);
  if (format === null) {
    throw new UnmappableFormatError(
      `The source filed "${listing.name}" as a format the archive has no mapping for. Map it, then promote again.`,
    );
  }

  const playerCount = countOrNull(listing.playerCount);
  const location = listing.location === null ? null : listing.location.trim().slice(0, 500) || null;

  return {
    raw: {
      format: listing.eventFormat ?? undefined,
      eventDate: listing.startAt.toISOString(),
      // The tier is a rule's output, so its input is the template the organizer
      // picked, or the field size when no template is mapped.
      tier:
        listing.eventConfigurationTemplate === null
          ? `${playerCount ?? 0} players`
          : `template ${listing.eventConfigurationTemplate}`,
      country: location ?? undefined,
    },
    event: {
      name: listing.name.slice(0, META_NAME_MAX),
      eventDate: venueLocalDay(listing.startAt, listing.timezone),
      format,
      playerCount,
      organizer: listing.storeName === null ? null : listing.storeName.slice(0, META_NAME_MAX),
      notes: null,
      tier: classifyMetaEventTier(
        {
          templateTier:
            listing.eventConfigurationTemplate === null
              ? null
              : (templateTiers.get(listing.eventConfigurationTemplate) ?? null),
          playerCount,
        },
        competitivePlayerFloor,
      ),
      country: countryFromAddress(location) ?? listing.storeCountry,
      location,
    },
    standings: standings
      .filter((row) => row.rank !== null)
      .map((row) => ({
        identity: uvsgamesStandingIdentity(row),
        unkeyedIdentity: unkeyedIdentityOf(row.uvsgamesPlayerId, row.playerName),
        uvsgamesPlayerId: row.uvsgamesPlayerId,
        // A row the source keys by user id is rendered under that player's
        // current name, so the archive stores no snapshot of it.
        playerName: row.uvsgamesPlayerId === null ? row.playerName : null,
        rank: row.rank as number,
        rankIsTier: false,
        wins: row.wins,
        losses: row.losses,
        draws: row.draws,
        matchPoints: row.matchPoints,
        opponentMatchWinPct: row.opponentMatchWinPct,
        gameWinPct: row.gameWinPct,
        opponentGameWinPct: row.opponentGameWinPct,
        entryStatus: row.entryStatus,
        legendName: row.legendName,
        sourceDeckId: row.sourceDeckId,
        provider: UVSGAMES_PROVIDER,
      })),
  };
}

type KeyedStandingField =
  | "playerKey"
  | "playerName"
  | "rank"
  | "wins"
  | "losses"
  | "draws"
  | "legendName"
  | "sourceDeckId";
type KeyedStandingRow =
  | Pick<PlayloltcgStandingRow, KeyedStandingField>
  | Pick<TopdeckStandingRow, KeyedStandingField>;

function keyedStandings(
  rows: readonly KeyedStandingRow[],
  prefix: "p" | "t",
  provider: string,
): StandingFacts[] {
  return rows
    .filter((row) => row.rank !== null)
    .map((row) => ({
      identity: `${prefix}${row.playerKey}`,
      unkeyedIdentity: unkeyedIdentityOf(null, row.playerName),
      uvsgamesPlayerId: null,
      playerName: row.playerName,
      rank: row.rank as number,
      rankIsTier: false,
      wins: row.wins,
      losses: row.losses,
      draws: row.draws,
      matchPoints: null,
      opponentMatchWinPct: null,
      gameWinPct: null,
      opponentGameWinPct: null,
      entryStatus: null,
      legendName: row.legendName,
      sourceDeckId: row.sourceDeckId,
      provider,
    }));
}

async function playloltcgFacts(
  repos: Repos,
  externalId: string,
  context: MetaSourceContext,
): Promise<SourceFacts | null> {
  const activityShopId = Number(externalId);
  if (!Number.isInteger(activityShopId)) {
    return null;
  }
  const listing = await repos.playloltcgEvents.byKey(activityShopId);
  if (listing === undefined) {
    return null;
  }
  const standings = await repos.playloltcgResults.standings(activityShopId);
  const location = listing.address === null ? null : listing.address.trim().slice(0, 500) || null;
  const playerCount = countOrNull(listing.playerCount);

  return {
    raw: {
      // This source publishes no format vocabulary; geography is always CN.
      tier: `${playerCount ?? 0} players`,
    },
    event: {
      name: listing.name.slice(0, META_NAME_MAX),
      // The source publishes day granularity only; startAt is already the venue-local day.
      eventDate: listing.startAt ?? todayUtc(),
      // activityType conflates city qualifiers and play nights; not mapped, filed as constructed.
      format: WellKnown.deckFormat.CONSTRUCTED,
      playerCount,
      organizer: listing.shopName === null ? null : listing.shopName.slice(0, META_NAME_MAX),
      notes: null,
      tier: classifyMetaEventTier(
        { templateTier: null, playerCount },
        context.competitivePlayerFloor,
      ),
      country: "CN",
      location,
    },
    standings: keyedStandings(standings, "p", PLAYLOLTCG_PROVIDER),
  };
}

async function topdeckFacts(
  repos: Repos,
  externalId: string,
  context: MetaSourceContext,
): Promise<SourceFacts | null> {
  const listing = await repos.topdeckEvents.byKey(externalId);
  if (listing === undefined) {
    return null;
  }
  const standings = await repos.topdeckResults.standings(externalId);
  const location = listing.address === null ? null : listing.address.trim().slice(0, 500) || null;
  const playerCount = countOrNull(listing.playerCount);

  return {
    raw: {
      format: listing.format,
      eventDate: listing.startAt.toISOString(),
      // No template vocabulary here either, so field size is the whole rule.
      tier: `${playerCount ?? 0} players`,
      country: location ?? undefined,
    },
    event: {
      name: listing.name.slice(0, META_NAME_MAX),
      eventDate: longitudeLocalDay(listing.startAt, listing.longitude),
      format: topdeckFormat(listing.format),
      playerCount,
      notes: null,
      // The source names no organizer, only where the event was held.
      organizer: null,
      tier: classifyMetaEventTier(
        { templateTier: null, playerCount },
        context.competitivePlayerFloor,
      ),
      country: listing.country,
      location,
    },
    standings: keyedStandings(standings, "t", TOPDECK_PROVIDER),
  };
}

/** `o` is a prefix no other source files under; a team row has no single player id. */
export function playriftboundStandingIdentity(row: {
  playerId: string | null;
  teamId: string;
}): string {
  return row.playerId === null ? `ot${row.teamId}` : `o${row.playerId}`;
}

function legendOf(card?: MirrorCardRef): Pick<StandingFacts, "legendName" | "legendCardId"> {
  return card === undefined
    ? { legendName: null }
    : { legendName: card.name, legendCardId: card.cardId };
}

async function playriftboundFacts(
  repos: Repos,
  externalId: string,
  context: MetaSourceContext,
): Promise<SourceFacts | null> {
  const listing = await repos.playriftboundEvents.byKey(externalId);
  if (listing === undefined) {
    return null;
  }
  const allStandings = await repos.playriftboundResults.standings(externalId);
  const standings = allStandings.filter((row) => row.rank !== null);
  const legendCards = await repos.playriftboundResults.legendCards(
    standings.flatMap((row) => (row.legendCode === null ? [] : [row.legendCode])),
  );
  const unknownCodes = new Set(
    standings.flatMap((row) =>
      row.legendCode === null || legendCards.has(row.legendCode) ? [] : [row.legendCode],
    ),
  );
  if (unknownCodes.size > 0) {
    log.warn(
      { externalId, codes: [...unknownCodes] },
      "playriftbound legend codes not in the catalog",
    );
  }
  const location =
    listing.organizerAddress === null
      ? null
      : listing.organizerAddress.trim().slice(0, 500) || null;
  // Registrations count no-shows; once standings exist they are the field.
  const playerCount =
    standings.length > 0 ? standings.length : countOrNull(listing.registeredCount);

  return {
    raw: {
      format: listing.format ?? undefined,
      eventDate: listing.startAt.toISOString(),
      tier: `${playerCount ?? 0} players`,
      country: location ?? undefined,
    },
    event: {
      name: listing.name.slice(0, META_NAME_MAX),
      eventDate: longitudeLocalDay(listing.startAt, listing.organizerLongitude),
      format: playriftboundFormat(listing.format),
      playerCount,
      organizer:
        listing.organizerName === null ? null : listing.organizerName.slice(0, META_NAME_MAX),
      notes: null,
      tier: classifyMetaEventTier(
        { templateTier: null, playerCount },
        context.competitivePlayerFloor,
      ),
      country: countryFromAddress(location),
      location,
    },
    standings: standings.map((row) => ({
      identity: playriftboundStandingIdentity(row),
      unkeyedIdentity: unkeyedIdentityOf(null, row.playerName),
      uvsgamesPlayerId: null,
      playerName: row.playerName,
      rank: row.rank as number,
      rankIsTier: false,
      wins: row.wins,
      losses: row.losses,
      draws: row.draws,
      matchPoints: row.matchPoints,
      opponentMatchWinPct: row.opponentMatchWinPct,
      gameWinPct: row.gameWinPct,
      opponentGameWinPct: row.opponentGameWinPct,
      entryStatus: row.entryStatus,
      ...legendOf(row.legendCode === null ? undefined : legendCards.get(row.legendCode)),
      sourceDeckId: null,
      provider: PLAYRIFTBOUND_PROVIDER,
    })),
  };
}

function unmappedOrThrow(error: unknown, provider: string, externalId: string): void {
  if (!(error instanceof UnmappableFormatError)) {
    throw error;
  }
  log.info({ provider, externalId, reason: error.message }, "mirror event has an unmapped format");
}

/** A mirror row whose format has no mapping returns null. */
export async function sourceEventFacts(
  repos: Repos,
  provider: string,
  externalId: string,
  context?: MetaSourceContext,
): Promise<{ values: MetaPromotedEventFacts; raw: MetaSourceRawTerms } | null> {
  try {
    const facts = await factsFor(
      repos,
      provider,
      externalId,
      context ?? (await createMetaSourceContext(repos)),
    );
    return facts === null ? null : { values: facts.event, raw: facts.raw };
  } catch (error) {
    unmappedOrThrow(error, provider, externalId);
    return null;
  }
}

/** One mirror's standings as promotion would read them, identities included; none when its format is unmapped. */
export async function sourceStandings(
  repos: Repos,
  provider: string,
  externalId: string,
): Promise<StandingFacts[]> {
  try {
    const facts = await factsFor(repos, provider, externalId, await createMetaSourceContext(repos));
    return facts?.standings ?? [];
  } catch (error) {
    unmappedOrThrow(error, provider, externalId);
    return [];
  }
}

/** The listing's player count, with the source's zero-means-unreported quirk applied. */
export function countOrNull(value: number | null): number | null {
  return value === null || value === 0 ? null : value;
}

export function factsFor(
  repos: Repos,
  provider: string,
  externalId: string,
  context: MetaSourceContext,
): Promise<SourceFacts | null> {
  if (provider === UVSGAMES_PROVIDER) {
    return uvsgamesFacts(repos, externalId, context);
  }
  if (provider === PLAYLOLTCG_PROVIDER) {
    return playloltcgFacts(repos, externalId, context);
  }
  if (provider === TOPDECK_PROVIDER) {
    return topdeckFacts(repos, externalId, context);
  }
  if (provider === PLAYRIFTBOUND_PROVIDER) {
    return playriftboundFacts(repos, externalId, context);
  }
  // A push provider writes overlays, not a mirror, so there is nothing here to
  // promote and its citation still stands.
  return Promise.resolve(null);
}
