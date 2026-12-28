// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { AdminStoreFactsForm, parsePosition } from "./admin-store-facts-form";

describe("parsePosition", () => {
  it("reads coordinates as map sites copy them", () => {
    expect(parsePosition("52.37589, 9.73201")).toEqual({ latitude: 52.37589, longitude: 9.73201 });
    expect(parsePosition("-33.9,151.2")).toEqual({ latitude: -33.9, longitude: 151.2 });
    expect(parsePosition("  ")).toBeNull();
  });

  it("refuses anything else", () => {
    for (const text of ["Hannover", "52.3", "91, 9", "52,3 9,7"]) {
      expect(parsePosition(text)).toBeUndefined();
    }
  });
});

describe("AdminStoreFactsForm", () => {
  it("submits blank fields as none and the country in capitals", async () => {
    const onSubmit = vi.fn();
    render(
      <AdminStoreFactsForm submitLabel="Add" isPending={false} error={null} onSubmit={onSubmit} />,
    );
    expect(screen.getByRole("button", { name: "Add" })).toBeDisabled();
    await userEvent.type(screen.getByLabelText("Name"), "Lantern Lane");
    await userEvent.type(screen.getByLabelText("Country code"), "de");
    await userEvent.click(screen.getByRole("button", { name: "Add" }));
    expect(onSubmit).toHaveBeenCalledWith({
      name: "Lantern Lane",
      address: null,
      city: null,
      country: "DE",
      website: null,
      position: null,
    });
  });
});
