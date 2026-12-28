import { makePrinting } from "@openrift/shared/test-factories";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { fetchPrices } = vi.hoisted(() => ({ fetchPrices: vi.fn() }));

vi.mock("@tanstack/react-router", () => ({
  getRouteApi: () => ({ useParams: () => ({ setSlug: "OGN" }) }),
  useNavigate: () => vi.fn(),
  useRouter: () => ({ buildLocation: () => ({ href: "/cards/x" }) }),
  Link: ({ children }: { children?: React.ReactNode }) => <a href="/x">{children}</a>,
}));
vi.mock("@/features/cards/lib/public-sets-queries", () => ({
  publicSetDetailQueryOptions: () => ({
    queryKey: ["set"],
    queryFn: () => null,
    staleTime: Infinity,
  }),
}));
vi.mock("@/features/cards/lib/prices-queries", () => ({
  pricesQueryOptions: { queryKey: ["prices"], queryFn: fetchPrices },
}));
vi.mock("@/features/cards/hooks/use-card-thumbnail-display", () => ({
  useCardThumbnailDisplayWith: (prices: unknown) => ({ prices }),
}));
vi.mock("@/features/cards/components/card-thumbnail", () => ({
  CardThumbnail: ({
    display,
  }: {
    display: { prices: { get: (id: string, marketplace: string) => number | undefined } };
  }) => <p>price {display.prices.get("p", "tcgplayer") ?? "none"}</p>,
}));
vi.mock("@/hooks/use-effective-language-order", () => ({
  useEffectiveLanguageOrder: () => ["EN"],
}));
vi.mock("@/hooks/use-enums", () => ({ useLanguageLabels: () => ({}) }));

import { SetDetailPage } from "./set-detail-page";

function page() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData(["set"], {
    set: { slug: "OGN", name: "Origins", setType: "main", releases: {} },
    printings: [makePrinting()],
    cards: {},
  });
  return (
    <QueryClientProvider client={client}>
      <SetDetailPage />
    </QueryClientProvider>
  );
}

describe("SetDetailPage", () => {
  beforeEach(() => {
    fetchPrices.mockReset();
    fetchPrices.mockResolvedValue({ get: () => 12, has: () => true });
  });

  it("renders the cards on the server without reading prices", () => {
    expect(renderToString(page())).toContain("none");
    expect(fetchPrices).not.toHaveBeenCalled();
  });

  it("fills in prices once hydrated", async () => {
    render(page());
    expect(await screen.findByText("price 12")).toBeInTheDocument();
  });
});
