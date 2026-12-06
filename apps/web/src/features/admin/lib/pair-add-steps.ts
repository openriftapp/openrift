import type { AcceptPairedSide } from "@openrift/shared/contracts/admin/card-mutations";
import type { CandidatePrintingResponse } from "@openrift/shared/types/api/admin";

import type {
  CandidateSidePick,
  PrintingFieldOverrides,
  RequiredPrintingField,
} from "@/features/admin/lib/printing-fields";
import {
  buildPrintingFieldsFromCandidate,
  missingPrintingFields,
  pairedSideFromCandidate,
} from "@/features/admin/lib/printing-fields";

export type PairedPick = { faceId: string } | CandidateSidePick;

export interface PendingAdd {
  candidate: CandidatePrintingResponse;
  paired?: PairedPick;
  stage: "own" | "paired";
  missing: RequiredPrintingField[];
  ownOverrides?: PrintingFieldOverrides;
}

export type AddStep =
  | { kind: "ask"; pending: PendingAdd }
  | {
      kind: "submit";
      candidate: CandidatePrintingResponse;
      overrides?: PrintingFieldOverrides;
      pairedSide?: AcceptPairedSide;
    };

function pairedSideOf(
  paired?: PairedPick,
  overrides?: PrintingFieldOverrides,
): AcceptPairedSide | undefined {
  if (paired === undefined) {
    return undefined;
  }
  return "faceId" in paired
    ? { faceId: paired.faceId }
    : pairedSideFromCandidate(paired, overrides);
}

export function pairedSideMissing(paired?: PairedPick): RequiredPrintingField[] {
  return paired === undefined || "faceId" in paired
    ? []
    : missingPrintingFields(buildPrintingFieldsFromCandidate(paired.candidate));
}

function stepAfterOwn(
  candidate: CandidatePrintingResponse,
  paired?: PairedPick,
  ownOverrides?: PrintingFieldOverrides,
): AddStep {
  const missing = pairedSideMissing(paired);
  if (missing.length > 0) {
    return {
      kind: "ask",
      pending: { candidate, paired, stage: "paired", missing, ownOverrides },
    };
  }
  return { kind: "submit", candidate, overrides: ownOverrides, pairedSide: pairedSideOf(paired) };
}

export function startAddStep(candidate: CandidatePrintingResponse, paired?: PairedPick): AddStep {
  const missing = missingPrintingFields(buildPrintingFieldsFromCandidate(candidate));
  if (missing.length > 0) {
    return { kind: "ask", pending: { candidate, paired, stage: "own", missing } };
  }
  return stepAfterOwn(candidate, paired);
}

export function confirmAddStep(pending: PendingAdd, overrides: PrintingFieldOverrides): AddStep {
  if (pending.stage === "own") {
    return stepAfterOwn(pending.candidate, pending.paired, overrides);
  }
  return {
    kind: "submit",
    candidate: pending.candidate,
    overrides: pending.ownOverrides,
    pairedSide: pairedSideOf(pending.paired, overrides),
  };
}
