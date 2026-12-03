import { Pressable } from "@/components/ui/pressable";
import { STICKY_SURFACE } from "@/lib/sticky-surface";
import { cn } from "@/lib/utils";

export function GroupLabelText({
  slug,
  name,
  count,
}: {
  slug?: string;
  name: string;
  count?: number;
}) {
  return (
    <>
      {slug && <span className="text-muted-foreground font-medium">{slug}</span>}
      <span className="font-semibold">{name}</span>
      {count !== undefined && <span className="text-muted-foreground tabular-nums">({count})</span>}
    </>
  );
}

/** `glass` blurs, which drops scroll frames on the virtualized /cards grid; it keeps `sticky`. */
export function GroupJumpLabel({
  slug,
  name,
  count,
  pill,
  onClick,
}: {
  slug?: string;
  name: string;
  count?: number;
  pill?: "sticky" | "glass";
  onClick: () => void;
}) {
  return (
    <Pressable
      className={cn(
        "flex flex-row gap-3 text-sm",
        pill && "ring-border/70 pointer-events-auto rounded-lg px-3 py-1 shadow-sm ring-1",
        pill === "sticky" && STICKY_SURFACE,
        pill === "glass" && "bg-background/60 backdrop-blur",
      )}
      onClick={onClick}
    >
      <GroupLabelText slug={slug} name={name} count={count} />
    </Pressable>
  );
}
