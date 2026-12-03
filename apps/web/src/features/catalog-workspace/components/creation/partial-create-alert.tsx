import type { ReactElement, ReactNode } from "react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { TextLink } from "@/components/ui/text-link";

export function PartialCreateAlert({
  children,
  link,
  linkLabel,
}: {
  children: ReactNode;
  link: ReactElement | null;
  linkLabel: string;
}) {
  return (
    <Alert variant="destructive">
      <AlertDescription>
        {children}
        {link !== null && (
          <>
            {" "}
            <TextLink render={link}>{linkLabel}</TextLink>
          </>
        )}
      </AlertDescription>
    </Alert>
  );
}
