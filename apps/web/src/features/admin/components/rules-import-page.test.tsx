import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const deleteVersion = vi.hoisted(() => vi.fn(async () => {}));

function idle() {
  return { mutateAsync: vi.fn(), isPending: false, isError: false };
}

vi.mock("@/features/admin/components/admin-page-top-bar", () => ({
  AdminPageTopBar: () => null,
}));

vi.mock("@/features/rules/hooks/use-rules", () => ({
  useAdminRuleVersions: () => ({
    data: {
      versions: [
        {
          kind: "core",
          language: "en",
          version: "2026-01-01",
          comments: null,
          label: null,
          documentVersion: null,
        },
      ],
    },
  }),
  useImportRules: idle,
  useUpdateRuleVersion: idle,
  useDeleteRuleVersion: () => ({ mutateAsync: deleteVersion, isPending: false }),
}));

const { RulesImportPage } = await import("./rules-import-page");

describe("RulesImportPage version delete", () => {
  it("asks for confirmation before deleting a version", async () => {
    render(<RulesImportPage />);

    fireEvent.click(screen.getByRole("button", { name: "Delete" }));

    expect(deleteVersion).not.toHaveBeenCalled();
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveTextContent("v2026-01-01");

    fireEvent.click(within(dialog).getByRole("button", { name: "Delete" }));

    await waitFor(() =>
      expect(deleteVersion).toHaveBeenCalledWith({
        kind: "core",
        language: "en",
        version: "2026-01-01",
      }),
    );
  });
});
