import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/features/admin/components/printing-image-box", () => ({
  PrintingImageBox: ({ url, alt }: { url: string | null; alt: string }) => (
    <span data-url={url ?? ""}>{alt}</span>
  ),
}));

const { CompareImage } = await import("./image-compare");

describe("CompareImage", () => {
  it("switches between the two images on click in flip mode", async () => {
    const user = userEvent.setup();
    render(
      <CompareImage
        url="https://img.test/existing.png"
        otherUrl="https://img.test/source.png"
        label="Existing"
        otherLabel="playloltcg"
        mode="flip"
        landscape={false}
      />,
    );

    expect(screen.getByText("Existing · click to flip")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Flip between Existing and playloltcg" }));
    expect(screen.getByText("playloltcg · click to flip")).toBeInTheDocument();
  });
});
