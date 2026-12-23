import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { toast } from "sonner";
import { cn, getGoogleDrivePreviewUrl, parseImageSettings } from "@/lib/utils";
import { isImageUrl } from "@/lib/sanitize-filename";
import { DownloadPhotosButton } from "@/components/download-photos-button";
import {
  verifyToolboxCode,
  listPublicListings,
  getPublicListing,
  listPublicBrand,
  listPublicEdu,
  getPublicEdu,
  listPublicOpenHouses,
  getPublicOpenHouse,
  listPublicBrandedAgents,
  listPublicAgentBrandedContent,
} from "@/lib/toolbox-public.functions";
import { SpecialEventsAgentView } from "@/components/special-events-agent-view";
import { AccessGate, AgentHeader, LockButton } from "@/components/agent-page";
import { SegmentedControl } from "@/components/segmented-control";
import {
  Search,
  Download,
  Copy,
  ExternalLink,
  ArrowLeft,
  X,
  Image as ImageIcon,
  FileText,
  Video as VideoIcon,
  Home,
  Loader2,
  Package,
  User,
  QrCode,
  Check,
  Sparkles,
  GraduationCap,
  TrendingUp,
  Users,
  Key,
  MessageSquareQuote,
  Palette,
  Play,
} from "lucide-react";

export const Route = createFileRoute("/agent-toolbox")({
  ssr: false,
  component: PublicToolboxPage,
  head: () => ({
    meta: [
      { title: "Marketing materials — MSREG Hub" },
      { name: "robots", content: "noindex, nofollow, noarchive, nosnippet" },
      { name: "googlebot", content: "noindex, nofollow" },
      { name: "description", content: "Private MSREG agent toolbox." },
    ],
  }),
});

const STORAGE_KEY = "msreg-toolbox-token";

const STATUS_LABEL: Record<string, string> = {
  active: "Active",
  coming_soon: "Coming soon",
  sold: "Sold",
};
const STATUS_CLASS: Record<string, string> = {
  active:
    "bg-success-subtle text-success border-success-line text-xs font-medium px-2 py-0.5",
  coming_soon:
    "bg-warning-subtle text-warning border-warning-line text-xs font-medium px-2 py-0.5",
  sold: "bg-danger-subtle text-danger border-danger-line text-xs font-medium px-2 py-0.5",
};
const OH_STATUS_LABEL: Record<string, string> = { upcoming: "Upcoming", past: "Past" };
const OH_STATUS_CLASS: Record<string, string> = {
  upcoming:
    "bg-success-subtle text-success border-success-line text-xs font-medium px-2 py-0.5",
  past: "bg-surface-2 text-muted-foreground border-border text-xs font-medium px-2 py-0.5",
};
function fmtDateTime(iso: string | null) {
  if (!iso) return "";
  try {
    return new Date(iso).toLocaleString(undefined, {
      weekday: "short",
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });
  } catch {
    return "";
  }
}

function PublicToolboxPage() {
  const [token, setToken] = useState<string | null>(null);

  useEffect(() => {
    try {
      const t = localStorage.getItem(STORAGE_KEY);
      if (t) setToken(t);
    } catch {}
  }, []);

  if (!token)
    return (
      <Gate
        onUnlock={(t) => {
          try {
            localStorage.setItem(STORAGE_KEY, t);
          } catch {}
          setToken(t);
        }}
      />
    );
  return (
    <Toolbox
      token={token}
      onLock={() => {
        try {
          localStorage.removeItem(STORAGE_KEY);
        } catch {}
        setToken(null);
      }}
    />
  );
}

/* -------- Access gate -------- */

function Gate({ onUnlock }: { onUnlock: (token: string) => void }) {
  const verifyCode = useServerFn(verifyToolboxCode);
  return (
    <AccessGate
      title="Agent toolbox"
      description="Listing photos, graphics, brand files and event RSVPs."
      submitLabel="Continue"
      onSubmit={async (code) => {
        const { token } = await verifyCode({ data: { code } });
        onUnlock(token);
      }}
    />
  );
}

/* -------- Main toolbox -------- */

function Toolbox({ token, onLock }: { token: string; onLock: () => void }) {
  const [tab, setTab] = useState(() => {
    if (typeof window !== "undefined") {
      const p = new URLSearchParams(window.location.search).get("tab");
      if (p === "events" || p === "special-events") return "events";
      if (p && ["listings", "open_houses", "events", "brand", "edu", "branded"].includes(p)) return p;
    }
    return "listings";
  });
  const [openListing, setOpenListing] = useState<string | null>(null);
  const [openOpenHouse, setOpenOpenHouse] = useState<string | null>(null);
  const [openEdu, setOpenEdu] = useState<string | null>(null);

  // Synchronize tab changes to URL search query for easy sharing and bookmarking
  const handleTabChange = (newTab: string) => {
    setTab(newTab);
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      url.searchParams.set("tab", newTab);
      window.history.replaceState({}, "", url.toString());
    }
  };

  return (
    <div className="relative min-h-screen bg-background overflow-x-hidden">
      

      

      <AgentHeader title="Marketing materials" width="max-w-5xl" actions={<LockButton onLock={onLock} />} />

      <main className="mx-auto max-w-5xl px-4 pt-6 sm:px-5 pb-[max(2rem,env(safe-area-inset-bottom))]">
        {openListing ? (
          <ListingView token={token} id={openListing} onBack={() => setOpenListing(null)} />
        ) : openOpenHouse ? (
          <OpenHouseView token={token} id={openOpenHouse} onBack={() => setOpenOpenHouse(null)} />
        ) : openEdu ? (
          <EducationDetailView token={token} id={openEdu} onBack={() => setOpenEdu(null)} />
        ) : (
          <Tabs value={tab} onValueChange={handleTabChange} className="w-full">
            <TabsList aria-label="Material types">
              <TabsTrigger value="listings">Listings</TabsTrigger>
              <TabsTrigger value="open_houses">Open houses</TabsTrigger>
              <TabsTrigger value="events">Events</TabsTrigger>
              <TabsTrigger value="brand">Logos and brand</TabsTrigger>
              <TabsTrigger value="edu">Education</TabsTrigger>
              <TabsTrigger value="branded">My branded files</TabsTrigger>
            </TabsList>
            <TabsContent value="listings" className="mt-4">
              <ListingsList token={token} onOpen={setOpenListing} />
            </TabsContent>
            <TabsContent value="open_houses" className="mt-4">
              <OpenHousesList token={token} onOpen={setOpenOpenHouse} />
            </TabsContent>
            <TabsContent value="events" className="mt-4">
              <SpecialEventsAgentView token={token} />
            </TabsContent>
            <TabsContent value="brand" className="mt-4">
              <BrandList token={token} />
            </TabsContent>
            <TabsContent value="edu" className="mt-4">
              <EduList token={token} onOpen={setOpenEdu} />
            </TabsContent>
            <TabsContent value="branded" className="mt-4">
              <AgentBrandedContentList token={token} />
            </TabsContent>
          </Tabs>
        )}
      </main>
    </div>
  );
}

/* -------- Listings -------- */

