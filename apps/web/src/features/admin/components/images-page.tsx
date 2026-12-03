import { isRegenerateImagesCheckpoint } from "@openrift/shared/contracts/admin/job-results";
import type { JobRunView } from "@openrift/shared/contracts/admin/job-runs";
import { JOB_KIND } from "@openrift/shared/job-run-kinds";
import { pluralize } from "@openrift/shared/strings";
import type { RehostImageResponse } from "@openrift/shared/types/api/admin";
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { useState } from "react";

import { ConfirmActionButton } from "@/components/confirm-action-dialog";
import { LanguageChip } from "@/components/language-chip";
import { SettingsSection } from "@/components/layout/settings-section";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { RowList, RowListItem } from "@/components/ui/row-list";
import { SectionHeading } from "@/components/ui/section-heading";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { TextLink } from "@/components/ui/text-link";
import { AdminPageTopBar } from "@/features/admin/components/admin-page-top-bar";
import {
  ErrorsList,
  JobRunStatusLine,
  JobRunStatusMessage,
} from "@/features/admin/components/job-run-status-line";
import { useLatestJobRun } from "@/features/admin/hooks/use-latest-job-run";
import {
  useBrokenImages,
  useCancelRegenerateImages,
  useCleanupOrphaned,
  useLowResImages,
  useMigrateDirectories,
  useMissingImages,
  useRegenerateImages,
  useRehostImages,
  useRehostStatus,
  useRefetchImages,
} from "@/features/admin/hooks/use-rehost";
import {
  filterMissingImagesByLanguage,
  summarizeMissingImagesByLanguage,
} from "@/features/admin/lib/missing-images";
import { useLanguageList } from "@/hooks/use-enums";

const ALL_LANGUAGES = "__all";

const BYTE_UNITS = ["B", "KB", "MB", "GB"] as const;
const BYTES_PER_UNIT = 1024;

function formatBytes(bytes: number): string {
  if (bytes === 0) {
    return "0 B";
  }
  const i = Math.floor(Math.log(bytes) / Math.log(BYTES_PER_UNIT));
  const value = bytes / BYTES_PER_UNIT ** i;
  return `${value < 10 ? value.toFixed(1) : Math.round(value)} ${BYTE_UNITS[i]}`;
}

function MutationStatus({
  mutation,
  label,
}: {
  mutation: {
    isSuccess: boolean;
    data?: RehostImageResponse;
  };
  label: string;
}) {
  if (mutation.isSuccess && mutation.data) {
    const d = mutation.data;
    const count = d.rehosted;
    const total = d.total;
    const errors = d.errors;
    const verb = label === "rehost" ? "Rehosted" : "Regenerated";
    return (
      <div>
        <JobRunStatusMessage status="succeeded">
          {verb} {count} / {total} images
        </JobRunStatusMessage>
        <ErrorsList errors={errors} />
      </div>
    );
  }
  return null;
}

/** Driven by the polled job_runs row, not client-side mutation state, so it survives a tab refresh. */
function RegenerateJobStatus({ run }: { run: JobRunView }) {
  const checkpoint = isRegenerateImagesCheckpoint(run.result) ? run.result : null;
  if (!checkpoint) {
    return run.status === "failed" ? (
      <JobRunStatusLine run={run} failedText="Regenerate failed" />
    ) : null;
  }

  const pct =
    checkpoint.totalFiles > 0
      ? Math.round((checkpoint.processed / checkpoint.totalFiles) * 100)
      : 0;

  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between text-sm">
        <span>
          {checkpoint.processed} / {checkpoint.totalFiles} processed
          {run.status === "running" && checkpoint.cancelRequested && " · cancelling…"}
          {run.status === "failed" &&
            (checkpoint.cancelRequested ? " · cancelled" : ` · failed: ${run.errorMessage ?? ""}`)}
          {run.status === "succeeded" &&
            ` · regenerated ${checkpoint.regenerated}, failed ${checkpoint.failed}`}
        </span>
        <span className="text-muted-foreground">{pct}%</span>
      </div>
      <Progress value={pct} />
      <ErrorsList errors={checkpoint.errors} />
    </div>
  );
}

function SimpleMutationResult<T>({
  mutation,
  renderSuccess,
}: {
  mutation: { isSuccess: boolean; data?: T };
  renderSuccess: (data: T) => React.ReactNode;
}) {
  if (mutation.isSuccess && mutation.data) {
    return (
      <JobRunStatusMessage status="succeeded">{renderSuccess(mutation.data)}</JobRunStatusMessage>
    );
  }
  return null;
}

