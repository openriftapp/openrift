import type {
  CardSubmissionInput,
  SubmissionImageEdit,
  SubmissionSide,
} from "@openrift/shared/contracts/card-submissions";

import type {
  ContributeFormPrinting,
  ContributeFormState,
} from "@/features/contribute/lib/contribute-json";
import {
  buildSubmissionPayload,
  emptyFormState,
  emptyPrinting,
} from "@/features/contribute/lib/contribute-json";
import type { WizardStep } from "@/features/contribute/lib/contribute-wizard-steps";

export type WizardMode = "new-card" | "new-version";

interface WizardPhoto {
  url: string;
  edit: SubmissionImageEdit | null;
}

type DescribedSide = Exclude<SubmissionSide, { face_id: string }>;

export type PairedSideAnswer =
  | { kind: "none" }
  | { kind: "existing"; faceId: string; cardName: string; publicCode: string; hasImage: boolean }
  | { kind: "new"; form: ContributeFormState };

interface WizardPhotos {
  own: WizardPhoto | null;
  paired: WizardPhoto | null;
}

export const WIZARD_DIFFERENCES = {
  language: ["language", "printedName"],
  finish: ["finish"],
  artwork: ["artVariant"],
  markers: ["markerSlugs"],
  signed: ["isSigned"],
  text: ["printedRulesText", "printedEffectText", "flavorText"],
  code: ["publicCode", "setId", "setName"],
} as const satisfies Record<string, readonly (keyof ContributeFormPrinting)[]>;

export type WizardDifference = keyof typeof WIZARD_DIFFERENCES;

export function differencesFrom(
  base: ContributeFormPrinting | null,
  printing: ContributeFormPrinting | undefined,
): Set<WizardDifference> {
  if (base === null || printing === undefined) {
    return new Set();
  }
  return new Set(
    (Object.keys(WIZARD_DIFFERENCES) as WizardDifference[]).filter((difference) =>
      WIZARD_DIFFERENCES[difference].some(
        (key) => JSON.stringify(base[key]) !== JSON.stringify(printing[key]),
      ),
    ),
  );
}

export function wizardSteps(mode: WizardMode, differs: boolean): [WizardStep, ...WizardStep[]] {
  if (mode === "new-card") {
    return ["describe", "other-side", "photos", "send"];
  }
  return differs
    ? ["compare", "different", "other-side", "photos", "send"]
    : ["compare", "other-side", "photos", "send"];
}

export function newPairedSideForm(own: ContributeFormPrinting): ContributeFormState {
  return {
    ...emptyFormState(),
    printings: [
      {
        ...emptyPrinting(),
        setId: own.setId,
        setName: own.setName,
        language: own.language,
        finish: own.finish,
        size: own.size,
      },
    ],
  };
}

function withPhoto<T extends object>(
  side: T,
  photo: WizardPhoto | null,
): T & { image_url?: string; image_edit?: SubmissionImageEdit } {
  if (photo === null) {
    return side;
  }
  return photo.edit === null
    ? { ...side, image_url: photo.url }
    : { ...side, image_url: photo.url, image_edit: photo.edit };
}

function describedSide(form: ContributeFormState): DescribedSide | undefined {
  const [printing] = buildSubmissionPayload(form, null).printings;
  const side = printing?.sides[0];
  return side === undefined || "face_id" in side ? undefined : side;
}

function pairedSidePayload(
  answer: PairedSideAnswer,
  photo: WizardPhoto | null,
  own: ContributeFormPrinting | undefined,
): SubmissionSide | undefined {
  if (answer.kind === "none") {
    return undefined;
  }
  if (answer.kind === "existing") {
    return withPhoto({ face_id: answer.faceId }, photo);
  }
  // Both sides of one card share set, language and finish, whatever the side's own form says by now.
  const shared = {
    setId: own?.setId ?? null,
    setName: own?.setName ?? null,
    language: own?.language ?? null,
    finish: own?.finish ?? null,
  };
  const form = {
    ...answer.form,
    printings: answer.form.printings.map((printing) => ({ ...printing, ...shared })),
  };
  const side = describedSide(form);
  const card = buildSubmissionPayload(form, null).card;
  return side === undefined ? undefined : withPhoto({ ...side, card }, photo);
}

/**
 * One submission for the version being added. A known card sends only its name, so no card changes
 * are proposed; a side matched to a listed version goes by that version's face.
 */
export function buildWizardPayload(args: {
  mode: WizardMode;
  form: ContributeFormState;
  ownFaceId: string | null;
  pairedSide: PairedSideAnswer;
  photos: WizardPhotos;
  note: string;
}): CardSubmissionInput {
  const { mode, form, ownFaceId, pairedSide, photos, note } = args;
  const sideForm: ContributeFormState = {
    ...form,
    printings: form.printings.slice(0, 1).map((printing) => ({ ...printing, printingId: null })),
  };
  const payload = buildSubmissionPayload(
    sideForm,
    note,
    mode === "new-version" ? { ...sideForm, printings: [] } : undefined,
  );
  const ownDescribed = describedSide(sideForm);
  const own: SubmissionSide | undefined =
    ownFaceId === null
      ? ownDescribed && withPhoto(ownDescribed, photos.own)
      : withPhoto({ face_id: ownFaceId }, photos.own);
  const paired = pairedSidePayload(pairedSide, photos.paired, sideForm.printings[0]);
  return {
    ...payload,
    printings: own === undefined ? [] : [{ sides: paired === undefined ? [own] : [own, paired] }],
  };
}
