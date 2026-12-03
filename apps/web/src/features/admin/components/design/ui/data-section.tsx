import { CalendarIcon, ChevronDownIcon, SwordsIcon, UsersIcon } from "lucide-react";
import { useState } from "react";
import { Area, AreaChart } from "recharts";

import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Button } from "@/components/ui/button";
import { ChartContainer } from "@/components/ui/chart";
import type { ChartConfig } from "@/components/ui/chart";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { MetaItem } from "@/components/ui/meta-item";
import { Pager } from "@/components/ui/pager";
import { ScrollArea } from "@/components/ui/scroll-area";
import { SegmentedBar } from "@/components/ui/segmented-bar";
import { Separator } from "@/components/ui/separator";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { CHAMPIONS } from "@/features/admin/components/design/demo-data";
import {
  Demo,
  DemoGrid,
  DemoGroup,
  DemoRow,
  DemoSection,
} from "@/features/admin/components/design/demo-primitives";
import type { DesignGroup } from "@/features/admin/components/design/design-sections";
import { ADMIN_TABLE_CLASS } from "@/features/admin/lib/admin-table-styles";

const CHART_DATA = [
  { day: "Mon", value: 4.2 },
  { day: "Tue", value: 4.6 },
  { day: "Wed", value: 4.4 },
  { day: "Thu", value: 5.1 },
  { day: "Fri", value: 5.6 },
  { day: "Sat", value: 5.4 },
  { day: "Sun", value: 6 },
];

const CHART_CONFIG = {
  value: { label: "Price", color: "var(--chart-1)" },
} satisfies ChartConfig;

const GROUPS = {
  tabs: { id: "data-tabs", title: "Tabs" },
  table: { id: "data-table", title: "Table" },
  disclosure: { id: "data-disclosure", title: "Disclosure" },
  scroll: { id: "data-scroll", title: "Scroll & dividers" },
  chart: { id: "data-chart", title: "Chart" },
  pager: { id: "data-pager", title: "Pager" },
  metaItem: { id: "data-meta-item", title: "Meta item" },
  segmentedBar: { id: "data-segmented-bar", title: "Segmented bar" },
} as const;

export const DATA_GROUPS: readonly DesignGroup[] = Object.values(GROUPS);

