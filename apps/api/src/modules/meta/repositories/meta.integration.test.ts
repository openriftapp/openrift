import { shiftUtcDay, todayUtc } from "@openrift/shared/format-date";
import { NO_LEGEND } from "@openrift/shared/meta-query";
import type { MetaResultsState } from "@openrift/shared/meta-results";
import { META_RESULTS_STATES, metaResultsState } from "@openrift/shared/meta-results";
import { formatRecordEnglish } from "@openrift/shared/meta-standings";
import type {
  CardType,
  MetaCreditVisibility,
  MetaEventTier,
  MetaListStatus,
} from "@openrift/shared/types/enums";
import { afterAll, describe, expect, it } from "vitest";

import type { Repos } from "../../../deps.js";
import { createRepos } from "../../../deps.js";
import { createDbContext, insertCards } from "../../../test/integration-context.js";
import { promoteMetaEvent } from "../services/meta-promote.js";
import type { MetaArchivedDeckInput, MetaDeckCardInput } from "./meta-decks.js";
import type { MetaEventIndexOrder } from "./meta-event-index.js";
import type { NewMetaEventPhase } from "./meta-events.js";
import type { MetaEventPlayerInput, MetaEventPlayerRow } from "./meta-players.js";
import { META_ARCHIVE_USER_ID } from "./meta-shared.js";
import { metaRepo } from "./meta.js";

// Uses prefix MTA- / mta- for everything it creates. The `meta-archive` user
// itself is seeded by the migration and shared with every other file, so this
// file never deletes it.

const ctx = createDbContext(crypto.randomUUID());

const FORMAT = "freeform";
/** A second real format, so a deck can disagree with its event. */
const DECK_ONLY_FORMAT = "constructed";

let legendCardId: string;
let championCardId: string;
let spellCardId: string;
const createdEventIds: string[] = [];
const createdDeckIds: string[] = [];
const createdUserIds: string[] = [];
const createdCardIds: string[] = [];

/** The players this file invents, well clear of the source's own id space. */
const UVS_PLAYER_ID = 990_101;
const UVS_PLAYER_ID_B = 990_102;

interface PlayerOpts {
  playerName: string;
  rank: number;
  rankIsTier?: boolean;
  wins?: number | null;
  losses?: number | null;
  draws?: number | null;
  withChampion?: boolean;
  withSideboard?: boolean;
  withLegend?: boolean;
  deckFormat?: string;
  sourceIdentity?: string;
}

function shareToken(): string {
  return `mta${crypto.randomUUID().replaceAll("-", "").slice(0, 12)}`;
}

function standingsFor(
  repo: ReturnType<typeof metaRepo>,
  eventId: string,
): Promise<MetaEventPlayerRow[]> {
  return repo.standingsPage(eventId, {}, { limit: 100, offset: 0 }).then((page) => page.rows);
}

async function seedUser(
  suffix: string,
  visibility: MetaCreditVisibility,
  profile: { name?: string | null; riotId?: string | null } = {},
): Promise<string> {
  const id = `mta-user-${suffix}`;
  await ctx!.db
    .insertInto("users")
    .values({
      id,
      email: `${id}@example.invalid`,
      name: profile.name === undefined ? "MTA Contributor" : profile.name,
      riotId: profile.riotId ?? null,
      metaCreditVisibility: visibility,
    })
    .execute();
  createdUserIds.push(id);
  return id;
}

async function seedCard(
  name: string,
  normName: string,
  type: CardType,
  tags: string[] = [],
): Promise<string> {
  const [card] = await insertCards(ctx!.db, {
    name,
    slug: normName,
    types: [type],
    normName,
    keywords: [],
    tags,
  });
  createdCardIds.push(card!.id);
  return card!.id;
}

async function seedEvent(
  repo: ReturnType<typeof metaRepo>,
  slug: string,
  overrides: {
    eventDate?: string;
    format?: string;
    name?: string;
    playerCount?: number | null;
    organizer?: string | null;
    tier?: MetaEventTier;
    country?: string | null;
  } = {},
): Promise<string> {
  const event = await repo.createEvent({
    slug,
    name: overrides.name ?? `MTA ${slug}`,
    eventDate: overrides.eventDate ?? "2026-08-01",
    format: overrides.format ?? FORMAT,
    playerCount: overrides.playerCount === undefined ? 64 : overrides.playerCount,
    organizer: overrides.organizer === undefined ? "MTA Organizer" : overrides.organizer,
    notes: null,
    tier: overrides.tier,
    country: overrides.country ?? null,
  });
  createdEventIds.push(event.id);
  return event.id;
}

function playerInput(eventId: string, opts: PlayerOpts): Omit<MetaEventPlayerInput, "deck"> {
  return {
    eventId,
    rank: opts.rank,
    rankIsTier: opts.rankIsTier ?? false,
    playerName: opts.playerName,
    wins: opts.wins ?? null,
    losses: opts.losses ?? null,
    draws: opts.draws ?? null,
    legendCardId: opts.withLegend === false ? null : legendCardId,
    championCardId: opts.withChampion === false ? null : championCardId,
    sourceIdentity: opts.sourceIdentity ?? null,
  };
}

function deckInput(
  opts: PlayerOpts,
  listStatus: Exclude<MetaListStatus, "none">,
): MetaArchivedDeckInput {
  const champion: MetaDeckCardInput[] =
    opts.withChampion === false
      ? []
      : [{ cardId: championCardId, zone: "champion", quantity: 3, preferredPrintingId: null }];
  const sideboard: MetaDeckCardInput[] = opts.withSideboard
    ? [{ cardId: spellCardId, zone: "sideboard", quantity: 2, preferredPrintingId: null }]
    : [];
  return {
    name: `${opts.playerName} Deck`,
    format: opts.deckFormat ?? FORMAT,
    formatConfig: null,
    // A partial list is written with the same cards: what makes it partial is
    // the side zones the source never sent, which leave no trace in the row.
    cards: [
      { cardId: legendCardId, zone: "legend", quantity: 1, preferredPrintingId: null },
      ...champion,
      { cardId: spellCardId, zone: "main", quantity: 3, preferredPrintingId: null },
      ...sideboard,
    ],
    listStatus,
  };
}

async function seedListedPlayer(
  repo: ReturnType<typeof metaRepo>,
  eventId: string,
  opts: PlayerOpts & { listStatus?: Exclude<MetaListStatus, "none"> },
): Promise<{ playerId: string; deckId: string }> {
  const created = await repo.createPlayer(playerInput(eventId, opts), {
    deck: deckInput(opts, opts.listStatus ?? "full"),
    shareToken: shareToken(),
  });
  if (!created || created.deckId === null) {
    throw new Error("seedListedPlayer: no list was written");
  }
  createdDeckIds.push(created.deckId);
  return { playerId: created.metaEventPlayerId, deckId: created.deckId };
}

async function seedDecklessPlayer(
  repo: ReturnType<typeof metaRepo>,
  eventId: string,
  opts: PlayerOpts,
): Promise<string> {
  const created = await repo.createPlayer(playerInput(eventId, opts), null);
  if (!created) {
    throw new Error("seedDecklessPlayer: event not found");
  }
  return created.metaEventPlayerId;
}

if (ctx) {
  const { db } = ctx;

  legendCardId = await seedCard("MTA Legend", "mta-legend", "legend");
  championCardId = await seedCard("MTA Champion", "mta-champion", "unit");
  spellCardId = await seedCard("MTA Spell", "mta-spell", "spell");

  afterAll(async () => {
    // Events first: `meta_event_players.deck_id` is ON DELETE RESTRICT, so the
    // decks are only free once the event has cascaded its standings rows.
    await db.deleteFrom("metaEvents").where("id", "in", createdEventIds).execute();
    await db.deleteFrom("decks").where("id", "in", createdDeckIds).execute();
    await db.deleteFrom("cards").where("id", "in", createdCardIds).execute();
    await db
      .deleteFrom("uvsgamesPlayers")
      .where("id", "in", [UVS_PLAYER_ID, UVS_PLAYER_ID_B])
      .execute();
    // Credits cascade off the user, so the contributors go last.
    await db.deleteFrom("users").where("id", "in", createdUserIds).execute();
  });
}

