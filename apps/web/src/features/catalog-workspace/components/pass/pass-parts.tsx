import type { WorkspaceOwner } from "@openrift/shared/contracts/admin/catalog-workspace";
import { useCanGoBack, useLocation, useRouter } from "@tanstack/react-router";
import { EllipsisVerticalIcon } from "lucide-react";
import type { MouseEvent, ReactNode } from "react";

import { PageTopBarBack } from "@/components/layout/page-top-bar";
import { Button } from "@/components/ui/button";
import { Callout } from "@/components/ui/callout";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { AdminPageTopBar } from "@/features/admin/components/admin-page-top-bar";
import type { useReviewNavigation } from "@/features/catalog-workspace/hooks/use-card-pass";
import { useRegisterRecordActions } from "@/features/catalog-workspace/hooks/use-register-record-actions";
import { useWorkspaceRole } from "@/features/catalog-workspace/hooks/use-workspace-records";
import { OWNER_LABELS } from "@/features/catalog-workspace/lib/owner-items";
import { stopNavigation } from "@/features/catalog-workspace/lib/review-stops";
import { valueParts } from "@/features/catalog-workspace/lib/value-diff";
import { useWorkspaceRecordPaneStore } from "@/features/catalog-workspace/stores/workspace-record-pane-store";
import { cn } from "@/lib/utils";

export function SourceUse({
  value,
  current,
  preview,
  source,
  label = "Use",
  pending = false,
  onUse,
  onDismiss,
}: {
  value?: string;
  current?: string;
  preview?: ReactNode;
  source: string;
  label?: string;
  pending?: boolean;
  onUse: () => void;
  onDismiss?: () => void;
}) {
  return (
    <div className="bg-warning-soft col-span-full grid grid-cols-subgrid items-center gap-y-1 rounded-md py-1">
      <span className="text-muted-foreground text-sm break-words max-sm:col-span-full sm:pl-3">
        {source}
      </span>
      <div className="min-w-0 break-words">
        {preview ??
          (value === undefined
            ? null
            : valueParts(current, value).map((part, index) =>
                part.changed ? (
                  <ins
                    key={index}
                    className="decoration-warning font-medium underline decoration-2 underline-offset-2"
                  >
                    {part.text}
                  </ins>
                ) : (
                  <span key={index}>{part.text}</span>
                ),
              ))}
      </div>
      <span className="flex items-center justify-end gap-1.5 pr-1">
        <Button variant="outline" size="sm" disabled={pending} onClick={onUse}>
          {label}
        </Button>
        {onDismiss && (
          <Button
            variant="ghost"
            size="sm"
            disabled={pending}
            title={`Hide this value from ${source} until it reports another one`}
            onClick={onDismiss}
          >
            Hide value
          </Button>
        )}
      </span>
    </div>
  );
}

