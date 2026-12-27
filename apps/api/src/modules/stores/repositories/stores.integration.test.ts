import { afterAll, describe, expect, it } from "vitest";

import { createTransact } from "../../../deps.js";
import { createDbContext } from "../../../test/integration-context.js";
import { isMatchStoresNoop, matchStores } from "../services/match-stores.js";
import { storesRepo } from "./stores.js";

const ctx = createDbContext(crypto.randomUUID());

const OLD_ID = 990_701;
const LONE_ID = 990_702;
const ORGANIZER_ID = `sto-${crypto.randomUUID()}`;
const NAME = "STO Hexgate Hobbies";

describe.skipIf(!ctx)("storesRepo and matchStores (integration)", () => {
  const { db } = ctx!;
  const repo = storesRepo(db);
  const transact = createTransact(db);

  const storeOf = async (id: number) => {
    const row = await db
      .selectFrom("uvsgamesStores")
      .select("storeId")
      .where("id", "=", id)
      .executeTakeFirstOrThrow();
    return row.storeId!;
  };
  const storeOfOrganizer = async () => {
    const row = await db
      .selectFrom("playriftboundOrganizers")
      .select("storeId")
      .where("id", "=", ORGANIZER_ID)
      .executeTakeFirstOrThrow();
    return row.storeId!;
  };

  afterAll(async () => {
    const ids = [await storeOf(OLD_ID), await storeOf(LONE_ID), await storeOfOrganizer()];
    await db.deleteFrom("uvsgamesStores").where("id", "in", [OLD_ID, LONE_ID]).execute();
    await db.deleteFrom("playriftboundOrganizers").where("id", "=", ORGANIZER_ID).execute();
    await db.deleteFrom("stores").where("id", "in", ids).execute();
  });

  it("gives every record a store, and changes nothing on a second run", async () => {
    const place = { latitude: -52.371, longitude: -169.731 };
    await db
      .insertInto("uvsgamesStores")
      .values([
        { id: OLD_ID, name: NAME, address: "7 Hexgate Way\nPILTOVER 90701", ...place },
        { id: LONE_ID, name: "STO Lone Lantern", country: "NZ" },
      ])
      .execute();

    const first = await matchStores(transact);
    expect(first.created).toBeGreaterThanOrEqual(2);
    expect(await storeOf(OLD_ID)).not.toBe(await storeOf(LONE_ID));
    const stores = await repo.listStores();
    expect(stores.find((store) => store.name === "STO Lone Lantern")).toMatchObject({
      slug: "sto-lone-lantern",
      country: "NZ",
    });

    expect(isMatchStoresNoop(await matchStores(transact))).toBe(true);
  });

  it("puts a later record of the same store on the new platform into that store", async () => {
    const storeId = await storeOf(OLD_ID);
    await db
      .insertInto("playriftboundOrganizers")
      .values({
        id: ORGANIZER_ID,
        name: "STO Hexgate Hobbies",
        city: "Piltover",
        adminArea: null,
        address: "Hexgate Way 7, 90701 Piltover",
        latitude: -52.371,
        longitude: -169.731,
      })
      .execute();

    expect(await matchStores(transact)).toMatchObject({ created: 0, assigned: 1, merged: 0 });
    expect(await storeOfOrganizer()).toBe(storeId);
  });

  it("refreshes a store whose record was renamed, under the same slug", async () => {
    const storeId = await storeOf(LONE_ID);
    await db
      .updateTable("uvsgamesStores")
      .set({ name: "STO Lone Lamp" })
      .where("id", "=", LONE_ID)
      .execute();

    expect(await matchStores(transact)).toMatchObject({ created: 0, merged: 0, updated: 1 });
    const stores = await repo.listStores();
    expect(stores.find((store) => store.id === storeId)).toMatchObject({
      name: "STO Lone Lamp",
      slug: "sto-lone-lantern",
    });
  });

  it("merges a store into another and redirects its slug", async () => {
    const intoId = await storeOf(OLD_ID);
    const mergedId = await storeOf(LONE_ID);

    await db
      .updateTable("stores")
      .set({ isAddressHidden: true })
      .where("id", "=", mergedId)
      .execute();

    await repo.mergeStores(intoId, [mergedId]);

    const kept = await db
      .selectFrom("stores")
      .select(["isHidden", "isAddressHidden"])
      .where("id", "=", intoId)
      .executeTakeFirstOrThrow();
    expect(kept).toEqual({ isHidden: false, isAddressHidden: true });
    expect(await storeOf(LONE_ID)).toBe(intoId);
    expect(await repo.redirectedSlugs()).toContain("sto-lone-lantern");
    const stores = await repo.listStores();
    expect(stores.map((store) => store.id)).not.toContain(mergedId);
    expect(isMatchStoresNoop(await matchStores(transact))).toBe(true);
  });
});
