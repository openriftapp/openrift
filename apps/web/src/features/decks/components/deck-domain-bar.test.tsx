import { render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/hooks/use-enums", () => ({
  useEnumOrders: () => ({
    orders: { domains: ["fury", "calm", "mind"] },
    labels: { domains: { fury: "Fury", calm: "Calm", mind: "Mind" } },
  }),
}));
vi.mock("@/hooks/use-domain-colors", () => ({
  useDomainColors: () => ({ fury: "#f00", calm: "#00f", mind: "#0f0" }),
}));

import { DeckDomainBar } from "./deck-domain-bar";

const DISTRIBUTION = [
  { domain: "calm", count: 10 },
  { domain: "fury", count: 30 },
];

function segmentsOf(container: HTMLElement) {
  return [...container.querySelectorAll("span")].filter((el) => el.style.backgroundColor !== "");
}

describe("DeckDomainBar", () => {
  it("renders nothing without cards", () => {
    const { container } = render(<DeckDomainBar distribution={[]} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("orders segments by domain order and sizes them by share", () => {
    const { getAllByRole } = render(<DeckDomainBar distribution={DISTRIBUTION} />);
    const segments = getAllByRole("img");
    expect(segments.map((el) => el.getAttribute("aria-label"))).toEqual(["Fury: 30", "Calm: 10"]);
    expect(segments.map((el) => el.style.flexGrow)).toEqual(["30", "10"]);
  });

  it("skips domains with no copies", () => {
    const { container } = render(
      <DeckDomainBar distribution={[...DISTRIBUTION, { domain: "mind", count: 0 }]} />,
    );
    expect(segmentsOf(container)).toHaveLength(2);
  });

  it("drops tooltip triggers when not interactive, so they don't nest inside the sidebar's own button header", () => {
    const { container, queryAllByRole } = render(
      <DeckDomainBar distribution={DISTRIBUTION} interactive={false} />,
    );
    expect(queryAllByRole("button")).toHaveLength(0);
    expect(queryAllByRole("img")).toHaveLength(0);
    expect(container.querySelectorAll("[title]")).toHaveLength(0);
    expect(segmentsOf(container).map((el) => el.style.flexGrow)).toEqual(["30", "10"]);
  });
});
