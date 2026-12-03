import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useEffect } from "react";
import { describe, expect, it, vi } from "vitest";

import { Disclosure } from "./disclosure";

describe("Disclosure", () => {
  it("toggles through an ExpandToggle and reports the open state", async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    render(
      <Disclosure title="Source drift" onOpenChange={onOpenChange}>
        Drift rows
      </Disclosure>,
    );
    const trigger = screen.getByRole("button", { name: "Source drift" });
    expect(trigger.querySelector("svg.lucide-chevron-right")).not.toBeNull();
    expect(trigger.getAttribute("aria-expanded")).toBe("false");

    await user.click(trigger);
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByText("Drift rows")).toBeTruthy();
    expect(onOpenChange).toHaveBeenCalledWith(true);
  });

  it("follows a controlled open prop", () => {
    const { rerender } = render(
      <Disclosure title="Card details" variant="plain" open={false}>
        Domains
      </Disclosure>,
    );
    const trigger = screen.getByRole("button", { name: "Card details" });
    expect(trigger.getAttribute("aria-expanded")).toBe("false");

    rerender(
      <Disclosure title="Card details" variant="plain" open>
        Domains
      </Disclosure>,
    );
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
  });

  it("starts open with defaultOpen", () => {
    render(
      <Disclosure title="More" variant="plain" defaultOpen>
        Older entries
      </Disclosure>,
    );
    expect(screen.getByRole("button", { name: "More" }).getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByText("Older entries")).toBeTruthy();
  });

  it("renders the heading variant's trigger inside a section heading with its count", async () => {
    const user = userEvent.setup();
    render(
      <Disclosure variant="heading" title="Traded before" count={4}>
        Past partners
      </Disclosure>,
    );
    const heading = screen.getByRole("heading", { level: 3 });
    const trigger = screen.getByRole("button", { name: "Traded before 4" });
    expect(heading.contains(trigger)).toBe(true);
    expect(trigger.getAttribute("aria-expanded")).toBe("false");

    await user.click(trigger);
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByText("Past partners")).toBeTruthy();
  });

  it("shows a count after the plain variant's title", () => {
    render(
      <Disclosure variant="plain" title="Exact matches" count={12}>
        Matched rows
      </Disclosure>,
    );
    expect(screen.getByRole("button", { name: "Exact matches 12" })).toBeTruthy();
  });

  it.each(["boxed", "plain", "heading"] as const)(
    "mounts the %s variant's content only while open",
    async (variant) => {
      const user = userEvent.setup();
      const mounted = vi.fn();
      const unmounted = vi.fn();
      function Probe() {
        useEffect(() => {
          mounted();
          return unmounted;
        }, []);
        return <span>Daily prices</span>;
      }
      render(
        <Disclosure variant={variant} title="Price history">
          <Probe />
        </Disclosure>,
      );
      const trigger = screen.getByRole("button", { name: "Price history" });
      expect(mounted).not.toHaveBeenCalled();

      await user.click(trigger);
      expect(mounted).toHaveBeenCalledTimes(1);

      await user.click(trigger);
      await waitFor(() => expect(unmounted).toHaveBeenCalledTimes(1));
      expect(screen.queryByText("Daily prices")).toBeNull();
    },
  );
});