function ManageSection() {
  const { data: status, refetch } = useRehostStatus();
  const { data: latestRegenRun } = useLatestJobRun(JOB_KIND.regenerateImages);

  const rehostMutation = useRehostImages(() => void refetch());
  const regenMutation = useRegenerateImages();
  const cancelRegenMutation = useCancelRegenerateImages();
  const cleanupMutation = useCleanupOrphaned();
  const migrateMutation = useMigrateDirectories();

  if (!status) {
    return null;
  }

  const pct = status.total > 0 ? (status.rehosted / status.total) * 100 : 0;
  const allDone = status.external === 0;
  const totalFiles = status.disk.sets.reduce((sum, s) => sum + s.fileCount, 0);
  const regenRunning = latestRegenRun?.status === "running";
  // A failed run with unprocessed items is auto-resumable from the server side;
  // surface that as a "Resume" label so the user knows what'll happen.
  const resumableCheckpoint =
    latestRegenRun?.status === "failed" && isRegenerateImagesCheckpoint(latestRegenRun.result)
      ? latestRegenRun.result
      : null;
  const canResume =
    resumableCheckpoint !== null &&
    resumableCheckpoint.lastProcessedIndex < resumableCheckpoint.totalFiles - 1;
  const anyPending =
    rehostMutation.isPending ||
    regenMutation.isPending ||
    cancelRegenMutation.isPending ||
    cleanupMutation.isPending ||
    migrateMutation.isPending ||
    regenRunning;

  return (
    <SettingsSection
      title="Manage Rehosted Images"
      description={
        <>
          {status.rehosted} / {status.total} images rehosted
          {status.disk.totalBytes > 0 &&
            ` · ${totalFiles} files · ${formatBytes(status.disk.totalBytes)}`}
          {status.disk.byResolution.length > 0 && (
            <>
              {" · "}
              {status.disk.byResolution
                .map((r) => `${r.resolution}: ${r.fileCount} / ${formatBytes(r.bytes)}`)
                .join(", ")}
            </>
          )}
          {status.failedRetrying > 0 &&
            ` · ${status.failedRetrying} failed, retried by the image rehost job`}
          {status.failedManual > 0 &&
            ` · ${status.failedManual} failed, need a manual Rehost or Re-fetch`}
          {status.orphanedFiles > 0 && ` · ${status.orphanedFiles} orphaned`}
        </>
      }
    >
      <Progress value={pct} className="h-1.5" />
      <div className="flex flex-wrap gap-2">
        <Button
          variant="outline"
          disabled={anyPending || migrateMutation.isSuccess}
          pending={migrateMutation.isPending}
          onClick={() => migrateMutation.mutate()}
        >
          Migrate directories
        </Button>
        <Button
          variant="outline"
          disabled={anyPending || !status.disk.totalBytes}
          pending={regenMutation.isPending}
          onClick={() => regenMutation.mutate({ skipExisting: true, reset: true })}
        >
          Fill missing variants
        </Button>
        <Button
          variant="outline"
          disabled={anyPending || !status.disk.totalBytes}
          onClick={() => regenMutation.mutate({ scansOnly: true })}
        >
          Regenerate scans
        </Button>
        <Button
          variant="outline"
          disabled={anyPending || !status.disk.totalBytes}
          pending={regenRunning}
          onClick={() => regenMutation.mutate({})}
        >
          {resumableCheckpoint && canResume
            ? `Resume regeneration (${resumableCheckpoint.lastProcessedIndex + 1}/${resumableCheckpoint.totalFiles})`
            : "Regenerate resolutions"}
        </Button>
        {canResume && (
          <Button
            variant="outline"
            disabled={anyPending || !status.disk.totalBytes}
            onClick={() => regenMutation.mutate({ reset: true })}
          >
            Start fresh
          </Button>
        )}
        {regenRunning && (
          <Button
            variant="outline"
            pending={cancelRegenMutation.isPending}
            onClick={() => cancelRegenMutation.mutate()}
          >
            Cancel regeneration
          </Button>
        )}
        <Button
          disabled={anyPending || allDone}
          pending={rehostMutation.isPending}
          onClick={() => rehostMutation.mutate()}
        >
          Rehost missing
        </Button>
        <Button
          variant="outline"
          disabled={anyPending || !status.orphanedFiles}
          pending={cleanupMutation.isPending}
          onClick={() => cleanupMutation.mutate()}
        >
          Delete orphaned
        </Button>
      </div>

      {latestRegenRun && <RegenerateJobStatus run={latestRegenRun} />}

      {migrateMutation.isSuccess && migrateMutation.data && (
        <div>
          <JobRunStatusMessage status="succeeded">
            Scanned {migrateMutation.data.scanned} files: {migrateMutation.data.moved} moved,{" "}
            {migrateMutation.data.skipped} skipped
            {migrateMutation.data.failed > 0 && `, ${migrateMutation.data.failed} failed`}
          </JobRunStatusMessage>
          <ErrorsList errors={migrateMutation.data.errors} />
        </div>
      )}

      <MutationStatus mutation={rehostMutation} label="rehost" />

      {cleanupMutation.isSuccess && cleanupMutation.data && (
        <div>
          <SimpleMutationResult
            mutation={cleanupMutation}
            renderSuccess={(d: { scanned: number; deleted: number }) =>
              `Scanned ${d.scanned} files, deleted ${d.deleted} orphaned`
            }
          />
          <ErrorsList errors={cleanupMutation.data.errors} />
        </div>
      )}
    </SettingsSection>
  );
}

