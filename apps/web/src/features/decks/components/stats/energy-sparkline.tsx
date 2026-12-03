import { cn } from "@/lib/utils";

export function EnergySparkline({
  curve,
  counts = false,
  axis = false,
  label,
  className,
}: {
  curve: readonly { energy: string; count: number }[];
  counts?: boolean;
  axis?: boolean;
  label?: string;
  className?: string;
}) {
  const peak = Math.max(1, ...curve.map((entry) => entry.count));
  return (
    <div
      role={label === undefined ? undefined : "img"}
      aria-label={label}
      aria-hidden={label === undefined ? true : undefined}
      className={cn("flex gap-1", className)}
    >
      {curve.map((entry) => (
        <div key={entry.energy} className="flex min-w-0 flex-1 flex-col items-center gap-0.5">
          {counts && (
            <span className="text-muted-foreground text-2xs tabular-nums">{entry.count}</span>
          )}
          <div className="flex w-full flex-1 items-end">
            <span
              className="bg-primary block min-h-px w-full rounded-t-sm"
              style={{ height: `${barHeight(entry.count, peak)}%` }}
            />
          </div>
          {axis && (
            <span className="text-muted-foreground text-2xs tabular-nums">{entry.energy}</span>
          )}
        </div>
      ))}
    </div>
  );
}

function barHeight(count: number, peak: number): number {
  return count > 0 ? Math.max(8, Math.round((count / peak) * 100)) : 0;
}
