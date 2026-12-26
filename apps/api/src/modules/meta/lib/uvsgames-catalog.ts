import { META_NOTABLE_EVENT_NAMES } from "@openrift/shared/contracts/admin/meta-catalog";
import { formatDay } from "@openrift/shared/format-date";

import { stableKey } from "../../../lib/hash.js";
import {
  count,
  email,
  instant,
  latitude,
  longitude,
  record,
  sourceId,
  text,
  webUrl,
} from "../../../lib/json-coerce.js";
import { META_NAME_MAX } from "../../../lib/meta-name-limits.js";
import { normalizeFormatKey } from "../../../lib/meta-providers.js";

/**
 * Reads the official source's event listing into `uvsgames_events`. The
 * source publishes no schema and changes shape without notice; every field
 * is probed defensively. A row missing id, name, or start time is dropped.
 */

/** The source's own page for an event, which becomes the citation's URL. */
/** The `source_identity` promotion files a mirrored standings row under. */
export function uvsgamesStandingIdentity(row: {
  uvsgamesPlayerId: number | null;
  registrationId: string;
}): string {
  return row.uvsgamesPlayerId === null ? `r${row.registrationId}` : `u${row.uvsgamesPlayerId}`;
}

export function isNotableEventName(name: string): boolean {
  const haystack = name.toLowerCase();
  return META_NOTABLE_EVENT_NAMES.some((needle) => haystack.includes(needle));
}

/**
 * Resolves one of the source's format strings against the admin-curated
 * mappings, which the caller loads once per run or request. Returns null when
 * nothing maps it, an event the archive is never allowed to file automatically.
 */
export function mapSourceFormat(
  mappings: ReadonlyMap<string, string>,
  eventFormat: string | null,
): string | null {
  if (eventFormat === null || eventFormat.trim() === "") {
    return null;
  }
  return mappings.get(normalizeFormatKey(eventFormat)) ?? null;
}

export interface UvsgamesStoreDetails {
  address: string | null;
  city: string | null;
  state: string | null;
  /** ISO 3166-1 alpha-2 */
  country: string | null;
  latitude: number | null;
  longitude: number | null;
  website: string | null;
  email: string | null;
}

/**
 * {@link contentHash} covers the event columns alone, never `storeDetails`, so
 * a store edit does not mark its events as changed.
 */
export interface UvsgamesCatalogProjection {
  externalId: string;
  name: string;
  startAt: Date;
  endAtEstimate: Date | null;
  displayStatus: string;
  decklistStatus: string | null;
  playerCount: number | null;
  eventType: string | null;
  eventFormat: string | null;
  storeId: number | null;
  storeName: string | null;
  location: string | null;
  timezone: string | null;
  eventConfigurationTemplate: string | null;
  storeDetails: UvsgamesStoreDetails | null;
  contentHash: string;
}

/**
 * The source has moved this between a nested object and a flat field; both
 * shapes are read, but only the nested one carries the id.
 */
function store(row: Record<string, unknown>): { id: number | null; name: string | null } {
  const nested = record(row.store);
  return {
    id: sourceId(nested?.id),
    name: text(nested?.name) ?? text(row.store_name) ?? text(row.organizer_name),
  };
}

const COUNTRY_CODE = /^[A-Z]{2}$/u;

function storeDetails(value: unknown): UvsgamesStoreDetails | null {
  const row = record(value);
  if (row === null) {
    return null;
  }
  const country = text(row.country);
  return {
    address: text(row.full_address),
    city: text(row.city),
    state: text(row.state),
    country: country !== null && COUNTRY_CODE.test(country) ? country : null,
    latitude: latitude(row.latitude),
    longitude: longitude(row.longitude),
    website: webUrl(row.website),
    email: email(row.email),
  };
}

