import { render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { StoreDemandNotes } from "./store-demand-note";

const group = (from: string | null) => ({
  id: from ?? "none",
  name: "Zaun",
  storeDemand: from === null ? null : { storeName: "Hexgate", from },
});

describe("StoreDemandNotes", () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: new Date("2027-01-08T12:00:00Z"), toFake: ["Date"] });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("says what the store sees, with the day while that is still ahead", () => {
    const { rerender } = render(<StoreDemandNotes groups={[group("2027-01-09")]} />);
    expect(screen.getByText(/Hexgate runs Zaun\. From 2027-01-09, it sees/u)).toBeInTheDocument();
    rerender(<StoreDemandNotes groups={[group("2027-01-08")]} />);
    expect(screen.getByText(/Hexgate runs Zaun\. It sees/u)).toBeInTheDocument();
  });

  it("stays away from groups that no store runs", () => {
    const { container } = render(<StoreDemandNotes groups={[group(null)]} />);
    expect(container).toBeEmptyDOMElement();
  });
});
