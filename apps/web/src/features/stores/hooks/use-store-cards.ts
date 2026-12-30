import { storeCardsContract } from "@openrift/shared/contracts/store-cards";
import type { StoreImportMode, StoreImportResult } from "@openrift/shared/contracts/store-cards";
import type { SellLine } from "@openrift/shared/store-list-plan";
import type { StoreCurrency, StoreListVisibility } from "@openrift/shared/types/api/store-cards";
import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { createServerFn } from "@tanstack/react-start";

import { storeCardListsQueryOptions } from "@/features/stores/lib/store-card-lists-queries";
import { storeCardsQueryOptions } from "@/features/stores/lib/store-cards-queries";
import type { BuyUploadLine } from "@/features/stores/lib/store-import";
import { useMutationWithInvalidation } from "@/hooks/use-mutation-with-invalidation";
import { useRequiredUserId } from "@/hooks/use-session";
import { API_LONG_WRITE_TIMEOUT_MS } from "@/lib/server-fns/api-deadline";
import { withCookies } from "@/lib/server-fns/middleware";
import { apiOrpcClient } from "@/lib/server-fns/orpc-client";

interface VisibilityInput {
  slug: string;
  list: "selling" | "buying";
  visibility: StoreListVisibility;
}

interface SellInput {
  slug: string;
  printingId: string;
  quantity: number;
  condition: string | null;
  priceCents: number | null;
}

interface BuyInput {
  slug: string;
  target: { kind: "card"; cardId: string } | { kind: "printing"; printingId: string };
  quantity: number;
  priceCents: number | null;
}

interface ImportSellingInput {
  slug: string;
  mode: StoreImportMode;
  expected?: StoreImportResult;
  batchId?: string;
  lines: SellLine[];
}

interface ImportBuyingInput {
  slug: string;
  mode: StoreImportMode;
  expected?: StoreImportResult;
  lines: BuyUploadLine[];
}

interface UpdateBuyingInput {
  slug: string;
  id: string;
  quantity?: number;
  priceCents?: number | null;
}

interface SellingPriceInput {
  slug: string;
  copyIds: string[];
  priceCents: number | null;
}

const setCurrencyFn = createServerFn({ method: "POST" })
  .validator((input: { slug: string; currency: StoreCurrency }) => input)
  .middleware([withCookies])
  .handler(async ({ context, data }) => {
    await apiOrpcClient(storeCardsContract, context.cookie).setCurrency(data);
  });

const setVisibilityFn = createServerFn({ method: "POST" })
  .validator((input: VisibilityInput) => input)
  .middleware([withCookies])
  .handler(async ({ context, data }) => {
    await apiOrpcClient(storeCardsContract, context.cookie).setVisibility(data);
  });

const sellFn = createServerFn({ method: "POST" })
  .validator((input: SellInput) => input)
  .middleware([withCookies])
  .handler(async ({ context, data }) => {
    await apiOrpcClient(storeCardsContract, context.cookie).sell(data);
  });

const importSellingFn = createServerFn({ method: "POST" })
  .validator((input: ImportSellingInput) => input)
  .middleware([withCookies])
  .handler(({ context, data }): Promise<StoreImportResult> =>
    apiOrpcClient(storeCardsContract, context.cookie, {
      timeoutMs: API_LONG_WRITE_TIMEOUT_MS,
    }).importSelling(data),
  );

const importBuyingFn = createServerFn({ method: "POST" })
  .validator((input: ImportBuyingInput) => input)
  .middleware([withCookies])
  .handler(({ context, data }): Promise<StoreImportResult> =>
    apiOrpcClient(storeCardsContract, context.cookie, {
      timeoutMs: API_LONG_WRITE_TIMEOUT_MS,
    }).importBuying(data),
  );

const setSellingPriceFn = createServerFn({ method: "POST" })
  .validator((input: SellingPriceInput) => input)
  .middleware([withCookies])
  .handler(async ({ context, data }) => {
    await apiOrpcClient(storeCardsContract, context.cookie).setSellingPrice(data);
  });

const stopSellingFn = createServerFn({ method: "POST" })
  .validator((input: { slug: string; copyIds: string[] }) => input)
  .middleware([withCookies])
  .handler(async ({ context, data }) => {
    await apiOrpcClient(storeCardsContract, context.cookie).stopSelling(data);
  });

const buyFn = createServerFn({ method: "POST" })
  .validator((input: BuyInput) => input)
  .middleware([withCookies])
  .handler(async ({ context, data }) => {
    await apiOrpcClient(storeCardsContract, context.cookie).buy(data);
  });

const updateBuyingFn = createServerFn({ method: "POST" })
  .validator((input: UpdateBuyingInput) => input)
  .middleware([withCookies])
  .handler(async ({ context, data }) => {
    await apiOrpcClient(storeCardsContract, context.cookie).updateBuying(data);
  });

const stopBuyingFn = createServerFn({ method: "POST" })
  .validator((input: { slug: string; id: string }) => input)
  .middleware([withCookies])
  .handler(async ({ context, data }) => {
    await apiOrpcClient(storeCardsContract, context.cookie).stopBuying(data);
  });

export function useStoreCards(slug: string) {
  return useSuspenseQuery(storeCardsQueryOptions(useRequiredUserId(), slug));
}

/** Refetches after a failure too, which is often a colleague's change this page has not seen. */
function useStoreCardsMutation<TInput extends { slug: string }, TResult = void>(
  mutationFn: (data: TInput) => Promise<TResult>,
  options?: { inlineError?: boolean },
) {
  const userId = useRequiredUserId();
  const queryClient = useQueryClient();
  return useMutationWithInvalidation({
    mutationFn: (data: TInput) => mutationFn(data),
    meta: { inlineError: options?.inlineError === true },
    invalidates: ({ slug }) => [
      storeCardsQueryOptions(userId, slug).queryKey,
      storeCardListsQueryOptions(slug, userId).queryKey,
    ],
    onSettled: (_data, error, { slug }) => {
      if (error !== null) {
        void queryClient.invalidateQueries({
          queryKey: storeCardsQueryOptions(userId, slug).queryKey,
        });
      }
    },
  });
}

export function useSetStoreCurrency() {
  return useStoreCardsMutation((data: { slug: string; currency: StoreCurrency }) =>
    setCurrencyFn({ data }),
  );
}

export function useSetStoreListVisibility() {
  return useStoreCardsMutation((data: VisibilityInput) => setVisibilityFn({ data }));
}

export function useSellCard(options?: { inlineError?: boolean }) {
  return useStoreCardsMutation((data: SellInput) => sellFn({ data }), options);
}

export function useImportSelling(options?: { inlineError?: boolean }) {
  return useStoreCardsMutation((data: ImportSellingInput) => importSellingFn({ data }), options);
}

export function useImportBuying() {
  return useStoreCardsMutation((data: ImportBuyingInput) => importBuyingFn({ data }));
}

export function useSetSellingPrice() {
  return useStoreCardsMutation((data: SellingPriceInput) => setSellingPriceFn({ data }));
}

export function useStopSelling() {
  return useStoreCardsMutation((data: { slug: string; copyIds: string[] }) =>
    stopSellingFn({ data }),
  );
}

export function useBuyCard(options?: { inlineError?: boolean }) {
  return useStoreCardsMutation((data: BuyInput) => buyFn({ data }), options);
}

export function useUpdateBuying() {
  return useStoreCardsMutation((data: UpdateBuyingInput) => updateBuyingFn({ data }));
}

export function useStopBuying() {
  return useStoreCardsMutation((data: { slug: string; id: string }) => stopBuyingFn({ data }));
}