describe.skipIf(!ctx)("metaRepo", () => {
  const { db } = ctx!;
  const repo = metaRepo(db);

  describe("schema constraints", () => {
    it("rejects a slug that isn't URL-safe", async () => {
      await expect(seedEvent(repo, "MTA Not A Slug")).rejects.toThrow();
    });

    it("rejects a slug shorter than three characters", async () => {
      await expect(seedEvent(repo, "mt")).rejects.toThrow();
    });

    it("rejects a duplicate slug", async () => {
      await seedEvent(repo, "mta-duplicate-slug");
      await expect(seedEvent(repo, "mta-duplicate-slug")).rejects.toThrow();
    });

    it("rejects a player count of zero", async () => {
      await expect(
        db
          .insertInto("metaEvents")
          .values({
            slug: "mta-zero-players",
            name: "MTA Zero",
            eventDate: "2026-08-01",
            format: FORMAT,
            playerCount: 0,
          })
          .execute(),
      ).rejects.toThrow();
    });

    it("rejects a rank below the bound", async () => {
      const eventId = await seedEvent(repo, "mta-bad-rank");
      const playerId = await seedDecklessPlayer(repo, eventId, {
        playerName: "MTA Bound",
        rank: 1,
      });
      // A placement starts at 1. There is no upper bound: a large event's
      // field runs arbitrarily deep.
      await expect(
        db.updateTable("metaEventPlayers").set({ rank: 0 }).where("id", "=", playerId).execute(),
      ).rejects.toThrow();
    });

    it("rejects a list status on a standings row that has no deck", async () => {
      const eventId = await seedEvent(repo, "mta-status-no-deck");
      const playerId = await seedDecklessPlayer(repo, eventId, {
        playerName: "MTA Statusless",
        rank: 4,
      });

      await expect(
        db
          .updateTable("metaEventPlayers")
          .set({ listStatus: "full" })
          .where("id", "=", playerId)
          .execute(),
      ).rejects.toThrow();
    });

    it("rejects a deck the list status no longer claims", async () => {
      const eventId = await seedEvent(repo, "mta-deck-no-status");
      const { playerId } = await seedListedPlayer(repo, eventId, {
        playerName: "MTA Listed",
        rank: 1,
      });

      await expect(
        db
          .updateTable("metaEventPlayers")
          .set({ deckId: null })
          .where("id", "=", playerId)
          .execute(),
      ).rejects.toThrow();
    });
  });

  describe("archived deck invariants", () => {
    it("creates the deck under the synthetic owner, public, with a token", async () => {
      const eventId = await seedEvent(repo, "mta-invariants");
      const { deckId } = await seedListedPlayer(repo, eventId, {
        playerName: "MTA Nova",
        rank: 1,
      });

      const deck = await db
        .selectFrom("decks")
        .select(["userId", "isPublic", "shareToken"])
        .where("id", "=", deckId)
        .executeTakeFirstOrThrow();

      expect(deck.userId).toBe(META_ARCHIVE_USER_ID);
      expect(deck.isPublic).toBe(true);
      expect(deck.shareToken).not.toBeNull();
    });

    it("writes the card list and the standings row together", async () => {
      const eventId = await seedEvent(repo, "mta-cards-written");
      const { playerId, deckId } = await seedListedPlayer(repo, eventId, {
        playerName: "MTA Ekko",
        rank: 2,
        wins: 4,
        losses: 2,
        draws: 0,
      });

      const cards = await db
        .selectFrom("deckCards")
        .select(["zone", "quantity"])
        .where("deckId", "=", deckId)
        .execute();
      expect(cards).toHaveLength(3);

      const row = await db
        .selectFrom("metaEventPlayers")
        .selectAll()
        .where("id", "=", playerId)
        .executeTakeFirstOrThrow();
      expect(row.metaEventId).toBe(eventId);
      expect(row.deckId).toBe(deckId);
      expect(row.listStatus).toBe("full");
      expect([row.wins, row.losses, row.draws]).toEqual([4, 2, 0]);
    });

    // `uq_deck_cards` is NULLS NOT DISTINCT, so a null `preferred_printing_id`
    // does not separate two lines naming the same card and zone.
    it("folds repeated lines into one row, summing quantity", async () => {
      const eventId = await seedEvent(repo, "mta-merge-create");
      const created = await repo.createPlayer(
        playerInput(eventId, { playerName: "MTA Merge", rank: 1 }),
        {
          deck: {
            name: "MTA Merge Deck",
            format: FORMAT,
            formatConfig: null,
            cards: [
              { cardId: legendCardId, zone: "legend", quantity: 1, preferredPrintingId: null },
              { cardId: spellCardId, zone: "main", quantity: 2, preferredPrintingId: null },
              { cardId: spellCardId, zone: "main", quantity: 1, preferredPrintingId: null },
            ],
            listStatus: "full",
          },
          shareToken: shareToken(),
        },
      );
      if (!created || created.deckId === null) {
        throw new Error("no list was written");
      }
      createdDeckIds.push(created.deckId);

      const cards = await db
        .selectFrom("deckCards")
        .select(["cardId", "zone", "quantity"])
        .where("deckId", "=", created.deckId)
        .execute();

      expect(cards).toHaveLength(2);
      expect(cards.find((card) => card.cardId === spellCardId)?.quantity).toBe(3);
    });

    it("folds repeated lines when replacing an existing list", async () => {
      const eventId = await seedEvent(repo, "mta-merge-replace");
      const { playerId, deckId } = await seedListedPlayer(repo, eventId, {
        playerName: "MTA Replace",
        rank: 1,
      });

      await repo.setPlayerDeck(
        playerId,
        {
          name: "MTA Replace Deck",
          format: FORMAT,
          cards: [
            { cardId: legendCardId, zone: "legend", quantity: 1, preferredPrintingId: null },
            { cardId: spellCardId, zone: "main", quantity: 2, preferredPrintingId: null },
            { cardId: spellCardId, zone: "main", quantity: 2, preferredPrintingId: null },
          ],
          listStatus: "full",
        },
        shareToken(),
      );

      const cards = await db
        .selectFrom("deckCards")
        .select(["cardId", "zone", "quantity"])
        .where("deckId", "=", deckId)
        .execute();

      expect(cards).toHaveLength(2);
      expect(cards.find((card) => card.cardId === spellCardId)?.quantity).toBe(4);
    });

    it("leaves a standings-only entry with no deck and no permalink", async () => {
      const eventId = await seedEvent(repo, "mta-standings-only");
      const playerId = await seedDecklessPlayer(repo, eventId, {
        playerName: "MTA Legend Only",
        rank: 12,
        rankIsTier: true,
      });

      const row = await repo.playerById(playerId);
      expect(row?.listStatus).toBe("none");
      expect(row?.deckId).toBeNull();
      expect(row?.shareToken).toBeNull();
      expect(row?.rankIsTier).toBe(true);
      // The legend is a column on the standings row, so it survives the
      // absence of a list.
      expect(row?.legendName).toBe("MTA Legend");
    });

    it("leaves nothing behind when the standings row's event doesn't exist", async () => {
      const opts = { playerName: "MTA Nobody", rank: 1 };
      const created = await repo.createPlayer(playerInput(crypto.randomUUID(), opts), {
        deck: { ...deckInput(opts, "full"), name: "MTA Orphan" },
        shareToken: "mtaorphan001",
      });
      expect(created).toBeUndefined();

      const stranded = await db
        .selectFrom("decks")
        .select("id")
        .where("name", "=", "MTA Orphan")
        .execute();
      expect(stranded).toHaveLength(0);
    });
  });

  describe("cascades", () => {
    it("takes the standings rows when the event goes, stranding their decks", async () => {
      const eventId = await seedEvent(repo, "mta-cascade-event");
      const { playerId, deckId } = await seedListedPlayer(repo, eventId, {
        playerName: "MTA Cascade",
        rank: 1,
      });

      await db.deleteFrom("metaEvents").where("id", "=", eventId).execute();

      const players = await db
        .selectFrom("metaEventPlayers")
        .select("id")
        .where("id", "=", playerId)
        .execute();
      expect(players).toHaveLength(0);
      // The cascade reaches the standings row only; the deck itself survives,
      // so deleteEvent removes decks explicitly.
      const deck = await db.selectFrom("decks").select("id").where("id", "=", deckId).execute();
      expect(deck).toHaveLength(1);
    });

    it("refuses to delete a deck a standings row still references", async () => {
      const eventId = await seedEvent(repo, "mta-deck-restrict");
      const { playerId, deckId } = await seedListedPlayer(repo, eventId, {
        playerName: "MTA Held",
        rank: 1,
      });

      await expect(db.deleteFrom("decks").where("id", "=", deckId).execute()).rejects.toThrow();

      expect(await repo.clearPlayerDeck(playerId)).toBe(true);

      const deck = await db.selectFrom("decks").select("id").where("id", "=", deckId).execute();
      expect(deck).toHaveLength(0);
      const row = await repo.playerById(playerId);
      expect(row?.listStatus).toBe("none");
    });

    it("deleteEvent removes the underlying decks, not just the standings rows", async () => {
      const eventId = await seedEvent(repo, "mta-delete-event");
      const first = await seedListedPlayer(repo, eventId, { playerName: "MTA One", rank: 1 });
      const second = await seedListedPlayer(repo, eventId, { playerName: "MTA Two", rank: 2 });
      await seedDecklessPlayer(repo, eventId, { playerName: "MTA Three", rank: 3 });

      expect(await repo.deleteEvent(eventId)).toBe(true);

      const decks = await db
        .selectFrom("decks")
        .select("id")
        .where("id", "in", [first.deckId, second.deckId])
        .execute();
      expect(decks).toHaveLength(0);
    });

    it("deleteEvent reports a missing event", async () => {
      expect(await repo.deleteEvent(crypto.randomUUID())).toBe(false);
    });

    it("deletePlayer removes the standings row, its deck and its cards", async () => {
      const eventId = await seedEvent(repo, "mta-delete-player");
      const { playerId, deckId } = await seedListedPlayer(repo, eventId, {
        playerName: "MTA Solo",
        rank: 1,
      });

      expect(await repo.deletePlayer(playerId)).toBe(true);
      expect(await repo.deletePlayer(playerId)).toBe(false);

      const decks = await db.selectFrom("decks").select("id").where("id", "=", deckId).execute();
      expect(decks).toHaveLength(0);
      const cards = await db
        .selectFrom("deckCards")
        .select("id")
        .where("deckId", "=", deckId)
        .execute();
      expect(cards).toHaveLength(0);
    });

    it("deletePlayer takes a standings-only entry too", async () => {
      const eventId = await seedEvent(repo, "mta-delete-deckless");
      const playerId = await seedDecklessPlayer(repo, eventId, {
        playerName: "MTA Bare",
        rank: 9,
      });

      expect(await repo.deletePlayer(playerId)).toBe(true);
      expect(await repo.playerById(playerId)).toBeUndefined();
    });
  });

  // Each page is one slice of the whole table, so the filter, order and
  // total have to come from SQL.
  describe("paged event list", () => {
    const PAGE = { limit: 50, offset: 0 };

    // `meta_events.slug` is unique and nothing resets between tests, so each
    // call has to seed a set of its own.
    let pagingSets = 0;

    async function seedPagingSet() {
      pagingSets += 1;
      const tag = `${pagingSets}`;
      const early = await seedEvent(repo, `mta-page-early-${tag}`, {
        eventDate: "2026-03-01",
        name: `MTA Piltover Open ${tag}`,
        organizer: `MTA Zaun Collective ${tag}`,
        playerCount: 10,
      });
      const late = await seedEvent(repo, `mta-page-late-${tag}`, {
        eventDate: "2026-09-01",
        name: `MTA Noxus Cup ${tag}`,
        playerCount: 4,
      });
      // Two of the four the source counted, so this one is short of its field.
      await seedListedPlayer(repo, late, { playerName: `MTA Pager One ${tag}`, rank: 1 });
      await seedDecklessPlayer(repo, late, { playerName: `MTA Pager Two ${tag}`, rank: 2 });
      return { early, late, tag };
    }

    /** The seeded rows alone; the shared DB carries other suites' events too. */
    function ours(rows: { id: string }[], ids: string[]) {
      return rows.filter((row) => ids.includes(row.id)).map((row) => row.id);
    }

    it("orders newest first and counts the whole match, not the page", async () => {
      const { early, late } = await seedPagingSet();

      const { rows, total } = await repo.listEvents({}, PAGE);

      expect(ours(rows, [early, late])).toEqual([late, early]);
      expect(total).toBeGreaterThanOrEqual(2);
    });

    it("pages without repeating or skipping a row across a date tie", async () => {
      const first = await seedEvent(repo, "mta-page-tie-a", { eventDate: "2026-05-05" });
      const second = await seedEvent(repo, "mta-page-tie-b", { eventDate: "2026-05-05" });
      const third = await seedEvent(repo, "mta-page-tie-c", { eventDate: "2026-05-05" });
      const mine = [first, second, third];

      const seen: string[] = [];
      for (let offset = 0; offset < 200; offset += 1) {
        const { rows } = await repo.listEvents({}, { limit: 1, offset });
        seen.push(...ours(rows, mine));
      }

      expect(seen.toSorted()).toEqual(mine.toSorted());
    });

    it("searches the organizer as well as the name", async () => {
      const { early, tag } = await seedPagingSet();

      const byName = await repo.listEvents({ search: `Piltover Open ${tag}` }, PAGE);
      const byOrganizer = await repo.listEvents({ search: `Zaun Collective ${tag}` }, PAGE);

      expect(byName.rows.map((row) => row.id)).toContain(early);
      expect(byOrganizer.rows.map((row) => row.id)).toContain(early);
    });

    it("ranks by relevance: exact name, then earliest hit in the name, organizer-only last", async () => {
      const term = "MTA Rel Championship";
      const organizerOnly = await seedEvent(repo, "mta-rel-org", {
        eventDate: "2026-11-09",
        name: "MTA Rel Side Night",
        organizer: `${term} Org`,
      });
      const sideEvent = await seedEvent(repo, "mta-rel-side", {
        eventDate: "2026-11-08",
        name: `MTA Rel Sunday Draft - ${term}`,
      });
      const main = await seedEvent(repo, "mta-rel-main", {
        eventDate: "2026-11-06",
        name: `Riftbound ${term}`,
      });
      const exact = await seedEvent(repo, "mta-rel-exact", {
        eventDate: "2026-11-01",
        name: term,
      });

      const { rows } = await repo.listEvents({ search: term }, PAGE, { sort: "relevance" });

      expect(rows.map((row) => row.id)).toEqual([exact, main, sideEvent, organizerOnly]);
    });

    it("lists every event in a match window by identity alone", async () => {
      const inside = await seedEvent(repo, "mta-window-in", { eventDate: "2032-04-02" });
      const outside = await seedEvent(repo, "mta-window-out", { eventDate: "2032-04-09" });

      const rows = await repo.eventIdentitiesInWindow("2032-04-01", "2032-04-03");

      expect(ours(rows, [inside, outside])).toEqual([inside]);
    });

    it("narrows to a date range", async () => {
      const { early, late } = await seedPagingSet();

      const { rows } = await repo.listEvents(
        { dateFrom: "2026-08-01", dateTo: "2026-10-01" },
        PAGE,
      );

      expect(rows.map((row) => row.id)).toContain(late);
      expect(rows.map((row) => row.id)).not.toContain(early);
    });

    it("keeps only events holding fewer standings than the field the source reported", async () => {
      const { early, late } = await seedPagingSet();

      const { rows } = await repo.listEvents({ incompleteStandings: true }, PAGE);

      expect(rows.map((row) => row.id)).toContain(late);
      expect(rows.map((row) => row.id)).toContain(early);
    });

    it("leaves an event with no reported field size out of the incomplete filter", async () => {
      const unknownField = await seedEvent(repo, "mta-page-no-field", { playerCount: null });

      const { rows } = await repo.listEvents({ incompleteStandings: true }, PAGE);

      expect(rows.map((row) => row.id)).not.toContain(unknownField);
    });

    it("keeps only events where some standings row carries a decklist", async () => {
      const { early, late } = await seedPagingSet();

      const { rows } = await repo.listEvents({ hasDecks: true }, PAGE);

      expect(rows.map((row) => row.id)).toContain(late);
      expect(rows.map((row) => row.id)).not.toContain(early);
    });

    it("lists exactly the events a results count counts", async () => {
      await seedPagingSet();
      const search = "MTA";

      const counts = await repo.listCounts({ search });
      const finals = await repo.listEvents({ search, results: "final" }, PAGE);
      const empty = await repo.listEvents({ search, results: "noResults" }, PAGE);

      expect(finals.total).toBe(counts.final);
      expect(empty.total).toBe(counts.noResults);
      expect(counts.total).toBe(
        counts.notStarted + counts.collecting + counts.final + counts.noResults,
      );
    });

    it("orders by a count the event row does not carry", async () => {
      const { early, late } = await seedPagingSet();

      const { rows } = await repo.listEvents({}, PAGE, {
        sort: "playerRowCount",
        direction: "desc",
      });

      expect(ours(rows, [early, late])).toEqual([late, early]);
    });

    it("sorts a blank organizer last whichever way the column runs", async () => {
      const named = await seedEvent(repo, "mta-page-organizer", { organizer: "MTA Aaa Runner" });
      const blank = await seedEvent(repo, "mta-page-no-organizer", { organizer: null });
      const mine = [named, blank];

      const asc = await repo.listEvents({}, PAGE, { sort: "organizer", direction: "asc" });
      const desc = await repo.listEvents({}, PAGE, { sort: "organizer", direction: "desc" });

      expect(ours(asc.rows, mine).at(-1)).toBe(blank);
      expect(ours(desc.rows, mine).at(-1)).toBe(blank);
    });

    it("counts the filtered set rather than the table", async () => {
      const { late, tag } = await seedPagingSet();

      const all = await repo.listEvents({}, PAGE);
      const narrowed = await repo.listEvents({ search: `Noxus Cup ${tag}` }, PAGE);

      expect(narrowed.rows.map((row) => row.id)).toEqual([late]);
      expect(narrowed.total).toBe(1);
      expect(narrowed.total).toBeLessThan(all.total);
    });

    it("narrows to a provider's events, and manual to events no provider feeds", async () => {
      // Far-future dates: the manual filter matches every source-less event in
      // the shared DB, and these two must land on the newest-first page.
      const sourced = await seedEvent(repo, "mta-page-src-provider", { eventDate: "2031-01-02" });
      const hand = await seedEvent(repo, "mta-page-src-hand", { eventDate: "2031-01-01" });
      await repo.insertEventSource({
        metaEventId: sourced,
        provider: "uvsgames",
        externalId: "mta-page-src-evt",
        label: "uvsgames",
        sourceUrl: null,
      });
      // A citation without a source key does not stop the event being manual.
      await repo.insertEventSource({
        metaEventId: hand,
        provider: null,
        externalId: null,
        label: "Twitch VOD",
        sourceUrl: null,
      });
      const mine = [sourced, hand];

      const byProvider = await repo.listEvents({ source: "uvsgames" }, PAGE);
      const manual = await repo.listEvents({ source: "manual" }, PAGE);

      expect(ours(byProvider.rows, mine)).toEqual([sourced]);
      expect(ours(manual.rows, mine)).toEqual([hand]);
    });
  });

  describe("reads", () => {
    it("counts standings rows and decks per event, newest first", async () => {
      const older = await seedEvent(repo, "mta-read-older", { eventDate: "2026-01-01" });
      const newer = await seedEvent(repo, "mta-read-newer", { eventDate: "2026-12-01" });
      await seedListedPlayer(repo, newer, { playerName: "MTA Reader", rank: 1 });
      await seedDecklessPlayer(repo, newer, { playerName: "MTA Watcher", rank: 2 });

      const { rows } = await repo.eventIndex({}, {}, { limit: 500, offset: 0 });
      const mine = rows.filter((event) => [older, newer].includes(event.id));

      expect(mine.map((event) => event.id)).toEqual([newer, older]);
      expect(mine[0]!.playerRowCount).toBe(2);
      expect(mine[0]!.deckCount).toBe(1);
      expect(mine[1]!.playerRowCount).toBe(0);
      expect(mine[1]!.deckCount).toBe(0);
    });

    it("keeps only the events inside an inclusive event-date window", async () => {
      const before = await seedEvent(repo, "mta-events-before", { eventDate: "2027-03-31" });
      const openDay = await seedEvent(repo, "mta-events-open", { eventDate: "2027-04-01" });
      const closeDay = await seedEvent(repo, "mta-events-close", { eventDate: "2027-04-30" });
      const after = await seedEvent(repo, "mta-events-after", { eventDate: "2027-05-01" });

      const scoped = await repo.eventIndex(
        { from: "2027-04-01", to: "2027-04-30" },
        {},
        { limit: 500, offset: 0 },
      );
      const ids = new Set(scoped.rows.map((event) => event.id));

      expect(ids.has(openDay)).toBe(true);
      expect(ids.has(closeDay)).toBe(true);
      expect(ids.has(before)).toBe(false);
      expect(ids.has(after)).toBe(false);
    });

    it("leads an event to its store through the listing it cites, on each platform", async () => {
      const store = await ctx!.db
        .insertInto("stores")
        .values({ slug: `mta-${crypto.randomUUID()}`, name: "MTA Hexgate" })
        .returning("id")
        .executeTakeFirstOrThrow();
      const storeId = store.id;
      const listing = {
        name: "MTA Nexus Night",
        contentHash: "hash",
        lastSeenAt: new Date(),
      };
      const uvsgamesId = 990_901;
      const organizerId = `mta-${crypto.randomUUID()}`;
      const shopId = 990_902;
      const keys = {
        uvsgames: "mta-view-1",
        playriftbound: "990900000000000001",
        playloltcg: "990903",
      };
      await db
        .insertInto("uvsgamesStores")
        .values({ id: uvsgamesId, name: "MTA Hexgate", storeId })
        .execute();
      await db
        .insertInto("uvsgamesEvents")
        .values({
          ...listing,
          externalId: keys.uvsgames,
          startAt: new Date("2032-03-01T18:00:00Z"),
          displayStatus: "complete",
          storeId: uvsgamesId,
        })
        .execute();
      await db
        .insertInto("playriftboundOrganizers")
        .values({ id: organizerId, name: "MTA Hexgate", storeId })
        .execute();
      await db
        .insertInto("playriftboundEvents")
        .values({
          ...listing,
          tournamentId: keys.playriftbound,
          startAt: new Date("2032-03-01T18:00:00Z"),
          organizerId,
        })
        .execute();
      await db
        .insertInto("playloltcgShops")
        .values({ id: shopId, name: "MTA Hexgate", storeId })
        .execute();
      await db
        .insertInto("playloltcgEvents")
        .values({ ...listing, activityShopId: Number(keys.playloltcg), shopId })
        .execute();

      try {
        for (const [provider, externalId] of Object.entries(keys)) {
          const id = await seedEvent(repo, `mta-view-${provider}`, {
            eventDate: "2032-03-01",
            organizer: "MTA Hexgate",
          });
          await repo.insertEventSource({
            metaEventId: id,
            provider,
            externalId,
            label: provider,
            sourceUrl: null,
          });
        }
        const rows = await repo.eventsAtStoresOutside({
          dateFrom: "2032-03-01",
          dateTo: "2032-03-01",
          provider: "topdeck",
        });
        expect(rows.map((row) => row.storeIds)).toEqual([[storeId], [storeId], [storeId]]);
      } finally {
        await db.deleteFrom("uvsgamesEvents").where("externalId", "=", keys.uvsgames).execute();
        await db.deleteFrom("uvsgamesStores").where("id", "=", uvsgamesId).execute();
        await db
          .deleteFrom("playriftboundEvents")
          .where("tournamentId", "=", keys.playriftbound)
          .execute();
        await db.deleteFrom("playriftboundOrganizers").where("id", "=", organizerId).execute();
        await db
          .deleteFrom("playloltcgEvents")
          .where("activityShopId", "=", Number(keys.playloltcg))
          .execute();
        await db.deleteFrom("playloltcgShops").where("id", "=", shopId).execute();
        await db.deleteFrom("stores").where("id", "=", storeId).execute();
      }
    });

    it("finds events at a store in the window that the given provider does not cite", async () => {
      const options = { eventDate: "2032-02-14", organizer: "MTA Bandle Games" };
      const other = await seedEvent(repo, "mta-outside-other", options);
      const own = await seedEvent(repo, "mta-outside-own", options);
      const storeless = await seedEvent(repo, "mta-outside-storeless", {
        eventDate: "2032-02-14",
        organizer: null,
      });
      const late = await seedEvent(repo, "mta-outside-late", {
        ...options,
        eventDate: "2032-02-16",
      });
      await repo.insertEventSource({
        metaEventId: other,
        provider: "uvsgames",
        externalId: "mta-outside-other",
        label: "uvsgames",
        sourceUrl: null,
      });
      await repo.insertEventSource({
        metaEventId: own,
        provider: "playriftbound",
        externalId: "mta-outside-own",
        label: "playriftbound",
        sourceUrl: null,
      });

      const rows = await repo.eventsAtStoresOutside({
        dateFrom: "2032-02-13",
        dateTo: "2032-02-15",
        provider: "playriftbound",
      });
      const ids = rows.map((row) => row.id);

      expect(ids).toContain(other);
      expect(rows.find((row) => row.id === other)?.storeIds).toEqual([]);
      expect(ids).not.toContain(own);
      expect(ids).not.toContain(storeless);
      expect(ids).not.toContain(late);
    });

    it("pages the index and reports the whole match count", async () => {
      const slugs = ["mta-page-a", "mta-page-b", "mta-page-c"];
      for (const [index, slug] of slugs.entries()) {
        await seedEvent(repo, slug, {
          eventDate: `2029-05-0${index + 1}`,
          name: `MTA Page ${slug}`,
        });
      }
      const filters = { from: "2029-05-01", to: "2029-05-31" };

      const first = await repo.eventIndex(filters, {}, { limit: 2, offset: 0 });
      const second = await repo.eventIndex(filters, {}, { limit: 2, offset: 2 });

      expect(first.total).toBe(3);
      expect(first.rows.map((event) => event.slug)).toEqual(["mta-page-c", "mta-page-b"]);
      expect(second.rows.map((event) => event.slug)).toEqual(["mta-page-a"]);
    });

    it("orders by a column the index's headers offer, unknown values last", async () => {
      const named = await seedEvent(repo, "mta-order-de", {
        eventDate: "2029-06-01",
        country: "DE",
      });
      const unknown = await seedEvent(repo, "mta-order-none", {
        eventDate: "2029-06-02",
        country: null,
      });
      const filters = { from: "2029-06-01", to: "2029-06-30" };

      const ascending = await repo.eventIndex(
        filters,
        { by: "country", dir: "asc" },
        { limit: 10, offset: 0 },
      );
      const descending = await repo.eventIndex(
        filters,
        { by: "country", dir: "desc" },
        { limit: 10, offset: 0 },
      );

      expect(ascending.rows.map((event) => event.id)).toEqual([named, unknown]);
      expect(descending.rows.map((event) => event.id)).toEqual([named, unknown]);
    });

    it("breaks a tie on the sort column by tier before name", async () => {
      const local = await seedEvent(repo, "mta-tie-local", {
        eventDate: "2029-06-15",
        name: "MTA Tie Local",
        tier: "local",
      });
      const premier = await seedEvent(repo, "mta-tie-premier", {
        eventDate: "2029-06-15",
        name: "MTA Tie Premier",
        tier: "premier",
      });

      const { rows } = await repo.eventIndex(
        { from: "2029-06-15", to: "2029-06-15" },
        {},
        { limit: 10, offset: 0 },
      );

      expect(rows.map((event) => event.id)).toEqual([premier, local]);
    });

    /**
     * Standings and decklist counts disagree, so a query reading one for the other orders them wrongly.
     * No reported field size, so the players order falls back to the rows held.
     */
    async function seedCountSet(month: string) {
      const crowded = await seedEvent(repo, `mta-count-crowded-${month}`, {
        eventDate: `${month}-01`,
        tier: "premier",
        playerCount: null,
      });
      const listed = await seedEvent(repo, `mta-count-listed-${month}`, {
        eventDate: `${month}-02`,
        tier: "premier",
        playerCount: null,
      });
      const bare = await seedEvent(repo, `mta-count-bare-${month}`, {
        eventDate: `${month}-03`,
        tier: "premier",
        playerCount: null,
      });
      await seedListedPlayer(repo, crowded, { playerName: `MTA Count One ${month}`, rank: 1 });
      await seedDecklessPlayer(repo, crowded, { playerName: `MTA Count Two ${month}`, rank: 2 });
      await seedDecklessPlayer(repo, crowded, { playerName: `MTA Count Three ${month}`, rank: 3 });
      await seedListedPlayer(repo, listed, { playerName: `MTA Count Four ${month}`, rank: 1 });
      await seedListedPlayer(repo, listed, { playerName: `MTA Count Five ${month}`, rank: 2 });
      return { crowded, listed, bare };
    }

    it("orders the index by field size, the standings rows held when none was reported", async () => {
      const { crowded, listed, bare } = await seedCountSet("2030-03");
      const reported = await seedEvent(repo, "mta-count-reported-2030-03", {
        eventDate: "2030-03-04",
        tier: "premier",
        playerCount: 128,
      });
      await seedDecklessPlayer(repo, reported, { playerName: "MTA Count Reported", rank: 1 });
      const filters = { from: "2030-03-01", to: "2030-03-31" };

      const descending = await repo.eventIndex(
        filters,
        { by: "players", dir: "desc" },
        { limit: 10, offset: 0 },
      );
      const ascending = await repo.eventIndex(
        filters,
        { by: "players", dir: "asc" },
        { limit: 10, offset: 0 },
      );

      expect(descending.rows.map((event) => event.id)).toEqual([reported, crowded, listed, bare]);
      // An event with neither a reported size nor standings has no size, and sorts last both ways.
      expect(ascending.rows.map((event) => event.id)).toEqual([listed, crowded, reported, bare]);
      expect(descending.rows.map((event) => event.playerRowCount)).toEqual([1, 3, 2, 0]);
    });

    it("filters the players range on the field size", async () => {
      const { crowded, listed } = await seedCountSet("2030-08");
      const reported = await seedEvent(repo, "mta-count-reported-2030-08", {
        eventDate: "2030-08-04",
        tier: "premier",
        playerCount: 64,
      });
      const filters = { from: "2030-08-01", to: "2030-08-31" };

      const atLeastThree = await repo.eventIndex(
        { ...filters, playersMin: 3 },
        {},
        { limit: 10, offset: 0 },
      );
      const atMostTwo = await repo.eventIndex(
        { ...filters, playersMax: 2 },
        {},
        { limit: 10, offset: 0 },
      );

      expect(atLeastThree.rows.map((event) => event.id).toSorted()).toEqual(
        [crowded, reported].toSorted(),
      );
      expect(atMostTwo.rows.map((event) => event.id)).toEqual([listed]);
    });

    it("orders by decklists held, which ranks the events differently from standings", async () => {
      const { crowded, listed, bare } = await seedCountSet("2030-04");
      const filters = { from: "2030-04-01", to: "2030-04-30" };

      const descending = await repo.eventIndex(
        filters,
        { by: "decks", dir: "desc" },
        { limit: 10, offset: 0 },
      );
      const ascending = await repo.eventIndex(
        filters,
        { by: "decks", dir: "asc" },
        { limit: 10, offset: 0 },
      );

      expect(descending.rows.map((event) => event.id)).toEqual([listed, crowded, bare]);
      expect(ascending.rows.map((event) => event.id)).toEqual([bare, crowded, listed]);
      expect(descending.rows.map((event) => event.deckCount)).toEqual([2, 1, 0]);
    });

    it("counts only the standings of the events the scope keeps", async () => {
      const { crowded, listed, bare } = await seedCountSet("2030-05");
      const excluded = await seedEvent(repo, "mta-count-excluded-2030-05", {
        eventDate: "2030-05-04",
        tier: "local",
      });
      for (const rank of [1, 2, 3, 4]) {
        await seedDecklessPlayer(repo, excluded, {
          playerName: `MTA Count Excluded ${rank}`,
          rank,
        });
      }
      const filters = { from: "2030-05-01", to: "2030-05-31", tiers: ["premier"] };

      const { rows, total } = await repo.eventIndex(
        filters,
        { by: "players", dir: "desc" },
        { limit: 10, offset: 0 },
      );

      expect(rows.map((event) => event.id)).toEqual([crowded, listed, bare]);
      expect(rows.map((event) => event.playerRowCount)).toEqual([3, 2, 0]);
      expect(rows.map((event) => event.deckCount)).toEqual([1, 2, 0]);
      expect(total).toBe(3);
    });

    it("orders by count across the whole archive when nothing narrows it", async () => {
      const { crowded, listed, bare } = await seedCountSet("2030-06");
      const mine = [crowded, listed, bare];
      /** Paged to the end: the archive this shares a database with has no bound. */
      const ours = async (order: MetaEventIndexOrder) => {
        const found: string[] = [];
        for (let offset = 0; ; offset += 200) {
          const { rows, total } = await repo.eventIndex({}, order, { limit: 200, offset });
          found.push(...rows.filter((event) => mine.includes(event.id)).map((event) => event.id));
          if (rows.length === 0 || offset + 200 >= total) {
            return found;
          }
        }
      };

      expect(await ours({ by: "players", dir: "desc" })).toEqual([crowded, listed, bare]);
      expect(await ours({ by: "decks", dir: "asc" })).toEqual([bare, crowded, listed]);
    });

    it("breaks a count tie by tier, then name, then slug", async () => {
      // Seeded backwards from the order the tiebreak chain has to produce.
      const local = await seedEvent(repo, "mta-count-tie-local", {
        eventDate: "2030-07-01",
        name: "MTA Count Tie",
        tier: "local",
      });
      const beta = await seedEvent(repo, "mta-count-tie-beta", {
        eventDate: "2030-07-02",
        name: "MTA Count Tie",
        tier: "premier",
      });
      const alpha = await seedEvent(repo, "mta-count-tie-alpha", {
        eventDate: "2030-07-03",
        name: "MTA Count Tie",
        tier: "premier",
      });
      for (const [index, eventId] of [local, beta, alpha].entries()) {
        await seedDecklessPlayer(repo, eventId, {
          playerName: `MTA Count Tie ${index}`,
          rank: 1,
        });
      }
      const filters = { from: "2030-07-01", to: "2030-07-31" };

      const descending = await repo.eventIndex(
        filters,
        { by: "players", dir: "desc" },
        { limit: 10, offset: 0 },
      );
      const ascending = await repo.eventIndex(
        filters,
        { by: "players", dir: "asc" },
        { limit: 10, offset: 0 },
      );

      expect(descending.rows.map((event) => event.id)).toEqual([alpha, beta, local]);
      expect(ascending.rows.map((event) => event.id)).toEqual([alpha, beta, local]);
    });

    it("counts each facet's values with its own picks lifted", async () => {
      const premier = await seedEvent(repo, "mta-facet-premier", {
        eventDate: "2029-07-01",
        tier: "premier",
        country: "DE",
      });
      await seedListedPlayer(repo, premier, { playerName: "MTA Facet Winner", rank: 1 });
      await seedEvent(repo, "mta-facet-local", {
        eventDate: "2029-07-02",
        tier: "local",
        country: "FR",
      });
      const filters = { from: "2029-07-01", to: "2029-07-31", tiers: ["premier"] };

      const facets = await repo.eventFacetCounts(filters);

      expect(facets.tiers).toEqual([
        { value: "local", count: 1 },
        { value: "premier", count: 1 },
      ]);
      expect(facets.countries).toEqual([{ value: "DE", count: 1 }]);
    });

    it("counts what each holdings choice would leave, and the rows in scope", async () => {
      const withDeck = await seedEvent(repo, "mta-holds-deck", { eventDate: "2026-08-01" });
      await seedListedPlayer(repo, withDeck, { playerName: "MTA Holds Lister", rank: 1 });
      await seedDecklessPlayer(repo, withDeck, { playerName: "MTA Holds Second", rank: 2 });
      await seedEvent(repo, "mta-holds-bare", { eventDate: "2026-08-02" });
      await seedEvent(repo, "mta-holds-ahead", { eventDate: "2099-08-03" });
      // Narrowed by needle, not by date: this shares a database with every
      // other meta test, and the buckets below need events on both sides of today.
      const filters = { q: "mta-holds" };

      const [holdings, totals] = await Promise.all([
        repo.eventHoldingsCounts(filters),
        repo.eventTotals(filters),
      ]);

      expect(holdings).toEqual({
        all: 3,
        decks: 1,
        standings: 1,
        upcoming: 1,
        resultless: 1,
      });
      expect(totals).toEqual({ events: 3, playerRows: 2, decks: 1 });
    });

    it("lists running and not-yet-played events soonest first, past a day of resultless ones", async () => {
      const today = todayUtc();
      const yesterday = shiftUtcDay(today, -1);
      for (let index = 0; index < 30; index++) {
        await seedEvent(repo, `mta-comingup-played-${index}`, { eventDate: yesterday });
      }
      const running = await seedEvent(repo, "mta-comingup-running", { eventDate: today });
      await db
        .updateTable("metaEvents")
        .set({ status: "upcoming" })
        .where("id", "=", running)
        .execute();
      const tomorrow = await seedEvent(repo, "mta-comingup-tomorrow", {
        eventDate: shiftUtcDay(today, 1),
      });
      const later = await seedEvent(repo, "mta-comingup-later", {
        eventDate: shiftUtcDay(today, 9),
      });

      const { rows } = await repo.eventIndex(
        { q: "mta-comingup-", holds: "comingUp", from: yesterday },
        { by: "date", dir: "asc" },
        { limit: 6, offset: 0 },
      );

      expect(rows.map((row) => row.id)).toEqual([running, tomorrow, later]);
    });

    it("splits events by the day-either-side window exactly as the shared rule does", async () => {
      const today = todayUtc();
      const expected = new Map<string, MetaResultsState>();
      for (const offset of [-2, -1, 0, 1, 2]) {
        for (const status of ["upcoming", "in_progress", "complete"] as const) {
          for (const rows of [0, 1]) {
            const eventDate = shiftUtcDay(today, offset);
            const slug = `mta-runwin-${status.replace("_", "-")}-${rows}-${offset + 2}`;
            const id = await seedEvent(repo, slug, { eventDate });
            await db.updateTable("metaEvents").set({ status }).where("id", "=", id).execute();
            if (rows > 0) {
              await seedDecklessPlayer(repo, id, { playerName: `MTA Runwin ${slug}`, rank: 1 });
            }
            expected.set(
              id,
              metaResultsState({ recordedStatus: status, eventDate, playerRowCount: rows }, today),
            );
          }
        }
      }
      const search = "mta-runwin-";

      for (const state of META_RESULTS_STATES) {
        const { rows } = await repo.listEvents(
          { search, results: state },
          { limit: 100, offset: 0 },
        );
        const wanted = [...expected].filter(([, value]) => value === state).map(([id]) => id);
        expect(rows.map((row) => row.id).toSorted()).toEqual(wanted.toSorted());
      }
      const counts = await repo.listCounts({ search });
      for (const state of META_RESULTS_STATES) {
        expect(counts[state]).toBe(
          [...expected.values()].filter((value) => value === state).length,
        );
      }
      const holdings = await repo.eventHoldingsCounts({ q: search });
      expect(holdings).toMatchObject({
        all: 30,
        upcoming: [...expected.values()].filter((value) => value === "notStarted").length,
        resultless: [...expected.values()].filter((value) => value === "noResults").length,
      });
    });

    it("counts events per day under the tournaments page's narrowing", async () => {
      const listed = await seedEvent(repo, "mta-days-listed", {
        eventDate: "2028-01-05",
        tier: "premier",
        country: "DE",
        playerCount: 32,
      });
      await seedListedPlayer(repo, listed, { playerName: "MTA Day Winner", rank: 1 });
      await seedEvent(repo, "mta-days-bare", {
        eventDate: "2028-01-05",
        tier: "local",
        country: "FR",
        playerCount: 8,
      });
      await seedEvent(repo, "mta-days-later", {
        eventDate: "2028-01-09",
        tier: "premier",
        country: "DE",
        playerCount: 64,
      });

      const mine = (days: Record<string, number>) =>
        Object.fromEntries(Object.entries(days).filter(([day]) => day.startsWith("2028-01")));

      expect(mine(await repo.eventDayCounts({}))).toEqual({ "2028-01-05": 2, "2028-01-09": 1 });
      expect(mine(await repo.eventDayCounts({ tiers: ["premier"] }))).toEqual({
        "2028-01-05": 1,
        "2028-01-09": 1,
      });
      expect(mine(await repo.eventDayCounts({ countriesEx: ["de"] }))).toEqual({
        "2028-01-05": 1,
      });
      expect(mine(await repo.eventDayCounts({ holds: "decks" }))).toEqual({ "2028-01-05": 1 });
      expect(mine(await repo.eventDayCounts({ playersMin: 16, playersMax: 40 }))).toEqual({
        "2028-01-05": 1,
      });
      expect(mine(await repo.eventDayCounts({ q: "days-later" }))).toEqual({ "2028-01-09": 1 });
    });

    it("folds a legend's whole record in scope onto its best finish", async () => {
      const older = await seedEvent(repo, "mta-records-older", { eventDate: "2031-02-01" });
      const newer = await seedEvent(repo, "mta-records-newer", { eventDate: "2031-11-01" });
      await seedListedPlayer(repo, newer, { playerName: "MTA Rec Winner", rank: 1 });
      await seedDecklessPlayer(repo, newer, { playerName: "MTA Rec Fourth", rank: 4 });
      await seedDecklessPlayer(repo, older, {
        playerName: "MTA Rec Tier",
        rank: 8,
        rankIsTier: true,
      });
      const filters = { from: "2031-02-01", to: "2031-11-01" };

      const scoped = await repo.scopedLegendRecords(filters);
      const record = scoped.find((row) => row.cardId === legendCardId);

      expect(record).toMatchObject({
        bestRank: 1,
        bestRankIsTier: false,
        bestEventId: newer,
        finishes: 3,
        decklists: 1,
        eventWins: 1,
      });

      const earlyOnly = await repo.scopedLegendRecords({ from: "2031-02-01", to: "2031-02-01" });
      expect(earlyOnly.find((row) => row.cardId === legendCardId)).toMatchObject({
        bestRank: 8,
        bestRankIsTier: true,
        bestEventId: older,
        finishes: 1,
        decklists: 0,
        eventWins: 0,
      });
    });

    it("offers every country the scoped legends placed in, its own pick lifted", async () => {
      const french = await seedEvent(repo, "mta-legend-country-fr", {
        eventDate: "2031-06-01",
        country: "FR",
      });
      const spanish = await seedEvent(repo, "mta-legend-country-es", {
        eventDate: "2031-06-02",
        country: "ES",
      });
      await seedDecklessPlayer(repo, french, { playerName: "MTA Country One", rank: 1 });
      await seedDecklessPlayer(repo, spanish, { playerName: "MTA Country Two", rank: 1 });
      const window = { from: "2031-06-01", to: "2031-06-02" };

      expect(await repo.scopedLegendCountries(window)).toEqual(["ES", "FR"]);
      expect(await repo.scopedLegendCountries({ ...window, countries: ["FR"] })).toEqual([
        "ES",
        "FR",
      ]);
    });

    it("gathers one player's finishes across events, newest first, suffix folded off", async () => {
      const older = await seedEvent(repo, "mta-player-older", { eventDate: "2026-03-01" });
      const newer = await seedEvent(repo, "mta-player-newer", { eventDate: "2026-12-01" });
      await seedListedPlayer(repo, newer, {
        playerName: "MTA Udon Latest",
        rank: 1,
        sourceIdentity: "mta乌冬",
      });
      await seedDecklessPlayer(repo, newer, {
        playerName: "MTA Udon Second",
        rank: 4,
        sourceIdentity: "mta乌冬#2",
      });
      await seedDecklessPlayer(repo, older, {
        playerName: "MTA Udon Older",
        rank: 8,
        sourceIdentity: "mta乌冬#11",
      });
      await seedDecklessPlayer(repo, newer, {
        playerName: "MTA Not Udon",
        rank: 9,
        sourceIdentity: "mta乌冬2",
      });

      const finishes = await repo.finishesForPlayer("mta乌冬");

      expect(finishes.map((row) => [row.eventSlug, row.rank])).toEqual([
        ["mta-player-newer", 1],
        ["mta-player-newer", 4],
        ["mta-player-older", 8],
      ]);
      expect(finishes[0]!.playerName).toBe("MTA Udon Latest");
      expect(finishes[0]!.legendName).toBe("MTA Legend");
      expect(finishes[0]!.shareToken).not.toBeNull();
      expect(finishes[0]!.eventPlayerCount).toBe(64);
      expect(finishes[1]!.shareToken).toBeNull();
    });

    it("holds no page for a row the source filed under no identity", async () => {
      const eventId = await seedEvent(repo, "mta-player-anon");
      await seedDecklessPlayer(repo, eventId, { playerName: "MTA Anon", rank: 1 });

      expect(await repo.finishesForPlayer("MTA Anon")).toEqual([]);
    });

    it("resolves an event by slug with its counts", async () => {
      const eventId = await seedEvent(repo, "mta-by-slug");
      await seedListedPlayer(repo, eventId, { playerName: "MTA Slug", rank: 1 });

      const event = await repo.eventBySlug("mta-by-slug");
      expect(event?.id).toBe(eventId);
      expect(event?.playerRowCount).toBe(1);
      expect(event?.deckCount).toBe(1);
      expect(await repo.eventBySlug("mta-no-such-slug")).toBeUndefined();
    });

    it("returns the whole field, deckless entries included, best finish first", async () => {
      const eventId = await seedEvent(repo, "mta-standings");
      await seedDecklessPlayer(repo, eventId, { playerName: "MTA Fourth", rank: 4 });
      await seedListedPlayer(repo, eventId, {
        playerName: "MTA Winner",
        rank: 1,
        wins: 6,
        losses: 0,
        draws: 1,
      });

      const standings = await standingsFor(repo, eventId);
      expect(standings.map((row) => row.playerName)).toEqual(["MTA Winner", "MTA Fourth"]);
      expect(standings[0]!.legendName).toBe("MTA Legend");
      expect(standings[0]!.championName).toBe("MTA Champion");
      expect(standings[0]!.shareToken).not.toBeNull();
      expect([standings[0]!.wins, standings[0]!.losses, standings[0]!.draws]).toEqual([6, 0, 1]);
      expect(standings[1]!.deckId).toBeNull();
      expect(standings[1]!.listStatus).toBe("none");
    });

    it("takes the podium and nothing deeper, and nothing from an event with no standings", async () => {
      const withPodium = await seedEvent(repo, "mta-winner-one");
      const pending = await seedEvent(repo, "mta-winner-none");
      await seedListedPlayer(repo, withPodium, { playerName: "MTA Champ", rank: 1, wins: 7 });
      await seedDecklessPlayer(repo, withPodium, { playerName: "MTA Runner", rank: 2 });
      await seedDecklessPlayer(repo, withPodium, { playerName: "MTA Third", rank: 3 });
      await seedDecklessPlayer(repo, withPodium, { playerName: "MTA Fourth", rank: 4 });

      const finishes = await repo.topFinishesForEvents([withPodium, pending]);

      expect(finishes).toHaveLength(3);
      expect(finishes.every((row) => row.metaEventId === withPodium)).toBe(true);
      expect(finishes.map((row) => row.playerName)).toEqual([
        "MTA Champ",
        "MTA Runner",
        "MTA Third",
      ]);
      expect(finishes[0]!.wins).toBe(7);
    });

    it("keeps both rows when a source published two first places, ordered by rank then name", async () => {
      const eventId = await seedEvent(repo, "mta-winner-tie");
      await seedDecklessPlayer(repo, eventId, { playerName: "MTA Zed", rank: 1 });
      await seedDecklessPlayer(repo, eventId, { playerName: "MTA Ashe", rank: 1 });
      await seedDecklessPlayer(repo, eventId, { playerName: "MTA Bronze", rank: 2 });

      const finishes = await repo.topFinishesForEvents([eventId]);

      expect(finishes.map((row) => row.playerName)).toEqual(["MTA Ashe", "MTA Zed", "MTA Bronze"]);
    });

    it("takes more event ids than Postgres allows bind parameters", async () => {
      const eventId = await seedEvent(repo, "mta-winner-many");
      await seedDecklessPlayer(repo, eventId, { playerName: "MTA Many", rank: 1 });
      const ids = [...Array.from({ length: 70_000 }, () => crypto.randomUUID()), eventId];

      const finishes = await repo.topFinishesForEvents(ids);

      expect(finishes.map((row) => row.playerName)).toEqual(["MTA Many"]);
    });

    it("pages one event's standings and narrows them the way the page does", async () => {
      const eventId = await seedEvent(repo, "mta-standings-page");
      await seedListedPlayer(repo, eventId, { playerName: "MTA Standings Ana", rank: 1 });
      await seedDecklessPlayer(repo, eventId, { playerName: "MTA Standings Bo", rank: 2 });
      await seedDecklessPlayer(repo, eventId, { playerName: "MTA Standings Cy", rank: 3 });

      const first = await repo.standingsPage(eventId, {}, { limit: 2, offset: 0 });
      const second = await repo.standingsPage(eventId, {}, { limit: 2, offset: 2 });
      const searched = await repo.standingsPage(eventId, { q: "bo" }, { limit: 10, offset: 0 });
      const listed = await repo.standingsPage(
        eventId,
        { withList: true },
        { limit: 10, offset: 0 },
      );
      const byLegend = await repo.standingsPage(
        eventId,
        { legend: legendCardId },
        { limit: 10, offset: 0 },
      );

      expect(first.total).toBe(3);
      expect(first.rows.map((row) => row.playerName)).toEqual([
        "MTA Standings Ana",
        "MTA Standings Bo",
      ]);
      expect(second.rows.map((row) => row.playerName)).toEqual(["MTA Standings Cy"]);
      expect(searched.rows.map((row) => row.playerName)).toEqual(["MTA Standings Bo"]);
      expect(searched.total).toBe(1);
      expect(listed.rows.map((row) => row.playerName)).toEqual(["MTA Standings Ana"]);
      expect(byLegend.total).toBe(3);
    });

    it("narrows one event's standings to the entries without a known legend", async () => {
      const eventId = await seedEvent(repo, "mta-standings-no-legend");
      await seedDecklessPlayer(repo, eventId, { playerName: "MTA Known Ana", rank: 1 });
      await seedDecklessPlayer(repo, eventId, {
        playerName: "MTA Unknown Bo",
        rank: 2,
        withLegend: false,
      });

      const unknown = await repo.standingsPage(
        eventId,
        { legend: NO_LEGEND },
        { limit: 10, offset: 0 },
      );

      expect(unknown.total).toBe(1);
      expect(unknown.rows.map((row) => row.playerName)).toEqual(["MTA Unknown Bo"]);
    });

    it("pages a field that ties on both rank and name without repeating or skipping a row", async () => {
      const eventId = await seedEvent(repo, "mta-standings-tie-page");
      const ana = await seedDecklessPlayer(repo, eventId, { playerName: "MTA Tie Ana", rank: 1 });
      const boA = await seedDecklessPlayer(repo, eventId, { playerName: "MTA Tie Bo", rank: 2 });
      const boB = await seedDecklessPlayer(repo, eventId, { playerName: "MTA Tie Bo", rank: 2 });
      const boC = await seedDecklessPlayer(repo, eventId, { playerName: "MTA Tie Bo", rank: 2 });
      const cy = await seedDecklessPlayer(repo, eventId, { playerName: "MTA Tie Cy", rank: 3 });

      const first = await repo.standingsPage(eventId, {}, { limit: 2, offset: 0 });
      const second = await repo.standingsPage(eventId, {}, { limit: 2, offset: 2 });
      const third = await repo.standingsPage(eventId, {}, { limit: 2, offset: 4 });
      const secondAgain = await repo.standingsPage(eventId, {}, { limit: 2, offset: 2 });

      const paged = [...first.rows, ...second.rows, ...third.rows].map((row) => row.id);
      expect(paged.toSorted()).toEqual([ana, boA, boB, boC, cy].toSorted());
      expect(secondAgain.rows).toEqual(second.rows);
    });

    it("states what the page says about the whole field", async () => {
      const eventId = await seedEvent(repo, "mta-field-summary");
      await seedListedPlayer(repo, eventId, {
        playerName: "MTA Field Ana",
        rank: 1,
        wins: 6,
        losses: 1,
      });
      await seedDecklessPlayer(repo, eventId, { playerName: "MTA Field Bo", rank: 2 });

      const field = await repo.fieldSummaryForEvent(eventId);

      expect(field).toMatchObject({ withLists: 1, hasLegends: true, hasRecords: true });
      expect(field.legends).toEqual([expect.objectContaining({ cardId: legendCardId, count: 2 })]);
      expect(field.hasRuns).toBe(false);
      expect(field.progress).toBeNull();
    });

    it("has records exactly when some row's record would be printed", async () => {
      const parts = [null, 3] as const;
      let index = 0;
      for (const wins of parts) {
        for (const losses of parts) {
          for (const draws of parts) {
            index++;
            const eventId = await seedEvent(repo, `mta-field-records-${index}`);
            await seedDecklessPlayer(repo, eventId, {
              playerName: `MTA Field Records ${index}`,
              rank: 1,
              wins,
              losses,
              draws,
            });

            const field = await repo.fieldSummaryForEvent(eventId);

            expect(field.hasRecords).toBe(formatRecordEnglish(wins, losses, draws) !== null);
          }
        }
      }
    });

    it("names the best finish per legend and the row on the cut line", async () => {
      const eventId = await seedEvent(repo, "mta-best-per-legend");
      await seedDecklessPlayer(repo, eventId, { playerName: "MTA Best Deep", rank: 40 });
      await seedListedPlayer(repo, eventId, { playerName: "MTA Best Top", rank: 3 });
      await seedDecklessPlayer(repo, eventId, {
        playerName: "MTA Best Cut",
        rank: 8,
        wins: 11,
        losses: 2,
      });

      const best = await repo.bestPerLegendForEvent(eventId);
      const cutLine = await repo.cutLineRowForEvent(eventId, 8);
      const tiered = await repo.cutLineRowForEvent(eventId, 40);

      expect(best.map((row) => row.playerName)).toEqual(["MTA Best Top"]);
      expect(cutLine?.playerName).toBe("MTA Best Cut");
      expect(tiered?.playerName).toBe("MTA Best Deep");
    });

    it("breaks a tied best finish by name, as the standings order it", async () => {
      const eventId = await seedEvent(repo, "mta-best-per-legend-tie");
      await seedDecklessPlayer(repo, eventId, { playerName: "MTA Tie Zed", rank: 5 });
      await seedDecklessPlayer(repo, eventId, { playerName: "MTA Tie Ana", rank: 5 });

      const best = await repo.bestPerLegendForEvent(eventId);
      const page = await repo.standingsPage(eventId, {}, { limit: 10, offset: 0 });

      expect(best.map((row) => row.playerName)).toEqual(["MTA Tie Ana"]);
      expect(page.rows[0]?.playerName).toBe("MTA Tie Ana");
    });

    it("orders finishes on one day at one rank by event name, for players and legends alike", async () => {
      const day = "1997-05-10";
      const second = await seedEvent(repo, "mta-tie-order-b", {
        eventDate: day,
        name: "MTA Tie B",
      });
      const first = await seedEvent(repo, "mta-tie-order-a", { eventDate: day, name: "MTA Tie A" });
      for (const eventId of [second, first]) {
        await seedDecklessPlayer(repo, eventId, {
          playerName: "MTA Tie Order",
          rank: 1,
          sourceIdentity: "mta-tie-order",
        });
      }

      const player = await repo.finishesForPlayer("mta-tie-order");
      const legend = await repo.finishesForLegend(legendCardId, { from: day, to: day });

      expect(player.map((row) => row.eventSlug)).toEqual(["mta-tie-order-a", "mta-tie-order-b"]);
      expect(legend.rows.map((row) => row.eventSlug)).toEqual([
        "mta-tie-order-a",
        "mta-tie-order-b",
      ]);
    });

    it("names the same cut-line row when two players tie at the cut rank", async () => {
      const eventId = await seedEvent(repo, "mta-cut-line-tie");
      await seedDecklessPlayer(repo, eventId, {
        playerName: "MTA Cut Zoe",
        rank: 8,
        wins: 10,
        losses: 3,
      });
      await seedDecklessPlayer(repo, eventId, {
        playerName: "MTA Cut Ana",
        rank: 8,
        wins: 11,
        losses: 2,
      });

      const first = await repo.cutLineRowForEvent(eventId, 8);
      const again = await repo.cutLineRowForEvent(eventId, 8);

      expect(first?.playerName).toBe("MTA Cut Ana");
      expect(again?.playerName).toBe("MTA Cut Ana");
    });

    it("reads the rounds of the players asked for, and the cut's own matches", async () => {
      const eventId = await seedEvent(repo, "mta-round-reads");
      const ana = await seedDecklessPlayer(repo, eventId, { playerName: "MTA Round Ana", rank: 1 });
      const bo = await seedDecklessPlayer(repo, eventId, { playerName: "MTA Round Bo", rank: 2 });
      const cy = await seedDecklessPlayer(repo, eventId, { playerName: "MTA Round Cy", rank: 3 });
      await repo.upsertEventMatches([
        {
          metaEventId: eventId,
          sourceMatchId: "mta-round-1",
          sourceRoundId: "1",
          phaseOrder: 0,
          roundNumber: 1,
          tableNumber: 1,
          isBye: false,
          isDraw: false,
          player1Id: ana,
          player2Id: bo,
          winnerId: ana,
          gamesWonP1: 2,
          gamesWonP2: 0,
        },
        {
          metaEventId: eventId,
          sourceMatchId: "mta-round-2",
          sourceRoundId: "2",
          phaseOrder: 1,
          roundNumber: 1,
          tableNumber: 1,
          isBye: false,
          isDraw: false,
          player1Id: bo,
          player2Id: cy,
          winnerId: bo,
          gamesWonP1: 2,
          gamesWonP2: 1,
        },
      ]);

      const mine = await repo.matchesForPlayers(eventId, [ana]);
      const cut = await repo.matchesInPhases(eventId, [1]);

      expect(mine.map((row) => row.sourceMatchId)).toEqual(["mta-round-1"]);
      expect(cut.map((row) => row.sourceMatchId)).toEqual(["mta-round-2"]);
      expect(await repo.matchesForPlayers(eventId, [])).toEqual([]);
      expect(await repo.matchesInPhases(eventId, [])).toEqual([]);
    });

    it("finds a standings row by the key its player page answers to", async () => {
      const eventId = await seedEvent(repo, "mta-row-by-key");
      await seedDecklessPlayer(repo, eventId, {
        playerName: "MTA Keyed",
        rank: 4,
        sourceIdentity: "mtaKeyed#3",
      });

      const row = await repo.standingsRowByKey(eventId, "mtaKeyed");

      expect(row?.playerName).toBe("MTA Keyed");
      expect(await repo.standingsRowByKey(eventId, "nobody")).toBeUndefined();
    });

    it("names the same standings row every time a folded key holds two rows at one rank", async () => {
      const eventId = await seedEvent(repo, "mta-row-by-key-tie");
      const one = await seedDecklessPlayer(repo, eventId, {
        playerName: "MTA Keyed Tie One",
        rank: 4,
        sourceIdentity: "mtaKeyedTie#1",
      });
      const two = await seedDecklessPlayer(repo, eventId, {
        playerName: "MTA Keyed Tie Two",
        rank: 4,
        sourceIdentity: "mtaKeyedTie#2",
      });

      const row = await repo.standingsRowByKey(eventId, "mtaKeyedTie");
      const again = await repo.standingsRowByKey(eventId, "mtaKeyedTie");

      expect(row?.id).toBe([one, two].toSorted()[0]);
      expect(again?.id).toBe(row?.id);
    });

    it("reads the card index of one event's decks and nothing else", async () => {
      const mine = await seedEvent(repo, "mta-cards-one-event");
      const other = await seedEvent(repo, "mta-cards-other-event");
      const { deckId } = await seedListedPlayer(repo, mine, {
        playerName: "MTA Cards Mine",
        rank: 1,
      });
      const { deckId: theirs } = await seedListedPlayer(repo, other, {
        playerName: "MTA Cards Theirs",
        rank: 1,
      });

      const rows = await repo.allDeckCards({ eventSlug: "mta-cards-one-event" });
      const deckIds = new Set(rows.map((row) => row.deckId));

      expect(deckIds.has(deckId)).toBe(true);
      expect(deckIds.has(theirs)).toBe(false);
    });

    it("asks nothing of the database for an empty event list", async () => {
      expect(await repo.topFinishesForEvents([])).toEqual([]);
    });

    it("reports later deck and standings batches as bursts, newest first", async () => {
      const eventId = await seedEvent(repo, "mta-activity-late");
      const { deckId } = await seedListedPlayer(repo, eventId, {
        playerName: "MTA Fresh",
        rank: 1,
      });
      await seedDecklessPlayer(repo, eventId, { playerName: "MTA Later", rank: 2 });
      await ctx!.db
        .updateTable("metaEvents")
        .set({ createdAt: new Date("2026-08-20T10:00:00Z") })
        .where("id", "=", eventId)
        .execute();
      await ctx!.db
        .updateTable("metaEventPlayers")
        .set({ createdAt: new Date("2026-08-22T09:00:00Z") })
        .where("metaEventId", "=", eventId)
        .execute();
      await ctx!.db
        .updateTable("decks")
        .set({ createdAt: new Date("2026-08-23T09:00:00Z") })
        .where("id", "=", deckId)
        .execute();

      const rows = await repo.recentActivity(500);
      const mine = rows.filter((row) => row.eventSlug === "mta-activity-late");

      expect(mine.map((row) => row.kind)).toEqual(["decks-added", "results-added", "event-added"]);
      expect(mine[0]!.count).toBe(1);
      expect(mine[1]!.count).toBe(2);
      expect(mine[2]!.count).toBeNull();
      expect(mine[0]!.eventName).toBe("MTA mta-activity-late");
    });

    it("folds rows landing on the event's own creation day into its one row", async () => {
      const eventId = await seedEvent(repo, "mta-activity-fold");
      const { deckId } = await seedListedPlayer(repo, eventId, { playerName: "MTA Same", rank: 1 });
      const sameDay = new Date("2026-08-20T10:00:00Z");
      await ctx!.db
        .updateTable("metaEvents")
        .set({ createdAt: sameDay })
        .where("id", "=", eventId)
        .execute();
      await ctx!.db
        .updateTable("metaEventPlayers")
        .set({ createdAt: new Date("2026-08-20T12:00:00Z") })
        .where("metaEventId", "=", eventId)
        .execute();
      await ctx!.db
        .updateTable("decks")
        .set({ createdAt: new Date("2026-08-20T14:00:00Z") })
        .where("id", "=", deckId)
        .execute();

      const rows = await repo.recentActivity(500);
      const mine = rows.filter((row) => row.eventSlug === "mta-activity-fold");

      expect(mine.map((row) => row.kind)).toEqual(["event-added"]);
    });

    it("leaves the champion null when the standings row names none", async () => {
      const eventId = await seedEvent(repo, "mta-no-champion");
      await seedListedPlayer(repo, eventId, {
        playerName: "MTA Bare",
        rank: 1,
        withChampion: false,
      });

      const [row] = await standingsFor(repo, eventId);
      expect(row!.legendCardId).toBe(legendCardId);
      expect(row!.championCardId).toBeNull();
      expect(row!.championName).toBeNull();
    });

    it("lists only the entries a list is known for in the deck browser", async () => {
      const eventId = await seedEvent(repo, "mta-summaries", { name: "MTA Summaries" });
      await seedListedPlayer(repo, eventId, {
        playerName: "MTA Second",
        rank: 4,
        wins: 3,
        losses: 3,
        draws: 0,
      });
      await seedListedPlayer(repo, eventId, { playerName: "MTA First", rank: 1 });
      await seedDecklessPlayer(repo, eventId, { playerName: "MTA Unlisted", rank: 8 });

      const summaries = await repo.allDeckSummaries();
      const decks = summaries.rows.filter((deck) => deck.eventSlug === "mta-summaries");
      expect(decks.map((deck) => deck.playerName)).toEqual(["MTA First", "MTA Second"]);
      expect(decks[0]!.legendName).toBe("MTA Legend");
      expect(decks[0]!.championName).toBe("MTA Champion");
      expect(decks[0]!.eventName).toBe("MTA Summaries");
      expect(decks[0]!.eventDate).toBe("2026-08-01");
      expect(decks[0]!.deckName).toBe("MTA First Deck");
      expect(decks[1]!.wins).toBe(3);
    });

    it("keeps only the decks inside an inclusive event-date window", async () => {
      const before = await seedEvent(repo, "mta-range-before", { eventDate: "2026-01-31" });
      const inside = await seedEvent(repo, "mta-range-inside", { eventDate: "2026-02-01" });
      const after = await seedEvent(repo, "mta-range-after", { eventDate: "2026-03-02" });
      await seedListedPlayer(repo, before, { playerName: "MTA Before", rank: 1 });
      await seedListedPlayer(repo, inside, { playerName: "MTA Inside", rank: 1 });
      await seedListedPlayer(repo, after, { playerName: "MTA After", rank: 1 });

      const scoped = await repo.allDeckSummaries({ from: "2026-02-01", to: "2026-03-01" });
      const slugs = new Set(scoped.rows.map((deck) => deck.eventSlug));

      expect(slugs.has("mta-range-inside")).toBe(true);
      expect(slugs.has("mta-range-before")).toBe(false);
      expect(slugs.has("mta-range-after")).toBe(false);
    });

    it("treats both window bounds as inclusive", async () => {
      const openDay = await seedEvent(repo, "mta-range-open", { eventDate: "2026-04-01" });
      const closeDay = await seedEvent(repo, "mta-range-close", { eventDate: "2026-04-30" });
      await seedListedPlayer(repo, openDay, { playerName: "MTA Open", rank: 1 });
      await seedListedPlayer(repo, closeDay, { playerName: "MTA Close", rank: 1 });

      const scoped = await repo.allDeckSummaries({ from: "2026-04-01", to: "2026-04-30" });
      const slugs = new Set(scoped.rows.map((deck) => deck.eventSlug));

      expect(slugs.has("mta-range-open")).toBe(true);
      expect(slugs.has("mta-range-close")).toBe(true);
    });

    it("returns every archived deck when the window names no bound", async () => {
      const eventId = await seedEvent(repo, "mta-range-none", { eventDate: "2025-06-01" });
      await seedListedPlayer(repo, eventId, { playerName: "MTA Unbounded", rank: 1 });

      const all = await repo.allDeckSummaries({ limit: 10_000 });
      const defaulted = await repo.allDeckSummaries();
      const bounded = await repo.allDeckSummaries({});

      expect(all.rows.some((deck) => deck.eventSlug === "mta-range-none")).toBe(true);
      expect(all.total).toBe(all.rows.length);
      expect(bounded.rows.map((deck) => deck.playerId)).toEqual(
        defaulted.rows.map((deck) => deck.playerId),
      );
    });

    it("narrows the deck list to one legend and one player", async () => {
      const eventId = await seedEvent(repo, "mta-deck-filters", { eventDate: "2027-01-05" });
      await seedListedPlayer(repo, eventId, {
        playerName: "MTA Filter One",
        rank: 1,
        sourceIdentity: "mta-filter-one#1",
      });
      await seedListedPlayer(repo, eventId, {
        playerName: "MTA Filter Two",
        rank: 2,
        sourceIdentity: "mta-filter-two#4",
      });

      const window = { from: "2027-01-05", to: "2027-01-05" };
      const byLegend = await repo.allDeckSummaries({ ...window, legend: legendCardId });
      const byOtherLegend = await repo.allDeckSummaries({ ...window, legend: championCardId });
      const byPlayer = await repo.allDeckSummaries({ ...window, player: "mta-filter-two" });

      expect(byLegend.rows.map((deck) => deck.playerName)).toEqual([
        "MTA Filter One",
        "MTA Filter Two",
      ]);
      expect(byOtherLegend.rows).toEqual([]);
      expect(byPlayer.rows.map((deck) => deck.playerName)).toEqual(["MTA Filter Two"]);
    });

    it("narrows the deck list by an included tier and an excluded country", async () => {
      const premier = await seedEvent(repo, "mta-deck-facets-premier", {
        eventDate: "2027-08-02",
        tier: "premier",
        country: "FR",
      });
      const store = await seedEvent(repo, "mta-deck-facets-store", {
        eventDate: "2027-08-03",
        tier: "local",
        country: "FR",
      });
      const german = await seedEvent(repo, "mta-deck-facets-de", {
        eventDate: "2027-08-04",
        tier: "premier",
        country: "DE",
      });
      const unplaced = await seedEvent(repo, "mta-deck-facets-nowhere", {
        eventDate: "2027-08-05",
        tier: "premier",
      });
      await seedListedPlayer(repo, premier, { playerName: "MTA Facet Premier", rank: 1 });
      await seedListedPlayer(repo, store, { playerName: "MTA Facet Store", rank: 1 });
      await seedListedPlayer(repo, german, { playerName: "MTA Facet German", rank: 1 });
      await seedListedPlayer(repo, unplaced, { playerName: "MTA Facet Unplaced", rank: 1 });

      const window = { from: "2027-08-02", to: "2027-08-05" };
      const tiered = await repo.allDeckSummaries({ ...window, tiers: ["premier"] });
      const excluded = await repo.allDeckSummaries({ ...window, countriesEx: ["DE"] });

      expect(tiered.rows.map((deck) => deck.playerName)).not.toContain("MTA Facet Store");
      expect(tiered.total).toBe(3);
      // An event with no country on file is inside every exclude: "all but
      // Germany" is a claim about Germany, not about unplaced events.
      expect(excluded.rows.map((deck) => deck.playerName)).toEqual([
        "MTA Facet Unplaced",
        "MTA Facet Store",
        "MTA Facet Premier",
      ]);
    });

    it("counts the whole match while returning only the capped rows", async () => {
      const eventId = await seedEvent(repo, "mta-deck-limit", { eventDate: "2027-02-05" });
      await seedListedPlayer(repo, eventId, { playerName: "MTA Cap One", rank: 1 });
      await seedListedPlayer(repo, eventId, { playerName: "MTA Cap Two", rank: 2 });
      await seedListedPlayer(repo, eventId, { playerName: "MTA Cap Three", rank: 3 });

      const capped = await repo.allDeckSummaries({
        from: "2027-02-05",
        to: "2027-02-05",
        limit: 2,
      });

      expect(capped.rows.map((deck) => deck.playerName)).toEqual(["MTA Cap One", "MTA Cap Two"]);
      expect(capped.total).toBe(3);
    });

    it("counts the matches and their events whether or not the page is full", async () => {
      const first = await seedEvent(repo, "mta-deck-count-one", { eventDate: "2027-02-10" });
      const second = await seedEvent(repo, "mta-deck-count-two", { eventDate: "2027-02-11" });
      await seedListedPlayer(repo, first, { playerName: "MTA Count One", rank: 1 });
      await seedListedPlayer(repo, first, { playerName: "MTA Count Two", rank: 2 });
      await seedListedPlayer(repo, second, { playerName: "MTA Count Three", rank: 1 });
      const window = { from: "2027-02-10", to: "2027-02-11" };

      const short = await repo.allDeckSummaries({ ...window, limit: 5 });
      const full = await repo.allDeckSummaries({ ...window, limit: 1 });
      const later = await repo.allDeckSummaries({ ...window, limit: 5, offset: 2 });

      expect(short).toMatchObject({ total: 3, eventCount: 2 });
      expect(full).toMatchObject({ total: 3, eventCount: 2 });
      expect(later).toMatchObject({ total: 3, eventCount: 2 });
    });

    it("curates to the best finish per legend per event, and pages what is left", async () => {
      const first = await seedEvent(repo, "mta-deck-curated-one", { eventDate: "2027-03-05" });
      const second = await seedEvent(repo, "mta-deck-curated-two", { eventDate: "2027-03-06" });
      await seedListedPlayer(repo, first, { playerName: "MTA Curate Winner", rank: 1 });
      await seedListedPlayer(repo, first, { playerName: "MTA Curate Second", rank: 2 });
      await seedListedPlayer(repo, second, { playerName: "MTA Curate Other", rank: 4 });

      const window = { from: "2027-03-05", to: "2027-03-06" };
      const curated = await repo.allDeckSummaries({ ...window, curated: true });
      const page = await repo.allDeckSummaries({ ...window, curated: true, limit: 1, offset: 1 });

      expect(curated.rows.map((deck) => deck.playerName)).toEqual([
        "MTA Curate Other",
        "MTA Curate Winner",
      ]);
      expect(curated.total).toBe(2);
      expect(page.rows.map((deck) => deck.playerName)).toEqual(["MTA Curate Winner"]);
      expect(page.total).toBe(2);
    });

    it("orders by finish across the window and narrows to the events and bound asked for", async () => {
      const first = await seedEvent(repo, "mta-deck-sort-one", { eventDate: "2027-04-05" });
      const second = await seedEvent(repo, "mta-deck-sort-two", { eventDate: "2027-04-06" });
      await seedListedPlayer(repo, first, { playerName: "MTA Sort Winner", rank: 1 });
      await seedListedPlayer(repo, first, { playerName: "MTA Sort Eighth", rank: 8 });
      await seedListedPlayer(repo, second, { playerName: "MTA Sort Fourth", rank: 4 });

      const window = { from: "2027-04-05", to: "2027-04-06" };
      const byFinish = await repo.allDeckSummaries({ ...window, by: "finish", dir: "asc" });
      const named = await repo.allDeckSummaries({ ...window, events: ["mta-deck-sort-two"] });
      const bounded = await repo.allDeckSummaries({ ...window, maxRank: 4 });
      const byLegend = await repo.allDeckSummaries({ ...window, legends: [legendCardId] });

      expect(byFinish.rows.map((deck) => deck.playerName)).toEqual([
        "MTA Sort Winner",
        "MTA Sort Fourth",
        "MTA Sort Eighth",
      ]);
      expect(named.rows.map((deck) => deck.playerName)).toEqual(["MTA Sort Fourth"]);
      expect(bounded.rows.map((deck) => deck.playerName)).toEqual([
        "MTA Sort Fourth",
        "MTA Sort Winner",
      ]);
      expect(byLegend.total).toBe(3);
    });

    it("counts each deck facet with its own picks lifted, the picked events first", async () => {
      const first = await seedEvent(repo, "mta-deck-facet-one", {
        eventDate: "2027-05-05",
        country: "FR",
      });
      const second = await seedEvent(repo, "mta-deck-facet-two", {
        eventDate: "2027-05-06",
        country: "ES",
      });
      await seedListedPlayer(repo, first, { playerName: "MTA Count Winner", rank: 1 });
      await seedListedPlayer(repo, first, { playerName: "MTA Count Eighth", rank: 8 });
      await seedListedPlayer(repo, second, { playerName: "MTA Count Second", rank: 2 });

      const facets = await repo.deckFacetCounts({
        from: "2027-05-05",
        to: "2027-05-06",
        events: ["mta-deck-facet-one"],
        maxRank: 4,
      });

      expect(facets.events).toEqual([
        {
          slug: "mta-deck-facet-one",
          name: "MTA mta-deck-facet-one",
          eventDate: "2027-05-05",
          count: 1,
        },
        {
          slug: "mta-deck-facet-two",
          name: "MTA mta-deck-facet-two",
          eventDate: "2027-05-06",
          count: 1,
        },
      ]);
      expect(facets.finishes).toEqual([
        { value: 1, count: 1 },
        { value: 4, count: 1 },
        { value: 8, count: 2 },
        { value: 16, count: 2 },
      ]);
      expect(facets.legends).toEqual([
        expect.objectContaining({ cardId: legendCardId, name: "MTA Legend", count: 1 }),
      ]);
      expect(facets.countries).toEqual(["FR"]);

      const byCountry = await repo.deckFacetCounts({
        from: "2027-05-05",
        to: "2027-05-06",
        countries: ["FR"],
      });

      expect(byCountry.countries).toEqual(["ES", "FR"]);
    });

    it("offers a picked event the scope counted no decks for first, at count 0", async () => {
      const counted = await seedEvent(repo, "mta-facet-lift-counted", { eventDate: "2028-03-06" });
      await seedEvent(repo, "mta-facet-lift-empty", { eventDate: "2028-03-05" });
      await seedListedPlayer(repo, counted, { playerName: "MTA Lift Counted", rank: 1 });

      const facets = await repo.deckFacetCounts({
        from: "2028-03-06",
        to: "2028-03-06",
        events: ["mta-facet-lift-empty"],
      });

      expect(facets.events).toEqual([
        {
          slug: "mta-facet-lift-empty",
          name: "MTA mta-facet-lift-empty",
          eventDate: "2028-03-05",
          count: 0,
        },
        {
          slug: "mta-facet-lift-counted",
          name: "MTA mta-facet-lift-counted",
          eventDate: "2028-03-06",
          count: 1,
        },
      ]);
    });

    it("offers a picked legend the scope counted no decks for, named and at count 0", async () => {
      const eventId = await seedEvent(repo, "mta-facet-lift-legend", { eventDate: "2028-03-08" });
      await seedListedPlayer(repo, eventId, { playerName: "MTA Lift Legend", rank: 1 });
      const unplayed = await seedCard("MTA Unplayed", "mta-unplayed", "legend", ["MTA Ahri"]);

      const facets = await repo.deckFacetCounts({
        from: "2028-03-08",
        to: "2028-03-08",
        legends: [unplayed],
      });
      const byCard = new Map(facets.legends.map((row) => [row.cardId, row]));

      expect(byCard.get(unplayed)).toEqual(
        expect.objectContaining({ name: "MTA Unplayed", tags: ["MTA Ahri"], count: 0 }),
      );
      expect(byCard.get(legendCardId)?.count).toBe(1);
    });

    it("counts a picked value the scope does have decks for exactly once", async () => {
      const eventId = await seedEvent(repo, "mta-facet-lift-dedupe", { eventDate: "2028-03-10" });
      await seedListedPlayer(repo, eventId, { playerName: "MTA Lift Dedupe One", rank: 1 });
      await seedListedPlayer(repo, eventId, { playerName: "MTA Lift Dedupe Two", rank: 2 });

      const facets = await repo.deckFacetCounts({
        from: "2028-03-10",
        to: "2028-03-10",
        events: ["mta-facet-lift-dedupe"],
        legends: [legendCardId],
      });

      expect(facets.events).toEqual([
        {
          slug: "mta-facet-lift-dedupe",
          name: "MTA mta-facet-lift-dedupe",
          eventDate: "2028-03-10",
          count: 2,
        },
      ]);
      expect(facets.legends).toEqual([
        expect.objectContaining({ cardId: legendCardId, name: "MTA Legend", count: 2 }),
      ]);
    });

    it("keeps only the card rows of decks inside the window", async () => {
      const inside = await seedEvent(repo, "mta-cards-inside", { eventDate: "2026-05-10" });
      const outside = await seedEvent(repo, "mta-cards-outside", { eventDate: "2026-06-10" });
      const { deckId: insideDeck } = await seedListedPlayer(repo, inside, {
        playerName: "MTA Cards Inside",
        rank: 1,
      });
      const { deckId: outsideDeck } = await seedListedPlayer(repo, outside, {
        playerName: "MTA Cards Outside",
        rank: 1,
      });

      const rows = await repo.allDeckCards({
        from: "2026-05-01",
        to: "2026-05-31",
        events: ["mta-cards-inside", "mta-cards-outside"],
      });
      const deckIds = new Set(rows.map((row) => row.deckId));

      expect(deckIds.has(insideDeck)).toBe(true);
      expect(deckIds.has(outsideDeck)).toBe(false);
    });

    it("covers the page the grid shows and no deck beyond it", async () => {
      const eventId = await seedEvent(repo, "mta-cards-paged", { eventDate: "2027-03-03" });
      const { deckId: first } = await seedListedPlayer(repo, eventId, {
        playerName: "MTA Paged First",
        rank: 1,
      });
      const { deckId: second } = await seedListedPlayer(repo, eventId, {
        playerName: "MTA Paged Second",
        rank: 2,
      });
      const narrowing = { events: ["mta-cards-paged"], by: "finish", dir: "asc" } as const;

      const page = await repo.allDeckCards({ ...narrowing, limit: 1, offset: 0 });
      const next = await repo.allDeckCards({ ...narrowing, limit: 1, offset: 1 });

      expect(new Set(page.map((row) => row.deckId))).toEqual(new Set([first]));
      expect(new Set(next.map((row) => row.deckId))).toEqual(new Set([second]));
    });

    it("names the same decks in the grid and the card index when event, finish and name tie", async () => {
      const eventId = await seedEvent(repo, "mta-cards-tied", { eventDate: "2027-03-04" });
      const tied = { playerName: "MTA Tied Brand", rank: 2 } as const;
      const { deckId: one } = await seedListedPlayer(repo, eventId, tied);
      const { deckId: two } = await seedListedPlayer(repo, eventId, tied);
      const { deckId: three } = await seedListedPlayer(repo, eventId, tied);
      const { deckId: four } = await seedListedPlayer(repo, eventId, tied);
      const narrowing = { events: ["mta-cards-tied"] } as const;

      const grid = await repo.allDeckSummaries({ ...narrowing, limit: 2, offset: 0 });
      const gridNext = await repo.allDeckSummaries({ ...narrowing, limit: 2, offset: 2 });
      const cards = await repo.allDeckCards({ ...narrowing, limit: 2, offset: 0 });
      const cardsNext = await repo.allDeckCards({ ...narrowing, limit: 2, offset: 2 });

      const paged = [...grid.rows, ...gridNext.rows].map((deck) => deck.deckId);
      expect(paged.toSorted()).toEqual([one, two, three, four].toSorted());
      expect(new Set(cards.map((row) => row.deckId))).toEqual(
        new Set(grid.rows.map((deck) => deck.deckId)),
      );
      expect(new Set(cardsNext.map((row) => row.deckId))).toEqual(
        new Set(gridNext.rows.map((deck) => deck.deckId)),
      );
    });

    it("reports each archived list's cards, summing every zone but the sideboard", async () => {
      const eventId = await seedEvent(repo, "mta-deck-cards");
      const { deckId } = await seedListedPlayer(repo, eventId, {
        playerName: "MTA Carded",
        rank: 1,
        withSideboard: true,
      });

      const all = await repo.allDeckCards({ eventSlug: "mta-deck-cards" });
      const rows = all.filter((row) => row.deckId === deckId);
      expect(
        rows.map((row) => ({
          cardId: row.cardId,
          quantity: row.quantity,
          sideboard: row.sideboard,
        })),
      ).toEqual(
        expect.arrayContaining([
          { cardId: legendCardId, quantity: 1, sideboard: false },
          { cardId: championCardId, quantity: 3, sideboard: false },
          { cardId: spellCardId, quantity: 3, sideboard: false },
          { cardId: spellCardId, quantity: 2, sideboard: true },
        ]),
      );
      expect(rows).toHaveLength(4);
    });

    it("holds one standings row per deck, which is what keeps the card index unfanned", async () => {
      const eventId = await seedEvent(repo, "mta-deck-cards-unique");
      const { deckId } = await seedListedPlayer(repo, eventId, {
        playerName: "MTA Owner",
        rank: 1,
      });
      const otherId = await seedDecklessPlayer(repo, eventId, {
        playerName: "MTA Claimant",
        rank: 2,
      });

      await expect(
        db
          .updateTable("metaEventPlayers")
          .set({ deckId, listStatus: "full" })
          .where("id", "=", otherId)
          .execute(),
      ).rejects.toThrow();
    });

    it("returns the standings context for one deck, and nothing for a foreign deck", async () => {
      const eventId = await seedEvent(repo, "mta-context", { name: "MTA Context" });
      const { playerId, deckId } = await seedListedPlayer(repo, eventId, {
        playerName: "MTA Player",
        rank: 8,
        rankIsTier: true,
        wins: 6,
        losses: 2,
        draws: 0,
      });

      const context = await repo.contextForDeck(deckId);
      expect(context).toEqual({
        playerId,
        listStatus: "full",
        playerName: "MTA Player",
        sourceIdentity: null,
        rank: 8,
        rankIsTier: true,
        wins: 6,
        losses: 2,
        draws: 0,
        eventSlug: "mta-context",
        eventName: "MTA Context",
        eventDate: "2026-08-01",
        eventFormat: FORMAT,
        eventTier: "local",
        eventCountry: null,
        eventPlayerCount: 64,
      });
      expect(await repo.contextForDeck(crypto.randomUUID())).toBeUndefined();
    });

    it("sums the card count for the admin table and reports zero without a list", async () => {
      const eventId = await seedEvent(repo, "mta-admin-players");
      await seedListedPlayer(repo, eventId, { playerName: "MTA Admin", rank: 1 });
      await seedDecklessPlayer(repo, eventId, { playerName: "MTA Deckless", rank: 2 });

      const [listed, deckless] = await repo.adminPlayersForEvent(eventId);
      // 1 legend + 3 champion + 3 main.
      expect(listed!.cardCount).toBe(7);
      expect(listed!.deckFormat).toBe(FORMAT);
      expect(listed!.shareToken).toMatch(/^mta/u);
      expect(deckless!.cardCount).toBe(0);
      expect(deckless!.deckFormat).toBeNull();
      expect(deckless!.shareToken).toBeNull();
    });

    it("returns the live rows a candidate diffs against", async () => {
      const eventId = await seedEvent(repo, "mta-live-rows");
      const { playerId, deckId } = await seedListedPlayer(repo, eventId, {
        playerName: "MTA Live",
        rank: 1,
      });

      const [row] = await repo.livePlayersByIds([playerId]);
      expect(row!.metaEventId).toBe(eventId);
      expect(row!.deckId).toBe(deckId);
      expect(row!.deckName).toBe("MTA Live Deck");
      expect(row!.listStatus).toBe("full");
      expect(await repo.livePlayersByIds([])).toEqual([]);
    });
  });

  describe("event phases", () => {
    function phase(eventId: string, order: number, overrides: Partial<NewMetaEventPhase> = {}) {
      return {
        metaEventId: eventId,
        phaseOrder: order,
        name: `MTA Phase ${order}`,
        roundType: "swiss",
        roundCount: 6,
        rankRequired: null,
        maxGameWins: 2,
        ...overrides,
      };
    }

    it("replaces the published list wholesale and reads it back in play order", async () => {
      const eventId = await seedEvent(repo, "mta-phases");
      expect(await repo.phasesForEvent(eventId)).toEqual([]);

      await repo.replaceEventPhases(eventId, [
        phase(eventId, 1, {
          name: "MTA Top 8",
          roundType: "singleElimination",
          roundCount: 3,
          rankRequired: 8,
        }),
        phase(eventId, 0),
      ]);

      const phases = await repo.phasesForEvent(eventId);
      expect(phases.map((row) => row.name)).toEqual(["MTA Phase 0", "MTA Top 8"]);
      expect(phases[1]).toMatchObject({
        roundType: "singleElimination",
        roundCount: 3,
        rankRequired: 8,
        maxGameWins: 2,
      });

      await repo.replaceEventPhases(eventId, [
        phase(eventId, 0, { roundCount: 5, maxGameWins: null }),
      ]);
      const replaced = await repo.phasesForEvent(eventId);
      expect(replaced).toHaveLength(1);
      expect(replaced[0]).toMatchObject({ roundCount: 5, maxGameWins: null });

      await repo.replaceEventPhases(eventId, []);
      expect(await repo.phasesForEvent(eventId)).toEqual([]);
    });

    it("keeps two events' phases apart and holds the order unique within one", async () => {
      const mine = await seedEvent(repo, "mta-phases-mine");
      const other = await seedEvent(repo, "mta-phases-other");
      await repo.replaceEventPhases(mine, [phase(mine, 0)]);
      await repo.replaceEventPhases(other, [phase(other, 0, { name: "MTA Other Phase" })]);

      const theirs = await repo.phasesForEvent(other);
      expect(await repo.phasesForEvent(mine)).toHaveLength(1);
      expect(theirs.map((row) => row.name)).toEqual(["MTA Other Phase"]);

      await expect(
        db.insertInto("metaEventPhases").values(phase(mine, 0)).execute(),
      ).rejects.toThrow(/uq_meta_event_phases_order/u);
    });
  });

  describe("counts", () => {
    it("counts standings rows and decks within the scope", async () => {
      // Every suite seeds into the same archive and the window is not this
      // test's to own, so the assertion is on the movement it causes.
      const scope = { from: "2026-06-01", to: "2026-06-30" };
      const before = {
        totals: await repo.eventTotals(scope),
        tiers: await repo.eventTierCounts(scope),
      };

      const inScope = await seedEvent(repo, "mta-stats-in", { eventDate: "2026-06-15" });
      const outOfScope = await seedEvent(repo, "mta-stats-out", { eventDate: "2026-01-15" });
      await seedListedPlayer(repo, inScope, { playerName: "MTA Stats A", rank: 1 });
      // A partial list has a complete main deck, so it counts like a full one.
      await seedListedPlayer(repo, inScope, {
        playerName: "MTA Stats B",
        rank: 2,
        listStatus: "partial",
      });
      await seedDecklessPlayer(repo, inScope, { playerName: "MTA Stats C", rank: 3 });
      await seedListedPlayer(repo, outOfScope, { playerName: "MTA Stats D", rank: 1 });

      const totals = await repo.eventTotals(scope);
      expect(totals.playerRows).toBe(before.totals.playerRows + 3);
      expect(totals.decks).toBe(before.totals.decks + 2);
      expect(totals.events).toBe(before.totals.events + 1);
      const tiers = await repo.eventTierCounts(scope);
      expect(tiers.withResults.local).toBe(before.tiers.withResults.local + 1);
      const latest = await repo.latestResultDate(scope);
      expect(latest !== null && latest >= "2026-06-15" && latest <= "2026-06-30").toBe(true);
    });

    it("keeps the event's stored counts in step with its standings rows", async () => {
      const first = await seedEvent(repo, "mta-counts-first");
      const second = await seedEvent(repo, "mta-counts-second");
      const counts = async (id: string) => {
        const event = await repo.eventById(id);
        return [event?.playerRowCount, event?.deckCount];
      };

      await seedListedPlayer(repo, first, { playerName: "MTA Counts A", rank: 1 });
      const decklessId = await seedDecklessPlayer(repo, first, {
        playerName: "MTA Counts B",
        rank: 2,
      });
      expect(await counts(first)).toEqual([2, 1]);

      await db
        .updateTable("metaEventPlayers")
        .set({ rank: 3 })
        .where("id", "=", decklessId)
        .execute();
      expect(await counts(first)).toEqual([2, 1]);

      await db
        .updateTable("metaEventPlayers")
        .set({ metaEventId: second })
        .where("metaEventId", "=", first)
        .where("deckId", "is not", null)
        .execute();
      expect(await counts(first)).toEqual([1, 0]);
      expect(await counts(second)).toEqual([1, 1]);

      await db.deleteFrom("metaEventPlayers").where("id", "=", decklessId).execute();
      expect(await counts(first)).toEqual([0, 0]);
      const totals = await repo.eventTotals({ slug: "mta-counts-second" });
      expect(totals.decks).toBe(1);
    });

    it("scopes by the event's format, not the deck's", async () => {
      // `meta_events.format` is a foreign key, so the scope can only name a
      // real format; the assertion is on the movement this test causes.
      const eventScope = { formats: [FORMAT], from: "2026-09-01", to: "2026-09-30" };
      const deckScope = { ...eventScope, formats: [DECK_ONLY_FORMAT] };
      const before = {
        event: await repo.eventTotals(eventScope),
        deckFormat: await repo.eventTotals(deckScope),
      };

      const eventId = await seedEvent(repo, "mta-stats-format", { eventDate: "2026-09-15" });
      await seedListedPlayer(repo, eventId, {
        playerName: "MTA Format",
        rank: 1,
        deckFormat: DECK_ONLY_FORMAT,
      });

      const after = await repo.eventTotals(eventScope);
      expect(after.playerRows).toBe(before.event.playerRows + 1);
      expect(after.decks).toBe(before.event.decks + 1);
      // The deck alone carries this format, and the scope never reads it.
      const deckFormat = await repo.eventTotals(deckScope);
      expect(deckFormat.decks).toBe(before.deckFormat.decks);
    });

    // The overview spans the whole archive, and the integration files share one
    // database, so only the movement this test causes is its own to assert.
    it("narrows the archive funnel from events to standings to decklists", async () => {
      const before = await repo.archiveOverview();

      await seedEvent(repo, "mta-funnel-bare");
      const standingsOnly = await seedEvent(repo, "mta-funnel-standings");
      const withList = await seedEvent(repo, "mta-funnel-lists");
      await seedDecklessPlayer(repo, standingsOnly, { playerName: "MTA Funnel A", rank: 1 });
      await seedListedPlayer(repo, withList, { playerName: "MTA Funnel B", rank: 1 });

      const after = await repo.archiveOverview();
      expect(after.events).toBeGreaterThanOrEqual(before.events + 3);
      expect(after.eventsWithStandings).toBeGreaterThanOrEqual(before.eventsWithStandings + 2);
      expect(after.eventsWithDecklists).toBeGreaterThanOrEqual(before.eventsWithDecklists + 1);
      expect(after.eventsWithStandings).toBeLessThanOrEqual(after.events);
      expect(after.eventsWithDecklists).toBeLessThanOrEqual(after.eventsWithStandings);
      // Decks are counted across events, so the archive holds at least one per
      // event that has any.
      expect(after.decks).toBeGreaterThanOrEqual(before.decks + 1);
      expect(after.decks).toBeGreaterThanOrEqual(after.eventsWithDecklists);
    });

    it("counts every archived deck, not just the events holding one", async () => {
      const before = await repo.archiveOverview();

      const eventId = await seedEvent(repo, "mta-funnel-decks");
      await seedListedPlayer(repo, eventId, { playerName: "MTA Deck One", rank: 1 });
      await seedListedPlayer(repo, eventId, { playerName: "MTA Deck Two", rank: 2 });
      await seedDecklessPlayer(repo, eventId, { playerName: "MTA No Deck", rank: 3 });

      const after = await repo.archiveOverview();
      expect(after.decks).toBe(before.decks + 2);
      expect(after.eventsWithDecklists).toBe(before.eventsWithDecklists + 1);
    });

    it("counts only the events a given provider's citation links", async () => {
      const provider = `mta-src-${crypto.randomUUID().slice(0, 8)}`;
      const sourced = await seedEvent(repo, `mta-funnel-sourced-${provider}`);
      const unsourced = await seedEvent(repo, `mta-funnel-unsourced-${provider}`);
      await repo.insertEventSource({
        metaEventId: sourced,
        provider,
        externalId: provider,
        label: "MTA Source",
        sourceUrl: null,
      });
      await seedListedPlayer(repo, sourced, { playerName: "MTA Sourced", rank: 1 });
      await seedListedPlayer(repo, unsourced, { playerName: "MTA Unsourced", rank: 1 });

      const overview = await repo.archiveOverview(provider);
      expect(overview).toEqual({
        events: 1,
        eventsWithStandings: 1,
        eventsWithDecklists: 1,
        decks: 1,
        addedLast7Days: 1,
      });
    });

    it("leaves an upcoming event out of the latest result date", async () => {
      const scope = { countries: ["QZ"] };
      const played = await seedEvent(repo, "mta-latest-played", {
        eventDate: "2026-03-05",
        country: "QZ",
      });
      const upcoming = await seedEvent(repo, "mta-latest-upcoming", {
        eventDate: "2099-03-20",
        country: "QZ",
      });
      await seedDecklessPlayer(repo, played, { playerName: "MTA Latest Played", rank: 1 });
      await seedDecklessPlayer(repo, upcoming, { playerName: "MTA Latest Upcoming", rank: 1 });

      expect(await repo.latestResultDate(scope)).toBe("2026-03-05");
    });

    it("reports an empty scope as zero rather than failing", async () => {
      const scope = { from: "1999-01-01", to: "1999-12-31" };
      expect(await repo.eventTotals(scope)).toEqual({ events: 0, playerRows: 0, decks: 0 });
      expect(await repo.latestResultDate(scope)).toBeNull();
    });
  });

  describe("updates", () => {
    it("applies a partial event patch and leaves the rest alone", async () => {
      const eventId = await seedEvent(repo, "mta-patch-event", { name: "MTA Before" });

      expect(await repo.updateEvent(eventId, { name: "MTA After", playerCount: 128 })).toBe(true);

      const event = await repo.eventById(eventId);
      expect(event?.name).toBe("MTA After");
      expect(event?.playerCount).toBe(128);
      expect(event?.slug).toBe("mta-patch-event");
      expect(event?.organizer).toBe("MTA Organizer");
    });

    it("reports a patch against a missing event", async () => {
      expect(await repo.updateEvent(crypto.randomUUID(), { name: "MTA Ghost" })).toBe(false);
    });

    it("rewrites a standings row's scalars", async () => {
      const eventId = await seedEvent(repo, "mta-rewrite-scalars");
      const { playerId, deckId } = await seedListedPlayer(repo, eventId, {
        playerName: "MTA Mover",
        rank: 4,
        rankIsTier: true,
      });

      expect(
        await repo.updatePlayer(playerId, {
          rank: 1,
          rankIsTier: false,
          playerName: "MTA Moved",
          wins: 6,
          losses: 0,
          draws: null,
          championCardId: null,
        }),
      ).toBe(true);

      const context = await repo.contextForDeck(deckId);
      expect(context?.rank).toBe(1);
      expect(context?.rankIsTier).toBe(false);
      expect(context?.playerName).toBe("MTA Moved");
      expect(context?.wins).toBe(6);

      const row = await repo.playerById(playerId);
      expect(row?.championCardId).toBeNull();
      expect(row?.legendCardId).toBe(legendCardId);
    });

    it("rewrites the standings columns behind the rank", async () => {
      const eventId = await seedEvent(repo, "mta-standings-detail");
      const playerId = await seedDecklessPlayer(repo, eventId, {
        playerName: "MTA Tiebreak",
        rank: 1,
      });

      expect(
        await repo.updatePlayer(playerId, {
          matchPoints: 21,
          opponentMatchWinPct: 0.65382653,
          gameWinPct: 0.77777778,
          opponentGameWinPct: 0.64397379,
          entryStatus: "dropped",
        }),
      ).toBe(true);

      const row = await db
        .selectFrom("metaEventPlayers")
        .select([
          "matchPoints",
          "opponentMatchWinPct",
          "gameWinPct",
          "opponentGameWinPct",
          "entryStatus",
        ])
        .where("id", "=", playerId)
        .executeTakeFirstOrThrow();
      expect(row).toEqual({
        matchPoints: 21,
        opponentMatchWinPct: 0.65382653,
        gameWinPct: 0.77777778,
        opponentGameWinPct: 0.64397379,
        entryStatus: "dropped",
      });
    });

    it("reports an empty patch against an existing row, and against a missing one", async () => {
      const eventId = await seedEvent(repo, "mta-empty-patch");
      const playerId = await seedDecklessPlayer(repo, eventId, {
        playerName: "MTA Untouched",
        rank: 5,
      });

      expect(await repo.updatePlayer(playerId, {})).toBe(true);
      expect(await repo.updatePlayer(crypto.randomUUID(), {})).toBe(false);
      expect(await repo.updatePlayer(crypto.randomUUID(), { rank: 2 })).toBe(false);
    });

    it("writes a patch per row in one statement", async () => {
      const eventId = await seedEvent(repo, "mta-batch-update");
      const first = await seedDecklessPlayer(repo, eventId, { playerName: "MTA One", rank: 1 });
      const second = await seedDecklessPlayer(repo, eventId, { playerName: "MTA Two", rank: 2 });
      const third = await seedDecklessPlayer(repo, eventId, { playerName: "MTA Three", rank: 3 });

      await repo.updatePlayers([
        { id: first, rank: 8, wins: 5, entryStatus: "dropped", gameWinPct: 0.5 },
        { id: second, rank: 9, wins: 6, entryStatus: null, gameWinPct: null },
      ]);

      const rows = await repo.rawStandingsForEvent(eventId);
      const byId = new Map(rows.map((row) => [row.id, row]));
      expect(byId.get(first)).toMatchObject({
        rank: 8,
        wins: 5,
        entryStatus: "dropped",
        gameWinPct: 0.5,
      });
      expect(byId.get(second)).toMatchObject({ rank: 9, wins: 6, entryStatus: null });
      expect(byId.get(third)).toMatchObject({ rank: 3, playerName: "MTA Three" });
    });

    it("keeps a column the row's own patch leaves out", async () => {
      const eventId = await seedEvent(repo, "mta-batch-mixed");
      const first = await seedDecklessPlayer(repo, eventId, {
        playerName: "MTA Ranks",
        rank: 1,
        wins: 2,
      });
      const second = await seedDecklessPlayer(repo, eventId, {
        playerName: "MTA Wins",
        rank: 2,
        wins: 3,
      });

      await repo.updatePlayers([
        { id: first, rank: 4 },
        { id: second, wins: 7 },
      ]);

      const rows = await repo.rawStandingsForEvent(eventId);
      const byId = new Map(rows.map((row) => [row.id, row]));
      expect(byId.get(first)).toMatchObject({ rank: 4, wins: 2 });
      expect(byId.get(second)).toMatchObject({ rank: 2, wins: 7 });
    });

    it("touches nothing for an empty batch", async () => {
      await expect(repo.updatePlayers([])).resolves.toBeUndefined();
    });

    it("reads every archived list the event holds in one pass", async () => {
      const eventId = await seedEvent(repo, "mta-deck-states");
      const { playerId, deckId } = await seedListedPlayer(repo, eventId, {
        playerName: "MTA Listed",
        rank: 1,
        listStatus: "partial",
      });
      const deckless = await seedDecklessPlayer(repo, eventId, {
        playerName: "MTA Standings Only",
        rank: 2,
      });

      const states = await repo.deckStatesForEvent(eventId);

      expect(states.has(deckless)).toBe(false);
      expect(states.get(playerId)).toMatchObject({
        deckId,
        listStatus: "partial",
        name: "MTA Listed Deck",
        format: FORMAT,
      });
      expect(states.get(playerId)?.cards).toHaveLength(3);
    });

    it("attaches a list to a standings-only entry and mints its permalink", async () => {
      const eventId = await seedEvent(repo, "mta-fill-in");
      const playerId = await seedDecklessPlayer(repo, eventId, {
        playerName: "MTA Filled",
        rank: 1,
      });

      const written = await repo.setPlayerDeck(
        playerId,
        deckInput({ playerName: "MTA Filled", rank: 1 }, "full"),
        "mtafilled001",
      );
      if (!written) {
        throw new Error("setPlayerDeck: standings row not found");
      }
      createdDeckIds.push(written.deckId);

      const row = await repo.playerById(playerId);
      expect(row?.listStatus).toBe("full");
      expect(row?.deckId).toBe(written.deckId);
      expect(row?.shareToken).toBe("mtafilled001");
    });

    it("replaces a list wholesale without rotating the permalink", async () => {
      const eventId = await seedEvent(repo, "mta-replace-list");
      const { playerId, deckId } = await seedListedPlayer(repo, eventId, {
        playerName: "MTA Replaced",
        rank: 1,
      });
      const before = await repo.playerById(playerId);

      const written = await repo.setPlayerDeck(
        playerId,
        {
          name: "MTA Corrected",
          format: FORMAT,
          cards: [{ cardId: spellCardId, zone: "main", quantity: 1, preferredPrintingId: null }],
          listStatus: "partial",
        },
        "mtareplaced1",
      );
      expect(written?.deckId).toBe(deckId);

      const cards = await db
        .selectFrom("deckCards")
        .select(["cardId", "zone"])
        .where("deckId", "=", deckId)
        .execute();
      expect(cards).toEqual([{ cardId: spellCardId, zone: "main" }]);

      const after = await repo.playerById(playerId);
      expect(after?.listStatus).toBe("partial");
      expect(after?.deckName).toBe("MTA Corrected");
      // Links already published to this deck have to keep working.
      expect(after?.shareToken).toBe(before?.shareToken);
    });

    it("keeps a stored format config across a rename and clears it on a format change", async () => {
      const eventId = await seedEvent(repo, "mta-replace-config");
      const opts = { playerName: "MTA Configured", rank: 1 };
      const { playerId, deckId } = await seedListedPlayer(repo, eventId, opts);
      const config = { tagSlugs: ["bilgewater"] };
      await db
        .updateTable("decks")
        .set({ formatConfig: config })
        .where("id", "=", deckId)
        .execute();
      const storedConfig = async () => {
        const row = await db
          .selectFrom("decks")
          .select("formatConfig")
          .where("id", "=", deckId)
          .executeTakeFirstOrThrow();
        return row.formatConfig;
      };
      const { formatConfig: _config, ...list } = deckInput(opts, "full");

      await repo.setPlayerDeck(playerId, { ...list, name: "MTA Configured Renamed" }, shareToken());
      expect(await storedConfig()).toEqual(config);

      await repo.setPlayerDeck(playerId, { ...list, format: DECK_ONLY_FORMAT }, shareToken());
      expect(await storedConfig()).toBeNull();
    });

    it("lets concurrent list writes for one player all succeed with one deck", async () => {
      const eventId = await seedEvent(repo, "mta-concurrent-list");
      const playerId = await seedDecklessPlayer(repo, eventId, {
        playerName: "MTA Concurrent",
        rank: 1,
      });
      const lists = Array.from({ length: 6 }, (_, index) => ({
        name: "MTA Concurrent Deck",
        format: FORMAT,
        formatConfig: null,
        cards: [
          {
            cardId: spellCardId,
            zone: "main" as const,
            quantity: index % 2 === 0 ? 1 : 2,
            preferredPrintingId: null,
          },
        ],
        listStatus: "partial" as const,
      }));

      const results = await Promise.allSettled(
        lists.map((list) => repo.setPlayerDeck(playerId, list, "mtaconcurrnt")),
      );

      expect(results.filter((result) => result.status === "rejected")).toEqual([]);
      const deckIds = new Set(
        results.flatMap((result) =>
          result.status === "fulfilled" && result.value ? [result.value.deckId] : [],
        ),
      );
      createdDeckIds.push(...deckIds);
      expect(deckIds.size).toBe(1);
    });

    it("rewrites nothing when the same list is written again", async () => {
      const eventId = await seedEvent(repo, "mta-rewrite-same-list");
      const opts = { playerName: "MTA Unchanged", rank: 1 };
      const { playerId, deckId } = await seedListedPlayer(repo, eventId, opts);
      const before = await db
        .selectFrom("deckCards")
        .select("id")
        .where("deckId", "=", deckId)
        .orderBy("id", "asc")
        .execute();
      const deckBefore = await db
        .selectFrom("decks")
        .select("updatedAt")
        .where("id", "=", deckId)
        .executeTakeFirst();

      await repo.setPlayerDeck(playerId, deckInput(opts, "full"), "mtaunchanged");

      // A re-promote runs over every event's whole field, so writing an
      // identical list would churn every card row in the archive each pass.
      const after = await db
        .selectFrom("deckCards")
        .select("id")
        .where("deckId", "=", deckId)
        .orderBy("id", "asc")
        .execute();
      const deckAfter = await db
        .selectFrom("decks")
        .select("updatedAt")
        .where("id", "=", deckId)
        .executeTakeFirst();
      expect(after).toEqual(before);
      expect(deckAfter?.updatedAt).toEqual(deckBefore?.updatedAt);
    });

    it("keeps a curated deck name when the caller asks for it", async () => {
      const eventId = await seedEvent(repo, "mta-preserve-deck-name");
      const opts = { playerName: "MTA Renamed", rank: 1 };
      const { playerId, deckId } = await seedListedPlayer(repo, eventId, opts);
      await db
        .updateTable("decks")
        .set({ name: "MTA Curated Name" })
        .where("id", "=", deckId)
        .execute();

      await repo.setPlayerDeck(playerId, deckInput(opts, "full"), "mtapreserve1", {
        preserveName: true,
      });
      const preserved = await repo.playerById(playerId);
      await repo.setPlayerDeck(playerId, deckInput(opts, "full"), "mtapreserve1");

      const overwritten = await repo.playerById(playerId);

      expect(preserved?.deckName).toBe("MTA Curated Name");
      // Without the flag, the caller's own name applies as the admin's edit.
      expect(overwritten?.deckName).toBe("MTA Renamed Deck");
    });

    it("renames an attached deck, and reports a row that has none to rename", async () => {
      const eventId = await seedEvent(repo, "mta-rename-deck");
      const opts = { playerName: "MTA Namer", rank: 1 };
      const { playerId } = await seedListedPlayer(repo, eventId, opts);
      const decklessId = await seedDecklessPlayer(repo, eventId, {
        playerName: "MTA Deckless",
        rank: 2,
      });

      expect(await repo.renamePlayerDeck(playerId, "MTA Chosen Name")).toBe(true);
      expect(await repo.renamePlayerDeck(decklessId, "MTA Chosen Name")).toBe(false);
      expect(await repo.renamePlayerDeck(crypto.randomUUID(), "MTA Chosen Name")).toBe(false);

      const row = await repo.playerById(playerId);
      expect(row?.deckName).toBe("MTA Chosen Name");
    });

    it("reports a list written against a standings row that doesn't exist", async () => {
      const written = await repo.setPlayerDeck(
        crypto.randomUUID(),
        deckInput({ playerName: "MTA Ghost", rank: 1 }, "full"),
        "mtaghost0001",
      );
      expect(written).toBeUndefined();
    });

    it("treats clearing a standings-only entry as a no-op, and reports a missing row", async () => {
      const eventId = await seedEvent(repo, "mta-clear-noop");
      const playerId = await seedDecklessPlayer(repo, eventId, {
        playerName: "MTA Nothing",
        rank: 3,
      });

      expect(await repo.clearPlayerDeck(playerId)).toBe(true);
      expect(await repo.clearPlayerDeck(crypto.randomUUID())).toBe(false);
    });
  });

  describe("legend record", () => {
    /** A window this file's other events never touch, so a scope isolates itself. */
    const WINDOW = { from: "2027-06-01", to: "2027-06-30" };

    it("keeps only the finishes at an included tier, and drops an excluded one", async () => {
      const premier = await seedEvent(repo, "mta-legend-premier", {
        eventDate: "2027-06-02",
        tier: "premier",
      });
      const store = await seedEvent(repo, "mta-legend-store", {
        eventDate: "2027-06-03",
        tier: "local",
      });
      await seedListedPlayer(repo, premier, { playerName: "MTA Tiered Premier", rank: 1 });
      await seedListedPlayer(repo, store, { playerName: "MTA Tiered Store", rank: 1 });

      const included = await repo.finishesForLegend(legendCardId, {
        ...WINDOW,
        tiers: ["premier"],
      });
      const excluded = await repo.finishesForLegend(legendCardId, {
        ...WINDOW,
        tiersEx: ["premier"],
      });

      expect(included.rows.map((row) => row.playerName)).toEqual(["MTA Tiered Premier"]);
      expect(excluded.rows.map((row) => row.playerName)).toEqual(["MTA Tiered Store"]);
    });

    it("leaves an event with no country outside an include and inside an exclude", async () => {
      const german = await seedEvent(repo, "mta-legend-de", {
        eventDate: "2027-06-11",
        country: "DE",
      });
      const unplaced = await seedEvent(repo, "mta-legend-nowhere", { eventDate: "2027-06-12" });
      await seedListedPlayer(repo, german, { playerName: "MTA Country Known", rank: 1 });
      await seedListedPlayer(repo, unplaced, { playerName: "MTA Country Unknown", rank: 1 });

      const window = { from: "2027-06-11", to: "2027-06-12" };
      const included = await repo.finishesForLegend(legendCardId, {
        ...window,
        countries: ["DE"],
      });
      const excluded = await repo.finishesForLegend(legendCardId, {
        ...window,
        countriesEx: ["DE"],
      });

      expect(included.rows.map((row) => row.playerName)).toEqual(["MTA Country Known"]);
      expect(excluded.rows.map((row) => row.playerName)).toEqual(["MTA Country Unknown"]);
    });

    it("pages the record newest first while counting the whole scope", async () => {
      const first = await seedEvent(repo, "mta-legend-page-1", { eventDate: "2027-06-21" });
      const second = await seedEvent(repo, "mta-legend-page-2", { eventDate: "2027-06-22" });
      const third = await seedEvent(repo, "mta-legend-page-3", { eventDate: "2027-06-23" });
      await seedListedPlayer(repo, first, { playerName: "MTA Paged Oldest", rank: 1 });
      await seedListedPlayer(repo, second, { playerName: "MTA Paged Middle", rank: 1 });
      await seedListedPlayer(repo, third, { playerName: "MTA Paged Newest", rank: 1 });

      const window = { from: "2027-06-21", to: "2027-06-23" };
      const page1 = await repo.finishesForLegend(legendCardId, window, { limit: 2, offset: 0 });
      const page2 = await repo.finishesForLegend(legendCardId, window, { limit: 2, offset: 2 });

      expect(page1.rows.map((row) => row.playerName)).toEqual([
        "MTA Paged Newest",
        "MTA Paged Middle",
      ]);
      expect(page2.rows.map((row) => row.playerName)).toEqual(["MTA Paged Oldest"]);
      expect(page1.total).toBe(3);
      expect(page2.total).toBe(3);
    });

    it("leads with the best placings and counts events won, not rank-1 rows", async () => {
      const eventId = await seedEvent(repo, "mta-legend-best", { eventDate: "2027-06-27" });
      await seedListedPlayer(repo, eventId, { playerName: "MTA Best Winner", rank: 1 });
      await seedListedPlayer(repo, eventId, { playerName: "MTA Best Cowinner", rank: 1 });
      await seedDecklessPlayer(repo, eventId, { playerName: "MTA Best Fourth", rank: 4 });

      const window = { from: "2027-06-27", to: "2027-06-27" };
      const best = await repo.bestFinishesForLegend(legendCardId, window, 2);
      const counts = await repo.legendRecordCounts(legendCardId, window);

      expect(best.map((row) => row.rank)).toEqual([1, 1]);
      expect(counts).toEqual({ wins: 1, finishes: 3, decklists: 2 });
    });
  });

  describe("sitemap", () => {
    it("lists event slugs and deck tokens with ISO timestamps", async () => {
      const eventId = await seedEvent(repo, "mta-sitemap");
      await repo.updateEvent(eventId, { tier: "premier" });
      const { deckId } = await seedListedPlayer(repo, eventId, {
        playerName: "MTA Crawl",
        rank: 1,
      });

      const { events, decks } = await repo.sitemapEntries();
      const event = events.find((entry) => entry.slug === "mta-sitemap");
      expect(event?.updatedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/u);

      const deck = await db
        .selectFrom("decks")
        .select("shareToken")
        .where("id", "=", deckId)
        .executeTakeFirstOrThrow();
      expect(decks.some((entry) => entry.slug === deck.shareToken)).toBe(true);
    });

    it("lists only premier and competitive events and their decks", async () => {
      const listed = await seedEvent(repo, "mta-sitemap-competitive");
      const skipped = await seedEvent(repo, "mta-sitemap-store");
      await repo.updateEvent(listed, { tier: "competitive" });
      await repo.updateEvent(skipped, { tier: "local" });
      const { deckId: listedDeck } = await seedListedPlayer(repo, listed, {
        playerName: "MTA Listed",
        rank: 1,
      });
      const { deckId: skippedDeck } = await seedListedPlayer(repo, skipped, {
        playerName: "MTA Skipped",
        rank: 1,
      });
      const tokens = await db
        .selectFrom("decks")
        .select(["id", "shareToken"])
        .where("id", "in", [listedDeck, skippedDeck])
        .execute();
      const tokenOf = (id: string) => tokens.find((row) => row.id === id)?.shareToken;

      const { events, decks } = await repo.sitemapEntries();
      expect(events.some((entry) => entry.slug === "mta-sitemap-competitive")).toBe(true);
      expect(events.some((entry) => entry.slug === "mta-sitemap-store")).toBe(false);
      expect(decks.some((entry) => entry.slug === tokenOf(listedDeck))).toBe(true);
      expect(decks.some((entry) => entry.slug === tokenOf(skippedDeck))).toBe(false);
    });

    it("skips an event with no standings row, whose page is noindex", async () => {
      const empty = await seedEvent(repo, "mta-sitemap-empty");
      const filled = await seedEvent(repo, "mta-sitemap-filled");
      await repo.updateEvent(empty, { tier: "competitive" });
      await repo.updateEvent(filled, { tier: "competitive" });
      await seedListedPlayer(repo, filled, { playerName: "MTA Filled", rank: 1 });

      const { events } = await repo.sitemapEntries();

      expect(events.some((entry) => entry.slug === "mta-sitemap-empty")).toBe(false);
      expect(events.some((entry) => entry.slug === "mta-sitemap-filled")).toBe(true);
    });

    it("lists every legend with an archive page, and the players of listed events", async () => {
      const listed = await seedEvent(repo, "mta-sitemap-players", {
        eventDate: "2027-07-01",
        tier: "premier",
      });
      const skipped = await seedEvent(repo, "mta-sitemap-players-store", {
        eventDate: "2027-07-02",
        tier: "local",
      });
      await seedListedPlayer(repo, listed, {
        playerName: "MTA Crawled Player",
        rank: 1,
        sourceIdentity: "mta-crawled#2",
      });
      await seedListedPlayer(repo, skipped, {
        playerName: "MTA Uncrawled Player",
        rank: 1,
        sourceIdentity: "mta-uncrawled#2",
      });

      const { legends, players } = await repo.sitemapEntries();
      const legend = legends.find((entry) => entry.cardId === legendCardId);

      expect(legend?.slug).toBe("mta-legend");
      expect(legend?.updatedAt.toISOString()).toMatch(/^\d{4}-\d{2}-\d{2}T/u);
      // The `#n` suffix only tells two same-named entrants of one event apart.
      expect(players.some((entry) => entry.slug === "mta-crawled")).toBe(true);
      expect(players.some((entry) => entry.slug === "mta-uncrawled")).toBe(false);
    });

    it("returns players in slug order", async () => {
      const eventId = await seedEvent(repo, "mta-sitemap-order", { tier: "premier" });
      await seedListedPlayer(repo, eventId, {
        playerName: "MTA Order B",
        rank: 1,
        sourceIdentity: "mta-order-b#1",
      });
      await seedListedPlayer(repo, eventId, {
        playerName: "MTA Order A",
        rank: 2,
        sourceIdentity: "mta-order-a#1",
      });

      const { players } = await repo.sitemapEntries();
      const playerSlugs = players.map((entry) => entry.slug);
      expect(playerSlugs.indexOf("mta-order-a")).toBeGreaterThanOrEqual(0);
      expect(playerSlugs.indexOf("mta-order-a")).toBeLessThan(playerSlugs.indexOf("mta-order-b"));
    });

    it("omits a standings-only entry, which has no page to crawl", async () => {
      const eventId = await seedEvent(repo, "mta-sitemap-deckless");
      await seedDecklessPlayer(repo, eventId, { playerName: "MTA Uncrawled", rank: 1 });

      const { decks } = await repo.sitemapEntries();
      expect(decks.every((entry) => entry.slug !== null && entry.slug !== "")).toBe(true);
      const event = await repo.eventById(eventId);
      expect(event?.playerRowCount).toBe(1);
      expect(event?.deckCount).toBe(0);
    });
  });

  describe("source citations", () => {
    it("lets two providers cite one event", async () => {
      const eventId = await seedEvent(repo, "mta-two-sources");

      await repo.insertEventSource({
        metaEventId: eventId,
        provider: "mta-uvs",
        externalId: "evt-1",
        label: "mta-uvs",
        sourceUrl: "https://example.invalid/uvs",
      });
      await repo.insertEventSource({
        metaEventId: eventId,
        provider: "mta-prb",
        externalId: "evt-1",
        label: "mta-prb",
        sourceUrl: null,
      });

      const sources = await repo.sourcesForEvent(eventId);
      expect(sources.map((source) => source.label).toSorted()).toEqual(["mta-prb", "mta-uvs"]);
    });

    it("takes a hand-entered citation with no source key at all", async () => {
      const eventId = await seedEvent(repo, "mta-hand-cite");
      await repo.insertEventSource({
        metaEventId: eventId,
        provider: null,
        externalId: null,
        label: "Twitch VOD",
        sourceUrl: "https://example.invalid/vod",
      });
      const [source] = await repo.sourcesForEvent(eventId);
      expect(source!.provider).toBeNull();
      expect(source!.externalId).toBeNull();
    });

    it("lists an event's citations by priority, then in the order they were added", async () => {
      const eventId = await seedEvent(repo, "mta-cite-order");
      const cite = (provider: string | null, label: string) =>
        repo.insertEventSource({
          metaEventId: eventId,
          provider,
          externalId: provider === null ? null : "evt-3",
          label,
          sourceUrl: null,
        });
      await cite("mta-zeta", "mta-zeta");
      await cite(null, "Standings photo");
      const promoted = await cite("mta-alpha", "mta-alpha");
      await repo.setEventSourcePriority(promoted.id, -1);

      const sources = await repo.sourcesForEvent(eventId);
      expect(sources.map((source) => source.label)).toEqual([
        "mta-alpha",
        "mta-zeta",
        "Standings photo",
      ]);
      const batch = await repo.sourcesForEvents([eventId]);
      expect(batch.map((source) => source.label)).toEqual(sources.map((source) => source.label));
    });
  });

  describe("contributor credit", () => {
    it("credits one person once per event however many entries they added", async () => {
      const eventId = await seedEvent(repo, "mta-credit-once");
      const first = await seedListedPlayer(repo, eventId, { playerName: "MTA A", rank: 1 });
      const second = await seedListedPlayer(repo, eventId, { playerName: "MTA B", rank: 2 });
      const userId = await seedUser("once", "name", { name: "MTA Nova" });

      await repo.insertCredit({
        metaEventId: eventId,
        metaEventPlayerId: first.playerId,
        userId,
      });
      await repo.insertCredit({
        metaEventId: eventId,
        metaEventPlayerId: second.playerId,
        userId,
      });

      const contributors = await repo.contributorsForEvent(eventId);
      expect(contributors).toEqual([{ metaEventId: eventId, userId, displayName: "MTA Nova" }]);
    });

    it("is idempotent, so re-accepting a corrected list adds no second row", async () => {
      const eventId = await seedEvent(repo, "mta-credit-idempotent");
      const { playerId } = await seedListedPlayer(repo, eventId, { playerName: "MTA C", rank: 1 });
      const userId = await seedUser("idem", "name", { name: "MTA Rell" });

      await repo.insertCredit({ metaEventId: eventId, metaEventPlayerId: playerId, userId });
      await repo.insertCredit({ metaEventId: eventId, metaEventPlayerId: playerId, userId });
      // The event-level credit is a different contribution, NULLS NOT DISTINCT
      // keeping it to one of its own.
      await repo.insertCredit({ metaEventId: eventId, metaEventPlayerId: null, userId });
      await repo.insertCredit({ metaEventId: eventId, metaEventPlayerId: null, userId });

      const rows = await db
        .selectFrom("metaCredits")
        .select("id")
        .where("metaEventId", "=", eventId)
        .execute();
      expect(rows).toHaveLength(2);
    });

    it("drops a contributor who never opted in", async () => {
      const eventId = await seedEvent(repo, "mta-credit-hidden");
      const { playerId } = await seedListedPlayer(repo, eventId, { playerName: "MTA D", rank: 1 });
      const userId = await seedUser("hidden", "hidden", { name: "MTA Invisible" });

      await repo.insertCredit({ metaEventId: eventId, metaEventPlayerId: playerId, userId });
      expect(await repo.contributorsForEvent(eventId)).toEqual([]);
    });

    it("falls back to the display name when the Riot ID is unset", async () => {
      const eventId = await seedEvent(repo, "mta-credit-riot-fallback");
      const { playerId } = await seedListedPlayer(repo, eventId, { playerName: "MTA E", rank: 1 });
      const userId = await seedUser("riotless", "riot_id", { name: "MTA Ekko", riotId: null });

      await repo.insertCredit({ metaEventId: eventId, metaEventPlayerId: playerId, userId });
      const [contributor] = await repo.contributorsForEvent(eventId);
      expect(contributor!.displayName).toBe("MTA Ekko");
    });

    it("prefers the Riot ID when the contributor chose it", async () => {
      const eventId = await seedEvent(repo, "mta-credit-riot");
      const { playerId } = await seedListedPlayer(repo, eventId, { playerName: "MTA F", rank: 1 });
      const userId = await seedUser("riot", "riot_id", {
        name: "MTA Ekko",
        riotId: "MTA Ekko#EUW",
      });

      await repo.insertCredit({ metaEventId: eventId, metaEventPlayerId: playerId, userId });
      const [contributor] = await repo.contributorsForEvent(eventId);
      expect(contributor!.displayName).toBe("MTA Ekko#EUW");
    });

    it("omits a contributor whose chosen field is blank rather than printing an id", async () => {
      const eventId = await seedEvent(repo, "mta-credit-blank");
      const { playerId } = await seedListedPlayer(repo, eventId, { playerName: "MTA G", rank: 1 });
      const userId = await seedUser("blank", "name", { name: "   " });

      await repo.insertCredit({ metaEventId: eventId, metaEventPlayerId: playerId, userId });
      expect(await repo.contributorsForEvent(eventId)).toEqual([]);
    });

    it("reads and writes a contributor's visibility setting", async () => {
      const eventId = await seedEvent(repo, "mta-credit-visibility");
      const { playerId } = await seedListedPlayer(repo, eventId, { playerName: "MTA K", rank: 1 });
      const userId = await seedUser("visibility", "hidden", { name: "MTA Opt In" });
      await repo.insertCredit({ metaEventId: eventId, metaEventPlayerId: playerId, userId });

      expect(await repo.creditVisibility(userId)).toBe("hidden");
      expect(await repo.contributorsForEvent(eventId)).toEqual([]);

      // Opting in credits every past contribution, without touching a credit row.
      expect(await repo.setCreditVisibility(userId, "name")).toBe(true);
      expect(await repo.creditVisibility(userId)).toBe("name");
      const contributors = await repo.contributorsForEvent(eventId);
      expect(contributors.map((row) => row.displayName)).toEqual(["MTA Opt In"]);

      // And opting back out removes them all, again without a sweep.
      expect(await repo.setCreditVisibility(userId, "hidden")).toBe(true);
      expect(await repo.contributorsForEvent(eventId)).toEqual([]);
    });

    it("reports a missing user rather than pretending they are hidden", async () => {
      expect(await repo.creditVisibility("mta-user-nobody")).toBeUndefined();
      expect(await repo.setCreditVisibility("mta-user-nobody", "name")).toBe(false);
    });
  });
  describe("players the source identifies", () => {
    let eventId: string;

    it("names a row filed under a source id from the players table", async () => {
      await db
        .insertInto("uvsgamesPlayers")
        .values({ id: UVS_PLAYER_ID, displayName: "MTA Source Name" })
        .execute();
      eventId = await seedEvent(repo, "mta-uvs-players");
      const created = await repo.createPlayer(
        {
          eventId,
          rank: 1,
          rankIsTier: false,
          // Filed under the source's identity, so the archive stores no name.
          playerName: null,
          uvsgamesPlayerId: UVS_PLAYER_ID,
          wins: null,
          losses: null,
          draws: null,
          legendCardId,
          championCardId: null,
        },
        null,
      );
      expect(created).not.toBeUndefined();

      const standings = await standingsFor(repo, eventId);
      expect(standings[0]!.playerName).toBe("MTA Source Name");
    });

    it("propagates a rename to the standings without touching the row", async () => {
      await db
        .updateTable("uvsgamesPlayers")
        .set({ displayName: "MTA Renamed" })
        .where("id", "=", UVS_PLAYER_ID)
        .execute();

      const standings = await standingsFor(repo, eventId);
      expect(standings[0]!.playerName).toBe("MTA Renamed");
    });

    it("lets a locally written name win over the source's", async () => {
      const standings = await standingsFor(repo, eventId);
      expect(await repo.updatePlayer(standings[0]!.id, { playerName: "MTA Admin Override" })).toBe(
        true,
      );

      const overridden = await standingsFor(repo, eventId);
      expect(overridden[0]!.playerName).toBe("MTA Admin Override");

      // Clearing it hands the player back to the source's renames.
      await repo.updatePlayer(standings[0]!.id, { playerName: null });
      const restored = await standingsFor(repo, eventId);
      expect(restored[0]!.playerName).toBe("MTA Renamed");
    });

    it("refuses a second row for the same player in one event", async () => {
      await expect(
        repo.createPlayer(
          {
            eventId,
            rank: 2,
            rankIsTier: false,
            playerName: null,
            uvsgamesPlayerId: UVS_PLAYER_ID,
            wins: null,
            losses: null,
            draws: null,
            legendCardId,
            championCardId: null,
          },
          null,
        ),
      ).rejects.toThrow();
    });

    it("refuses a row that names nobody at all", async () => {
      await expect(
        db
          .insertInto("metaEventPlayers")
          .values({ metaEventId: eventId, rank: 9, playerName: null })
          .execute(),
      ).rejects.toThrow();
    });

    it("still files a pushed player under a name, with no source identity", async () => {
      const playerId = await seedDecklessPlayer(repo, eventId, {
        playerName: "MTA Pushed",
        rank: 3,
      });

      const row = await repo.playerById(playerId);
      expect(row?.playerName).toBe("MTA Pushed");
    });
  });
});

