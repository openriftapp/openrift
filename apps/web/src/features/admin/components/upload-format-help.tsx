import type { ReactNode } from "react";

import { Disclosure } from "@/components/disclosure";
import { CodeBlock } from "@/components/ui/code";

export function JsonFormatHelp({ example, children }: { example: string; children: ReactNode }) {
  return (
    <Disclosure title="Format and example" contentClassName="space-y-3">
      {children}
      <p>Example:</p>
      <CodeBlock>
        <code>{example}</code>
      </CodeBlock>
    </Disclosure>
  );
}