export function DataSection() {
  const [collapsibleOpen, setCollapsibleOpen] = useState(false);

  return (
    <DemoSection id="data" title="Data & layout" note="How a page arranges content it already has.">
      <DemoGroup {...GROUPS.tabs} hint="Peer views of one surface, never navigation.">
        <DemoRow label="Tabs" className="block">
          <Tabs defaultValue="cards" className="w-full max-w-md">
            <TabsList>
              <TabsTrigger value="cards">Cards</TabsTrigger>
              <TabsTrigger value="stats">Stats</TabsTrigger>
            </TabsList>
            <TabsContent value="cards" className="text-muted-foreground text-sm">
              Tab content renders here.
            </TabsContent>
            <TabsContent value="stats" className="text-muted-foreground text-sm">
              Energy curve, domains, formats.
            </TabsContent>
          </Tabs>
        </DemoRow>
      </DemoGroup>

      <DemoGroup {...GROUPS.table} hint="Card browsers use the virtualized card table instead.">
        <DemoRow label="Table" className="block">
          <Table className={ADMIN_TABLE_CLASS}>
            <TableHeader>
              <TableRow>
                <TableHead>Card</TableHead>
                <TableHead>Set</TableHead>
                <TableHead className="text-right">Owned</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              <TableRow>
                <TableCell>Teemo, Swift Scout</TableCell>
                <TableCell>Origins</TableCell>
                <TableCell className="text-right tabular-nums">4</TableCell>
              </TableRow>
              <TableRow>
                <TableCell>Jinx, Loose Cannon</TableCell>
                <TableCell>Origins</TableCell>
                <TableCell className="text-right tabular-nums">2</TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </DemoRow>
      </DemoGroup>

      <DemoGroup {...GROUPS.disclosure}>
        <DemoGrid>
          <Demo name="Accordion" hint="Stacked disclosure list, one item open at a time.">
            <Accordion className="w-full">
              <AccordionItem value="rules">
                <AccordionTrigger>Deck rules</AccordionTrigger>
                <AccordionContent>40 cards minimum, 3 copies max.</AccordionContent>
              </AccordionItem>
              <AccordionItem value="legends">
                <AccordionTrigger>Legends</AccordionTrigger>
                <AccordionContent>Exactly one legend per deck.</AccordionContent>
              </AccordionItem>
            </Accordion>
          </Demo>
          <Demo name="Collapsible" hint="Single hide/show region behind its own trigger.">
            <Collapsible
              open={collapsibleOpen}
              onOpenChange={setCollapsibleOpen}
              className="w-full space-y-2"
            >
              <CollapsibleTrigger
                render={
                  <Button variant="outline" size="sm">
                    {collapsibleOpen ? "Hide" : "Show"} advanced <ChevronDownIcon />
                  </Button>
                }
              />
              <CollapsibleContent className="text-muted-foreground text-sm">
                Collapsed-by-default extras live here.
              </CollapsibleContent>
            </Collapsible>
          </Demo>
        </DemoGrid>
      </DemoGroup>

      <DemoGroup {...GROUPS.scroll}>
        <DemoGrid>
          <Demo name="ScrollArea" hint="Styled scrollbars for fixed-height overflow regions.">
            <ScrollArea className="h-24 w-48 rounded-md border p-2 text-sm">
              {[...CHAMPIONS, ...CHAMPIONS].map((name, index) => (
                <p key={index} className="py-0.5">
                  {name}
                </p>
              ))}
            </ScrollArea>
          </Demo>
          <Demo
            name="Separator"
            hint="Only where the design language draws a hairline, never between sibling sections."
          >
            <div className="w-full space-y-2 text-sm">
              <p>Above</p>
              <Separator />
              <div className="flex h-5 items-center gap-2">
                <span>Left</span>
                <Separator orientation="vertical" />
                <span>Right</span>
              </div>
            </div>
          </Demo>
        </DemoGrid>
      </DemoGroup>

      <DemoGroup
        {...GROUPS.chart}
        hint="The config drives the themed var(--color-*) each series uses."
      >
        <DemoRow label="ChartContainer" className="block">
          <ChartContainer config={CHART_CONFIG} className="aspect-auto h-16 w-full max-w-md">
            <AreaChart data={CHART_DATA} margin={{ top: 4, right: 0, bottom: 0, left: 0 }}>
              <Area
                dataKey="value"
                type="monotone"
                stroke="var(--color-value)"
                fill="var(--color-value)"
                fillOpacity={0.15}
                strokeWidth={1.5}
              />
            </AreaChart>
          </ChartContainer>
        </DemoRow>
      </DemoGroup>

      <DemoGroup {...GROUPS.pager} hint="Server-paged lists, where a single page renders nothing.">
        <DemoRow label="Pager" className="block">
          <div className="flex flex-col gap-4">
            <PagerDemo totalPages={4} />
            <PagerDemo totalPages={42} />
          </div>
        </DemoRow>
      </DemoGroup>

      <DemoGroup {...GROUPS.metaItem} hint="An icon fact in a hero or profile header line.">
        <DemoRow label="MetaItem">
          <div className="text-muted-foreground flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
            <MetaItem icon={CalendarIcon}>Saturday, 14:00</MetaItem>
            <MetaItem icon={UsersIcon}>24 players</MetaItem>
            <MetaItem icon={SwordsIcon} truncate className="max-w-40">
              Summoner Skirmish at the Piltover Hextech Guild
            </MetaItem>
          </div>
        </DemoRow>
      </DemoGroup>

      <DemoGroup
        {...GROUPS.segmentedBar}
        hint="Segments sized by their share of the summed values; zero segments drop out and an all-zero bar renders nothing. A segment without color or className is a gap."
      >
        <DemoRow
          label="tooltips"
          hint="Hover a segment; each is an image named by its label."
          className="block"
        >
          <SegmentedBar
            tooltips
            className="h-2.5 max-w-md"
            segments={[
              { key: "fury", value: 18, color: "var(--chart-4)", label: "Fury: 18" },
              { key: "calm", value: 12, color: "var(--chart-2)", label: "Calm: 12" },
              { key: "mind", value: 6, color: "var(--chart-1)", label: "Mind: 6" },
            ]}
          />
        </DemoRow>
        <DemoRow label="gap segment" hint="The missing share stays empty." className="block">
          <SegmentedBar
            className="bg-muted h-1.5 max-w-md"
            segments={[
              { key: "owned", value: 30, className: "bg-success" },
              { key: "borrowed", value: 4, className: "bg-violet" },
              { key: "missing", value: 6 },
            ]}
          />
        </DemoRow>
        <DemoRow label="content" hint="Text inside each segment." className="block">
          <SegmentedBar
            className="border-border/50 h-8 max-w-md rounded-md border text-xs font-medium"
            segments={[
              { key: "common", value: 7, className: "bg-muted", children: "Common 7" },
              { key: "uncommon", value: 3, className: "bg-chart-2/40", children: "Uncommon 3" },
              { key: "rare", value: 1, className: "bg-chart-1/50", children: "1" },
            ]}
          />
        </DemoRow>
      </DemoGroup>
    </DemoSection>
  );
}

function PagerDemo({ totalPages }: { totalPages: number }) {
  const [page, setPage] = useState(1);
  return (
    <div className="flex flex-col items-center gap-1.5">
      <Pager page={page} totalPages={totalPages} onPageChange={setPage} label="Demo pages" />
      <p className="text-muted-foreground text-2xs font-mono">{`page ${page} of ${totalPages}`}</p>
    </div>
  );
}
