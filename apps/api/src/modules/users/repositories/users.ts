import type { Kysely } from "kysely";

import type { Database } from "../../../db/tables.js";

export interface UserWithCounts {
  id: string;
  email: string;
  name: string | null;
  image: string | null;
  isAdmin: boolean;
  cardCount: number;
  deckCount: number;
  collectionCount: number;
  listCount: number;
  groups: { id: string; name: string }[];
  createdAt: Date;
  lastActiveAt: Date | null;
}

export function usersRepo(db: Kysely<Database>) {
  return {
    async existsById(userId: string): Promise<boolean> {
      const row = await db
        .selectFrom("users")
        .select("id")
        .where("id", "=", userId)
        .executeTakeFirst();
      return row !== undefined;
    },

    async isStoreAccount(userId: string): Promise<boolean> {
      const row = await db
        .selectFrom("users")
        .select("isStore")
        .where("id", "=", userId)
        .executeTakeFirst();
      return row?.isStore ?? false;
    },

    async listWithCounts(): Promise<UserWithCounts[]> {
      const usersQuery = db
        .selectFrom("users as u")
        .select((eb) => [
          "u.id",
          "u.email",
          "u.name",
          "u.image",
          "u.createdAt",
          eb
            .exists(eb.selectFrom("admins").select("userId").whereRef("admins.userId", "=", "u.id"))
            .as("isAdmin"),
          // Copies carry no owner; a user's cards are copies in their own
          // collections, not group-owned copies.
          eb
            .selectFrom("copies")
            .innerJoin("collections", "collections.id", "copies.collectionId")
            .select(eb.cast<number>(eb.fn.countAll(), "integer").as("c"))
            .whereRef("collections.userId", "=", "u.id")
            .as("cardCount"),
          eb
            .selectFrom("decks")
            .select(eb.cast<number>(eb.fn.countAll(), "integer").as("c"))
            .whereRef("decks.userId", "=", "u.id")
            .as("deckCount"),
          eb
            .selectFrom("collections")
            .select(eb.cast<number>(eb.fn.countAll(), "integer").as("c"))
            .whereRef("collections.userId", "=", "u.id")
            .as("collectionCount"),
          eb
            .selectFrom("lists")
            .select(eb.cast<number>(eb.fn.countAll(), "integer").as("c"))
            .whereRef("lists.userId", "=", "u.id")
            .as("listCount"),
          eb
            .selectFrom("sessions")
            .select((seb) => seb.fn.max("updatedAt").as("m"))
            .whereRef("sessions.userId", "=", "u.id")
            .as("lastActiveAt"),
        ])
        .where("u.isStore", "=", false)
        .orderBy("u.createdAt", "desc")
        .execute();
      const membershipsQuery = db
        .selectFrom("friendGroupMembers as gm")
        .innerJoin("friendGroups as g", "g.id", "gm.groupId")
        .select(["gm.userId", "g.id", "g.name"])
        .orderBy("g.name")
        .execute();
      const [rows, memberships] = await Promise.all([usersQuery, membershipsQuery]);
      const groupsByUser = Map.groupBy(memberships, (m) => m.userId);

      return rows.map((r) => ({
        id: r.id,
        email: r.email,
        name: r.name,
        image: r.image,
        isAdmin: Boolean(r.isAdmin),
        cardCount: r.cardCount ?? 0,
        deckCount: r.deckCount ?? 0,
        collectionCount: r.collectionCount ?? 0,
        listCount: r.listCount ?? 0,
        groups: (groupsByUser.get(r.id) ?? []).map((m) => ({ id: m.id, name: m.name })),
        createdAt: r.createdAt,
        lastActiveAt: r.lastActiveAt,
      }));
    },

    getById(id: string): Promise<{ id: string; name: string | null; email: string } | undefined> {
      return db
        .selectFrom("users")
        .select(["id", "name", "email"])
        .where("id", "=", id)
        .executeTakeFirst();
    },

    getByEmail(
      email: string,
    ): Promise<{ id: string; name: string | null; image: string | null } | undefined> {
      return db
        .selectFrom("users")
        .select(["id", "name", "image"])
        .where("email", "=", email)
        .where("isStore", "=", false)
        .executeTakeFirst();
    },

    getIdByEmail(email: string): Promise<{ id: string } | undefined> {
      return db
        .selectFrom("users")
        .select(["id"])
        .where((eb) => eb(eb.fn("lower", ["email"]), "=", email.toLowerCase()))
        .where("isStore", "=", false)
        .executeTakeFirst();
    },
  };
}
