import type { AcceptSecondSide } from "@openrift/shared/contracts/admin/card-mutations";
import type { CandidatePrintingResponse } from "@openrift/shared/types/api/admin";

import type {
  CandidateSidePick,
  PrintingFieldOverrides,
  RequiredPrintingField,
} from "@/features/admin/lib/printing-fields";
import {
  buildPrintingFieldsFromCandidate,
  missingPrintingFields,
  secondSideFromCandidate,
} from "@/features/admin/lib/printing-fields";

export type SecondPick = { faceId: string } | CandidateSidePick;

export interface PendingAdd {
  candidate: CandidatePrintingResponse;
  second?: SecondPick;
  stage: "first" | "second";
  missing: RequiredPrintingField[];
  firstOverrides?: PrintingFieldOverrides;
}

export type AddStep =
  | { kind: "ask"; pending: PendingAdd }
  | {
      kind: "submit";
      candidate: CandidatePrintingResponse;
      overrides?: PrintingFieldOverrides;
      secondSide?: AcceptSecondSide;
    };

function secondSideOf(
  second?: SecondPick,
  overrides?: PrintingFieldOverrides,
): AcceptSecondSide | undefined {
  if (second === undefined) {
    return undefined;
  }
  return "faceId" in second
    ? { faceId: second.faceId }
    : secondSideFromCandidate(second, overrides);
}

export function secondSideMissing(second?: SecondPick): RequiredPrintingField[] {
  return second === undefined || "faceId" in second
    ? []
    : missingPrintingFields(buildPrintingFieldsFromCandidate(second.candidate));
}

function stepAfterFirst(
  candidate: CandidatePrintingResponse,
  second?: SecondPick,
  firstOverrides?: PrintingFieldOverrides,
): AddStep {
  const missing = secondSideMissing(second);
  if (missing.length > 0) {
    return {
      kind: "ask",
      pending: { candidate, second, stage: "second", missing, firstOverrides },
    };
  }
  return { kind: "submit", candidate, overrides: firstOverrides, secondSide: secondSideOf(second) };
}

export function startAddStep(candidate: CandidatePrintingResponse, second?: SecondPick): AddStep {
  const missing = missingPrintingFields(buildPrintingFieldsFromCandidate(candidate));
  if (missing.length > 0) {
    return { kind: "ask", pending: { candidate, second, stage: "first", missing } };
  }
  return stepAfterFirst(candidate, second);
}

export function confirmAddStep(pending: PendingAdd, overrides: PrintingFieldOverrides): AddStep {
  if (pending.stage === "first") {
    return stepAfterFirst(pending.candidate, pending.second, overrides);
  }
  return {
    kind: "submit",
    candidate: pending.candidate,
    overrides: pending.firstOverrides,
    secondSide: secondSideOf(pending.second, overrides),
  };
}