export function ContributionActions({
  pending,
  onUse,
  onDismiss,
  onMarkApplied,
  onReject,
  onMove,
}: {
  pending: boolean;
  onUse?: () => void;
  onDismiss?: () => void;
  onMarkApplied: () => void;
  onReject: () => void;
  onMove?: () => void;
}) {
  return (
    <span className="flex flex-wrap items-center gap-2">
      {onUse && (
        <Button variant="outline" size="sm" disabled={pending} onClick={onUse}>
          Use
        </Button>
      )}
      {onDismiss && (
        <Button
          variant="outline"
          size="sm"
          disabled={pending}
          title="Leave this value unapplied and keep the rest of the contribution open"
          onClick={onDismiss}
        >
          Don&apos;t use
        </Button>
      )}
      <Button variant="outline" size="sm" disabled={pending} onClick={onMarkApplied}>
        Mark as applied
      </Button>
      <Button variant="outline" size="sm" disabled={pending} onClick={onReject}>
        Reject and reply…
      </Button>
      {onMove && (
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button
                variant="outline"
                size="icon-sm"
                disabled={pending}
                aria-label="More contribution actions"
              />
            }
          >
            <EllipsisVerticalIcon />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start">
            <DropdownMenuItem onClick={onMove}>Move to another card…</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </span>
  );
}

export function ContributorPanel({
  name,
  verb,
  note,
  value,
  className,
  children,
}: {
  name: string;
  verb: string;
  note: string | null;
  value?: ReactNode;
  className?: string;
  children?: ReactNode;
}) {
  return (
    <Callout variant="inset" tone="violet" className={cn("flex flex-col gap-1.5", className)}>
      <p>
        <span className="font-medium">{name}</span>
        <span className="text-muted-foreground"> {verb}</span>
      </p>
      {value !== undefined && <div className="min-w-0 break-words">{value}</div>}
      {note !== null && note.trim() !== "" && (
        <p className="text-muted-foreground text-sm break-words">&ldquo;{note}&rdquo;</p>
      )}
      {children}
    </Callout>
  );
}

export function ContributionBlock({
  name,
  note,
  value,
  pending,
  onUse,
  onDismiss,
  onMarkApplied,
  onReject,
  onMove,
}: {
  name: string;
  note: string | null;
  value: ReactNode;
  pending: boolean;
  onUse: () => void;
  onDismiss?: () => void;
  onMarkApplied: () => void;
  onReject: () => void;
  onMove?: () => void;
}) {
  return (
    <ContributorPanel
      name={name}
      verb="proposes"
      note={note}
      value={value}
      className="col-span-full sm:col-span-2 sm:col-start-2"
    >
      <ContributionActions
        pending={pending}
        onUse={onUse}
        onDismiss={onDismiss}
        onMarkApplied={onMarkApplied}
        onReject={onReject}
        onMove={onMove}
      />
    </ContributorPanel>
  );
}

export function SettledContributionBlock({
  name,
  note,
  pending,
  onMarkApplied,
  onReject,
  onMove,
}: {
  name: string;
  note: string | null;
  pending: boolean;
  onMarkApplied: () => void;
  onReject: () => void;
  onMove?: () => void;
}) {
  return (
    <ContributorPanel
      name={name}
      verb="sent a contribution with nothing left to apply"
      note={note}
      className="mb-2"
    >
      <ContributionActions
        pending={pending}
        onMarkApplied={onMarkApplied}
        onReject={onReject}
        onMove={onMove}
      />
    </ContributorPanel>
  );
}

export function WorkspaceBack({ owner, history }: { owner: WorkspaceOwner; history: boolean }) {
  const trail = useLocation({ select: (location) => location.state.workspaceReview });
  const fromPrintingId = useLocation({
    select: (location) => location.state.workspaceFromPrintingId,
  });
  if (trail !== undefined) {
    return (
      <PageTopBarBack {...stopNavigation({ kind: "card" }, trail)} aria-label="Back to the card" />
    );
  }
  if (fromPrintingId !== undefined) {
    return (
      <PageTopBarBack
        to="/admin/workspace/printings/$printingId"
        params={{ printingId: fromPrintingId }}
        aria-label="Back to the printing"
      />
    );
  }
  return history ? (
    <BackToTable owner={owner} />
  ) : (
    <PageTopBarBack to="/admin/workspace/cards" search aria-label="Back to cards" />
  );
}

function BackToTable({ owner: recordOwner }: { owner: WorkspaceOwner }) {
  const router = useRouter();
  const canGoBack = useCanGoBack();
  const role = useWorkspaceRole();
  const owner = recordOwner === "face" && role === "desk" ? "printing" : recordOwner;
  const label = canGoBack ? "Back" : `Back to ${OWNER_LABELS[owner].toLowerCase()}`;
  const onClick = (event: MouseEvent) => {
    if (canGoBack) {
      event.preventDefault();
      router.history.back();
    }
  };
  if (owner === "card") {
    return (
      <PageTopBarBack to="/admin/workspace/cards" search aria-label={label} onClick={onClick} />
    );
  }
  if (owner === "face") {
    return (
      <PageTopBarBack to="/admin/workspace/faces" search aria-label={label} onClick={onClick} />
    );
  }
  return (
    <PageTopBarBack to="/admin/workspace/printings" search aria-label={label} onClick={onClick} />
  );
}

export function PassFrame({ children }: { children: ReactNode }) {
  const setPane = useWorkspaceRecordPaneStore((state) => state.setPane);
  return (
    <section
      ref={setPane}
      tabIndex={-1}
      aria-label="Card pass"
      className="flex flex-col gap-4 pt-3 outline-none"
    >
      {children}
    </section>
  );
}

export function PassTopBar({
  position,
  inReview = true,
  actions,
}: {
  position: { index: number; total: number } | null;
  inReview?: boolean;
  actions?: ReactNode;
}) {
  const title =
    position === null || !inReview ? (
      "Cards"
    ) : (
      <>
        <span className="max-sm:hidden">Cards · </span>
        {position.index + 1} of {position.total}
      </>
    );
  return (
    <AdminPageTopBar
      back={<WorkspaceBack owner="card" history={false} />}
      title={title}
      actions={actions}
    />
  );
}

type PassNavigation = Pick<ReturnType<typeof useReviewNavigation>, "position" | "inReview">;

export function PassPlaceholder({
  navigation,
  loading,
}: {
  navigation: PassNavigation;
  loading: boolean;
}) {
  useRegisterRecordActions({ loading });
  return (
    <>
      <PassTopBar position={navigation.position} inReview={navigation.inReview} />
      <Skeleton className="h-16" />
      <Skeleton className="h-64" />
    </>
  );
}

export function PassNotice({
  navigation,
  children,
}: {
  navigation: PassNavigation;
  children: ReactNode;
}) {
  useRegisterRecordActions({});
  return (
    <>
      <PassTopBar position={navigation.position} inReview={navigation.inReview} />
      {children}
    </>
  );
}
