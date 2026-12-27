// @vitest-environment jsdom
import type { StoreOpeningHours } from "@openrift/shared/contracts/stores";
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";

import { EMPTY_WEEK } from "@/features/stores/lib/store-hours";

import { StoreHoursEditor } from "./store-hours-editor";

function renderEditor() {
  const onChange = vi.fn();
  function Harness() {
    const [week, setWeek] = useState<StoreOpeningHours>(EMPTY_WEEK);
    return (
      <StoreHoursEditor
        week={week}
        onChange={(next) => {
          onChange(next);
          setWeek(next);
        }}
      />
    );
  }
  render(<Harness />);
  return { week: () => onChange.mock.lastCall?.[0] as StoreOpeningHours };
}

describe("StoreHoursEditor", () => {
  it("opens a day, changes its times and copies them to the next day", async () => {
    const { week } = renderEditor();
    await userEvent.click(screen.getByRole("switch", { name: "Monday" }));
    fireEvent.change(screen.getByLabelText("Monday, opens at"), { target: { value: "11:00" } });
    await userEvent.click(screen.getByRole("button", { name: "Same as Monday" }));
    expect(week().slice(0, 3)).toEqual([
      [{ from: "11:00", to: "18:00" }],
      [{ from: "11:00", to: "18:00" }],
      [],
    ]);
  });

  it("adds and removes a second time slot, and closes the day again", async () => {
    const { week } = renderEditor();
    await userEvent.click(screen.getByRole("switch", { name: "Friday" }));
    await userEvent.click(screen.getByRole("button", { name: "Friday, add more hours" }));
    expect(week()[4]).toHaveLength(2);
    await userEvent.click(screen.getByRole("button", { name: "Friday, remove these hours" }));
    expect(week()[4]).toHaveLength(1);
    await userEvent.click(screen.getByRole("switch", { name: "Friday" }));
    expect(week()[4]).toEqual([]);
  });
});
