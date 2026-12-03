import type { MarkerResponse } from "@openrift/shared/types/api/admin";

import { PickerSection } from "@/components/picker-dialog";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

export function PrintingDeskMarkerBrowser({
  markers,
  selected,
  onToggle,
}: {
  markers: readonly MarkerResponse[];
  selected: readonly string[];
  onToggle: (slug: string) => void;
}) {
  return (
    <Dialog>
      <DialogTrigger render={<Button variant="ghost" />}>Browse all</DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Markers</DialogTitle>
          <DialogDescription>
            Everything a card can carry. Tap the ones this printing shows.
          </DialogDescription>
        </DialogHeader>

        <PickerSection
          options={markers.map((marker) => ({
            value: marker.slug,
            keywords: [marker.label, marker.slug],
            label: (
              <>
                <span className="block truncate">{marker.label}</span>
                {marker.description !== null && (
                  <span className="text-muted-foreground block truncate text-xs">
                    {marker.description}
                  </span>
                )}
              </>
            ),
            meta: <span className="font-mono">{marker.slug}</span>,
          }))}
          checked={new Set(selected)}
          onPick={onToggle}
          searchPlaceholder="Filter by name…"
          noMatchesText="Nothing here matches that."
          emptyText="No markers yet."
        />
      </DialogContent>
    </Dialog>
  );
}
