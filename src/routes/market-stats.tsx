import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Download, Printer } from "lucide-react";
import { AgentHeader } from "@/components/agent-page";
import { CopyButton } from "@/components/copy-button";
import { EmptyState } from "@/components/empty-state";
import { SegmentedControl } from "@/components/segmented-control";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { useAuth } from "@/hooks/use-auth";
import {
  getPublicMarketStatsReports,
  type MarketStatsReport,
  type MarketSocialGraphic,
} from "@/lib/market-stats.functions";

export const Route = createFileRoute("/market-stats")({
  component: MarketStatsPage,
  head: () => ({
    meta: [
      { title: "Market stats — MSREG Hub" },
      {
        name: "description",
        content:
          "Monthly MLS market statistics, executive summaries, downloadable PDF reports, and ready-to-post social media graphic kits for agents across Lake of the Ozarks, Phelps County, Pulaski County.",
      },
    ],
  }),
});

const LAKE_BREAKDOWN_MONTH = "September 2026";
const LAKE_BREAKDOWN = [
  {
    category: "Residential / Villa / Townhome",
    medianPrice: "$357,000",
    avgPrice: "$576,113",
    soldCount: "157",
    volume: "$90,449,805",
    newListings: "315",
    dom: "46",
    listToSell: "95.79%",
  },
  {
    category: "Condo / Timeshare",
    medianPrice: "$304,000",
    avgPrice: "$347,454",
    soldCount: "70",
    volume: "$24,321,750",
    newListings: "116",
    dom: "78",
    listToSell: "96.68%",
  },
  {
    category: "Lots & Land / Acreage",
    medianPrice: "$42,500",
    avgPrice: "$86,019",
    soldCount: "33",
    volume: "$2,838,622",
    newListings: "164",
    dom: "141",
    listToSell: "89.81%",
  },
  {
    category: "Commercial / Business",
    medianPrice: "$225,000",
    avgPrice: "$350,400",
    soldCount: "5",
    volume: "$1,752,000",
    newListings: "28",
    dom: "147",
    listToSell: "80.83%",
  },
  {
    category: "All types",
    medianPrice: "$295,000",
    avgPrice: "$450,494",
    soldCount: "267",
    volume: "$120,281,927",
    newListings: "634",
    dom: "69",
    listToSell: "94.92%",
  },
];