function ListingsList({ token, onOpen }: { token: string; onOpen: (id: string) => void }) {
  const [q, setQ] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "coming_soon" | "sold">("all");
  const fetchListings = useServerFn(listPublicListings);
  const { data, isLoading } = useQuery({
    queryKey: ["public-toolbox-listings", token],
    queryFn: () => fetchListings({ data: { token } }),
  });

  const allListings = (data?.listings ?? []) as any[];

  const counts = useMemo(() => {
    return {
      all: allListings.length,
      active: allListings.filter((l) => l.status === "active").length,
      coming_soon: allListings.filter((l) => l.status === "coming_soon").length,
      sold: allListings.filter((l) => l.status === "sold").length,
    };
  }, [allListings]);

  const filtered = useMemo(() => {
    let items = allListings;
    if (statusFilter !== "all") {
      items = items.filter((l) => l.status === statusFilter);
    }
    if (!q.trim()) return items;
    const s = q.toLowerCase();
    return items.filter(
      (l) => l.address?.toLowerCase().includes(s) || (l.agent_name ?? "").toLowerCase().includes(s),
    );
  }, [allListings, statusFilter, q]);

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row gap-2.5 items-stretch sm:items-center justify-between">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search by address or agent name…"
            className="pl-9 h-11 text-base"
          />
          {q && (
            <button
              onClick={() => setQ("")}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground text-xs"
            >
              Clear
            </button>
          )}
        </div>

        <SegmentedControl
          label="Status"
          value={statusFilter}
          onChange={setStatusFilter}
          options={[
            { value: "all", label: "All", count: counts.all },
            { value: "active", label: "Active", count: counts.active },
            { value: "coming_soon", label: "Coming soon", count: counts.coming_soon },
            { value: "sold", label: "Sold", count: counts.sold },
          ]}
        />
      </div>

      {isLoading ? (
        <div className="text-center text-muted-foreground text-sm py-10">Loading listings…</div>
      ) : filtered.length === 0 ? (
        <Card className="p-8 text-center text-sm text-muted-foreground border-dashed bg-surface-1">
          {q || statusFilter !== "all"
            ? "No listings match your current filters. Try resetting the search or category."
            : "No listings available yet."}
        </Card>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {filtered.map((l) => (
            <button
              key={l.id}
              onClick={() => onOpen(l.id)}
              className="group text-left rounded-md overflow-hidden border border-border bg-surface-1 hover:bg-surface-2 hover:border-text-muted active:scale-[0.97] transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent relative"
            >
              

              <div className="aspect-video bg-surface-2 relative overflow-hidden">
                {l.thumbnail ? (
                  <img
                    src={l.thumbnail}
                    alt={l.address}
                    className="w-full h-full object-cover transition-transform duration-150"
                    onError={(e) => {
                      const target = e.currentTarget;
                      target.style.display = "none";
                      const fallback = target.nextElementSibling as HTMLElement | null;
                      if (fallback) fallback.style.display = "flex";
                    }}
                  />
                ) : null}
                <div
                  className="w-full h-full flex flex-col items-center justify-center p-4 text-center transition-transform duration-150 bg-surface-1 relative"
                  style={{ display: l.thumbnail ? "none" : "flex" }}
                >
                  <div className="h-11 w-11 rounded-lg bg-surface-2 flex items-center justify-center mb-1.5 text-muted-foreground">
                    <Home className="h-5 w-5 stroke-[1.75]" />
                  </div>
                  <span className="text-xs text-text-secondary">No photo yet</span>
                </div>
                <Badge
                  className={cn(
                    "absolute top-3 left-3 border text-xs font-semibold z-10 px-2.5 py-0.5 rounded-md",
                    STATUS_CLASS[l.status],
                  )}
                >
                  {STATUS_LABEL[l.status] ?? l.status}
                </Badge>
              </div>
              <div className="p-4 sm:p-4.5 space-y-1">
                <div className="font-semibold text-sm sm:text-base text-foreground group-hover:text-accent transition-colors duration-200 truncate">
                  {l.address}
                </div>
                <div className="flex items-center justify-between text-xs text-muted-foreground pt-0.5">
                  <span className="truncate">{l.agent_name || "Unassigned"}</span>
                </div>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/* -------- Listing detail -------- */

async function copyImageToClipboard(imageUrl: string) {
  try {
    const res = await fetch(imageUrl);
    const blob = await res.blob();
    if (blob.type === "image/png") {
      await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
      toast.success("Photo copied to clipboard!");
      return;
    }
    const img = new Image();
    img.crossOrigin = "anonymous";
    const blobUrl = URL.createObjectURL(blob);
    await new Promise((resolve, reject) => {
      img.onload = resolve;
      img.onerror = reject;
      img.src = blobUrl;
    });
    const canvas = document.createElement("canvas");
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas context failed");
    ctx.drawImage(img, 0, 0);
    URL.revokeObjectURL(blobUrl);

    canvas.toBlob(async (pngBlob) => {
      if (!pngBlob) {
        toast.error("Format conversion failed");
        return;
      }
      try {
        await navigator.clipboard.write([new ClipboardItem({ "image/png": pngBlob })]);
        toast.success("Photo copied to clipboard!");
      } catch {
        toast.error("Direct image copy not supported on this device. Use download.");
      }
    }, "image/png");
  } catch {
    toast.error("Could not copy photo. Please use Download instead.");
  }
}

function parseVideoSource(rawUrl: string | null | undefined) {
  if (!rawUrl || typeof rawUrl !== "string") return null;
  const url = rawUrl.trim();
  if (!url) return null;

  // Google Drive
  const gdriveMatch =
    url.match(/\/file\/d\/([a-zA-Z0-9_-]+)/) ||
    url.match(/\/open\?id=([a-zA-Z0-9_-]+)/) ||
    url.match(/[?&]id=([a-zA-Z0-9_-]+)/);
  if (gdriveMatch && gdriveMatch[1]) {
    const fileId = gdriveMatch[1];
    return {
      type: "gdrive",
      fileId,
      embedUrl: `https://drive.google.com/file/d/${fileId}/preview`,
      thumbnailUrl: `https://lh3.googleusercontent.com/d/${fileId}`,
      directUrl: url,
      label: "Google Drive Video",
    };
  }

  // YouTube
  const ytMatch =
    url.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:.*&)?v=|(?:embed|v)\/))([a-zA-Z0-9_-]{11})/);
  if (ytMatch && ytMatch[1]) {
    const ytId = ytMatch[1];
    return {
      type: "youtube",
      fileId: ytId,
      embedUrl: `https://www.youtube-nocookie.com/embed/${ytId}?autoplay=1`,
      thumbnailUrl: `https://img.youtube.com/vi/${ytId}/hqdefault.jpg`,
      directUrl: url,
      label: "YouTube Video",
    };
  }

  // Vimeo
  const vimeoMatch = url.match(/vimeo\.com\/(?:video\/)?([0-9]+)/);
  if (vimeoMatch && vimeoMatch[1]) {
    return {
      type: "vimeo",
      fileId: vimeoMatch[1],
      embedUrl: `https://player.vimeo.com/video/${vimeoMatch[1]}?autoplay=1`,
      thumbnailUrl: null,
      directUrl: url,
      label: "Vimeo Video",
    };
  }

  // Direct MP4 / WebM / Quicktime
  if (/\.(mp4|webm|mov|m4v)(\?.*)?$/i.test(url)) {
    return {
      type: "direct",
      fileId: null,
      embedUrl: url,
      thumbnailUrl: null,
      directUrl: url,
      label: "Direct Video",
    };
  }

  return {
    type: "other",
    fileId: null,
    embedUrl: null,
    thumbnailUrl: null,
    directUrl: url,
    label: "Video Link",
  };
}

function VideoCard({ video, address }: { video: any; address: string }) {
  const [isPlaying, setIsPlaying] = useState(false);
  const [imgError, setImgError] = useState(false);
  const parsed = useMemo(() => parseVideoSource(video.drive_url || video.file_url), [video]);

  const targetUrl = video.drive_url || video.file_url || "";

  const openVideo = () => {
    if (targetUrl) {
      window.open(targetUrl, "_blank", "noopener,noreferrer");
    }
  };

  const copyLink = async (e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(targetUrl);
      toast.success("Video link copied to clipboard!");
    } catch {
      toast.error("Could not copy link");
    }
  };

  const title =
    video.name && video.name !== "Video"
      ? video.name
      : `${address} — Property Walkthrough`;

  const canPlayInline =
    parsed?.type === "youtube" || parsed?.type === "vimeo" || parsed?.type === "direct";

  return (
    <div className="rounded-lg border border-border bg-surface-1 overflow-hidden hover:border-text-muted transition-colors duration-150 ring-1 ring-border w-full">
      {/* Header bar */}
      <div className="px-3.5 py-2.5 sm:px-4 sm:py-3 bg-surface-2 border-b border-border flex items-center justify-between gap-2.5 flex-wrap">
        <div className="flex items-center gap-2 min-w-0 max-w-[65%] sm:max-w-none">
          <div className="h-8 w-8 rounded-lg bg-surface-2 text-muted-foreground flex items-center justify-center shrink-0">
            <VideoIcon className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <div className="font-semibold text-foreground truncate flex items-center gap-1.5 text-sm">
              <span className="truncate">{title}</span>
              <Badge className="bg-surface-2 text-text-secondary border-border text-xs font-medium px-1.5 py-0.2 shrink-0">
                Property video
              </Badge>
            </div>
            <div className="text-xs text-muted-foreground truncate hidden xs:block">
              {parsed?.type === "gdrive"
                ? "Opens in Google Drive"
                : parsed?.label ?? "Video"}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0 ml-auto">
          <Button
            size="sm"
            variant="outline"
            onClick={copyLink}
            className="h-7 sm:h-8 text-xs border-border text-foreground hover:bg-surface-2 hover:border-text-muted px-2 sm:px-3"
            title="Copy video link for text / email"
          >
            <Copy className="h-3 w-3 sm:h-3.5 sm:w-3.5 mr-1 text-muted-foreground" /> Copy link
          </Button>
          <a
            href={video.drive_url || video.file_url}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center justify-center rounded-lg h-7 sm:h-8 px-2.5 sm:px-3 text-xs font-semibold bg-primary text-primary-foreground hover:bg-primary-hover transition"
          >
            <ExternalLink className="h-3 w-3 sm:h-3.5 sm:w-3.5 mr-1" /> Open Drive
          </a>
        </div>
      </div>

      {/* Video Viewport */}
      <div className="relative aspect-video w-full bg-black overflow-hidden">
        {isPlaying && canPlayInline && parsed?.embedUrl ? (
          parsed.type === "direct" ? (
            <video
              src={parsed.embedUrl}
              controls
              autoPlay
              className="w-full h-full object-contain"
            />
          ) : (
            <iframe
              src={parsed.embedUrl}
              allow="autoplay; encrypted-media; fullscreen"
              allowFullScreen
              className="w-full h-full border-0"
              title={title}
            />
          )
        ) : (
          <button
            type="button"
            onClick={() => {
              if (canPlayInline) {
                setIsPlaying(true);
              } else {
                openVideo();
              }
            }}
            className="group/player relative w-full h-full block cursor-pointer text-left bg-surface-1 overflow-hidden focus:outline-none"
          >
            {/* Background Thumbnail Image - ABSOLUTE to avoid displacing children */}
            {parsed?.thumbnailUrl && !imgError ? (
              <img
                src={parsed.thumbnailUrl}
                alt={title}
                onError={() => setImgError(true)}
                className="absolute inset-0 w-full h-full object-cover transition-transform duration-150 opacity-75"
              />
            ) : null}

            {/* Dark gradient overlay */}
            <div className="absolute inset-0 bg-black/45 group-hover/player:bg-black/30 transition-colors" />

            {/* Prominent Play Button centered perfectly over the entire video viewport */}
            <div className="absolute inset-0 flex flex-col items-center justify-center p-4 gap-2.5 z-10 text-center">
              <div className="h-14 w-14 sm:h-16 sm:w-16 rounded-full bg-primary text-primary-foreground flex items-center justify-center transition-[width] duration-150">
                <Play className="h-6 w-6 sm:h-7 sm:w-7 fill-navy ml-0.5" />
              </div>
              <div className="space-y-0.5 max-w-[90%]">
                <span className="inline-flex items-center gap-1.5 font-semibold text-white bg-black/70 px-3.5 py-1.5 rounded-md border border-border text-sm">
                  Watch the video
                </span>
              </div>
            </div>
          </button>
        )}
      </div>
    </div>
  );
}

function VideoShowcase({ videos, address }: { videos: any[]; address: string }) {
  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="text-sm sm:text-base font-semibold flex items-center gap-2">
          <VideoIcon className="h-4 w-4 sm:h-5 sm:w-5 text-muted-foreground" /> Property videos & walkthroughs
          <span className="text-xs text-muted-foreground font-normal">{videos.length}</span>
        </h2>
      </div>

      <div
        className={cn(
          "gap-4",
          videos.length === 1
            ? "max-w-2xl sm:max-w-3xl"
            : "grid grid-cols-1 md:grid-cols-2",
        )}
      >
        {videos.map((v: any) => (
          <VideoCard key={v.id} video={v} address={address} />
        ))}
      </div>
    </section>
  );
}

