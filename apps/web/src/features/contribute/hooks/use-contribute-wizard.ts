import { useState } from "react";

import { useContributeForm } from "@/features/contribute/hooks/use-contribute-form";
import type {
  ContributeFormPrinting,
  ContributeFormState,
} from "@/features/contribute/lib/contribute-json";
import { emptyFormState } from "@/features/contribute/lib/contribute-json";
import type { PairedSideAnswer, WizardMode } from "@/features/contribute/lib/contribute-wizard";
import {
  buildWizardPayload,
  newPairedSideForm,
  wizardSteps,
} from "@/features/contribute/lib/contribute-wizard";
import type { WizardStep } from "@/features/contribute/lib/contribute-wizard-steps";
import type { PhotoDraft } from "@/features/contribute/lib/submission-image-edit";
import { EMPTY_PHOTO_DRAFT, photoFromDraft } from "@/features/contribute/lib/submission-image-edit";

/** A described side lives in its own form; a listed one remembers the set and language it was listed for. */
type PairedSideChoice =
  | { kind: "none" }
  | (Extract<PairedSideAnswer, { kind: "existing" }> & {
      setId: string | null;
      language: string | null;
    })
  | { kind: "new" };

type ListedSide = Omit<Extract<PairedSideChoice, { kind: "existing" }>, "setId" | "language">;

interface UseContributeWizardOptions {
  mode: WizardMode;
  initial: ContributeFormState;
  lockedSlug?: string;
  step: WizardStep | undefined;
  onStep: (step: WizardStep, options?: { replace: boolean }) => void;
}

export function useContributeWizard({
  mode,
  initial,
  lockedSlug,
  step: requestedStep,
  onStep,
}: UseContributeWizardOptions) {
  const own = useContributeForm({ initial, lockedSlug });
  const paired = useContributeForm({ initial: emptyFormState() });
  const [differs, setDiffers] = useState(false);
  const [matchedFaceId, setMatchedFaceId] = useState<string | null>(null);
  const [base, setBase] = useState<ContributeFormPrinting | null>(null);
  const [start, setStart] = useState<{ faceId: string; isDifferent: boolean } | null>(null);
  const [pairedPrefilled, setPairedPrefilled] = useState(false);
  const [chosenPairedSide, setChosenPairedSide] = useState<PairedSideChoice | null>(null);
  const [photos, setPhotos] = useState<{ own: PhotoDraft; paired: PhotoDraft }>({
    own: EMPTY_PHOTO_DRAFT,
    paired: EMPTY_PHOTO_DRAFT,
  });
  const [note, setNote] = useState("");
  const [reached, setReached] = useState(0);

  const ownSide = own.form.printings[0];
  // A listed side shares the own side's set and language, so changing either forgets it.
  const pairedSide =
    chosenPairedSide?.kind === "existing" &&
    (chosenPairedSide.setId !== (ownSide?.setId ?? null) ||
      chosenPairedSide.language !== (ownSide?.language ?? null))
      ? null
      : chosenPairedSide;

  const steps = wizardSteps(mode, differs);
  const requestedIndex = requestedStep === undefined ? -1 : steps.indexOf(requestedStep);
  // A reload or a hand-typed link can name a step whose earlier answers are gone.
  const index = requestedIndex >= 0 && requestedIndex <= reached ? requestedIndex : 0;
  const step = steps[index] ?? steps[0];

  function goTo(next: WizardStep, nextSteps: readonly WizardStep[] = steps) {
    const nextIndex = nextSteps.indexOf(next);
    if (nextIndex > reached) {
      setReached(nextIndex);
    }
    onStep(next);
  }

  function goNext(nextSteps: readonly WizardStep[] = steps) {
    const after = nextSteps[nextSteps.indexOf(step) + 1];
    if (after !== undefined) {
      goTo(after, nextSteps);
    }
  }

  function goBack() {
    const before = steps[index - 1];
    if (before !== undefined) {
      onStep(before, { replace: true });
    }
  }

  function startFrom(side: ContributeFormState, faceId: string, isDifferent: boolean) {
    const nextSteps = wizardSteps(mode, isDifferent);
    if (start?.faceId === faceId && start.isDifferent === isDifferent) {
      onStep(nextSteps[1] ?? nextSteps[0]);
      return;
    }
    setStart({ faceId, isDifferent });
    own.prefillFromExisting(side);
    setBase(side.printings[0] ?? null);
    setMatchedFaceId(isDifferent ? null : faceId);
    setDiffers(isDifferent);
    setChosenPairedSide(null);
    setPhotos((current) => ({ ...current, paired: EMPTY_PHOTO_DRAFT }));
    // The later steps depend on this answer, so none of them counts as reached any more.
    setReached(1);
    onStep(nextSteps[1] ?? nextSteps[0]);
  }

  function choosePairedSide(choice: { kind: "none" } | { kind: "new" } | ListedSide) {
    if (choice.kind === "new" && !pairedPrefilled && ownSide !== undefined) {
      paired.prefillFromExisting(newPairedSideForm(ownSide));
      setPairedPrefilled(true);
    }
    if (pairedSideKey(choice) !== (pairedSide === null ? null : pairedSideKey(pairedSide))) {
      setPhotos((current) => ({ ...current, paired: EMPTY_PHOTO_DRAFT }));
    }
    setChosenPairedSide(
      choice.kind === "existing"
        ? { ...choice, setId: ownSide?.setId ?? null, language: ownSide?.language ?? null }
        : choice,
    );
  }

  function pairedSideAnswer(): PairedSideAnswer {
    if (pairedSide === null) {
      return { kind: "none" };
    }
    if (pairedSide.kind === "existing") {
      const { setId: _setId, language: _language, ...listed } = pairedSide;
      return listed;
    }
    return pairedSide.kind === "new" ? { kind: "new", form: paired.form } : pairedSide;
  }

  function send() {
    const answer = pairedSideAnswer();
    if (!own.validate()) {
      const ownStep = steps.find(
        (candidate) => candidate === "describe" || candidate === "different",
      );
      onStep(ownStep ?? steps[0]);
      return;
    }
    if (answer.kind === "new" && !paired.validate()) {
      onStep("other-side");
      return;
    }
    own.submit.mutate(
      buildWizardPayload({
        mode,
        form: own.form,
        ownFaceId: matchedFaceId,
        pairedSide: answer,
        photos: {
          own: photoFromDraft(photos.own),
          paired: answer.kind === "none" ? null : photoFromDraft(photos.paired),
        },
        note,
      }),
    );
  }

  return {
    steps,
    step,
    own,
    paired,
    matchedFaceId,
    base,
    pairedSide,
    photos,
    note,
    submit: own.submit,
    isDirty: !own.submit.isSuccess && (own.isDirty || pairedSide !== null || note !== ""),
    setPhotos,
    setNote,
    goTo,
    goNext,
    goBack,
    startFrom,
    choosePairedSide,
    send,
  };
}

function pairedSideKey(choice: { kind: "none" } | { kind: "new" } | ListedSide): string {
  return choice.kind === "existing" ? `existing:${choice.faceId}` : choice.kind;
}

export type ContributeWizardApi = ReturnType<typeof useContributeWizard>;
