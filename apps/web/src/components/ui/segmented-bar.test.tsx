import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import { SegmentedBar } from "./segmented-bar";

describe("SegmentedBar", () => {
  it("renders nothing when every value is zero", () => {
    const { container } = render(
      <SegmentedBar
        segments={[
          { key: "fury", value: 0, color: "red" },
          { key: "calm", value: 0, color: "green" },
        ]}
      />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("renders nothing for an empty segment list", () => {
    const { container } = render(<SegmentedBar segments={[]} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("drops zero and negative segments and sizes the rest by value", () => {
    render(
      <SegmentedBar
        segments={[
          { key: "fury", value: 3, label: "Fury: 3" },
          { key: "calm", value: 0, label: "Calm: 0" },
          { key: "mind", value: -1, label: "Mind: -1" },
          { key: "body", value: 1, label: "Body: 1" },
        ]}
      />,
    );
    expect(screen.queryByTitle("Calm: 0")).toBeNull();
    expect(screen.queryByTitle("Mind: -1")).toBeNull();
    expect(screen.getByTitle("Fury: 3").style.flexGrow).toBe("3");
    expect(screen.getByTitle("Body: 1").style.flexGrow).toBe("1");
  });

  it("names each labelled segment as an image and shows its tooltip on hover", async () => {
    const user = userEvent.setup();
    render(
      <SegmentedBar
        tooltips
        segments={[
          { key: "fury", value: 3, label: "Fury: 3" },
          { key: "calm", value: 1, label: "Calm: 1" },
        ]}
      />,
    );
    const fury = screen.getByRole("img", { name: "Fury: 3" });
    expect(screen.getByRole("img", { name: "Calm: 1" })).toBeTruthy();
    expect(fury).not.toHaveAttribute("tabindex");

    await user.hover(fury);
    expect(await screen.findByText("Fury: 3")).toBeTruthy();
  });

  it("renders content inside a segment", () => {
    render(
      <SegmentedBar
        segments={[
          { key: "common", value: 9, children: "Common 9" },
          { key: "rare", value: 1, children: "1" },
        ]}
      />,
    );
    expect(screen.getByText("Common 9")).toBeTruthy();
  });
});