function MissingImagesSection() {
  const { data: cards } = useMissingImages();
  const languageList = useLanguageList();
  const [language, setLanguage] = useState<string | null>(null);

  if (!cards || cards.length === 0) {
    return null;
  }

  const summaries = summarizeMissingImagesByLanguage(
    cards,
    languageList.map((entry) => entry.code),
  );
  const shown = filterMissingImagesByLanguage(cards, language);

  return (
    <SettingsSection
      title="Missing Images"
      description={
        <>
          {shown.length} {pluralize(shown.length, "card has", "cards have")} printings without an
          active front-face image
          {language === null ? "" : ` in ${language}`}.
        </>
      }
    >
      <SegmentedControl
        aria-label="Filter by language"
        size="sm"
        spacing={2}
        className="flex-wrap"
        value={language ?? ALL_LANGUAGES}
        onValueChange={(next) => setLanguage(next === ALL_LANGUAGES ? null : next)}
        options={[
          { value: ALL_LANGUAGES, label: `All ${cards.length}` },
          ...summaries.map((summary) => ({
            value: summary.language,
            label: (
              <>
                <LanguageChip code={summary.language} /> {summary.cards}
              </>
            ),
          })),
        ]}
      />
      <RowList className="text-sm">
        {shown.map((card) => (
          <RowListItem key={card.cardId} className="flex-wrap gap-1.5">
            <CardSlugLink
              cardSlug={card.slug}
              prefix={card.slug}
              name={card.name}
              variant="muted"
            />
            {card.byLanguage.map((entry) => (
              <span key={entry.language} className="inline-flex items-center gap-1 text-xs">
                <LanguageChip code={entry.language} />
                {entry.count}
              </span>
            ))}
          </RowListItem>
        ))}
      </RowList>
    </SettingsSection>
  );
}

function BySetList<T extends { imageId: string }>({
  groups,
  renderEntry,
}: {
  groups: readonly (readonly [string, readonly T[]])[];
  renderEntry: (entry: T) => ReactNode;
}) {
  return (
    <div className="flex flex-col gap-6">
      {groups.map(([setSlug, entries]) => (
        <div key={setSlug} className="flex flex-col gap-2">
          <SectionHeading as="h4" size="sm">
            {setSlug}
          </SectionHeading>
          <RowList className="text-sm">
            {entries.map((entry) => (
              <RowListItem key={entry.imageId} className="items-baseline gap-2">
                {renderEntry(entry)}
              </RowListItem>
            ))}
          </RowList>
        </div>
      ))}
    </div>
  );
}

function CardSlugLink({
  cardSlug,
  prefix,
  name,
  variant = "inherit",
}: {
  cardSlug: string;
  prefix: string;
  name: string;
  variant?: "inherit" | "muted";
}) {
  return (
    <TextLink variant={variant} render={<Link to="/admin/cards/$cardSlug" params={{ cardSlug }} />}>
      <span className="text-muted-foreground/60">{prefix}</span> {name}
    </TextLink>
  );
}

interface ScannedImage {
  imageId: string;
  setSlug: string;
  cardSlug: string;
  printingShortCode: string;
  cardName: string;
}

