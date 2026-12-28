/**
 * Assumes the shared integration DB has already been created by run-integration.ts.
 */

import { imageRehostedUrl } from "@openrift/shared/image-url";
import { createLogger } from "@openrift/shared/logger";
import type { CardType } from "@openrift/shared/types/enums";
import type { Insertable, Kysely, Selectable } from "kysely";
import { sql } from "kysely";
import { v7 as uuidv7 } from "uuid";

import { createApp } from "../app.js";
import { createDb } from "../db/connect.js";
import type { Database } from "../db/tables.js";
import type { CardsTable, FacesTable, PrintingsTable } from "../db/tables/catalog.js";
import type { Services } from "../deps.js";
import type { Io } from "../io.js";
import { inTransaction } from "../repositories/query-helpers.js";

export type { Io } from "../io.js";
export type { Services } from "../deps.js";

type Db = Kysely<Database>;

let sharedDb: Db | null = null;

function getSharedDb() {
  if (sharedDb) {
    return sharedDb;
  }
  const url = process.env.INTEGRATION_DB_URL;
  if (!url) {
    return null;
  }
  ({ db: sharedDb } = createDb(url));
  return sharedDb;
}

const mockConfig = {
  port: 3000,
  databaseUrl: "",
  corsOrigin: undefined,
  authRateLimitDisabled: process.env.DISABLE_AUTH_RATE_LIMIT === "1",
  appBaseUrl: "http://localhost:5173",
  siteOrigin: "http://localhost:5173",
  auth: { secret: "test", google: undefined, discord: undefined },
  smtp: { configured: false },
  metaSync: {
    baseUrl: "https://uvsgames.example.invalid",
    playloltcgBaseUrl: "https://playloltcg.example.invalid",
    topdeckBaseUrl: "https://topdeck.example.invalid",
    topdeckApiKey: null,
    playriftboundBaseUrl: "https://playriftbound.example.invalid",
  },
} as any;

export interface TestContext {
  app: ReturnType<typeof createApp>;
  db: Db;
  userId: string;
}

export function createTestContext(
  userId: string,
  emailOrOptions?: string | { email?: string; services?: Partial<Services>; io?: Io },
): TestContext | null {
  const db = getSharedDb();
  if (!db) {
    return null;
  }

  const opts = typeof emailOrOptions === "string" ? { email: emailOrOptions } : emailOrOptions;
  const resolvedEmail = opts?.email ?? `user-${userId.slice(14, 18)}@test.com`;

  const mockAuth = {
    handler: () => new Response("ok"),
    api: {
      // oxlint-disable-next-line typescript/require-await -- must return a Promise to match better-auth's API shape
      getSession: async () => ({
        user: { id: userId, email: resolvedEmail, name: "Test User" },
        session: { id: `sess-${userId.slice(14, 18)}` },
      }),
    },
    $Infer: { Session: { user: null, session: null } },
  } as any;

  const app = createApp({
    db,
    auth: mockAuth,
    config: mockConfig,
    log: createLogger("test", "silent"),
    services: opts?.services,
    io: opts?.io,
  });
  return { app, db, userId };
}

export function createUnauthenticatedTestContext(): TestContext | null {
  const db = getSharedDb();
  if (!db) {
    return null;
  }

  const mockAuth = {
    handler: () => new Response("ok"),
    // oxlint-disable-next-line typescript/require-await -- must return a Promise to match better-auth's API shape
    api: { getSession: async () => null },
    $Infer: { Session: { user: null, session: null } },
  } as any;

  const app = createApp({
    db,
    auth: mockAuth,
    config: mockConfig,
    log: createLogger("test", "silent"),
  });
  return { app, db, userId: "" };
}

export interface DbContext {
  db: Db;
  userId: string;
}

export function createDbContext(userId: string): DbContext | null {
  const db = getSharedDb();
  if (!db) {
    return null;
  }
  return { db, userId };
}

export { adminReq, req } from "./integration-helper.js";

/** Integration test files share one database; a random per-file UUID avoids
 *  insert/teardown collisions between files using a fixed id. */
export async function seedTestUser(
  db: Db,
  opts?: { id?: string; isAdmin?: boolean; emailVerified?: boolean },
): Promise<{ id: string; email: string }> {
  const id = opts?.id ?? crypto.randomUUID();
  const email = `test-${id}@test.com`;
  await db
    .insertInto("users")
    .values({
      id,
      email,
      name: "Test User",
      emailVerified: opts?.emailVerified ?? true,
      image: null,
    })
    .execute();
  if (opts?.isAdmin) {
    await db.insertInto("admins").values({ userId: id }).execute();
  }
  return { id, email };
}

/**
 * Above every committed row, unlike `currentSafeXid()`, which an open transaction in a
 * parallel test file holds back. Use it as the end of a delta window.
 */
export async function nextXid(db: Db): Promise<string> {
  const row = await db
    .selectNoFrom(sql<string>`pg_snapshot_xmax(pg_current_snapshot())::text`.as("xid"))
    .executeTakeFirstOrThrow();
  return row.xid;
}

/** Refresh again after inserting cards/card_domains, or MV-joined queries won't see them. */
export async function refreshCardAggregates(db: Db): Promise<void> {
  await sql`REFRESH MATERIALIZED VIEW CONCURRENTLY mv_card_aggregates`.execute(db);
}

/** Call before asserting `printing_sides_ordered` order; an unranked printing sorts last. */
export async function refreshCanonicalRank(db: Db): Promise<void> {
  await sql`REFRESH MATERIALIZED VIEW CONCURRENTLY mv_printing_sides_canonical_rank`.execute(db);
}

