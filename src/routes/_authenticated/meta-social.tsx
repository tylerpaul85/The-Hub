/* eslint-disable @typescript-eslint/no-explicit-any */
import { createFileRoute, Link, Navigate } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useAuth } from "@/hooks/use-auth";
import { ALLOWED_EXPERIMENT_EMAILS } from "./experiments";
import {
  Share2,
  BarChart3,
  Send,
  Settings2,
  CheckCircle2,
  ExternalLink,
  ThumbsUp,
  MessageSquare,
  Share,
  Users,
  Image as ImageIcon,
  KeyRound,
  Trash2,
  RefreshCw,
  AlertCircle,
  Sparkles,
  ArrowLeft,
} from "lucide-react";
import {
  getMetaConfig,
  connectFacebookPage,
  syncPagesFromUserToken,
  disconnectFacebookPage,
  publishPostToMeta,
  getPageAnalytics,
} from "@/lib/meta-social.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/meta-social")({
  component: MetaSocialPage,
  head: () => ({
    meta: [
      { title: "Social analytics — MSREG Hub" },
      {
        name: "description",
        content: "Publish content to Facebook and monitor live page analytics.",
      },
    ],
  }),
});

function MetaSocialPage() {
  const { user, loading: authLoading, isAdmin } = useAuth();
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState<"analytics" | "publisher" | "settings">("analytics");

  // Server functions
  const fetchConfig = useServerFn(getMetaConfig);
  const fetchAnalytics = useServerFn(getPageAnalytics);
  const connectPageFn = useServerFn(connectFacebookPage);
  const syncPagesFn = useServerFn(syncPagesFromUserToken);
  const disconnectPageFn = useServerFn(disconnectFacebookPage);
  const publishFn = useServerFn(publishPostToMeta);

  // Queries
  const { data: configData, isLoading: configLoading } = useQuery({
    queryKey: ["meta-config"],
    queryFn: () => fetchConfig(),
  });

  // Selected page for Analytics switcher
  const [selectedPageId, setSelectedPageId] = useState<string>("");
  const activePageId = selectedPageId || configData?.pages?.[0]?.page_id || "";

  const {
    data: analyticsData,
    isLoading: analyticsLoading,
    refetch: refetchAnalytics,
    isRefetching,
  } = useQuery({
    queryKey: ["meta-analytics", activePageId],
    queryFn: () => fetchAnalytics({ data: { pageId: activePageId || undefined } }),
    enabled: Boolean(activePageId) || (configData?.pages?.length ?? 0) > 0,
  });

  // Settings form state
  const [pageId, setPageId] = useState("");
  const [pageAccessToken, setPageAccessToken] = useState("");
  const [brandTag, setBrandTag] = useState("PP");
  const [userSyncToken, setUserSyncToken] = useState("");

  // Publisher form state
  const [publishTargetBrand, setPublishTargetBrand] = useState<string>("MSREG ALL");
  const [publishMessage, setPublishMessage] = useState("");
  const [publishImageUrl, setPublishImageUrl] = useState("");
  const [lastPublishedUrl, setLastPublishedUrl] = useState<string | null>(null);

  const [userAppSecret, setUserAppSecret] = useState("");

  // Mutations
  const syncMutation = useMutation({
    mutationFn: () =>
      syncPagesFn({
        data: {
          userAccessToken: userSyncToken,
          appSecret: userAppSecret.trim() || undefined,
        },
      }),
    onSuccess: (res) => {
      if (res.isPermanent) {
        toast.success(
          `Successfully connected ${res.count} Facebook Page(s) with PERMANENT tokens that never expire!`,
        );
      } else {
        toast.success(
          `Connected ${res.count} Facebook Page(s)! (Note: temporary token — add App Secret below to lock in permanent tokens).`,
        );
      }
      setUserSyncToken("");
      setUserAppSecret("");
      queryClient.invalidateQueries({ queryKey: ["meta-config"] });
      queryClient.invalidateQueries({ queryKey: ["meta-analytics"] });
      setActiveTab("analytics");
    },
    onError: (err: any) => {
      toast.error(err.message || "Failed to auto-connect pages.");
    },
  });

  const connectMutation = useMutation({
    mutationFn: () =>
      connectPageFn({
        data: {
          pageId,
          pageAccessToken,
          brandTag,
        },
      }),
    onSuccess: (res) => {
      toast.success(`Successfully connected ${res.page.page_name}!`);
      setPageId("");
      setPageAccessToken("");
      queryClient.invalidateQueries({ queryKey: ["meta-config"] });
      queryClient.invalidateQueries({ queryKey: ["meta-analytics"] });
      setActiveTab("analytics");
    },
    onError: (err: any) => {
      toast.error(err.message || "Failed to connect Facebook Page.");
    },
  });

  const disconnectMutation = useMutation({
    mutationFn: (id: string) => disconnectPageFn({ data: { id } }),
    onSuccess: () => {
      toast.success("Page disconnected.");
      queryClient.invalidateQueries({ queryKey: ["meta-config"] });
      queryClient.invalidateQueries({ queryKey: ["meta-analytics"] });
    },
    onError: (err: any) => {
      toast.error(err.message || "Failed to disconnect page.");
    },
  });

  const publishMutation = useMutation({
    mutationFn: () =>
      publishFn({
        data: {
          brandTag: publishTargetBrand,
          message: publishMessage,
          mediaUrl: publishImageUrl || undefined,
          mediaType: publishImageUrl ? "photo" : "status",
        },
      }),
    onSuccess: (res) => {
      toast.success(`Post successfully published to ${res.pageName}!`);
      setLastPublishedUrl(res.permalinkUrl);
      setPublishMessage("");
      setPublishImageUrl("");
      queryClient.invalidateQueries({ queryKey: ["meta-analytics"] });
    },
    onError: (err: any) => {
      toast.error(err.message || "Failed to publish post.");
    },
  });

  const isConnected = (configData?.pages?.length ?? 0) > 0;

  const email = (user?.email ?? "").toLowerCase();
  const canAccess = isAdmin || ALLOWED_EXPERIMENT_EMAILS.includes(email);
  if (!authLoading && !canAccess) {
    return <Navigate to="/dashboard" replace />;
  }

  return (
    <div className="container mx-auto px-4 py-6 max-w-6xl space-y-6">
      {/* Back to Experiments breadcrumb */}
      <div>
        <Link
          to="/experiments"
          className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-accent transition-colors font-medium"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to experiments
        </Link>
      </div>

      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-semibold text-foreground flex items-center gap-2.5">
              Social analytics
            </h1>
            <Badge
              variant="outline"
              className="bg-surface-2 text-text-secondary border-border text-xs font-semibold"
            >
              Lab experiment
            </Badge>
            <Badge
              variant="outline"
              className={
                isConnected
                  ? "bg-success-subtle text-success border-success-line text-xs"
                  : "bg-warning-subtle text-warning border-warning-line text-xs"
              }
            >
              {isConnected ? "Page connected" : "Setup required"}
            </Badge>
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            Publish content directly to Facebook and monitor real-time reach, engagement, and post
            performance.
          </p>
        </div>

        {/* Tab Controls */}
        <div className="flex items-center gap-2 bg-card p-1 rounded-lg border border-border">
          <Button
            variant={activeTab === "analytics" ? "default" : "ghost"}
            size="sm"
            onClick={() => setActiveTab("analytics")}
            className="text-xs gap-1.5"
          >
            <BarChart3 className="h-3.5 w-3.5" />
            Analytics
          </Button>
          <Button
            variant={activeTab === "publisher" ? "default" : "ghost"}
            size="sm"
            onClick={() => setActiveTab("publisher")}
            className="text-xs gap-1.5"
          >
            <Send className="h-3.5 w-3.5" />
            Publish studio
          </Button>
          <Button
            variant={activeTab === "settings" ? "default" : "ghost"}
            size="sm"
            onClick={() => setActiveTab("settings")}
            className="text-xs gap-1.5"
          >
            <Settings2 className="h-3.5 w-3.5" />
            Page setup
          </Button>
        </div>
      </div>

      {/* ── TAB 1: ANALYTICS & INSIGHTS ── */}
      {activeTab === "analytics" && (
        <div className="space-y-6">
          {!isConnected ? (
            <Card className="border-border bg-card text-center py-12">
              <CardContent className="space-y-4 max-w-md mx-auto">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-surface-2 text-muted-foreground">
                  <KeyRound className="h-6 w-6" />
                </div>
                <div className="space-y-1">
                  <h3 className="text-base font-semibold text-foreground">
                    No Facebook page connected
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    Connect your MSREG Facebook Page in the Page Setup tab to start viewing live
                    analytics and publishing content.
                  </p>
                </div>
                <Button
                  onClick={() => setActiveTab("settings")}
                  className="text-xs bg-primary hover:bg-primary-hover"
                >
                  Connect Facebook page →
                </Button>
              </CardContent>
            </Card>
          ) : (
            <>
              {/* Analytics Header with Multi-Page Switcher & Refresh */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 rounded-lg border border-border bg-card">
                <div className="flex items-center gap-3">
                  {analyticsData?.pictureUrl ? (
                    <img
                      src={analyticsData.pictureUrl}
                      alt={analyticsData.pageName}
                      className="h-12 w-12 rounded-full border border-border object-cover"
                    />
                  ) : (
                    <div className="h-12 w-12 rounded-full bg-surface-2 text-muted-foreground flex items-center justify-center font-semibold text-sm">
                      MS
                    </div>
                  )}
                  <div>
                    <div className="flex items-center gap-2">
                      <h2 className="text-base font-semibold text-foreground">
                        {analyticsData?.pageName}
                      </h2>
                      {analyticsData?.brandTag && (
                        <Badge
                          variant="outline"
                          className="bg-surface-2 text-text-secondary border-border text-xs font-semibold"
                        >
                          {analyticsData.brandTag}
                        </Badge>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Live Facebook page performance & insights
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {/* Page Switcher */}
                  {configData?.pages && configData.pages.length > 1 && (
                    <div className="flex max-w-full flex-wrap items-center gap-1">
                      {configData.pages.map((p: any) => {
                        const isSelected = activePageId === p.page_id;
                        const label = p.brand_tag
                          ? `${p.brand_tag} · ${p.page_name.includes("Lake") ? "Lake of the Ozarks" : "Main Page"}`
                          : p.page_name;
                        return (
                          <Button
                            key={p.page_id}
                            type="button"
                            variant={isSelected ? "default" : "ghost"}
                            size="sm"
                            onClick={() => setSelectedPageId(p.page_id)}
                            className={`text-xs h-7 px-3 rounded-md transition-colors ${
                              isSelected
                                ? "bg-primary text-primary-foreground font-semibold"
                                : "text-muted-foreground hover:text-foreground"
                            }`}
                          >
                            {label}
                          </Button>
                        );
                      })}
                    </div>
                  )}

                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => refetchAnalytics()}
                    disabled={isRefetching}
                    className="text-xs gap-1.5 border-border h-8"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${isRefetching ? "animate-spin" : ""}`} />
                    Refresh
                  </Button>
                </div>
              </div>

              {/* KPI Cards */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                <Card className="border-border bg-card">
                  <CardContent className="p-4 space-y-1">
                    <p className="text-xs text-muted-foreground flex items-center justify-between">
                      Page followers
                      <Users className="h-3.5 w-3.5 text-muted-foreground" />
                    </p>
                    <p className="text-2xl font-semibold text-foreground">
                      {(analyticsData?.followersCount ?? 0).toLocaleString()}
                    </p>
                    <p className="text-xs text-muted-foreground">Total followers</p>
                  </CardContent>
                </Card>

                <Card className="border-border bg-card">
                  <CardContent className="p-4 space-y-1">
                    <p className="text-xs text-muted-foreground flex items-center justify-between">
                      Recent engagements
                      <Sparkles className="h-3.5 w-3.5 text-muted-foreground" />
                    </p>
                    <p className="text-2xl font-semibold text-foreground">
                      {(analyticsData?.recentStats?.totalEngagements ?? 0).toLocaleString()}
                    </p>
                    <p className="text-xs text-muted-foreground">Likes + comments + shares</p>
                  </CardContent>
                </Card>

                <Card className="border-border bg-card">
                  <CardContent className="p-4 space-y-1">
                    <p className="text-xs text-muted-foreground flex items-center justify-between">
                      Recent reactions
                      <ThumbsUp className="h-3.5 w-3.5 text-muted-foreground" />
                    </p>
                    <p className="text-2xl font-semibold text-foreground">
                      {(analyticsData?.recentStats?.totalLikes ?? 0).toLocaleString()}
                    </p>
                    <p className="text-xs text-muted-foreground">Across last 15 posts</p>
                  </CardContent>
                </Card>

                <Card className="border-border bg-card">
                  <CardContent className="p-4 space-y-1">
                    <p className="text-xs text-muted-foreground flex items-center justify-between">
                      Post comments
                      <MessageSquare className="h-3.5 w-3.5 text-muted-foreground" />
                    </p>
                    <p className="text-2xl font-semibold text-foreground">
                      {(analyticsData?.recentStats?.totalComments ?? 0).toLocaleString()}
                    </p>
                    <p className="text-xs text-muted-foreground">Across last 15 posts</p>
                  </CardContent>
                </Card>
              </div>

              {/* Recent Posts Table / Cards */}
              <div className="space-y-3">
                <h3 className="text-sm font-semibold text-foreground">
                  Recent published posts & insights
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {(analyticsData?.posts || []).map((post: any) => (
                    <Card
                      key={post.id}
                      className="border-border bg-card flex flex-col justify-between"
                    >
                      <CardContent className="p-4 space-y-3">
                        {post.imageUrl && (
                          <div className="aspect-video w-full overflow-hidden rounded-md border border-border bg-muted">
                            <img
                              src={post.imageUrl}
                              alt="Post graphic"
                              className="h-full w-full object-cover"
                            />
                          </div>
                        )}
                        <p className="text-xs text-foreground line-clamp-3 leading-relaxed">
                          {post.message}
                        </p>
                        <div className="flex items-center justify-between text-xs text-muted-foreground pt-2.5">
                          <span className="flex items-center gap-1">
                            <ThumbsUp className="h-3 w-3 text-muted-foreground" /> {post.likesCount}
                          </span>
                          <span className="flex items-center gap-1">
                            <MessageSquare className="h-3 w-3 text-muted-foreground" /> {post.commentsCount}
                          </span>
                          <span className="flex items-center gap-1">
                            <Share className="h-3 w-3 text-muted-foreground" /> {post.sharesCount}
                          </span>
                          <a
                            href={post.permalinkUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-0.5 text-accent hover:underline font-medium"
                          >
                            View <ExternalLink className="h-2.5 w-2.5" />
                          </a>
                        </div>
                      </CardContent>
                    </Card>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* ── TAB 2: PUBLISH STUDIO ── */}
      {activeTab === "publisher" && (
        <div className="max-w-2xl mx-auto space-y-6">
          <Card className="border-border bg-card">
            <CardHeader>
              <CardTitle className="text-base font-semibold flex items-center gap-2">
                <Send className="h-4 w-4 text-muted-foreground" />
                Publish directly to Facebook page
              </CardTitle>
              <CardDescription className="text-xs">
                Draft your post caption, attach a graphic link, and publish instantly without
                leaving the Hub.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {lastPublishedUrl && (
                <div className="rounded-lg bg-success-subtle p-3.5 flex items-center justify-between">
                  <div className="text-xs text-success flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-success" />
                    <span>Your post was published live on Facebook!</span>
                  </div>
                  <a
                    href={lastPublishedUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-semibold text-success underline"
                  >
                    View post <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
              )}

              {/* Post Destination Picker */}
              <div className="space-y-1.5">
                <Label className="text-xs font-medium">Post destination</Label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => setPublishTargetBrand("MSREG ALL")}
                    className={`p-3 rounded-md border text-left text-xs transition-colors ${
                      publishTargetBrand === "MSREG ALL"
                        ? "border-accent bg-accent-subtle text-foreground font-semibold ring-1 ring-accent"
                        : "border-border bg-card text-muted-foreground hover:border-border"
                    }`}
                  >
                    <p className="font-semibold text-foreground">Both pages</p>
                    <p className="text-xs text-muted-foreground">MSREG ALL (main & LOZ)</p>
                  </button>
                  {configData?.pages?.map((p: any) => {
                    const isSelected = publishTargetBrand === (p.brand_tag || p.page_id);
                    return (
                      <button
                        key={p.page_id}
                        type="button"
                        onClick={() => setPublishTargetBrand(p.brand_tag || p.page_id)}
                        className={`p-3 rounded-md border text-left text-xs transition-colors ${
                          isSelected
                            ? "border-accent bg-accent-subtle text-foreground font-semibold ring-1 ring-accent"
                            : "border-border bg-card text-muted-foreground hover:border-border"
                        }`}
                      >
                        <p className="font-semibold text-foreground truncate">{p.page_name}</p>
                        <p className="text-xs text-muted-foreground">
                          {p.brand_tag ? `Brand: ${p.brand_tag}` : "Connected page"}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="postMessage" className="text-xs font-medium">
                  Post caption / message <span className="text-danger">*</span>
                </Label>
                <Textarea
                  id="postMessage"
                  rows={5}
                  value={publishMessage}
                  onChange={(e) => setPublishMessage(e.target.value)}
                  placeholder="Just listed! Check out this gorgeous property at..."
                  className="text-xs"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="postImage" className="text-xs font-medium">
                  Image or graphic URL (optional)
                </Label>
                <Input
                  id="postImage"
                  type="url"
                  value={publishImageUrl}
                  onChange={(e) => setPublishImageUrl(e.target.value)}
                  placeholder="https://... (image URL from listing or cloud storage)"
                  className="text-xs"
                />
              </div>

              {publishImageUrl && (
                <div className="rounded-lg border border-border p-2 bg-background">
                  <p className="text-xs text-muted-foreground mb-1.5 flex items-center gap-1">
                    <ImageIcon className="h-3 w-3" /> Image preview:
                  </p>
                  <img
                    src={publishImageUrl}
                    alt="Preview"
                    className="max-h-48 rounded object-cover mx-auto"
                    onError={() => toast.error("Could not preview image URL")}
                  />
                </div>
              )}

              <Button
                onClick={() => publishMutation.mutate()}
                disabled={publishMutation.isPending || !publishMessage.trim() || !isConnected}
                className="w-full bg-primary hover:bg-primary-hover text-primary-foreground font-semibold text-xs py-2.5 gap-2"
              >
                {publishMutation.isPending
                  ? "Publishing to Facebook..."
                  : "Publish live to Facebook"}
                <Send className="h-3.5 w-3.5" />
              </Button>
            </CardContent>
          </Card>
        </div>
      )}

      {/* ── TAB 3: PAGE SETUP & CREDENTIALS ── */}
      {activeTab === "settings" && (
        <div className="max-w-2xl mx-auto space-y-6">
          {/* App Credentials Info */}
          <Card className="border-border bg-card">
            <CardHeader className="pb-3">
              <CardTitle className="text-base font-semibold flex items-center gap-2">
                <KeyRound className="h-4 w-4 text-muted-foreground" />
                Meta app credentials
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-xs">
              <div className="flex items-center justify-between p-2.5 rounded-lg border border-border bg-background">
                <span className="text-muted-foreground">App ID:</span>
                <code className="font-mono font-semibold text-foreground">
                  {configData?.appId || "2004401023558912"}
                </code>
              </div>
              <div className="flex items-center justify-between p-2.5 rounded-lg border border-border bg-background">
                <span className="text-muted-foreground">App secret:</span>
                <Badge
                  variant="outline"
                  className="bg-success-subtle text-success border-success-line"
                >
                  Configured in .env
                </Badge>
              </div>
            </CardContent>
          </Card>

          {/* Quick 1-Click Page Auto-Connect */}
          <Card className="border-border bg-surface-1">
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between">
                <CardTitle className="text-base font-semibold flex items-center gap-2 text-foreground">
                  <Sparkles className="h-4 w-4 text-muted-foreground" />
                  Quick 1-click page auto-connect
                </CardTitle>
                <Badge
                  variant="outline"
                  className="bg-surface-2 text-text-secondary border-border text-xs font-semibold"
                >
                  Never expires
                </Badge>
              </div>
              <CardDescription className="text-xs text-muted-foreground leading-relaxed">
                Since EXP business portfolio settings restrict System User creation, you can connect
                everything in seconds using a User Token from Meta Graph API Explorer. The Hub will
                automatically exchange it with your App Secret into{" "}
                <strong className="text-foreground">permanent, never-expiring Page Tokens</strong>{" "}
                for both PP and LOZ!
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="rounded-md border border-border bg-background p-3 text-xs space-y-1.5">
                <p className="font-semibold text-foreground">
                  3 Simple Steps in Graph API Explorer:
                </p>
                <ol className="list-decimal list-inside space-y-1 text-muted-foreground text-xs leading-relaxed">
                  <li>
                    Open{" "}
                    <a
                      href="https://developers.facebook.com/tools/explorer"
                      target="_blank"
                      rel="noreferrer"
                      className="text-accent font-semibold underline inline-flex items-center gap-0.5"
                    >
                      Meta Graph API explorer <ExternalLink className="h-2.5 w-2.5" />
                    </a>
                    .
                  </li>
                  <li>
                    In the top-right <strong>Meta app</strong> dropdown, select{" "}
                    <strong>MSREG marketing hub</strong>.
                  </li>
                  <li>
                    Ensure permissions are checked: <code>pages_show_list</code>,{" "}
                    <code>pages_read_engagement</code>, <code>pages_manage_posts</code>. Click{" "}
                    <strong>Generate access token</strong>, and paste it below!
                  </li>
                </ol>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="syncToken" className="text-xs font-medium">
                  Meta user access token <span className="text-danger">*</span>
                </Label>
                <Input
                  id="syncToken"
                  type="password"
                  value={userSyncToken}
                  onChange={(e) => setUserSyncToken(e.target.value)}
                  placeholder="Paste EAA... token from Graph API Explorer here"
                  className="text-xs tabular-nums"
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <Label htmlFor="syncSecret" className="text-xs font-medium flex items-center gap-1.5">
                    <KeyRound className="h-3.5 w-3.5 text-muted-foreground" />
                    <span>Meta app secret (recommended for permanent token)</span>
                  </Label>
                  <a
                    href="https://developers.facebook.com/apps/1451976590177328/settings/basic/"
                    target="_blank"
                    rel="noreferrer"
                    className="text-accent hover:underline text-xs inline-flex items-center gap-0.5"
                  >
                    Get app secret <ExternalLink className="h-2.5 w-2.5" />
                  </a>
                </div>
                <Input
                  id="syncSecret"
                  type="password"
                  value={userAppSecret}
                  onChange={(e) => setUserAppSecret(e.target.value)}
                  placeholder="Paste App Secret here to permanently lock in never-expiring Page tokens"
                  className="text-xs tabular-nums"
                />
                <p className="text-xs text-muted-foreground">
                  With your App Secret, The Hub automatically upgrades your token into a permanent token that never expires.
                </p>
              </div>

              <Button
                onClick={() => syncMutation.mutate()}
                disabled={syncMutation.isPending || !userSyncToken.trim()}
                className="w-full bg-primary hover:bg-primary-hover text-primary-foreground font-semibold text-xs py-2.5 gap-2"
              >
                {syncMutation.isPending ? (
                  <>
                    <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                    Exchanging token & auto-connecting pages...
                  </>
                ) : (
                  <>
                    <Sparkles className="h-3.5 w-3.5" />
                    Auto-connect all pages & lock in permanent tokens
                  </>
                )}
              </Button>
            </CardContent>
          </Card>

          {/* Manual Connect Option */}
          <Card className="border-border bg-card">
            <CardHeader>
              <CardTitle className="text-sm font-semibold flex items-center gap-2 text-muted-foreground">
                <Share2 className="h-4 w-4" />
                Manual page connection (optional)
              </CardTitle>
              <CardDescription className="text-xs">
                Or manually enter an individual Facebook Page ID and Page Access Token.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="pageId" className="text-xs font-medium">
                  Facebook page ID <span className="text-danger">*</span>
                </Label>
                <Input
                  id="pageId"
                  value={pageId}
                  onChange={(e) => setPageId(e.target.value)}
                  placeholder="e.g. 102938475612345"
                  className="text-xs tabular-nums"
                />
                <p className="text-xs text-muted-foreground">
                  Found in your Facebook Page's "About" section or Business Suite Settings.
                </p>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="pageAccessToken" className="text-xs font-medium">
                  Page access token <span className="text-danger">*</span>
                </Label>
                <Input
                  id="pageAccessToken"
                  type="password"
                  value={pageAccessToken}
                  onChange={(e) => setPageAccessToken(e.target.value)}
                  placeholder="EAA..."
                  className="text-xs tabular-nums"
                />
                <p className="text-xs text-muted-foreground">
                  Generated via Meta Graph API Explorer or Meta Business System User.
                </p>
              </div>

              {/* Brand Association */}
              <div className="space-y-1.5">
                <Label className="text-xs font-medium">
                  Brand association <span className="text-danger">*</span>
                </Label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setBrandTag("PP")}
                    className={`p-2.5 rounded-lg border text-left text-xs transition-colors ${
                      brandTag === "PP"
                        ? "border-accent bg-accent-subtle text-foreground font-semibold ring-1 ring-accent"
                        : "border-border bg-background text-muted-foreground hover:border-border"
                    }`}
                  >
                    <p className="font-semibold text-foreground">PP (main page)</p>
                    <p className="text-xs text-muted-foreground">
                      Matt Smith Real Estate Group
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => setBrandTag("LOZ")}
                    className={`p-2.5 rounded-lg border text-left text-xs transition-colors ${
                      brandTag === "LOZ"
                        ? "border-accent bg-accent-subtle text-foreground font-semibold ring-1 ring-accent"
                        : "border-border bg-background text-muted-foreground hover:border-border"
                    }`}
                  >
                    <p className="font-semibold text-foreground">LOZ (Lake of Ozarks)</p>
                    <p className="text-xs text-muted-foreground">Lake of the Ozarks page</p>
                  </button>
                </div>
              </div>

              <Button
                onClick={() => connectMutation.mutate()}
                disabled={connectMutation.isPending || !pageId.trim() || !pageAccessToken.trim()}
                className="w-full bg-primary hover:bg-primary-hover text-primary-foreground font-semibold text-xs py-2.5"
              >
                {connectMutation.isPending
                  ? "Verifying with Meta..."
                  : "Test connection & save page"}
              </Button>
            </CardContent>
          </Card>

          {/* Connected Pages List */}
          {configData?.pages && configData.pages.length > 0 && (
            <Card className="border-border bg-card">
              <CardHeader className="pb-3">
                <CardTitle className="text-sm font-semibold">Active connected pages</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                {configData.pages.map((p: any) => (
                  <div
                    key={p.id}
                    className="flex items-center justify-between p-3 rounded-lg border border-border bg-background"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <p className="text-xs font-semibold text-foreground">{p.page_name}</p>
                        {p.brand_tag && (
                          <Badge
                            variant="outline"
                            className="bg-surface-2 text-text-secondary border-border text-xs font-semibold"
                          >
                            {p.brand_tag}
                          </Badge>
                        )}
                      </div>
                      <p className="text-xs text-muted-foreground tabular-nums">
                        Page ID: {p.page_id}
                      </p>
                    </div>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => disconnectMutation.mutate(p.id)}
                      className="text-danger hover:bg-danger-subtle h-8 px-2 text-xs"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                ))}
              </CardContent>
            </Card>
          )}

          {/* Quick Guide */}
          <div className="rounded-lg border border-border bg-card p-4 text-xs text-muted-foreground space-y-2">
            <p className="font-semibold text-foreground flex items-center gap-1.5">
              <AlertCircle className="h-3.5 w-3.5 text-muted-foreground" />
              How to get your permanent Page Access Token:
            </p>
            <ol className="list-decimal list-inside space-y-1 text-xs">
              <li>
                Open the{" "}
                <a
                  href="https://developers.facebook.com/tools/explorer/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-accent underline"
                >
                  Meta Graph API explorer
                </a>
                .
              </li>
              <li>
                Select your app: <strong>MSREG marketing hub</strong>.
              </li>
              <li>
                In the <strong>User or page</strong> dropdown, choose your Facebook Page.
              </li>
              <li>
                Ensure permissions <code>pages_manage_posts</code> and <code>read_insights</code>{" "}
                are added.
              </li>
              <li>
                Click <strong>Generate access token</strong> and paste it above!
              </li>
            </ol>
          </div>
        </div>
      )}
    </div>
  );
}
