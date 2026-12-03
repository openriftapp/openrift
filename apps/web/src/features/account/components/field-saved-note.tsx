import { CheckIcon } from "lucide-react";
import type { ReactNode } from "react";

import { FieldDescription } from "@/components/ui/field";

export function FieldSavedNote({ children }: { children: ReactNode }) {
  return (
    <FieldDescription className="flex items-center gap-1.5">
      <CheckIcon className="text-success size-3.5" />
      {children}
    </FieldDescription>
  );
}