export type TestPrintingValues = Omit<Insertable<FacesTable>, "id" | "comment"> &
  Omit<Insertable<PrintingsTable>, "face1Id" | "face2Id">;

const PRINTING_COLUMNS = new Set([
  "id",
  "slug",
  "size",
  "comment",
  "announcedAt",
  "releasedAt",
  "releasePrecision",
  "createdAt",
  "updatedAt",
]);

export async function insertPrintings(
  db: Db,
  values: TestPrintingValues | readonly TestPrintingValues[],
): Promise<{ id: string; faceId: string }[]> {
  const inserted: { id: string; faceId: string }[] = [];
  for (const value of Array.isArray(values) ? values : [values]) {
    const printing: Record<string, unknown> = {};
    const face: Record<string, unknown> = {};
    for (const [key, field] of Object.entries(value)) {
      (PRINTING_COLUMNS.has(key) ? printing : face)[key] = field;
    }
    if (printing.id !== undefined) {
      face.id = printing.id;
    }
    const { id: faceId } = await db
      .insertInto("faces")
      .values(face as Insertable<FacesTable>)
      .returning("id")
      .executeTakeFirstOrThrow();
    const { id } = await db
      .insertInto("printings")
      .values({
        ...(printing as Omit<Insertable<PrintingsTable>, "face1Id">),
        id: faceId,
        face1Id: faceId,
      })
      .returning("id")
      .executeTakeFirstOrThrow();
    inserted.push({ id, faceId });
  }
  return inserted;
}

/** `types` defaults to `["unit"]`; a card cannot commit without one. */
export type TestCardValues = Insertable<CardsTable> & { types?: CardType[] };

export function insertCards(
  db: Db,
  values: TestCardValues | readonly TestCardValues[],
): Promise<Selectable<CardsTable>[]> {
  return inTransaction(db, async (trx) => {
    const inserted: Selectable<CardsTable>[] = [];
    for (const { types = ["unit"], ...card } of Array.isArray(values) ? values : [values]) {
      const row = await trx
        .insertInto("cards")
        .values(card)
        .returningAll()
        .executeTakeFirstOrThrow();
      await trx
        .insertInto("cardCardTypes")
        .values(
          types.map((typeSlug: CardType, sortOrder: number) => ({
            cardId: row.id,
            typeSlug,
            sortOrder,
          })),
        )
        .execute();
      inserted.push(row);
    }
    return inserted;
  });
}

export async function insertCard(db: Db, value: TestCardValues): Promise<Selectable<CardsTable>> {
  const [inserted] = await insertCards(db, value);
  if (!inserted) {
    throw new Error("card insert returned no row");
  }
  return inserted;
}

export async function insertPrinting(
  db: Db,
  value: TestPrintingValues,
): Promise<{ id: string; faceId: string }> {
  const [inserted] = await insertPrintings(db, value);
  if (!inserted) {
    throw new Error("printing insert returned no row");
  }
  return inserted;
}

/** `chk_image_files_rehosted_url` ties the rehosted URL to the row id, so fixtures must derive it. */
export async function insertImageFile(
  db: Db,
  values: {
    rehosted?: boolean;
    originalUrl?: string | null;
    credit?: string | null;
    fingerprint?: string | null;
  } = {},
): Promise<{ id: string; rehostedUrl: string | null }> {
  const id = uuidv7();
  const rehostedUrl = (values.rehosted ?? true) ? imageRehostedUrl(id) : null;
  await db
    .insertInto("imageFiles")
    .values({
      id,
      rehostedUrl,
      originalUrl: values.originalUrl ?? null,
      credit: values.credit ?? null,
      fingerprint: values.fingerprint ?? null,
    })
    .execute();
  return { id, rehostedUrl };
}

export async function deletePrintingsById(db: Db, ids: string | readonly string[]): Promise<void> {
  const printingIds = typeof ids === "string" ? [ids] : [...ids];
  if (printingIds.length === 0) {
    return;
  }
  const rows = await db
    .selectFrom("printings")
    .select(["face1Id", "face2Id"])
    .where("id", "in", printingIds)
    .execute();
  const faceIds = rows.flatMap((row) => (row.face2Id ? [row.face1Id, row.face2Id] : [row.face1Id]));
  await db.deleteFrom("printings").where("id", "in", printingIds).execute();
  if (faceIds.length === 0) {
    return;
  }
  const stillShown = await db
    .selectFrom("printings")
    .select(["face1Id", "face2Id"])
    .where((eb) => eb.or([eb("face1Id", "in", faceIds), eb("face2Id", "in", faceIds)]))
    .execute();
  const kept = new Set(stillShown.flatMap((row) => [row.face1Id, row.face2Id]));
  const orphaned = faceIds.filter((id) => !kept.has(id));
  if (orphaned.length > 0) {
    await db.deleteFrom("faceImages").where("faceId", "in", orphaned).execute();
    await db.deleteFrom("faces").where("id", "in", orphaned).execute();
  }
}

export async function deletePrintingsByFace(
  db: Db,
  column: "cardId" | "setId" | "shortCode",
  operator: "=" | "in",
  value: string | readonly string[],
): Promise<void> {
  const faces = await db
    .selectFrom("faces")
    .select("id")
    .where(column, operator, value as string)
    .execute();
  const faceIds = faces.map((face) => face.id);
  if (faceIds.length === 0) {
    return;
  }
  await db.deleteFrom("faceImages").where("faceId", "in", faceIds).execute();
  await db
    .deleteFrom("printings")
    .where((eb) => eb.or([eb("face1Id", "in", faceIds), eb("face2Id", "in", faceIds)]))
    .execute();
  await db.deleteFrom("faces").where("id", "in", faceIds).execute();
}
