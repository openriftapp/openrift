import type { ReactNode } from "react";

interface Violation {
  zone: string;
  code: string;
  message: string;
  cardId?: string;
}

export function DeckViolationList({
  violations,
  children,
}: {
  violations: readonly Violation[];
  children?: ReactNode;
}) {
  return (
    <ul className="flex list-disc flex-col gap-1 pl-5">
      {children}
      {violations.map((violation) => (
        <li key={`${violation.zone}:${violation.code}:${violation.cardId ?? ""}`}>
          {violation.message}
        </li>
      ))}
    </ul>
  );
}
