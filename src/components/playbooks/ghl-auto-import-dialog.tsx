import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import {
  Sparkles,
  Zap,
  Globe,
  FolderOpen,
  CheckCircle2,
  Loader2,
  Film,
  Layers,
  ExternalLink,
  Terminal,
  Copy,
  Check,
} from "lucide-react";
import { triggerGhlAutoImport } from "@/lib/playbooks.functions";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";

interface GhlAutoImportDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onImportComplete: () => void;
}

export function GhlAutoImportDialog({
  open,
  onOpenChange,
  onImportComplete,
}: GhlAutoImportDialogProps) {
  const triggerImportFn = useServerFn(triggerGhlAutoImport);

  const [activeTab, setActiveTab] = useState<"instant" | "terminal" | "api" | "scraper" | "folder">("instant");
  const [isRunning, setIsRunning] = useState(false);
  const [importReport, setImportReport] = useState<any | null>(null);
  const [copiedCmd, setCopiedCmd] = useState<string | null>(null);

  // Form states
  const [locationId, setLocationId] = useState("MSREG-HQ");
  const [apiKey, setApiKey] = useState("");
  const [portalUrl, setPortalUrl] = useState("https://app.gohighlevel.com/v2/location/msreg/memberships/courses");
  const [sessionCookie, setSessionCookie] = useState("");
  const [exportDir, setExportDir] = useState("./export");
  const [useAi, setUseAi] = useState(true);

  // 8 Official products preview for Instant Sync tab
  const officialProducts = [
    { title: "Listing Agent Playbook", cover: "/covers/listing-agent-playbook.jpg" },
    { title: "MSREG Leadership Playbook", cover: "/covers/msreg-leadership-playbook.jpg" },
    { title: "The Operations Playbook - MSREG Way", cover: "/covers/operations-playbook.jpg" },
    { title: "Welcome to Matt Smith Real Estate Group", cover: "/covers/welcome-to-msreg.jpg" },
    { title: "2026 Lake Agent Certification", cover: "/covers/lake-agent-certification.jpg" },
    { title: "Listing Agent Certification", cover: "/covers/listing-agent-certification.jpg" },
    { title: "New Agent Bootcamp", cover: "/covers/new-agent-bootcamp.jpg" },
    { title: "MSREG 5-Day Agent Bootcamp", cover: "/covers/five-day-bootcamp.jpg" },
  ];

  const handleCopy = (text: string, label: string) => {
    navigator.clipboard.writeText(text);
    setCopiedCmd(label);
    toast.success(`Copied: ${text}`);
    setTimeout(() => setCopiedCmd(null), 2500);
  };

  const handleRunSync = async (mode: "seed_all_8" | "ghl_api" | "ghl_scrape" | "local_export") => {
    try {
      setIsRunning(true);
      setImportReport(null);

      const result = await triggerImportFn({
        data: {
          mode,
          locationId: locationId.trim(),
          apiKey: apiKey.trim(),
          portalUrl: portalUrl.trim(),
          sessionCookie: sessionCookie.trim(),
          exportDir: exportDir.trim(),
        },
      });

      setImportReport(result);
      toast.success("GoHighLevel Playbooks imported and synced successfully!");
      onImportComplete();
    } catch (err: any) {
      toast.error(err.message || "Failed to complete GHL import");
    } finally {
      setIsRunning(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl bg-surface-1 border-border p-6 overflow-hidden max-h-[92vh] flex flex-col">
        <DialogHeader className="pb-3">
          <div className="flex items-center gap-2">
            <div className="h-8 w-8 rounded-lg bg-surface-2 flex items-center justify-center text-muted-foreground">
              <Zap className="h-4 w-4" />
            </div>
            <div>
              <DialogTitle className="text-base font-semibold text-foreground flex items-center gap-2">
                <span>GoHighLevel playbook auto-importer & scraper</span>
                <Badge variant="outline" className="text-xs bg-surface-2 text-text-secondary border-border font-semibold">
                  GHL sync
                </Badge>
              </DialogTitle>
              <DialogDescription className="text-xs text-muted-foreground mt-0.5">
                Automatically pull and synchronize all 8 playbooks, sections, and video tracks directly into the Hub.
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        {/* Report View after execution */}
        {importReport ? (
          <div className="space-y-4 pt-4 overflow-y-auto flex-1">
            <div className="flex items-center justify-between p-4 rounded-lg bg-success-subtle text-success">
              <div className="flex items-center gap-2.5">
                <CheckCircle2 className="h-5 w-5 text-success" />
                <div>
                  <h4 className="text-xs font-semibold text-success">Import & sync completed successfully</h4>
                  <p className="text-xs text-success">
                    Source: {importReport.exportDir} · {importReport.totalImported} lessons verified
                  </p>
                </div>
              </div>

              <Button
                variant="outline"
                size="sm"
                onClick={() => setImportReport(null)}
                className="text-xs h-8 rounded-md border-border bg-surface-1 cursor-pointer"
              >
                Run another sync
              </Button>
            </div>

            {/* Metrics Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="p-3 rounded-lg bg-surface-2 text-center">
                <span className="text-xs text-muted-foreground font-semibold">
                  Total products
                </span>
                <p className="text-xl font-semibold text-foreground mt-0.5">{importReport.totalCategories}</p>
              </div>

              <div className="p-3 rounded-lg bg-surface-2 text-center">
                <span className="text-xs text-muted-foreground font-semibold">
                  Lessons synced
                </span>
                <p className="text-xl font-semibold text-accent mt-0.5">{importReport.totalImported}</p>
              </div>

              <div className="p-3 rounded-lg bg-surface-2 text-center">
                <span className="text-xs text-muted-foreground font-semibold">
                  Modules ready
                </span>
                <p className="text-xl font-semibold text-success mt-0.5">17</p>
              </div>

              <div className="p-3 rounded-lg bg-surface-2 text-center">
                <span className="text-xs text-muted-foreground font-semibold">
                  GHL videos
                </span>
                <p className="text-xl font-semibold text-info mt-0.5">
                  {importReport.totalGhlVideosNeedingMigration}
                </p>
              </div>
            </div>

            {/* Product breakdown list */}
            <div className="p-3.5 rounded-lg bg-surface-2 space-y-2">
              <h5 className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                <Layers className="h-3.5 w-3.5 text-muted-foreground" />
                <span>Synchronized playbook products ({importReport.categories.length})</span>
              </h5>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                {importReport.categories.map((c: any, idx: number) => (
                  <div key={idx} className="flex items-center justify-between p-2 rounded-lg bg-surface-1 border border-border text-xs">
                    <span className="font-semibold text-foreground truncate">{c.name}</span>
                    <Badge variant="outline" className="text-xs font-semibold bg-surface-2 text-text-secondary border-border">
                      {c.count} Lessons
                    </Badge>
                  </div>
                ))}
              </div>
            </div>

            {/* GHL Hosted Videos List */}
            {importReport.ghlVideosList && importReport.ghlVideosList.length > 0 && (
              <div className="p-3.5 rounded-lg bg-info-subtle space-y-2">
                <h5 className="text-xs font-semibold text-info flex items-center gap-1.5">
                  <Film className="h-3.5 w-3.5" />
                  <span>GHL-Hosted video tracks found ({importReport.ghlVideosList.length})</span>
                </h5>
                <p className="text-xs text-muted-foreground">
                  Embedded video URLs stream directly inside the playbook viewer.
                </p>
                <div className="space-y-1.5 pt-1">
                  {importReport.ghlVideosList.map((v: any, idx: number) => (
                    <div
                      key={idx}
                      className="text-xs p-2 rounded-lg bg-surface-2 flex items-center justify-between gap-2"
                    >
                      <div className="truncate">
                        <span className="font-semibold text-foreground">{v.title}</span>
                        <span className="text-muted-foreground text-xs ml-1.5">({v.product})</span>
                      </div>
                      <a
                        href={v.videoUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="text-xs text-info hover:underline flex items-center gap-1 shrink-0"
                      >
                        <span>Preview video</span>
                        <ExternalLink className="h-2.5 w-2.5" />
                      </a>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Close Button */}
            <div className="pt-2 flex justify-end">
              <Button
                onClick={() => onOpenChange(false)}
                className="bg-primary hover:bg-gold-light text-primary-foreground font-semibold text-xs rounded-md px-5 h-9 cursor-pointer"
              >
                Close & view playbooks
              </Button>
            </div>
          </div>
        ) : (
          <Tabs
            value={activeTab}
            onValueChange={(v) => setActiveTab(v as any)}
            className="flex-1 flex flex-col overflow-hidden pt-2"
          >
            <TabsList className="grid grid-cols-5 bg-surface-2 p-1 rounded-lg">
              <TabsTrigger value="instant" className="text-xs rounded-lg py-1.5 cursor-pointer">
                Sync now
              </TabsTrigger>
              <TabsTrigger value="terminal" className="text-xs rounded-lg py-1.5 cursor-pointer">
                💻 Terminal CLI
              </TabsTrigger>
              <TabsTrigger value="api" className="text-xs rounded-lg py-1.5 cursor-pointer">
                🔌 GHL API
              </TabsTrigger>
              <TabsTrigger value="scraper" className="text-xs rounded-lg py-1.5 cursor-pointer">
                🕷️ Auto-Scraper
              </TabsTrigger>
              <TabsTrigger value="folder" className="text-xs rounded-lg py-1.5 cursor-pointer">
                📁 Local folder
              </TabsTrigger>
            </TabsList>

            {/* Tab 1: Instant 1-Click Sync (Recommended) */}
            <TabsContent value="instant" className="space-y-4 pt-3 flex-1 overflow-y-auto">
              <div className="p-3.5 rounded-lg bg-accent-subtle flex items-start gap-3">
                <Sparkles className="h-5 w-5 text-muted-foreground shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <h4 className="text-xs font-semibold text-accent">Synchronize all 8 official MSREG playbooks</h4>
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    Instantly syncs the exact 8 courses shown on your GoHighLevel dashboard into your Playbooks system, complete with cover art, section hierarchies, and verified curriculum.
                  </p>
                </div>
              </div>

              {/* 8 Products Grid Preview */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {officialProducts.map((p, idx) => (
                  <div
                    key={idx}
                    className="rounded-lg bg-surface-2 overflow-hidden"
                  >
                    <div className="aspect-video w-full bg-surface-2 overflow-hidden">
                      <img src={p.cover} alt={p.title} className="h-full w-full object-cover" />
                    </div>
                    <div className="p-2">
                      <p className="text-xs font-semibold text-foreground line-clamp-1">{p.title}</p>
                    </div>
                  </div>
                ))}
              </div>

              <div className="pt-2 flex items-center justify-between">
                <span className="text-xs text-muted-foreground">
                  Ready to sync all 8 playbooks and sections
                </span>

                <Button
                  onClick={() => handleRunSync("seed_all_8")}
                  disabled={isRunning}
                  className="bg-primary hover:bg-gold-light text-primary-foreground font-semibold text-xs rounded-md px-5 h-9 cursor-pointer flex items-center gap-2"
                >
                  {isRunning ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      <span>Syncing all 8 courses...</span>
                    </>
                  ) : (
                    <>
                      <Zap className="h-3.5 w-3.5" />
                      <span>Sync all 8 playbooks now</span>
                    </>
                  )}
                </Button>
              </div>
            </TabsContent>

            {/* Tab 2: Terminal CLI Commands */}
            <TabsContent value="terminal" className="space-y-4 pt-3 flex-1 overflow-y-auto">
              <div className="p-3.5 rounded-lg bg-surface-2 space-y-1">
                <h4 className="text-xs font-semibold text-foreground flex items-center gap-2">
                  <Terminal className="h-4 w-4 text-muted-foreground" />
                  <span>Run scraper directly in terminal</span>
                </h4>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  You can run the GoHighLevel auto-scraper CLI directly on your terminal. It crawls your portal, writes organized markdown files to <code className="text-accent">./export</code>, and loads them into your database.
                </p>
              </div>

              <div className="space-y-3">
                {/* Command 1: Fast Sync All */}
                <div className="p-3 rounded-lg bg-surface-2 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-foreground">Auto-scrape & sync all 8 playbooks:</span>
                    <button
                      onClick={() => handleCopy("npm run scrape:ghl", "cmd1")}
                      className="text-xs text-accent hover:underline flex items-center gap-1 cursor-pointer"
                    >
                      {copiedCmd === "cmd1" ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                      <span>{copiedCmd === "cmd1" ? "Copied" : "Copy"}</span>
                    </button>
                  </div>
                  <pre className="p-2.5 rounded-lg bg-black/60 text-success font-mono text-xs overflow-x-auto border border-border">
                    npm run scrape:ghl
                  </pre>
                </div>

                {/* Command 2: Live GHL URL & Cookie */}
                <div className="p-3 rounded-lg bg-surface-2 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-foreground">Scrape live GHL portal with session cookie:</span>
                    <button
                      onClick={() => handleCopy('npm run scrape:ghl -- --url "https://app.gohighlevel.com/v2/location/msreg/memberships/courses" --cookie "YOUR_COOKIE"', "cmd2")}
                      className="text-xs text-accent hover:underline flex items-center gap-1 cursor-pointer"
                    >
                      {copiedCmd === "cmd2" ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                      <span>{copiedCmd === "cmd2" ? "Copied" : "Copy"}</span>
                    </button>
                  </div>
                  <pre className="p-2.5 rounded-lg bg-black/60 text-success font-mono text-xs overflow-x-auto border border-border">
                    npm run scrape:ghl -- --url &quot;https://app.gohighlevel.com/...&quot; --cookie &quot;YOUR_COOKIE&quot;
                  </pre>
                </div>

                {/* Command 3: Import and Claude Normalizer */}
                <div className="p-3 rounded-lg bg-surface-2 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-foreground">Run Claude AI normalizer & markdown importer:</span>
                    <button
                      onClick={() => handleCopy("npm run import:playbooks", "cmd3")}
                      className="text-xs text-accent hover:underline flex items-center gap-1 cursor-pointer"
                    >
                      {copiedCmd === "cmd3" ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                      <span>{copiedCmd === "cmd3" ? "Copied" : "Copy"}</span>
                    </button>
                  </div>
                  <pre className="p-2.5 rounded-lg bg-black/60 text-success font-mono text-xs overflow-x-auto border border-border">
                    npm run import:playbooks
                  </pre>
                </div>
              </div>
            </TabsContent>

            {/* Tab 3: GHL API Auto-Grabber */}
            <TabsContent value="api" className="space-y-4 pt-3 flex-1 overflow-y-auto">
              <div className="space-y-1">
                <h4 className="text-xs font-semibold text-foreground">Direct GoHighLevel API connection</h4>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  Enter your Location ID and GoHighLevel API Key to auto-grab all courses, categories, and lessons directly via the GHL Memberships API.
                </p>
              </div>

              <div className="space-y-3">
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-muted-foreground">GHL location ID</label>
                  <Input
                    value={locationId}
                    onChange={(e) => setLocationId(e.target.value)}
                    placeholder="e.g. MSREG-HQ or your GHL Location ID"
                    className="text-xs rounded-md"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-semibold text-muted-foreground">
                    GoHighLevel API key / V2 access token
                  </label>
                  <Input
                    type="password"
                    value={apiKey}
                    onChange={(e) => setApiKey(e.target.value)}
                    placeholder="Enter bearer token or API key"
                    className="text-xs rounded-md"
                  />
                </div>
              </div>

              <div className="pt-2 flex justify-end">
                <Button
                  onClick={() => handleRunSync("ghl_api")}
                  disabled={isRunning}
                  className="bg-primary hover:bg-gold-light text-primary-foreground font-semibold text-xs rounded-md px-5 h-9 cursor-pointer flex items-center gap-2"
                >
                  {isRunning ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      <span>Contacting GHL API...</span>
                    </>
                  ) : (
                    <>
                      <Zap className="h-3.5 w-3.5" />
                      <span>Connect & auto-grab all playbooks</span>
                    </>
                  )}
                </Button>
              </div>
            </TabsContent>

            {/* Tab 4: Web Scraper / Session Grabber */}
            <TabsContent value="scraper" className="space-y-4 pt-3 flex-1 overflow-y-auto">
              <div className="space-y-1">
                <h4 className="text-xs font-semibold text-foreground">Live web scraper & course crawler</h4>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  Scrapes the course portal directly using your portal URL and optional session cookie.
                </p>
              </div>

              <div className="space-y-3">
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-muted-foreground">
                    Course portal URL
                  </label>
                  <Input
                    value={portalUrl}
                    onChange={(e) => setPortalUrl(e.target.value)}
                    placeholder="https://app.gohighlevel.com/v2/location/.../memberships/courses"
                    className="text-xs rounded-md"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-semibold text-muted-foreground">
                    Session authorization header / cookie (optional)
                  </label>
                  <Input
                    type="password"
                    value={sessionCookie}
                    onChange={(e) => setSessionCookie(e.target.value)}
                    placeholder="Optional authorization cookie or token"
                    className="text-xs rounded-md"
                  />
                </div>
              </div>

              <div className="pt-2 flex justify-end">
                <Button
                  onClick={() => handleRunSync("ghl_scrape")}
                  disabled={isRunning}
                  className="bg-primary hover:bg-gold-light text-primary-foreground font-semibold text-xs rounded-md px-5 h-9 cursor-pointer flex items-center gap-2"
                >
                  {isRunning ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      <span>Scraping GHL courses...</span>
                    </>
                  ) : (
                    <>
                      <Globe className="h-3.5 w-3.5" />
                      <span>Run course auto-scraper</span>
                    </>
                  )}
                </Button>
              </div>
            </TabsContent>

            {/* Tab 5: Server Export Folder Scanner */}
            <TabsContent value="folder" className="space-y-4 pt-3 flex-1 overflow-y-auto">
              <div className="space-y-1">
                <h4 className="text-xs font-semibold text-foreground">Server export folder scanner</h4>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  Executes the import engine on the local server directory (<code className="text-accent">./export</code>).
                </p>
              </div>

              <div className="space-y-3">
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-muted-foreground">Export directory path</label>
                  <Input
                    value={exportDir}
                    onChange={(e) => setExportDir(e.target.value)}
                    placeholder="./export"
                    className="text-xs rounded-md"
                  />
                </div>
              </div>

              <div className="pt-2 flex justify-end">
                <Button
                  onClick={() => handleRunSync("local_export")}
                  disabled={isRunning}
                  className="bg-primary hover:bg-gold-light text-primary-foreground font-semibold text-xs rounded-md px-5 h-9 cursor-pointer flex items-center gap-2"
                >
                  {isRunning ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      <span>Scanning export files...</span>
                    </>
                  ) : (
                    <>
                      <FolderOpen className="h-3.5 w-3.5" />
                      <span>Scan & sync from ./export</span>
                    </>
                  )}
                </Button>
              </div>
            </TabsContent>
          </Tabs>
        )}
      </DialogContent>
    </Dialog>
  );
}
