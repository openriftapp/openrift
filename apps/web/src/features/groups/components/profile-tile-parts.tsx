import { ChevronRightIcon, UsersIcon } from "lucide-react";
import type { ReactNode } from "react";

import { Badge } from "@/components/ui/badge";
import { m } from "@/paraglide/messages.js";

export function ProfileTileTitle({ children }: { children: ReactNode }) {
  return (
    <div className="flex items-start gap-2">
      <div className="flex min-w-0 flex-1 flex-col gap-1">{children}</div>
      <ChevronRightIcon className="text-muted-foreground/40 mt-0.5 size-4 shrink-0" />
    </div>
  );
}

export function ViaGroupBadge({ name }: { name: string }) {
  return (
    <Badge
      size="sm"
      variant="outline"
      className="max-w-[10rem] gap-1"
      title={m.user_profile_shared_with({ group: name })}
    >
      <UsersIcon className="size-3 shrink-0" />
      <span className="truncate">{name}</span>
    </Badge>
  );
}
