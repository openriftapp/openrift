import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { create, navigate, createLocalDeck, userId } = vi.hoisted(() => ({
  create: vi.fn<(body: { name: string; format: string }) => Promise<{ id: string }>>(),
  navigate: vi.fn(),
  createLocalDeck: vi.fn(() => "local-1"),
  userId: { current: "user-1" as string | undefined },
}));

vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => navigate,
  Link: ({ children }: { children: ReactNode }) => <a href="/help">{children}</a>,
}));
vi.mock("@/hooks/use-session", () => ({ useUserId: () => userId.current }));
vi.mock("./local-save-hint", () => ({ LocalDeckSaveNote: () => null }));
vi.mock("@/hooks/use-enums", () => ({
  useDeckFormatList: () => ({ formats: [{ slug: "constructed", label: "Constructed" }] }),
}));
vi.mock("@/features/decks/lib/local-decks-collection", () => ({ createLocalDeck }));
vi.mock("@/features/decks/hooks/use-decks", async () => {
  const { useMutation } = await import("@tanstack/react-query");
  return {
    useCreateDeck: (meta?: Record<string, unknown>) => useMutation({ mutationFn: create, meta }),
  };
});

const { DeckCreateDialog } = await import("./deck-create-dialog");

function Harness() {
  const [open, setOpen] = useState(true);
  return <DeckCreateDialog open={open} onOpenChange={setOpen} />;
}

async function createNamed(name: string) {
  const user = userEvent.setup();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <Harness />
    </QueryClientProvider>,
  );
  const input = screen.getByLabelText("Name");
  await user.clear(input);
  await user.type(input, name);
  await user.click(screen.getByRole("button", { name: "Create" }));
  return input;
}

describe("DeckCreateDialog", () => {
  beforeEach(() => {
    create.mockReset();
    navigate.mockReset();
    createLocalDeck.mockClear();
    userId.current = "user-1";
  });

  it("opens the new deck and closes once it is created", async () => {
    create.mockResolvedValue({ id: "deck-9" });
    await createNamed("Jinx Aggro");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(create.mock.calls[0]?.[0]).toEqual({ name: "Jinx Aggro", format: "constructed" });
    expect(navigate).toHaveBeenCalledWith({ to: "/decks/$deckId", params: { deckId: "deck-9" } });
  });

  it("stays open with the typed name and an inline error when the create fails", async () => {
    create.mockRejectedValue(new TypeError("Failed to fetch"));
    const input = await createNamed("Jinx Aggro");
    expect(
      await screen.findByText("Can't reach the server. Check your connection."),
    ).toBeInTheDocument();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(input).toHaveValue("Jinx Aggro");
    expect(navigate).not.toHaveBeenCalled();
  });

  it("offers Cancel to close the dialog", async () => {
    const user = userEvent.setup();
    render(
      <QueryClientProvider client={new QueryClient()}>
        <Harness />
      </QueryClientProvider>,
    );
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("creates a local deck without a request when signed out", async () => {
    userId.current = undefined;
    await createNamed("Poro Party");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(createLocalDeck).toHaveBeenCalledWith("constructed", "Poro Party");
    expect(create).not.toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledWith({ to: "/decks/$deckId", params: { deckId: "local-1" } });
  });
});
