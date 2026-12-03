import { DAY_MS, HOUR_MS, MINUTE_MS } from "@openrift/shared/format-date";
import { ActivityIcon, BugIcon, CpuIcon, DatabaseIcon, ServerIcon, TagIcon } from "lucide-react";
import type { ComponentType, ReactNode, SVGProps } from "react";
import { toast } from "sonner";

import { SettingsSection } from "@/components/layout/settings-section";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DefinitionDetail,
  DefinitionItem,
  DefinitionList,
  DefinitionTerm,
} from "@/components/ui/definition-list";
import { Empty, EmptyDescription } from "@/components/ui/empty";
import { SectionHeading } from "@/components/ui/section-heading";
import { AdminInstant } from "@/features/admin/components/admin-instant";
import { AdminPageTopBar } from "@/features/admin/components/admin-page-top-bar";
import { RefreshCountdownButton } from "@/features/admin/components/refresh-countdown-button";
import { useThrowInApi, useThrowInSsr } from "@/features/admin/hooks/use-sentry-test";
import { useAdminStatus } from "@/features/admin/hooks/use-status";
import { EMPTY_VALUE_TEXT } from "@/features/admin/lib/field-value-text";
import { ADMIN_STATUS_REFRESH_INTERVAL_MS } from "@/features/admin/lib/status-queries";
import { formatCount } from "@/lib/format";
import { runReportedMutation } from "@/lib/run-reported-mutation";

function formatUptime(seconds: number): string {
  const ms = seconds * 1000;
  const days = Math.floor(ms / DAY_MS);
  const hours = Math.floor((ms % DAY_MS) / HOUR_MS);
  const minutes = Math.floor((ms % HOUR_MS) / MINUTE_MS);
  const parts: string[] = [];
  if (days > 0) {
    parts.push(`${days}d`);
  }
  if (hours > 0) {
    parts.push(`${hours}h`);
  }
  parts.push(`${minutes}m`);
  return parts.join(" ");
}

function SectionTitle({
  icon: Icon,
  children,
}: {
  icon: ComponentType<SVGProps<SVGSVGElement>>;
  children: ReactNode;
}) {
  return (
    <span className="flex items-center gap-2">
      <Icon className="text-muted-foreground size-4" />
      {children}
    </span>
  );
}

