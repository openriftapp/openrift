import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { InlineFacts } from "./inline-facts";

describe("InlineFacts", () => {
  it("separates the facts with a dot between each pair", () => {
    const { container } = render(
      <InlineFacts
        items={[
          { key: "a", node: "12 cards" },
          { key: "b", node: "$4.20" },
          { key: "c", node: "3 new" },
        ]}
      />,
    );
    expect(container.firstElementChild?.tagName).toBe("P");
    expect(container).toHaveTextContent("12 cards·$4.20·3 new");
  });

  it("renders nothing without facts", () => {
    const { container } = render(<InlineFacts items={[]} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("hides the dots from assistive tech", () => {
    render(
      <InlineFacts
        as="span"
        items={[
          { key: "a", node: "Summoner Skirmish" },
          { key: "b", node: "8 players" },
        ]}
      />,
    );
    expect(screen.getByText("·")).toHaveAttribute("aria-hidden");
  });
});
