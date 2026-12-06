import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useContributeWizard } from "@/features/contribute/hooks/use-contribute-wizard";
import type { ContributeFormState } from "@/features/contribute/lib/contribute-json";
import { emptyFormState, emptyPrinting } from "@/features/contribute/lib/contribute-json";
import type { WizardStep } from "@/features/contribute/lib/contribute-wizard-steps";

const submit = { mutate: vi.fn(), reset: vi.fn(), isSuccess: false };

vi.mock("@/features/contribute/hooks/use-card-submission", () => ({
  useSubmitCard: () => submit,
}));

const GOLD: ContributeFormState = {
  ...emptyFormState(),
  slug: "gold",
  card: { ...emptyFormState().card, name: "Gold" },
  printings: [{ ...emptyPrinting(), setId: "RAD", language: "EN", publicCode: "RAD-T05-EN" }],
};

const BUFF = {
  kind: "existing",
  faceId: "face-buff",
  cardName: "Buff",
  publicCode: "RAD-T03-EN",
  hasImage: true,
} as const;

function renderWizard() {
  const onStep = vi.fn();
  const view = renderHook(
    ({ step }: { step: WizardStep | undefined }) =>
      useContributeWizard({ mode: "new-version", initial: GOLD, step, onStep }),
    { initialProps: { step: undefined as WizardStep | undefined } },
  );
  return { ...view, onStep };
}

beforeEach(() => {
  submit.mutate.mockClear();
});

describe("useContributeWizard", () => {
  it("opens on the own step when a link names one whose answers are missing", () => {
    const { result, rerender } = renderWizard();
    rerender({ step: "send" });
    expect(result.current.step).toBe("compare");
  });

  it("forgets how far it got once the compare answer changes the path", () => {
    const { result, rerender, onStep } = renderWizard();
    act(() => result.current.startFrom(GOLD, "face-gold", true));
    expect(onStep).toHaveBeenLastCalledWith("different");
    rerender({ step: "different" });
    act(() => result.current.goTo("photos"));
    rerender({ step: "photos" });
    expect(result.current.step).toBe("photos");

    act(() => result.current.startFrom(GOLD, "face-gold", false));
    rerender({ step: "send" });
    expect(result.current.step).toBe("compare");
  });

  it("drops a listed paired side once the own side's language changes", () => {
    const { result } = renderWizard();
    act(() => result.current.startFrom(GOLD, "face-gold", true));
    act(() => result.current.choosePairedSide(BUFF));
    expect(result.current.pairedSide).toMatchObject({ kind: "existing", faceId: "face-buff" });

    act(() => result.current.own.setPrintingField(0, "language", "FR"));
    expect(result.current.pairedSide).toBeNull();
  });

  it("keeps the typed differences when the same version and answer are picked again", () => {
    const { result } = renderWizard();
    act(() => result.current.startFrom(GOLD, "face-gold", true));
    act(() => result.current.own.setPrintingField(0, "finish", "foil"));
    act(() => result.current.startFrom(GOLD, "face-gold", true));
    expect(result.current.own.form.printings[0]?.finish).toBe("foil");
  });

  it("keeps a described paired side across a detour through a listed one", () => {
    const { result } = renderWizard();
    act(() => result.current.startFrom(GOLD, "face-gold", false));
    act(() => result.current.choosePairedSide({ kind: "new" }));
    act(() => result.current.paired.setCardField("name", "Glory"));
    act(() => result.current.choosePairedSide(BUFF));
    act(() => result.current.choosePairedSide({ kind: "new" }));
    expect(result.current.paired.form.card.name).toBe("Glory");
  });

  it("clears the paired side's photo when another listed side is picked", () => {
    const { result } = renderWizard();
    act(() => result.current.startFrom(GOLD, "face-gold", false));
    act(() => result.current.choosePairedSide(BUFF));
    act(() =>
      result.current.setPhotos((current) => ({
        ...current,
        paired: { ...current.paired, link: "https://example.com/buff.jpg" },
      })),
    );
    act(() => result.current.choosePairedSide({ ...BUFF, faceId: "face-glory" }));
    expect(result.current.photos.paired.link).toBe("");
  });

  it("goes back to the own side instead of sending one that no longer validates", () => {
    const { result, onStep } = renderWizard();
    act(() => result.current.startFrom(GOLD, "face-gold", true));
    act(() => result.current.own.setPrintingField(0, "publicCode", null));
    act(() => result.current.send());
    expect(submit.mutate).not.toHaveBeenCalled();
    expect(onStep).toHaveBeenLastCalledWith("different");
  });

  it("sends the listed paired side with the own side", () => {
    const { result } = renderWizard();
    act(() => result.current.startFrom(GOLD, "face-gold", false));
    act(() => result.current.choosePairedSide(BUFF));
    act(() => result.current.send());
    expect(submit.mutate).toHaveBeenCalledWith(
      expect.objectContaining({
        card: { name: "Gold" },
        printings: [{ sides: [{ face_id: "face-gold" }, { face_id: "face-buff" }] }],
      }),
    );
  });
});