export function StatusPage() {
  const { data, refetch, isFetching, dataUpdatedAt } = useAdminStatus();

  const topBar = (
    <AdminPageTopBar
      title="Status"
      actions={
        <RefreshCountdownButton
          onRefresh={() => void refetch()}
          isFetching={isFetching}
          dataUpdatedAt={dataUpdatedAt}
          intervalMs={ADMIN_STATUS_REFRESH_INTERVAL_MS}
        />
      }
    />
  );

  if (!data) {
    return topBar;
  }

  const { server, database, app, pricing } = data;

  return (
    <div className="flex flex-col gap-8">
      {topBar}

      <div className="grid gap-8 sm:grid-cols-2 xl:grid-cols-3">
        <SettingsSection title={<SectionTitle icon={ServerIcon}>Server</SectionTitle>}>
          <DefinitionList>
            <DefinitionItem label="Uptime" className="font-mono">
              {formatUptime(server.uptimeSeconds)}
            </DefinitionItem>
            <DefinitionItem label="Environment" className="font-mono">
              {server.environment}
            </DefinitionItem>
            <DefinitionItem label="Bun" className="font-mono">
              {`v${server.bunVersion}`}
            </DefinitionItem>
          </DefinitionList>
        </SettingsSection>

        <SettingsSection title={<SectionTitle icon={CpuIcon}>Memory</SectionTitle>}>
          <DefinitionList>
            <DefinitionItem label="RSS" className="font-mono">
              {`${server.memoryMb.rss} MB`}
            </DefinitionItem>
            <DefinitionItem label="Heap used" className="font-mono">
              {`${server.memoryMb.heapUsed} MB`}
            </DefinitionItem>
            <DefinitionItem label="Heap total" className="font-mono">
              {`${server.memoryMb.heapTotal} MB`}
            </DefinitionItem>
          </DefinitionList>
        </SettingsSection>

        <SettingsSection title={<SectionTitle icon={DatabaseIcon}>Database</SectionTitle>}>
          <DefinitionList>
            <DefinitionTerm>Status</DefinitionTerm>
            <DefinitionDetail className="self-center">
              <Badge variant={database.status === "connected" ? "default" : "destructive"}>
                {database.status}
              </Badge>
            </DefinitionDetail>
            {database.sizeMb !== null && (
              <DefinitionItem label="Size" className="font-mono">
                {`${database.sizeMb} MB`}
              </DefinitionItem>
            )}
            {database.activeConnections !== null && (
              <DefinitionItem label="Connections" className="font-mono">
                {database.activeConnections}
              </DefinitionItem>
            )}
            <DefinitionItem label="Migrations" className="font-mono">
              {database.totalMigrations}
            </DefinitionItem>
            {database.latestMigration && (
              <>
                <DefinitionTerm>Latest</DefinitionTerm>
                <DefinitionDetail className="truncate font-mono" title={database.latestMigration}>
                  {database.latestMigration}
                </DefinitionDetail>
              </>
            )}
          </DefinitionList>
        </SettingsSection>
      </div>

      <div className="grid gap-8 sm:grid-cols-2">
        <SettingsSection title={<SectionTitle icon={ActivityIcon}>Application</SectionTitle>}>
          <DefinitionList>
            <DefinitionItem label="Users" className="font-mono">
              {formatCount(app.totalUsers)}
            </DefinitionItem>
            <DefinitionItem label="Signups (7d)" className="font-mono">
              {formatCount(app.recentSignups7d)}
            </DefinitionItem>
            <DefinitionItem label="Cards" className="font-mono">
              {formatCount(app.totalCards)}
            </DefinitionItem>
            <DefinitionItem label="Printings" className="font-mono">
              {formatCount(app.totalPrintings)}
            </DefinitionItem>
            <DefinitionItem label="Sets" className="font-mono">
              {formatCount(app.totalSets)}
            </DefinitionItem>
            <DefinitionItem label="Collections" className="font-mono">
              {formatCount(app.totalCollections)}
            </DefinitionItem>
            <DefinitionItem label="User decks" className="font-mono">
              {formatCount(app.totalUserDecks)}
            </DefinitionItem>
            <DefinitionItem label="Meta event decks" className="font-mono">
              {formatCount(app.totalMetaDecks)}
            </DefinitionItem>
            <DefinitionItem label="Wishlists" className="font-mono">
              {formatCount(app.totalWishlists)}
            </DefinitionItem>
            <DefinitionItem label="Tradelists" className="font-mono">
              {formatCount(app.totalTradelists)}
            </DefinitionItem>
            <DefinitionItem label="Friend groups" className="font-mono">
              {formatCount(app.totalFriendGroups)}
            </DefinitionItem>
            <DefinitionItem label="Copies" className="font-mono">
              {formatCount(app.totalCopies)}
            </DefinitionItem>
          </DefinitionList>
        </SettingsSection>

        <SettingsSection title={<SectionTitle icon={TagIcon}>Pricing</SectionTitle>}>
          <DefinitionList>
            <DefinitionItem label="Total prices" className="font-mono">
              {formatCount(pricing.totalPrices)}
            </DefinitionItem>
          </DefinitionList>
          {pricing.sources.map((source) => (
            <div key={source.marketplace} className="flex flex-col gap-2">
              <SectionHeading as="h3" size="sm">
                {source.marketplace}
              </SectionHeading>
              <DefinitionList>
                <DefinitionItem label="Products" className="font-mono">
                  {formatCount(source.products)}
                </DefinitionItem>
                <DefinitionItem label="Price rows" className="font-mono">
                  {formatCount(source.prices)}
                </DefinitionItem>
                <DefinitionTerm>Latest price</DefinitionTerm>
                {source.latestPrice ? (
                  <DefinitionDetail className="font-mono">
                    <AdminInstant at={source.latestPrice} relative />
                  </DefinitionDetail>
                ) : (
                  <DefinitionDetail className="self-center">
                    <span className="text-muted-foreground">{EMPTY_VALUE_TEXT}</span>
                  </DefinitionDetail>
                )}
              </DefinitionList>
            </div>
          ))}
          {pricing.sources.length === 0 && (
            <Empty>
              <EmptyDescription>No marketplace data</EmptyDescription>
            </Empty>
          )}
        </SettingsSection>
      </div>

      <SentrySmokeTestSection />
    </div>
  );
}

function SentrySmokeTestSection() {
  const throwSsr = useThrowInSsr();
  const throwApi = useThrowInApi();

  function handleBrowser() {
    // setTimeout so React's error boundary doesn't intercept: the Sentry
    // browser integration hooks window.onerror instead.
    setTimeout(() => {
      throw new Error(`Sentry smoke test (web-client) @ ${new Date().toISOString()}`);
    }, 0);
    toast.info("Thrown in browser — check openrift-ssr for service:web-client");
  }

  async function handleSsr() {
    if (!(await runReportedMutation(() => throwSsr.mutateAsync()))) {
      toast.info("Thrown in SSR — check openrift-ssr for service:web-ssr");
      return;
    }
    toast.error("SSR throw returned successfully — did the server function run?");
  }

  async function handleApi() {
    if (!(await runReportedMutation(() => throwApi.mutateAsync()))) {
      toast.info("Thrown in API — check openrift-api");
      return;
    }
    toast.error("API throw returned successfully — did the endpoint run?");
  }

  return (
    <SettingsSection
      title={<SectionTitle icon={BugIcon}>Sentry smoke test</SectionTitle>}
      description="Triggers a distinctly-tagged error on each surface so you can verify the event reaches Sentry. No-op when the DSN is unset. Each click creates a new issue (timestamp in message)."
    >
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" onClick={handleBrowser}>
          <BugIcon />
          Throw in browser
        </Button>
        <Button pending={throwSsr.isPending} variant="outline" onClick={() => void handleSsr()}>
          <BugIcon />
          Throw in SSR
        </Button>
        <Button pending={throwApi.isPending} variant="outline" onClick={() => void handleApi()}>
          <BugIcon />
          Throw in API
        </Button>
      </div>
    </SettingsSection>
  );
}
