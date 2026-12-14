import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { stubCopy } from "@/test/factories";

const mutation = {
  mutateAsync: vi.fn(),
  reset: vi.fn(),
  isPending: false,
  isError: false,
  error: null as Error | null,
};
const copies = new Map(
  [
    stubCopy({ id: "a", grader: "psa", grade: 9 }),
    stubCopy({ id: "b", condition: "played" }),
    stubCopy({ id: "c" }),
  ].map((copy) => [copy.id, copy]),
);

vi.mock("@/features/collections/hooks/use-copies", () => ({
  useUpdateCopies: () => mutation,
}));

vi.mock("@/features/collections/hooks/use-copies-collection", () => ({
  useCopiesCollection: () => ({ get: (id: string) => copies.get(id) }),
}));

vi.mock("@/hooks/use-enums", () => ({
  useConditionList: () => [
    { slug: "near-mint", label: "Near Mint" },
    { slug: "played", label: "Played" },
  ],
}));

const { BulkCopyDetailsDialog } = await import("./bulk-copy-details-dialog");

describe("BulkCopyDetailsDialog", () => {
  beforeEach(() => {
    mutation.mutateAsync.mockReset().mockResolvedValue(undefined);
    mutation.reset.mockClear();
    mutation.isPending = false;
    mutation.isError = false;
    mutation.error = null;
  });

  it("keeps Save disabled until a field changes", () => {
    render(<BulkCopyDetailsDialog open copyIds={["a", "b"]} onOpenChange={vi.fn()} />);

    expect(screen.getByRole("heading", { name: "Edit 2 copies" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
  });

  it("sends only the changed fields and closes after saving", async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    render(<BulkCopyDetailsDialog open copyIds={["b", "c"]} onOpenChange={onOpenChange} />);

    await user.click(screen.getByRole("combobox", { name: /Altered/u }));
    await user.click(await screen.findByRole("option", { name: "Altered" }));
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(mutation.mutateAsync).toHaveBeenCalledExactlyOnceWith({
      copyIds: ["b", "c"],
      patch: { isAltered: true },
    });
    expect(onOpenChange).toHaveBeenCalledExactlyOnceWith(false);
  });

  it("stays open when the save fails", async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    mutation.mutateAsync.mockRejectedValue(new Error("boom"));
    render(<BulkCopyDetailsDialog open copyIds={["b"]} onOpenChange={onOpenChange} />);

    await user.click(screen.getByRole("combobox", { name: /Altered/u }));
    await user.click(await screen.findByRole("option", { name: "Not altered" }));
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it("shows the save error inline", () => {
    mutation.isError = true;
    mutation.error = new Error("Copy not found");
    render(<BulkCopyDetailsDialog open copyIds={["b"]} onOpenChange={vi.fn()} />);

    expect(screen.getByText("Copy not found")).toBeInTheDocument();
  });

  it("cannot be closed while saving", async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    mutation.isPending = true;
    render(<BulkCopyDetailsDialog open copyIds={["b"]} onOpenChange={onOpenChange} />);

    await user.keyboard("{Escape}");

    expect(onOpenChange).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Cancel" })).toBeDisabled();
  });

  it("warns that a condition drops the grade of graded copies", async () => {
    const user = userEvent.setup();
    render(<BulkCopyDetailsDialog open copyIds={["a", "b"]} onOpenChange={vi.fn()} />);

    expect(screen.queryByText("1 graded copy loses its grade.")).not.toBeInTheDocument();
    await user.click(screen.getByRole("combobox", { name: "Condition" }));
    await user.click(await screen.findByRole("option", { name: "Near Mint" }));

    expect(screen.getByText("1 graded copy loses its grade.")).toBeInTheDocument();
  });
});