function MarketStatsPage() {
  const { user } = useAuth();
  const [selectedReportId, setSelectedReportId] = useState<string | null>(null);
  const [previewGraphic, setPreviewGraphic] = useState<MarketSocialGraphic | null>(null);

  const { data: reports = [], isLoading } = useQuery({
    queryKey: ["public-market-stats-reports"],
    queryFn: () => getPublicMarketStatsReports(),
    staleTime: 60_000,
  });

  // Set default selected report to latest (first in list)
  const activeReport: MarketStatsReport | null = useMemo(() => {
    if (!reports || reports.length === 0) return null;
    if (selectedReportId) {
      const found = reports.find((r) => r.id === selectedReportId);
      if (found) return found;
    }
    return reports[0];
  }, [reports, selectedReportId]);

  // These category figures were typed in from the September 2026 lake report, so
  // they only belong beside that report
  const showLakeBreakdown =
    activeReport?.month === LAKE_BREAKDOWN_MONTH &&
    [activeReport.area, activeReport.title].some((t) =>
      t?.toLowerCase().includes("lake of the ozarks"),
    );

  const downloadFile = (url: string, filename: string) => {
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.target = "_blank";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const saveGraphic = (graphic: MarketSocialGraphic) =>
    downloadFile(
      graphic.imageUrl,
      `${activeReport?.month}_${graphic.title.replace(/[^a-zA-Z0-9]/g, "_")}.jpg`,
    );

  const m = activeReport?.metrics;
  // A figure missing from the report is left out, never filled in with a guess
  const figures = [
    { label: "Median sale price", value: m?.medianSalePrice, change: m?.medianPriceChange },
    { label: "Average days on market", value: m?.avgDaysOnMarket, change: m?.domChange },
    { label: "Active or new listings", value: m?.activeInventory, change: m?.inventoryChange },
    { label: "Closed sales", value: m?.closedSales, change: m?.closedSalesChange },
    { label: "Sale price vs. list price", value: m?.listToSaleRatio },
    { label: "Months of supply", value: m?.monthsSupply },
    ...(m?.customHighlights ?? []).map((h) => ({
      label: h.label,
      value: h.value,
      change: h.change,
    })),
  ].filter((f) => f.value && /\d/.test(f.value));

  return (
    <div className="min-h-screen bg-background pb-16 text-foreground">
      <AgentHeader
        title="Market stats"
        actions={
          <>
            {user && (
              <Button asChild variant="ghost" className="hidden sm:inline-flex">
                <Link to="/toolbox">Manage reports</Link>
              </Button>
            )}
            {activeReport?.pdfUrl ? (
              <Button
                onClick={() =>
                  downloadFile(
                    activeReport.pdfUrl!,
                    activeReport.pdfName || `${activeReport.month}_MLS_Report.pdf`,
                  )
                }
              >
                <Download aria-hidden /> Report PDF
              </Button>
            ) : (
              activeReport && (
                <Button variant="outline" onClick={() => window.print()}>
                  <Printer aria-hidden /> Print
                </Button>
              )
            )}
          </>
        }
      />

      <main className="mx-auto max-w-6xl px-4 pt-6 sm:px-6 sm:pt-8">
        {isLoading ? (
          <div role="status" aria-label="Loading market stats" className="space-y-6">
            <Skeleton className="h-9 w-80 max-w-full" />
            <Skeleton className="h-8 w-64" />
            <Skeleton className="h-40 w-full" />
          </div>
        ) : !activeReport ? (
          <EmptyState
            title="No reports yet"
            description="Marketing posts a new report for each area once the month's MLS numbers are out."
          />
        ) : (
          <div className="space-y-12">
            <div>
              <SegmentedControl
                label="Market area"
                value={activeReport.id}
                onChange={setSelectedReportId}
                options={reports.map((r) => ({
                  value: r.id,
                  label: r.title?.toLowerCase().includes("lake of the ozarks")
                    ? "Lake of the Ozarks"
                    : (r.area?.replace(/\s*\(.*?\)/, "") ?? r.title),
                }))}
              />
              <h1 className="mt-6 text-3xl font-semibold leading-tight">{activeReport.month}</h1>
              <p className="mt-1 text-sm text-text-secondary">{activeReport.area}</p>

              <dl className="mt-7 grid grid-cols-2 gap-x-6 gap-y-7 lg:grid-cols-4">
                {figures.map((f) => (
                  <div key={f.label}>
                    <dt className="text-sm text-text-secondary">{f.label}</dt>
                    <dd className="mt-1 text-2xl font-semibold leading-tight tabular-nums">
                      {f.value}
                    </dd>
                    {f.change && (
                      <dd className="mt-0.5 text-sm text-muted-foreground">{f.change}</dd>
                    )}
                  </div>
                ))}
              </dl>
            </div>

            {activeReport.summaryNotes && (
              <section>
                <div className="flex items-center justify-between gap-3">
                  <h2 className="text-lg font-semibold">What to tell clients</h2>
                  <CopyButton text={activeReport.summaryNotes} />
                </div>
                <p className="mt-2 max-w-[70ch] whitespace-pre-wrap text-base leading-relaxed text-text-secondary">
                  {activeReport.summaryNotes}
                </p>
              </section>
            )}

            {showLakeBreakdown && (
              <section>
                <h2 className="mb-3 text-lg font-semibold">By property type</h2>
                <div className="overflow-x-auto rounded-lg border border-border bg-surface-1">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Type</TableHead>
                        <TableHead className="text-right">Sold</TableHead>
                        <TableHead className="text-right">Median price</TableHead>
                        <TableHead className="text-right">Average price</TableHead>
                        <TableHead className="text-right">Volume</TableHead>
                        <TableHead className="text-right">New listings</TableHead>
                        <TableHead className="text-right">Days on market</TableHead>
                        <TableHead className="text-right">Of list price</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {LAKE_BREAKDOWN.map((row, i) => (
                        <TableRow
                          key={row.category}
                          className={cn(
                            "whitespace-nowrap tabular-nums",
                            i === LAKE_BREAKDOWN.length - 1 && "font-semibold",
                          )}
                        >
                          <TableCell>{row.category}</TableCell>
                          <TableCell className="text-right">{row.soldCount}</TableCell>
                          <TableCell className="text-right">{row.medianPrice}</TableCell>
                          <TableCell className="text-right">{row.avgPrice}</TableCell>
                          <TableCell className="text-right">{row.volume}</TableCell>
                          <TableCell className="text-right">{row.newListings}</TableCell>
                          <TableCell className="text-right">{row.dom}</TableCell>
                          <TableCell className="text-right">{row.listToSell}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </section>
            )}

            <section>
              <h2 className="text-lg font-semibold">Graphics to post</h2>
              {activeReport.graphics?.length ? (
                <div className="mt-4 grid grid-cols-1 gap-x-6 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
                  {activeReport.graphics.map((graphic, idx) => (
                    <article key={graphic.id || idx} className="flex flex-col">
                      <button
                        type="button"
                        onClick={() => setPreviewGraphic(graphic)}
                        aria-label={`View ${graphic.title} full size`}
                        className="cursor-zoom-in overflow-hidden rounded-lg bg-surface-2"
                      >
                        <img
                          src={graphic.imageUrl}
                          alt=""
                          loading="lazy"
                          className="aspect-square w-full object-cover"
                        />
                      </button>
                      <h3 className="mt-3 text-sm font-semibold leading-snug">{graphic.title}</h3>
                      {graphic.caption && (
                        <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">
                          {graphic.caption}
                        </p>
                      )}
                      <div className="mt-3 flex flex-wrap gap-2">
                        <Button size="sm" variant="outline" onClick={() => saveGraphic(graphic)}>
                          <Download aria-hidden /> Download
                        </Button>
                        {graphic.caption && (
                          <CopyButton text={graphic.caption} label="Copy caption" variant="ghost" />
                        )}
                      </div>
                    </article>
                  ))}
                </div>
              ) : (
                <p className="mt-2 text-sm text-text-secondary">
                  Marketing hasn't added graphics for this area yet.
                </p>
              )}
            </section>
          </div>
        )}
      </main>

      <Dialog open={!!previewGraphic} onOpenChange={(open) => !open && setPreviewGraphic(null)}>
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle>{previewGraphic?.title}</DialogTitle>
            <DialogDescription className="whitespace-pre-wrap">
              {previewGraphic?.caption}
            </DialogDescription>
          </DialogHeader>
          {previewGraphic && (
            <>
              <img
                src={previewGraphic.imageUrl}
                alt={previewGraphic.title}
                className="mx-auto max-h-[60vh] w-auto rounded-md object-contain"
              />
              <DialogFooter className="gap-2">
                {previewGraphic.caption && (
                  <CopyButton text={previewGraphic.caption} label="Copy caption" size="default" />
                )}
                <Button onClick={() => saveGraphic(previewGraphic)}>
                  <Download aria-hidden /> Download
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
