import type { ReactNode } from "react";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Kbd } from "@/components/ui/kbd";
import { StepMarker } from "@/components/ui/step-marker";
import { cn } from "@/lib/utils";

export function StepRow({
  step,
  title,
  description,
}: {
  step: number;
  title?: string;
  description: ReactNode;
}) {
  return (
    <Card>
      <CardContent className="flex gap-3">
        <StepMarker>{step}</StepMarker>
        {title === undefined ? (
          <div className="leading-6">{description}</div>
        ) : (
          <div className="flex flex-col gap-1">
            <CardTitle>{title}</CardTitle>
            <CardDescription>{description}</CardDescription>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export function ArticleFeatureCard({
  icon,
  title,
  shortcut,
  description,
  variant = "default",
}: {
  icon: ReactNode;
  title: string;
  shortcut?: string;
  description: ReactNode;
  variant?: "default" | "dashed";
}) {
  const dashed = variant === "dashed";
  return (
    <Card className={cn(dashed && "border border-dashed ring-0")}>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <span className={dashed ? "text-muted-foreground" : "text-primary"}>{icon}</span>
          {title}
          {shortcut && <Kbd className="px-1.5">{shortcut}</Kbd>}
        </CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
    </Card>
  );
}
