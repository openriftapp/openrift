import type { ReactNode } from "react";

import { CopyTextButton } from "@/components/copy-text-button";
import { Empty, EmptyDescription, EmptyHeader } from "@/components/ui/empty";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { m } from "@/paraglide/messages.js";

interface CopyTextPanelProps {
  text: string;
  label?: string;
  rows?: number;
  isLoading?: boolean;
  emptyNote?: ReactNode;
}

/** A read-only text field beside a Copy button; hides itself while loading or empty. */
export function CopyTextPanel({
  text,
  label,
  rows = 12,
  isLoading = false,
  emptyNote,
}: CopyTextPanelProps) {
  if (isLoading) {
    return (
      <div className="text-muted-foreground flex items-center gap-2 text-sm">
        <Spinner aria-hidden="true" />
        {m.shared_preparing()}
      </div>
    );
  }

  if (text.length === 0) {
    return emptyNote === undefined ? null : (
      <Empty>
        <EmptyHeader>
          <EmptyDescription>{emptyNote}</EmptyDescription>
        </EmptyHeader>
      </Empty>
    );
  }

  return (
    <div className="flex min-w-0 flex-col gap-2">
      <Textarea
        readOnly
        value={text}
        className="field-sizing-fixed font-mono text-xs"
        rows={rows}
        onClick={(event) => (event.target as HTMLTextAreaElement).select()}
      />
      <div className="flex justify-end">
        <CopyTextButton label={label ?? m.common_copy()} getText={() => text} />
      </div>
    </div>
  );
}