describe.skipIf(!ctx)("promotion", () => {
  const { db } = ctx!;
  const repo = metaRepo(db);

  const EXTERNAL_ID = "mta-promote-1";
  const UVS_A = 990_201;
  const UVS_B = 990_202;
  /** A seat the mirror knows before any standings row names them. */
  const UVS_LATE = 990_203;
  let repos: Repos;
  let metaEventId: string;

  afterAll(async () => {
    // The live rows go first: `meta_event_players.uvsgames_player_id` has no
    // ON DELETE, so a mirrored player cannot be removed while one cites it.
    if (metaEventId !== undefined) {
      await db.deleteFrom("metaEvents").where("id", "=", metaEventId).execute();
    }
    await db.deleteFrom("uvsgamesEventMatches").where("externalId", "=", EXTERNAL_ID).execute();
    await db.deleteFrom("uvsgamesEventStandings").where("externalId", "=", EXTERNAL_ID).execute();
    await db.deleteFrom("uvsgamesEvents").where("externalId", "=", EXTERNAL_ID).execute();
    await db.deleteFrom("uvsgamesPlayers").where("id", "in", [UVS_A, UVS_B, UVS_LATE]).execute();
  });

  /**
   * One accepted event whose mirror holds two players and the match between
   * them, which is the smallest shape that exercises every promotion step.
   */
  async function seedMirror(): Promise<void> {
    repos = createRepos(db);

    await db
      .insertInto("uvsgamesPlayers")
      .values([
        { id: UVS_A, displayName: "MTA Ashe" },
        { id: UVS_B, displayName: "MTA Riven" },
      ])
      .onConflict((oc) => oc.column("id").doNothing())
      .execute();

    await db
      .insertInto("uvsgamesEvents")
      .values({
        externalId: EXTERNAL_ID,
        name: "MTA Promotion Cup",
        startAt: new Date("2026-08-15T09:00:00Z"),
        displayStatus: "complete",
        eventFormat: "Constructed",
        playerCount: 2,
        contentHash: "mta-hash",
        lastSeenAt: new Date("2026-08-16T00:00:00Z"),
      })
      .execute();

    await db
      .insertInto("uvsgamesFormatMappings")
      .values({ sourceFormat: "constructed", mappedFormat: "constructed" })
      .onConflict((oc) => oc.column("sourceFormat").doNothing())
      .execute();

    const live = await repo.createEvent({
      slug: "mta-promotion-cup",
      name: "MTA Promotion Cup",
      eventDate: "2026-08-15",
      format: "constructed",
      playerCount: null,
      organizer: null,
      notes: null,
      tier: "local",
      country: null,
      location: null,
    });
    metaEventId = live.id;

    await repo.insertEventSource({
      metaEventId,
      provider: "uvsgames",
      externalId: EXTERNAL_ID,
      label: "uvsgames",
      sourceUrl: null,
    });

    await db
      .insertInto("uvsgamesEventStandings")
      .values([
        {
          externalId: EXTERNAL_ID,
          registrationId: "r1",
          uvsgamesPlayerId: UVS_A,
          rank: 1,
          wins: 1,
        },
        {
          externalId: EXTERNAL_ID,
          registrationId: "r2",
          uvsgamesPlayerId: UVS_B,
          rank: 2,
          wins: 0,
        },
      ])
      .execute();

    await db
      .insertInto("uvsgamesEventMatches")
      .values({
        externalId: EXTERNAL_ID,
        roundId: "901",
        sourceMatchId: "m-901-1",
        roundNumber: 1,
        player1UvsgamesId: UVS_A,
        player2UvsgamesId: UVS_B,
        winnerUvsgamesId: UVS_A,
      })
      .execute();
  }

  it("writes the field and its pairings from the mirror", async () => {
    await seedMirror();

    const result = await promoteMetaEvent(repos, metaEventId);

    expect(result.players).toBe(2);
    expect(result.matches).toBe(1);
    const players = await repo.rawStandingsForEvent(metaEventId);
    expect(players.map((row) => row.uvsgamesPlayerId).toSorted()).toEqual([UVS_A, UVS_B]);
  });

  it("is idempotent: a second run keeps every live id and value", async () => {
    const before = await repo.rawStandingsForEvent(metaEventId);

    await promoteMetaEvent(repos, metaEventId);

    const after = await repo.rawStandingsForEvent(metaEventId);
    // Identity is load-bearing: decks, matches and share tokens hang off it.
    expect(after.map((row) => row.id).toSorted()).toEqual(before.map((row) => row.id).toSorted());
    expect(after.map((row) => row.rank).toSorted()).toEqual([1, 2]);
  });

  it("keeps a player's live row when the source re-ranks them", async () => {
    const before = await repo.rawStandingsForEvent(metaEventId);
    const beforeById = new Map(before.map((row) => [row.uvsgamesPlayerId, row.id]));

    await db
      .updateTable("uvsgamesEventStandings")
      .set({ rank: 2 })
      .where("externalId", "=", EXTERNAL_ID)
      .where("registrationId", "=", "r1")
      .execute();
    await db
      .updateTable("uvsgamesEventStandings")
      .set({ rank: 1 })
      .where("externalId", "=", EXTERNAL_ID)
      .where("registrationId", "=", "r2")
      .execute();

    await promoteMetaEvent(repos, metaEventId);

    const after = await repo.rawStandingsForEvent(metaEventId);
    expect(new Map(after.map((row) => [row.uvsgamesPlayerId, row.id]))).toEqual(beforeById);
    expect(after.find((row) => row.uvsgamesPlayerId === UVS_A)?.rank).toBe(2);
  });

  it("carries the source's own match id through, so a re-promote upserts one pairing", async () => {
    const first = await repo.matchesForEvent(metaEventId);

    const promoted = await promoteMetaEvent(repos, metaEventId);

    const second = await repo.matchesForEvent(metaEventId);
    expect(first).toHaveLength(1);
    expect(first[0]).toMatchObject({ sourceMatchId: "m-901-1", sourceRoundId: "901" });
    // The live upsert keys on (event, source match id): without the id flowing
    // through, every pass would insert the round's pairings again.
    expect(promoted.matches).toBe(1);
    expect(second.map((row) => row.id)).toEqual(first.map((row) => row.id));
  });

  it("promotes a pairing again once both its players have live rows", async () => {
    await db
      .insertInto("uvsgamesPlayers")
      .values({ id: UVS_LATE, displayName: "MTA Late Add" })
      .execute();
    await db
      .insertInto("uvsgamesEventMatches")
      .values({
        externalId: EXTERNAL_ID,
        roundId: "902",
        sourceMatchId: "m-902-1",
        roundNumber: 2,
        player1UvsgamesId: UVS_A,
        // No standings row names this seat yet, so the pairing cannot promote.
        player2UvsgamesId: UVS_LATE,
      })
      .execute();

    const withoutOpponent = await promoteMetaEvent(repos, metaEventId);
    expect(withoutOpponent.matches).toBe(1);

    await db
      .insertInto("uvsgamesEventStandings")
      .values({
        externalId: EXTERNAL_ID,
        registrationId: "r3",
        uvsgamesPlayerId: UVS_LATE,
        rank: 3,
      })
      .execute();

    // No stamped-back link and no retry queue: the next promote simply picks
    // it up now that both seats resolve.
    const promoted = await promoteMetaEvent(repos, metaEventId);
    expect(promoted.matches).toBe(2);
  });

  it("lets an accepted overlay win the field it claims, and ignores a pending one", async () => {
    const pending = await repos.metaOverlays.insertEventOverlay({
      metaEventId,
      name: "Never Applied",
      claimedFields: ["name"],
      origin: "contributor",
      submittedByUserId: META_ARCHIVE_USER_ID,
    });

    await promoteMetaEvent(repos, metaEventId);
    const unapplied = await repo.eventById(metaEventId);
    expect(unapplied?.name).toBe("MTA Promotion Cup");

    await repos.metaOverlays.setEventOverlayStatus(pending, "accepted", new Date());
    await promoteMetaEvent(repos, metaEventId);

    await promoteMetaEvent(repos, metaEventId);
    const applied = await repo.eventById(metaEventId);
    expect(applied?.name).toBe("Never Applied");

    await db.deleteFrom("metaEventOverlays").where("id", "=", pending).execute();
  });

  // Must run last in this block: it leaves thousands of pairings on the event.
  it("writes a round-by-round history wider than one statement can bind", async () => {
    const players = await repo.rawStandingsForEvent(metaEventId);
    const [first, second] = players;
    // 13 bound columns per row, against postgres's 65534 param limit.
    const rows = Array.from({ length: 6000 }, (_entry, index) => ({
      metaEventId,
      sourceMatchId: `m-wide-${index}`,
      sourceRoundId: "903",
      phaseOrder: 0,
      roundNumber: 3,
      tableNumber: index + 1,
      isBye: false,
      isDraw: false,
      player1Id: first!.id,
      player2Id: second!.id,
      winnerId: first!.id,
      gamesWonP1: 2,
      gamesWonP2: 1,
    }));

    const written = await repo.upsertEventMatches(rows);
    expect(written).toHaveLength(rows.length);

    const again = await repo.upsertEventMatches(rows);
    expect(again.map((row) => row.id).toSorted()).toEqual(written.map((row) => row.id).toSorted());
  });
});

