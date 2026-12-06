import { render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { PrintingCode } from "./printing-code";

describe("PrintingCode", () => {
  it("renders both codes of a card on both faces without a key warning", () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const { container } = render(
      <PrintingCode
        printing={{
          shortCode: "UNL-T05",
          side: 1,
          cardId: "buff",
          pairedSide: { shortCode: "UNL-T06", cardId: "buff" },
        }}
      />,
    );

    expect(container.textContent).toBe("UNL-T05 // UNL-T06");
    expect(error).not.toHaveBeenCalled();
    error.mockRestore();
  });
});