function OnDemandScanSection<T extends ScannedImage>({
  title,
  idleText,
  scanningText,
  emptyText,
  enabled,
  onEnable,
  isLoading,
  entries,
  description,
  action,
  children,
  renderDetail,
}: {
  title: string;
  idleText: string;
  scanningText: string;
  emptyText: string;
  enabled: boolean;
  onEnable: () => void;
  isLoading: boolean;
  entries: readonly T[] | undefined;
  description: ReactNode;
  action?: ReactNode;
  children?: ReactNode;
  renderDetail: (entry: T) => ReactNode;
}) {
  if (!enabled) {
    return (
      <SettingsSection
        title={title}
        description={idleText}
        action={
          <Button variant="outline" onClick={onEnable}>
            Check
          </Button>
        }
      />
    );
  }
  if (isLoading) {
    return <SettingsSection title={title} description={scanningText} />;
  }
  if (!entries || entries.length === 0) {
    return <SettingsSection title={title} description={emptyText} />;
  }
  const bySet = Map.groupBy(entries, (entry) => entry.setSlug);
  return (
    <SettingsSection title={title} description={description} action={action}>
      {children}
      <BySetList
        groups={[...bySet.entries()]}
        renderEntry={(entry) => (
          <>
            <CardSlugLink
              cardSlug={entry.cardSlug}
              prefix={entry.printingShortCode}
              name={entry.cardName}
            />
            {renderDetail(entry)}
          </>
        )}
      />
    </SettingsSection>
  );
}

function BrokenImagesSection() {
  const [enabled, setEnabled] = useState(false);
  const { data, isLoading } = useBrokenImages(enabled);
  const refetchMutation = useRefetchImages();
  const broken = data?.broken ?? [];

  return (
    <OnDemandScanSection
      title="Broken Images"
      idleText="Scan disk for rehosted images with missing files."
      scanningText="Scanning disk for missing files…"
      emptyText="No broken images found."
      enabled={enabled}
      onEnable={() => setEnabled(true)}
      isLoading={isLoading}
      entries={data?.broken}
      description={
        <>
          {broken.length} of {data?.total} rehosted{" "}
          {pluralize(broken.length, "image is", "images are")} missing files on disk.
        </>
      }
      action={
        <ConfirmActionButton
          title={`Re-fetch ${broken.length} broken ${pluralize(broken.length, "image")}?`}
          description="Downloads each original again and rebuilds its files. The images stay live while this runs; uploads have no original and are reported as failed."
          confirmLabel="Re-fetch all"
          onConfirm={() => refetchMutation.mutateAsync(broken.map((entry) => entry.imageId))}
          trigger={<Button variant="outline" />}
        >
          Re-fetch all
        </ConfirmActionButton>
      }
      renderDetail={(entry) => (
        <span className="text-muted-foreground truncate">{entry.rehostedUrl}</span>
      )}
    >
      {refetchMutation.isSuccess && refetchMutation.data && (
        <div>
          <JobRunStatusMessage status="succeeded">
            Re-fetched {refetchMutation.data.refetched} / {refetchMutation.data.total} images
          </JobRunStatusMessage>
          <ErrorsList errors={refetchMutation.data.errors} />
        </div>
      )}
    </OnDemandScanSection>
  );
}

function LowResImagesSection() {
  const [enabled, setEnabled] = useState(false);
  const { data, isLoading } = useLowResImages(enabled);
  const lowRes = data?.lowRes ?? [];

  return (
    <OnDemandScanSection
      title="Low-Resolution Images"
      idleText="Scan rehosted images for any whose source short edge is under 400px."
      scanningText="Scanning image dimensions…"
      emptyText="No low-resolution images found."
      enabled={enabled}
      onEnable={() => setEnabled(true)}
      isLoading={isLoading}
      entries={data?.lowRes}
      description={
        <>
          {lowRes.length} of {data?.total} rehosted{" "}
          {pluralize(lowRes.length, "image has", "images have")} a full-resolution width under
          600px.
        </>
      }
      renderDetail={(entry) => (
        <span className="text-muted-foreground">
          {entry.width}×{entry.height}
        </span>
      )}
    />
  );
}

export function ImagesPage() {
  return (
    <div className="flex flex-col gap-8">
      <AdminPageTopBar title="Images" />
      <BrokenImagesSection />
      <LowResImagesSection />
      <MissingImagesSection />
      <ManageSection />
    </div>
  );
}
