import type { ReactNode } from "react";

import { Eyebrow } from "@/components/heading";
import { ImgWithFallback } from "@/components/ui/img-with-fallback";
import { cn } from "@/lib/utils";

interface ChampionArt {
  src: string;
  srcSet?: string;
  sizes?: string;
}

export function ChampionBlock({
  label,
  name,
  legend,
  detail,
  record,
  art,
  leading,
  className,
  textClassName,
}: {
  label: string;
  name: ReactNode;
  legend?: ReactNode;
  detail?: ReactNode;
  record: string | null;
  art?: ChampionArt | null;
  leading?: ReactNode;
  className?: string;
  textClassName?: string;
}) {
  return (
    <div className={cn("flex items-center gap-4", className)}>
      {leading}
      <div className={cn("flex min-w-0 flex-col gap-2", textClassName)}>
        <Eyebrow variant="gold" as="span">
          {label}
        </Eyebrow>
        {name !== null && <p className="font-heading font-semibold">{name}</p>}
        {legend}
        {detail && <p className="text-muted-foreground text-xs">{detail}</p>}
        {record !== null && (
          <p className="font-heading text-border-accent text-2xl leading-none font-bold tabular-nums">
            {record}
          </p>
        )}
      </div>
      {art && (
        <ImgWithFallback
          src={art.src}
          srcSet={art.srcSet}
          sizes={art.sizes}
          alt=""
          aria-hidden="true"
          loading="lazy"
          draggable={false}
          fallback={null}
          className="aspect-card rounded-card ml-auto hidden h-28 shrink-0 rotate-6 object-cover shadow-md sm:block"
        />
      )}
    </div>
  );
}