describe.skipIf(!ctx)("source key triage claim", () => {
  const { db } = ctx!;
  const repos = createRepos(db);
  const provider = "uvsgames";
  const claimed: string[] = [];

  afterAll(async () => {
    await db
      .deleteFrom("ignoredMetaSourceEvents")
      .where("provider", "=", provider)
      .where("externalId", "in", claimed)
      .execute();
  });

  it("lets exactly one of two racing dismisses claim an untriaged key", async () => {
    const key = `mta-claim-${crypto.randomUUID()}`;
    claimed.push(key);

    const claims = await Promise.all(
      [1, 2].map(() =>
        repos.meta.withPromoteLock(`source:${provider}:${key}`, (locked) =>
          locked.metaOverlays.claimIgnoreEvent(provider, key),
        ),
      ),
    );

    expect(claims.toSorted()).toEqual([false, true]);
    expect(await repos.meta.sourceKeyUntriaged(provider, key)).toBe(false);
  });

  it("refuses to dismiss a key an accept already cited", async () => {
    const key = `mta-claim-${crypto.randomUUID()}`;
    claimed.push(key);
    const eventId = await seedEvent(metaRepo(db), `mta-claim-${key.slice(-8)}`);
    await repos.meta.insertEventSource({
      metaEventId: eventId,
      provider,
      externalId: key,
      label: provider,
      sourceUrl: null,
    });

    expect(await repos.meta.sourceKeyUntriaged(provider, key)).toBe(false);
    expect(await repos.metaOverlays.claimIgnoreEvent(provider, key)).toBe(false);
  });
});
