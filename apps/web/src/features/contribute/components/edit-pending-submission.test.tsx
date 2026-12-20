import type { PendingCardSubmissionResponse } from "@openrift/shared/contracts/card-submissions";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { EditPendingSubmission } from "@/features/contribute/components/edit-pending-submission";
import type { PhotoDraft } from "@/features/contribute/lib/submission-image-edit";

vi.mock("@/features/contribute/components/photo-field", () => ({
  PhotoField: ({ onChange }: { onChange: (draft: PhotoDraft) => void }) => (
    <button
      type="button"
      onClick={() =>
        onChange({
          upload: null,
          corners: null,
          rotation: 0,
          link: "https://example.test/replacement.jpg",
        })
      }
    >
      Choose a replacement
    </button>
  ),
}));

const id = "0198f000-0000-7000-8000-00000000000a";
const sideId = "0198f000-0000-7000-8000-00000000000b";
const data: PendingCardSubmissionResponse = {
  revision: 1,
  editable: true,
  card: {
    name: "Test card",
    types: ["unit"],
    superTypes: [],
    domains: [],
    energy: 1,
    power: null,
    might: null,
    mightBonus: null,
    tags: [],
  },
  printings: [
    {
      id: sideId,
      shortCode: "DEMO-001",
      publicCode: "DEMO-001/100",
      setId: null,
      setName: null,
      rarity: null,
      finish: null,
      size: null,
      language: "EN",
      artVariant: null,
      printedName: null,
      printedYear: null,
      artist: null,
      isSigned: null,
      isOvernumbered: null,
      printedRulesText: null,
      printedEffectText: null,
      flavorText: null,
      markerSlugs: [],
      distributionChannelSlugs: [],
      photo: "upload",
      linkedFace: false,
      otherSide: null,
    },
  ],
};

function renderEditor() {
  const onSave = vi.fn();
  render(
    <EditPendingSubmission
      id={id}
      note={null}
      data={data}
      busy={false}
      onCancel={vi.fn()}
      onSave={onSave}
    />,
  );
  return { onSave, user: userEvent.setup() };
}

describe("editing a pending submission photo", () => {
  it("keeps the existing photo when editing another field", async () => {
    const { user, onSave } = renderEditor();
    await user.clear(screen.getByRole("spinbutton", { name: "Energy" }));
    await user.type(screen.getByRole("spinbutton", { name: "Energy" }), "2");
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(onSave).toHaveBeenCalledWith({
      id,
      revision: 1,
      note: null,
      card: { energy: 2 },
      sides: [],
    });
  });

  it("keeps the existing photo when the photo section is opened without a replacement", async () => {
    const { user, onSave } = renderEditor();
    await user.click(screen.getByText("Change photo"));
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(onSave).toHaveBeenCalledWith({ id, revision: 1, note: null, card: {}, sides: [] });
  });

  it("saves a selected replacement even after the photo section is closed", async () => {
    const { user, onSave } = renderEditor();
    await user.click(screen.getByText("Change photo"));
    await user.click(screen.getByRole("button", { name: "Choose a replacement" }));
    await user.click(screen.getByText("Change photo"));
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(onSave).toHaveBeenCalledWith({
      id,
      revision: 1,
      note: null,
      card: {},
      sides: [
        expect.objectContaining({
          id: sideId,
          photo: { url: "https://example.test/replacement.jpg" },
        }),
      ],
    });
  });
});
