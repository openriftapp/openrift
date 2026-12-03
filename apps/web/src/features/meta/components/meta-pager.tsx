import { Pager } from "@/components/ui/pager";
import type { MetaPageSizePickerProps } from "@/features/meta/components/meta-page-size-picker";
import { MetaPageSizePicker } from "@/features/meta/components/meta-page-size-picker";
import type { MetaPageSize } from "@/features/meta/lib/meta-paging";
import { cn } from "@/lib/utils";

export function MetaPager<TSize extends MetaPageSize>({
  page,
  totalPages,
  onPageChange,
  label,
  scrollTargetId,
  pageSize,
  className,
}: {
  page: number;
  totalPages: number;
  onPageChange: (page: number) => void;
  label: string;
  scrollTargetId: string;
  pageSize: MetaPageSizePickerProps<TSize>;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-wrap items-center justify-center gap-x-4 gap-y-2", className)}>
      <Pager
        page={page}
        totalPages={totalPages}
        onPageChange={onPageChange}
        label={label}
        scrollTargetId={scrollTargetId}
      />
      <MetaPageSizePicker<TSize> {...pageSize} />
    </div>
  );
}
