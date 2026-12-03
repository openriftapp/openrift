import { TriangleAlertIcon } from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { cardWord } from "@/features/scan/lib/scan-card-word";
import { m } from "@/paraglide/messages.js";

interface ScanResumeCalloutProps {
  cards: number;
  when: string;
  destinationName: string;
  adding: boolean;
  onAddAll: () => void;
  onDiscard: () => void;
}

export function ScanResumeCallout({
  cards,
  when,
  destinationName,
  adding,
  onAddAll,
  onDiscard,
}: ScanResumeCalloutProps) {
  return (
    <Alert variant="warning" role="status" className="mb-2">
      <TriangleAlertIcon />
      <AlertDescription className="flex flex-col gap-2">
        <p>{m.scan_resume_text({ count: cards, cards: cardWord(cards), when })}</p>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="secondary" disabled={adding} onClick={onAddAll}>
            {m.scan_resume_add({ destination: destinationName })}
          </Button>
          <Button size="sm" variant="ghost" onClick={onDiscard}>
            {m.scan_resume_discard()}
          </Button>
        </div>
      </AlertDescription>
    </Alert>
  );
}
