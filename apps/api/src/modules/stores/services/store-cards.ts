import { chunk } from "@openrift/shared/collections";
import { MAX_COPIES_PER_REQUEST } from "@openrift/shared/contracts/copies";
import {
  STORE_CARD_QUANTITY_MAX,
  STORE_CARD_STOCK_MAX,
  STORE_IMPORT_COPIES_MAX,
} from "@openrift/shared/contracts/store-cards";
import type {
  StoreBuyTarget,
  StoreImportMode,
  StoreImportResult,
} from "@openrift/shared/contracts/store-cards";
import type { BuyLine, SellLine } from "@openrift/shared/store-list-plan";
import {
  buyKey,
  keepHeldLines,
  mergeBuyLines,
  mergeSellLines,
  overrideBuyLines,
  overrideSellLines,
  planSellReplace,
} from "@openrift/shared/store-list-plan";
import type { StoreCurrency } from "@openrift/shared/types/api/store-cards";

import type { Repos, Transact } from "../../../deps.js";
import type { AppError } from "../../../errors.js";
import { badRequest, conflict, TradeCancelConsentRequiredError } from "../../../errors.js";
import { assertExisted } from "../../../lib/assertions.js";
import { keyBatches } from "../../../lib/bind-batches.js";
import { addCopies, disposeCopiesInTransaction } from "../../collections/services/copies.js";
import { consentedTradeCancels } from "../../groups/services/trade-supply.js";
import type { SellingRow, StoreAccount } from "../repositories/store-accounts.js";

const DOLLAR_COUNTRIES: ReadonlySet<string> = new Set(["US", "CA"]);

interface AccountStore {
  id: string;
  name: string;
  country: string | null;
}

/** The store's account, created on first use. */
export async function storeAccount(
  repos: Repos,
  transact: Transact,
  store: AccountStore,
): Promise<StoreAccount> {
  const existing = await repos.storeAccounts.get(store.id);
  if (existing !== undefined) {
    return existing;
  }
  return await transact(async ({ collections, lists, storeAccounts }) => {
    await storeAccounts.lockStore(store.id);
    const created = await storeAccounts.get(store.id);
    if (created !== undefined) {
      return created;
    }
    const userId = await storeAccounts.createUser(store.name);
    const currency: StoreCurrency = DOLLAR_COUNTRIES.has(store.country ?? "") ? "USD" : "EUR";
    const shared = { userId, currency, defaultTradeType: "money" as const };
    const stock = await collections.create({
      userId,
      name: "For sale",
      description: null,
      groupId: null,
      isInbox: false,
      sortOrder: 1,
    });
    const sell = await lists.create({ ...shared, name: "For sale", intent: "trade", kind: "copy" });
    const buyCards = await lists.create({
      ...shared,
      name: "Wanted",
      intent: "wish",
      kind: "card",
    });
    const buyPrintings = await lists.create({
      ...shared,
      name: "Wanted versions",
      intent: "wish",
      kind: "printing",
    });
    return await storeAccounts.insert({
      storeId: store.id,
      userId,
      stockCollectionId: stock.id,
      sellListId: sell.id,
      buyCardListId: buyCards.id,
      buyPrintingListId: buyPrintings.id,
    });
  });
}

const COPIES_PER_STATEMENT = 2000;

/** Runs in the caller's transaction, which holds the lock on the store. */
async function addForSale(
  repos: Repos,
  account: StoreAccount,
  lines: readonly SellLine[],
  firstCopyId?: string,
): Promise<void> {
  const units = lines
    .flatMap((line) => Array.from({ length: line.quantity }, () => line))
    .map((line, index) => ({ ...line, id: index === 0 ? firstCopyId : undefined }));
  for (const batch of chunk(units, COPIES_PER_STATEMENT)) {
    const copies = await addCopies(
      repos,
      (run) => run(repos),
      account.userId,
      batch.map(({ id, printingId, condition }) => ({
        id,
        printingId,
        condition,
        collectionId: account.stockCollectionId,
      })),
    );
    await repos.lists.bulkCreateEntries(
      "copy",
      copies.map((copy, index) => {
        const priceCents = batch[index]?.priceCents ?? null;
        return {
          listId: account.sellListId,
          userId: account.userId,
          kind: "copy" as const,
          cardId: null,
          printingId: null,
          copyId: copy.id,
          quantity: 1,
          pricePref: priceCents === null ? null : ("absolute" as const),
          priceAbsoluteCents: priceCents,
          tradeType: null,
        };
      }),
    );
  }
}

async function assertPrintingsExist(repos: Repos, printingIds: readonly string[]): Promise<void> {
  const wanted = [...new Set(printingIds)];
  for (const ids of keyBatches(wanted)) {
    const known = await repos.lists.printingCardIds(ids);
    assertExisted(known.length === ids.length, "Card not found");
  }
}

function assertWithinStock(copiesByPrinting: Iterable<number>): void {
  for (const count of copiesByPrinting) {
    if (count > STORE_CARD_STOCK_MAX) {
      throw badRequest(`A store can list ${STORE_CARD_STOCK_MAX} copies of one printing`);
    }
  }
}

