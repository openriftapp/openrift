import { BookOpenIcon, InboxIcon } from "lucide-react";

import { cn } from "@/lib/utils";

export function CollectionIcon({ isInbox, className }: { isInbox: boolean; className?: string }) {
  const Icon = isInbox ? InboxIcon : BookOpenIcon;
  return <Icon className={cn("size-4 shrink-0", className)} />;
}
