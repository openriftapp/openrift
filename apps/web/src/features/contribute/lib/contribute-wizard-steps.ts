export const WIZARD_STEPS = [
  "compare",
  "different",
  "describe",
  "other-side",
  "photos",
  "send",
] as const;

export type WizardStep = (typeof WIZARD_STEPS)[number];