function limitReached(cardLimit: number): AppError {
  return badRequest(`Without Store Pro a list holds ${cardLimit} cards`);
}

/** One card by hand; `cardLimit` is what the list may hold, or null without a limit. */
export async function sellCard(
  transact: Transact,
  account: StoreAccount,
  line: SellLine,
  cardLimit: number | null = null,
): Promise<void> {
  await transact(async (repos) => {
    if (cardLimit !== null) {
      await repos.storeAccounts.lockStore(account.storeId);
      const listed = await repos.storeAccounts.selling(account);
      const cards = listed.reduce((sum, row) => sum + row.copyIds.length, 0);
      if (cards + line.quantity > cardLimit) {
        throw limitReached(cardLimit);
      }
    }
    await importSelling((run) => run(repos), account, "add", [line]);
  });
}

/** Call with the store locked. Lowering a quantity is always fine, also above the limit. */
export async function assertRoomToBuy(
  storeAccounts: Repos["storeAccounts"],
  account: StoreAccount,
  cardLimit: number,
  change: { id: string; quantity: number } | { added: number },
): Promise<void> {
  const rows = await storeAccounts.buying(account);
  const cards = rows.reduce((sum, row) => sum + row.quantity, 0);
  const added =
    "added" in change
      ? change.added
      : change.quantity - (rows.find((row) => row.id === change.id)?.quantity ?? change.quantity);
  if (added > 0 && cards + added > cardLimit) {
    throw limitReached(cardLimit);
  }
}

export async function buyCard(
  transact: Transact,
  account: StoreAccount,
  line: BuyImportLine,
  cardLimit: number | null = null,
): Promise<void> {
  await transact(async (repos) => {
    if (cardLimit !== null) {
      await repos.storeAccounts.lockStore(account.storeId);
      await assertRoomToBuy(repos.storeAccounts, account, cardLimit, { added: line.quantity });
    }
    await importBuying((run) => run(repos), account, "add", [line]);
  });
}

/** A colleague may have edited the list after the preview was drawn. */
function assertAsPreviewed(result: StoreImportResult, expected?: StoreImportResult): void {
  if (
    expected !== undefined &&
    (result.added !== expected.added ||
      result.changed !== expected.changed ||
      result.removed !== expected.removed)
  ) {
    throw conflict("The list has changed since the preview. Check the new numbers and try again.");
  }
}

const OPEN_REQUESTS = "Players have open requests for these cards. Answer the requests first.";

async function takeOffSale(repos: Repos, account: StoreAccount, copyIds: string[]): Promise<void> {
  try {
    await disposeCopiesInTransaction(repos, account.userId, copyIds, consentedTradeCancels());
  } catch (error) {
    if (error instanceof TradeCancelConsentRequiredError) {
      throw conflict(OPEN_REQUESTS);
    }
    throw error;
  }
  await assertRequestsFillable(repos, account);
}

/** Call after a change to the cards for sale, inside its transaction. */
export async function assertRequestsFillable(repos: Repos, account: StoreAccount): Promise<void> {
  if (await repos.storeRequests.hasUnfillableSaleRequest(account)) {
    throw conflict(OPEN_REQUESTS);
  }
}

export interface ListSyncOptions {
  /** The sent lines are set on their own; every other line stays. */
  onlySentLines?: boolean;
  /** Copies of open and accepted requests stay for sale, whatever was sent. */
  keepsRequested?: boolean;
}

/** Reserved copies first, so that of too many copies the free ones go. */
function reservedFirst(listed: readonly SellingRow[], reserved: ReadonlySet<string>): SellingRow[] {
  return listed.map((row) => ({
    ...row,
    copyIds: row.copyIds.toSorted((a, b) => Number(reserved.has(b)) - Number(reserved.has(a))),
  }));
}