export function catalogContentHash(
  fields: Omit<UvsgamesProbedProjection, "contentHash" | "storeDetails">,
): string {
  const parts = [
    fields.name,
    fields.startAt?.toISOString() ?? "",
    fields.endAtEstimate?.toISOString() ?? "",
    fields.displayStatus,
    fields.decklistStatus ?? "",
    fields.playerCount === null ? "" : String(fields.playerCount),
    fields.eventType ?? "",
    fields.eventFormat ?? "",
    fields.storeName ?? "",
    fields.location ?? "",
    fields.timezone ?? "",
    fields.eventConfigurationTemplate ?? "",
    fields.storeId === null ? "" : String(fields.storeId),
  ];
  return stableKey(parts, 32);
}

/**
 * One listing row as the slim projection, or null when the row carries no
 * usable identity. A dropped row is reported by the crawl, never guessed at:
 * the alternative is a catalogue entry keyed on a value the source never
 * published.
 */
export function projectCatalogRow(raw: unknown): UvsgamesCatalogProjection | null {
  const projection = projectProbedRow(raw);
  return projection === null || projection.startAt === null
    ? null
    : { ...projection, startAt: projection.startAt };
}

export type UvsgamesProbedProjection = Omit<UvsgamesCatalogProjection, "startAt"> & {
  startAt: Date | null;
};

/**
 * The per-event endpoint drops the start of some cancelled and finished events. Only
 * for an event already in the mirror, whose stored start then stands.
 */
export function projectProbedRow(raw: unknown): UvsgamesProbedProjection | null {
  const row = record(raw);
  if (row === null) {
    return null;
  }
  const externalId = text(row.id);
  const name = text(row.name);
  const startAt = instant(row.start_datetime);
  const displayStatus = text(row.display_status);
  if (externalId === null || name === null || displayStatus === null) {
    return null;
  }

  const settings = record(row.settings);
  const venue = store(row);
  const fields = {
    externalId,
    // The live column and the candidate both CHECK the name length at 120.
    name: name.slice(0, META_NAME_MAX),
    startAt,
    endAtEstimate: instant(row.heuristic_end_datetime),
    displayStatus,
    decklistStatus: text(settings?.decklist_status),
    playerCount: count(row.starting_player_count),
    eventType: text(row.event_type),
    // The flat `event_format` is a different, junk-valued field ("OTHER" or
    // empty); the format vocabulary lives in `gameplay_format` alone.
    eventFormat: text(record(row.gameplay_format)?.name),
    storeId: venue.id,
    storeName: venue.name,
    location: text(row.full_address),
    timezone: text(row.timezone),
    eventConfigurationTemplate: text(row.event_configuration_template),
  };
  return {
    ...fields,
    storeDetails: storeDetails(row.store),
    contentHash: catalogContentHash(fields),
  };
}

/** One entry of the source's published template vocabulary. */
export interface UvsgamesTemplateProjection {
  templateId: string;
  sourceName: string;
}

const MAX_TEMPLATE_NAME = 200;

/**
 * The template endpoint returns a bare array, not the listing's page
 * envelope. Rows carry far more than a name; only id and name are projected.
 */
export function projectTemplateRows(body: unknown): UvsgamesTemplateProjection[] {
  if (!Array.isArray(body)) {
    return [];
  }
  const templates: UvsgamesTemplateProjection[] = [];
  for (const raw of body) {
    const row = record(raw);
    const templateId = text(row?.id);
    const sourceName = text(row?.name);
    if (templateId !== null && sourceName !== null) {
      templates.push({ templateId, sourceName: sourceName.slice(0, MAX_TEMPLATE_NAME) });
    }
  }
  return templates;
}

/**
 * The UTC day would file an evening Americas event under the next day.
 * Falls back to UTC when the zone is unusable; the source omits it for online events.
 */
export function venueLocalDay(startAt: Date, timezone: string | null): string {
  if (timezone !== null) {
    try {
      return formatInZone(startAt, timezone);
    } catch {
      // empty
    }
  }
  return formatDay(startAt);
}

function formatInZone(startAt: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(startAt);
  const lookup = new Map(parts.map((part) => [part.type, part.value]));
  return `${lookup.get("year")}-${lookup.get("month")}-${lookup.get("day")}`;
}
