import { CalendarPlusIcon } from "lucide-react";
import { useState } from "react";

import { CalendarSubscribeLinks } from "@/components/calendar-subscribe-links";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogCancel,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { storeCalendarUrl } from "@/features/stores/lib/store-format";
import { getSiteUrl } from "@/lib/site-config";
import { m } from "@/paraglide/messages.js";

export function StoreCalendarButton({ slug, name }: { slug: string; name: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
        <CalendarPlusIcon />
        {m.stores_calendar_add()}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{m.stores_calendar_title({ store: name })}</DialogTitle>
            <DialogDescription>{m.stores_calendar_description()}</DialogDescription>
          </DialogHeader>
          <CalendarSubscribeLinks feedUrl={storeCalendarUrl(getSiteUrl(), slug)} />
          <DialogFooter>
            <DialogCancel>{m.common_close()}</DialogCancel>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