function ListingView({ token, id, onBack }: { token: string; id: string; onBack: () => void }) {
  const fetchListing = useServerFn(getPublicListing);
  const { data, isLoading } = useQuery({
    queryKey: ["public-toolbox-listing", id, token],
    queryFn: () => fetchListing({ data: { token, id } }),
  });

  if (isLoading) return <div className="text-center text-muted-foreground py-10">Loading…</div>;
  if (!data) return <div className="text-center text-muted-foreground py-10">Not found.</div>;

  const { listing, assets, captions } = data as any;
  const photos = assets.filter((a: any) => a.asset_type === "photo");
  const videos = assets.filter((a: any) => a.asset_type === "video");
  const graphics = assets.filter((a: any) => a.asset_type === "graphic");
  const allImages = assets.filter((a: any) => a.asset_type !== "video" && (isImageUrl(a.file_url) || isImageUrl(a.thumbnail_url) || isImageUrl(a.drive_url)));

  return (
    <div className="space-y-6">
      <button
        onClick={onBack}
        className="flex items-center gap-1 text-sm text-accent hover:underline"
      >
        <ArrowLeft className="h-4 w-4" /> All listings
      </button>

      <div>
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div className="min-w-0">
            <h1 className="text-xl font-semibold">{listing.address}</h1>
            <div className="flex items-center gap-2 mt-1 text-xs text-muted-foreground">
              {listing.agent_name && <span>{listing.agent_name}</span>}
              <Badge className={cn("border", STATUS_CLASS[listing.status])}>
                {STATUS_LABEL[listing.status] ?? listing.status}
              </Badge>
            </div>
          </div>
          {allImages.length > 0 && (
            <DownloadPhotosButton photos={allImages} address={listing.address} />
          )}
        </div>
        {listing.description && (
          <p className="text-sm text-muted-foreground mt-2">{listing.description}</p>
        )}
      </div>

      {/* Prominent Video Walkthrough Showcase */}
      {videos.length > 0 && <VideoShowcase videos={videos} address={listing.address} />}

      {photos.length > 0 && <PhotoGallery photos={photos} address={listing.address} />}

      {graphics.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-sm font-semibold flex items-center gap-2">
            <ImageIcon className="h-4 w-4" /> Pre-made graphics
          </h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {graphics.map((g: any) => (
              <div key={g.id} className="rounded-lg overflow-hidden border border-border bg-card">
                <div className="aspect-square bg-muted">
                  <img
                    src={g.thumbnail_url || g.file_url}
                    alt={g.name ?? ""}
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="p-2 space-y-1">
                  {g.name && (
                    <div className="text-xs text-muted-foreground truncate">{g.name}</div>
                  )}
                  <DownloadButton
                    url={g.file_url}
                    filename={`${slug(listing.address)}-${slug(g.name ?? "graphic")}.jpg`}
                    small
                  />
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {captions.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-sm font-semibold flex items-center gap-2">
            <FileText className="h-4 w-4" /> Ready-to-use captions
          </h2>
          <div className="space-y-2">
            {captions.map((c: any) => (
              <CaptionCard key={c.id} text={c.caption_text} />
            ))}
          </div>
        </section>
      )}

      {photos.length === 0 &&
        videos.length === 0 &&
        graphics.length === 0 &&
        captions.length === 0 && (
          <Card className="p-8 text-center text-sm text-muted-foreground border-dashed">
            Marketing hasn't uploaded assets for this listing yet.
          </Card>
        )}
    </div>
  );
}

function PhotoGallery({ photos, address }: { photos: any[]; address: string }) {
  const [zipping, setZipping] = useState(false);
  const [lightbox, setLightbox] = useState<number | null>(null);

  const downloadAll = async () => {
    setZipping(true);
    try {
      const JSZip = (await import("jszip")).default;
      const zip = new JSZip();
      let i = 1;
      for (const p of photos) {
        try {
          const res = await fetch(p.file_url);
          const blob = await res.blob();
          const ext = (p.file_url.match(/\.(jpe?g|png|webp|gif)/i)?.[1] || "jpg").toLowerCase();
          zip.file(`${String(i).padStart(2, "0")}.${ext}`, blob);
          i++;
        } catch {}
      }
      const out = await zip.generateAsync({ type: "blob" });
      const url = URL.createObjectURL(out);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${slug(address)}-photos.zip`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      toast.success(`Downloaded ${photos.length} photos`);
    } catch (e: any) {
      toast.error("Download failed");
    }
    setZipping(false);
  };

  return (
    <section className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold flex items-center gap-2">
          <ImageIcon className="h-4 w-4" /> Photos{" "}
          <span className="text-muted-foreground font-normal">· {photos.length}</span>
        </h2>
        <Button
          onClick={downloadAll}
          disabled={zipping}
          size="sm"
          className="bg-primary text-primary-foreground hover:bg-primary-hover h-9"
        >
          {zipping ? (
            <>
              <Loader2 className="h-4 w-4 mr-1 animate-spin" />
              Zipping…
            </>
          ) : (
            <>
              <Package className="h-4 w-4 mr-1" />
              Download all
            </>
          )}
        </Button>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
        {photos.map((p, idx) => (
          <div key={p.id} className="rounded-lg overflow-hidden border border-border bg-card">
            <button
              onClick={() => setLightbox(idx)}
              className="block w-full aspect-square bg-muted"
            >
              <img
                src={getGoogleDrivePreviewUrl(p.thumbnail_url || p.file_url || p.drive_url) || ""}
                alt=""
                className="w-full h-full object-cover"
                loading="lazy"
              />
            </button>
            <div className="p-1.5 flex gap-1">
              <Button
                onClick={(e) => {
                  e.stopPropagation();
                  copyImageToClipboard(p.file_url || p.drive_url || p.thumbnail_url || "");
                }}
                size="sm"
                variant="outline"
                className="h-8 text-xs flex-1 border-border hover:border-text-muted text-foreground"
                title="Copy photo to clipboard"
              >
                <Copy className="h-3 w-3 mr-1 text-muted-foreground" /> Copy
              </Button>
              <div className="flex-1">
                <DownloadButton
                  url={p.file_url}
                  filename={`${slug(address)}-${String(idx + 1).padStart(2, "0")}.jpg`}
                  small
                />
              </div>
            </div>
          </div>
        ))}
      </div>

      {lightbox !== null && (
        <div
          className="fixed inset-0 bg-black/90 z-50 flex flex-col items-center justify-center p-4"
          onClick={() => setLightbox(null)}
        >
          <img
            src={getGoogleDrivePreviewUrl(photos[lightbox].file_url || photos[lightbox].drive_url || photos[lightbox].thumbnail_url) || ""}
            alt=""
            className="max-w-full max-h-[80vh] object-contain"
          />
          <div className="mt-4 flex flex-wrap items-center justify-center gap-2" onClick={(e) => e.stopPropagation()}>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => setLightbox((i) => (i! > 0 ? i! - 1 : photos.length - 1))}
            >
              Prev
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="border-border hover:bg-surface-2"
              onClick={() => copyImageToClipboard(photos[lightbox].file_url || photos[lightbox].drive_url || photos[lightbox].thumbnail_url || "")}
            >
              <Copy className="h-3.5 w-3.5 mr-1" /> Copy image
            </Button>
            <DownloadButton
              url={photos[lightbox].file_url}
              filename={`${slug(address)}-${String(lightbox + 1).padStart(2, "0")}.jpg`}
            />
            <Button
              size="sm"
              variant="secondary"
              onClick={() => setLightbox((i) => (i! < photos.length - 1 ? i! + 1 : 0))}
            >
              Next
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setLightbox(null)}>
              Close
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}

function CaptionCard({ text }: { text: string }) {
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success("Caption copied");
    } catch {
      toast.error("Couldn't copy");
    }
  };
  return (
    <div className="rounded-lg border border-border bg-card p-3 space-y-2">
      <div className="text-sm whitespace-pre-wrap">{text}</div>
      <Button onClick={copy} size="sm" className="w-full bg-primary text-primary-foreground hover:bg-primary-hover h-10">
        <Copy className="h-4 w-4 mr-1" /> Copy caption
      </Button>
    </div>
  );
}

function DownloadButton({
  url,
  filename,
  small,
}: {
  url: string;
  filename: string;
  small?: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const onClick = async (e: React.MouseEvent) => {
    e.stopPropagation();
    setBusy(true);
    try {
      const res = await fetch(url);
      const blob = await res.blob();
      const obj = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = obj;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(obj), 3000);
    } catch {
      window.open(url, "_blank");
    }
    setBusy(false);
  };
  return (
    <Button
      onClick={onClick}
      disabled={busy}
      size="sm"
      variant="secondary"
      className={cn("w-full", small ? "h-8 text-xs" : "h-10")}
    >
      {busy ? (
        <Loader2 className="h-3.5 w-3.5 animate-spin" />
      ) : (
        <>
          <Download className="h-3.5 w-3.5 mr-1" /> Download
        </>
      )}
    </Button>
  );
}

/* -------- Branding -------- */

const BRAND_PALETTE = [
  { name: "Cognac Amber", hex: "#C45A2C", textClass: "text-white" },
  { name: "Titanium Dark", hex: "#131826", textClass: "text-white" },
  { name: "Brass Gold", hex: "#D4A373", textClass: "text-foreground font-semibold" },
  { name: "Pure White", hex: "#FFFFFF", textClass: "text-foreground border border-border" },
  { name: "Slate Neutral", hex: "#64748B", textClass: "text-white" },
];

function BrandList({ token }: { token: string }) {
  const [canvasBg, setCanvasBg] = useState<"dark" | "light" | "navy" | "checker">("dark");
  const fetchBrand = useServerFn(listPublicBrand);
  const { data, isLoading } = useQuery({
    queryKey: ["public-toolbox-brand", token],
    queryFn: () => fetchBrand({ data: { token } }),
  });
  const items = (data?.items ?? []) as any[];
  const grouped = useMemo(() => {
    const g: Record<string, any[]> = {};
    for (const i of items) (g[i.category] ??= []).push(i);
    return g;
  }, [items]);

  const copyHex = async (hex: string, name: string) => {
    try {
      await navigator.clipboard.writeText(hex);
      toast.success(`Copied ${name} (${hex}) to clipboard!`);
    } catch {
      toast.error("Could not copy color code");
    }
  };

  if (isLoading) return <div className="text-center text-muted-foreground py-10">Loading…</div>;
  if (items.length === 0)
    return (
      <Card className="p-8 text-center text-sm text-muted-foreground border-dashed">
        No branding assets yet.
      </Card>
    );

  const canvasBgClass = {
    dark: "bg-surface-2",
    light: "bg-surface-2",
    navy: "bg-[#0B101B]",
    checker: "bg-black/70 bg-[radial-gradient(#ffffff22_1px,transparent_1px)] bg-[size:12px_12px]",
  }[canvasBg];

  return (
    <div className="space-y-6">
      {/* Brand Color Studio */}
      <div className="rounded-lg border border-border bg-surface-1 p-4 space-y-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2">
            <Palette className="h-4 w-4 text-muted-foreground" />
            <span className="text-xs font-semibold text-foreground">
              MSREG brand color palette
            </span>
            <span className="text-xs text-muted-foreground hidden sm:inline">
              · Tap any swatch to copy Hex
            </span>
          </div>
          {/* Contrast Mode Selector */}
          <div className="flex items-center gap-1 bg-surface-2 rounded-lg p-0.5 text-xs">
            <span className="text-xs text-muted-foreground px-1.5 font-medium">Canvas:</span>
            {(
              [
                { id: "dark", label: "Dark" },
                { id: "light", label: "Light" },
                { id: "navy", label: "Navy" },
                { id: "checker", label: "Grid" },
              ] as const
            ).map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setCanvasBg(c.id)}
                className={cn(
                  "px-2 py-0.5 rounded text-xs font-medium transition-colors",
                  canvasBg === c.id
                    ? "bg-primary text-primary-foreground font-semibold"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {c.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
          {BRAND_PALETTE.map((p) => (
            <button
              key={p.hex}
              onClick={() => copyHex(p.hex, p.name)}
              className="flex items-center gap-2.5 p-2 rounded-md border border-border bg-surface-2 hover:bg-surface-3 hover:border-text-muted active:scale-[0.97] transition-colors text-left group"
            >
              <div
                className={cn(
                  "h-8 w-8 rounded-lg shrink-0 flex items-center justify-center text-xs",
                  p.textClass,
                )}
                style={{ backgroundColor: p.hex }}
              />
              <div className="min-w-0 flex-1">
                <div className="text-xs font-semibold text-foreground truncate group-hover:text-accent transition-colors">
                  {p.name}
                </div>
                <div className="text-xs tabular-nums text-muted-foreground truncate">{p.hex}</div>
              </div>
            </button>
          ))}
        </div>
      </div>

      {Object.entries(grouped).map(([cat, list]) => (
        <section key={cat} className="space-y-2">
          <h3 className="text-sm font-semibold text-accent">
            {cat} <span className="text-muted-foreground font-normal">· {list.length}</span>
          </h3>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {list.map((i) => {
              const isImg = isImageUrl(i.file_url);
              return (
                <div
                  key={i.id}
                  className="group relative rounded-lg overflow-hidden border border-border bg-surface-1 hover:bg-surface-2 hover:border-text-muted transition-colors duration-150"
                >
                  

                  <div className={cn("aspect-square flex items-center justify-center p-4 transition-colors", canvasBgClass)}>
                    {isImg ? (
                      <img
                        src={i.file_url}
                        alt={i.name}
                        className="w-full h-full object-contain transition-transform duration-150"
                      />
                    ) : (
                      <FileText className="h-10 w-10 text-muted-foreground stroke-[1.5]" />
                    )}
                  </div>
                  <div className="p-3 space-y-2 border-t border-border bg-surface-1">
                    <div className="text-xs font-semibold text-foreground truncate">{i.name}</div>
                    <div className="flex items-center gap-1">
                      {isImg && (
                        <Button
                          onClick={(e) => {
                            e.stopPropagation();
                            copyImageToClipboard(i.file_url);
                          }}
                          size="sm"
                          variant="outline"
                          className="h-8 text-xs flex-1 border-border hover:border-text-muted text-foreground"
                          title="Copy logo directly to clipboard"
                        >
                          <Copy className="h-3 w-3 mr-1 text-muted-foreground" /> Copy
                        </Button>
                      )}
                      <div className={isImg ? "flex-1" : "w-full"}>
                        <DownloadButton url={i.file_url} filename={i.name || "asset"} small />
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}

/* -------- Education Category Styles & Helpers -------- */

const EDU_CATEGORY_CONFIG: Record<
  string,
  { label: string; badgeClass: string; icon: any }
> = {
  "Seller Education": {
    label: "Seller Education",
    badgeClass: "bg-warning-subtle text-warning border-warning-line",
    icon: Key,
  },
  "Buyer Education": {
    label: "Buyer Education",
    badgeClass: "bg-success-subtle text-success border-success-line",
    icon: Users,
  },
  "Market Education": {
    label: "Market Education",
    badgeClass: "bg-info-subtle text-info border-info-line",
    icon: TrendingUp,
  },
  "Marketing Update": {
    label: "Market Education",
    badgeClass: "bg-info-subtle text-info border-info-line",
    icon: TrendingUp,
  },
  Other: {
    label: "General Education",
    badgeClass: "bg-surface-2 text-foreground border-border",
    icon: Sparkles,
  },
};

function getEduCategoryMeta(cat: string) {
  return (
    EDU_CATEGORY_CONFIG[cat] ?? {
      label: cat || "Education",
      badgeClass: "bg-surface-2 text-foreground border-border",
      icon: GraduationCap,
    }
  );
}

const EDU_FILTER_TABS = [
  { id: "all", label: "All Topics" },
  { id: "Seller Education", label: "Seller Education" },
  { id: "Buyer Education", label: "Buyer Education" },
  { id: "Market Education", label: "Market Education" },
  { id: "Other", label: "General & Other" },
];

/* -------- Education Grid & Filters -------- */

function EduList({ token, onOpen }: { token: string; onOpen: (id: string) => void }) {
  const [q, setQ] = useState("");
  const [selectedCat, setSelectedCat] = useState("all");
  const fetchEdu = useServerFn(listPublicEdu);
  const { data, isLoading } = useQuery({
    queryKey: ["public-toolbox-edu", token],
    queryFn: () => fetchEdu({ data: { token } }),
  });
  const items = (data?.items ?? []) as any[];

  // Compute category counts
  const counts = useMemo(() => {
    const map: Record<string, number> = { all: items.length };
    for (const i of items) {
      const cat = i.category === "Marketing Update" ? "Market Education" : i.category;
      map[cat] = (map[cat] || 0) + 1;
    }
    return map;
  }, [items]);

  const filtered = useMemo(() => {
    return items.filter((i) => {
      const itemCat = i.category === "Marketing Update" ? "Market Education" : i.category;
      if (selectedCat !== "all" && itemCat !== selectedCat) return false;
      if (q.trim()) {
        const s = q.toLowerCase();
        const matchTitle = (i.title || "").toLowerCase().includes(s);
        const matchCaption = (i.caption || "").toLowerCase().includes(s);
        const matchCat = (i.category || "").toLowerCase().includes(s);
        if (!matchTitle && !matchCaption && !matchCat) return false;
      }
      return true;
    });
  }, [items, selectedCat, q]);

  return (
    <div className="space-y-4">
      {/* Search Bar */}
      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
        <Input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search educational topics, captions, or keywords..."
          className="pl-9 pr-9 h-11 text-base rounded-md"
        />
        {q ? (
          <button
            onClick={() => setQ("")}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground p-0.5 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        ) : null}
      </div>

      {/* Category Filter Pills */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1.5 -mx-1 px-1 scrollbar-none">
        {EDU_FILTER_TABS.map((tab) => {
          const active = selectedCat === tab.id;
          const count = counts[tab.id] ?? 0;
          return (
            <button
              key={tab.id}
              onClick={() => setSelectedCat(tab.id)}
              className={cn(
                "inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap transition-colors duration-200 border cursor-pointer active:scale-[0.97]",
                active
                  ? "bg-primary text-primary-foreground border-accent"
                  : "bg-surface-2 text-muted-foreground hover:text-foreground hover:bg-surface-3 border-border",
              )}
            >
              <span>{tab.label}</span>
              <span
                className={cn(
                  "text-xs px-1.5 py-0.2 rounded-md font-semibold",
                  active
                    ? "bg-surface-1 text-foreground"
                    : "bg-muted text-muted-foreground",
                )}
              >
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Grid of Cards */}
      {isLoading ? (
        <div className="text-center text-muted-foreground text-sm py-16 flex flex-col items-center justify-center gap-2">
          <Loader2 className="h-6 w-6 animate-spin text-accent" />
          <span>Loading educational content…</span>
        </div>
      ) : filtered.length === 0 ? (
        <Card className="p-10 text-center text-sm text-muted-foreground border-dashed rounded-lg bg-surface-1 space-y-3">
          <GraduationCap className="h-10 w-10 mx-auto text-muted-foreground" />
          <p className="font-medium text-foreground">No educational topics match your search.</p>
          <p className="text-xs text-muted-foreground max-w-sm mx-auto">
            {q
              ? `No matches for "${q}". Try clearing the search or switching categories.`
              : "No items available in this category yet."}
          </p>
          {(q || selectedCat !== "all") && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setQ("");
                setSelectedCat("all");
              }}
              className="mt-2 text-xs cursor-pointer"
            >
              Clear filters
            </Button>
          )}
        </Card>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {filtered.map((item) => {
            const meta = getEduCategoryMeta(item.category);
            const CategoryIcon = meta.icon;
            const isImg = item.file_url && isImageUrl(item.file_url);

            return (
              <button
                key={item.id}
                onClick={() => onOpen(item.id)}
                className="group text-left rounded-md overflow-hidden border border-border bg-surface-1 hover:bg-surface-2 hover:border-text-muted active:scale-[0.97] transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent relative flex flex-col cursor-pointer"
              >
                

                {/* Media Preview Area */}
                <div className="aspect-video bg-surface-2 relative overflow-hidden flex items-center justify-center shrink-0">
                  {isImg ? (
                    <img
                      src={item.file_url}
                      alt={item.title}
                      className="w-full h-full object-cover transition-transform duration-150"
                      onError={(e) => {
                        const target = e.currentTarget;
                        target.style.display = "none";
                        const fallback = target.nextElementSibling as HTMLElement | null;
                        if (fallback) fallback.style.display = "flex";
                      }}
                    />
                  ) : null}

                  {/* Fallback branded banner if no image or image fails */}
                  <div
                    className="w-full h-full flex flex-col items-center justify-center p-4 text-center transition-transform duration-150 bg-surface-1 relative"
                    style={{ display: isImg ? "none" : "flex" }}
                  >
                    <div className="h-12 w-12 rounded-lg bg-surface-2 flex items-center justify-center mb-2 text-muted-foreground">
                      <CategoryIcon className="h-6 w-6 stroke-[1.75]" />
                    </div>
                    <span className="text-xs font-semibold text-foreground">
                      {meta.label}
                    </span>
                    <span className="text-xs text-muted-foreground mt-0.5">
                      Social marketing kit
                    </span>
                  </div>

                  {/* Category Pill Badge on top-left */}
                  <Badge
                    className={cn(
                      "absolute top-3 left-3 border text-xs font-semibold z-10 px-2.5 py-0.5 rounded-md flex items-center gap-1",
                      meta.badgeClass,
                    )}
                  >
                    <CategoryIcon className="h-3 w-3" />
                    <span>{meta.label}</span>
                  </Badge>

                  {/* Asset indicator chip on top-right */}
                  <div className="absolute top-3 right-3 bg-black/60 border border-border rounded-md px-2 py-0.5 text-xs font-semibold text-white/90 z-10 flex items-center gap-1">
                    {isImg ? <ImageIcon className="h-2.5 w-2.5 text-muted-foreground" /> : null}
                    {item.caption ? <FileText className="h-2.5 w-2.5 text-muted-foreground" /> : null}
                    {item.drive_url ? <VideoIcon className="h-2.5 w-2.5 text-muted-foreground" /> : null}
                    <span>Marketing kit</span>
                  </div>
                </div>

                {/* Card Body */}
                <div className="p-4 sm:p-4.5 space-y-2 flex-1 flex flex-col justify-between">
                  <div className="space-y-1.5">
                    <div className="font-semibold text-sm sm:text-base text-foreground group-hover:text-accent transition-colors duration-200 line-clamp-1 leading-snug">
                      {item.title}
                    </div>
                    {item.caption ? (
                      <p className="text-xs text-muted-foreground line-clamp-2 leading-relaxed">
                        {item.caption}
                      </p>
                    ) : (
                      <p className="text-xs text-muted-foreground">
                        Social media graphic kit ready for download.
                      </p>
                    )}
                  </div>

                  {/* Card Footer */}
                  <div className="flex items-center justify-between text-xs text-muted-foreground pt-2">
                    <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                      {item.caption ? (
                        <span className="flex items-center gap-1">
                          <MessageSquareQuote className="h-3 w-3 text-muted-foreground" />
                          <span>Caption included</span>
                        </span>
                      ) : (
                        <span className="flex items-center gap-1">
                          <ImageIcon className="h-3 w-3 text-muted-foreground" />
                          <span>Graphic only</span>
                        </span>
                      )}
                    </div>
                    <span className="text-xs font-semibold text-accent transition-transform flex items-center gap-0.5">
                      View marketing kit →
                    </span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

/* -------- Education Detail View -------- */

function EducationDetailView({
  token,
  id,
  onBack,
}: {
  token: string;
  id: string;
  onBack: () => void;
}) {
  const fetchEduItem = useServerFn(getPublicEdu);
  const { data, isLoading } = useQuery({
    queryKey: ["public-toolbox-edu-item", id, token],
    queryFn: () => fetchEduItem({ data: { token, id } }),
  });
  const [copied, setCopied] = useState(false);

  if (isLoading) {
    return (
      <div className="text-center text-muted-foreground py-20 flex flex-col items-center justify-center gap-3">
        <Loader2 className="h-8 w-8 animate-spin text-accent" />
        <span className="text-sm">Loading marketing kit…</span>
      </div>
    );
  }

  const item = data?.item;
  if (!item) {
    return (
      <div className="text-center py-16 space-y-4">
        <p className="text-muted-foreground">Educational topic not found.</p>
        <Button variant="outline" onClick={onBack} className="cursor-pointer">
          <ArrowLeft className="h-4 w-4 mr-1.5" /> Back to education
        </Button>
      </div>
    );
  }

  const meta = getEduCategoryMeta(item.category);
  const CategoryIcon = meta.icon;
  const isImg = item.file_url && isImageUrl(item.file_url);
  const wordCount = item.caption ? item.caption.trim().split(/\s+/).length : 0;

  const handleCopyCaption = async () => {
    if (!item.caption) return;
    try {
      await navigator.clipboard.writeText(item.caption);
      setCopied(true);
      toast.success("Caption copied to clipboard!");
      setTimeout(() => setCopied(false), 2500);
    } catch {
      toast.error("Could not copy to clipboard");
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Navigation */}
      <button
        onClick={onBack}
        className="group inline-flex items-center gap-1.5 font-semibold text-accent hover:text-accent transition-colors cursor-pointer text-sm"
      >
        <ArrowLeft className="h-4 w-4 transition-transform" />
        <span>All education topics</span>
      </button>

      {/* Header Info Banner */}
      <div className="rounded-lg border border-border bg-surface-1 p-5 sm:p-7 relative overflow-hidden">
        

        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-2 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <Badge
                className={cn(
                  "border text-xs font-semibold px-2.5 py-0.5 rounded-md flex items-center gap-1",
                  meta.badgeClass,
                )}
              >
                <CategoryIcon className="h-3 w-3" />
                <span>{meta.label}</span>
              </Badge>
              <span className="text-xs text-muted-foreground">
                Social content kit
              </span>
            </div>
            <h1 className="text-xl sm:text-2xl lg:text-3xl font-semibold text-foreground leading-tight">
              {item.title}
            </h1>
            <p className="text-muted-foreground leading-relaxed max-w-2xl text-sm">
              High-impact social media graphic, ready-to-publish copywriting caption, and agent marketing collateral.
            </p>
          </div>

          {/* Quick Action Buttons */}
          <div className="flex items-center gap-2 shrink-0 flex-wrap">
            {item.caption ? (
              <Button
                onClick={handleCopyCaption}
                className={cn(
                  "font-semibold text-xs h-10 px-4 rounded-md transition-colors cursor-pointer",
                  copied
                    ? "bg-success text-on-status hover:bg-success"
                    : "bg-primary text-primary-foreground hover:bg-primary-hover",
                )}
              >
                {copied ? (
                  <>
                    <Check className="h-4 w-4 mr-1.5" /> Copied caption
                  </>
                ) : (
                  <>
                    <Copy className="h-4 w-4 mr-1.5" /> Copy caption
                  </>
                )}
              </Button>
            ) : null}
            {item.file_url ? (
              <div className="w-auto">
                <DownloadButton
                  url={item.file_url}
                  filename={slug(item.title) + ".jpg"}
                />
              </div>
            ) : null}
          </div>
        </div>
      </div>

      {/* Main Content Grid: Visual Graphic on Left, Ready Caption on Right */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: Visual Asset Preview */}
        <div className="lg:col-span-6 space-y-4">
          <div className="rounded-lg border border-border bg-surface-1 p-4 sm:p-5 space-y-4">
            <div className="flex items-center justify-between pb-3">
              <div className="flex items-center gap-2">
                <ImageIcon className="h-4 w-4 text-muted-foreground" />
                <span className="font-semibold text-sm text-foreground">Social media graphic</span>
              </div>
              <Badge variant="secondary" className="text-xs">
                {item.file_size ? `${Math.round(item.file_size / 1024)} KB` : "High-Res"}
              </Badge>
            </div>

            {/* Media Image Frame */}
            <div className="rounded-lg overflow-hidden bg-surface-2 relative group">
              {isImg ? (
                <div className="relative aspect-square sm:aspect-[4/3] flex items-center justify-center p-2 bg-black/20">
                  <img
                    src={item.file_url}
                    alt={item.title}
                    className="max-h-full max-w-full object-contain rounded-lg transition-transform duration-150"
                  />
                </div>
              ) : (
                <div className="aspect-[4/3] flex flex-col items-center justify-center p-6 text-center space-y-2">
                  <CategoryIcon className="h-12 w-12 text-muted-foreground" />
                  <span className="text-sm font-semibold text-foreground">{item.title}</span>
                  <span className="text-xs text-muted-foreground">Drive Document / Asset Link</span>
                </div>
              )}
            </div>

            {/* Graphic Actions */}
            <div className="space-y-2.5 pt-1">
              {item.file_url ? (
                <DownloadButton
                  url={item.file_url}
                  filename={slug(item.title) + ".jpg"}
                />
              ) : null}

              {item.drive_url ? (
                <a
                  href={item.drive_url}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center justify-center gap-2 w-full h-10 rounded-md bg-surface-2 text-foreground font-semibold hover:bg-surface-3 border border-border transition-colors cursor-pointer text-sm"
                >
                  <ExternalLink className="h-4 w-4 text-muted-foreground" /> Open Google Drive file
                </a>
              ) : null}
            </div>

            {/* Platform optimization notice */}
            <div className="rounded-lg bg-surface-2 p-3 text-xs text-muted-foreground leading-relaxed flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-muted-foreground shrink-0" />
              <span>Optimized square &amp; portrait format ready for Instagram feeds, Facebook posts, and LinkedIn updates.</span>
            </div>
          </div>
        </div>

        {/* Right Column: Social Media Caption Copywriting */}
        <div className="lg:col-span-6 space-y-4">
          <div className="rounded-lg border border-border bg-surface-1 p-4 sm:p-5 space-y-4">
            <div className="flex items-center justify-between pb-3 flex-wrap gap-2">
              <div className="flex items-center gap-2">
                <FileText className="h-4 w-4 text-muted-foreground" />
                <span className="font-semibold text-sm text-foreground">Ready-to-post caption</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-xs text-muted-foreground">
                  {wordCount} words · ~{Math.max(1, Math.round(wordCount / 160))} min read
                </span>
                {item.caption ? (
                  <Button
                    size="sm"
                    onClick={handleCopyCaption}
                    variant={copied ? "default" : "secondary"}
                    className={cn(
                      "h-8 px-2.5 text-xs font-semibold cursor-pointer",
                      copied ? "bg-success text-on-status" : "",
                    )}
                  >
                    {copied ? (
                      <>
                        <Check className="h-3 w-3 mr-1" /> Copied
                      </>
                    ) : (
                      <>
                        <Copy className="h-3 w-3 mr-1" /> Copy
                      </>
                    )}
                  </Button>
                ) : null}
              </div>
            </div>

            {/* Full Formatted Caption Box */}
            {item.caption ? (
              <div className="space-y-3">
                <div className="bg-surface-2 rounded-lg p-4 sm:p-5 text-sm text-foreground whitespace-pre-wrap leading-relaxed select-text font-sans max-h-[520px] overflow-y-auto custom-scrollbar">
                  {item.caption}
                </div>

                <Button
                  onClick={handleCopyCaption}
                  className={cn(
                    "w-full h-11 rounded-md font-semibold transition-colors cursor-pointer text-sm",
                    copied
                      ? "bg-success text-on-status hover:bg-success"
                      : "bg-primary text-primary-foreground hover:bg-primary-hover",
                  )}
                >
                  {copied ? (
                    <>
                      <Check className="h-4 w-4 mr-2" /> Caption copied to clipboard
                    </>
                  ) : (
                    <>
                      <Copy className="h-4 w-4 mr-2" /> Copy full caption to clipboard
                    </>
                  )}
                </Button>
              </div>
            ) : (
              <div className="p-8 text-center text-sm text-muted-foreground border border-dashed rounded-lg">
                No written caption attached for this topic. Use the graphic directly or summarize with your own market perspective!
              </div>
            )}

            {/* Agent Best Practices Callout */}
            <div className="rounded-lg bg-accent-subtle p-3.5 space-y-1.5 text-xs text-muted-foreground">
              <div className="font-semibold text-foreground flex items-center gap-1.5 text-xs text-accent">
                <Sparkles className="h-3.5 w-3.5" />
                <span>Agent pro-tip for higher engagement</span>
              </div>
              <p className="text-xs leading-relaxed">
                Add a personalized closing call-to-action with your cell phone or DM invite before publishing (e.g. <em>"Call or text me directly at [Your Phone] to talk through your neighborhood strategy!"</em>).
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/* -------- utils -------- */

function slug(s: string) {
  return (s || "asset")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "")
    .slice(0, 60);
}

/* -------- Open Houses (agent-facing) -------- */

function OpenHousesList({ token, onOpen }: { token: string; onOpen: (id: string) => void }) {
  const [q, setQ] = useState("");
  const fetchOpenHouses = useServerFn(listPublicOpenHouses);
  const { data, isLoading } = useQuery({
    queryKey: ["public-toolbox-open-houses", token],
    queryFn: () => fetchOpenHouses({ data: { token } }),
  });

  const filtered = useMemo(() => {
    const items = (data?.openHouses ?? []) as any[];
    if (!q.trim()) return items;
    const s = q.toLowerCase();
    return items.filter(
      (l) => l.address?.toLowerCase().includes(s) || (l.agent_name ?? "").toLowerCase().includes(s),
    );
  }, [data, q]);

  return (
    <div className="space-y-4">
      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
        <Input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search by address or agent"
          className="pl-9 h-11 text-base"
        />
      </div>

      {isLoading ? (
        <div className="text-center text-muted-foreground text-sm py-10">Loading…</div>
      ) : filtered.length === 0 ? (
        <Card className="p-8 text-center text-sm text-muted-foreground border-dashed">
          {q ? "No open houses match your search." : "No open houses available yet."}
        </Card>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {filtered.map((l) => (
            <button
              key={l.id}
              onClick={() => onOpen(l.id)}
              className="group text-left rounded-md overflow-hidden border border-border bg-surface-1 hover:bg-surface-2 hover:border-text-muted active:scale-[0.97] transition-colors duration-150 relative"
            >
              

              <div className="aspect-video bg-surface-2 relative overflow-hidden">
                {l.thumbnail ? (
                  <img
                    src={l.thumbnail}
                    alt={l.address}
                    className="w-full h-full object-cover transition-transform duration-150"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-muted-foreground bg-surface-1">
                    <Home className="h-8 w-8 stroke-[1.5]" />
                  </div>
                )}
                <Badge className={cn("absolute top-3 left-3 border text-xs font-semibold z-10 px-2.5 py-0.5 rounded-md", OH_STATUS_CLASS[l.status])}>
                  {OH_STATUS_LABEL[l.status] ?? l.status}
                </Badge>
              </div>
              <div className="p-4 sm:p-4.5 space-y-1">
                <div className="font-semibold text-sm sm:text-base text-foreground group-hover:text-accent transition-colors duration-200 truncate">
                  {l.address}
                </div>
                <div className="text-xs text-muted-foreground truncate">{l.agent_name || "Unassigned"}</div>
                {l.open_house_at && (
                  <div className="text-xs text-accent font-medium mt-1 flex items-center gap-1">
                    <span className="truncate">{fmtDateTime(l.open_house_at)}</span>
                  </div>
                )}
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

const OH_CATEGORIES = [
  "Agent QR Code",
  "Branded Photos and Copy",
  "Coloring Page",
  "Flyer",
  "Other",
] as const;

function OpenHouseView({ token, id, onBack }: { token: string; id: string; onBack: () => void }) {
  const fetchOpenHouse = useServerFn(getPublicOpenHouse);
  const { data, isLoading } = useQuery({
    queryKey: ["public-toolbox-open-house", id, token],
    queryFn: () => fetchOpenHouse({ data: { token, id } }),
  });
  const [detailItem, setDetailItem] = useState<any | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setDetailItem(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  if (isLoading) return <div className="text-center text-muted-foreground py-10">Loading…</div>;
  if (!data) return <div className="text-center text-muted-foreground py-10">Not found.</div>;

  const { openHouse, assets, captions } = data as any;
  const assetsByCat: Record<string, any[]> = {};
  for (const a of assets) {
    const cat = a.category || "Other";
    (assetsByCat[cat] ||= []).push(a);
  }
  const captionsByCat: Record<string, any[]> = {};
  for (const c of captions) {
    const cat = c.category || "Branded Photos and Copy";
    (captionsByCat[cat] ||= []).push(c);
  }

  const hasAny =
    OH_CATEGORIES.some((c) => (assetsByCat[c]?.length || 0) > 0) ||
    OH_CATEGORIES.some((c) => (captionsByCat[c]?.length || 0) > 0);

  return (
    <div className="space-y-6">
      <button
        onClick={onBack}
        className="flex items-center gap-1 text-sm text-accent hover:underline"
      >
        <ArrowLeft className="h-4 w-4" /> All open houses
      </button>

      <div>
        <h1 className="text-xl font-semibold">{openHouse.address}</h1>
        <div className="flex items-center gap-2 mt-1 text-xs text-muted-foreground flex-wrap">
          {openHouse.agent_name && <span>{openHouse.agent_name}</span>}
          <Badge className={cn("border", OH_STATUS_CLASS[openHouse.status])}>
            {OH_STATUS_LABEL[openHouse.status] ?? openHouse.status}
          </Badge>
          {openHouse.open_house_at && (
            <span className="text-accent">{fmtDateTime(openHouse.open_house_at)}</span>
          )}
        </div>
        {openHouse.description && (
          <p className="text-sm text-muted-foreground mt-2">{openHouse.description}</p>
        )}
        <div className="flex flex-wrap items-center gap-2 mt-3">
          <Button
            asChild
            size="sm"
            className="bg-primary text-primary-foreground hover:bg-primary-hover font-semibold text-xs h-8"
          >
            <a href={`/open-house-signin/${openHouse.id}`} target="_blank" rel="noreferrer">
              <QrCode className="h-3.5 w-3.5 mr-1.5" /> Visitor sign-in page
            </a>
          </Button>
          <Button
            asChild
            size="sm"
            variant="outline"
            className="text-xs h-8"
          >
            <a href={`/open-houses?id=${openHouse.id}`} target="_blank" rel="noreferrer">
              <ExternalLink className="h-3.5 w-3.5 mr-1.5" /> Open management hub
            </a>
          </Button>
          {(() => {
            const ohPhotos = assets.filter((a: any) => isImageUrl(a.file_url));
            return ohPhotos.length > 0 ? (
              <DownloadPhotosButton photos={ohPhotos} address={openHouse.address} />
            ) : null;
          })()}
        </div>
      </div>

      {OH_CATEGORIES.map((cat) => {
        const items = assetsByCat[cat] || [];
        const caps = captionsByCat[cat] || [];
        if (!items.length && !caps.length) return null;
        return (
          <section key={cat} className="space-y-2">
            <h2 className="text-sm font-semibold flex items-center gap-2">
              <ImageIcon className="h-4 w-4" /> {cat}
              <span className="text-muted-foreground font-normal">· {items.length}</span>
            </h2>
            {items.length > 0 && (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {items.map((a) => {
                  const isImg = isImageUrl(a.file_url);
                  return (
                    <div
                      key={a.id}
                      className="rounded-lg overflow-hidden border border-border bg-card"
                    >
                      <button
                        onClick={() => setDetailItem({ ...a, _category: cat })}
                        className="block w-full aspect-square bg-muted relative"
                      >
                        {isImg ? (
                          <img
                            src={a.thumbnail_url || a.file_url}
                            alt={a.name ?? ""}
                            className="w-full h-full object-cover"
                            loading="lazy"
                          />
                        ) : (
                          <div className="w-full h-full flex flex-col items-center justify-center text-muted-foreground gap-1 p-2">
                            <FileText className="h-10 w-10" />
                            <span className="text-xs truncate w-full text-center">
                              {a.name ?? "File"}
                            </span>
                          </div>
                        )}
                      </button>
                      {a.file_url && (
                        <div className="p-1.5">
                          <DownloadButton
                            url={a.file_url}
                            filename={a.name || `${slug(cat)}-${a.id}`}
                            small
                          />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
            {caps.length > 0 && (
              <div className="space-y-2">
                {caps.map((c) => (
                  <CaptionCard key={c.id} text={c.caption_text} />
                ))}
              </div>
            )}
          </section>
        );
      })}

      {!hasAny && (
        <Card className="p-8 text-center text-sm text-muted-foreground border-dashed">
          Marketing hasn't uploaded assets for this open house yet.
        </Card>
      )}

      {detailItem && (
        <div className="fixed inset-0 bg-black/95 z-50 flex flex-col">
          <div className="flex items-center justify-between gap-3 p-4 border-b border-border shrink-0">
            <div className="min-w-0">
              <h2 className="text-base font-semibold truncate">
                {detailItem.name || detailItem._category}
              </h2>
              <Badge className="bg-surface-1 border border-border text-text-secondary mt-1">
                {detailItem._category}
              </Badge>
            </div>
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setDetailItem(null)}
              className="shrink-0"
            >
              <X className="h-5 w-5" />
            </Button>
          </div>
          <div className="flex-1 overflow-auto p-4 flex flex-col items-center justify-center gap-4">
            {isImageUrl(detailItem.file_url) ? (
              <img
                src={detailItem.file_url}
                alt={detailItem.name ?? ""}
                className="max-w-full max-h-[75vh] object-contain rounded-lg"
              />
            ) : (
              <div className="flex flex-col items-center gap-4 text-center">
                <FileText className="h-20 w-20 text-muted-foreground" />
                <p className="text-muted-foreground text-sm">{detailItem.name ?? "File"}</p>
              </div>
            )}
          </div>
          <div className="p-4 border-t border-border bg-card shrink-0">
            {detailItem.file_url && (
              <DownloadButton
                url={detailItem.file_url}
                filename={detailItem.name || `${slug(detailItem._category)}-${detailItem.id}`}
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/* -------- Agent Branded (agent-facing) -------- */

const BRANDED_TYPES = [
  "Testimonial",
  "Listing Presentation",
  "Buyer Presentation",
  "Headshot",
  "Education",
  "Social Post",
  "Other",
];

function AgentBrandedContentList({ token }: { token: string }) {
  const [agentId, setAgentId] = useState<string | null>(null);
  const fetchAgents = useServerFn(listPublicBrandedAgents);
  const { data, isLoading } = useQuery({
    queryKey: ["public-toolbox-branded-agents", token],
    queryFn: () => fetchAgents({ data: { token } }),
  });
  const agents = (data?.agents ?? []) as any[];

  if (agentId) {
    const a = agents.find((x) => x.id === agentId);
    return (
      <BrandedContentView
        token={token}
        agentId={agentId}
        agentName={a?.name ?? ""}
        onBack={() => setAgentId(null)}
      />
    );
  }

  if (isLoading) return <div className="text-center text-muted-foreground py-10">Loading…</div>;
  if (agents.length === 0) {
    return (
      <Card className="p-8 text-center text-sm text-muted-foreground border-dashed">
        No branded content available yet.
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        Choose an agent to view their branded content.
      </p>
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
        {agents.map((a) => {
          const parsedHeadshot = a.headshot_url ? parseImageSettings(a.headshot_url) : null;
          return (
            <button
              key={a.id}
              onClick={() => setAgentId(a.id)}
              className="text-left rounded-lg overflow-hidden border border-border bg-card hover:border-text-muted active:scale-[0.97] transition p-4 flex flex-col items-center gap-2"
            >
              <div className="h-16 w-16 rounded-full bg-muted overflow-hidden flex items-center justify-center border border-border">
                {parsedHeadshot ? (
                  <img
                    src={parsedHeadshot.cleanUrl}
                    alt={a.name}
                    style={parsedHeadshot.style}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <User className="h-8 w-8 text-muted-foreground" />
                )}
              </div>
              <div className="font-medium text-sm text-center">{a.name}</div>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function BrandedContentView({
  token,
  agentId,
  agentName,
  onBack,
}: {
  token: string;
  agentId: string;
  agentName: string;
  onBack: () => void;
}) {
  const fetchContent = useServerFn(listPublicAgentBrandedContent);
  const { data, isLoading } = useQuery({
    queryKey: ["public-toolbox-agent-content", agentId, token],
    queryFn: () => fetchContent({ data: { token, agentId } }),
  });
  const [filter, setFilter] = useState<string>("all");
  const [detailItem, setDetailItem] = useState<any | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setDetailItem(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const items = (data?.items ?? []) as any[];
  const filtered = filter === "all" ? items : items.filter((i) => i.content_type === filter);
  const agentData = data?.agent as any;
  const agentHeadshotParsed = agentData?.headshot_url ? parseImageSettings(agentData.headshot_url) : null;

  return (
    <div className="space-y-4">
      <button
        onClick={onBack}
        className="flex items-center gap-1 text-sm text-accent hover:underline"
      >
        <ArrowLeft className="h-4 w-4" /> All agents
      </button>
      <div className="flex flex-col sm:flex-row sm:items-center gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="h-16 w-16 rounded-full bg-muted overflow-hidden shrink-0 flex items-center justify-center border border-border">
            {agentHeadshotParsed ? (
              <img
                src={agentHeadshotParsed.cleanUrl}
                alt={agentName}
                style={agentHeadshotParsed.style}
                className="w-full h-full object-cover"
              />
            ) : (
              <User className="h-8 w-8 text-muted-foreground" />
            )}
          </div>
          <div className="min-w-0">
            <h1 className="text-xl font-semibold truncate">{agentData?.name ?? agentName}</h1>
            <p className="text-xs text-muted-foreground">Branded content</p>
          </div>
        </div>
        {agentHeadshotParsed && (
          <DownloadButton
            url={agentHeadshotParsed.cleanUrl}
            filename={`${agentData?.name || agentName} headshot`}
            small
          />
        )}
      </div>

      {isLoading ? (
        <div className="text-center text-muted-foreground py-10">Loading…</div>
      ) : items.length === 0 ? (
        <Card className="p-8 text-center text-sm text-muted-foreground border-dashed">
          No branded content for this agent yet.
        </Card>
      ) : (
        <>
          <div className="flex items-center gap-2 flex-wrap">
            <button
              onClick={() => setFilter("all")}
              className={cn(
                "text-xs px-3 py-1.5 rounded-md border",
                filter === "all"
                  ? "border-accent text-accent bg-accent-subtle"
                  : "border-border text-muted-foreground",
              )}
            >
              All · {items.length}
            </button>
            {BRANDED_TYPES.map((t) => {
              const n = items.filter((i) => i.content_type === t).length;
              if (!n) return null;
              return (
                <button
                  key={t}
                  onClick={() => setFilter(t)}
                  className={cn(
                    "text-xs px-3 py-1.5 rounded-md border",
                    filter === t
                      ? "border-accent text-accent bg-accent-subtle"
                      : "border-border text-muted-foreground",
                  )}
                >
                  {t} · {n}
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {filtered.map((i) => {
              const isImg = isImageUrl(i.file_url);
              const imgParsed = isImg ? parseImageSettings(i.file_url) : null;
              return (
                <Card key={i.id} className="overflow-hidden">
                  <div
                    className={cn(
                      "aspect-video bg-muted flex items-center justify-center relative cursor-pointer overflow-hidden",
                      imgParsed?.fit === "contain" && "bg-black/90",
                    )}
                    onClick={() => setDetailItem(i)}
                  >
                    {isImg && imgParsed ? (
                      imgParsed.fit === "contain" ? (
                        <img
                          src={imgParsed.cleanUrl}
                          alt={i.title}
                          className="max-w-full max-h-full object-contain p-1"
                        />
                      ) : (
                        <img
                          src={imgParsed.cleanUrl}
                          alt={i.title}
                          style={imgParsed.style}
                          className="w-full h-full object-cover"
                        />
                      )
                    ) : (
                      <div className="flex flex-col items-center gap-1 text-muted-foreground">
                        {i.drive_url ? (
                          <VideoIcon className="h-10 w-10" />
                        ) : (
                          <FileText className="h-10 w-10" />
                        )}
                      </div>
                    )}
                    <Badge className="absolute top-2 left-2 bg-surface-1 border border-border text-text-secondary pointer-events-none">
                      {i.content_type}
                    </Badge>
                  </div>
                  <div className="p-3 space-y-2">
                    <div className="font-medium text-sm">{i.title}</div>
                    {i.caption && (
                      <>
                        <div className="text-sm text-muted-foreground whitespace-pre-wrap">
                          {i.caption}
                        </div>
                        <Button
                          size="sm"
                          variant="secondary"
                          className="w-full h-9"
                          onClick={async () => {
                            await navigator.clipboard.writeText(i.caption);
                            toast.success("Caption copied");
                          }}
                        >
                          <Copy className="h-3.5 w-3.5 mr-1" /> Copy caption
                        </Button>
                      </>
                    )}
                    {i.file_url && (
                      <DownloadButton
                        url={parseImageSettings(i.file_url).cleanUrl}
                        filename={i.title || "file"}
                      />
                    )}
                    {i.drive_url && (
                      <a
                        href={i.drive_url}
                        target="_blank"
                        rel="noreferrer"
                        className="flex items-center justify-center gap-1 w-full h-10 rounded-md bg-secondary text-secondary-foreground text-sm font-medium hover:bg-surface-3"
                      >
                        <ExternalLink className="h-3.5 w-3.5" /> Open on Drive
                      </a>
                    )}
                  </div>
                </Card>
              );
            })}
          </div>
        </>
      )}

      {detailItem && (
        <div className="fixed inset-0 bg-black/95 z-50 flex flex-col">
          <div className="flex items-center justify-between gap-3 p-4 border-b border-border shrink-0">
            <div className="min-w-0">
              <h2 className="text-base font-semibold truncate">{detailItem.title}</h2>
              <Badge className="bg-surface-1 border border-border text-text-secondary mt-1">
                {detailItem.content_type}
              </Badge>
            </div>
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setDetailItem(null)}
              className="shrink-0"
            >
              <X className="h-5 w-5" />
            </Button>
          </div>
          <div className="flex-1 overflow-auto p-4 flex flex-col items-center justify-center gap-4">
            {isImageUrl(detailItem.file_url) ? (
              <img
                src={parseImageSettings(detailItem.file_url).cleanUrl}
                alt={detailItem.title}
                className="max-w-full max-h-[70vh] object-contain rounded-lg"
              />
            ) : detailItem.drive_url ? (
              <div className="flex flex-col items-center gap-4 text-center">
                <VideoIcon className="h-20 w-20 text-muted-foreground" />
                <p className="text-muted-foreground text-sm">This item is hosted on Google Drive</p>
              </div>
            ) : (
              <div className="flex flex-col items-center gap-4 text-center">
                <FileText className="h-20 w-20 text-muted-foreground" />
                <p className="text-muted-foreground text-sm">{detailItem.title}</p>
              </div>
            )}
          </div>
          <div className="p-4 border-t border-border bg-card space-y-3 shrink-0">
            {detailItem.caption && (
              <p className="text-sm text-muted-foreground whitespace-pre-wrap">
                {detailItem.caption}
              </p>
            )}
            {detailItem.file_url && (
              <DownloadButton
                url={parseImageSettings(detailItem.file_url).cleanUrl}
                filename={detailItem.title || "file"}
              />
            )}
            {detailItem.drive_url && (
              <a
                href={detailItem.drive_url}
                target="_blank"
                rel="noreferrer"
                className="flex items-center justify-center gap-1 w-full h-10 rounded-md bg-secondary text-secondary-foreground text-sm font-medium hover:bg-surface-3"
              >
                <ExternalLink className="h-3.5 w-3.5" /> Open on Drive
              </a>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
