import type { Repos } from "../../../deps.js";
import type { EmailDeps } from "../../../email.js";
import { sendChannelEmail } from "../../../email.js";
import type { StoreStockEmailSection } from "../../../emails/store-claim-emails.js";
import { buildStoreStockEmail } from "../../../emails/store-claim-emails.js";
import { loadStorePro } from "../lib/store-pro.js";
import type { NewSellingRow } from "../repositories/store-accounts.js";
import type { StockNoticeRecipientRow } from "../repositories/store-requests.js";
import type { CardIdsOf } from "./store-card-lists.js";
import { cardIdsOf, loadViewerEntries } from "./store-card-lists.js";

export const STORE_STOCK_EMAIL_SETTING = "store-stock-email";

export interface StoreStockNoticeResult {
  recipients: number;
  emailsSent: number;
  cards: number;
  failed: number;
}

interface NewStock {
  currency: string | null;
  lines: NewSellingRow[];
}

interface Wish {
  target: { cardId: string } | { printingId: string };
  /** Null for a wish that comes from a list's rules, which has no day it was added. */
  addedAt: Date | null;
}

/** Null without Store Pro, with a list nobody may see, or with nothing new in the window. */
async function newStockOf(
  repos: Repos,
  store: StockNoticeRecipientRow,
  since: Date,
  until: Date,
): Promise<NewStock | null> {
  const pro = await loadStorePro(repos, store);
  const account = pro.status === "free" ? undefined : await repos.storeAccounts.get(store.storeId);
  if (account === undefined || account.sellingVisibility === "private") {
    return null;
  }
  const lines = await repos.storeAccounts.sellingListedBetween(account, since, until);
  return lines.length === 0
    ? null
    : { currency: await repos.storeAccounts.currencyOf(account), lines };
}

async function wishesOf(repos: Repos, userId: string): Promise<Wish[]> {
  const entries = await loadViewerEntries(repos, userId, "wish");
  const addedAt = await repos.lists.entryCreatedAt(
    entries.flatMap((entry) => (entry.source === "manual" && entry.id !== null ? [entry.id] : [])),
  );
  return entries.flatMap((entry) => {
    if (entry.kind === "copy") {
      return [];
    }
    return [
      {
        target: entry.kind === "card" ? { cardId: entry.cardId } : { printingId: entry.printingId },
        addedAt: entry.id === null ? null : (addedAt.get(entry.id) ?? null),
      },
    ];
  });
}

/** A card the store already sold when the member wished it is on their list, not in the email. */
function isNewlyWishedFor(line: NewSellingRow, wishes: readonly Wish[], cardIds: CardIdsOf) {
  return wishes.some(
    (wish) =>
      ("printingId" in wish.target
        ? wish.target.printingId === line.printingId
        : cardIds(line.printingId).includes(wish.target.cardId)) &&
      (wish.addedAt === null || wish.addedAt < line.listedAt),
  );
}

/**
 * One email per member for the wished cards that stores they asked about put up for sale within
 * `(since, until]`. A failure for one store or one member never stops the others.
 */
export async function sendStoreStockNotices(
  deps: EmailDeps & { repos: Repos },
  since: Date,
  until: Date,
): Promise<StoreStockNoticeResult> {
  const { repos } = deps;
  const result = { recipients: 0, emailsSent: 0, cards: 0, failed: 0 };
  if ((await repos.siteSettings.getBool(STORE_STOCK_EMAIL_SETTING)) === false) {
    return result;
  }
  const rows = await repos.storeRequests.stockNoticeRecipients();
  const byUser = Map.groupBy(rows, (row) => row.userId);
  result.recipients = byUser.size;

  const stock = new Map<string, NewStock | null>();
  for (const row of rows) {
    if (stock.has(row.storeId)) {
      continue;
    }
    try {
      stock.set(row.storeId, await newStockOf(repos, row, since, until));
    } catch (error) {
      deps.log.error({ err: error, storeId: row.storeId }, "Failed to read a store's new stock");
      stock.set(row.storeId, null);
      result.failed += 1;
    }
  }
  const printingIds = [...stock.values()].flatMap(
    (found) => found?.lines.map((line) => line.printingId) ?? [],
  );
  if (printingIds.length === 0) {
    return result;
  }
  const [cardIds, names, conditions] = await Promise.all([
    cardIdsOf(repos, printingIds),
    repos.catalog.printingNamesByIds([...new Set(printingIds)]),
    repos.storeRequests.conditionLabels(),
  ]);

  for (const [userId, stores] of byUser) {
    const [recipient] = stores;
    if (recipient === undefined || !stores.some((row) => stock.get(row.storeId))) {
      continue;
    }
    try {
      const wishes = await wishesOf(repos, userId);
      const sections: StoreStockEmailSection[] = stores.flatMap((row) => {
        const found = stock.get(row.storeId);
        const lines = (found?.lines ?? []).filter((line) =>
          isNewlyWishedFor(line, wishes, cardIds),
        );
        if (!found || lines.length === 0) {
          return [];
        }
        return [
          {
            storeName: row.storeName,
            url: `${deps.appBaseUrl}/stores/${row.storeSlug}/cards`,
            currency: found.currency === "USD" ? "USD" : "EUR",
            lines: lines.map((line) => ({
              cardName: names.get(line.printingId) ?? null,
              quantity: line.quantity,
              condition: line.condition === null ? null : (conditions.get(line.condition) ?? null),
              priceCents: line.priceCents,
            })),
          },
        ];
      });
      if (sections.length === 0) {
        continue;
      }
      const sent = await sendChannelEmail(deps, recipient, "storeStock", ({ unsubscribeUrl }) =>
        buildStoreStockEmail({
          locale: recipient.displayLocale,
          recipientName: recipient.name,
          stores: sections,
          unsubscribeUrl,
        }),
      );
      if (sent) {
        result.emailsSent += 1;
        result.cards += sections.reduce((sum, section) => sum + section.lines.length, 0);
      } else {
        result.failed += 1;
      }
    } catch (error) {
      deps.log.error({ err: error, userId }, "Failed to build store stock email");
      result.failed += 1;
    }
  }
  return result;
}
