import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { owned } = vi.hoisted(() => ({
  owned: {
    current: undefined as
      | {
          totals: Record<string, number>;
          total: number;
          allTotals: Record<string, number>;
          allTotal: number;
        }
      | undefined,
  },
}));

vi.mock("@/features/collections/hooks/use-owned-count", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useOwnedCountsForPrintings: (printingIds: readonly string[], enabled: boolean) => {
    const all = owned.current;
    if (!all || !enabled) {
      return { data: undefined };
    }
    const allTotals = Object.fromEntries(
      Object.entries(all.allTotals).filter(([id]) => printingIds.includes(id)),
    );
    return { data: { ...all, allTotals } };
  },
}));

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, className }: { children: ReactNode; className?: string }) => (
    <a href="/" className={className}>
      {children}
    </a>
  ),
}));

import { pricesKeys } from "@/features/cards/lib/cards-query-keys";
import { ScanSessionTray } from "@/features/scan/components/scan-session-tray";
import { ScanTrayExpandedContext } from "@/features/scan/components/scan-tray-shell";
import { printingsByCardId } from "@/features/scan/lib/scan-resolve";
import { useScanSessionStore } from "@/features/scan/stores/scan-session-store";
import { initKeys } from "@/lib/query-keys";
import { stubPrinting } from "@/test/factories";
import { stubInitResponse } from "@/test/init-fixtures";
import { createStoreResetter } from "@/test/store-helpers";

const english = stubPrinting({ printingId: "p-en", card: { name: "Yasuo" } });
const german = stubPrinting({
  printingId: "p-de",
  cardId: english.cardId,
  language: "DE",
  card: { name: "Yasuo" },
});

const resetSession = createStoreResetter(useScanSessionStore);

function renderTray({
  compact = false,
  expanded = false,
  forStore = false,
  onAddDirect,
  prices,
}: {
  compact?: boolean;
  expanded?: boolean;
  forStore?: boolean;
  onAddDirect?: () => void;
  prices?: Record<string, Record<string, number>>;
} = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  if (prices) {
    client.setQueryData(pricesKeys.all, { prices });
  }
  client.setQueryData(
    initKeys.all,
    stubInitResponse({
      finishes: [{ slug: "normal", label: "Normal", sortOrder: 0 }],
      languages: [{ slug: "DE", label: "German", sortOrder: 0, color: null }],
    }),
  );
  return render(
    <QueryClientProvider client={client}>
      <ScanTrayExpandedContext value={expanded}>
        <ScanSessionTray
          printingsByCard={printingsByCardId([english, german])}
          collections={[]}
          destination={null}
          destinationName="a collection"
          forStore={forStore}
          adding={false}
          failedCount={0}
          onAddDirect={onAddDirect}
          compact={compact}
          resumed={false}
          onAddOne={vi.fn()}
          onRemoveOne={vi.fn()}
          onChangePrinting={vi.fn()}
          onClear={vi.fn()}
          onAddAll={vi.fn()}
        />
      </ScanTrayExpandedContext>
    </QueryClientProvider>,
  );
}

function addButtonFollowsLastRow(): boolean {
  const addButton = screen.getByRole("button", { name: /add 2 cards/iu });
  const lastRow = screen.getAllByRole("listitem").at(-1);
  if (lastRow === undefined) {
    return false;
  }
  return (addButton.compareDocumentPosition(lastRow) & Node.DOCUMENT_POSITION_PRECEDING) !== 0;
}

describe("ScanSessionTray", () => {
  beforeEach(() => {
    resetSession();
    owned.current = undefined;
  });
  afterEach(resetSession);

  it("leaves the viewer's own cards out for a store", () => {
    owned.current = { totals: {}, total: 0, allTotals: { "p-en": 2 }, allTotal: 2 };
    useScanSessionStore.getState().add(german);
    renderTray({ forStore: true, onAddDirect: vi.fn() });

    expect(screen.queryByText("2 owned")).toBeNull();
    expect(screen.getByText(/until you add them to your list/u)).toBeInTheDocument();
  });

  it("does not call a card new when another printing of it is owned", () => {
    owned.current = { totals: {}, total: 0, allTotals: { "p-en": 2 }, allTotal: 2 };
    useScanSessionStore.getState().add(german);
    renderTray();

    expect(screen.queryByText("New")).toBeNull();
    expect(screen.getByText("2 owned")).toBeInTheDocument();
  });

  it("calls a card new when no printing of it is owned", () => {
    owned.current = { totals: {}, total: 0, allTotals: {}, allTotal: 0 };
    useScanSessionStore.getState().add(german);
    renderTray();

    expect(screen.getByText("New")).toBeInTheDocument();
  });

  it("shows row prices in the compact form and the total in full", () => {
    useScanSessionStore.getState().add(german);
    renderTray({
      prices: { "p-de": { cardtrader: 1250, cardmarket: 1250, tcgplayer: 1250, cardnexus: 1250 } },
    });

    expect(screen.getByText(/^[$€]13$/u)).toBeInTheDocument();
    expect(screen.getAllByText(/12\.50/u).length).toBeGreaterThan(0);
  });

  it("names the language of the printing a row was swapped to", () => {
    useScanSessionStore.getState().add(english);
    useScanSessionStore.getState().move(english.printingId, german);
    renderTray();

    const button = screen.getByRole("button", { name: /change the printing/iu });
    expect(button).toHaveTextContent("DE");
    expect(button).not.toHaveTextContent("Standard");
  });

  it("keeps the add button above the older rows while the drawer peeks", () => {
    useScanSessionStore.getState().add(english);
    useScanSessionStore.getState().add(german);
    renderTray({ compact: true });

    expect(addButtonFollowsLastRow()).toBe(false);
  });

  it("moves the add button below every row once the drawer is expanded", () => {
    useScanSessionStore.getState().add(english);
    useScanSessionStore.getState().add(german);
    renderTray({ compact: true, expanded: true });

    expect(addButtonFollowsLastRow()).toBe(true);
  });

  it("asks a signed-out visitor to sign in when they add the scanned cards", () => {
    const onAddDirect = vi.fn();
    useScanSessionStore.getState().add(english);
    renderTray({ onAddDirect });

    fireEvent.click(screen.getByRole("button", { name: /add 1 card to a collection/iu }));

    expect(onAddDirect).toHaveBeenCalledOnce();
    expect(screen.queryByRole("button", { name: /pick another collection/iu })).toBeNull();
  });

  it("keeps the add button disabled without a destination for a signed-in user", () => {
    useScanSessionStore.getState().add(english);
    renderTray();

    expect(screen.getByRole("button", { name: /add 1 card to a collection/iu })).toBeDisabled();
  });
});
