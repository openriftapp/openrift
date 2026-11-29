import type { LoanResponse, LoanStatus } from "@openrift/shared/types/api/loan";

import { memberName } from "@/lib/member-name";
import { m } from "@/paraglide/messages.js";

export function loanStatusLabel(status: LoanStatus): string {
  switch (status) {
    case "active": {
      return m.loans_status_active();
    }
    case "returned": {
      return m.loans_status_returned();
    }
    case "written_off": {
      return m.loans_status_written_off();
    }
  }
}

export function outstandingQuantity(loan: LoanResponse): number {
  return Math.max(0, loan.quantity - loan.returnedQuantity);
}

export function loanCounterpartyLabel(loan: LoanResponse): string {
  if (loan.counterparty) {
    return memberName(loan.counterparty.name);
  }
  return memberName(loan.counterpartyName, loan.counterpartyName === null);
}

/** An empty `lenders` means the loans feed hasn't loaded yet, not that there are none. */
export interface BorrowedLender {
  name: string;
  count: number;
}

export function borrowedReasonText(count: number, lenders: readonly string[]): string {
  if (lenders.length === 0) {
    return m.loans_borrowed_reason_friend({ count });
  }
  const names =
    lenders.length === 1
      ? (lenders[0] ?? "")
      : m.loans_borrowed_names_join({
          names: lenders.slice(0, -1).join(", "),
          last: lenders.at(-1) ?? "",
        });
  return m.loans_borrowed_reason({ count, names });
}

export type LoanSection = "attention" | "lent" | "borrowed" | "history";

/** A borrower's rejected loans are hidden entirely; they stay visible to the lender. */
export function loanSection(loan: LoanResponse): LoanSection | null {
  // Outranks the status check below: a declared return usually closes the loan.
  if (loan.actionNeeded === "review_return") {
    return "attention";
  }
  if (loan.status !== "active") {
    return "history";
  }
  if (loan.role === "borrower") {
    if (loan.rejectedAt !== null) {
      return null;
    }
    return loan.actionNeeded === "acknowledge" ? "attention" : "borrowed";
  }
  return loan.rejectedAt === null ? "lent" : "attention";
}

export interface LoanTotals {
  lentOut: number;
  borrowed: number;
  oldestLentAt: string | null;
}

export function loanTotals(loans: readonly LoanResponse[]): LoanTotals {
  let lentOut = 0;
  let borrowed = 0;
  let oldestLentAt: string | null = null;
  for (const loan of loans) {
    const outstanding = outstandingQuantity(loan);
    if (loan.status !== "active" || outstanding === 0) {
      continue;
    }
    if (loan.role === "borrower") {
      if (loan.rejectedAt === null) {
        borrowed += outstanding;
      }
      continue;
    }
    lentOut += outstanding;
    if (oldestLentAt === null || loan.createdAt < oldestLentAt) {
      oldestLentAt = loan.createdAt;
    }
  }
  return { lentOut, borrowed, oldestLentAt };
}
