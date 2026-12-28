import { CalendarPlusIcon, ExternalLinkIcon } from "lucide-react";

import { buttonVariants } from "@/components/ui/button";
import { CopyField } from "@/components/ui/copy-field";
import { ExternalAnchor } from "@/components/ui/external-anchor";
import { googleCalendarSubscribeUrl, webcalUrl } from "@/lib/calendar-links";
import { m } from "@/paraglide/messages.js";

export function CalendarSubscribeLinks({ feedUrl }: { feedUrl: string }) {
  return (
    <div className="flex flex-col gap-3">
      <CopyField value={feedUrl} aria-label={m.calendar_feed_url_label()} mono />
      <div className="flex flex-wrap gap-2">
        <a href={webcalUrl(feedUrl)} className={buttonVariants({ variant: "outline" })}>
          <CalendarPlusIcon />
          {m.calendar_feed_open_app()}
        </a>
        <ExternalAnchor
          href={googleCalendarSubscribeUrl(feedUrl)}
          className={buttonVariants({ variant: "outline" })}
        >
          <ExternalLinkIcon />
          {m.calendar_feed_google()}
        </ExternalAnchor>
      </div>
    </div>
  );
}
