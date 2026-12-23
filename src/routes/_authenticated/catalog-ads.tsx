/* eslint-disable @typescript-eslint/no-explicit-any */
import { createFileRoute } from "@tanstack/react-router";
import { PageHeader } from "@/components/page-header";
import { useState, useMemo } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useAuth } from "@/hooks/use-auth";
import {
  RefreshCw,
  Copy,
  Check,
  ExternalLink,
  AlertTriangle,
  CheckCircle2,
  Home,
  Trees,
  Search,
  History,
  TrendingDown,
  Layers,
  Image as ImageIcon,
  Loader2,
} from "lucide-react";
import {
  getMetaCatalogStats,
  getMetaCatalogListings,
  toggleListingExclusion,
  triggerManualCatalogSync,
  getMetaSyncHistory,
} from "@/lib/meta-catalog.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Card } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { toast } from "sonner";
import { format, formatDistanceToNow } from "date-fns";

export const Route = createFileRoute("/_authenticated/catalog-ads")({
  component: CatalogAdsPage,
  head: () => ({
    meta: [
      { title: "Catalog ads — MSREG Hub" },
      {
        name: "description",
        content: "Automated Meta Commerce Home Listings feed management from Ruuster MLS inventory.",
      },
    ],
  }),
});

type FilterType = "all" | "residential" | "land" | "reduced" | "missing";

function CatalogAdsPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  const [activeFilter, setActiveFilter] = useState<FilterType>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [isCopied, setIsCopied] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);

  const handleCopyId = (id: string) => {
    navigator.clipboard.writeText(id);
    setCopiedId(id);
    toast.success(`Copied Ruuster ID: ${id}`);
    setTimeout(() => setCopiedId(null), 2000);
  };

  // Server functions
  const fetchStats = useServerFn(getMetaCatalogStats);
  const fetchListings = useServerFn(getMetaCatalogListings);
  const toggleExclusionFn = useServerFn(toggleListingExclusion);
  const triggerSyncFn = useServerFn(triggerManualCatalogSync);
  const fetchHistoryFn = useServerFn(getMetaSyncHistory);

  // 1. Stats Query
  const { data: stats, isLoading: isStatsLoading } = useQuery({
    queryKey: ["meta-catalog-stats"],
    queryFn: () => fetchStats(),
    refetchInterval: 30000,
  });

  // 2. Listings Query
  const { data: listings = [], isLoading: isListingsLoading, isRefetching } = useQuery({
    queryKey: ["meta-catalog-listings", activeFilter, searchQuery],
    queryFn: () =>
      fetchListings({
        data: {
          filter: activeFilter,
          search: searchQuery,
          limit: 200,
        },
      }),
  });

  // 3. Sync History Query
  const { data: syncHistory = [], isLoading: isHistoryLoading } = useQuery({
    queryKey: ["meta-catalog-history"],
    queryFn: () => fetchHistoryFn(),
    enabled: isHistoryOpen,
  });

  // 4. Manual Sync Mutation
  const syncMutation = useMutation({
    mutationFn: () => triggerSyncFn(),
    onMutate: () => {
      toast.info("Starting sync with Ruuster MLS listings...");
    },
    onSuccess: (res: any) => {
      if (res.success) {
        toast.success(res.message || "Catalog successfully synced with Ruuster MLS!");
      } else {
        toast.error(res.message || "Sync finished with issues. Check sync history.");
      }
      queryClient.invalidateQueries({ queryKey: ["meta-catalog-stats"] });
      queryClient.invalidateQueries({ queryKey: ["meta-catalog-listings"] });
      queryClient.invalidateQueries({ queryKey: ["meta-catalog-history"] });
    },
    onError: (err: any) => {
      queryClient.invalidateQueries({ queryKey: ["meta-catalog-stats"] });
      queryClient.invalidateQueries({ queryKey: ["meta-catalog-listings"] });
      queryClient.invalidateQueries({ queryKey: ["meta-catalog-history"] });

      if (
        err.message?.toLowerCase().includes("timeout") ||
        err.message?.toLowerCase().includes("inactivity")
      ) {
        toast.info("Sync is running in the background. Refreshing listings now...");
        setTimeout(() => {
          queryClient.invalidateQueries({ queryKey: ["meta-catalog-stats"] });
          queryClient.invalidateQueries({ queryKey: ["meta-catalog-listings"] });
        }, 3000);
      } else {
        toast.error(`Sync error: ${err.message}`);
      }
    },
  });

  // 5. Toggle Exclusion Mutation
  const toggleMutation = useMutation({
    mutationFn: ({ id, excluded }: { id: string; excluded: boolean }) =>
      toggleExclusionFn({ data: { id, excluded } }),
    onMutate: async ({ id, excluded }) => {
      await queryClient.cancelQueries({ queryKey: ["meta-catalog-listings"] });
      const previous = queryClient.getQueryData(["meta-catalog-listings", activeFilter, searchQuery]);

      queryClient.setQueryData(
        ["meta-catalog-listings", activeFilter, searchQuery],
        (old: any[] = []) =>
          old.map((item) => (item.id === id ? { ...item, excluded } : item)),
      );

      return { previous };
    },
    onSuccess: (_, variables) => {
      toast.success(
        variables.excluded
          ? "Listing excluded from Meta catalog ads."
          : "Listing added back into Meta catalog feed.",
      );
      queryClient.invalidateQueries({ queryKey: ["meta-catalog-stats"] });
    },
    onError: (err: any, _, context) => {
      if (context?.previous) {
        queryClient.setQueryData(
          ["meta-catalog-listings", activeFilter, searchQuery],
          context.previous,
        );
      }
      toast.error(`Failed to update listing: ${err.message}`);
    },
  });

  // Resolved public feed URL
  const feedUrl = useMemo(() => {
    if (typeof window !== "undefined") {
      return `${window.location.origin}/feeds/meta-listings.xml`;
    }
    return "https://mattsmithrealestategroup.com/feeds/meta-listings.xml";
  }, []);

  const handleCopyFeedUrl = () => {
    navigator.clipboard.writeText(feedUrl);
    setIsCopied(true);
    toast.success("Feed URL copied to clipboard!");
    setTimeout(() => setIsCopied(false), 2500);
  };

  return (
    <div className="mx-auto max-w-7xl space-y-6 p-4 sm:p-6 lg:p-8">
      <PageHeader
        title="Catalog ads"
        description="Sends our MLS listings to Meta for Facebook and Instagram ads. Runs every morning."
        actions={
        <div className="flex items-center gap-3">
          <Button
            variant="outline"
            size="sm"
            onClick={() => setIsHistoryOpen(true)}
            className="border-border hover:bg-surface-2 text-xs font-semibold gap-1.5"
          >
            <History className="h-4 w-4 text-muted-foreground" />
            <span>Sync history</span>
          </Button>

          <Button
            size="sm"
            onClick={() => syncMutation.mutate()}
            disabled={syncMutation.isPending}
            className="bg-primary text-primary-foreground font-semibold hover:bg-primary-hover transition-colors text-xs gap-2"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${syncMutation.isPending ? "animate-spin" : ""}`} />
            <span>{syncMutation.isPending ? "Syncing MLS..." : "Sync now"}</span>
          </Button>
        </div>
        }
      />

      {/* ─── Feed URL Card ─── */}
      <Card className="bg-surface-1 border-border overflow-hidden">
        <div className="p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-sm font-semibold">Feed address for Meta</h2>
            <p className="text-xs text-muted-foreground">
              Paste it into Commerce Manager under Data sources, Data feed, Scheduled feed.
            </p>
          </div>

          <div className="flex items-center gap-2 max-w-xl w-full md:w-auto">
            <div className="flex-1 md:w-96 px-3 py-2 rounded-lg bg-surface-2 text-xs tabular-nums text-muted-foreground truncate select-all">
              {feedUrl}
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={handleCopyFeedUrl}
              className="gap-1.5 text-xs font-semibold shrink-0 border-border hover:bg-surface-2"
            >
              {isCopied ? <Check className="h-3.5 w-3.5 text-success" /> : <Copy className="h-3.5 w-3.5" />}
              <span>{isCopied ? "Copied" : "Copy"}</span>
            </Button>
            <a
              href={feedUrl}
              target="_blank"
              rel="noreferrer"
              className="p-2 rounded-lg border border-border hover:bg-surface-2 text-muted-foreground hover:text-foreground transition-colors shrink-0"
              title="Open raw XML feed in new tab"
            >
              <ExternalLink className="h-4 w-4" />
            </a>
          </div>
        </div>
      </Card>

      <p className="text-sm text-text-secondary">
        {isStatsLoading ? (
          "Checking the feed…"
        ) : (
          <>
            {stats?.inFeed ?? 0} of {stats?.totalActive ?? 0} active listings are in the feed.{" "}
            {stats?.lastRun
              ? `Last synced ${formatDistanceToNow(new Date(stats.lastRun.runTime), { addSuffix: true })}.`
              : "It hasn't synced yet."}
            {stats?.lastRun?.hasErrors && (
              <span className="text-danger"> The last sync had errors, see Sync history.</span>
            )}
          </>
        )}
      </p>

      {/* ─── Filter Pills & Search ─── */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2">
        {/* Filter Pills */}
        <div className="flex flex-wrap items-center gap-1.5 p-1 rounded-lg bg-surface-1 border border-border">
          <button
            onClick={() => setActiveFilter("all")}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
              activeFilter === "all"
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:text-foreground hover:bg-surface-2"
            }`}
          >
            All listings
          </button>
          <button
            onClick={() => setActiveFilter("residential")}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors flex items-center gap-1.5 ${
              activeFilter === "residential"
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:text-foreground hover:bg-surface-2"
            }`}
          >
            <Home className="h-3.5 w-3.5" />
            <span>Residential</span>
          </button>
          <button
            onClick={() => setActiveFilter("land")}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors flex items-center gap-1.5 ${
              activeFilter === "land"
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:text-foreground hover:bg-surface-2"
            }`}
          >
            <Trees className="h-3.5 w-3.5" />
            <span>Land</span>
          </button>
          <button
            onClick={() => setActiveFilter("reduced")}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors flex items-center gap-1.5 ${
              activeFilter === "reduced"
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:text-foreground hover:bg-surface-2"
            }`}
          >
            <TrendingDown className="h-3.5 w-3.5 text-success" />
            <span>Price reduced</span>
          </button>
          <button
            onClick={() => setActiveFilter("missing")}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors flex items-center gap-1.5 ${
              activeFilter === "missing"
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:text-foreground hover:bg-surface-2"
            }`}
          >
            <AlertTriangle className="h-3.5 w-3.5 text-danger" />
            <span>Missing data</span>
          </button>
        </div>

        {/* Search Input */}
        <div className="relative w-full sm:w-72">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
          <Input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search address, city, MLS #..."
            className="pl-8 text-xs h-9"
          />
        </div>
      </div>

      {/* ─── Listings Table ─── */}
      <Card className="bg-surface-1 border-border overflow-hidden">
        <div className="overflow-x-auto">
          <Table>
            <TableHeader className="bg-surface-2">
              <TableRow className="border-border hover:bg-transparent">
                <TableHead className="w-16 text-xs font-semibold text-foreground">Photo</TableHead>
                <TableHead className="text-xs font-semibold text-foreground">Address, MLS &amp; feed ID</TableHead>
                <TableHead className="text-xs font-semibold text-foreground">Price</TableHead>
                <TableHead className="text-xs font-semibold text-foreground">Beds / baths / sqft</TableHead>
                <TableHead className="text-xs font-semibold text-foreground">Type &amp; label</TableHead>
                <TableHead className="text-xs font-semibold text-foreground">Feed status</TableHead>
                <TableHead className="text-right text-xs font-semibold text-foreground">Exclude</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isListingsLoading ? (
                <TableRow>
                  <TableCell colSpan={7} className="h-48 text-center text-muted-foreground">
                    <div className="inline-flex flex-col items-center gap-2">
                      <Loader2 className="h-6 w-6 animate-spin text-accent" />
                      <span className="text-xs">Loading listings catalog...</span>
                    </div>
                  </TableCell>
                </TableRow>
              ) : listings.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={7} className="h-48 text-center text-muted-foreground">
                    <div className="inline-flex flex-col items-center gap-2">
                      <Layers className="h-8 w-8 text-muted-foreground" />
                      <div className="font-semibold text-foreground text-sm">No listings found</div>
                      <p className="text-xs max-w-sm">
                        {stats?.totalActive === 0
                          ? "The database has not been synced yet. Click 'Sync now' above to load listings from Ruuster."
                          : "No listings matched your active filter or search query."}
                      </p>
                      {stats?.totalActive === 0 && (
                        <Button
                          size="sm"
                          onClick={() => syncMutation.mutate()}
                          disabled={syncMutation.isPending}
                          className="bg-primary text-primary-foreground text-xs font-semibold mt-2"
                        >
                          Run first sync now
                        </Button>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              ) : (
                listings.map((item: any) => {
                  const hasReduction = item.old_price && item.price && item.old_price > item.price;
                  const isLand = (item.property_type || "").toLowerCase() === "land";
                  const primaryPhoto =
                    Array.isArray(item.images) && item.images.length > 0 ? item.images[0] : null;
                  const missingFields: string[] = Array.isArray(item.missing_fields)
                    ? item.missing_fields
                    : [];

                  return (
                    <TableRow
                      key={item.id}
                      className={`border-border transition-colors ${
                        item.excluded ? "opacity-60 bg-surface-2" : "hover:bg-surface-2"
                      }`}
                    >
                      {/* Photo Thumbnail */}
                      <TableCell className="py-2.5">
                        <div className="relative h-12 w-16 rounded-md overflow-hidden bg-surface-2 shrink-0">
                          {primaryPhoto ? (
                            <img
                              src={primaryPhoto}
                              alt={item.first_address || "Listing"}
                              className="h-full w-full object-cover"
                              loading="lazy"
                            />
                          ) : (
                            <div className="h-full w-full flex items-center justify-center text-muted-foreground">
                              <ImageIcon className="h-5 w-5" />
                            </div>
                          )}
                          {Array.isArray(item.images) && item.images.length > 0 && (
                            <span className="absolute bottom-0.5 right-0.5 bg-black/70 text-xs tabular-nums px-1 py-0.2 rounded text-white">
                              {item.images.length}
                            </span>
                          )}
                        </div>
                      </TableCell>

                      {/* Address, MLS & Ruuster Feed ID */}
                      <TableCell className="py-2.5">
                        <div className="space-y-1">
                          <div className="flex items-center gap-1.5">
                            <span className="font-semibold text-foreground text-xs leading-snug">
                              {item.first_address || "Unspecified Address"}
                            </span>
                            <a
                              href={`https://mattsmithrealestategroup.com/featured-listings/?propertyId=${item.id}`}
                              target="_blank"
                              rel="noreferrer"
                              className="text-muted-foreground hover:text-accent transition-colors inline-flex items-center"
                              title="View on public website"
                            >
                              <ExternalLink className="h-3 w-3" />
                            </a>
                          </div>
                          <div className="text-xs text-muted-foreground flex items-center gap-2 flex-wrap">
                            <span>
                              {item.city}, {item.state} {item.zip}
                            </span>
                            <span className="text-border">•</span>
                            <span className="tabular-nums text-accent font-medium">MLS #{item.listing_number}</span>
                          </div>
                          <div className="flex items-center gap-1.5 pt-0.5">
                            <span className="text-xs text-muted-foreground tabular-nums flex items-center gap-1">
                              Feed ID: <span className="text-foreground font-semibold">{item.id}</span>
                            </span>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleCopyId(item.id);
                              }}
                              className="p-1 rounded hover:bg-surface-2 text-muted-foreground hover:text-accent transition-colors inline-flex items-center"
                              title="Copy Ruuster UUID (feed ID)"
                            >
                              {copiedId === item.id ? (
                                <Check className="h-3 w-3 text-success" />
                              ) : (
                                <Copy className="h-3 w-3" />
                              )}
                            </button>
                          </div>
                        </div>
                      </TableCell>

                      {/* Price */}
                      <TableCell className="py-2.5">
                        <div className="space-y-0.5">
                          <div className="font-semibold text-xs text-foreground">
                            ${Number(item.price || 0).toLocaleString()}
                          </div>
                          {hasReduction && (
                            <div className="text-xs text-danger line-through">
                              ${Number(item.old_price).toLocaleString()}
                            </div>
                          )}
                        </div>
                      </TableCell>

                      {/* Beds / Baths / Sqft */}
                      <TableCell className="py-2.5">
                        {isLand ? (
                          <div className="text-xs text-muted-foreground font-medium">
                            {item.lot_acres ? `${item.lot_acres} Acres` : "Lot / land"}
                          </div>
                        ) : (
                          <div className="text-xs text-foreground font-medium">
                            <span>{item.bedrooms ?? "—"} bd</span>
                            <span className="text-muted-foreground mx-1">/</span>
                            <span>{item.bathrooms ?? "—"} ba</span>
                            {item.sqft ? (
                              <>
                                <span className="text-muted-foreground mx-1">/</span>
                                <span className="text-muted-foreground">
                                  {Number(item.sqft).toLocaleString()} sqft
                                </span>
                              </>
                            ) : null}
                          </div>
                        )}
                      </TableCell>

                      {/* Type & Label */}
                      <TableCell className="py-2.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge
                            variant="outline"
                            className={`text-xs font-semibold ${
                              isLand
                                ? "bg-success-subtle text-success border-success-line"
                                : "bg-info-subtle text-info border-info-line"
                            }`}
                          >
                            {item.property_type || "Residential"}
                          </Badge>
                          {item.label && (
                            <Badge
                              variant="outline"
                              className={`text-xs ${
                                item.label.toLowerCase().includes("reduced") ||
                                item.label.toLowerCase().includes("price")
                                  ? "bg-warning-subtle text-warning border-warning-line"
                                  : "bg-surface-2 text-muted-foreground border-border"
                              }`}
                            >
                              {item.label}
                            </Badge>
                          )}
                        </div>
                      </TableCell>

                      {/* Feed Status & Missing Warnings */}
                      <TableCell className="py-2.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {item.excluded ? (
                            <Badge variant="outline" className="text-xs bg-danger-subtle text-danger border-danger-line">
                              Excluded
                            </Badge>
                          ) : (
                            <Badge variant="outline" className="text-xs bg-success-subtle text-success border-success-line">
                              In feed
                            </Badge>
                          )}

                          {missingFields.length > 0 && (
                            <Badge
                              variant="outline"
                              className="text-xs bg-warning-subtle text-warning border-warning-line flex items-center gap-1"
                              title={`Missing: ${missingFields.join(", ")}`}
                            >
                              <AlertTriangle className="h-2.5 w-2.5" />
                              <span>{missingFields.length} missing</span>
                            </Badge>
                          )}
                        </div>
                      </TableCell>

                      {/* Exclude Toggle */}
                      <TableCell className="py-2.5 text-right">
                        <div className="flex items-center justify-end gap-2">
                          <Switch
                            checked={!item.excluded}
                            onCheckedChange={(checked) =>
                              toggleMutation.mutate({
                                id: item.id,
                                excluded: !checked,
                              })
                            }
                            aria-label="Toggle inclusion in Meta feed"
                          />
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </div>
      </Card>

      {/* ─── Sync History Modal ─── */}
      <Dialog open={isHistoryOpen} onOpenChange={setIsHistoryOpen}>
        <DialogContent className="max-w-lg bg-surface-1 border-border">
          <DialogHeader>
            <DialogTitle className="text-base font-semibold text-foreground flex items-center gap-2">
              <History className="h-4 w-4 text-muted-foreground" />
              <span>Catalog sync runs history</span>
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Past runs of the automated 5:00 AM CT scheduled sync and manual triggers.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 pt-2 max-h-96 overflow-y-auto">
            {isHistoryLoading ? (
              <div className="py-8 text-center text-muted-foreground text-xs flex flex-col items-center gap-2">
                <Loader2 className="h-5 w-5 animate-spin text-accent" />
                <span>Loading sync history...</span>
              </div>
            ) : syncHistory.length === 0 ? (
              <div className="py-8 text-center text-muted-foreground text-xs">
                No sync runs recorded yet.
              </div>
            ) : (
              syncHistory.map((run: any) => {
                const hasErrors = Array.isArray(run.errors) && run.errors.length > 0;
                return (
                  <div
                    key={run.id}
                    className="p-3 rounded-lg bg-surface-2 flex items-start justify-between gap-3 text-xs"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        {hasErrors ? (
                          <AlertTriangle className="h-3.5 w-3.5 text-danger shrink-0" />
                        ) : (
                          <CheckCircle2 className="h-3.5 w-3.5 text-success shrink-0" />
                        )}
                        <span className="font-semibold text-foreground">
                          {format(new Date(run.run_time), "MMM d, yyyy h:mm:ss a")}
                        </span>
                      </div>
                      <div className="text-muted-foreground text-xs pl-5.5">
                        Listings returned: <strong className="text-foreground">{run.listing_count}</strong>
                      </div>
                      {hasErrors && (
                        <div className="pl-5.5 pt-1 text-danger tabular-nums text-xs space-y-0.5">
                          {run.errors.map((err: string, i: number) => (
                            <div key={i}>• {err}</div>
                          ))}
                        </div>
                      )}
                    </div>

                    <Badge
                      variant="outline"
                      className={`text-xs shrink-0 ${
                        hasErrors
                          ? "bg-danger-subtle text-danger border-danger-line"
                          : "bg-success-subtle text-success border-success-line"
                      }`}
                    >
                      {hasErrors ? "Errors" : "Success"}
                    </Badge>
                  </div>
                );
              })
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