export async function importSelling(
  transact: Transact,
  account: StoreAccount,
  mode: StoreImportMode,
  lines: readonly SellLine[],
  expected?: StoreImportResult,
  batchId?: string,
  options: ListSyncOptions = {},
): Promise<StoreImportResult & { held: number }> {
  const sent = mergeSellLines(lines);
  const copiesOf = (all: readonly SellLine[]) => all.reduce((sum, line) => sum + line.quantity, 0);
  if (copiesOf(sent) > STORE_IMPORT_COPIES_MAX) {
    throw badRequest(`One upload can hold ${STORE_IMPORT_COPIES_MAX} copies`);
  }
  return await transact(async (repos) => {
    await repos.storeAccounts.lockStore(account.storeId);
    // The first copy of a batch carries the batch's id.
    if (
      mode === "add" &&
      batchId !== undefined &&
      (await repos.storeAccounts.wasEverListed(account, batchId))
    ) {
      return { added: copiesOf(sent), changed: 0, removed: 0, held: 0 };
    }
    await assertPrintingsExist(
      repos,
      sent.map((line) => line.printingId),
    );
    const stored = await repos.storeAccounts.selling(account);
    const [reserved, heldLines] = options.keepsRequested
      ? await Promise.all([
          repos.storeListSync.reservedCopyIds(account),
          repos.storeListSync.heldLines(account),
        ])
      : [new Set<string>(), []];
    const listed = reservedFirst(stored, reserved);
    const kept = keepHeldLines(
      options.onlySentLines ? overrideSellLines(listed, sent) : sent,
      heldLines,
    );
    const wanted = kept.lines;
    const before = stored.reduce((sum, row) => sum + row.copyIds.length, 0);
    const after = copiesOf(wanted) + (mode === "add" ? before : 0);
    if (after > STORE_IMPORT_COPIES_MAX && after > before) {
      throw badRequest(`A list can hold ${STORE_IMPORT_COPIES_MAX} copies`);
    }
    const counts = new Map<string, number>();
    const count = (printingId: string, copies: number) =>
      counts.set(printingId, (counts.get(printingId) ?? 0) + copies);
    if (mode === "add") {
      for (const row of listed) {
        count(row.printingId, row.copyIds.length);
      }
    }
    for (const line of wanted) {
      count(line.printingId, line.quantity);
    }
    assertWithinStock(counts.values());

    const plan =
      mode === "replace"
        ? planSellReplace(listed, wanted)
        : { add: wanted, reprice: [], removeCopyIds: [] };
    const result = {
      added: copiesOf(plan.add),
      changed: plan.reprice.reduce((sum, change) => sum + change.copyIds.length, 0),
      removed: plan.removeCopyIds.length,
    };
    assertAsPreviewed(result, expected);
    await repos.storeAccounts.deleteForSale(account, plan.removeCopyIds);
    for (const copyIds of chunk(plan.removeCopyIds, MAX_COPIES_PER_REQUEST)) {
      await takeOffSale(repos, account, copyIds);
    }
    await repos.storeAccounts.repriceCopies(account, plan.reprice);
    if (plan.reprice.length > 0) {
      await assertRequestsFillable(repos, account);
    }
    await addForSale(repos, account, plan.add, mode === "add" ? batchId : undefined);
    return { ...result, held: kept.held };
  });
}

export interface BuyImportLine {
  target: StoreBuyTarget;
  quantity: number;
  priceCents: number | null;
}

export async function importBuying(
  transact: Transact,
  account: StoreAccount,
  mode: StoreImportMode,
  lines: readonly BuyImportLine[],
  expected?: StoreImportResult,
  options: Pick<ListSyncOptions, "onlySentLines"> = {},
): Promise<StoreImportResult> {
  const sent = mergeBuyLines(
    lines.map(({ target, ...line }) => ({
      ...line,
      cardId: target.kind === "card" ? target.cardId : "",
      printingId: target.kind === "printing" ? target.printingId : null,
    })),
    STORE_CARD_QUANTITY_MAX,
  );
  return await transact(async (repos) => {
    const { storeAccounts } = repos;
    await storeAccounts.lockStore(account.storeId);
    const cardIds = sent.filter((line) => line.printingId === null).map((line) => line.cardId);
    const known = await storeAccounts.knownCards(cardIds);
    assertExisted(known.size === cardIds.length, "Card not found");
    await assertPrintingsExist(
      repos,
      sent.flatMap((line) => line.printingId ?? []),
    );

    const rows = await storeAccounts.buying(account);
    const wanted = options.onlySentLines
      ? overrideBuyLines(rows, sent)
      : sent.filter((line) => line.quantity > 0);
    const listed = new Map(rows.map((row) => [buyKey(row), row]));
    const isChanged = (line: BuyLine) => {
      const row = listed.get(buyKey(line));
      if (row === undefined) {
        return false;
      }
      return mode === "add"
        ? true
        : row.quantity !== line.quantity || row.priceCents !== line.priceCents;
    };
    const wantedKeys = new Set(wanted.map((line) => buyKey(line)));
    const gone = mode === "replace" ? [...listed].filter(([key]) => !wantedKeys.has(key)) : [];
    const added = wanted.filter((line) => !listed.has(buyKey(line)));
    const changed = wanted.filter((line) => isChanged(line));

    assertAsPreviewed(
      { added: added.length, changed: changed.length, removed: gone.length },
      expected,
    );
    const removed = await storeAccounts.deleteWanted(
      account,
      gone.map(([, row]) => row.id),
    );
    await storeAccounts.putWanted(
      account,
      [...added, ...changed].map(({ cardId, printingId, quantity, priceCents }) => ({
        target: printingId === null ? { cardId } : { printingId },
        quantity,
        priceCents,
      })),
      mode,
    );
    return { added: added.length, changed: changed.length, removed };
  });
}

/** Deletes the copies, which takes them off the sell list too. */
export async function stopSelling(
  transact: Transact,
  account: StoreAccount,
  copyIds: string[],
): Promise<void> {
  await transact(async (repos) => {
    await repos.storeAccounts.lockStore(account.storeId);
    // The account can also write to the shared collections of its groups.
    assertExisted(await repos.storeAccounts.areForSale(account, copyIds), "Card not found");
    await takeOffSale(repos, account, copyIds);
  });
}
