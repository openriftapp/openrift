import type { ReactNode } from "react";
import { useRef } from "react";

import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { useScopeEffect } from "@/hooks/use-scope-effect";

interface LoadMoreSentinelProps {
  hasMore: boolean;
  loading: boolean;
  onLoadMore: () => void;
  rootMargin?: string;
  buttonLabel?: ReactNode;
}

export function LoadMoreSentinel({
  hasMore,
  loading,
  onLoadMore,
  rootMargin = "200px",
  buttonLabel,
}: LoadMoreSentinelProps) {
  const ref = useRef<HTMLDivElement>(null);
  useScopeEffect(hasMore && !loading, (armed) => {
    const sentinel = ref.current;
    if (!armed || sentinel === null || typeof IntersectionObserver === "undefined") {
      return;
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) {
          onLoadMore();
        }
      },
      { rootMargin },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  });

  if (!hasMore) {
    return null;
  }
  return (
    <div ref={ref} className="flex justify-center py-4">
      {loading ? (
        <Spinner className="text-muted-foreground size-5" />
      ) : (
        buttonLabel !== undefined && (
          <Button variant="outline" size="sm" onClick={onLoadMore}>
            {buttonLabel}
          </Button>
        )
      )}
    </div>
  );
}
